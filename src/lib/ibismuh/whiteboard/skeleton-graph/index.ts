// WB-02B — the junction-aware skeleton-graph extraction family (Agent B —
// Drawing Geometry). Public surface. PURE modules only.

export {
  SKELETON_GRAPH_VERSION,
  buildSkeletonGraph,
  type GraphComponent,
  type SGPoint,
  type SkeletonEdge,
  type SkeletonGraph,
  type SkeletonVertex,
  type SkeletonVertexKind,
} from "./graph";

export {
  JUNCTION_CONTRACTION_VERSION,
  contractJunctions,
  type JunctionContraction,
  type JunctionPort,
  type SkeletonJunction,
} from "./junction";

export {
  TRAVERSAL_VERSION,
  traverseGraph,
  type ChainKind,
  type ExtractedChain,
  type TraversalResult,
} from "./traversal";

export {
  CONTINUATION_VERSION,
  assembleStrokes,
  planContinuation,
  type ContinuationOptions,
  type ContinuationPair,
  type ContinuationPlan,
  type ContinuationRejection,
  type PlannedStroke,
} from "./continuation";

export {
  classifyAnchors,
  polylineSelfCrosses,
  simplifyBetweenAnchors,
  type AnchorKind,
  type AnchorOptions,
  type AnchorSimplifyResult,
  type ProtectedAnchor,
} from "./anchors";

export {
  REFINEMENT_VERSION,
  guardedMerge,
  guardedSmooth,
  type RefinementOptions,
  type StrokeRefinementReceipt,
} from "./refine";

export {
  WB02B_ARM_COVERAGE_MIN,
  WB02B_ARM_TOLERANCE_PX,
  armCoverageFromPaths,
  buildStageReceipts,
  pathArmCoverages,
  pathLengthStats,
  penUpTravel,
  skeletonArmCoverages,
  sourceMaskSupportOf,
  type ArmAnnotation,
  type CoverageMetric,
  type PathArmCoverage,
  type StageId,
  type StageMetricSet,
  type StageReceipt,
} from "./receipts";

export {
  EXTRACTION_VERSION,
  extractJunctionAware,
  type DrawingGuide,
  type ExtractionOptions,
  type ExtractionThinning,
  type JunctionAwareExtraction,
} from "./extract";

export { attachCoverageEvidence, guidesToAssetFragment } from "./adapter";
