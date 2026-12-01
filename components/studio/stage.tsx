"use client";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { apply, artworkCornersUV, invert, quadAspect, quadToPixels, squareToQuad } from "@/lib/studio/geometry";
import type { RGBAImage } from "@/lib/studio/render";
import type { Placement, Point, TemplateSpec } from "@/lib/studio/types";
import type { RenderPatch, StudioRenderer } from "@/lib/studio/client";

type Quad = [Point, Point, Point, Point];

export type StageProps = {
  renderer: StudioRenderer | null;
  templateKey: string | null;
  /** Preview base pixels (same image the worker prepared under templateKey). */
  base: RGBAImage | null;
  spec: TemplateSpec | null;
  artKey: string | null;
  artAspect: number | null;
  placement: Placement;
  onPlacement?: (p: Placement) => void;
  onCommit?: (p: Placement) => void;
  showGuides?: boolean;
  /** Admin: edit the print-area corners instead of the artwork. */
  editQuad?: boolean;
  onQuad?: (q: Quad) => void;
  onQuadCommit?: (q: Quad) => void;
  /** Bumped when the worker template changes (forces a re-render). */
  version?: number;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
};

type Drag =
  | { kind: "move"; startUV: Point; start: Placement }
  | { kind: "scale"; start: Placement; startDist: number; center: Point }
  | { kind: "rotate"; start: Placement; startAngle: number; center: Point }
  | { kind: "pinch"; start: Placement; startDist: number; startAngle: number }
  | { kind: "corner"; index: number }
  | null;

