// ---------------------------------------------------------------------------
// WB-05a — board geometry: the authored-placement collision gate + the
// safe-area law (audit F-8).
//
// The demonstrated failure (WB-INTEGRATION-02, `phase4-defect-replay.json`):
// five 200×200 library assets placed at scale 5 = five 1000×1000 boxes on a
// 1920×1080 board — 241% area oversubscription — silently clamped into the
// safe band by the defective driver instead of failing. The engine's compose
// seam honored the placements EXACTLY (exonerated); nothing in the tree could
// even DESCRIBE the collision. This module adds the missing vocabulary:
//
//   · placementCorners   — a placement's oriented bounding box (OBB) in board
//                          space, through composeScene's EXACT transform order
//                          (translate → rotate → scale, `transformPoint`).
//   · obbIntersect       — SAT over the two boxes' own axes (rotations are
//                          honored; an AABB test would both over- and
//                          under-report for rotated placements).
//   · obbSeparationPx    — 0 when the boxes overlap, else the exact minimum
//                          boundary-to-boundary distance in px.
//   · auditSceneBoardGeometry — the per-scene audit: every pairwise
//                          separation below the gutter floor + every corner
//                          outside the safe area + placements whose asset
//                          geometry is unknown (skipped and NAMED — the
//                          geometry-absent degrade is documented, never
//                          silent-for-silent's-sake).
//
// The gate's TEETH (who gets refused) live in storyboard.ts validation:
//   draft intent  → blocking refusal (scaffold/agent boards must not ship
//                   overlapping or off-board ink — the F-8 class is
//                   structurally impossible on the machine-authored path);
//   professional  → ADVISORY warnings (a deliberate human collage is honored
//                   and flagged; the inspector strip renders the rows);
//   legacy/absent → NO gate (the byte-identical law: released tiers keep
//                   their behavior bit-for-bit).
// Constants cite the corrected benchmark's guard (wb-educational-benchmark-v2:
// 20 px safe inset, 24 px gutter floor) so the engine law and the benchmark
// pin quote ONE source.
// ---------------------------------------------------------------------------

import { transformPoint, type Placement } from "./svg";

/** Safe-area inset (px): every placed box must sit fully inside the board
 *  shrunk by this inset. Matches the corrected educational benchmark's guard. */
export const WB_BOARD_SAFE_INSET_PX = 20;

/** Gutter floor (px): the minimum boundary-to-boundary separation between
 *  two placements' boxes. Matches the corrected benchmark's 24 px gutters. */
export const WB_PLACEMENT_GUTTER_FLOOR_PX = 24;

export interface BoardRect {
  w: number;
  h: number;
}

export interface PointXY {
  x: number;
  y: number;
}

/** The four board-space corners of a placed asset's viewBox rectangle, in
 *  consistent asset-space winding order ((0,0) → (w,0) → (w,h) → (0,h)). */
export type OBBCorners = [PointXY, PointXY, PointXY, PointXY];

export function placementCorners(pl: Placement, vb: BoardRect): OBBCorners {
  return [
    transformPoint({ x: 0, y: 0 }, pl),
    transformPoint({ x: vb.w, y: 0 }, pl),
    transformPoint({ x: vb.w, y: vb.h }, pl),
    transformPoint({ x: 0, y: vb.h }, pl),
  ];
}

/** The two edge direction axes of a box (unit length), derived from its
 *  corners — rotation-aware by construction. */
function axesOf(c: OBBCorners): [PointXY, PointXY] {
  const ax = { x: c[1].x - c[0].x, y: c[1].y - c[0].y };
  const ay = { x: c[3].x - c[0].x, y: c[3].y - c[0].y };
  const la = Math.hypot(ax.x, ax.y) || 1;
  const lb = Math.hypot(ay.x, ay.y) || 1;
  return [
    { x: ax.x / la, y: ax.y / la },
    { x: ay.x / lb, y: ay.y / lb },
  ];
}

