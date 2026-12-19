// ---------------------------------------------------------------------------
// WB-02B — STAGE METRICS + ATTRIBUTION RECEIPTS (spec §13).
//
// Every structural metric the spec names, measured at each stage, with a
// receipt per stage:
//
//   A. Skeletonization        — the mask → canonical skeleton stage
//   B. Graph construction     — vertices/edges/suppression/cycle rank
//   C. Junction contraction   — regions, ports, arm inventory
//   D. Chain extraction       — traversal completeness (unvisited edges),
//                               path inventory
//   E. Simplification         — anchor-protected DP: displacement, coverage
//   F. Refinement             — merges/smoothing + guarded rejections
//
// THE ATTRIBUTION LAW (spec §13): the receipts must identify the EXACT
// stage responsible for any structural loss — so the required-arm
// annotations are measured at EVERY stage with the same tolerance law, and
// a stage that drops an arm below the floor names itself in `losses`.
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

import { describeTopology } from "../topology-evaluation";
import type { SkeletonGraph } from "./graph";
import type { JunctionContraction } from "./junction";
import type { TraversalResult } from "./traversal";
import type { ContinuationPlan } from "./continuation";
import type { StrokeRefinementReceipt } from "./refine";

export const WB02B_ARM_COVERAGE_MIN = 0.95;
export const WB02B_ARM_TOLERANCE_PX = 2;

/** Structural-arm annotation (structurally compatible with the fixture
 *  corpus's RequiredArm; defined here to keep the module layering clean). */
export interface ArmAnnotation {
  id: string;
  samples: Array<{ x: number; y: number }>;
  anchor?: { x: number; y: number };
  advisory?: boolean;
}

export interface PathArmCoverage {
  armId: string;
  coverage: number;
  hit: number;
  total: number;
  anchored: boolean;
}

/** Chebyshev distance from a point to a segment (the frozen corpus
 *  tolerance law — armTolerancePx 2 Chebyshev, WB-02A fixture-manifest):
 *  minimize max(|px-cx|, |py-cy|) over the segment. The objective is a max
 *  of two convex absolute linear functions, so its minimum over [0,1] sits
 *  at an endpoint, a zero crossing, or a |f|=|g| crossing — all enumerated
 *  exactly. */
function chebyshevPointSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx0 = p.x - a.x;
  const fy0 = p.y - a.y;
  const evalT = (t: number): number => Math.max(Math.abs(p.x - (a.x + t * dx)), Math.abs(p.y - (a.y + t * dy)));
  const cands = [0, 1];
  if (dx !== 0) cands.push(fx0 / dx);
  if (dy !== 0) cands.push(fy0 / dy);
  if (dx - dy !== 0) cands.push((fx0 - fy0) / (dx - dy));
  if (dx + dy !== 0) cands.push((fx0 + fy0) / (dx + dy));
  let best = Infinity;
  for (const t0 of cands) {
    const t = Math.max(0, Math.min(1, t0));
    best = Math.min(best, evalT(t));
  }
  return best;
}

function euclidPointSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export type CoverageMetric = "chebyshev" | "euclidean";

/** Point-to-segment coverage of one arm by a set of paths. Default metric:
 *  CHEBYSHEV — the frozen corpus tolerance law (armTolerancePx 2 Chebyshev,
 *  the WB-02A fixture-manifest + battery law). "euclidean" is kept for
 *  comparability with the WB-02A closure's stage-analysis receipts, which
 *  measured Euclidean ≤ 2 (a stricter law — recorded where compared). */
export function armCoverageFromPaths(
  samples: Array<{ x: number; y: number }>,
  paths: Array<Array<{ x: number; y: number }>>,
  anchor?: { x: number; y: number },
  tolerance = WB02B_ARM_TOLERANCE_PX,
  metric: CoverageMetric = "chebyshev"
): { coverage: number; hit: number; anchored: boolean } {
  const dist = metric === "chebyshev" ? chebyshevPointSegment : euclidPointSegment;
  let hit = 0;
  for (const s of samples) {
    let best = Infinity;
    for (const st of paths) {
      for (let i = 0; i + 1 < st.length; i++) {
        best = Math.min(best, dist(s, st[i], st[i + 1]));
      }
      if (st.length === 1) {
        best = metric === "chebyshev"
          ? Math.min(best, Math.max(Math.abs(s.x - st[0].x), Math.abs(s.y - st[0].y)))
          : Math.min(best, Math.hypot(s.x - st[0].x, s.y - st[0].y));
      }
    }
    if (best <= tolerance + 1e-9) hit++;
  }
  return { coverage: samples.length ? hit / samples.length : 1, hit, anchored: Boolean(anchor) };
}

