// stroke-choreography.ts — THE CHOREOGRAPHY PLANNER (Priority 2 of the
// selective internal-redesign program; consumes M1's Compiled Stroke IR).
//
// THE GOVERNING ARCHITECTURE (unchanged):
//   Compiled Asset IR → Choreography Planner → Deterministic Choreography
//   Plan → Existing Scheduler Adapter → Existing Timing Kernel → Renderer.
//
// THE PLANNER DECIDES WHAT should be drawn next and why. The EXISTING
// scheduler (timing.ts scheduleScene — the ONE clock through beatSceneEvents)
// decides WHEN every event executes: the window, the weights, the fill-law
// scale, the pen-lift gaps, the floors and the text lead-in are computed by
// scheduleScene exactly as before, AFTER the order is applied. The renderer
// decides HOW each frame is produced — untouched. This module introduces NO
// second scheduler, clock, timing engine or renderer.
//
// WHAT THE PLANNER CONSUMES (extend, never duplicate):
//   * CompiledAssetGeometry (compiled-stroke-ir.ts) — strokes, blocks,
//     roles, dependsOn (fill-after-outline as data), drawOrder resolution.
//     The plan binds to the IR's own fingerprint.
//   * The registered asset's authored surface when the caller supplies it
//     (role/tags → the connector law; drawOrder → the authored-pin law).
//
// THE ORDERING LAWS (in descending authority — authored outranks inferred):
//   1. AUTHORED PINS      — asset.drawOrder element pins are HARD stroke-level
//                           relative-order constraints (all strokes of a
//                           pinned element precede the next pinned element's).
//   2. HARD SEMANTIC LAWS — fill blocks slot IMMEDIATELY after their last
//                           dependency block completes (the §8.4
//                           fill-after-outline law, now runtime); connector
//                           assets (role "arrow") keep their authored stem→head
//                           chain; glyph-word and annotation blocks keep
//                           compiled order (letterforms scramble otherwise);
//                           a derived retrace (-od) never precedes its base.
//   3. DEFERRAL           — annotation/text blocks close the drawing
//                           (deferAnnotations, default on) unless nothing
//                           else remains.
//   4. AUTHORED-RESPECT   — reorderMode "authored-respect" (default): library
//                           art without pins/penGroups rides its document
//                           order (the packs author thoughtful sequences —
//                           the planner verifies laws, it does not second-guess
//                           the artist); library art WITH penGroups keeps the
//                           authored block order and optimizes INSIDE blocks;
//                           non-library sources (traced/generated/reconstructed)
//                           plan across blocks too. reorderMode "full" plans
//                           everything within the hard laws (the benchmark's
//                           research arm).
//   5. GEOMETRY           — within the freedom the laws leave, greedy
//                           nearest-endpoint with direction-aware entry costs
//                           (the svgsort/sequencing.ts discipline): normalized
//                           travel + heading change + semantic transition +
//                           block-exit continuity, all deterministic with
//                           TOTAL tie-breaking (cost → compiled order → id).
//
// DIRECTION IS REGISTRATION-LEVEL (assets.ts applyReversePaths flips `d`
// BEFORE extraction — the event grammar has no direction field). The plan
// therefore records direction decisions honestly:
//   * directionMode "effective" (default): costs ride the compiled geometry
//     as registered; flips the planner WOULD make are REPORTED as
//     reversalCandidates (executable upstream through the existing law),
//     never assumed.
//   * directionMode "plan-reversals": the plan assumes its recommendations
//     were applied upstream and costs the flipped geometry — used by the
//     benchmark's apply→recompile→replan loop. Callers MUST apply before
//     scheduling or the travel math lies.
//
// THE PLAN IS NOT TIMING: operations carry order, reason and confidence —
// never startMs/durationMs. The adapter translates the plan into the
// scheduler's OWN work-order surface: collectSceneWork walks (placement
// order × geometry Map insertion order), so choreographyGeometry rebuilds
// each planned asset's paths Map in plan order and hands the UNMODIFIED
// scheduleScene the reordered maps — the scheduler then timings everything
// under its own laws. ZERO production diff: timing.ts is byte-identical to
// the base revision.
//
// THE FALLBACK LAW: a placement whose asset has no compiled IR, or whose
// plan refuses (a cycle in a foreign document, zero strokes), rides plain
// document order. Ink is never dropped: the adapter's order covers every
// unclaimed work item exactly once.

import { canonicalStringify, sha256Hex } from "../canonical";
import type { CompiledAssetGeometry, CompiledBlock, CompiledStroke, CompiledSourceKind } from "./compiled-stroke-ir";
import { compileStrokeGeometry } from "./compiled-stroke-ir";
import { eventClaimKey, scheduleScene } from "./timing";
import type { WhiteboardAsset, ExtractedAsset } from "./assets";
import type { PathSegment } from "../render-kernel/svg";

// ---------- the contract ----------

export const STROKE_CHOREOGRAPHY_VERSION = 1;

/** The planner's own version stamp — rides every plan. */
export const STROKE_CHOREOGRAPHY_PLAN_VERSION = "stroke-choreography/1";

/** The semantic classes, resolved FROM the IR's existing vocabulary plus
 *  authored input. The IR's StrokeRole/BlockKind are the source of truth;
 *  this is the planning-level reading of them, not a second vocabulary. */
export type ChoreographyClass =
  | "outline" // element blocks (the pen's bread and butter)
  | "detail" // authored-only refinement (blockClasses input)
  | "connector" // arrow/connector assets — stem→head chain
  | "annotation" // underline blocks
  | "fill" // fill blocks (the slot law)
  | "accent" // authored-only emphasis blocks (blockClasses input)
  | "text" // glyph-word blocks
  | "decoration"; // authored-only ornament blocks (blockClasses input)

/** Closed reason vocabulary — every operation states WHY it sits where it
 *  sits (the sequencing.ts evidence discipline). */
export type ChoreographyReason =
  | "authored-pin" // a drawOrder pin fixed this position
  | "authored-art" // library document order respected (authored-respect)
  | "connector-chain" // a connector's stem→head authored chain
  | "authored-chain" // glyph/annotation authored chains
  | "fill-slot" // the §8.4 fill-after-outline slot law
  | "dependency-topo" // a dependency gate forced this eligibility
  | "block-continuity" // geometric pick continuing the current block
  | "nearest-endpoint" // geometric pick across blocks
  | "reading-order" // a tie broken by reading order
  | "annotation-defer" // deferred to the close
  | "document-fallback"; // no plan — document order

export interface ChoreographyOperation {
  /** Stable operation id: `op-<index>` (index = position in the plan). */
  id: string;
  /** The engine's only pen operation: draw. Fill regions ARE drawable
   *  strokes in this engine (a fill-region path is real geometry the
   *  scheduler draws like any path); "pause/defer" is ordering, not an
   *  event kind (the grammar has no pause event), recorded by deferral. */
  kind: "draw";
  blockId: string;
  /** The compiled stroke id (compound splits may be `<id>#<sub>`). */
  strokeId: string;
  /** The element address — the ONLY id the existing scheduler/applier
   *  grammar knows (eventClaimKey `key::pathId`). */
  sourcePathId: string;
  /** The claim key the adapter's order carries — the eventClaimKey grammar
   *  (diagnostics/verification; the scheduling surface is the geometry map). */
  claimKey: string;
  /** How the stroke draws relative to its compiled points. "reverse" is a
   *  RECOMMENDATION (upstream applyReversePaths) — see the module header. */
  direction: "forward" | "reverse";
  reason: ChoreographyReason;
  /** Human-readable evidence (the review surface's line). */
  reasonDetail: string;
  /** Documented scale: 1.0 authored; 0.95 hard laws; 0.8 measured
   *  geometry; 0.5 tie-breaks; 0.3 fallback. */
  confidence: number;
  /** 0-based position in the plan. */
  order: number;
}

export interface ChoreographyBlockCompletion {
  blockId: string;
  /** The operation after which the block reads complete. */
  afterOperation: string;
  strokes: number;
}

export interface ChoreographyReversalCandidate {
  strokeId: string;
  sourcePathId: string;
  /** Relative travel saving of the flip vs forward entry (0..1]. */
  gain: number;
  reason: string;
}

