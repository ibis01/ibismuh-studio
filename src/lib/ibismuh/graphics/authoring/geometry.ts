// GFX-SPRINT-05 — the authoring compiler's geometry substrate (Phase 3).
//
// ONE pure 2D-affine module for the authoring subsystem: the matrix algebra
// the scene graph uses for local/world/screen placement, the bilinear roof-
// plane law the solar modules ride, the oblique box basis the architecture
// assets share, deterministic seeded variation for vegetation, and the
// bounds/path helpers the composition solver scores with.
//
// LAWS:
//   • Matrix convention is SVG's (www.w3.org/TR/SVG/coords.html): a Mat2D
//     [a, b, c, d, e, f] maps (x, y) → (a·x + c·y + e, b·x + d·y + f).
//   • worldMatrix = parentWorldMatrix × localMatrix (the GFX-05 Phase 3
//     transformation law, verbatim).
//   • screenMatrix = cameraMatrix × worldMatrix; the camera matrix is the
//     graphics engine's ONE world→screen law (graphics/compose.ts #gcam:
//     translate(center) scale(zoom) translate(−center) translate(tx, ty)),
//     implemented here identically so authoring math and render math agree
//     to the last bit.
//   • Local transform order is DOCUMENTED (Phase 3): the pivot point maps
//     exactly onto `position`; rotation and scale act about it —
//       local(p) = position + R(rotationDeg) · S(scale) · (p − pivot)
//     With pivot (0, 0) this reduces exactly to the doc element transform
//     (translate → rotate → scale, compose.ts line law).
//   • PURE — no fs, no DOM, no clock, no Math.random (the S64 law). Seeded
//     variation rides mulberry32, a pure integer-lattice generator.
//
// Leaf-module law: imports nothing from the engine — every consumer
// (scene-graph, camera-planner, assets) imports THIS.
// ---------------------------------------------------------------------------

export type Vec2 = readonly [number, number];

/** SVG-convention affine matrix [a, b, c, d, e, f]. */
export type Mat2D = readonly [number, number, number, number, number, number];

export const IDENTITY: Mat2D = [1, 0, 0, 1, 0, 0];

/** Apply the matrix to a point (SVG law: x' = a·x + c·y + e; y' = b·x + d·y + f). */
export function apply(m: Mat2D, p: Vec2): Vec2 {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

/** Matrix product a × b (apply b first, then a — the SVG nesting order). */
export function mul(a: Mat2D, b: Mat2D): Mat2D {
  const [a0, a1, a2, a3, a4, a5] = a;
  const [b0, b1, b2, b3, b4, b5] = b;
  return [
    a0 * b0 + a2 * b1,
    a1 * b0 + a3 * b1,
    a0 * b2 + a2 * b3,
    a1 * b2 + a3 * b3,
    a0 * b4 + a2 * b5 + a4,
    a1 * b4 + a3 * b5 + a5,
  ];
}

/** Invert an affine matrix; throws on a singular (zero-determinant) input —
 *  a singular authoring matrix is a bug, never a clamp. */
export function invert(m: Mat2D): Mat2D {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0 || !Number.isFinite(det)) {
    throw new Error("invert: singular matrix (zero determinant) — the transform collapses the plane");
  }
  const ia = d / det;
  const ib = -b / det;
  const ic = -c / det;
  const id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

/** Pure translation. */
export function translate(v: Vec2): Mat2D {
  return [1, 0, 0, 1, v[0], v[1]];
}

/** Pure rotation about the origin, degrees (clockwise in the screen's
 *  y-down space, matching SVG rotate()). */
export function rotateDeg(deg: number): Mat2D {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, 0, 0];
}

/** Pure scale (possibly nonuniform). */
export function scale(s: Vec2): Mat2D {
  return [s[0], 0, 0, s[1], 0, 0];
}

/** The DOCUMENTED local transform law (module header): the pivot point in
 *  asset-local coordinates lands EXACTLY at `position`, and rotation +
 *  scale act ABOUT that pivot:
 *    local(p) = position + R(rotationDeg) · S(scale) · (p − pivot)
 *  With pivot (0, 0) this reduces to the doc element transform
 *  (translate(position) → rotate → scale — the compose.ts line law). */
export function localTransform(
  position: Vec2,
  scaleXY: Vec2,
  rotationDeg: number,
  pivot: Vec2 = [0, 0],
): Mat2D {
  const rs = mul(rotateDeg(rotationDeg), scale(scaleXY));
  const neg = apply(rs, [-pivot[0], -pivot[1]]);
  return mul(translate([position[0] + neg[0], position[1] + neg[1]]), rs);
}

/** The graphics engine's camera matrix — the #gcam law from compose.ts,
 *  here in closed matrix form:
 *  cameraMatrix = T(center + (tx, ty)) · S(zoom) · T(−center).
 *  Screen: p' = center + zoom · (p − center) + (tx, ty). */
export function cameraMatrix(
  zoom: number,
  tx: number,
  ty: number,
  boardW: number,
  boardH: number,
): Mat2D {
  const cx = boardW / 2;
  const cy = boardH / 2;
  return mul(translate([cx + tx, cy + ty]), mul(scale([zoom, zoom]), translate([-cx, -cy])));
}