export function Stage(props: StageProps) {
  const { renderer, templateKey, base, spec, artKey, artAspect, placement, showGuides = true, editQuad = false } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>(null);
  const pointers = useRef(new Map<number, Point>());
  const latest = useRef(placement);
  useEffect(() => { latest.current = placement; }, [placement]);

  const geo = useMemo(() => {
    if (!base || !spec) return null;
    const q = quadToPixels(spec.printArea.quad, base.width, base.height);
    const H = squareToQuad(q);
    let Hinv;
    try { Hinv = invert(H); } catch { return null; }
    return { q, H, Hinv, aspect: quadAspect(q) };
  }, [base, spec]);

  // Draw the base photo whenever it changes.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !base) return;
    c.width = base.width;
    c.height = base.height;
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(base.data), base.width, base.height), 0, 0);
  }, [base]);

  // Live render of the artwork on the fabric.
  useEffect(() => {
    if (!renderer || !templateKey || !base || editQuad && !artKey) return;
    renderer.renderLive(templateKey, artKey ?? "__none__", placement, (p: RenderPatch) => {
      const c = canvasRef.current;
      if (!c || c.width !== base.width) return;
      c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), p.bbox.x0, p.bbox.y0);
    });
  }, [renderer, templateKey, artKey, placement, base, editQuad, props.version, spec]);

  const toPx = useCallback((clientX: number, clientY: number): Point => {
    const r = wrapRef.current!.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * base!.width, ((clientY - r.top) / r.height) * base!.height];
  }, [base]);

  const centerPx = useCallback((p: Placement): Point => apply(geo!.H, p.x, p.y), [geo]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!geo || !base) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const pt = toPx(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, pt);
    const role = (e.target as Element).getAttribute("data-handle");
    if (editQuad) {
      if (role?.startsWith("corner-")) drag.current = { kind: "corner", index: Number(role.slice(7)) };
      return;
    }
    if (!artKey) return;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", start: latest.current, startDist: Math.hypot(b[0] - a[0], b[1] - a[1]), startAngle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      return;
    }
    const c = centerPx(latest.current);
    if (role === "scale") drag.current = { kind: "scale", start: latest.current, startDist: Math.hypot(pt[0] - c[0], pt[1] - c[1]), center: c };
    else if (role === "rotate") drag.current = { kind: "rotate", start: latest.current, startAngle: Math.atan2(pt[1] - c[1], pt[0] - c[0]), center: c };
    else drag.current = { kind: "move", startUV: apply(geo.Hinv, pt[0], pt[1]), start: latest.current };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!geo || !base || !pointers.current.has(e.pointerId)) return;
    const pt = toPx(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, pt);
    const d = drag.current;
    if (!d) return;
    if (d.kind === "corner") {
      const q = spec!.printArea.quad.map((p) => [...p]) as Quad;
      q[d.index] = [Math.min(1, Math.max(0, pt[0] / base.width)), Math.min(1, Math.max(0, pt[1] / base.height))];
      props.onQuad?.(q);
      return;
    }
    let next = latest.current;
    if (d.kind === "move") {
      const uv = apply(geo.Hinv, pt[0], pt[1]);
      next = { ...d.start, x: d.start.x + uv[0] - d.startUV[0], y: d.start.y + uv[1] - d.startUV[1] };
    } else if (d.kind === "scale") {
      const dist = Math.hypot(pt[0] - d.center[0], pt[1] - d.center[1]);
      next = { ...d.start, scale: Math.min(3, Math.max(0.05, d.start.scale * (dist / Math.max(1, d.startDist)))) };
    } else if (d.kind === "rotate") {
      const ang = Math.atan2(pt[1] - d.center[1], pt[0] - d.center[0]);
      let deg = d.start.rotation + ((ang - d.startAngle) * 180) / Math.PI;
      deg = ((deg % 360) + 360) % 360;
      if (!e.shiftKey) for (const snap of [0, 90, 180, 270, 360]) if (Math.abs(deg - snap) < 3) deg = snap % 360;
      next = { ...d.start, rotation: deg };
    } else if (d.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      next = {
        ...d.start,
        scale: Math.min(3, Math.max(0.05, d.start.scale * (dist / Math.max(1, d.startDist)))),
        rotation: (((d.start.rotation + ((ang - d.startAngle) * 180) / Math.PI) % 360) + 360) % 360,
      };
    }
    props.onPlacement?.(next);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (pointers.current.size === 0) {
      drag.current = null;
      if (d?.kind === "corner") props.onQuadCommit?.(spec!.printArea.quad as Quad);
      else if (d) props.onCommit?.(latest.current);
    } else if (d?.kind === "pinch") {
      drag.current = null;
      props.onCommit?.(latest.current);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (editQuad || !artKey) return;
    const p = latest.current;
    const next = { ...p, scale: Math.min(3, Math.max(0.05, p.scale * Math.exp(-e.deltaY * 0.0015))) };
    props.onPlacement?.(next);
    props.onCommit?.(next);
  };

  // Non-passive wheel listener so the page doesn't scroll while resizing artwork.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const stop = (ev: WheelEvent) => { if (!editQuad && artKey) ev.preventDefault(); };
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, [editQuad, artKey]);

  if (!base || !spec || !geo) {
    return <div className={`grid aspect-[4/5] w-full place-items-center rounded-[var(--radius-lg)] bg-sunken text-sm text-ink-3 ${props.className ?? ""}`}>Loading mockup…</div>;
  }

  const unit = base.width / 400; // handle size relative to the image
  const art = artKey && artAspect ? artworkCornersUV(placement, artAspect, geo.aspect).map(([u, v]) => apply(geo.H, u, v)) : null;
  const top = art ? [(art[0][0] + art[1][0]) / 2, (art[0][1] + art[1][1]) / 2] : null;
  const c = art ? centerPx(placement) : null;
  const rotHandle = top && c ? (() => { const dx = top[0] - c[0], dy = top[1] - c[1]; const len = Math.hypot(dx, dy) || 1; return [top[0] + (dx / len) * unit * 9, top[1] + (dy / len) * unit * 9]; })() : null;

  return (
    <div
      ref={wrapRef}
      className={`relative select-none overflow-hidden rounded-[var(--radius-lg)] bg-sunken ${props.className ?? ""}`}
      style={{ aspectRatio: `${base.width} / ${base.height}`, touchAction: "none", ["--ar" as string]: base.width / base.height, ...props.style }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      role="application"
      aria-label={props.label ?? "Mockup preview. Drag to move your design, use the handles to resize and rotate."}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <svg viewBox={`0 0 ${base.width} ${base.height}`} className="absolute inset-0 h-full w-full" aria-hidden>
        {(showGuides || editQuad) && (
          <polygon points={geo.q.map((p) => p.join(",")).join(" ")} fill={editQuad ? "rgba(31,61,51,0.08)" : "none"}
            stroke={editQuad ? "#1f3d33" : "rgba(27,26,24,0.45)"} strokeWidth={unit * (editQuad ? 0.8 : 0.5)} strokeDasharray={editQuad ? undefined : `${unit * 2} ${unit * 2}`} />
        )}
        {editQuad && geo.q.map((p, i) => (
          <circle key={i} data-handle={`corner-${i}`} cx={p[0]} cy={p[1]} r={unit * 3.5} fill="#ffffff" stroke="#1f3d33" strokeWidth={unit * 0.9} style={{ cursor: "grab" }} />
        ))}
        {!editQuad && art && c && rotHandle && top && (
          <g>
            <polygon points={art.map((p) => p.join(",")).join(" ")} fill="transparent" stroke="#1b1a18" strokeWidth={unit * 0.5} style={{ cursor: "move" }} />
            <line x1={top[0]} y1={top[1]} x2={rotHandle[0]} y2={rotHandle[1]} stroke="#1b1a18" strokeWidth={unit * 0.5} />
            <circle data-handle="rotate" cx={rotHandle[0]} cy={rotHandle[1]} r={unit * 3} fill="#ffffff" stroke="#1b1a18" strokeWidth={unit * 0.6} style={{ cursor: "grab" }} />
            {art.map((p, i) => (
              <rect key={i} data-handle="scale" x={p[0] - unit * 2.4} y={p[1] - unit * 2.4} width={unit * 4.8} height={unit * 4.8} rx={unit} fill="#ffffff" stroke="#1b1a18" strokeWidth={unit * 0.6} style={{ cursor: "nwse-resize" }} />
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}
