// ---------------------------------------------------------------------------
// WB-02B — the JUNCTION-AWARE EXTRACTION PIPELINE (spec §7–§14).
//
//   mask → A canonical thinning (canonical-thinning.ts — the WB-02A
//           candidate foundation; no second thinning policy is created)
//        → B skeleton graph construction (graph.ts)
//        → C junction contraction (junction.ts)
//        → D edge traversal (traversal.ts) — zero unaccounted edges
//        → §10 junction continuation (continuation.ts) → strokes
//        → E anchor-protected simplification (anchors.ts)
//        → F guarded refinement (refine.ts, optional — variant D)
//        → §13 stage receipts (receipts.ts)
//        → §18 DrawingGuides (stable ids, ordered geometry, provenance)
//
// The legacy production route is byte-compatible by construction: this
// module adds a NEW opt-in pipeline and never touches trace.ts (its blob
// stays ee5bd5d8), Agent A's renderer, or any shared production file.
//
// PURE module law: no fs, no DB, no network (sharp is NOT needed — the
// caller supplies the binary mask).
// ---------------------------------------------------------------------------

import { canonicalThinning } from "../canonical-thinning";
import { buildSkeletonGraph, SKELETON_GRAPH_VERSION, type SkeletonGraph } from "./graph";
import { contractJunctions, JUNCTION_CONTRACTION_VERSION, type JunctionContraction } from "./junction";
import { traverseGraph, TRAVERSAL_VERSION, type TraversalResult } from "./traversal";
import { assembleStrokes, CONTINUATION_VERSION, planContinuation, type ContinuationPlan, type PlannedStroke } from "./continuation";
import { classifyAnchors, simplifyBetweenAnchors, type AnchorSimplifyResult, type ProtectedAnchor } from "./anchors";
import { guardedMerge, guardedSmooth, REFINEMENT_VERSION, type RefinementOptions, type StrokeRefinementReceipt } from "./refine";
import { buildStageReceipts, WB02B_ARM_COVERAGE_MIN, type StageReceipt, type ArmAnnotation } from "./receipts";

export type ExtractionThinning = "zhang-suen" | "guo-hall";

export interface ExtractionOptions {
  /** Stage-A algorithm. Default "zhang-suen" (the §11 selection's clean-line
   *  art choice; the caller may pass "guo-hall" for tiny-feature artwork). */
  thinning?: ExtractionThinning;
  /** Supply a converged skeleton directly (skips stage A's thinning; the
   *  receipt records algorithm "provided"). */
  providedSkeleton?: Uint8Array;
  suppressRedundantDiagonals?: boolean;
  tangentWindowPx?: number;
  minContinuity?: number;
  ambiguityMargin?: number;
  /** Stage-E DP epsilon (default 1.2 — the pipeline's own constant). */
  simplifyEpsilon?: number;
  /** Stage-F refinement mode. "none" (default) = variant C semantics;
   *  "protected-anchor" = variant D semantics (anchor-segment quadratic
   *  smoothing + the guarded merge pass). */
  refinement?: "none" | "protected-anchor";
  refinementOptions?: RefinementOptions;
  /** Corner angle for §11 sharp-corner anchors (default 0.785 rad). */
  cornerAngleRad?: number;
  /** Required-arm annotations (optional) — drive the §13/§14 receipts. */
  arms?: ArmAnnotation[];
}

export interface DrawingGuide {
  /** Stable identity: `sg-<n>` assigned in deterministic assembly order
   *  (same input bytes ⇒ same ids — pinned by the battery). */
  pathId: string;
  /** Ordered pen geometry (raster px of the extraction coordinate system). */
  points: Array<{ x: number; y: number }>;
  /** Quadratic controls parallel to points minus one (stage-F fits). */
  quad?: ({ x: number; y: number } | undefined)[];
  /** The source component this geometry belongs to (object identity). */
  objectIdentity: string;
  componentId: number;
  /** The extraction coordinate system (raster px, w×h). */
  sourceCoordinateSystem: { width: number; height: number; units: "raster-px" };
  /** §11 protected anchors carried with the geometry. */
  protectedAnchors: ProtectedAnchor[];
  /** Coverage evidence vs the annotated arms this guide contributes to. */
  coverageEvidence?: { armId: string; coverage: number }[];
  /** Source-mask provenance: the SHA-256 of the input mask bytes (set by
   *  the caller who knows the provenance) + the component's pixel range. */
  sourceMaskProvenance: { maskSha256?: string; componentPixelCount: number };
  closed: boolean;
  chainIds: string[];
}

