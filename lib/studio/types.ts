/** ICONARY Studio template spec (stored in studio_templates.spec). Version 1. */

export type Point = [number, number];

export type TemplateSpec = {
  version: 1;
  /** Full-resolution base image size in pixels. */
  base: { width: number; height: number };
  /** Printable area corners, normalized 0..1 in base-image coordinates: top-left, top-right, bottom-right, bottom-left. */
  printArea: { quad: [Point, Point, Point, Point] };
  /** Fabric light applied to the artwork. strength 0 = flat print, 1 = full fabric shading. highlights 0..1. */
  shading: { strength: number; highlights: number };
  /** How strongly folds bend the artwork, in pixels at full resolution. */
  displacement: { strength: number };
  /** Ink opacity (1 = solid print). */
  inkOpacity: number;
  /** Templates in the same group share artwork placement (e.g. "c1717-front"). */
  placementGroup?: string | null;
  /** Whether an occlusion mask image exists (white = artwork visible). */
  hasMask?: boolean;
};

/** Artwork placement, normalized to the print area (shared across templates in a placement group). */
export type Placement = {
  /** Artwork center, 0..1 across the print area. */
  x: number;
  y: number;
  /** Artwork width as a fraction of the print-area width. */
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
};

export const DEFAULT_PLACEMENT: Placement = { x: 0.5, y: 0.45, scale: 0.8, rotation: 0 };

export function defaultSpec(width: number, height: number): TemplateSpec {
  return {
    version: 1,
    base: { width, height },
    printArea: { quad: [[0.36, 0.3], [0.64, 0.3], [0.64, 0.6], [0.36, 0.6]] },
    shading: { strength: 0.85, highlights: 0.35 },
    displacement: { strength: 4 },
    inkOpacity: 0.96,
    placementGroup: null,
    hasMask: false,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Validates/normalizes untrusted spec JSON (from the admin editor or the database). */
export function parseSpec(input: unknown): TemplateSpec {
  const s = input as Partial<TemplateSpec> | null;
  if (!s || s.version !== 1) throw new Error("Unsupported template spec");
  const q = s.printArea?.quad;
  if (!Array.isArray(q) || q.length !== 4 || q.some((p) => !Array.isArray(p) || p.length !== 2 || p.some((n) => typeof n !== "number" || !Number.isFinite(n)))) {
    throw new Error("Print area must have four corner points");
  }
  const w = Math.round(Number(s.base?.width));
  const h = Math.round(Number(s.base?.height));
  if (!(w > 0 && h > 0 && w <= 12000 && h <= 12000)) throw new Error("Invalid base size");
  return {
    version: 1,
    base: { width: w, height: h },
    printArea: { quad: q.map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)]) as TemplateSpec["printArea"]["quad"] },
    shading: { strength: clamp(Number(s.shading?.strength ?? 0.85), 0, 1), highlights: clamp(Number(s.shading?.highlights ?? 0.35), 0, 1) },
    displacement: { strength: clamp(Number(s.displacement?.strength ?? 4), 0, 30) },
    inkOpacity: clamp(Number(s.inkOpacity ?? 0.96), 0.3, 1),
    placementGroup: typeof s.placementGroup === "string" && s.placementGroup.trim() ? s.placementGroup.trim().slice(0, 60) : null,
    hasMask: Boolean(s.hasMask),
  };
}

export function parsePlacement(input: unknown): Placement {
  const p = (input ?? {}) as Partial<Placement>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    x: clamp(num(p.x, DEFAULT_PLACEMENT.x), -0.5, 1.5),
    y: clamp(num(p.y, DEFAULT_PLACEMENT.y), -0.5, 1.5),
    scale: clamp(num(p.scale, DEFAULT_PLACEMENT.scale), 0.05, 3),
    rotation: ((num(p.rotation, 0) % 360) + 360) % 360,
  };
}
