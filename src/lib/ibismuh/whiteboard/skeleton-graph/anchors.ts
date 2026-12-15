// ---------------------------------------------------------------------------
// WB-02B — PROTECTED ANCHORS + SIMPLIFICATION BETWEEN THEM (spec §11).
//
// MANDATORY LAW (spec §11): before ANY simplification, classify protected
// anchors — structural endpoints, junction ports, sharp corners, loop
// closure points and semantic attachment points — and apply Douglas–Peucker
// INDEPENDENTLY between consecutive protected anchors. Simplification never
// crosses a protected anchor, and every anchor survives EXACTLY (integer
// raster pixels — the subpixel-tolerance escape hatch is not needed and is
// therefore not used).
//
// This is the WB-02A closure's measured extraction/refinement defect, fixed
// at the design level: the pipeline's plain DP ε=1.2 trimmed arm tips
// (circuit `resistor-drop@0.88`, house `wall-right@0.92`) because the
// structural endpoints were NOT protected. Here they are.
//
// The self-crossing guard mirrors trace.ts's stage-5 law (the helper is
// module-internal there and trace.ts must stay byte-untouched — the same
// duplication-with-provenance precedent trace-experimental.ts records).
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

import { simplifyPolyline } from "../trace";
import type { SGPoint } from "./graph";

export type AnchorKind = "endpoint" | "junction-port" | "sharp-corner" | "loop-closure" | "semantic";

export interface ProtectedAnchor {
  /** Index into the stroke's point array. */
  index: number;
  point: SGPoint;
  kind: AnchorKind;
}

export interface AnchorOptions {
  /** Turn angle (radians) above which a vertex counts as a sharp corner
   *  (default 0.785 ≈ 45°, measured over a bounded window). */
  cornerAngleRad?: number;
  /** Window (samples per side) for corner estimation (default 3). */
  cornerWindow?: number;
  /** Semantic attachment points (indices) supplied by the caller. */
  semanticIndices?: number[];
  /** Junction-port indices supplied by the caller (the boundary pixels a
   *  stroke passes through or terminates at). */
  junctionPortIndices?: number[];
}

const cross = (o: SGPoint, a: SGPoint, b: SGPoint): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function segsProperCross(p1: SGPoint, p2: SGPoint, p3: SGPoint, p4: SGPoint): boolean {
  const l1 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const l2 = Math.hypot(p4.x - p3.x, p4.y - p3.y);
  const eps = 1e-9 * Math.max(1e-12, l1 * l2);
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

/** First proper self-crossing of one polyline (non-adjacent segment pairs;
 *  index order deterministic) — verbatim law from trace.ts's stage 5. */
export function polylineSelfCrosses(pts: SGPoint[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = i + 2; j < pts.length - 1; j++) {
      if (i === 0 && j === pts.length - 2) continue; // wrap-adjacent on an implicit loop
      if (segsProperCross(pts[i], pts[i + 1], pts[j], pts[j + 1])) return true;
    }
  }
  return false;
}

/** Classify protected anchors for one stroke (spec §11). The first and last
 *  points are always anchors (structural endpoints — or, on a closed
 *  stroke, the loop closure). Pure + deterministic. */
export function classifyAnchors(points: SGPoint[], options: AnchorOptions = {}): ProtectedAnchor[] {
  const cornerAngleRad = options.cornerAngleRad ?? 0.785;
  const window = Math.max(1, options.cornerWindow ?? 3);
  const anchors = new Map<number, AnchorKind>();

  const n = points.length;
  if (n === 0) return [];
  if (n === 1) {
    // A single-pixel stroke: its only pixel is a structural endpoint.
    anchors.set(0, "endpoint");
    return [...anchors.entries()].map(([index, kind]) => ({ index, point: points[index], kind }));
  }
  const closed = points[0].x === points[n - 1].x && points[0].y === points[n - 1].y;
  anchors.set(0, closed ? "loop-closure" : "endpoint");
  anchors.set(n - 1, closed ? "loop-closure" : "endpoint");

  for (const i of options.junctionPortIndices ?? []) {
    if (i >= 0 && i < n && !anchors.has(i)) anchors.set(i, "junction-port");
  }
  for (const i of options.semanticIndices ?? []) {
    if (i >= 0 && i < n && !anchors.has(i)) anchors.set(i, "semantic");
  }

  // Sharp corners: direction change over a bounded window on both sides.
  for (let i = 1; i < n - 1; i++) {
    if (anchors.has(i)) continue;
    const a = points[Math.max(0, i - window)];
    const b = points[i];
    const c = points[Math.min(n - 1, i + window)];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 === 0 || l2 === 0) continue;
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const turn = Math.acos(dot);
    if (turn >= cornerAngleRad) anchors.set(i, "sharp-corner");
  }

  return [...anchors.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([index, kind]) => ({ index, point: points[index], kind }));
}

export interface AnchorSimplifyResult {
  points: SGPoint[];
  /** The anchor indices that survive into `points` (all of them, exactly). */
  anchorIndices: number[];
  /** Segments that fell back to a lower ε to satisfy the self-crossing
   *  guard (evidence, not silence). */
  resimplifiedSegments: number;
}

/** Douglas–Peucker INDEPENDENTLY between consecutive protected anchors
 *  (spec §11). Every anchor survives EXACTLY (it is a segment endpoint of
 *  the DP input). Self-crossing segments re-simplify at ε/2 up to 6 steps,
 *  then keep the raw samples — the same guard ladder the production
 *  pipeline applies (PER_PATH_RESIMPLIFY_STEPS = 6). */
export function simplifyBetweenAnchors(
  points: SGPoint[],
  anchors: ProtectedAnchor[],
  epsilon: number
): AnchorSimplifyResult {
  if (points.length <= 2 || anchors.length <= 1) {
    return { points: points.slice(), anchorIndices: anchors.map((a) => a.index), resimplifiedSegments: 0 };
  }
  const indices = anchors.map((a) => a.index).filter((v, i, arr) => i === 0 || v > arr[i - 1]);
  if (indices[0] !== 0) indices.unshift(0);
  if (indices[indices.length - 1] !== points.length - 1) indices.push(points.length - 1);

  const out: SGPoint[] = [];
  let resimplifiedSegments = 0;
  for (let s = 0; s < indices.length - 1; s++) {
    const lo = indices[s];
    const hi = indices[s + 1];
    const seg = points.slice(lo, hi + 1);
    let eps = epsilon;
    let simplified = simplifyPolyline(seg, eps);
    if (polylineSelfCrosses(simplified)) {
      for (let k = 0; k < 6; k++) {
        eps = eps / 2;
        simplified = simplifyPolyline(seg, eps);
        if (!polylineSelfCrosses(simplified)) break;
      }
      if (polylineSelfCrosses(simplified)) simplified = seg;
      resimplifiedSegments++;
    }
    for (const p of simplified) {
      const last = out[out.length - 1];
      if (last && last.x === p.x && last.y === p.y) continue;
      out.push(p);
    }
  }
  return { points: out, anchorIndices: indices, resimplifiedSegments };
}