export interface ChoreographyDiagnostics {
  /** Dependency ids named but absent — surfaced, never silently dropped. */
  missingDependencies: string[];
  /** Cycles as member-id lists (deterministic discovery order). A plan
   *  with any cycle REFUSES: operations stay empty and the adapter falls
   *  back to document order for the placement. */
  cycles: string[][];
  /** Blocks deferred to the close (annotation/text). */
  deferredBlocks: string[];
  /** Free-form warnings (the silent-decline channel's planner sibling). */
  warnings: string[];
  coverage: { strokes: number; operations: number; complete: boolean };
}

export interface StrokeChoreographyPlan {
  version: number;
  planVersion: string;
  /** The compiled document the plan consumed — the bind is the IR's own
   *  fingerprint (a recompiled asset invalidates the plan by hash). */
  assetId: string;
  sourceFingerprint: string;
  /** Set by the adapter layer (the placement instance the plan runs for). */
  placementKey?: string;
  /** The mode the plan ran under (see reorderMode). */
  mode: ChoreographyReorderMode;
  operations: ChoreographyOperation[];
  blockCompletions: ChoreographyBlockCompletion[];
  /** Effective-mode flip recommendations (executable upstream via
   *  applyReversePaths). Empty in plan-reversals mode — there the flips are
   *  IN the operations. */
  reversalCandidates: ChoreographyReversalCandidate[];
  diagnostics: ChoreographyDiagnostics;
  /** sha256 over the canonical sans-fingerprint form (the house contract). */
  fingerprint: string;
}

// ---------- planner options ----------

export interface ChoreographyWeights {
  /** Normalized pen travel (distance / viewBox diagonal). Default 1. */
  travel: number;
  /** Heading change (radians / π). Default 0.35. */
  heading: number;
  /** Semantic class-transition penalties (dimensionless). Default 0.5. */
  semantic: number;
  /** Reversal decision penalty in plan-reversals mode (dimensionless).
   *  Default 0.25 — a flip must beat forward by more than this costs. */
  reversal: number;
  /** Leaving the current block mid-read (dimensionless). Default 0.6. */
  blockExit: number;
  /** Reading-order progression preference (normalized board position).
   *  Default 0.2 — a tie-weight, never a decision-maker on its own. */
  reading: number;
}

export const DEFAULT_CHOREOGRAPHY_WEIGHTS: ChoreographyWeights = {
  travel: 1,
  heading: 0.35,
  semantic: 0.5,
  reversal: 0.25,
  blockExit: 0.6,
  reading: 0.2,
};

export type ChoreographyReorderMode = "authored-respect" | "full";

export interface ChoreographyPlannerOptions {
  weights?: Partial<ChoreographyWeights>;
  /** How far geometry may reorder authored structure (see the ordering
   *  laws). Default "authored-respect": library art keeps its authored
   *  sequences; compiler-inferred structure plans freely within the hard
   *  laws. "full" plans everything within the hard laws (the benchmark's
   *  research arm — never a production default). */
  reorderMode?: ChoreographyReorderMode;
  /** Direction planning mode (see the module header). Default "effective". */
  directionMode?: "effective" | "plan-reversals";
  /** Minimum relative travel saving to recommend/plan a flip. Default 0.25. */
  reversalMinGain?: number;
  /** Annotation/text blocks close the drawing. Default true. */
  deferAnnotations?: boolean;
  /** Authored drawOrder pins outrank geometry. Default true. Disabling is
   *  a research act (the benchmark's full mode), never a default. */
  authoredOrderLock?: boolean;
  /** Authored class overrides: blockId → class. Authored input ALWAYS
   *  outranks the resolved class. */
  blockClasses?: Readonly<Record<string, ChoreographyClass>>;
}

export interface ChoreographyPlanInput {
  compiled: CompiledAssetGeometry;
  /** The registered asset when available — read-only, never duplicated:
   *  role/tags drive the connector law; drawOrder drives the pin law;
   *  penGroups drives the M1 authored-group law (the KEY ORDER is the
   *  authored block sequence — the planner never infers it from the
   *  source kind, the M0 audit's defect, now closed). */
  asset?: Pick<WhiteboardAsset, "id" | "role" | "tags" | "drawOrder" | "penGroups">;
  /** The placement's scale (travel distances scale with it). Default 1. */
  placementScale?: number;
  /** The placement instance key (stamped onto the plan by the adapter). */
  placementKey?: string;
  options?: ChoreographyPlannerOptions;
}

// ---------- the graph (Phase 2) ----------

export interface BlockDependencyGraph {
  /** Node ids in compiled block order. */
  nodes: string[];
  /** Hard edges dep → dependent (fill-after-outline). */
  edges: Array<{ from: string; to: string }>;
  /** Dependency ids named but absent. */
  missing: string[];
  /** Cycles as member-id lists (deterministic; empty = acyclic). */
  cycles: string[][];
  /** Deterministic topological order (Kahn; ties by compiled block order).
   *  Empty when cyclic. */
  topoOrder: string[];
}

/** Build + validate the block dependency graph. PURE + deterministic.
 *  Missing dependencies are REPORTED (the edge is dropped for the topo —
 *  it names nothing real — and the diagnostic carries it). Cycles are
 *  REPORTED IN FULL (every member); the caller decides the refusal. */
export function buildBlockDependencyGraph(compiled: CompiledAssetGeometry): BlockDependencyGraph {
  const nodes = compiled.blocks.map((b) => b.id);
  const nodeSet = new Set(nodes);
  const orderOf = new Map(nodes.map((id, i) => [id, i] as const));
  const missing: string[] = [];
  const edges: Array<{ from: string; to: string }> = [];
  for (const b of compiled.blocks) {
    for (const dep of b.dependsOn) {
      if (!nodeSet.has(dep)) {
        missing.push(dep);
        continue;
      }
      edges.push({ from: dep, to: b.id });
    }
  }
  // Kahn's algorithm with a deterministic frontier (compiled block order).
  const indegree = new Map<string, number>(nodes.map((id) => [id, 0] as const));
  const dependents = new Map<string, string[]>(nodes.map((id) => [id, [] as string[]] as const));
  for (const e of edges) {
    indegree.set(e.to, (indegree.get(e.to) ?? 0) + 1);
    dependents.get(e.from)?.push(e.to);
  }
  const topoOrder: string[] = [];
  const frontier = nodes.filter((id) => (indegree.get(id) ?? 0) === 0);
  const seen = new Set<string>();
  while (frontier.length > 0) {
    frontier.sort((a, b) => (orderOf.get(a) ?? 0) - (orderOf.get(b) ?? 0));
    const id = frontier.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    topoOrder.push(id);
    for (const d of dependents.get(id) ?? []) {
      indegree.set(d, (indegree.get(d) ?? 0) - 1);
      if ((indegree.get(d) ?? 0) <= 0 && !seen.has(d)) frontier.push(d);
    }
  }
  // Every node left unvisited rides a cycle; report each cycle's members in
  // a deterministic discovery order (smallest compiled order first).
  const cycles: string[][] = [];
  const leftover = nodes.filter((id) => !seen.has(id));
  if (leftover.length > 0) {
    leftover.sort((a, b) => (orderOf.get(a) ?? 0) - (orderOf.get(b) ?? 0));
    cycles.push(leftover);
  }
  return { nodes, edges, missing, cycles, topoOrder: cycles.length === 0 ? topoOrder : [] };
}

// ---------- class resolution ----------

function classOfBlock(
  block: CompiledBlock,
  compiled: CompiledAssetGeometry,
  asset: ChoreographyPlanInput["asset"],
  options: ChoreographyPlannerOptions,
): ChoreographyClass {
  const authored = options.blockClasses?.[block.id];
  if (authored) return authored;
  if (block.kind === "fill") return "fill";
  if (block.kind === "annotation") return "annotation";
  if (block.kind === "glyph-word") return "text";
  // element block: the connector law reads the ASSET's own role/tags — the
  // engine's arrow convention (storyboard/asset-validate judge arrows by
  // the same fields), never an invented shape guess.
  if (asset && (asset.role === "arrow" || asset.tags.includes("arrow"))) return "connector";
  return "outline";
}

// ---------- geometry helpers ----------

