"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { Stage } from "@/components/studio/stage";
import { decodeImage, downloadBlob, safeFilename, sampleArtwork, sharedRenderer, type StudioRenderer } from "@/lib/studio/client";
import { fitScale } from "@/lib/studio/geometry";
import type { RGBAImage } from "@/lib/studio/render";
import { DEFAULT_PLACEMENT, type Placement, type TemplateSpec } from "@/lib/studio/types";
import { browserDb } from "@/lib/supabase/browser";

export type StudioTier = "visitor" | "guest" | "free" | "lifetime" | "member";

export type EditorProps = {
  tier: StudioTier;
  signedIn: boolean;
  studioPro: boolean;
  maxBatch: number | null;
  bulkEnabled: boolean;
  initialTemplateId?: string | null;
  initialProjectId?: string | null;
  initialMode?: "single" | "grid";
};

type TemplateItem = {
  id: string; mockupId: number; title: string; fileNumber: string; color: string | null; view: string | null;
  brand: string | null; garment: string | null; placementGroup: string | null; previewImage: string | null;
  access: "purchased" | "lifetime" | "membership" | null; spec: TemplateSpec;
};

type Design = { key: string; name: string; width: number; height: number; id: string | null; url: string | null; uploading: boolean; sample?: boolean };
type SavedDesign = { id: string; name: string | null; width: number; height: number; url: string | null };

const ACCESS_LABEL = { purchased: "Purchased", lifetime: "Lifetime", membership: "Membership" } as const;

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
const I = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  upload: "M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  single: "M5 4h14v16H5z",
  back: "M15 18l-6-6 6-6",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
};