export function pathArmCoverages(arms: ArmAnnotation[], paths: Array<Array<{ x: number; y: number }>>): PathArmCoverage[] {
  return arms.map((arm) => {
    const r = armCoverageFromPaths(arm.samples, paths, arm.anchor);
    return { armId: arm.id, coverage: Math.round(r.coverage * 10000) / 10000, hit: r.hit, total: arm.samples.length, anchored: r.anchored };
  });
}

/** Skeleton-level arm coverage: nearest skeleton VERTEX within the
 *  Chebyshev tolerance, and (anchored arms) within the anchor's graph
 *  component. */
export function skeletonArmCoverages(
  arms: ArmAnnotation[],
  graph: SkeletonGraph
): PathArmCoverage[] {
  const vertexSet = new Set(graph.vertices.map((v) => v.id));
  const nearest = (x: number, y: number, tol: number, compFilter?: number): boolean => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    for (let dy = -tol; dy <= tol; dy++) {
      for (let dx = -tol; dx <= tol; dx++) {
        const nx = xi + dx;
        const ny = yi + dy;
        if (nx < 0 || ny < 0 || nx >= graph.w || ny >= graph.h) continue;
        const id = ny * graph.w + nx;
        if (!vertexSet.has(id)) continue;
        if (compFilter !== undefined && graph.componentOfVertex.get(id) !== compFilter) continue;
        return true;
      }
    }
    return false;
  };
  return arms.map((arm) => {
    const anchorComp = arm.anchor
      ? (() => {
          const anchor = arm.anchor;
          const xi = Math.round(anchor.x);
          const yi = Math.round(anchor.y);
          for (let dy = -WB02B_ARM_TOLERANCE_PX; dy <= WB02B_ARM_TOLERANCE_PX; dy++) {
            for (let dx = -WB02B_ARM_TOLERANCE_PX; dx <= WB02B_ARM_TOLERANCE_PX; dx++) {
              const nx = xi + dx;
              const ny = yi + dy;
              if (nx < 0 || ny < 0 || nx >= graph.w || ny >= graph.h) continue;
              const id = ny * graph.w + nx;
              if (vertexSet.has(id)) return graph.componentOfVertex.get(id);
            }
          }
          return undefined;
        })()
      : undefined;
    let hit = 0;
    for (const s of arm.samples) {
      if (nearest(s.x, s.y, WB02B_ARM_TOLERANCE_PX, anchorComp)) hit++;
    }
    const coverage = arm.samples.length ? hit / arm.samples.length : 1;
    return { armId: arm.id, coverage: Math.round(coverage * 10000) / 10000, hit, total: arm.samples.length, anchored: arm.anchor !== undefined };
  });
}

export interface StageMetricSet {
  skeletonPixels: number;
  connectedComponents: number;
  endpoints: number;
  junctionClusters: number;
  requiredJunctionArms?: number;
  cycleCount: number;
  extractedPathCount: number;
  unvisitedGraphEdges: number;
  endpointDisplacement?: { mean: number; max: number };
  perArmCoverage?: PathArmCoverage[];
  sourceMaskSupport?: number;
  pathLength?: { total: number; mean: number };
  penUpTravelDistance?: number;
}

export type StageId = "A-skeletonization" | "B-graph-construction" | "C-junction-contraction" | "D-chain-extraction" | "E-simplification" | "F-refinement";

export interface StageReceipt {
  stage: StageId;
  metrics: StageMetricSet;
  /** Named structural losses AT THIS STAGE (coverage drops below the §14
   *  floor on certified arms, unaccounted edges, lost components/cycles). */
  losses: string[];
  notes?: string[];
}

function coverageLosses(coverages: PathArmCoverage[] | undefined, floor = WB02B_ARM_COVERAGE_MIN): string[] {
  if (!coverages) return [];
  return coverages
    .filter((c) => c.coverage < floor)
    .map((c) => `arm ${c.armId} coverage ${(c.coverage * 100).toFixed(1)}% < ${(floor * 100).toFixed(0)}%`);
}

export function sourceMaskSupportOf(paths: Array<Array<{ x: number; y: number }>>, isInk: (x: number, y: number) => boolean, tol = 1): number {
  let samples = 0;
  let hit = 0;
  for (const p of paths) {
    for (const pt of p) {
      samples++;
      let near = false;
      for (let dy = -tol; dy <= tol && !near; dy++) {
        for (let dx = -tol; dx <= tol && !near; dx++) {
          if (isInk(Math.round(pt.x + dx), Math.round(pt.y + dy))) near = true;
        }
      }
      if (near) hit++;
    }
  }
  return samples === 0 ? 1 : hit / samples;
}

export function pathLengthStats(paths: Array<Array<{ x: number; y: number }>>): { total: number; mean: number } {
  let total = 0;
  for (const p of paths) {
    for (let i = 1; i < p.length; i++) total += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  }
  return { total, mean: paths.length ? total / paths.length : 0 };
}

