/**
 * ICONARY Studio CPU renderer. Runs identically in a Web Worker and in Node (tests).
 *
 * Per output pixel inside the print area:
 *   inverse homography → fold displacement (from blurred fabric luminance) → artwork sample (bilinear,
 *   premultiplied) → fabric shading (base luminance relative to the print area's mean) → mask → composite.
 * The artwork's own pixels are never redrawn or re-colored beyond the light the fabric applies; on a flat,
 * evenly lit surface the output equals the artwork exactly.
 */
import { apply, invert, quadAspect, quadToPixels, squareToQuad, type Mat3 } from "@/lib/studio/geometry";
import type { Placement, TemplateSpec } from "@/lib/studio/types";

export type RGBAImage = { width: number; height: number; data: Uint8ClampedArray };

export type PreparedTemplate = {
  base: RGBAImage;
  spec: TemplateSpec;
  /** pixels per full-resolution pixel (preview < 1). */
  scale: number;
  H: Mat3;
  Hinv: Mat3;
  areaAspect: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** Luminance (0..1) and blurred luminance for the bbox region, row-major bbox-local. */
  lum: Float32Array;
  blur: Float32Array;
  meanLum: number;
  mask: Uint8Array | null;
};

const LUM_R = 0.2126, LUM_G = 0.7152, LUM_B = 0.0722;

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / span;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / span;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Precomputes everything that depends only on the template (not the artwork or placement). */
export function prepareTemplate(base: RGBAImage, spec: TemplateSpec, mask?: RGBAImage | null): PreparedTemplate {
  const q = quadToPixels(spec.printArea.quad, base.width, base.height);
  const H = squareToQuad(q);
  const Hinv = invert(H);
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const pad = 2;
  const bbox = {
    x0: Math.max(0, Math.floor(Math.min(...xs)) - pad), y0: Math.max(0, Math.floor(Math.min(...ys)) - pad),
    x1: Math.min(base.width, Math.ceil(Math.max(...xs)) + pad), y1: Math.min(base.height, Math.ceil(Math.max(...ys)) + pad),
  };
  const bw = bbox.x1 - bbox.x0, bh = bbox.y1 - bbox.y0;
  const lum = new Float32Array(bw * bh);
  const d = base.data;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = ((bbox.y0 + y) * base.width + (bbox.x0 + x)) * 4;
      lum[y * bw + x] = (LUM_R * d[i] + LUM_G * d[i + 1] + LUM_B * d[i + 2]) / 255;
    }
  }
  const scale = base.width / spec.base.width;
  const blur = boxBlur(lum, bw, bh, Math.max(1, Math.round(3 * scale * (spec.base.width / 1000))));

  // Mean luminance inside the quad = the fabric's "neutral" light level.
  let sum = 0, n = 0;
  for (let y = 0; y < bh; y += 2) {
    for (let x = 0; x < bw; x += 2) {
      const [u, v] = apply(Hinv, bbox.x0 + x + 0.5, bbox.y0 + y + 0.5);
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) { sum += blur[y * bw + x]; n++; }
    }
  }
  const meanLum = n ? Math.max(0.02, sum / n) : 0.5;

  let maskArr: Uint8Array | null = null;
  if (mask && mask.width === base.width && mask.height === base.height) {
    maskArr = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = ((bbox.y0 + y) * base.width + (bbox.x0 + x)) * 4;
      maskArr[y * bw + x] = Math.round((mask.data[i] * mask.data[i + 3]) / 255);
    }
  }

  return { base, spec, scale, H, Hinv, areaAspect: quadAspect(q), bbox, lum, blur, meanLum, mask: maskArr };
}

/** Box-downsamples an image so its larger side is at most maxDim (keeps quality when shrinking a lot). */
export function downsample(img: RGBAImage, maxDim: number): RGBAImage {
  const s = Math.max(img.width, img.height) / maxDim;
  if (s <= 1.25) return img;
  const w = Math.max(1, Math.round(img.width / s)), h = Math.max(1, Math.round(img.height / s));
  const out = new Uint8ClampedArray(w * h * 4);
  const src = img.data;
  for (let y = 0; y < h; y++) {
    const sy0 = Math.floor(y * s), sy1 = Math.min(img.height, Math.floor((y + 1) * s));
    for (let x = 0; x < w; x++) {
      const sx0 = Math.floor(x * s), sx1 = Math.min(img.width, Math.floor((x + 1) * s));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = sy0; yy < sy1; yy++) for (let xx = sx0; xx < sx1; xx++) {
        const i = (yy * img.width + xx) * 4;
        const al = src[i + 3];
        r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += al; n++;
      }
      const o = (y * w + x) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = n ? a / n : 0;
    }
  }
  return { width: w, height: h, data: out };
}

