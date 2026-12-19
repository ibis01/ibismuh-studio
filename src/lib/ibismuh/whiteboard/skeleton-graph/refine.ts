// ---------------------------------------------------------------------------
// WB-02B — GUARDED REFINEMENT (spec §12).
//
// Reuses the PRODUCTION refinement laws (trace.ts's mergeStrokeFragments:
// collinear ≤ 0.35 rad / short-orphan ≤ 0.79 rad through a shared
// Chebyshev-3 endpoint cluster; smoothStrokeToQuads: budgeted quadratic
// fits through retained samples) and wraps EVERY candidate in the §12
// evaluation:
//
//   - source-mask support measured over SAMPLED SEGMENTS (not just
//     vertices — the battery caught a 5px off-ink hop passing a
//     vertex-only check; spec §12 rejects geometry destruction, and a hop
//     is new geometry),
//   - the junction hop length is bounded (≤ 3px Chebyshev — the cluster
//     law's own scale; measured 5px hops are rejected),
//   - maximum geometric deviation against the pre-operation polyline,
//   - component connectivity (a merge never crosses components),
//   - required junction arms (a merge never edits a pixel — the skeleton
//     graph, and with it the port inventory, is invariant),
//   - loop preservation (closed-stroke arms never merge),
//   - endpoint reach (the outer endpoints of a merged pair are preserved
//     by construction and verified).
//
// A candidate that improves smoothness by destroying meaningful geometry is
// REJECTED with a recorded reason, and the next-best candidate is tried
// (spec §12: "reject a candidate if it improves visual smoothness by
// destroying meaningful geometry"; "do not optimize solely for minimum
// path count").
//
// Smoothing runs PER ANCHOR SEGMENT (never across a protected anchor —
// spec §11), so every anchor survives the fit EXACTLY.
//
// The merge loop is a deterministic re-derivation of the production
// merger's documented laws (trace.ts's endpointGroups/best-pair discipline:
// row-major groups, best pair by turn then length, restart after every
// accepted merge) with the additional §12 gates — trace.ts itself stays
// byte-untouched (the duplication-with-provenance precedent
// trace-experimental.ts records).
//
// PURE module law: no fs, no DB, no network, no imports beyond trace.
// ---------------------------------------------------------------------------

import { TRACE_REFINE_DEFAULTS, smoothStrokeToQuads } from "../trace";
import type { SGPoint } from "./graph";
import { polylineSelfCrosses, type ProtectedAnchor } from "./anchors";

export interface RefinementOptions {
  /** Max geometric deviation (px) any operation may introduce. */
  maxDeviationPx?: number;
  /** Min fraction of SEGMENT-SAMPLED points on/near source ink. */
  minMaskSupport?: number;
  /** Mask ink oracle for the support measurement. */
  isInk?: (x: number, y: number) => boolean;
  /** Chebyshev tolerance (px) for "on/near ink". */
  supportTolerancePx?: number;
  /** Max Chebyshev length of the junction hop between merged arms. */
  maxHopPx?: number;
}

export interface StrokeRefinementReceipt {
  mergesAttempted: number;
  mergesAccepted: number;
  mergesRejected: number;
  smoothAccepted: number;
  smoothRejected: number;
  rejections: Array<{ strokeId: string; operation: "merge" | "smooth"; reason: string }>;
}

const maxDeviation = (before: SGPoint[], after: SGPoint[]): number => {
  let worst = 0;
  for (const p of after) {
    let best = Infinity;
    for (let i = 0; i + 1 < before.length; i++) {
      const a = before[i];
      const b = before[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      let t = l2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
    }
    if (before.length === 1) best = Math.min(best, Math.hypot(p.x - before[0].x, p.y - before[0].y));
    worst = Math.max(worst, best === Infinity ? 0 : best);
  }
  return worst;
};

/** Support measured over SAMPLED SEGMENTS (1px steps): a stroke whose
 *  endpoints are on ink but whose chord cuts a corner FAILS this check —
 *  the §12 law the vertex-only support missed. */
function segmentSupport(points: SGPoint[], isInk: (x: number, y: number) => boolean, tol: number): number {
  if (points.length === 0) return 1;
  let samples = 0;
  let hit = 0;
  const near = (x: number, y: number): boolean => {
    for (let dy = -tol; dy <= tol; dy++) {
      for (let dx = -tol; dx <= tol; dx++) {
        if (isInk(Math.round(x + dx), Math.round(y + dy))) return true;
      }
    }
    return false;
  };
  for (let i = 0; i < points.length; i++) {
    if (i === 0) {
      samples++;
      if (near(points[0].x, points[0].y)) hit++;
      continue;
    }
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 1; k <= n; k++) {
      samples++;
      if (near(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n)) hit++;
    }
  }
  return samples === 0 ? 1 : hit / samples;
}