function projectInterval(c: OBBCorners, axis: PointXY): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of c) {
    const d = p.x * axis.x + p.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

/** Separating-axis test for two oriented rectangles — exact for rotations
 *  (an AABB test would both over- and under-report). Containment returns
 *  true (the projections overlap on every axis). */
export function obbIntersect(a: OBBCorners, b: OBBCorners): boolean {
  for (const axis of [...axesOf(a), ...axesOf(b)]) {
    const [amin, amax] = projectInterval(a, axis);
    const [bmin, bmax] = projectInterval(b, axis);
    if (amax < bmin || bmax < amin) return false;
  }
  return true;
}

function segSegMinDist(p1: PointXY, p2: PointXY, p3: PointXY, p4: PointXY): number {
  // Standard segment-segment distance (vector form; degenerate segments
  // handled by the point-segment fallbacks).
  const d1 = { x: p2.x - p1.x, y: p2.y - p1.y };
  const d2 = { x: p4.x - p3.x, y: p4.y - p3.y };
  const r = { x: p1.x - p3.x, y: p1.y - p3.y };
  const a = d1.x * d1.x + d1.y * d1.y;
  const e = d2.x * d2.x + d2.y * d2.y;
  const f = d2.x * r.x + d2.y * r.y;
  const pointSeg = (p: PointXY, q: PointXY, s: PointXY): number => {
    const dx = s.x - q.x;
    const dy = s.y - q.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(p.x - q.x, p.y - q.y);
    let t = ((p.x - q.x) * dx + (p.y - q.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (q.x + t * dx), p.y - (q.y + t * dy));
  };
  if (a === 0 && e === 0) return Math.hypot(r.x, r.y);
  if (a === 0) return pointSeg(p1, p3, p4);
  if (e === 0) return pointSeg(p3, p1, p2);
  const c = d1.x * r.x + d1.y * r.y;
  const b = d1.x * d2.x + d1.y * d2.y;
  const denom = a * e - b * b;
  let s = denom !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = Math.max(0, Math.min(1, -c / a));
  } else if (t > 1) {
    t = 1;
    s = Math.max(0, Math.min(1, (b - c) / a));
  }
  const closest1 = { x: p1.x + s * d1.x, y: p1.y + s * d1.y };
  const closest2 = { x: p3.x + t * d2.x, y: p3.y + t * d2.y };
  return Math.hypot(closest1.x - closest2.x, closest1.y - closest2.y);
}

/** The exact minimum boundary distance between two oriented rectangles in px —
 *  0 when they overlap or one contains the other, else the closest
 *  edge-to-edge (or vertex-to-edge) distance. */
export function obbSeparationPx(a: OBBCorners, b: OBBCorners): number {
  if (obbIntersect(a, b)) return 0;
  // No axis separation ⇒ the boxes are disjoint; containment is impossible
  // without intersection, but a corner of one may still sit inside the
  // other's hull only when boundaries cross (already excluded). Walk edges.
  let d = Infinity;
  for (let i = 0; i < 4; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % 4];
    for (let j = 0; j < 4; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % 4];
      d = Math.min(d, segSegMinDist(a1, a2, b1, b2));
    }
  }
  return d;
}

export interface CollisionPair {
  a: string;
  b: string;
  separationPx: number;
}

export interface SafeAreaViolation {
  key: string;
  detail: string;
}

export interface BoardGeometryAudit {
  /** Pairs whose boundary separation is below the gutter floor (overlaps
   *  report separationPx 0). */
  pairs: CollisionPair[];
  /** Placements whose box leaves the safe area. */
  safeArea: SafeAreaViolation[];
  /** Placements skipped because the library carried no viewBox for their
   *  asset — named, never silently dropped. */
  unassessed: string[];
}

/** Audit one scene's placements against the board geometry laws. Pure,
 *  deterministic, allocation-bounded by the per-scene placement budget. */
export function auditSceneBoardGeometry(args: {
  placements: { key: string; assetId: string; placement: Placement }[];
  viewBoxByAsset: ReadonlyMap<string, BoardRect>;
  board: BoardRect;
}): BoardGeometryAudit {
  const audit: BoardGeometryAudit = { pairs: [], safeArea: [], unassessed: [] };
  const boxes = new Map<string, OBBCorners>();
  for (const pl of args.placements) {
    const vb = args.viewBoxByAsset.get(pl.assetId);
    if (!vb || !(vb.w > 0 && vb.h > 0) || !Number.isFinite(vb.w) || !Number.isFinite(vb.h)) {
      audit.unassessed.push(pl.key);
      continue;
    }
    boxes.set(pl.key, placementCorners(pl.placement, vb));
  }
  const entries = [...boxes.entries()];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const sep = obbSeparationPx(entries[i][1], entries[j][1]);
      if (sep < WB_PLACEMENT_GUTTER_FLOOR_PX) {
        audit.pairs.push({ a: entries[i][0], b: entries[j][0], separationPx: Math.round(sep * 10) / 10 });
      }
    }
  }
  const inset = WB_BOARD_SAFE_INSET_PX;
  const { w, h } = args.board;
  for (const [key, c] of boxes) {
    for (const p of c) {
      if (p.x < inset || p.y < inset || p.x > w - inset || p.y > h - inset) {
        audit.safeArea.push({
          key,
          detail: `corner (${Math.round(p.x)}, ${Math.round(p.y)}) leaves the board-safe band [${inset}, ${Math.round(w - inset)}] × [${inset}, ${Math.round(h - inset)}]`,
        });
        break;
      }
    }
  }
  return audit;
}