/** Pen-up travel: hop distances between consecutive strokes' tips in draw
 *  order (the pen lifts between strokes). */
export function penUpTravel(paths: Array<Array<{ x: number; y: number }>>): number {
  let travel = 0;
  for (let s = 1; s < paths.length; s++) {
    const prev = paths[s - 1];
    const cur = paths[s];
    if (prev.length === 0 || cur.length === 0) continue;
    travel += Math.hypot(cur[0].x - prev[prev.length - 1].x, cur[0].y - prev[prev.length - 1].y);
  }
  return travel;
}

function countInk(m: Uint8Array): number {
  let n = 0;
  for (const v of m) if (v) n++;
  return n;
}

const closedCycleCount = (paths: Array<Array<{ x: number; y: number }>>): number =>
  paths.filter((p) => p.length > 1 && p[0].x === p[p.length - 1].x && p[0].y === p[p.length - 1].y).length;

export interface StageReceiptInputs {
  /** The ORIGINAL binary mask (0/1) — stage A's input. */
  sourceMask: Uint8Array;
  /** The canonical skeleton (0/1) — stage A's output. */
  skeleton: Uint8Array;
  w: number;
  h: number;
  skeletonization: { algorithm: string; converged: boolean; cycles: number };
  graph: SkeletonGraph;
  contraction: JunctionContraction;
  traversal: TraversalResult;
  plan: ContinuationPlan;
  /** E: strokes after anchor-protected simplification. */
  simplifiedStrokes: Array<Array<{ x: number; y: number }>>;
  /** F: strokes after guarded refinement. */
  refinedStrokes: Array<Array<{ x: number; y: number }>>;
  refinementReceipt: StrokeRefinementReceipt;
  arms: ArmAnnotation[];
  isInk: (x: number, y: number) => boolean;
}

