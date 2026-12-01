"use client";
import type { RGBAImage } from "@/lib/studio/render";
import type { Placement, TemplateSpec } from "@/lib/studio/types";

/** Decodes an image (URL or File/Blob) into RGBA pixels. */
export async function decodeImage(src: string | Blob): Promise<RGBAImage> {
  const blob = typeof src === "string" ? await (await fetch(src, { cache: "force-cache" })).blob() : src;
  if (typeof src === "string" && !blob.type.startsWith("image/")) throw new Error("Not an image");
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
  const ctx = (canvas as HTMLCanvasElement).getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: img.width, height: img.height, data: img.data };
}

export type RenderPatch = { bbox: { x0: number; y0: number; x1: number; y1: number }; width: number; height: number; data: Uint8ClampedArray };

/** Typed wrapper around the render worker with latest-wins coalescing for interactive renders. */
export class StudioRenderer {
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private inFlight = false;
  private queued: { key: string; artKey: string; placement: Placement; cb: (p: RenderPatch) => void } | null = null;

  constructor() {
    this.worker = new Worker(new URL("../../components/studio/render.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e) => {
      const { id, ok, error, ...rest } = e.data;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      if (ok) p.resolve(rest as never);
      else p.reject(new Error(error));
    };
  }

  private call<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  /** transfer=true hands the pixel buffers to the worker (the caller must not use them afterwards). */
  setTemplate(key: string, base: RGBAImage, spec: TemplateSpec, mask: RGBAImage | null, opts: { maxWidth?: number; transfer?: boolean } = {}) {
    const transfer = opts.transfer ? [base.data.buffer, ...(mask ? [mask.data.buffer] : [])] : [];
    return this.call<{ width: number; height: number }>({ type: "template", key, base, spec, mask, maxWidth: opts.maxWidth }, transfer as Transferable[]);
  }
  /** Artwork pixels are transferred to the worker to avoid holding large images twice. */
  setArt(key: string, image: RGBAImage) {
    return this.call({ type: "art", key, image }, [image.data.buffer]);
  }
  dispose(key?: string, artKey?: string) {
    return this.call({ type: "dispose", key, artKey });
  }
  /** Frees every template and artwork held by the worker (when leaving a Studio screen). */
  reset() {
    this.queued = null;
    return this.call({ type: "reset" });
  }

  /** Interactive render: if one is running, only the latest request is kept. */
  renderLive(key: string, artKey: string, placement: Placement, cb: (p: RenderPatch) => void) {
    this.queued = { key, artKey, placement, cb };
    if (!this.inFlight) void this.pump();
  }
  private async pump() {
    while (this.queued) {
      const job = this.queued;
      this.queued = null;
      this.inFlight = true;
      try {
        job.cb(await this.call<RenderPatch>({ type: "render", key: job.key, artKey: job.artKey, placement: job.placement }));
      } catch (e) {
        console.error(e);
      } finally {
        this.inFlight = false;
      }
    }
  }

  /** Full composite, encoded as an image Blob (falls back to main-thread encoding without OffscreenCanvas). */
  async renderBlob(key: string, artKey: string, placement: Placement, type: "image/jpeg" | "image/png", quality = 0.92): Promise<Blob> {
    const r = await this.call<{ blob?: Blob; data?: Uint8ClampedArray; width: number; height: number }>({ type: "full", key, artKey, placement, encode: type, quality });
    if (r.blob) return r.blob;
    const c = Object.assign(document.createElement("canvas"), { width: r.width, height: r.height });
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(r.data!), r.width, r.height), 0, 0);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Encoding failed"))), type, quality));
  }

  /** Full composite as pixels (thumbnails). */
  async renderPixels(key: string, artKey: string, placement: Placement) {
    return this.call<{ data: Uint8ClampedArray; width: number; height: number }>({ type: "full", key, artKey, placement });
  }

  terminate() {
    this.worker.terminate();
    this.pending.forEach((p) => p.reject(new Error("terminated")));
    this.pending.clear();
  }
}

let shared: StudioRenderer | null = null;
/** One render worker per browser tab, reused across Studio screens. */
export function sharedRenderer(): StudioRenderer | null {
  if (typeof window === "undefined") return null;
  if (!shared) shared = new StudioRenderer();
  return shared;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function safeFilename(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "mockup";
}

/** A friendly sample artwork for trying templates without uploading (transparent PNG-like pixels). */
export function sampleArtwork(): RGBAImage {
  const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 1200 });
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1f3d33";
  ctx.beginPath(); ctx.arc(600, 470, 330, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f3ecdc";
  ctx.font = "600 150px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("Sample", 600, 430);
  ctx.font = "500 64px Georgia, serif"; ctx.fillText("YOUR DESIGN", 600, 560);
  ctx.fillStyle = "#1f3d33"; ctx.font = "700 110px Helvetica, Arial, sans-serif";
  ctx.fillText("ICONARY", 600, 960);
  const img = ctx.getImageData(0, 0, 1200, 1200);
  return { width: img.width, height: img.height, data: img.data };
}