interface StrokeCursor {
  x: number;
  y: number;
  /** Outgoing heading in radians (null = the pen has no heading yet). */
  heading: number | null;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/** The chord heading of the stroke's FIRST segment (entry) or LAST segment
 *  (exit). Single-point strokes have no heading (null — no penalty). */
function chordHeading(stroke: CompiledStroke, at: "start" | "end"): number | null {
  const pts = stroke.points;
  if (pts.length < 2) return null;
  if (at === "start") {
    const a = pts[0];
    const b = pts[1];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
  const b = pts[pts.length - 1];
  const a = pts[pts.length - 2];
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** Absolute angular difference in [0, π]. */
function headingDelta(a: number | null, b: number | null): number {
  if (a === null || b === null) return 0;
  const d = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  return d;
}

/** A reversed walk moves AGAINST the compiled chord — its motion heading is
 *  the negation. Null stays null (no heading, no penalty). */
function negateHeading(h: number | null): number | null {
  if (h === null) return null;
  const n = h + Math.PI;
  return n > Math.PI ? n - 2 * Math.PI : n;
}

// ---------- the plan (Phases 1 + 3 + 4) ----------

interface PlanStrokeState {
  stroke: CompiledStroke;
  /** Hard predecessors within the asset (stroke ids that must draw first). */
  hardPreds: Set<string>;
  /** Compiled order (the IR's resolved draw order). */
  compiledOrder: number;
  /** Explicit pin position when the element rides asset.drawOrder. */
  pinPosition: number | null;
}

const CONF_AUTHORED = 1;
const CONF_HARD_LAW = 0.95;
const CONF_GEOMETRY = 0.8;
const CONF_TIE = 0.5;

/** Plan one compiled asset's choreography. PURE + deterministic: identical
 *  inputs → byte-identical canonical form → identical fingerprint.
 *
 *  Refusals (fail-closed, never silent): a cyclic dependency graph refuses
 *  with diagnostics.cycles populated and ZERO operations — the adapter
 *  falls back to document order for the placement. Missing dependencies
 *  are reported but do NOT refuse (the fill draws after what exists). */
export function planStrokeChoreography(input: ChoreographyPlanInput): StrokeChoreographyPlan {
  const { compiled, asset, placementKey } = input;
  const options = input.options ?? {};
  const weights: ChoreographyWeights = { ...DEFAULT_CHOREOGRAPHY_WEIGHTS, ...options.weights };
  const directionMode = options.directionMode ?? "effective";
  const reversalMinGain = options.reversalMinGain ?? 0.25;
  const deferAnnotations = options.deferAnnotations ?? true;
  const authoredOrderLock = options.authoredOrderLock ?? true;
  const mode: ChoreographyReorderMode = options.reorderMode ?? "authored-respect";
  const scale = input.placementScale && input.placementScale > 0 ? input.placementScale : 1;
  const diag = Math.max(1e-6, Math.hypot(compiled.viewBox.w, compiled.viewBox.h)) * scale;

  const warnings: string[] = [];
  // P2B (M1) — the IR's own warnings ride the plan diagnostics (the
  // silent-decline channel, surfaced): incomplete group metadata, compound
  // splits, rejected elements — every consumer of the plan sees WHY the
  // compiled structure looks the way it does, never a quiet shrink.
  for (const w of compiled.warnings) {
    warnings.push(`${w.code}: ${w.detail}`);
  }
  const graph = buildBlockDependencyGraph(compiled);
  const blockById = new Map(compiled.blocks.map((b) => [b.id, b] as const));
  const classOf = new Map(compiled.blocks.map((b) => [b.id, classOfBlock(b, compiled, asset, options)] as const));
  // Declared BEFORE basePlan: the refusal paths (cycles, zero strokes) build
  // their diagnostics-only plan ahead of the walk.
  const operations: ChoreographyOperation[] = [];
  const blockCompletions: ChoreographyBlockCompletion[] = [];
  const reversalCandidates: ChoreographyReversalCandidate[] = [];
  const deferredBlocks: string[] = [];

  const basePlan = (operations: ChoreographyOperation[], diagnosticsExtras?: Partial<ChoreographyDiagnostics>) => {
    const plan: StrokeChoreographyPlan = {
      version: STROKE_CHOREOGRAPHY_VERSION,
      planVersion: STROKE_CHOREOGRAPHY_PLAN_VERSION,
      assetId: compiled.assetId,
      sourceFingerprint: compiled.fingerprint,
      ...(placementKey !== undefined ? { placementKey } : {}),
      mode,
      operations,
      blockCompletions,
      reversalCandidates,
      diagnostics: {
        missingDependencies: graph.missing,
        cycles: graph.cycles,
        deferredBlocks: diagnosticsExtras?.deferredBlocks ?? [],
        warnings: [...warnings, ...(diagnosticsExtras?.warnings ?? [])],
        coverage: {
          strokes: compiled.strokes.length,
          operations: operations.length,
          complete: operations.length === compiled.strokes.length,
        },
      },
      fingerprint: "",
    };
    plan.fingerprint = computePlanFingerprint(plan);
    return plan;
  };

  // Cycle refusal — zero operations, the diagnostics carry the members.
  if (graph.cycles.length > 0) {
    warnings.push(
      `block dependency graph carries ${graph.cycles.length} cycle(s) — refusing to plan; the placement rides document order`,
    );
    return basePlan([]);
  }
  if (compiled.strokes.length === 0) {
    warnings.push("compiled document carries zero strokes — nothing to choreograph");
    return basePlan([]);
  }

  // ---- stroke-level state ----
  const blockIds = new Set(compiled.blocks.map((b) => b.id));
  const strokes: PlanStrokeState[] = compiled.strokes.map((s, i) => ({
    stroke: s,
    hardPreds: new Set<string>(),
    compiledOrder: s.order ?? i,
    pinPosition: null,
  }));
  const strokeById = new Map(strokes.map((s) => [s.stroke.id, s] as const));
  for (const s of strokes) {
    if (!blockIds.has(s.stroke.blockId)) {
      warnings.push(
        `stroke "${s.stroke.id}" names block "${s.stroke.blockId}", which the document does not define — the planner treats it as a standalone block`,
      );
    }
  }

  // Hard edges (1) authored pins — element-level drawOrder pins become
  // stroke-level relative-order chains across consecutive pinned elements;
  // (2) derived retraces never precede their base; (3) connector/glyph/
  // annotation chains keep compiled order.
  const derivedBaseOf = (id: string): string | null => {
    if (id.endsWith("-od")) return id.slice(0, -3);
    return null;
  };
  for (const s of strokes) {
    const base = derivedBaseOf(s.stroke.sourcePathId);
    if (base && strokeById.has(base)) s.hardPreds.add(base);
  }

  const pins = authoredOrderLock && asset?.drawOrder ? asset.drawOrder.filter((id) => compiled.strokes.some((s) => s.sourcePathId === id)) : [];
  const pinnedStrokesByElement = new Map<string, PlanStrokeState[]>();
  for (const [i, elId] of pins.entries()) {
    const members = strokes.filter((s) => s.stroke.sourcePathId === elId);
    members.sort((a, b) => a.stroke.subpathIndex - b.stroke.subpathIndex);
    pinnedStrokesByElement.set(elId, members);
    for (const m of members) m.pinPosition = i;
  }
  for (let i = 0; i + 1 < pins.length; i++) {
    const prev = pinnedStrokesByElement.get(pins[i]) ?? [];
    const next = pinnedStrokesByElement.get(pins[i + 1]) ?? [];
    for (const a of prev) for (const b of next) b.hardPreds.add(a.stroke.id);
  }

  // Compiled-order chains for classes whose authored sequence IS the
  // semantics (connector stem→head; glyph letterforms; annotations).
  const chainedClasses = new Set<ChoreographyClass>(["connector", "text", "annotation"]);
  const strokesByBlock = new Map<string, PlanStrokeState[]>();
  for (const s of strokes) {
    const list = strokesByBlock.get(s.stroke.blockId) ?? [];
    list.push(s);
    strokesByBlock.set(s.stroke.blockId, list);
  }
  for (const [blockId, members] of strokesByBlock) {
    const cls = classOf.get(blockId) ?? "outline";
    if (!chainedClasses.has(cls)) continue;
    const ordered = [...members].sort((a, b) => a.compiledOrder - b.compiledOrder);
    for (let i = 0; i + 1 < ordered.length; i++) {
      ordered[i + 1].hardPreds.add(ordered[i].stroke.id);
    }
  }

  // ---- the two-level walk ----
  const drawn = new Set<string>();
  const completedBlocks = new Set<string>();
  /** Blocks whose remaining strokes are hard-blocked THIS round — the walk
   *  tries other blocks before declaring the graph stuck (fail-closed, and
   *  the set resets on any progress: a completed block may unstick others). */
  const stuckBlocks = new Set<string>();
  let cursor: StrokeCursor = { x: 0, y: 0, heading: null };
  let currentBlockId: string | null = null;
  const blockDepsComplete = (blockId: string): boolean =>
    (blockById.get(blockId)?.dependsOn ?? []).every((dep) => !blockIds.has(dep) || completedBlocks.has(dep));
  /** A block is SELECTABLE when its dependencies completed. Deferred classes
   *  additionally wait until no other selectable block has work — unless
   *  they are the only work left. */
  const blockSelectable = (blockId: string): boolean => {
    if (!blockDepsComplete(blockId)) return false;
    const cls = classOf.get(blockId) ?? "outline";
    if (!deferAnnotations) return true;
    if (cls !== "annotation" && cls !== "text") return true;
    const anyOther = [...blockIds].some(
      (id) =>
        !completedBlocks.has(id) &&
        (classOf.get(id) ?? "outline") !== "annotation" &&
        (classOf.get(id) ?? "outline") !== "text" &&
        blockDepsComplete(id),
    );
    return !anyOther;
  };

  /** Block selection cost (Level 1) — normalized, deterministic. */
  const blockEntryDist = (blockId: string): number => {
    let best = Infinity;
    for (const s of strokesByBlock.get(blockId) ?? []) {
      if (drawn.has(s.stroke.id)) continue;
      const dForward = dist(cursor.x, cursor.y, s.stroke.start.x * scale, s.stroke.start.y * scale);
      const dReverse = dist(cursor.x, cursor.y, s.stroke.end.x * scale, s.stroke.end.y * scale);
      best = Math.min(best, dForward, dReverse);
    }
    return Number.isFinite(best) ? best : 0;
  };
  const CLASS_PENALTY: Record<ChoreographyClass, number> = {
    outline: 0,
    accent: 0.05,
    detail: 0.1,
    decoration: 0.15,
    connector: 0.2,
    fill: 0, // fills ride the slot law, not this table
    annotation: 0,
    text: 0,
  };
  const blockCost = (blockId: string): number => {
    const cls = classOf.get(blockId) ?? "outline";
    const b = blockById.get(blockId);
    const travel = blockEntryDist(blockId) / diag;
    const reading = b ? (b.bounds.x + b.bounds.y) * scale / diag : 0;
    const exit = currentBlockId !== null && currentBlockId !== blockId ? 1 : 0;
    return weights.travel * travel + weights.semantic * (CLASS_PENALTY[cls] ?? 0) + weights.reading * reading + weights.blockExit * exit;
  };

  /** Stroke selection cost within an eligible set (Level 2). */
  const transitionPenalty = (fromCls: ChoreographyClass | null, toCls: ChoreographyClass): number => {
    if (fromCls === null || fromCls === toCls) return 0;
    if (toCls === "fill") return 0; // the slot law owns fill timing
    if ((fromCls === "outline" && toCls === "connector") || (fromCls === "connector" && toCls === "outline")) return 0.1;
    if (fromCls === "detail" || toCls === "detail") return 0.1;
    return 0.15;
  };
  interface StrokeCandidate {
    state: PlanStrokeState;
    dir: "forward" | "reverse";
    entry: { x: number; y: number };
    exit: { x: number; y: number };
    entryHeading: number | null;
    exitHeading: number | null;
    cost: number;
  }
  const evaluateCandidate = (state: PlanStrokeState, dir: "forward" | "reverse"): StrokeCandidate => {
    const s = state.stroke;
    // "reverse" costs the FLIPPED walk (entry at the compiled end, motion
    // against the compiled chord — the headings are NEGATED accordingly):
    // only reachable in plan-reversals mode or as the effective-mode
    // travel baseline for reversalCandidates; scheduling always rides the
    // compiled geometry as registered.
    const entry = dir === "forward" ? s.start : s.end;
    const exit = dir === "forward" ? s.end : s.start;
    const entryHeading =
      dir === "forward" ? chordHeading(s, "start") : negateHeading(chordHeading(s, "end"));
    const exitHeading =
      dir === "forward" ? chordHeading(s, "end") : negateHeading(chordHeading(s, "start"));
    const cls = classOf.get(s.blockId) ?? "outline";
    const prevCls = currentBlockId ? (classOf.get(currentBlockId) ?? "outline") : null;
    const travel = dist(cursor.x, cursor.y, entry.x * scale, entry.y * scale) / diag;
    const heading = headingDelta(cursor.heading, entryHeading) / Math.PI;
    const semantic = transitionPenalty(prevCls, cls);
    const reversal = dir === "reverse" ? weights.reversal : 0;
    const cost = weights.travel * travel + weights.heading * heading + weights.semantic * semantic + reversal;
    return { state, dir, entry, exit, entryHeading, exitHeading, cost };
  };
  const reversalPermitted = (state: PlanStrokeState): boolean => {
    const role = state.stroke.role;
    if (role === "glyph-contour" || role === "underline") return false; // text writes forward, always
    return true;
  };

  while (drawn.size < strokes.length) {
    const selectable = [...blockIds].filter(
      (id) => !completedBlocks.has(id) && !stuckBlocks.has(id) && blockSelectable(id),
    );
    // Fill-slot law: the moment a fill's dependencies complete, it slots
    // IMMEDIATELY (compiled fill order among simultaneous fills) — the §8.4
    // law now runtime. Nothing else may cut in ahead of a ready fill.
    const readyFills = selectable
      .filter((id) => (classOf.get(id) ?? "outline") === "fill")
      .sort((a, b) => (blockById.get(a)?.order ?? 0) - (blockById.get(b)?.order ?? 0));
    let chosenBlock: string | null = readyFills[0] ?? null;
    let chosenReasonBase: ChoreographyReason = "fill-slot";
    // Authored-art mode, THREE-LEGGED (the M1 law — the planner's header
    // documents all three legs; the flag reads the IR's OWN authored
    // marker, never the source kind alone):
    //   leg 1 — library art WITHOUT authored groups and without pins: the
    //           document order IS the authored sequence, blocks AND strokes
    //           ride it (zero optimization — the artist is not second-guessed);
    //   leg 2 — library art WITH authored penGroups and without pins: the
    //           AUTHORED BLOCK sequence rides (the penGroups key order), and
    //           the pen optimizes INSIDE each authored block ("one group,
    //           one pen" — the pass order is authored, the path inside it is
    //           the pen's to optimize);
    //   leg 3 — non-library sources plan across blocks too (below).
    const compiledAuthoredBlocks = compiled.blocks.some((b) => b.authored === true);
    const authoredArt =
      mode === "authored-respect" && compiled.source.kind === "library" && pins.length === 0 && !compiledAuthoredBlocks;
    // Leg 2's authored block sequence: the asset's OWN penGroups key order
    // when the hint carries it; the IR's authored blocks (first-member
    // draw order) when it does not. Either way the sequence is authored
    // structure, never a planner inference.
    const authoredGroupOrder =
      mode === "authored-respect" && compiled.source.kind === "library" && pins.length === 0 && compiledAuthoredBlocks
        ? asset?.penGroups
          ? Object.keys(asset.penGroups).map((g) => `blk-${g}`).filter((id) => blockIds.has(id))
          : compiled.blocks.filter((b) => b.authored === true).map((b) => b.id)
        : null;
    const authoredGroupBlocks = authoredGroupOrder ? new Set<string>(authoredGroupOrder) : null;
    if (chosenBlock === null) {
      if (authoredArt) {
        chosenBlock = selectable.sort((a, b) => (blockById.get(a)?.order ?? 0) - (blockById.get(b)?.order ?? 0))[0] ?? null;
        chosenReasonBase = "authored-art";
      } else if (authoredGroupOrder) {
        chosenBlock =
          authoredGroupOrder.find(
            (id) => !completedBlocks.has(id) && !stuckBlocks.has(id) && blockSelectable(id),
          ) ?? null;
        if (chosenBlock !== null) chosenReasonBase = "authored-art";
      }
      if (chosenBlock === null) {
        const ranked = selectable
          .map((id) => ({ id, cost: blockCost(id) }))
          .sort(
            (a, b) =>
              a.cost - b.cost ||
              (blockById.get(a.id)?.order ?? 0) - (blockById.get(b.id)?.order ?? 0) ||
              (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
          );
        chosenBlock = ranked[0]?.id ?? null;
        chosenReasonBase = ranked.length > 0 && Math.abs(ranked[0].cost - (ranked[1]?.cost ?? Infinity)) < 1e-9 ? "reading-order" : "nearest-endpoint";
      }
    }
    if (chosenBlock === null) {
      // Every selectable block is stuck (or nothing is selectable): a hard
      // edge waits on a block that cannot complete — a stuck graph
      // (defensive; the compiled inputs cannot produce it, foreign ones
      // can). Report and stop — fail-closed, ink never fabricated.
      if (stuckBlocks.size > 0) {
        warnings.push(
          `${stuckBlocks.size} block(s) carry strokes whose hard predecessors never completed (${[...stuckBlocks].join(", ")}) — the plan stops short (fail-closed)`,
        );
      }
      break;
    }

    // Level 2 within the chosen block: hard-pred-filtered greedy walk.
    const members = (strokesByBlock.get(chosenBlock) ?? []).filter((s) => !drawn.has(s.stroke.id));
    const blockClass = classOf.get(chosenBlock) ?? "outline";
    let pickedWasTie = false;
    let drewInBlock = 0;
    while (members.length > 0) {
      const eligible = members.filter((s) => [...s.hardPreds].every((p) => drawn.has(p)));
      if (eligible.length === 0) {
        // This block cannot proceed THIS round — the pen tries the other
        // selectable blocks; a later completion may unstick it.
        stuckBlocks.add(chosenBlock);
        break;
      }
      const candidates: StrokeCandidate[] = [];
      // Doc-order ride: leg 1 (authored art, everywhere) and leg 2's
      // NON-authored element blocks (e.g. blk-main of a grouped library
      // asset — ungrouped strokes are still authored sequence; the planner
      // verifies, it does not second-guess). Authored GROUP blocks optimize
      // INSIDE (leg 2's whole point).
      const rideDocOrder =
        (authoredArt && blockClass === "outline") ||
        (authoredGroupBlocks !== null && !authoredGroupBlocks.has(chosenBlock) && blockClass === "outline");
      if (rideDocOrder) {
        // Authored-art: the document order IS the sequence — no geometric
        // reordering inside the block (hard preds are satisfied by it).
        const next = eligible.sort((a, b) => a.compiledOrder - b.compiledOrder)[0];
        candidates.push(evaluateCandidate(next, "forward"));
      } else {
        for (const s of eligible) {
          const fwd = evaluateCandidate(s, "forward");
          candidates.push(fwd);
          if (directionMode === "plan-reversals" && reversalPermitted(s)) {
            const rev = evaluateCandidate(s, "reverse");
            // The flip pays the reversal weight; it must also WIN to be used.
            if (rev.cost < fwd.cost) candidates.push(rev);
          }
        }
      }
      candidates.sort(
        (a, b) =>
          a.cost - b.cost ||
          a.state.compiledOrder - b.state.compiledOrder ||
          (a.state.stroke.id < b.state.stroke.id ? -1 : a.state.stroke.id > b.state.stroke.id ? 1 : 0),
      );
      const win = candidates[0];
      pickedWasTie = candidates.length > 1 && Math.abs(win.cost - candidates[1].cost) < 1e-9;
      // Effective mode: record flip-worthy strokes as candidates (the
      // recommendation the authoring layer can apply upstream), then draw
      // FORWARD — the compiled geometry is what the scheduler will draw.
      // The recommendation measures TRAVEL ONLY (the svgsort discipline —
      // the flip's direct benefit); the full cost model (heading, the
      // reversal weight) governs plan-reversals decisions.
      if (directionMode === "effective" && reversalPermitted(win.state)) {
        const s = win.state.stroke;
        const dFwd = dist(cursor.x, cursor.y, s.start.x * scale, s.start.y * scale);
        const dRev = dist(cursor.x, cursor.y, s.end.x * scale, s.end.y * scale);
        const saving = dFwd > 0 ? (dFwd - dRev) / dFwd : 0;
        if (saving >= reversalMinGain) {
          reversalCandidates.push({
            strokeId: win.state.stroke.id,
            sourcePathId: win.state.stroke.sourcePathId,
            gain: Number(saving.toFixed(4)),
            reason: `reverse entry saves ${Math.round(saving * 100)}% pen travel at position ${operations.length + 1}`,
          });
        }
      }
      // Reasons — the DOMINANT signal for this position.
      let reason: ChoreographyReason;
      let detail: string;
      let confidence: number;
      if (win.state.pinPosition !== null && pins.length > 0) {
        reason = "authored-pin";
        detail = `drawOrder pin ${win.state.pinPosition + 1}/${pins.length} ("${win.state.stroke.sourcePathId}") fixes this position`;
        confidence = CONF_AUTHORED;
      } else if (blockClass === "connector") {
        reason = "connector-chain";
        detail = `connector asset keeps its authored stem→head chain (compiled order ${win.state.compiledOrder})`;
        confidence = CONF_HARD_LAW;
      } else if (blockClass === "text" || blockClass === "annotation") {
        reason = "authored-chain";
        detail = `${blockClass} strokes keep their authored sequence (compiled order ${win.state.compiledOrder})`;
        confidence = CONF_HARD_LAW;
      } else if (blockClass === "fill") {
        reason = "fill-slot";
        const deps = blockById.get(chosenBlock)?.dependsOn ?? [];
        detail = `fill slots immediately after its contour ${deps.length > 0 ? `(${deps.join(", ")})` : "(no enclosing contour — the W3 gate flags this asset)"}`;
        confidence = CONF_HARD_LAW;
      } else if (authoredArt) {
        reason = "authored-art";
        detail = `library art rides its authored document order (compiled order ${win.state.compiledOrder})`;
        confidence = CONF_AUTHORED;
      } else if (currentBlockId === chosenBlock) {
        reason = "block-continuity";
        detail = `nearest eligible endpoint continues ${chosenBlock} (travel ${Math.round(dist(cursor.x, cursor.y, win.entry.x * scale, win.entry.y * scale))} units)`;
        confidence = pickedWasTie ? CONF_TIE : CONF_GEOMETRY;
      } else {
        reason = chosenReasonBase === "reading-order" ? "reading-order" : "nearest-endpoint";
        detail = `pen travels to the cheapest eligible entry of ${chosenBlock} (cost ${win.cost.toFixed(3)})`;
        confidence = pickedWasTie ? CONF_TIE : CONF_GEOMETRY;
      }
      if (blockClass === "annotation" && deferAnnotations) reason = "annotation-defer";
      const op: ChoreographyOperation = {
        id: `op-${operations.length}`,
        kind: "draw",
        blockId: chosenBlock,
        strokeId: win.state.stroke.id,
        sourcePathId: win.state.stroke.sourcePathId,
        claimKey: "",
        direction: win.dir,
        reason,
        reasonDetail: detail,
        confidence,
        order: operations.length,
      };
      operations.push(op);
      drawn.add(win.state.stroke.id);
      members.splice(members.indexOf(win.state), 1);
      cursor = { x: win.exit.x * scale, y: win.exit.y * scale, heading: win.exitHeading };
      currentBlockId = chosenBlock;
      drewInBlock++;
    }
    if (drewInBlock > 0) {
      // Progress anywhere un-sticks every waiting block (a completed block
      // may have satisfied their hard predecessors).
      stuckBlocks.clear();
    } else {
      // No progress in this block at all — never re-pick it this round.
      stuckBlocks.add(chosenBlock);
    }
    if ((strokesByBlock.get(chosenBlock) ?? []).every((s) => drawn.has(s.stroke.id))) {
      completedBlocks.add(chosenBlock);
      const cls = classOf.get(chosenBlock) ?? "outline";
      if (deferAnnotations && (cls === "annotation" || cls === "text")) {
        deferredBlocks.push(chosenBlock);
      }
      const lastOp = [...operations].reverse().find((o) => o.blockId === chosenBlock);
      if (lastOp) {
        blockCompletions.push({ blockId: chosenBlock, afterOperation: lastOp.id, strokes: (strokesByBlock.get(chosenBlock) ?? []).length });
      }
      currentBlockId = null;
    }
  }

  // Claim keys — the ONE grammar (eventClaimKey); the adapter's scheduler
  // address for each operation.
  for (const op of operations) {
    op.claimKey =
      eventClaimKey({
        type: "draw_path",
        assetId: asset?.id ?? compiled.assetId,
        ...(placementKey !== undefined && asset?.id !== placementKey ? { placementId: placementKey } : {}),
        pathId: op.sourcePathId,
      }) ?? `${placementKey ?? compiled.assetId}::${op.sourcePathId}`;
  }

  return basePlan(operations, { deferredBlocks });
}

// ---------- canonical form (the house contract) ----------

export function planCanonicalForm(plan: StrokeChoreographyPlan): string {
  const { fingerprint: _omit, ...rest } = plan;
  return canonicalStringify(rest);
}

export function computePlanFingerprint(plan: Omit<StrokeChoreographyPlan, "fingerprint">): string {
  return sha256Hex(planCanonicalForm(plan as StrokeChoreographyPlan));
}

// ---------- the adapter (Phase 5) ----------

export interface ChoreographySceneInput {
  scene: import("./storyboard").WhiteboardScene;
  /** assetId → compiled IR. Assets without an entry ride document order. */
  compiledByAsset: ReadonlyMap<string, CompiledAssetGeometry>;
  /** The scene's geometry map (the same one scheduleScene receives) — the
   *  fallback enumeration's source for placements without a compiled IR:
   *  their paths ride the geometry Map's insertion order (extraction order,
   *  exactly what collectSceneWork walks). */
  geometry?: Map<string, import("./timing").AssetGeometry>;
  /** assetId → the registered asset hint (role/tags/drawOrder). Optional —
   *  the connector and pin laws need it; absent hints plan without them. */
  assetsByAsset?: ReadonlyMap<string, Pick<WhiteboardAsset, "id" | "role" | "tags" | "drawOrder">>;
  options?: ChoreographyPlannerOptions;
}

export interface ChoreographySceneResult {
  /** The FULL work order as claim keys (the eventClaimKey grammar):
   *  placement by placement (the scene's own placement order — choreography
   *  reorders WITHIN a placement, never across), each placement's strokes in
   *  plan order, its texts closing the segment (document behavior). Covers
   *  every unclaimed work item exactly once; unplanned placements ride
   *  document order in the same list. */
  workOrder: string[];
  /** Per placement key: the plan that ordered the segment. */
  plans: Record<string, StrokeChoreographyPlan>;
  /** Placement keys riding document order (no IR / refusal / zero strokes). */
  fallbackKeys: string[];
}

/** Build the scene's choreography work order. PURE + deterministic. The
 *  claim-key enumeration mirrors collectSceneWork's law (placement order ×
 *  geometry order, claimed keys excluded) so the scheduler's reorder covers
 *  exactly the work that will be collected. */
export function choreographyWorkOrder(input: ChoreographySceneInput): ChoreographySceneResult {
  const { scene, compiledByAsset, assetsByAsset, options } = input;
  const claimed = new Set<string>();
  for (const e of scene.animations) {
    const ck = eventClaimKey(e);
    if (ck) claimed.add(ck);
  }
  const workOrder: string[] = [];
  const plans: Record<string, StrokeChoreographyPlan> = {};
  const fallbackKeys: string[] = [];
  const ordered = [...scene.placements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const pl of ordered) {
    const key = pl.placementId ?? pl.assetId;
    const compiled = compiledByAsset.get(pl.assetId);
    const assetHint = assetsByAsset?.get(pl.assetId);
    const textKeys = (compiled?.texts ?? []).filter((t) => !claimed.has(`${key}::text:${t.id}`)).map((t) => `${key}::text:${t.id}`);
    const planned =
      compiled &&
      (() => {
        try {
          return planStrokeChoreography({
            compiled,
            ...(assetHint ? { asset: assetHint } : {}),
            placementScale: pl.placement.scale,
            placementKey: key,
            options,
          });
        } catch {
          return null;
        }
      })();
    if (planned && planned.operations.length > 0 && planned.diagnostics.coverage.complete) {
      plans[key] = planned;
      for (const op of planned.operations) {
        if (!claimed.has(op.claimKey)) workOrder.push(op.claimKey);
      }
      workOrder.push(...textKeys);
    } else {
      // Document order for this placement — the safe fallback law. The
      // keys mirror the geometry Map's insertion order (extraction order,
      // exactly what collectSceneWork walks); a compiled IR (when present
      // but refused) enumerates the same order through its strokes.
      fallbackKeys.push(key);
      const strokeIds = compiled
        ? compiled.strokes.map((s) => s.sourcePathId)
        : [...(input.geometry?.get(pl.assetId)?.paths.keys() ?? [])];
      const seen = new Set<string>();
      for (const pathId of strokeIds) {
        const ck = `${key}::${pathId}`;
        if (claimed.has(ck) || seen.has(ck)) continue;
        seen.add(ck);
        workOrder.push(ck);
      }
      workOrder.push(...textKeys);
    }
  }
  return { workOrder, plans, fallbackKeys };
}

/** The ORDER SURFACE: rebuild the per-asset geometry maps with each planned
 *  asset's paths re-inserted in PLAN order. This is the engine's OWN order
 *  law — collectSceneWork walks (placement order × geometry Map insertion
 *  order) — so the reordered map feeds the UNMODIFIED scheduleScene and the
 *  planner decides WHAT draws next while the scheduler keeps every timing
 *  law untouched. ZERO production diff: timing.ts is byte-identical to the
 *  base revision. The original geometry is never mutated (fresh Maps, the
 *  same PathSegment[] references); unplanned assets keep their original map
 *  (document order — the fallback law). PURE: returns a new map. */
export function choreographyGeometry(
  geometry: Map<string, import("./timing").AssetGeometry>,
  plans: Record<string, StrokeChoreographyPlan>,
): Map<string, import("./timing").AssetGeometry> {
  const out = new Map<string, import("./timing").AssetGeometry>();
  const orderFor = new Map<string, string[]>();
  for (const plan of Object.values(plans)) {
    if (!plan.diagnostics.coverage.complete) continue;
    // The plan's stroke sequence → the asset's path insertion order. A plan
    // that covers each source path exactly once reorders the map; the
    // per-stroke subpath splits live INSIDE one path's segments (the S67
    // teleport law makes legal assets single-subpath), so the path-level
    // order is the plan's first-mention order.
    const order: string[] = [];
    const seen = new Set<string>();
    for (const op of plan.operations) {
      if (!seen.has(op.sourcePathId)) {
        seen.add(op.sourcePathId);
        order.push(op.sourcePathId);
      }
    }
    const assetId = plan.assetId;
    const geo = geometry.get(assetId);
    if (!geo || order.length !== geo.paths.size) continue; // refuse silently-incomplete orders — keep the original map
    orderFor.set(assetId, order);
  }
  for (const [assetId, geo] of geometry) {
    const order = orderFor.get(assetId);
    if (!order) {
      out.set(assetId, geo);
      continue;
    }
    const paths = new Map<string, PathSegment[]>();
    for (const pathId of order) {
      const segs = geo.paths.get(pathId);
      if (segs) paths.set(pathId, segs);
    }
    // Safety: any path the plan missed keeps its document position after the
    // planned block (never dropped).
    for (const [pathId, segs] of geo.paths) {
      if (!paths.has(pathId)) paths.set(pathId, segs);
    }
    out.set(assetId, { paths, totalLen: geo.totalLen });
  }
  return out;
}

/** Plan → scheduler events through the EXISTING scheduleScene (the sole
 *  timing authority). Thin by law: this adds NO timing math — it reorders
 *  the geometry maps along the plans (the engine's own work-order surface)
 *  and lets scheduleScene compute every duration, gap, window and floor
 *  exactly as it always has. The document-order path remains available by
 *  simply not using this function. */
export function choreographySceneEvents(
  scene: import("./storyboard").WhiteboardScene,
  durationMs: number,
  geometry: Map<string, import("./timing").AssetGeometry>,
  input: ChoreographySceneInput,
  anchors?: import("./timing").WordAnchors,
  opts?: { allowed?: ReadonlyMap<string, ReadonlySet<string>>; remainder?: readonly string[]; durWeights?: ReadonlyMap<string, number> },
): { events: import("./storyboard").AnimationEvent[]; result: ChoreographySceneResult } {
  const result = choreographyWorkOrder({ ...input, geometry });
  const orderedGeometry = choreographyGeometry(geometry, result.plans);
  const events = scheduleScene(scene, durationMs, orderedGeometry, anchors, opts);
  return { events, result };
}

// Re-export the scheduler seam's types for adapter callers (no duplication —
// timing.ts remains the definition).
export type { SceneScheduleOpts } from "./timing";

// ---------------------------------------------------------------------------
// P2B — THE SHARED PREPARATION SEAM (the integration milestone)
//
// `prepareChoreographyGeometry` is the ONE function the production render
// path and the editor preview both run (the same IR, the same plan, the same
// fingerprint, the same work order, the same receipts — preview ≡ export by
// construction). It compiles the per-placement IR from the extraction the
// caller ALREADY built (no re-parsing, no second extraction), plans under the
// authority ladder, GATES the plan (fail-closed, named reasons), applies the
// approved order through the engine's OWN order surface (`choreographyGeometry`
// — fresh Maps, identical segment references, the shared geometry never
// mutated) and reports per-placement receipts. It decides ONLY WHAT draws
// next — the returned geometry feeds the UNMODIFIED `beatSceneEvents`, whose
// scheduler keeps every timing law (the single-clock law).
//
// THE FALLBACK LAW: every refusal is NAMED and fail-closed — the placement
// rides document order and the receipt says why (visible in tests, the
// preview runtime info and the render manifest). Never silent, never guessed.
// ---------------------------------------------------------------------------

/** The provenance of a compiled asset, resolved FROM the asset's own tags —
 *  the same mapping the upload store stamps (asset-store.ts) and the
 *  compile's asset-source law reads. Library art (built-ins and any upload
 *  without a provenance tag) is `library`. */
export function compiledSourceKindOf(asset: Pick<WhiteboardAsset, "tags">): CompiledSourceKind {
  if (asset.tags.includes("reconstructed")) return "reconstructed";
  if (asset.tags.includes("traced")) return "traced-upload";
  if (asset.tags.includes("generated")) return "generated";
  return "library";
}

/** The closed refusal vocabulary of the plan gate. Every reason is a
 *  fail-closed decline: the placement rides document order and the receipt
 *  carries the reason — surfaced, never silent. */
export type ChoreographyPlanRefusal =
  | "stale-fingerprint" // the plan binds a different compiled document (hash mismatch)
  | "incomplete-plan" // the plan does not cover every stroke exactly once
  | "unknown-stroke" // the plan and the geometry disagree on the element set
  | "subpath-unrepresentable"; // the plan reorders an element's subpaths — the element-granular scheduler surface cannot express that (the Option 1 contract)

export interface ChoreographyPlanGate {
  ok: boolean;
  /** Named ONLY when ok is false. */
  reason?: ChoreographyPlanRefusal;
  /** Human-readable evidence for the receipt/manifest line. */
  detail?: string;
  /** Every element the IR compiled as MULTIPLE subpaths — listed whether or
   *  not the plan is refused (the surface-honesty law: the limitation is
   *  visible even when the ride is legal). */
  subpathLimited: string[];
}

/** Validate a plan against the compiled document AND the geometry map the
 *  scheduler will actually walk. Fail-closed, in refusal-priority order:
 *  fingerprint (the bind), coverage (the completeness), identity (both
 *  directions — every planned element exists in the geometry, every geometry
 *  element is planned), and the subpath surface law. PURE. */
export function choreographyPlanUsable(
  plan: StrokeChoreographyPlan,
  compiled: CompiledAssetGeometry,
  geo: { paths: ReadonlyMap<string, unknown> },
): ChoreographyPlanGate {
  // Multi-subpath elements — the surface-honesty list, computed first (it
  // rides the receipt even on success).
  const subpathCount = new Map<string, number>();
  for (const s of compiled.strokes) {
    subpathCount.set(s.sourcePathId, (subpathCount.get(s.sourcePathId) ?? 0) + 1);
  }
  const subpathLimited = [...subpathCount.entries()].filter(([, n]) => n > 1).map(([id]) => id);

  if (plan.sourceFingerprint !== compiled.fingerprint) {
    return {
      ok: false,
      reason: "stale-fingerprint",
      detail: `the plan binds fingerprint ${plan.sourceFingerprint.slice(0, 12)}… but the compiled document hashes to ${compiled.fingerprint.slice(0, 12)}… — a stale plan is refused`,
      subpathLimited,
    };
  }
  if (!plan.diagnostics.coverage.complete || plan.operations.length !== compiled.strokes.length) {
    return {
      ok: false,
      reason: "incomplete-plan",
      detail: `the plan carries ${plan.operations.length} operation(s) for ${compiled.strokes.length} stroke(s) — an incomplete order never reaches the scheduler`,
      subpathLimited,
    };
  }
  // Identity, both directions: the plan's element set and the geometry's
  // element set must coincide exactly (an identity mismatch would reorder a
  // map the scheduler reads differently than the plan did).
  const plannedElements = new Set<string>();
  for (const op of plan.operations) {
    plannedElements.add(op.sourcePathId);
    if (!geo.paths.has(op.sourcePathId)) {
      return {
        ok: false,
        reason: "unknown-stroke",
        detail: `the plan addresses element "${op.sourcePathId}", which the geometry map does not carry`,
        subpathLimited,
      };
    }
  }
  if (plannedElements.size !== geo.paths.size) {
    return {
      ok: false,
      reason: "unknown-stroke",
      detail: `the plan covers ${plannedElements.size} element(s) but the geometry map carries ${geo.paths.size} — the element sets disagree`,
      subpathLimited,
    };
  }
  // The Option 1 contract: the scheduler surface is ELEMENT-granular (one
  // work item per source path — an element's subpaths draw together). A plan
  // that reorders (or interleaves away) an element's subpath sequence cannot
  // be represented on that surface — refuse rather than silently draw in an
  // order the plan did not approve.
  const subpathIndexOf = new Map(compiled.strokes.map((s) => [s.id, s.subpathIndex] as const));
  const opsByElement = new Map<string, ChoreographyOperation[]>();
  for (const op of plan.operations) {
    const list = opsByElement.get(op.sourcePathId) ?? [];
    list.push(op);
    opsByElement.set(op.sourcePathId, list);
  }
  for (const [elementId, count] of subpathCount) {
    if (count <= 1) continue;
    const ops = opsByElement.get(elementId) ?? [];
    if (ops.length !== count) {
      return {
        ok: false,
        reason: "subpath-unrepresentable",
        detail: `element "${elementId}" compiled ${count} subpath stroke(s) but the plan addresses ${ops.length} — the surface cannot represent the split`,
        subpathLimited,
      };
    }
    const positions = ops.map((op) => plan.operations.indexOf(op));
    for (let i = 0; i + 1 < positions.length; i++) {
      if (positions[i + 1] !== positions[i] + 1) {
        return {
          ok: false,
          reason: "subpath-unrepresentable",
          detail: `element "${elementId}" carries ${count} subpaths whose plan operations are not contiguous — the element-granular surface draws them as ONE work item, so the plan's interleave cannot ship`,
          subpathLimited,
        };
      }
    }
    const compiledSeq = Array.from({ length: count }, (_, i) => i);
    const planSeq = ops.map((op) => subpathIndexOf.get(op.strokeId) ?? -1);
    if (planSeq.some((n) => n < 0) || planSeq.join() !== compiledSeq.join()) {
      return {
        ok: false,
        reason: "subpath-unrepresentable",
        detail: `element "${elementId}" draws subpaths [${planSeq.join(", ")}] against the compiled order [${compiledSeq.join(", ")}] — the element-granular surface cannot represent the reorder (the Option 1 contract)`,
        subpathLimited,
      };
    }
  }
  return { ok: true, subpathLimited };
}

/** One placement's preparation receipt — the manifest line. */
export interface ChoreographyPlacementReceipt {
  /** The placement key (placementId when authored, else the assetId —
   *  placementKey()'s law). */
  key: string;
  assetId: string;
  /** The compiled stroke count (absent when nothing compiled). */
  strokes?: number;
  /** true = the plan was applied (its order IS the map order now, whether
   *  or not it differs from document order); false = the placement rides
   *  document order and `reason` names why. */
  ordered: boolean;
  reason?: ChoreographyPlanRefusal | "no-ir" | "invalid-plan";
  /** The applied plan's fingerprint (64-char sha256 — the audit trail). */
  planFingerprint?: string;
  /** Multi-subpath elements the element-granular surface drew as single
   *  work items (present only when such elements exist). */
  subpathLimited?: string[];
}

/** One scene's preparation report — THE receipt both surfaces produce
 *  byte-identically (preview runtime info ≡ render manifest). */
export interface ChoreographyScenePrepReport {
  sceneId: string;
  /** At least one placement rides a plan order. */
  active: boolean;
  placements: ChoreographyPlacementReceipt[];
  /** The FULL work order as claim keys (the eventClaimKey grammar),
   *  placement by placement — planned segments in plan order, fallback
   *  segments in document order, texts closing each segment. Excludes
   *  explicitly claimed keys (they stay senior — the one grammar). */
  workOrder: string[];
  /** Placement keys riding document order. */
  fallbackKeys: string[];
  /** Free-form evidence lines (the loud-decline channel). */
  warnings: string[];
  /** Per placement key: the plan that ordered the segment. */
  plans: Record<string, StrokeChoreographyPlan>;
}

export interface ChoreographyPrepInput {
  scene: import("./storyboard").WhiteboardScene;
  /** The scene's geometry map — the SAME `buildGeometry` output the
   *  scheduler receives (the caller built it once; this seam never
   *  re-parses). Never mutated. */
  geometry: Map<string, import("./timing").AssetGeometry>;
  /** assetId → the extraction `buildGeometry` consumed (the SAME entries —
   *  the seam compiles from the caller's extraction, never a second parse). */
  extractedByAsset: ReadonlyMap<string, ExtractedAsset>;
  /** assetId → the registered asset (tags/penGroups/role/drawOrder drive the
   *  authority ladder). Optional — absent, the extraction's own asset rides
   *  (the seam takes maps, not a library). */
  assetsByAsset?: ReadonlyMap<string, WhiteboardAsset>;
}

export interface ChoreographyPrepResult {
  /** The prepared scene geometry — scheduler-compatible (the SAME shape
   *  `beatSceneEvents` already takes), planned placements reordered through
   *  the engine's own order surface, everything else untouched. */
  geometry: Map<string, import("./timing").AssetGeometry>;
  report: ChoreographyScenePrepReport;
}

/**
 * Prepare the scene's choreography geometry: compile → plan → gate → apply
 * → report. PURE + deterministic: identical inputs → byte-identical report
 * and geometry orders. Ink is never dropped and the shared geometry is
 * never mutated; every refusal is named and rides document order.
 */
export function prepareChoreographyGeometry(input: ChoreographyPrepInput): ChoreographyPrepResult {
  const { scene, geometry, extractedByAsset } = input;
  const placements: ChoreographyPlacementReceipt[] = [];
  const plans: Record<string, StrokeChoreographyPlan> = {};
  const fallbackKeys: string[] = [];
  const warnings: string[] = [];
  const workOrder: string[] = [];
  const seenWork = new Set<string>();
  // Explicit events stay senior (the one grammar): claimed keys are never
  // re-enumerated into the work order.
  const claimed = new Set<string>();
  for (const e of scene.animations) {
    const ck = eventClaimKey(e);
    if (ck) claimed.add(ck);
  }
  const pushWork = (ck: string): void => {
    if (claimed.has(ck) || seenWork.has(ck)) return;
    seenWork.add(ck);
    workOrder.push(ck);
  };
  // Compile-once per asset: two placements of one asset compile ONE IR (the
  // fingerprint is per compiled document, not per placement).
  const compiledByAsset = new Map<string, CompiledAssetGeometry | null>();
  const compiledOf = (assetId: string, asset: WhiteboardAsset, extracted: ExtractedAsset): CompiledAssetGeometry | null => {
    if (compiledByAsset.has(assetId)) return compiledByAsset.get(assetId) ?? null;
    let compiled: CompiledAssetGeometry | null = null;
    try {
      compiled = compileStrokeGeometry({ asset, extracted, sourceKind: compiledSourceKindOf(asset) });
    } catch {
      compiled = null; // zero drawables / foreign extraction — the no-ir law
    }
    compiledByAsset.set(assetId, compiled);
    return compiled;
  };

  const ordered = [...scene.placements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const pl of ordered) {
    const key = pl.placementId ?? pl.assetId;
    const geo = geometry.get(pl.assetId);
    const extracted = extractedByAsset.get(pl.assetId);
    if (!extracted || !geo || geo.paths.size === 0) {
      // No compiled surface — the placement rides document order, named.
      fallbackKeys.push(key);
      placements.push({ key, assetId: pl.assetId, ordered: false, reason: "no-ir" });
      warnings.push(`no-ir: placement "${key}" (asset "${pl.assetId}") has no compiled stroke IR — document order rides`);
      for (const pathId of geo?.paths.keys() ?? []) pushWork(`${key}::${pathId}`);
      continue;
    }
    const asset = input.assetsByAsset?.get(pl.assetId) ?? extracted.asset;
    const compiled = compiledOf(pl.assetId, asset, extracted);
    if (!compiled) {
      fallbackKeys.push(key);
      placements.push({ key, assetId: pl.assetId, ordered: false, reason: "no-ir" });
      warnings.push(`no-ir: asset "${pl.assetId}" refused to compile — document order rides`);
      for (const pathId of geo.paths.keys()) pushWork(`${key}::${pathId}`);
      continue;
    }
    let plan: StrokeChoreographyPlan | null = null;
    try {
      plan = planStrokeChoreography({
        compiled,
        asset,
        placementScale: pl.placement.scale,
        placementKey: key,
      });
    } catch {
      plan = null;
    }
    if (!plan || plan.operations.length === 0) {
      // A refused plan (cycle / zero strokes) — the planner already carries
      // the diagnostics; the placement rides document order, named.
      fallbackKeys.push(key);
      placements.push({ key, assetId: pl.assetId, strokes: compiled.strokes.length, ordered: false, reason: "incomplete-plan" });
      warnings.push(`incomplete-plan: placement "${key}" (asset "${pl.assetId}") produced no applicable plan — document order rides`);
      for (const pathId of geo.paths.keys()) pushWork(`${key}::${pathId}`);
      continue;
    }
    const gate = choreographyPlanUsable(plan, compiled, geo);
    if (!gate.ok) {
      fallbackKeys.push(key);
      placements.push({
        key,
        assetId: pl.assetId,
        strokes: compiled.strokes.length,
        ordered: false,
        reason: gate.reason,
        ...(gate.subpathLimited.length > 0 ? { subpathLimited: gate.subpathLimited } : {}),
      });
      warnings.push(`${gate.reason}: placement "${key}" (asset "${pl.assetId}") declined — ${gate.detail ?? "document order rides"}`);
      for (const pathId of geo.paths.keys()) pushWork(`${key}::${pathId}`);
      continue;
    }
    plans[key] = plan;
    placements.push({
      key,
      assetId: pl.assetId,
      strokes: compiled.strokes.length,
      ordered: true,
      planFingerprint: plan.sourceFingerprint,
      ...(gate.subpathLimited.length > 0 ? { subpathLimited: gate.subpathLimited } : {}),
    });
    for (const op of plan.operations) pushWork(op.claimKey);
    // Texts close the segment (document behavior — the same law
    // choreographyWorkOrder rides).
    for (const t of compiled.texts) pushWork(`${key}::text:${t.id}`);
  }

  // The engine's OWN order surface: fresh Maps, identical segment
  // references, the shared geometry untouched. Plans that failed the gate
  // never entered `plans`, so their assets ride their original maps.
  const prepared = choreographyGeometry(geometry, plans);
  return {
    geometry: prepared,
    report: {
      sceneId: scene.id,
      active: placements.some((p) => p.ordered),
      placements,
      workOrder,
      fallbackKeys,
      warnings,
      plans,
    },
  };
}