/** Artwork width in output pixels for a placement (used to pick a downsampled artwork level). */
export function artworkPixelWidth(t: PreparedTemplate, p: Placement) {
  const [a, b] = [apply(t.H, 0, 0.5), apply(t.H, 1, 0.5)];
  return Math.hypot(b[0] - a[0], b[1] - a[1]) * p.scale;
}

/**
 * Renders artwork onto the template into `out` (RGBA, same size as the template base).
 * `out` should start as a copy of the base pixels; only the print-area bbox is touched.
 */
export function renderInto(t: PreparedTemplate, art: RGBAImage, p: Placement, out: Uint8ClampedArray) {
  const { bbox, Hinv, lum, blur, meanLum, mask, spec, areaAspect, base } = t;
  const bw = bbox.x1 - bbox.x0, bh = bbox.y1 - bbox.y0;
  const W = base.width;
  const artAspect = art.width / art.height;
  const sw = p.scale, sh = p.scale / artAspect;
  const th = (-p.rotation * Math.PI) / 180, cos = Math.cos(th), sin = Math.sin(th);
  const cx = p.x, cy = p.y / areaAspect;
  const strength = spec.shading.strength, highlights = spec.shading.highlights;
  const disp = spec.displacement.strength * t.scale * 8;
  const ink = spec.inkOpacity;
  const aw = art.width, ah = art.height, ad = art.data;
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = Hinv;

  for (let y = 0; y < bh; y++) {
    const py = bbox.y0 + y + 0.5;
    for (let x = 0; x < bw; x++) {
      const li = y * bw + x;
      const m = mask ? mask[li] / 255 : 1;
      if (m <= 0) continue;
      let px = bbox.x0 + x + 0.5, qy = py;
      if (disp > 0) {
        const xl = x > 0 ? x - 1 : x, xr = x < bw - 1 ? x + 1 : x;
        const yu = y > 0 ? y - 1 : y, yd = y < bh - 1 ? y + 1 : y;
        px += (blur[y * bw + xr] - blur[y * bw + xl]) * disp;
        qy += (blur[yd * bw + x] - blur[yu * bw + x]) * disp;
      }
      const wv = h6 * px + h7 * qy + h8;
      const u = (h0 * px + h1 * qy + h2) / wv;
      const v = (h3 * px + h4 * qy + h5) / wv;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue; // clip to the printable area

      // Into artwork-local coordinates (print area width = 1, height = 1/aspect).
      const dx = u - cx, dy = v / areaAspect - cy;
      const rx = dx * cos - dy * sin, ry = dx * sin + dy * cos;
      const ax = (rx / sw + 0.5) * aw - 0.5, ay = (ry / sh + 0.5) * ah - 0.5;
      if (ax <= -1 || ay <= -1 || ax >= aw || ay >= ah) continue;

      // Bilinear, premultiplied alpha.
      const x0 = Math.floor(ax), y0 = Math.floor(ay), fx = ax - x0, fy = ay - y0;
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < 4; k++) {
        const sx = x0 + (k & 1), sy = y0 + (k >> 1);
        if (sx < 0 || sy < 0 || sx >= aw || sy >= ah) continue;
        const wgt = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
        const i = (sy * aw + sx) * 4;
        const al = ad[i + 3] * wgt;
        r += ad[i] * al; g += ad[i + 1] * al; b += ad[i + 2] * al; a += al;
      }
      if (a <= 0.01) continue;
      r /= a; g /= a; b /= a;
      const alpha = (a / 255) * ink * m;

      // Fabric light: <1 darkens (folds, shadows), >1 adds highlights.
      const ratio = lum[li] / meanLum;
      if (ratio <= 1) {
        const f = 1 - strength * (1 - ratio);
        r *= f; g *= f; b *= f;
      } else {
        const hgl = Math.min(1, ratio - 1) * highlights * strength;
        r += (255 - r) * hgl; g += (255 - g) * hgl; b += (255 - b) * hgl;
      }

      const o = ((bbox.y0 + y) * W + (bbox.x0 + x)) * 4;
      out[o] = out[o] * (1 - alpha) + r * alpha;
      out[o + 1] = out[o + 1] * (1 - alpha) + g * alpha;
      out[o + 2] = out[o + 2] * (1 - alpha) + b * alpha;
    }
  }
}

/** Convenience: full render into a fresh buffer. */
export function render(t: PreparedTemplate, art: RGBAImage, p: Placement): Uint8ClampedArray {
  const out = new Uint8ClampedArray(t.base.data);
  renderInto(t, art, p, out);
  return out;
}