/** Build the six §13 stage receipts with exact-stage attribution. */
export function buildStageReceipts(input: StageReceiptInputs): StageReceipt[] {
  const { sourceMask, skeleton, w, h, skeletonization, graph, contraction, traversal, plan, simplifiedStrokes, refinedStrokes, refinementReceipt, arms, isInk } = input;

  const maskTopo = describeTopology(sourceMask, w, h);
  const skeletonTopo = describeTopology(skeleton, w, h);
  const chainPaths = traversal.chains.map((c) => c.points);
  const simp = {
    armCoverages: pathArmCoverages(arms, simplifiedStrokes),
    support: sourceMaskSupportOf(simplifiedStrokes, isInk),
    lengths: pathLengthStats(simplifiedStrokes),
    penUp: penUpTravel(simplifiedStrokes),
  };
  const ref = {
    armCoverages: pathArmCoverages(arms, refinedStrokes),
    support: sourceMaskSupportOf(refinedStrokes, isInk),
    lengths: pathLengthStats(refinedStrokes),
    penUp: penUpTravel(refinedStrokes),
  };

  // Endpoint displacement: skeleton degree-1 vertices vs the nearest
  // refined-path point.
  const endpointVerts = graph.vertices.filter((v) => v.degree === 1);
  let dispSum = 0;
  let dispMax = 0;
  for (const v of endpointVerts) {
    let best = Infinity;
    for (const p of refinedStrokes) {
      for (const pt of p) best = Math.min(best, Math.hypot(pt.x - v.x, pt.y - v.y));
    }
    if (best !== Infinity) {
      dispSum += best;
      dispMax = Math.max(dispMax, best);
    }
  }
  const displacement = endpointVerts.length ? { mean: dispSum / endpointVerts.length, max: dispMax } : undefined;

  const base = {
    skeletonPixels: countInk(skeleton),
    connectedComponents: skeletonTopo.foregroundComponents,
    endpoints: skeletonTopo.endpoints,
    junctionClusters: skeletonTopo.junctionClusters,
    requiredJunctionArms: arms.length,
    cycleCount: graph.cycleRank,
    unvisitedGraphEdges: traversal.unvisitedEdgeIds.length,
  };

  const skelCov = skeletonArmCoverages(arms, graph);

  const receiptA: StageReceipt = {
    stage: "A-skeletonization",
    metrics: {
      ...base,
      cycleCount: skeletonTopo.graphCycleRank,
      extractedPathCount: 0,
      perArmCoverage: skelCov,
    },
    losses: coverageLosses(skelCov),
    notes: [
      `algorithm ${skeletonization.algorithm}, ${skeletonization.cycles} cycles, converged=${skeletonization.converged}`,
      `source-mask topology ${maskTopo.foregroundComponents} components / ${maskTopo.holes} holes → skeleton ${skeletonTopo.foregroundComponents} / ${skeletonTopo.holes} (the WB-02A battery's preservation law, re-measured here)`,
    ],
  };

  const receiptB: StageReceipt = {
    stage: "B-graph-construction",
    metrics: {
      ...base,
      cycleCount: graph.cycleRank,
      extractedPathCount: 0,
      perArmCoverage: skelCov,
    },
    losses: [],
    notes: [
      `vertices ${graph.vertices.length} = skeleton pixels; edges ${graph.edges.length} (${graph.edges.filter((e) => e.kind === "diagonal").length} diagonal, ${graph.edges.filter((e) => e.kind === "orthogonal").length} orthogonal)`,
      `${graph.suppressedDiagonals} redundant diagonals suppressed by the orthogonal-bridge law (spec §7.2)`,
      `cycle rank E−V+C = ${graph.cycleRank} (raw 8-adjacency rank ${skeletonTopo.graphCycleRank})`,
    ],
  };

  const receiptC: StageReceipt = {
    stage: "C-junction-contraction",
    metrics: {
      ...base,
      junctionClusters: contraction.junctions.length,
      requiredJunctionArms: contraction.junctions.reduce((a, j) => a + j.ports.length, 0),
      extractedPathCount: 0,
      perArmCoverage: skelCov,
    },
    losses: [],
    notes: [
      `${contraction.junctions.length} junction regions contracted from ${skeletonTopo.junctionClusters} raw degree-≥3 clusters; ${contraction.internalEdgeIds.length} region-internal edges owned by the regions`,
      `ports per region: ${contraction.junctions.map((j) => `${j.id}:${j.ports.length}`).join(", ") || "none"}`,
    ],
  };

  const receiptD: StageReceipt = {
    stage: "D-chain-extraction",
    metrics: {
      ...base,
      extractedPathCount: traversal.chains.length,
      perArmCoverage: pathArmCoverages(arms, chainPaths),
    },
    losses: [
      ...(traversal.unvisitedEdgeIds.length > 0 ? [`${traversal.unvisitedEdgeIds.length} graph edge(s) unaccounted after traversal — spec §9 violation`] : []),
      ...coverageLosses(pathArmCoverages(arms, chainPaths)),
    ],
    notes: [
      `chains: ${traversal.counts.endpointChains} endpoint-originating, ${traversal.counts.junctionChains} junction-originating, ${traversal.counts.loops} loops, ${traversal.counts.isolated} isolated`,
      `${plan.pairs.length} junction continuations accepted, ${plan.rejected.length} candidates rejected`,
    ],
  };

  const receiptE: StageReceipt = {
    stage: "E-simplification",
    metrics: {
      ...base,
      extractedPathCount: simplifiedStrokes.length,
      endpointDisplacement: displacement,
      perArmCoverage: simp.armCoverages,
      sourceMaskSupport: simp.support,
      pathLength: simp.lengths,
      penUpTravelDistance: simp.penUp,
    },
    losses: coverageLosses(simp.armCoverages),
    notes: [
      "anchor-protected DP between protected anchors: structural endpoints, junction ports, sharp corners and loop closures survive EXACTLY",
      `${closedCycleCount(simplifiedStrokes)} closed cycles among ${simplifiedStrokes.length} paths`,
    ],
  };

  const receiptF: StageReceipt = {
    stage: "F-refinement",
    metrics: {
      ...base,
      extractedPathCount: refinedStrokes.length,
      endpointDisplacement: displacement,
      perArmCoverage: ref.armCoverages,
      sourceMaskSupport: ref.support,
      pathLength: ref.lengths,
      penUpTravelDistance: ref.penUp,
    },
    losses: [
      ...coverageLosses(ref.armCoverages),
      ...(refinementReceipt.rejections.length > 0 ? [`${refinementReceipt.rejections.length} refinement candidate(s) rejected by the §12 guardrails (recorded with reasons)`] : []),
    ],
    notes: [
      `merges attempted/accepted/rejected ${refinementReceipt.mergesAttempted}/${refinementReceipt.mergesAccepted}/${refinementReceipt.mergesRejected}; smoothing accepted/rejected ${refinementReceipt.smoothAccepted}/${refinementReceipt.smoothRejected}`,
      `${closedCycleCount(refinedStrokes)} closed cycles among ${refinedStrokes.length} paths`,
      `endpoint displacement vs skeleton endpoints: mean ${displacement ? displacement.mean.toFixed(2) : "n/a"}px, max ${displacement ? displacement.max.toFixed(2) : "n/a"}px`,
      `source-mask support ${(ref.support * 100).toFixed(1)}%`,
      `pen-up travel ${ref.penUp.toFixed(1)}px across ${refinedStrokes.length} paths`,
    ],
  };

  return [receiptA, receiptB, receiptC, receiptD, receiptE, receiptF];
}