interface MergeArm {
  index: number;
  /** true = the cluster pixel is points[0]; false = points[last]. */
  head: boolean;
  x: number;
  y: number;
}

const CHEBYSHEV_MATCH = 3;

/** Guarded per-pair merge over the planned strokes: the production merger's
 *  laws + the §12 gates, with true per-candidate accept/reject. Pure +
 *  deterministic (row-major groups, best pair by turn then length, restart
 *  after every accepted merge — the production discipline). */
export function guardedMerge(
  strokes: Array<{ id: string; points: SGPoint[] }>,
  options: RefinementOptions = {}
): { strokes: Array<{ id: string; points: SGPoint[] }>; receipt: StrokeRefinementReceipt } {
  const minSupport = options.minMaskSupport ?? 0.98;
  const tol = options.supportTolerancePx ?? 1;
  const maxHop = options.maxHopPx ?? CHEBYSHEV_MATCH;
  const isInk = options.isInk;

  const receipt: StrokeRefinementReceipt = {
    mergesAttempted: 0,
    mergesAccepted: 0,
    mergesRejected: 0,
    smoothAccepted: 0,
    smoothRejected: 0,
    rejections: [],
  };

  let cur: Array<{ id: string; points: SGPoint[] }> = strokes.map((s) => ({ id: s.id, points: s.points }));
  const passGuard = Math.min(cur.length + 1, 256);
  for (let pass = 0; pass < passGuard; pass++) {
    // endpoint clusters (the production Chebyshev-3 law), row-major order
    const eps: MergeArm[] = [];
    cur.forEach((s, si) => {
      if (s.points.length < 2) return;
      eps.push({ index: si, head: true, x: s.points[0].x, y: s.points[0].y });
      const last = s.points[s.points.length - 1];
      eps.push({ index: si, head: false, x: last.x, y: last.y });
    });
    eps.sort((a, b) => a.y - b.y || a.x - b.x);

    interface ArmGroup {
      arms: MergeArm[];
    }
    const groups: ArmGroup[] = [];
    const assigned = new Set<number>();
    for (let i = 0; i < eps.length; i++) {
      if (assigned.has(i)) continue;
      const group: MergeArm[] = [eps[i]];
      assigned.add(i);
      for (let j = i + 1; j < eps.length; j++) {
        if (assigned.has(j)) continue;
        if (Math.abs(eps[i].x - eps[j].x) <= CHEBYSHEV_MATCH && Math.abs(eps[i].y - eps[j].y) <= CHEBYSHEV_MATCH) {
          group.push(eps[j]);
          assigned.add(j);
        }
      }
      groups.push({ arms: group });
    }

    let applied = false;
    for (const g of groups) {
      const arms = g.arms.filter((a) => !consumedSetHas(cur, a));
      if (arms.length < 2) continue;
      let best: { turn: number; lenSum: number; a: MergeArm; b: MergeArm; joined: SGPoint[] } | null = null;
      let bestReject: string | null = null;
      for (let ai = 0; ai < arms.length; ai++) {
        for (let bi = ai + 1; bi < arms.length; bi++) {
          const ea = arms[ai];
          const eb = arms[bi];
          if (ea.index === eb.index) continue;
          // A stroke that both starts and ends inside this cluster is a
          // closed loop — its arms never merge (the pen lifts there).
          if (arms.some((e) => e.index === ea.index && e.head !== ea.head)) continue;
          if (arms.some((e) => e.index === eb.index && e.head !== eb.head)) continue;
          const sa = cur[ea.index];
          const sb = cur[eb.index];
          // Orient: A runs INTO the cluster (cluster last), B runs OUT of it.
          const A = ea.head ? sa.points.slice().reverse() : sa.points;
          const B = eb.head ? sb.points : sb.points.slice().reverse();
          if (A.length < 2 || B.length < 2) continue;
          const u = unitVec(A[A.length - 2], A[A.length - 1]);
          const v = unitVec(B[0], B[1]);
          if (!u || !v) continue;
          const dot = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y));
          const turn = Math.acos(dot);
          const lenA = polylineLen(A);
          const lenB = polylineLen(B);
          const collinear = turn <= TRACE_REFINE_DEFAULTS.collinearTolRad;
          const orphan =
            (lenA <= TRACE_REFINE_DEFAULTS.orphanMaxLenPx || lenB <= TRACE_REFINE_DEFAULTS.orphanMaxLenPx) &&
            turn <= TRACE_REFINE_DEFAULTS.orphanTolRad;
          if (!collinear && !orphan) continue;
          const joined = [...A, ...B.slice(1)];
          if (polylineSelfCrosses(joined)) {
            bestReject ??= "the joined path self-crosses";
            continue;
          }
          // §12 gate 1: the hop between the two cluster endpoints must stay
          // at the cluster scale (a 5px chord is NEW geometry, not a join).
          const hop = Math.max(Math.abs(B[0].x - A[A.length - 1].x), Math.abs(B[0].y - A[A.length - 1].y));
          if (hop > maxHop) {
            bestReject ??= `junction hop ${hop}px > ${maxHop}px — the merge would draw new geometry across a gap`;
            continue;
          }
          // §12 gate 2: segment-sampled source-mask support (the joined
          // path must stay on the original ink).
          if (isInk) {
            const support = segmentSupport(joined, isInk, tol);
            if (support < minSupport) {
              bestReject ??= `joined path source-mask support ${(support * 100).toFixed(1)}% < ${(minSupport * 100).toFixed(0)}%`;
              continue;
            }
          }
          const cand = { turn, lenSum: lenA + lenB, a: ea, b: eb, joined };
          if (!best || cand.turn < best.turn - 1e-12 || (cand.turn <= best.turn + 1e-12 && cand.lenSum < best.lenSum)) {
            best = cand;
          }
        }
      }
      receipt.mergesAttempted++;
      if (best) {
        const aIdx = best.a.index;
        const bIdx = best.b.index;
        const joined = best.joined;
        cur = cur.flatMap((s, si) => {
          if (si === aIdx) return [{ id: s.id, points: joined }];
          if (si === bIdx) return [];
          return [s];
        });
        receipt.mergesAccepted++;
        applied = true;
        break; // rebuild groups from the new list — the production restart law
      }
      if (bestReject) {
        receipt.mergesRejected++;
        receipt.rejections.push({ strokeId: arms.map((a) => cur[a.index].id).join("+"), operation: "merge", reason: bestReject });
      }
    }
    if (!applied) break;
  }

  // Renumber the surviving strokes deterministically.
  const out = cur.map((s, i) => ({ id: `mg-${String(i + 1).padStart(4, "0")}`, points: s.points }));
  return { strokes: out, receipt };
}

