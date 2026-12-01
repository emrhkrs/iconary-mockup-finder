"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Stage } from "@/components/studio/stage";
import { decodeImage, sampleArtwork, sharedRenderer, type StudioRenderer } from "@/lib/studio/client";
import { isConvexQuad } from "@/lib/studio/geometry";
import type { RGBAImage } from "@/lib/studio/render";
import { DEFAULT_PLACEMENT, type Placement, type Point, type TemplateSpec } from "@/lib/studio/types";
import { browserDb } from "@/lib/supabase/browser";

type Tpl = { id: string; status: "draft" | "published"; spec: TemplateSpec; title: string; fileNumber: string; hasBase: boolean; hasMask: boolean; placementGroup: string | null };
type Quad = [Point, Point, Point, Point];

export function TemplateEditor({ id }: { id: string }) {
  const [renderer] = useState<StudioRenderer | null>(() => sharedRenderer());
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [catalogImage, setCatalogImage] = useState<string | null>(null);
  const [base, setBase] = useState<RGBAImage | null>(null);
  const [mask, setMask] = useState<RGBAImage | null>(null);
  const [spec, setSpec] = useState<TemplateSpec | null>(null);
  const [version, setVersion] = useState(0);
  const [art, setArt] = useState<{ key: string; aspect: number } | null>(null);
  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const [editQuad, setEditQuad] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [presets, setPresets] = useState<{ id: number; name: string; spec: TemplateSpec }[]>([]);
  const baseInput = useRef<HTMLInputElement>(null);
  const maskInput = useRef<HTMLInputElement>(null);
  const artInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => { void renderer?.reset(); }, [renderer]);

  const fetchData = useCallback(async () => {
    const j = await (await fetch(`/api/admin/studio/templates/${id}`)).json();
    if (!j.ok) return { error: j.message as string };
    const [b, m] = await Promise.all([j.preview ? decodeImage(j.preview) : null, j.maskPreview ? decodeImage(j.maskPreview) : null]);
    return { tpl: j.template as Tpl, catalogImage: j.catalogImage as string | null, base: b, mask: m };
  }, [id]);

  const apply = useCallback((d: Awaited<ReturnType<typeof fetchData>>) => {
    if ("error" in d) return setMsg({ tone: "err", text: d.error ?? "Couldn’t load template" });
    setTpl(d.tpl); setSpec(d.tpl.spec); setCatalogImage(d.catalogImage); setBase(d.base); setMask(d.mask); setDirty(false);
  }, []);

  const load = useCallback(async () => apply(await fetchData()), [apply, fetchData]);

  useEffect(() => {
    let alive = true;
    fetchData().then((d) => { if (alive) apply(d); });
    fetch("/api/admin/studio/presets").then((r) => r.json()).then((j) => { if (alive) setPresets(j.presets ?? []); });
    return () => { alive = false; };
  }, [fetchData, apply]);

  // Sample artwork so the admin sees realistic results while adjusting.
  useEffect(() => {
    if (!renderer || art) return;
    const img = sampleArtwork();
    const aspect = img.width / img.height;
    void renderer.setArt("sample", img).then(() => setArt({ key: "sample", aspect }));
  }, [renderer, art]);

  // Re-prepare the template in the worker when the base or settings change (debounced).
  useEffect(() => {
    if (!renderer || !base || !spec || !isConvexQuad(spec.printArea.quad)) return;
    const t = window.setTimeout(async () => {
      try {
        await renderer.setTemplate("admin", base, spec, mask);
        setVersion((v) => v + 1);
      } catch { /* invalid quad while dragging */ }
    }, 120);
    return () => window.clearTimeout(t);
  }, [renderer, base, mask, spec]);

  const update = (patch: Partial<TemplateSpec>) => { setSpec((s) => (s ? { ...s, ...patch } : s)); setDirty(true); };

  async function upload(kind: "base" | "mask", file: File) {
    if (kind === "base" && tpl?.hasMask && !confirm("Replacing the photo removes the current mask. Continue?")) return;
    setBusy(kind === "base" ? "Uploading photo…" : "Uploading mask…");
    try {
      const u = await (await fetch(`/api/admin/studio/templates/${id}/upload-url`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) })).json();
      if (!u.ok) throw new Error(u.message);
      const up = await browserDb().storage.from("templates").uploadToSignedUrl(u.path, u.token, file, { contentType: file.type });
      if (up.error) throw up.error;
      await process(kind, "upload");
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      setBusy(null);
    }
  }

  async function process(kind: "base" | "mask", source: "upload" | "catalog") {
    setBusy("Processing image…");
    const j = await (await fetch(`/api/admin/studio/templates/${id}/process`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, source }) })).json();
    setBusy(null);
    if (!j.ok) return setMsg({ tone: "err", text: j.message });
    setMsg({ tone: "ok", text: kind === "base" ? `Photo ready (${j.width}×${j.height}px)` : "Mask added" });
    await load();
  }

  async function save(status?: "draft" | "published") {
    if (!spec) return;
    if (!isConvexQuad(spec.printArea.quad)) return setMsg({ tone: "err", text: "The print area corners cross over." });
    setBusy("Saving…");
    const j = await (await fetch(`/api/admin/studio/templates/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ spec, ...(status ? { status } : {}) }) })).json();
    setBusy(null);
    if (!j.ok) return setMsg({ tone: "err", text: j.message });
    setMsg({ tone: "ok", text: status === "published" ? "Published — customers can use this template now" : status === "draft" ? "Unpublished" : "Saved" });
    await load();
  }

  async function savePreset() {
    const name = prompt("Preset name (e.g. “C1717 front — chest”)");
    if (!name || !spec) return;
    const j = await (await fetch("/api/admin/studio/presets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, spec }) })).json();
    setMsg(j.ok ? { tone: "ok", text: "Preset saved" } : { tone: "err", text: j.message });
    if (j.ok) fetch("/api/admin/studio/presets").then((r) => r.json()).then((x) => setPresets(x.presets ?? []));
  }

  function applyPreset(pid: string) {
    const p = presets.find((x) => String(x.id) === pid);
    if (!p || !spec) return;
    update({ printArea: p.spec.printArea, shading: p.spec.shading, displacement: p.spec.displacement, inkOpacity: p.spec.inkOpacity, placementGroup: p.spec.placementGroup });
  }

  async function onArtFile(f: File) {
    if (!renderer) return;
    const img = await decodeImage(f);
    const aspect = img.width / img.height;
    await renderer.setArt("custom", img);
    setArt({ key: "custom", aspect });
  }

  if (!tpl || !spec) return <p className="text-sm text-ink-3">Loading template…</p>;
  const slider = (label: string, value: number, min: number, max: number, step: number, on: (v: number) => void, hint?: string) => (
    <div>
      <label className="flex justify-between text-sm"><span>{label}</span><span className="tabular-nums text-ink-3">{value}</span></label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} className="mt-1.5 w-full accent-ink" aria-label={label} />
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin/studio" className="text-sm text-ink-3 underline">← Studio templates</Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{tpl.title}</h1>
          <p className="text-sm text-ink-3">{tpl.fileNumber} · <span className={tpl.status === "published" ? "text-success" : "text-warning"}>{tpl.status}</span>{dirty && " · unsaved changes"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => save()} disabled={!dirty || Boolean(busy)} className="h-10 rounded-md border border-line-strong bg-surface px-4 text-sm disabled:opacity-40">Save</button>
          {tpl.status === "published"
            ? <button onClick={() => save("draft")} disabled={Boolean(busy)} className="h-10 rounded-md border border-danger/30 bg-surface px-4 text-sm text-danger">Unpublish</button>
            : <button onClick={() => save("published")} disabled={!tpl.hasBase || Boolean(busy)} className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-white disabled:opacity-40">Save & publish</button>}
        </div>
      </div>
      {msg && <p role="status" className={`rounded-md px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{msg.text}</p>}
      {busy && <p className="text-sm text-ink-3" role="status">{busy}</p>}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-3">
          {base ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="flex rounded-md bg-sunken p-0.5 text-sm" role="tablist">
                  <button role="tab" aria-selected={editQuad} onClick={() => setEditQuad(true)} className={`h-8 rounded px-3 ${editQuad ? "bg-surface shadow-sm" : "text-ink-3"}`}>Edit print area</button>
                  <button role="tab" aria-selected={!editQuad} onClick={() => setEditQuad(false)} className={`h-8 rounded px-3 ${!editQuad ? "bg-surface shadow-sm" : "text-ink-3"}`}>Test placement</button>
                </div>
                <input ref={artInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onArtFile(f); }} />
                <button onClick={() => artInput.current?.click()} className="h-8 rounded-md border border-line-strong px-3 text-sm">Test with my own design</button>
              </div>
              <div className="mx-auto max-w-2xl">
                <Stage renderer={renderer} templateKey={version > 0 ? "admin" : null} base={base} spec={spec} artKey={art?.key ?? null} artAspect={art?.aspect ?? null}
                  placement={placement} onPlacement={setPlacement} onCommit={setPlacement} version={version} showGuides editQuad={editQuad}
                  onQuad={(q: Quad) => update({ printArea: { quad: q } })} label="Template preview. Drag the four corners to set the printable area." />
              </div>
              <p className="mt-2 text-center text-xs text-ink-3">{editQuad ? "Drag the four corners onto the printable area of the garment (follow the fabric’s perspective)." : "Drag the sample design to check how it sits and how the fabric light looks."}</p>
            </>
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div className="space-y-3">
                <p className="font-medium">Add the mockup photo to start</p>
                <p className="mx-auto max-w-sm text-sm text-ink-3">Upload the clean, full-resolution photo (no text or watermark). Large files go straight to private storage.</p>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <section className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="font-semibold">Photo</h2>
            <input ref={baseInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("base", f); e.target.value = ""; }} />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => baseInput.current?.click()} className="h-9 rounded-md bg-ink px-3 text-sm text-paper">{tpl.hasBase ? "Replace photo" : "Upload photo"}</button>
              {catalogImage && <button onClick={() => process("base", "catalog")} className="h-9 rounded-md border border-line-strong px-3 text-sm">Use catalog image</button>}
            </div>
            {tpl.hasBase && <p className="text-xs text-ink-3">Full resolution {spec.base.width}×{spec.base.height}px</p>}
            <p className="text-xs text-ink-3">Catalog images are often smaller and may contain text — the original photo gives sharper exports.</p>
          </section>

          <section className="space-y-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="font-semibold">Fabric realism</h2>
            {slider("Fabric shading", spec.shading.strength, 0, 1, 0.05, (v) => update({ shading: { ...spec.shading, strength: v } }), "How much the garment’s shadows and folds darken the print.")}
            {slider("Highlights", spec.shading.highlights, 0, 1, 0.05, (v) => update({ shading: { ...spec.shading, highlights: v } }))}
            {slider("Fold distortion", spec.displacement.strength, 0, 20, 1, (v) => update({ displacement: { strength: v } }), "Bends the artwork along folds. Keep low for flat garments.")}
            {slider("Ink opacity", spec.inkOpacity, 0.5, 1, 0.01, (v) => update({ inkOpacity: v }), "Slightly below 1 lets fabric texture show through, like real print.")}
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="font-semibold">Hands, hair & objects (mask)</h2>
            <p className="text-xs text-ink-3">Optional PNG the same size as the photo: white where the design may show, black where something covers the shirt.</p>
            <input ref={maskInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("mask", f); e.target.value = ""; }} />
            <div className="flex gap-2">
              <button onClick={() => maskInput.current?.click()} disabled={!tpl.hasBase} className="h-9 rounded-md border border-line-strong px-3 text-sm disabled:opacity-40">{tpl.hasMask ? "Replace mask" : "Upload mask"}</button>
              {tpl.hasMask && <button onClick={async () => { await fetch(`/api/admin/studio/templates/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ removeMask: true }) }); await load(); }} className="h-9 rounded-md px-3 text-sm text-danger">Remove</button>}
            </div>
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 className="font-semibold">Reuse</h2>
            <label className="block text-sm">Placement group
              <input value={spec.placementGroup ?? ""} onChange={(e) => update({ placementGroup: e.target.value })} placeholder="e.g. c1717-front" className="mt-1 h-9 w-full rounded-md border border-line-strong px-2 text-sm" />
            </label>
            <p className="text-xs text-ink-3">Mockups in the same group share the customer’s design position.</p>
            <div className="flex gap-2">
              <select onChange={(e) => { applyPreset(e.target.value); e.target.value = ""; }} defaultValue="" className="h-9 flex-1 rounded-md border border-line-strong px-2 text-sm" aria-label="Apply preset">
                <option value="" disabled>Apply a preset…</option>
                {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button onClick={savePreset} className="h-9 rounded-md border border-line-strong px-3 text-sm">Save as preset</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