export interface JunctionAwareExtraction {
  graph: SkeletonGraph;
  contraction: JunctionContraction;
  traversal: TraversalResult;
  plan: ContinuationPlan;
  /** Raw assembled strokes (before simplification). */
  strokes: PlannedStroke[];
  /** Per-stroke anchor classification + simplification evidence. */
  simplifications: Array<{ strokeId: string; anchors: ProtectedAnchor[]; result: AnchorSimplifyResult }>;
  refined: boolean;
  refinementReceipt: StrokeRefinementReceipt | null;
  /** E-stage strokes (anchor-protected DP). */
  simplifiedStrokes: PlannedStroke[];
  /** F-stage guides (post refinement — or identical to simplified when
   *  refinement is "none"). */
  guides: DrawingGuide[];
  receipts: StageReceipt[];
  versions: { graph: string; junction: string; traversal: string; continuation: string; refinement: string };
  thinningMeta: { algorithm: string; converged: boolean; cycles: number } | null;
}

export const EXTRACTION_VERSION = "wb02b-extraction-1.0.0";

/** Run the full junction-aware extraction (spec §7–§14). `mask` is 0/1
 *  (any nonzero = ink); the caller's buffer is never mutated. */
export function extractJunctionAware(
  mask: Uint8Array,
  w: number,
  h: number,
  options: ExtractionOptions = {}
): JunctionAwareExtraction {
  const refinementMode = options.refinement ?? "none";
  const epsilon = options.simplifyEpsilon ?? 1.2;
  const arms = options.arms ?? [];

  // --- stage A: skeletonization ---------------------------------------------
  let skeleton: Uint8Array;
  let thinningMeta: JunctionAwareExtraction["thinningMeta"];
  if (options.providedSkeleton) {
    if (options.providedSkeleton.length !== mask.length) {
      throw new Error(`skeleton-graph: providedSkeleton length ${options.providedSkeleton.length} does not match mask length ${mask.length}`);
    }
    skeleton = Uint8Array.from(options.providedSkeleton);
    thinningMeta = { algorithm: "provided", converged: true, cycles: 0 };
  } else {
    const algo = options.thinning ?? "zhang-suen";
    const r = canonicalThinning(mask, w, h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
    if (!r.converged) {
      throw new Error(`skeleton-graph: canonical ${algo} thinning did not converge (${r.terminationReason}) — refusing to build on an incomplete skeleton`);
    }
    skeleton = r.skeleton;
    thinningMeta = { algorithm: algo, converged: r.converged, cycles: r.cycles };
  }

  // --- stage B: graph construction -------------------------------------------
  const graph = buildSkeletonGraph(skeleton, w, h, { suppressRedundantDiagonals: options.suppressRedundantDiagonals ?? true });

  // --- stage C: junction contraction ------------------------------------------
  const contraction = contractJunctions(graph);

  // --- stage D: edge traversal --------------------------------------------------
  const traversal = traverseGraph(graph, contraction);

  // --- §10: junction continuation -------------------------------------------------
  const isInk = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] !== 0;
  const plan = planContinuation(graph, contraction, traversal, {
    tangentWindowPx: options.tangentWindowPx,
    minContinuity: options.minContinuity,
    ambiguityMargin: options.ambiguityMargin,
    isInk,
  });
  const strokes = assembleStrokes(contraction, traversal, plan);

  // --- stage E: anchor-protected simplification ------------------------------------
  const simplifiedStrokes: PlannedStroke[] = [];
  const simplifications: JunctionAwareExtraction["simplifications"] = [];
  for (const stroke of strokes) {
    const anchors = classifyAnchors(stroke.points, { cornerAngleRad: options.cornerAngleRad });
    const result = simplifyBetweenAnchors(stroke.points, anchors, epsilon);
    simplifiedStrokes.push({ ...stroke, points: result.points });
    simplifications.push({ strokeId: stroke.id, anchors, result });
  }

  // --- stage F: guarded refinement (variant D) ---------------------------------------
  let guides: DrawingGuide[];
  let refinementReceipt: StrokeRefinementReceipt | null = null;
  if (refinementMode === "protected-anchor") {
    const merged = guardedMerge(
      simplifiedStrokes.map((s) => ({ id: s.id, points: s.points })),
      options.refinementOptions
    );
    const budget = Math.max(epsilon, 0.5);
    const refinedStrokes: Array<{ id: string; points: Array<{ x: number; y: number }>; quad?: ({ x: number; y: number } | undefined)[]; anchors: ProtectedAnchor[] }> = [];
    const smoothReceipt: StrokeRefinementReceipt = {
      mergesAttempted: 0,
      mergesAccepted: 0,
      mergesRejected: 0,
      smoothAccepted: 0,
      smoothRejected: 0,
      rejections: [],
    };
    for (const s of merged.strokes) {
      const anchors = classifyAnchors(s.points, { cornerAngleRad: options.cornerAngleRad });
      const smooth = guardedSmooth(s, anchors, budget, options.refinementOptions);
      refinedStrokes.push({ id: s.id, points: smooth.points, quad: smooth.quad, anchors });
      smoothReceipt.smoothAccepted += smooth.receipt.smoothAccepted;
      smoothReceipt.smoothRejected += smooth.receipt.smoothRejected;
      smoothReceipt.rejections.push(...smooth.receipt.rejections);
    }
    refinementReceipt = {
      mergesAttempted: merged.receipt.mergesAttempted,
      mergesAccepted: merged.receipt.mergesAccepted,
      mergesRejected: merged.receipt.mergesRejected,
      smoothAccepted: smoothReceipt.smoothAccepted,
      smoothRejected: smoothReceipt.smoothRejected,
      rejections: [...merged.receipt.rejections, ...smoothReceipt.rejections],
    };
    guides = refinedStrokes.map((s, i) => {
      const cid = componentOfStroke(graph, s.points);
      return {
        pathId: `sg-${String(i + 1).padStart(4, "0")}`,
        points: s.points,
        quad: s.quad,
        objectIdentity: `comp-${cid}`,
        componentId: cid,
        sourceCoordinateSystem: { width: w, height: h, units: "raster-px" as const },
        protectedAnchors: s.anchors,
        sourceMaskProvenance: { maskSha256: undefined, componentPixelCount: componentPixelCount(graph, cid) },
        closed: s.points.length > 1 && s.points[0].x === s.points[s.points.length - 1].x && s.points[0].y === s.points[s.points.length - 1].y,
        chainIds: [],
      };
    });
  } else {
    guides = simplifiedStrokes.map((s, i) => ({
      pathId: `sg-${String(i + 1).padStart(4, "0")}`,
      points: s.points,
      objectIdentity: `comp-${s.componentId}`,
      componentId: s.componentId,
      sourceCoordinateSystem: { width: w, height: h, units: "raster-px" as const },
      protectedAnchors: simplifications.find((x) => x.strokeId === s.id)?.anchors ?? [],
      // The node-side adapter sets the real SHA-256 (the PURE module law
      // forbids node:crypto here).
      sourceMaskProvenance: { maskSha256: undefined, componentPixelCount: componentPixelCount(graph, s.componentId) },
      closed: s.closed,
      chainIds: s.chainIds,
    }));
  }

  // --- §13 receipts -----------------------------------------------------------------
  const simplifiedPaths = simplifiedStrokes.map((s) => s.points);
  const refinedPaths = guides.map((g) => g.points);
  const receipts = buildStageReceipts({
    sourceMask: mask,
    skeleton,
    w,
    h,
    skeletonization: thinningMeta ?? { algorithm: "provided", converged: true, cycles: 0 },
    graph,
    contraction,
    traversal,
    plan,
    simplifiedStrokes: simplifiedPaths,
    refinedStrokes: refinedPaths,
    refinementReceipt: refinementReceipt ?? { mergesAttempted: 0, mergesAccepted: 0, mergesRejected: 0, smoothAccepted: 0, smoothRejected: 0, rejections: [] },
    arms,
    isInk,
  });

  return {
    graph,
    contraction,
    traversal,
    plan,
    strokes,
    simplifications,
    refined: refinementMode === "protected-anchor",
    refinementReceipt,
    simplifiedStrokes,
    guides,
    receipts,
    versions: {
      graph: SKELETON_GRAPH_VERSION,
      junction: JUNCTION_CONTRACTION_VERSION,
      traversal: TRAVERSAL_VERSION,
      continuation: CONTINUATION_VERSION,
      refinement: REFINEMENT_VERSION,
    },
    thinningMeta,
  };
}

function componentOfStroke(graph: SkeletonGraph, points: Array<{ x: number; y: number }>): number {
  if (points.length === 0) return 0;
  const p = points[0];
  const id = Math.round(p.y) * graph.w + Math.round(p.x);
  return graph.componentOfVertex.get(id) ?? 0;
}

function componentPixelCount(graph: SkeletonGraph, componentId: number): number {
  return graph.components.find((c) => c.id === componentId)?.vertexIds.length ?? 0;
}

/** Coverage floor constant re-export (the §14 acceptance target). */
export { WB02B_ARM_COVERAGE_MIN, EXTRACTION_VERSION as EXTRACTION_PIPELINE_VERSION };
