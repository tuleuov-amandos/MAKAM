/**
 * Plan geometry in millimetres.
 *
 * Coordinate system (same as the 2D editor): x to the right, y downwards,
 * origin at an arbitrary room corner. Angles are in degrees, positive =
 * clockwise on screen (rotation matrix [cos -sin; sin cos] in y-down space).
 */

export interface Point {
  x: number;
  y: number;
}

/** Rectangle rotated around its centre (a cabinet footprint on the plan). */
export interface OrientedRect {
  /** Centre of the rectangle. */
  center: Point;
  /** Size along the local x axis (cabinet width). */
  width: number;
  /** Size along the local y axis (cabinet depth). */
  depth: number;
  /** Rotation in degrees, clockwise on screen. */
  rotation: number;
}

export const EPSILON_MM = 0.5;

export const add = (a: Point, b: Point): Point => ({
  x: a.x + b.x,
  y: a.y + b.y,
});
export const sub = (a: Point, b: Point): Point => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
export const scale = (a: Point, k: number): Point => ({
  x: a.x * k,
  y: a.y * k,
});
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const length = (a: Point): number => Math.hypot(a.x, a.y);
export const distance = (a: Point, b: Point): number => length(sub(a, b));

export function normalize(a: Point): Point {
  const l = length(a);
  if (l === 0) throw new Error("Cannot normalize a zero-length vector");
  return { x: a.x / l, y: a.y / l };
}

export const toRadians = (deg: number): number => (deg * Math.PI) / 180;
export const toDegrees = (rad: number): number => (rad * 180) / Math.PI;

/** Normalizes an angle to [0, 360). */
export function normalizeAngle(deg: number): number {
  const r = deg % 360;
  const n = r < 0 ? r + 360 : r;
  // Avoid returning 360 due to floating point (e.g. -1e-14).
  return n >= 360 - 1e-9 ? 0 : n;
}

/** Smallest absolute difference between two angles, in degrees (0..180). */
export function angleDifference(a: number, b: number): number {
  const d = Math.abs(normalizeAngle(a) - normalizeAngle(b));
  return d > 180 ? 360 - d : d;
}

/** Rotates a vector by `deg` degrees (clockwise on screen in y-down space). */
export function rotate(v: Point, deg: number): Point {
  const r = toRadians(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** Converts a point from the rect's local frame (origin = centre) to world. */
export function localToWorld(rect: OrientedRect, local: Point): Point {
  return add(rect.center, rotate(local, rect.rotation));
}

/** Converts a world point to the rect's local frame. */
export function worldToLocal(rect: OrientedRect, world: Point): Point {
  return rotate(sub(world, rect.center), -rect.rotation);
}

/** Unit vectors of the rect's local axes in world space. */
export function axes(rect: OrientedRect): { u: Point; v: Point } {
  return {
    u: rotate({ x: 1, y: 0 }, rect.rotation),
    v: rotate({ x: 0, y: 1 }, rect.rotation),
  };
}

/**
 * Corners in order: back-left, back-right, front-right, front-left.
 * The back of a cabinet is local y = -depth/2, the front is +depth/2.
 */
export function corners(rect: OrientedRect): [Point, Point, Point, Point] {
  const hw = rect.width / 2;
  const hd = rect.depth / 2;
  return [
    localToWorld(rect, { x: -hw, y: -hd }),
    localToWorld(rect, { x: hw, y: -hd }),
    localToWorld(rect, { x: hw, y: hd }),
    localToWorld(rect, { x: -hw, y: hd }),
  ];
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: readonly Point[]): Bounds {
  if (points.length === 0) throw new Error("boundsOf: no points");
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Penetration depth of two oriented rectangles (separating axis theorem):
 * 0 when they are separated or only touch, otherwise the smallest overlap
 * along any separating-axis candidate, in mm.
 */
export function overlapDepth(a: OrientedRect, b: OrientedRect): number {
  const ca = corners(a);
  const cb = corners(b);
  const candidateAxes = [axes(a).u, axes(a).v, axes(b).u, axes(b).v];
  let minOverlap = Infinity;
  for (const axis of candidateAxes) {
    const pa = ca.map((p) => dot(p, axis));
    const pb = cb.map((p) => dot(p, axis));
    const overlap =
      Math.min(Math.max(...pa), Math.max(...pb)) -
      Math.max(Math.min(...pa), Math.min(...pb));
    if (overlap <= 0) return 0;
    minOverlap = Math.min(minOverlap, overlap);
  }
  return minOverlap;
}

/** True when the rectangles overlap by more than `tolerance` mm (touching is allowed). */
export function rectsOverlap(
  a: OrientedRect,
  b: OrientedRect,
  tolerance = EPSILON_MM,
): boolean {
  return overlapDepth(a, b) > tolerance;
}

/** Twice the signed area (shoelace). Positive = counter-clockwise in y-up maths. */
export function signedArea2(polygon: readonly Point[]): number {
  let s = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    s += cross(a, b);
  }
  return s;
}

export function polygonArea(polygon: readonly Point[]): number {
  return Math.abs(signedArea2(polygon)) / 2;
}

/** Point-in-polygon (ray casting). Points exactly on an edge count as inside. */
export function pointInPolygon(
  p: Point,
  polygon: readonly Point[],
  tolerance = EPSILON_MM,
): boolean {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (distanceToSegment(p, a, b) <= tolerance) return true;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Parameter t in [0,1] of the closest point on segment ab to p. */
export function projectOntoSegment(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 === 0) return 0;
  return Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2));
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const t = projectOntoSegment(p, a, b);
  return distance(p, add(a, scale(sub(b, a), t)));
}

function orientation(a: Point, b: Point, c: Point): number {
  const v = cross(sub(b, a), sub(c, a));
  return Math.abs(v) < 1e-9 ? 0 : Math.sign(v);
}

function onSegment(a: Point, b: Point, p: Point): boolean {
  return (
    Math.min(a.x, b.x) - 1e-9 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.y, b.y) - 1e-9 <= p.y &&
    p.y <= Math.max(a.y, b.y) + 1e-9
  );
}

/** True when closed segments ab and cd intersect (including touching). */
export function segmentsIntersect(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;
  return false;
}

/**
 * A simple polygon: at least 3 vertices, no zero-length edges, non-zero area
 * and no two non-adjacent edges intersect.
 */
export function isSimplePolygon(polygon: readonly Point[]): boolean {
  const n = polygon.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    if (distance(polygon[i]!, polygon[(i + 1) % n]!) < EPSILON_MM) return false;
  }
  if (polygonArea(polygon) < 1) return false;
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      // Skip adjacent edges (they share a vertex by construction).
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      const c = polygon[j]!;
      const d = polygon[(j + 1) % n]!;
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

/**
 * Distance from `origin` along the unit direction `dir` to the first edge of
 * `polygon` that the ray hits (ignoring hits closer than EPSILON_MM), or null.
 * Used for clearance dimensions from an item to the walls.
 */
export function rayToPolygon(
  origin: Point,
  dir: Point,
  polygon: readonly Point[],
): number | null {
  let best: number | null = null;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const e = sub(b, a);
    const denom = cross(dir, e);
    if (Math.abs(denom) < 1e-12) continue; // parallel
    const ao = sub(a, origin);
    const s = cross(ao, e) / denom;
    const u = cross(ao, dir) / denom;
    if (
      s > EPSILON_MM &&
      u >= -1e-9 &&
      u <= 1 + 1e-9 &&
      (best === null || s < best)
    )
      best = s;
  }
  return best;
}
