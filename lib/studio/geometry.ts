import type { Placement, Point } from "@/lib/studio/types";

/** 3x3 matrix, row-major. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/**
 * Homography mapping the unit square (0,0)(1,0)(1,1)(0,1) onto quad p0..p3
 * (top-left, top-right, bottom-right, bottom-left). Heckbert's square-to-quad.
 */
export function squareToQuad(q: [Point, Point, Point, Point]): Mat3 {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(dx3) > 1e-12 || Math.abs(dy3) > 1e-12) {
    const det = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h = (dx1 * dy3 - dx3 * dy1) / det;
  }
  return [
    x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
    y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
    g, h, 1,
  ];
}

export function invert(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-14) throw new Error("Degenerate print area");
  const k = 1 / det;
  return [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ];
}

export function apply(m: Mat3, x: number, y: number): Point {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/** Scales a normalized quad to pixel coordinates. */
export function quadToPixels(q: [Point, Point, Point, Point], width: number, height: number): [Point, Point, Point, Point] {
  return q.map(([x, y]) => [x * width, y * height]) as [Point, Point, Point, Point];
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Physical width/height ratio of the print area (average of opposite edges). */
export function quadAspect(q: [Point, Point, Point, Point]): number {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return h > 0 ? w / h : 1;
}

/** True when the quad is convex and not self-intersecting (required for a valid print area). */
export function isConvexQuad(q: [Point, Point, Point, Point]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4], [cx, cy] = q[(i + 2) % 4];
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * Corners of the artwork in print-area UV space (0..1), for drawing handles.
 * Print-area space uses width = 1 and height = 1 / aspect so rotation stays undistorted.
 */
export function artworkCornersUV(p: Placement, artAspect: number, areaAspect: number): Point[] {
  const w = p.scale, h = p.scale / artAspect;
  const t = (p.rotation * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
  const cx = p.x, cy = p.y / areaAspect;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([dx, dy]) => [
    cx + dx * cos - dy * sin,
    (cy + dx * sin + dy * cos) * areaAspect,
  ]);
}

/** Largest scale at which the artwork (unrotated) fits inside the print area. */
export function fitScale(artAspect: number, areaAspect: number, margin = 0.96) {
  // Artwork height in width-units is scale / artAspect; area height is 1 / areaAspect.
  return Math.min(1, areaAspect > 0 ? artAspect / areaAspect : 1) * margin;
}