/** Decompose a TRS-shaped matrix into the doc Placement's fields — used
 *  when an ANIMATED node's world transform must ride the element placement
 *  (x/y = the translation columns; rotationDeg = atan2(b, a); scale = the
 *  first column's length — the uniform component the Placement carries). */
export function decomposeTrs(m: Mat2D): {
  x: number;
  y: number;
  rotationDeg: number;
  scale: number;
} {
  const scaleX = Math.hypot(m[0], m[1]);
  return {
    x: m[4],
    y: m[5],
    rotationDeg: (Math.atan2(m[1], m[0]) * 180) / Math.PI,
    scale: scaleX > 0 ? scaleX : 1,
  };
}

// ---------------------------------------------------------------------------
// Bounds + polygons
// ---------------------------------------------------------------------------

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boundsCenter(b: Bounds): Vec2 {
  return [b.x + b.width / 2, b.y + b.height / 2];
}

export function boundsUnion(list: readonly Bounds[]): Bounds {
  if (list.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of list) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

export function boundsContainsPoint(b: Bounds, p: Vec2): boolean {
  return p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;
}

export function polygonBounds(points: readonly Vec2[]): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Even-odd point-in-polygon (ray cast) — the obstruction test the
 *  composition solver and the label scorer share. */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const denom = yj - yi === 0 ? 1e-12 : yj - yi;
    const intersect =
      yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / denom + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Shrink an axis-aligned box by a margin (negative inflates). */
export function insetBounds(b: Bounds, m: number): Bounds {
  return {
    x: b.x + m,
    y: b.y + m,
    width: Math.max(0, b.width - 2 * m),
    height: Math.max(0, b.height - 2 * m),
  };
}

// ---------------------------------------------------------------------------
// The GFX-05 Phase 4 laws — bilinear roof planes + oblique box basis
// ---------------------------------------------------------------------------

/** The quadrilateral roof-plane interpolation law (Phase 4C, verbatim):
 *  P(u,v) = (1−u)(1−v)A + u(1−v)B + uvC + (1−u)vD.
 *  u runs A→B→C along the first edge pair; v runs A→D→C. */
export function bilinearQuad(A: Vec2, B: Vec2, C: Vec2, D: Vec2, u: number, v: number): Vec2 {
  const w = (t: number) => 1 - t;
  return [
    w(u) * w(v) * A[0] + u * w(v) * B[0] + u * v * C[0] + w(u) * v * D[0],
    w(u) * w(v) * A[1] + u * w(v) * B[1] + u * v * C[1] + w(u) * v * D[1],
  ];
}

/** The oblique projection basis (Phase 4B, verbatim — ONE basis for every
 *  projected box; roof, wall and panel perspectives never invent their own):
 *  horizontal (1, 0) · depth (0.45, −0.30) · vertical (0, −1). */
export const OBLIQUE_BASIS = {
  horizontal: [1, 0] as Vec2,
  depth: [0.45, -0.3] as Vec2,
  vertical: [0, -1] as Vec2,
} as const;

/** Project an axis-aligned local box (origin corner at `origin`, extents
 *  w along horizontal, d along depth, h UP along vertical) into oblique
 *  scene coordinates. Returns the visible corners in a stable order:
 *  front face [BL, BR, TR, TL] and back [TR', TL', BL']. */
export function obliqueBoxCorners(
  origin: Vec2,
  w: number,
  d: number,
  h: number,
): { front: [Vec2, Vec2, Vec2, Vec2]; back: [Vec2, Vec2, Vec2] } {
  const [hx, hy] = OBLIQUE_BASIS.horizontal;
  const [dx, dy] = OBLIQUE_BASIS.depth;
  const [vx, vy] = OBLIQUE_BASIS.vertical;
  const p = (hw: number, dd: number, hh: number): Vec2 => [
    origin[0] + hw * hx + dd * dx + hh * vx,
    origin[1] + hw * hy + dd * dy + hh * vy,
  ];
  return {
    front: [p(0, 0, 0), p(w, 0, 0), p(w, 0, h), p(0, 0, h)],
    back: [p(w, d, h), p(0, d, h), p(0, d, 0)],
  };
}

// ---------------------------------------------------------------------------
// Deterministic seeded variation (Phase 4A — no uncontrolled randomness)
// ---------------------------------------------------------------------------

/** mulberry32 — a pure 32-bit integer-lattice PRNG. Same seed → the same
 *  sequence on every engine (only +, ×, >>> and % 2³² are involved). */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A deterministic seed from stable string parts (FNV-1a) — vegetation and
 *  silhouette variation derive their seeds from ASSET IDS, never from a
 *  clock or a counter, so a recompile is byte-identical. */
export function seedFrom(...parts: readonly string[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      h ^= part.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}

/** Deterministic variation in [−amount, +amount] around `base`. */
export function seededJitter(rand: () => number, base: number, amount: number): number {
  return base + (rand() * 2 - 1) * amount;
}

// ---------------------------------------------------------------------------
// Bézier sampling (followPath + leader lines)
// ---------------------------------------------------------------------------

/** Sample a quadratic Bézier at t ∈ [0, 1]. */
export function quadraticAt(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = 1 - t;
  const a = u * u;
  const b = 2 * u * t;
  const c = t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0],
    a * p0[1] + b * p1[1] + c * p2[1],
  ];
}

/** Sample a cubic Bézier at t ∈ [0, 1]. */
export function cubicAt(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}
