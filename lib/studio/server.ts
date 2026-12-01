import "server-only";
import sharp from "sharp";
import { adminDb } from "@/lib/supabase/admin";
import { accessMap, hasOwner, mockupAccess, type AccessReason, type Viewer } from "@/lib/access/viewer";
import { parseSpec, type TemplateSpec } from "@/lib/studio/types";

export const PREVIEW_WIDTH = 1000;
const MAX_EDGE = 8000;
const MAX_PIXELS = 40_000_000;

// ---------------------------------------------------------------------------
// Image processing (all uploads are decoded and re-encoded; nothing is trusted as-is)
// ---------------------------------------------------------------------------

export class ImageRejected extends Error {}

/** Validates an uploaded artwork and re-encodes it as PNG (keeps transparency, drops metadata/payloads). */
export async function normalizeArtwork(input: Buffer) {
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new ImageRejected("This file isn’t a readable image. Use PNG, JPG or WebP.");
  }
  if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) throw new ImageRejected("Use a PNG, JPG or WebP file.");
  if (!meta.width || !meta.height) throw new ImageRejected("Couldn’t read the image size.");
  if (meta.width > MAX_EDGE || meta.height > MAX_EDGE) throw new ImageRejected(`Images can be up to ${MAX_EDGE}px on each side.`);
  if (meta.width < 200 || meta.height < 200) throw new ImageRejected("This image is too small to print well (minimum 200px).");
  const png = await sharp(input, { limitInputPixels: MAX_PIXELS }).rotate().png({ compressionLevel: 8 }).toBuffer({ resolveWithObject: true });
  return { buffer: png.data, width: png.info.width, height: png.info.height, hasAlpha: Boolean(meta.hasAlpha), format: meta.format };
}

/** Converts an admin-supplied mockup photo into a full-resolution base and a ~1000px preview. */
export async function processBaseImage(input: Buffer) {
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new ImageRejected("Unreadable image.");
  }
  if (!meta.format || !["png", "jpeg", "webp", "svg"].includes(meta.format)) throw new ImageRejected("Use a PNG, JPG or WebP file.");
  const pipeline = () => sharp(input, { limitInputPixels: MAX_PIXELS, density: 144 }).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" });
  const full = await pipeline().jpeg({ quality: 92, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  const preview = await sharp(full.data).resize({ width: Math.min(PREVIEW_WIDTH, full.info.width) }).jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  return { full: full.data, preview: preview.data, width: full.info.width, height: full.info.height, previewWidth: preview.info.width, previewHeight: preview.info.height };
}

/** Converts a mask (white = artwork visible) to grayscale PNGs at base and preview size. */
export async function processMask(input: Buffer, width: number, height: number, previewWidth: number, previewHeight: number) {
  const toGray = (w: number, h: number) =>
    sharp(input, { limitInputPixels: MAX_PIXELS }).rotate().resize(w, h, { fit: "fill" }).flatten({ background: "#000000" }).grayscale().png().toBuffer();
  return { full: await toGray(width, height), preview: await toGray(previewWidth, previewHeight) };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export type StudioTemplate = {
  id: string;
  mockupId: number;
  status: "draft" | "published";
  spec: TemplateSpec;
  placementGroup: string | null;
  title: string;
  fileNumber: string;
  color: string | null;
  view: string | null;
  brand: string | null;
  productType: string | null;
  garment: string | null;
  previewImage: string | null;
  hasBase: boolean;
  hasMask: boolean;
  access: AccessReason | null;
};

type Row = {
  id: string; mockup_id: number; status: "draft" | "published"; spec: unknown; placement_group: string | null;
  base_path: string | null; mask_path: string | null;
  mockups: { file_number: string; title: string | null; color: string | null; view: string | null; brand: string | null; product_type: string | null; preview_image: string | null; garment_models: { code: string } | null } | null;
};

const SELECT = "id, mockup_id, status, spec, placement_group, base_path, mask_path, mockups(file_number, title, color, view, brand, product_type, preview_image, garment_models(code))";

function toTemplate(r: Row, access: AccessReason | null): StudioTemplate {
  const m = r.mockups;
  return {
    id: r.id, mockupId: Number(r.mockup_id), status: r.status, spec: parseSpec(r.spec), placementGroup: r.placement_group,
    title: m?.title ?? m?.file_number ?? "Mockup", fileNumber: m?.file_number ?? "", color: m?.color ?? null, view: m?.view ?? null,
    brand: m?.brand ?? null, productType: m?.product_type ?? null, garment: m?.garment_models?.code ?? null, previewImage: m?.preview_image ?? null,
    hasBase: Boolean(r.base_path), hasMask: Boolean(r.mask_path), access,
  };
}

export async function listTemplates(viewer: Viewer, opts: { garment?: string; group?: string; accessibleOnly?: boolean; q?: string; limit?: number } = {}) {
  let q = adminDb().from("studio_templates").select(SELECT).eq("status", "published").not("base_path", "is", null).order("placement_group").order("created_at");
  if (opts.group) q = q.eq("placement_group", opts.group);
  const { data, error } = await q.limit(Math.min(opts.limit ?? 200, 500));
  if (error) throw error;
  let rows = (data ?? []) as unknown as Row[];
  if (opts.garment) rows = rows.filter((r) => r.mockups?.garment_models?.code === opts.garment);
  if (opts.q) {
    const t = opts.q.toLowerCase();
    rows = rows.filter((r) => `${r.mockups?.title} ${r.mockups?.file_number} ${r.mockups?.color}`.toLowerCase().includes(t));
  }
  const access = hasOwner(viewer) ? await accessMap(viewer, rows.map((r) => Number(r.mockup_id))) : new Map<number, AccessReason>();
  const list = rows.map((r) => toTemplate(r, access.get(Number(r.mockup_id)) ?? null));
  return opts.accessibleOnly ? list.filter((t) => t.access) : list;
}

export async function getTemplate(id: string, viewer: Viewer | null, { allowDraft = false } = {}) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await adminDb().from("studio_templates").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  const r = data as unknown as Row | null;
  if (!r || (!allowDraft && (r.status !== "published" || !r.base_path))) return null;
  const access = viewer ? await mockupAccess(viewer, Number(r.mockup_id)) : null;
  return { template: toTemplate(r, access), basePath: r.base_path, maskPath: r.mask_path };
}

export function previewPathOf(basePath: string) {
  return basePath.replace(/base\.jpg$/, "preview.jpg");
}
export function maskPreviewPathOf(maskPath: string) {
  return maskPath.replace(/mask\.png$/, "mask-preview.png");
}

/** Short-lived signed URL for a template file. Callers must have checked access for full-resolution files. */
export async function signTemplateFile(path: string, seconds = 600) {
  const { data, error } = await adminDb().storage.from("templates").createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error("Could not sign URL");
  return data.signedUrl;
}
