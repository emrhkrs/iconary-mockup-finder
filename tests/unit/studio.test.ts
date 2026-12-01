import { describe, expect, it } from "vitest";
import { apply, artworkCornersUV, fitScale, invert, isConvexQuad, quadAspect, squareToQuad } from "@/lib/studio/geometry";
import { downsample, prepareTemplate, render, type RGBAImage } from "@/lib/studio/render";
import { defaultSpec, parsePlacement, parseSpec, type TemplateSpec } from "@/lib/studio/types";

function solid(w: number, h: number, rgba: [number, number, number, number]): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
}
const px = (img: { width: number; data: Uint8ClampedArray }, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

function spec(over: Partial<TemplateSpec> = {}): TemplateSpec {
  return { ...defaultSpec(200, 200), printArea: { quad: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]] }, inkOpacity: 1, ...over };
}

describe("homography", () => {
  const quad: [number, number][] = [[10, 20], [110, 30], [100, 140], [5, 120]];
  const H = squareToQuad(quad as never);
  it("maps unit-square corners onto the quad", () => {
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const [x, y] = apply(H, u, v);
      expect(x).toBeCloseTo(quad[i][0], 6);
      expect(y).toBeCloseTo(quad[i][1], 6);
    });
  });
  it("inverse round-trips", () => {
    const [x, y] = apply(H, 0.3, 0.7);
    const [u, v] = apply(invert(H), x, y);
    expect(u).toBeCloseTo(0.3, 6);
    expect(v).toBeCloseTo(0.7, 6);
  });
  it("detects invalid print areas", () => {
    expect(isConvexQuad([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(true);
    expect(isConvexQuad([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(false); // bow-tie
    expect(quadAspect([[0, 0], [2, 0], [2, 1], [0, 1]])).toBeCloseTo(2);
  });
  it("artwork corners and fit scale", () => {
    const c = artworkCornersUV({ x: 0.5, y: 0.5, scale: 0.5, rotation: 0 }, 1, 1);
    expect(c[0][0]).toBeCloseTo(0.25); expect(c[2][1]).toBeCloseTo(0.75);
    expect(fitScale(1, 1, 1)).toBe(1);
    expect(fitScale(0.5, 1, 1)).toBe(0.5); // tall artwork limited by height
  });
});

describe("renderer — artwork fidelity", () => {
  it("on a flat, evenly lit garment the artwork pixels come out unchanged", () => {
    const base = solid(200, 200, [128, 128, 128, 255]);
    const art = solid(40, 40, [210, 30, 60, 255]);
    const t = prepareTemplate(base, spec());
    const out = render(t, art, { x: 0.5, y: 0.5, scale: 0.5, rotation: 0 });
    expect(px({ width: 200, data: out }, 100, 100)).toEqual([210, 30, 60, 255]);
    // Outside the print area the photo is untouched.
    expect(px({ width: 200, data: out }, 10, 10)).toEqual([128, 128, 128, 255]);
  });

  it("darker fabric (a fold) darkens the artwork; brighter areas add highlights", () => {
    const base = solid(200, 200, [128, 128, 128, 255]);
    for (let y = 0; y < 200; y++) for (let x = 100; x < 110; x++) base.data.set([64, 64, 64, 255], (y * 200 + x) * 4);
    const art = solid(40, 40, [200, 200, 200, 255]);
    const t = prepareTemplate(base, spec({ displacement: { strength: 0 } }));
    const out = { width: 200, data: render(t, art, { x: 0.5, y: 0.5, scale: 1, rotation: 0 }) };
    expect(px(out, 105, 100)[0]).toBeLessThan(150);
    expect(px(out, 80, 100)[0]).toBeGreaterThanOrEqual(195);
  });

  it("respects artwork transparency and the occlusion mask", () => {
    const base = solid(200, 200, [128, 128, 128, 255]);
    const art = solid(40, 40, [255, 0, 0, 0]); // fully transparent
    const t = prepareTemplate(base, spec());
    expect(px({ width: 200, data: render(t, art, { x: 0.5, y: 0.5, scale: 0.5, rotation: 0 }) }, 100, 100)).toEqual([128, 128, 128, 255]);
    const mask = solid(200, 200, [0, 0, 0, 255]); // black = hidden (e.g. a hand)
    const t2 = prepareTemplate(base, spec({ hasMask: true }), mask);
    const opaque = solid(40, 40, [255, 0, 0, 255]);
    expect(px({ width: 200, data: render(t2, opaque, { x: 0.5, y: 0.5, scale: 0.5, rotation: 0 }) }, 100, 100)).toEqual([128, 128, 128, 255]);
  });

  it("never paints outside the print area, even when the artwork is larger", () => {
    const base = solid(200, 200, [128, 128, 128, 255]);
    const t = prepareTemplate(base, spec());
    const out = { width: 200, data: render(t, solid(40, 40, [0, 0, 255, 255]), { x: 0.5, y: 0.5, scale: 3, rotation: 30 }) };
    expect(px(out, 45, 100)).toEqual([128, 128, 128, 255]);
    expect(px(out, 60, 100)[2]).toBe(255);
  });

  it("downsamples large artwork without changing colors", () => {
    const big = solid(1000, 500, [12, 200, 90, 255]);
    const small = downsample(big, 200);
    expect(small.width).toBe(200);
    expect(small.height).toBe(100);
    expect(px(small, 50, 50)).toEqual([12, 200, 90, 255]);
  });
});

describe("spec validation", () => {
  it("normalizes and rejects bad input", () => {
    const s = parseSpec({ ...defaultSpec(3000, 3750), shading: { strength: 9, highlights: -1 } });
    expect(s.shading).toEqual({ strength: 1, highlights: 0 });
    expect(() => parseSpec({ version: 2 })).toThrow();
    expect(() => parseSpec({ ...defaultSpec(10, 10), printArea: { quad: [[0, 0]] } })).toThrow();
    expect(parsePlacement({ x: "a", scale: 99, rotation: -90 })).toEqual({ x: 0.5, y: 0.45, scale: 3, rotation: 270 });
  });
});
