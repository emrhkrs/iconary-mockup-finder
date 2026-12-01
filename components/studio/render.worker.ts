/// <reference lib="webworker" />
/**
 * Studio render worker: keeps prepared templates and artwork in memory and renders off the main thread.
 * Messages are request/response with an id; see lib/studio/client.ts for the typed wrapper.
 */
import { artworkPixelWidth, downsample, prepareTemplate, renderInto, type PreparedTemplate, type RGBAImage } from "@/lib/studio/render";
import type { Placement, TemplateSpec } from "@/lib/studio/types";

type Art = { orig: RGBAImage; levels: Map<number, RGBAImage> };
const templates = new Map<string, { t: PreparedTemplate; out: Uint8ClampedArray }>();
const arts = new Map<string, Art>();

function scaleImage(img: RGBAImage, maxWidth?: number): RGBAImage {
  if (!maxWidth || img.width <= maxWidth) return img;
  return downsample(img, Math.round(Math.max(maxWidth, (maxWidth * img.height) / img.width)));
}

function artLevel(a: Art, targetWidth: number): RGBAImage {
  const want = Math.min(a.orig.width, Math.pow(2, Math.ceil(Math.log2(Math.max(64, targetWidth * 1.5)))));
  if (want >= a.orig.width * 0.8) return a.orig;
  let lvl = a.levels.get(want);
  if (!lvl) {
    lvl = downsample(a.orig, Math.round(Math.max(want, (want * a.orig.height) / a.orig.width)));
    a.levels.set(want, lvl);
  }
  return lvl;
}

function renderFull(key: string, artKey: string, p: Placement) {
  const entry = templates.get(key);
  const art = arts.get(artKey);
  if (!entry) throw new Error("template not loaded");
  const { t, out } = entry;
  const { x0, y0, x1, y1 } = t.bbox;
  const W = t.base.width;
  for (let y = y0; y < y1; y++) out.set(t.base.data.subarray((y * W + x0) * 4, (y * W + x1) * 4), (y * W + x0) * 4);
  if (art) renderInto(t, artLevel(art, artworkPixelWidth(t, p)), p, out);
  return entry;
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data as { id: number; type: string; [k: string]: unknown };
  try {
    switch (msg.type) {
      case "template": {
        const base = scaleImage(msg.base as RGBAImage, msg.maxWidth as number | undefined);
        const maskSrc = msg.mask as RGBAImage | null;
        const mask = maskSrc ? (base.width !== maskSrc.width ? downsample(maskSrc, Math.max(base.width, base.height)) : maskSrc) : null;
        const t = prepareTemplate(base, msg.spec as TemplateSpec, mask && mask.width === base.width && mask.height === base.height ? mask : null);
        templates.set(msg.key as string, { t, out: new Uint8ClampedArray(t.base.data) });
        (self as unknown as Worker).postMessage({ id: msg.id, ok: true, width: base.width, height: base.height });
        break;
      }
      case "art": {
        arts.set(msg.key as string, { orig: msg.image as RGBAImage, levels: new Map() });
        (self as unknown as Worker).postMessage({ id: msg.id, ok: true });
        break;
      }
      case "render": {
        const { t, out } = renderFull(msg.key as string, msg.artKey as string, msg.placement as Placement);
        const { x0, y0, x1, y1 } = t.bbox;
        const bw = x1 - x0, bh = y1 - y0, W = t.base.width;
        const patch = new Uint8ClampedArray(bw * bh * 4);
        for (let y = 0; y < bh; y++) patch.set(out.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x1) * 4), y * bw * 4);
        (self as unknown as Worker).postMessage({ id: msg.id, ok: true, bbox: t.bbox, width: bw, height: bh, data: patch }, [patch.buffer]);
        break;
      }
      case "full": {
        // Whole composite (export or thumbnails). Encodes in the worker when OffscreenCanvas is available.
        const { t, out } = renderFull(msg.key as string, msg.artKey as string, msg.placement as Placement);
        const w = t.base.width, h = t.base.height;
        if (msg.encode && typeof OffscreenCanvas !== "undefined") {
          const c = new OffscreenCanvas(w, h);
          c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), 0, 0);
          const blob = await c.convertToBlob({ type: msg.encode as string, quality: (msg.quality as number) ?? 0.92 });
          (self as unknown as Worker).postMessage({ id: msg.id, ok: true, blob, width: w, height: h });
        } else {
          const copy = new Uint8ClampedArray(out);
          (self as unknown as Worker).postMessage({ id: msg.id, ok: true, data: copy, width: w, height: h }, [copy.buffer]);
        }
        break;
      }
      case "dispose": {
        if (msg.key) templates.delete(msg.key as string);
        if (msg.artKey) arts.delete(msg.artKey as string);
        (self as unknown as Worker).postMessage({ id: msg.id, ok: true });
        break;
      }
      case "reset": {
        templates.clear();
        arts.clear();
        (self as unknown as Worker).postMessage({ id: msg.id, ok: true });
        break;
      }
      default:
        throw new Error(`unknown message ${msg.type}`);
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