export function StudioEditor(props: EditorProps) {
  const { tier, signedIn, studioPro } = props;
  const [renderer] = useState<StudioRenderer | null>(() => sharedRenderer());
  const rendererRef = useRef<StudioRenderer | null>(renderer);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateId, setTemplateId] = useState<string | null>(props.initialTemplateId ?? null);
  const [preview, setPreview] = useState<{ id: string; base: RGBAImage; spec: TemplateSpec } | null>(null);
  const [version, setVersion] = useState(0);
  const [design, setDesign] = useState<Design | null>(null);
  const [saved, setSaved] = useState<SavedDesign[]>([]);
  const [shared, setShared] = useState<Placement>(DEFAULT_PLACEMENT);
  const [overrides, setOverrides] = useState<Record<string, Placement>>({});
  const [history, setHistory] = useState<{ past: Placement[]; future: Placement[] }>({ past: [], future: [] });
  const [mode, setMode] = useState<"single" | "grid">(props.initialMode ?? "single");
  const [mobileTab, setMobileTab] = useState<"mockups" | "design" | "adjust" | "export" | null>(null);
  const [guides, setGuides] = useState(true);
  const [toast, setToast] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [project, setProject] = useState<{ id: string | null; name: string }>({ id: props.initialProjectId ?? null, name: "Untitled project" });
  const [saving, setSaving] = useState(false);
  const [format, setFormat] = useState<"jpg" | "png">("jpg");
  const [size, setSize] = useState<"full" | "web">("full");
  const [busy, setBusy] = useState<{ label: string; done: number; total: number } | null>(null);
  const cancelRef = useRef(false);
  const [filter, setFilter] = useState<{ garment: string; mine: boolean; q: string }>({ garment: "", mine: false, q: "" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const fileInput = useRef<HTMLInputElement>(null);

  const current = templates.find((t) => t.id === templateId) ?? null;
  const placement = (templateId && overrides[templateId]) || shared;
  const isOverride = Boolean(templateId && overrides[templateId]);

  const flash = useCallback((tone: "ok" | "err", text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 4500);
  }, []);

  // Free worker memory when leaving the editor (the worker itself is shared per tab).
  useEffect(() => () => { void renderer?.reset(); }, [renderer]);

  // Templates the viewer can use (access decided by the server).
  useEffect(() => {
    let alive = true;
    fetch("/api/studio/templates").then((r) => r.json()).then((j) => {
      if (!alive) return;
      const list: TemplateItem[] = (j.templates ?? []).sort((a: TemplateItem, b: TemplateItem) => Number(Boolean(b.access)) - Number(Boolean(a.access)));
      setTemplates(list);
      setLoadingTemplates(false);
      setTemplateId((cur) => cur && list.some((t) => t.id === cur) ? cur : (list.find((t) => t.access) ?? list[0])?.id ?? null);
    }).catch(() => { setLoadingTemplates(false); flash("err", "Couldn’t load mockups. Please refresh."); });
    if (signedIn) fetch("/api/studio/designs").then((r) => r.json()).then((j) => alive && setSaved(j.designs ?? [])).catch(() => {});
    return () => { alive = false; };
  }, [signedIn, flash]);

  // Load the selected template's preview into the worker.
  useEffect(() => {
    if (!renderer || !templateId) return;
    let alive = true;
    (async () => {
      try {
        const j = await (await fetch(`/api/studio/templates/${templateId}/assets?res=preview`)).json();
        if (!j.ok) throw new Error(j.message);
        const [base, mask] = await Promise.all([decodeImage(j.base), j.mask ? decodeImage(j.mask) : Promise.resolve(null)]);
        if (!alive) return;
        await renderer.setTemplate(`prev:${templateId}`, base, j.template.spec, mask);
        if (!alive) return;
        setPreview({ id: templateId, base, spec: j.template.spec });
        setVersion((v) => v + 1);
      } catch {
        if (alive) flash("err", "This mockup couldn’t be loaded.");
      }
    })();
    return () => { alive = false; };
  }, [renderer, templateId, flash]);

  // Open a saved project.
  useEffect(() => {
    if (!props.initialProjectId || !signedIn || !renderer) return;
    (async () => {
      const j = await (await fetch(`/api/studio/projects/${props.initialProjectId}`)).json();
      if (!j.ok) return flash("err", j.message ?? "Project not found.");
      const p = j.project;
      setProject({ id: p.id, name: p.name });
      if (p.template_id) setTemplateId(p.template_id);
      if (p.placement) setShared(p.placement);
      if (p.settings?.overrides) setOverrides(p.settings.overrides);
      if (p.design_id) {
        const d = await (await fetch(`/api/studio/designs/${p.design_id}`)).json();
        if (d.ok) await openSavedDesign(d.design);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.initialProjectId, signedIn, renderer]);

  // ---------------------------------------------------------------- placement & history
  const setPlacementLive = (p: Placement) => {
    if (templateId && overrides[templateId]) setOverrides((o) => ({ ...o, [templateId]: p }));
    else setShared(p);
  };
  const commitRef = useRef<Placement>(placement);
  // History updates are computed eagerly (no side effects inside state updaters).
  const commit = (p: Placement) => {
    const prev = commitRef.current;
    if (JSON.stringify(prev) !== JSON.stringify(p)) setHistory((h) => ({ past: [...h.past.slice(-60), prev], future: [] }));
    commitRef.current = p;
    setPlacementLive(p);
  };
  useEffect(() => { commitRef.current = placement; }, [templateId]); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = () => {
    if (!history.past.length) return;
    const prev = history.past[history.past.length - 1];
    const cur = commitRef.current;
    commitRef.current = prev;
    setPlacementLive(prev);
    setHistory({ past: history.past.slice(0, -1), future: [cur, ...history.future] });
  };
  const redo = () => {
    if (!history.future.length) return;
    const next = history.future[0];
    const cur = commitRef.current;
    commitRef.current = next;
    setPlacementLive(next);
    setHistory({ past: [...history.past, cur], future: history.future.slice(1) });
  };

  const artAspect = design ? design.width / design.height : null;
  const areaAspect = useMemo(() => {
    if (!preview) return 1;
    const q = preview.spec.printArea.quad;
    const w = preview.base.width, h = preview.base.height;
    const d = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * w, (a[1] - b[1]) * h);
    return (d(q[0], q[1]) + d(q[3], q[2])) / (d(q[0], q[3]) + d(q[1], q[2]));
  }, [preview]);

  const fit = () => artAspect && commit({ x: 0.5, y: 0.5, scale: fitScale(artAspect, areaAspect), rotation: 0 });
  const reset = () => commit(DEFAULT_PLACEMENT);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); void saveProject(); return; }
      if (!design || mode !== "single") return;
      const step = e.shiftKey ? 0.05 : 0.01;
      const p = commitRef.current;
      const moves: Record<string, Partial<Placement>> = {
        ArrowLeft: { x: p.x - step }, ArrowRight: { x: p.x + step }, ArrowUp: { y: p.y - step }, ArrowDown: { y: p.y + step },
        "+": { scale: Math.min(3, p.scale * 1.05) }, "=": { scale: Math.min(3, p.scale * 1.05) }, "-": { scale: Math.max(0.05, p.scale / 1.05) },
        "[": { rotation: (p.rotation + 359) % 360 }, "]": { rotation: (p.rotation + 1) % 360 },
      };
      if (moves[e.key]) { e.preventDefault(); commit({ ...p, ...moves[e.key] }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------------------------------------------------------------- designs
  async function setArtwork(img: RGBAImage, meta: Omit<Design, "key" | "width" | "height">) {
    const r = rendererRef.current!;
    const key = `art:${Date.now()}`;
    const { width, height } = img;
    await r.setArt(key, img); // transfers pixels to the worker
    setDesign((old) => {
      if (old) void r.dispose(undefined, old.key);
      return { ...meta, key, width, height };
    });
    return { width, height };
  }

  async function openSavedDesign(d: SavedDesign) {
    if (!d.url) return;
    setBusy({ label: "Loading design…", done: 0, total: 1 });
    try {
      const img = await decodeImage(d.url);
      await setArtwork(img, { name: d.name ?? "Design", id: d.id, url: d.url, uploading: false });
      setMobileTab(null);
    } catch {
      flash("err", "That design couldn’t be opened.");
    } finally {
      setBusy(null);
    }
  }

  async function onFile(file: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return flash("err", "Use a PNG, JPG or WebP file. Transparent PNGs look best.");
    if (file.size > 25 * 1024 * 1024) return flash("err", "Files can be up to 25 MB.");
    let img: RGBAImage;
    try {
      img = await decodeImage(file);
    } catch {
      return flash("err", "This file couldn’t be read as an image.");
    }
    if (img.width > 8000 || img.height > 8000) return flash("err", "Images can be up to 8000px on each side.");
    const firstDesign = !design;
    const dims = await setArtwork(img, { name: file.name.replace(/\.[^.]+$/, ""), id: null, url: null, uploading: signedIn });
    if (firstDesign) commit({ ...DEFAULT_PLACEMENT, scale: Math.min(DEFAULT_PLACEMENT.scale, fitScale(dims.width / dims.height, areaAspect)) });
    setMobileTab(null);
    if (!signedIn) return;
    // Save privately to the account (direct-to-storage upload, then server-side validation).
    try {
      const start = await (await fetch("/api/studio/designs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, mime: file.type, bytes: file.size }) })).json();
      if (!start.ok) throw new Error(start.message);
      const up = await browserDb().storage.from("designs").uploadToSignedUrl(start.path, start.token, file, { contentType: file.type });
      if (up.error) throw up.error;
      const fin = await (await fetch(`/api/studio/designs/${start.designId}/finalize`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name.replace(/\.[^.]+$/, "") }) })).json();
      if (!fin.ok) throw new Error(fin.message);
      setDesign((d) => (d && d.name === file.name.replace(/\.[^.]+$/, "") ? { ...d, id: fin.design.id, url: fin.design.url, uploading: false } : d));
      setSaved((s) => [fin.design, ...s]);
    } catch (e) {
      setDesign((d) => (d ? { ...d, uploading: false } : d));
      flash("err", `Saved on this device only: ${e instanceof Error ? e.message : "upload failed"}`);
    }
  }

  async function useSample() {
    const dims = await setArtwork(sampleArtwork(), { name: "Sample design", id: null, url: null, uploading: false, sample: true });
    commit({ ...DEFAULT_PLACEMENT, scale: Math.min(0.75, fitScale(dims.width / dims.height, areaAspect)) });
  }

  // ---------------------------------------------------------------- projects
  async function saveProject() {
    if (!signedIn) return flash("err", "Create a free account to save projects.");
    if (design && !design.id && !design.sample) return flash("err", design.uploading ? "Your design is still uploading — try again in a moment." : "This design isn’t saved to your account yet.");
    setSaving(true);
    try {
      const body = JSON.stringify({ name: project.name, templateId, designId: design?.id ?? null, placement: shared, settings: { overrides } });
      const res = project.id
        ? await fetch(`/api/studio/projects/${project.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body })
        : await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body });
      const j = await res.json();
      if (!j.ok) throw new Error(j.message);
      if (!project.id && j.id) {
        setProject((p) => ({ ...p, id: j.id }));
        window.history.replaceState(null, "", `/studio/editor?project=${j.id}`);
      }
      flash("ok", "Project saved");
    } catch (e) {
      flash("err", e instanceof Error ? e.message : "Couldn’t save");
    } finally {
      setSaving(false);
    }
  }

  // ---------------------------------------------------------------- export
  async function exportIds(ids: string[]) {
    if (!design) return flash("err", "Add your design first.");
    const r = rendererRef.current!;
    const pre = await (await fetch("/api/studio/exports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ templateIds: ids, format }) })).json();
    if (!pre.ok) return flash("err", pre.message);
    cancelRef.current = false;
    const zip = ids.length > 1 ? new JSZip() : null;
    const failed: string[] = [];
    const type = format === "png" ? "image/png" : "image/jpeg";
    const lowMemory = typeof navigator !== "undefined" && "deviceMemory" in navigator && Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) <= 2;
    const maxWidth = size === "web" || lowMemory ? 2000 : undefined;
    setBusy({ label: ids.length > 1 ? "Rendering mockups…" : "Rendering full resolution…", done: 0, total: ids.length });
    for (const [i, id] of ids.entries()) {
      if (cancelRef.current) break;
      const t = templates.find((x) => x.id === id);
      try {
        const j = await (await fetch(`/api/studio/templates/${id}/assets?res=full`)).json();
        if (!j.ok) throw new Error(j.message);
        const [base, mask] = await Promise.all([decodeImage(j.base), j.mask ? decodeImage(j.mask) : Promise.resolve(null)]);
        await r.setTemplate(`full:${id}`, base, j.template.spec, mask, { maxWidth, transfer: true });
        const blob = await r.renderBlob(`full:${id}`, design.key, overrides[id] ?? shared, type, 0.93);
        await r.dispose(`full:${id}`);
        const name = `${String(i + 1).padStart(2, "0")}-${safeFilename(t?.fileNumber ?? id)}-${safeFilename(design.name)}.${format}`;
        if (zip) zip.file(name, blob);
        else downloadBlob(blob, name.slice(3));
      } catch {
        failed.push(t?.fileNumber ?? id);
      }
      setBusy((b) => b && { ...b, done: i + 1 });
    }
    if (zip && !cancelRef.current) {
      setBusy({ label: "Creating ZIP…", done: ids.length, total: ids.length });
      const blob = await zip.generateAsync({ type: "blob", compression: format === "png" ? "STORE" : "DEFLATE" });
      downloadBlob(blob, `iconary-${safeFilename(design.name)}-${ids.length}-mockups.zip`);
    }
    setBusy(null);
    if (cancelRef.current) flash("err", "Export canceled.");
    else if (failed.length) flash("err", `Done, but ${failed.length} mockup(s) failed: ${failed.slice(0, 3).join(", ")}`);
    else flash("ok", ids.length > 1 ? `${ids.length} mockups downloaded` : "Mockup downloaded");
  }

  // ---------------------------------------------------------------- derived lists
  const garments = useMemo(() => [...new Set(templates.map((t) => t.garment).filter(Boolean))] as string[], [templates]);
  const visible = templates.filter((t) => (!filter.garment || t.garment === filter.garment) && (!filter.mine || t.access) &&
    (!filter.q || `${t.title} ${t.fileNumber} ${t.color}`.toLowerCase().includes(filter.q.toLowerCase())));
  const batchLimit = studioPro ? (props.maxBatch ?? Infinity) : 1;

  // ---------------------------------------------------------------- panels
  const MockupsPanel = (
    <div className="space-y-3">
      <input value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} placeholder="Search mockups" aria-label="Search mockups"
        className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-sm focus:border-ink focus:outline-none" />
      <div className="scroll-row flex gap-1.5 overflow-x-auto">
        <button onClick={() => setFilter((f) => ({ ...f, garment: "" }))} className={`shrink-0 rounded-full border px-2.5 py-1 text-xs ${!filter.garment ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>All</button>
        {garments.map((g) => <button key={g} onClick={() => setFilter((f) => ({ ...f, garment: g }))} className={`shrink-0 rounded-full border px-2.5 py-1 text-xs uppercase ${filter.garment === g ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>{g}</button>)}
      </div>
      {tier !== "visitor" && (
        <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={filter.mine} onChange={(e) => setFilter((f) => ({ ...f, mine: e.target.checked }))} /> Only mockups I can export</label>
      )}
      {loadingTemplates ? <p className="text-sm text-ink-3">Loading…</p> : visible.length === 0 ? <p className="text-sm text-ink-3">No Studio-ready mockups match.</p> : (
        <ul className="grid grid-cols-3 gap-2 lg:grid-cols-2">
          {visible.map((t) => (
            <li key={t.id}>
              <button onClick={() => { setTemplateId(t.id); setMode("single"); setMobileTab(null); }} aria-pressed={t.id === templateId}
                className={`group relative block w-full overflow-hidden rounded-[var(--radius-md)] border-2 text-left ${t.id === templateId ? "border-ink" : "border-transparent hover:border-line-strong"}`}>
                {t.previewImage ? <img src={t.previewImage} alt="" loading="lazy" className="aspect-[4/5] w-full bg-sunken object-cover" /> : <div className="aspect-[4/5] bg-sunken" />}
                <span className={`absolute left-1 top-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${t.access ? "bg-success-soft text-success" : "bg-surface/90 text-ink-3"}`}>{t.access ? ACCESS_LABEL[t.access] : "Preview"}</span>
                <span className="block truncate px-1 py-1 text-[11px] text-ink-2">{t.color} · {t.view}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const DesignPanel = (
    <div className="space-y-4">
      <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload design"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
      <button onClick={() => fileInput.current?.click()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void onFile(f); }}
        className="flex w-full flex-col items-center gap-2 rounded-[var(--radius-lg)] border-2 border-dashed border-line-strong bg-surface px-4 py-6 text-center hover:border-ink">
        <Icon d={I.upload} className="text-ink-2" />
        <span className="text-sm font-medium">{design ? "Replace design" : "Upload your design"}</span>
        <span className="text-xs text-ink-3">Transparent PNG works best · up to 25 MB</span>
      </button>
      {design && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-sunken px-3 py-2 text-sm">
          <span className="min-w-0 truncate">{design.name} <span className="text-ink-3">· {design.width}×{design.height}</span></span>
          <span className="shrink-0 text-xs text-ink-3">{design.uploading ? "Saving…" : design.id ? "Saved" : design.sample ? "Sample" : signedIn ? "This device" : ""}</span>
        </div>
      )}
      {design && design.width < 1500 && !design.sample && <p className="text-xs text-warning">This design is {design.width}px wide. For sharp prints, 3000px or more is recommended.</p>}
      {!design && <button onClick={useSample} className="w-full text-center text-sm text-ink-3 underline underline-offset-4 hover:text-ink">Try with a sample design</button>}
      {!signedIn && <p className="text-xs leading-5 text-ink-3">Your design stays on this device. <Link href="/sign-up?next=/studio/editor" className="underline">Create a free account</Link> to keep designs and projects.</p>}
      {signedIn && saved.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">My designs</p>
          <ul className="grid grid-cols-4 gap-2 lg:grid-cols-3">
            {saved.map((d) => (
              <li key={d.id}>
                <button onClick={() => openSavedDesign(d)} title={d.name ?? ""} className={`block w-full overflow-hidden rounded-[var(--radius-md)] border-2 bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:12px_12px] ${design?.id === d.id ? "border-ink" : "border-line"}`}>
                  {d.url && <img src={d.url} alt={d.name ?? "Design"} className="aspect-square w-full object-contain" loading="lazy" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const pct = Math.round(placement.scale * 100);
  const AdjustPanel = (
    <div className="space-y-5">
      {!design && <p className="text-sm text-ink-3">Upload a design to position it.</p>}
      <fieldset disabled={!design} className="space-y-5 disabled:opacity-50">
        <div>
          <label htmlFor="scale" className="flex justify-between text-sm"><span>Size</span><span className="tabular-nums text-ink-3">{pct}%</span></label>
          <input id="scale" type="range" min={5} max={200} value={pct} onChange={(e) => setPlacementLive({ ...placement, scale: Number(e.target.value) / 100 })} onPointerUp={() => commit(placement)} onKeyUp={() => commit(placement)} className="mt-2 w-full accent-ink" />
        </div>
        <div>
          <label htmlFor="rot" className="flex justify-between text-sm"><span>Rotation</span><span className="tabular-nums text-ink-3">{Math.round(placement.rotation > 180 ? placement.rotation - 360 : placement.rotation)}°</span></label>
          <input id="rot" type="range" min={-180} max={180} value={Math.round(placement.rotation > 180 ? placement.rotation - 360 : placement.rotation)} onChange={(e) => setPlacementLive({ ...placement, rotation: (Number(e.target.value) + 360) % 360 })} onPointerUp={() => commit(placement)} onKeyUp={() => commit(placement)} className="mt-2 w-full accent-ink" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => commit({ ...placement, x: 0.5 })} className="h-10 rounded-[var(--radius-md)] border border-line-strong bg-surface text-sm hover:border-ink">Center horizontally</button>
          <button onClick={() => commit({ ...placement, y: 0.5 })} className="h-10 rounded-[var(--radius-md)] border border-line-strong bg-surface text-sm hover:border-ink">Center vertically</button>
          <button onClick={fit} className="h-10 rounded-[var(--radius-md)] border border-line-strong bg-surface text-sm hover:border-ink">Fit to print area</button>
          <button onClick={() => commit({ ...placement, rotation: 0 })} className="h-10 rounded-[var(--radius-md)] border border-line-strong bg-surface text-sm hover:border-ink">Straighten</button>
          <button onClick={reset} className="col-span-2 h-10 rounded-[var(--radius-md)] text-sm text-ink-3 hover:bg-sunken">Reset position</button>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Show print area</label>
        {templateId && (
          <div className="rounded-[var(--radius-md)] bg-sunken p-3 text-xs leading-5 text-ink-2">
            {isOverride ? <>This mockup has its own position. <button className="underline" onClick={() => { setOverrides((o) => { const n = { ...o }; delete n[templateId]; return n; }); }}>Use the shared position</button></>
              : <>Position is shared with every mockup of this garment. <button className="underline" onClick={() => setOverrides((o) => ({ ...o, [templateId]: placement }))}>Adjust this mockup only</button></>}
          </div>
        )}
        <p className="hidden text-xs leading-5 text-ink-3 lg:block">Tips: drag to move · corner handles resize · top handle rotates · arrow keys nudge · ⌘/Ctrl+Z undo</p>
      </fieldset>
    </div>
  );

  const locked = current && !current.access;
  const ExportPanel = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Format">
        {(["jpg", "png"] as const).map((f) => <button key={f} role="radio" aria-checked={format === f} onClick={() => setFormat(f)} className={`h-10 rounded-[var(--radius-md)] border text-sm uppercase ${format === f ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface"}`}>{f}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Size">
        <button role="radio" aria-checked={size === "full"} onClick={() => setSize("full")} className={`h-10 rounded-[var(--radius-md)] border text-sm ${size === "full" ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface"}`}>Full resolution</button>
        <button role="radio" aria-checked={size === "web"} onClick={() => setSize("web")} className={`h-10 rounded-[var(--radius-md)] border text-sm ${size === "web" ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface"}`}>2000px (Etsy)</button>
      </div>
      {locked ? (
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 text-sm">
          <p className="font-medium">Preview only</p>
          <p className="text-ink-3">{tier === "visitor" ? "Open your Etsy purchase or sign in to export mockups you own." : "This mockup isn’t in your purchases. It’s included in ICONARY Membership."}</p>
          <div className="flex flex-wrap gap-2">
            {tier === "visitor" && <Link href="/sign-in?next=/studio/editor" className="inline-flex h-9 items-center rounded-[var(--radius-md)] bg-ink px-3 text-sm text-paper">Sign in</Link>}
            <Link href={`/mockups/${current!.mockupId}`} className="inline-flex h-9 items-center rounded-[var(--radius-md)] border border-line-strong px-3 text-sm">Buy on Etsy</Link>
            <Link href="/pricing" className="inline-flex h-9 items-center rounded-[var(--radius-md)] border border-line-strong px-3 text-sm">Membership</Link>
          </div>
        </div>
      ) : (
        <button disabled={!design || !current || Boolean(busy)} onClick={() => current && exportIds([current.id])} className="h-12 w-full rounded-[var(--radius-md)] bg-ink text-[15px] font-medium text-paper hover:bg-ink-2 disabled:opacity-50">
          Download {format.toUpperCase()}
        </button>
      )}
      <p className="text-xs leading-5 text-ink-3">Your artwork is placed exactly as uploaded — we only add the fabric’s light and folds.</p>
    </div>
  );

  // ---------------------------------------------------------------- grid ("upload once, preview everywhere")
  const Grid = (
    <PreviewGrid renderer={renderer} templates={visible} design={design} shared={shared} overrides={overrides}
      selected={selected} setSelected={setSelected} batchLimit={batchLimit} studioPro={studioPro}
      onEdit={(id, own) => { if (own) setOverrides((o) => ({ ...o, [id]: o[id] ?? shared })); setTemplateId(id); setMode("single"); }}
      onExport={(ids) => exportIds(ids)} busy={Boolean(busy)} bulkEnabled={props.bulkEnabled} />
  );

  const panels = { mockups: MockupsPanel, design: DesignPanel, adjust: AdjustPanel, export: ExportPanel } as const;

  return (
    <div className="flex h-dvh flex-col bg-paper">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
        <Link href="/studio" className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-sunken" aria-label="Back to Studio"><Icon d={I.back} /></Link>
        <input value={project.name} onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))} aria-label="Project name"
          className="h-9 min-w-0 max-w-[40vw] flex-1 rounded-md bg-transparent px-2 text-sm font-medium hover:bg-sunken focus:bg-sunken focus:outline-none sm:max-w-xs" />
        <div className="ml-auto flex items-center gap-1">
          <button onClick={undo} disabled={!history.past.length} className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-sunken disabled:opacity-30" aria-label="Undo"><Icon d={I.undo} /></button>
          <button onClick={redo} disabled={!history.future.length} className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-sunken disabled:opacity-30" aria-label="Redo"><Icon d={I.redo} /></button>
          <div className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <div className="hidden rounded-[var(--radius-md)] bg-sunken p-0.5 sm:flex" role="tablist" aria-label="View">
            <button role="tab" aria-selected={mode === "single"} onClick={() => setMode("single")} className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm ${mode === "single" ? "bg-surface shadow-sm" : "text-ink-3"}`}><Icon d={I.single} />Edit</button>
            <button role="tab" aria-selected={mode === "grid"} onClick={() => setMode("grid")} className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm ${mode === "grid" ? "bg-surface shadow-sm" : "text-ink-3"}`}><Icon d={I.grid} />All mockups</button>
          </div>
          <button onClick={saveProject} disabled={saving} className="ml-1 h-9 rounded-[var(--radius-md)] border border-line-strong px-3 text-sm hover:border-ink disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
        </div>
      </header>

      {/* Mobile view switch */}
      <div className="flex shrink-0 gap-1 border-b border-line bg-surface p-1 sm:hidden" role="tablist" aria-label="View">
        <button role="tab" aria-selected={mode === "single"} onClick={() => setMode("single")} className={`h-9 flex-1 rounded-md text-sm ${mode === "single" ? "bg-sunken font-medium" : "text-ink-3"}`}>Edit</button>
        <button role="tab" aria-selected={mode === "grid"} onClick={() => setMode("grid")} className={`h-9 flex-1 rounded-md text-sm ${mode === "grid" ? "bg-sunken font-medium" : "text-ink-3"}`}>All mockups</button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left panel (desktop) */}
        <aside className="hidden w-72 shrink-0 flex-col overflow-y-auto border-r border-line bg-surface p-4 lg:flex" aria-label="Mockups and designs">
          <section className="space-y-3"><h2 className="text-xs font-medium uppercase tracking-wide text-ink-3">Design</h2>{DesignPanel}</section>
          <section className="mt-6 space-y-3 border-t border-line pt-5"><h2 className="text-xs font-medium uppercase tracking-wide text-ink-3">Mockups</h2>{MockupsPanel}</section>
        </aside>

        {/* Workspace */}
        <main id="main" className="min-w-0 flex-1 overflow-y-auto">
          {mode === "single" ? (
            <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center p-3 sm:p-6">
              {current ? (
                <>
                  <Stage renderer={renderer} templateKey={preview && preview.id === templateId ? `prev:${templateId}` : null} base={preview?.id === templateId ? preview.base : null}
                    spec={preview?.id === templateId ? preview.spec : null} artKey={design?.key ?? null} artAspect={artAspect} placement={placement}
                    onPlacement={setPlacementLive} onCommit={commit} showGuides={guides} version={version}
                    className="w-[min(100%,calc((100dvh-15rem)*var(--ar)))] md:w-[min(100%,calc((100dvh-9rem)*var(--ar)))]" />
                  <p className="mt-2 truncate text-xs text-ink-3">{current.title}{locked && " · preview only"}</p>
                  {!design && (
                    <button onClick={() => fileInput.current?.click()} className="mt-3 inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-ink px-5 text-sm font-medium text-paper lg:hidden">
                      <Icon d={I.upload} /> Upload your design
                    </button>
                  )}
                </>
              ) : loadingTemplates ? <p className="text-sm text-ink-3">Loading Studio…</p> : (
                <div className="text-center"><p className="font-display text-3xl">No Studio-ready mockups yet</p><p className="mt-2 text-sm text-ink-3">New templates are being prepared.</p></div>
              )}
            </div>
          ) : Grid}
        </main>

        {/* Right panel (desktop) */}
        {mode === "single" && (
          <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-line bg-surface p-5 md:block" aria-label="Position and export">
            <h2 className="mb-4 text-xs font-medium uppercase tracking-wide text-ink-3">Position</h2>
            {AdjustPanel}
            <h2 className="mb-4 mt-8 border-t border-line pt-6 text-xs font-medium uppercase tracking-wide text-ink-3">Export</h2>
            {ExportPanel}
          </aside>
        )}
      </div>

      {/* Mobile bottom navigation + sheet */}
      <nav className="grid shrink-0 grid-cols-4 border-t border-line bg-surface md:hidden" aria-label="Studio tools" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {(["mockups", "design", "adjust", "export"] as const).map((t) => (
          <button key={t} onClick={() => setMobileTab((c) => (c === t ? null : t))} aria-expanded={mobileTab === t}
            className={`h-14 text-[13px] capitalize ${mobileTab === t ? "font-semibold text-ink" : "text-ink-3"} ${t === "mockups" || t === "design" ? "lg:hidden" : ""}`}>
            {t === "adjust" ? "Position" : t}
          </button>
        ))}
      </nav>
      {mobileTab && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={mobileTab}>
          <button className="absolute inset-0 bg-ink/20" aria-label="Close" onClick={() => setMobileTab(null)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[70dvh] overflow-y-auto rounded-t-[var(--radius-xl)] bg-surface p-4 pb-8 shadow-[var(--shadow-pop)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
            {panels[mobileTab]}
          </div>
        </div>
      )}

      {/* Progress + toast */}
      {busy && (
        <div className="fixed inset-x-0 bottom-20 z-50 mx-auto w-[min(92vw,420px)] rounded-[var(--radius-lg)] border border-line bg-surface p-4 shadow-[var(--shadow-pop)]" role="status" aria-live="polite">
          <div className="flex items-center justify-between text-sm"><span>{busy.label}</span><span className="tabular-nums text-ink-3">{busy.done}/{busy.total}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full bg-ink transition-all" style={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%` }} /></div>
          {busy.total > 1 && <button onClick={() => { cancelRef.current = true; }} className="mt-3 text-sm text-ink-3 underline">Cancel</button>}
        </div>
      )}
      {toast && (
        <div className={`fixed inset-x-0 top-16 z-50 mx-auto w-fit max-w-[92vw] rounded-[var(--radius-md)] px-4 py-2.5 text-sm shadow-[var(--shadow-pop)] ${toast.tone === "ok" ? "bg-ink text-paper" : "bg-danger text-white"}`} role="status" aria-live="polite">{toast.text}</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
function PreviewGrid(props: {
  renderer: StudioRenderer | null; templates: TemplateItem[]; design: Design | null; shared: Placement; overrides: Record<string, Placement>;
  selected: Set<string>; setSelected: (s: Set<string>) => void; batchLimit: number; studioPro: boolean;
  onEdit: (id: string, ownPosition: boolean) => void; onExport: (ids: string[]) => void; busy: boolean; bulkEnabled: boolean;
}) {
  const { renderer, templates, design, shared, overrides, selected, setSelected } = props;
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const sig = `${design?.key}|${JSON.stringify(shared)}|${JSON.stringify(overrides)}`;
  const ids = templates.map((t) => t.id).join(",");

  useEffect(() => {
    if (!renderer || !design) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      for (const t of templates) {
        if (!alive) return;
        try {
          const j = await (await fetch(`/api/studio/templates/${t.id}/assets?res=preview`)).json();
          if (!j.ok) continue;
          const [base, mask] = await Promise.all([decodeImage(j.base), j.mask ? decodeImage(j.mask) : Promise.resolve(null)]);
          await renderer.setTemplate(`grid:${t.id}`, base, j.template.spec, mask, { maxWidth: 520, transfer: true });
          const px = await renderer.renderPixels(`grid:${t.id}`, design.key, overrides[t.id] ?? shared);
          await renderer.dispose(`grid:${t.id}`);
          const c = Object.assign(document.createElement("canvas"), { width: px.width, height: px.height });
          c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
          const url = c.toDataURL("image/jpeg", 0.85);
          if (alive) setThumbs((s) => ({ ...s, [t.id]: url }));
        } catch { /* keep going */ }
      }
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderer, sig, ids]);

  if (!design) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div><p className="font-display text-3xl">Upload once, see it everywhere</p><p className="mt-2 text-sm text-ink-3">Add your design and it appears on every Studio-ready mockup at once.</p></div>
      </div>
    );
  }
  const exportable = templates.filter((t) => t.access);
  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id); else n.add(id);
    setSelected(n);
  };
  const count = selected.size;
  const over = count > props.batchLimit;

  return (
    <div className="p-3 pb-28 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-2"><span className="font-medium text-ink">{templates.length}</span> mockups · {exportable.length} you can export</p>
        <div className="flex gap-2">
          <button onClick={() => setSelected(new Set(exportable.slice(0, Number.isFinite(props.batchLimit) ? props.batchLimit : undefined).map((t) => t.id)))} className="h-9 rounded-md border border-line-strong px-3 text-sm">Select all</button>
          {count > 0 && <button onClick={() => setSelected(new Set())} className="h-9 rounded-md px-3 text-sm text-ink-3">Clear</button>}
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {templates.map((t) => {
          const on = selected.has(t.id);
          return (
            <li key={t.id} className={`overflow-hidden rounded-[var(--radius-lg)] border-2 bg-surface ${on ? "border-ink" : "border-line"}`}>
              <div className="relative">
                {thumbs[t.id] ? <img src={thumbs[t.id]} alt={`${t.title} with your design`} className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] w-full animate-pulse bg-sunken" />}
                {t.access ? (
                  <label className="absolute left-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-md bg-surface/95 shadow-sm">
                    <input type="checkbox" checked={on} onChange={() => toggle(t.id)} aria-label={`Select ${t.title}`} className="h-4 w-4 accent-ink" />
                  </label>
                ) : <span className="absolute left-2 top-2 rounded-full bg-surface/95 px-2 py-0.5 text-[11px] text-ink-3">Preview only</span>}
                {overrides[t.id] && <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[11px] text-white">Own position</span>}
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                <span className="min-w-0 truncate text-xs text-ink-2">{t.color} · {t.view}</span>
                <button onClick={() => props.onEdit(t.id, true)} className="shrink-0 text-xs font-medium underline underline-offset-4">Adjust</button>
              </div>
            </li>
          );
        })}
      </ul>
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 mx-auto flex w-[min(94vw,560px)] items-center justify-between gap-3 rounded-[var(--radius-lg)] bg-ink px-4 py-3 text-paper shadow-[var(--shadow-pop)] md:bottom-6">
          <span className="text-sm">{count} selected{over && <span className="block text-xs text-paper/70">{props.studioPro ? `Your plan exports up to ${props.batchLimit} at once.` : "Several at once is a Studio Pro feature."}</span>}</span>
          {over && !props.studioPro ? (
            <Link href="/pricing" className="h-9 shrink-0 rounded-md bg-paper px-3 text-sm leading-9 text-ink">See Membership</Link>
          ) : (
            <button disabled={props.busy || over || (!props.bulkEnabled && count > 1)} onClick={() => props.onExport([...selected])} className="h-9 shrink-0 rounded-md bg-paper px-4 text-sm font-medium text-ink disabled:opacity-50">
              Download {count > 1 ? "ZIP" : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