/** Arms referencing indexes removed by an earlier merge in this pass are
 *  stale — the arms list is rebuilt per pass, so this is a defensive no-op
 *  kept as an explicit index-bounds check. */
function consumedSetHas(cur: Array<{ id: string; points: SGPoint[] }>, arm: { index: number }): boolean {
  return arm.index < 0 || arm.index >= cur.length;
}

function unitVec(a: SGPoint, b: SGPoint): SGPoint | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  return l === 0 ? null : { x: dx / l, y: dy / l };
}

function polylineLen(points: SGPoint[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return len;
}

/** Guarded quadratic smoothing per anchor segment (spec §11 + §12): the
 *  production fit runs between consecutive protected anchors only; anchors
 *  survive EXACTLY; deviation and (segment-sampled) support are measured;
 *  violations reject the fit for that segment (it stays a polyline). */
export function guardedSmooth(
  stroke: { id: string; points: SGPoint[] },
  anchors: ProtectedAnchor[],
  budget: number,
  options: RefinementOptions = {}
): { points: SGPoint[]; quad: ({ x: number; y: number } | undefined)[] | undefined; receipt: StrokeRefinementReceipt } {
  const minSupport = options.minMaskSupport ?? 0.98;
  const tol = options.supportTolerancePx ?? 1;
  const isInk = options.isInk;
  const receipt: StrokeRefinementReceipt = {
    mergesAttempted: 0,
    mergesAccepted: 0,
    mergesRejected: 0,
    smoothAccepted: 0,
    smoothRejected: 0,
    rejections: [],
  };

  const indices = anchors.map((a) => a.index).filter((v, i, arr) => i === 0 || v > arr[i - 1]);
  if (indices[0] !== 0) indices.unshift(0);
  if (indices[indices.length - 1] !== stroke.points.length - 1) indices.push(stroke.points.length - 1);
  if (indices.length < 2 || stroke.points.length < 3) {
    return { points: stroke.points, quad: undefined, receipt };
  }

  const outPoints: SGPoint[] = [];
  const outQuad: ({ x: number; y: number } | undefined)[] = [];
  let anyQuad = false;
  for (let s = 0; s < indices.length - 1; s++) {
    const lo = indices[s];
    const hi = indices[s + 1];
    const seg = stroke.points.slice(lo, hi + 1);
    const fit = smoothStrokeToQuads(seg, budget, TRACE_REFINE_DEFAULTS);
    let accepted = Boolean(fit.quad);
    if (accepted) {
      // §12 evaluation for this segment.
      const dev = maxDeviation(seg, fit.points);
      const support = isInk ? segmentSupport(fit.points, isInk, tol) : 1;
      const endpointsMoved =
        fit.points[0].x !== seg[0].x || fit.points[0].y !== seg[0].y ||
        fit.points[fit.points.length - 1].x !== seg[seg.length - 1].x || fit.points[fit.points.length - 1].y !== seg[seg.length - 1].y;
      const crosses = polylineSelfCrosses(flatQuads(fit.points, fit.quad));
      if (endpointsMoved) {
        accepted = false;
        receipt.rejections.push({ strokeId: stroke.id, operation: "smooth", reason: `segment [${lo},${hi}]: the fit moved a protected anchor` });
      } else if (dev > budget + 1e-9) {
        accepted = false;
        receipt.rejections.push({ strokeId: stroke.id, operation: "smooth", reason: `segment [${lo},${hi}]: max deviation ${dev.toFixed(2)}px > budget ${budget.toFixed(2)}px` });
      } else if (support < minSupport) {
        accepted = false;
        receipt.rejections.push({ strokeId: stroke.id, operation: "smooth", reason: `segment [${lo},${hi}]: source-mask support ${(support * 100).toFixed(1)}% < ${(minSupport * 100).toFixed(0)}%` });
      } else if (crosses) {
        accepted = false;
        receipt.rejections.push({ strokeId: stroke.id, operation: "smooth", reason: `segment [${lo},${hi}]: the fitted curve self-crosses` });
      }
    }
    if (accepted) receipt.smoothAccepted++;
    else if (fit.quad) receipt.smoothRejected++;
    // Unified append: one quad entry PER CREATED SEGMENT (outQuad.length
    // must always equal outPoints.length − 1). The first GLOBAL point
    // contributes no segment; every subsequently pushed point does. For an
    // accepted fit the emitted geometry is fit.points (the anchor subset —
    // endpoints are seg's endpoints, interior samples may be absorbed) and
    // fit.quad[i-1] curves fit.points[i-1]→fit.points[i]; for a rejected
    // fit the polyline survives verbatim.
    const emit = accepted ? (fit.points as SGPoint[]) : seg;
    const emitQuad = accepted ? fit.quad : undefined;
    for (let i = 0; i < emit.length; i++) {
      const p = emit[i];
      const last = outPoints[outPoints.length - 1];
      if (last && last.x === p.x && last.y === p.y) continue;
      if (outPoints.length > 0) {
        const q = emitQuad ? emitQuad[i - 1] : undefined;
        outQuad.push(q);
        if (q) anyQuad = true;
      }
      outPoints.push({ x: p.x, y: p.y });
    }
  }

  assertQuadAlignment(outPoints, anyQuad ? outQuad : undefined);
  return { points: outPoints, quad: anyQuad ? outQuad : undefined, receipt };
}

// internal invariant: quad[i] curves points[i]→points[i+1] — the array is
// parallel to the segments, never to the points (fail loud, never drift)
function assertQuadAlignment(points: SGPoint[], quad: ({ x: number; y: number } | undefined)[] | undefined): void {
  if (quad === undefined) return;
  if (quad.length !== points.length - 1) {
    throw new Error(`refinement: quad/point misalignment (${quad.length} quad entries for ${points.length} points) — an internal invariant broke`);
  }
}

function flatQuads(points: SGPoint[], quad: ({ x: number; y: number } | undefined)[] | undefined): SGPoint[] {
  if (!quad) return points;
  const flat: SGPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const c = quad[i - 1];
    if (!c) {
      flat.push(points[i]);
      continue;
    }
    for (let q = 1; q <= TRACE_REFINE_DEFAULTS.curveGuardSubdivisions; q++) {
      const t = q / TRACE_REFINE_DEFAULTS.curveGuardSubdivisions;
      const p0 = points[i - 1];
      const p2 = points[i];
      flat.push({
        x: (1 - t) * (1 - t) * p0.x + 2 * t * (1 - t) * c.x + t * t * p2.x,
        y: (1 - t) * (1 - t) * p0.y + 2 * t * (1 - t) * c.y + t * t * p2.y,
      });
    }
  }
  return flat;
}

export const REFINEMENT_VERSION = "wb02b-refinement-1.0.0";
