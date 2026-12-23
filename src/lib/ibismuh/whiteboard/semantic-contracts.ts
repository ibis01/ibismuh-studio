// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the semantic contracts).
//
// WHAT THIS IS: the typed contract layer the whiteboard reconciliation's
// semantic production mandate orders (Phases A/B/C/H/K): proposition-level
// visual planning above the keyword rule table, a versioned semantic asset
// vocabulary above the existing WhiteboardAsset grammar, a persistent
// visual story graph, the provider-neutral narration timing contract, and
// the fail-closed pre-render quality gate's vocabulary.
//
// LAWS THIS LAYER KEEPS (every one pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · PURE AND DETERMINISTIC — no fs, no clock, no randomness, no network.
//     Same narration + packs + library → the same plan, byte-for-byte.
//   · ADDITIVE — nothing here changes an existing document's meaning. The
//     semantic plan is a PLANNING ARTIFACT: it compiles into the existing
//     WhiteboardProject grammar (placements, events, camera keys, board
//     policies) and never rides the doc as a second timeline grammar.
//   · CLOSED VOCABULARIES — relationship kinds, representations, visual
//     actions, gate codes and timing sources are declared sets; anything
//     outside them refuses by name (the house discipline: exits, surfaces,
//     semantic roles, production intents).
//   · FAIL-CLOSED — an unresolved required asset, a dangling entity
//     reference, or a cycle in the semantic dependency graph is an ERROR,
//     never a silent substitution (the mandate's asset-resolution law:
//     never silently substitute an unrelated icon).
//   · PROVIDER-NEUTRAL — narration timing is a contract, not a vendor
//     format: provider timestamps, forced alignment, measured segments and
//     estimates are all the same NarrationSpan with an honest timingSource.
//     An estimate is NEVER described as measured (the mandate's honesty law).
//
// The mandate's TypeScript contracts are adapted to this repository: the
// story engine already owns the scene grammar (storyboard.ts), the event
// grammar (AnimationEvent), the camera key (CameraEvent) and the carry law
// (BoardPolicy). The semantic layer PLANS in these terms — it never
// duplicates them.

// ---------------------------------------------------------------------------
// Closed vocabularies
// ---------------------------------------------------------------------------

/** How two visual entities relate (the mandate's relationship set). The
 *  compiler extracts these from the narration; the story graph stores them
 *  as edges; the quality gate refuses a process proposition whose mandated
 *  relationship never reached the board. */
export const RELATIONSHIP_KINDS = [
  "contains",
  "connects",
  "causes",
  "transforms",
  "flows-to",
  "enters",
  "exits",
  "compares",
  "depends-on",
  "part-of",
] as const;
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

export function isRelationshipKind(v: unknown): v is RelationshipKind {
  return typeof v === "string" && (RELATIONSHIP_KINDS as readonly string[]).includes(v);
}

/** What KIND of visual representation communicates a proposition (the
 *  mandate's representation set). The composition director maps each to a
 *  layout family; the representation is the semantic choice, the layout is
 *  its spatial realization. */
export const SEMANTIC_REPRESENTATIONS = [
  "illustration",
  "process",
  "comparison",
  "diagram",
  "equation",
  "graph",
  "timeline",
  "annotation",
  "summary",
] as const;
export type SemanticRepresentation = (typeof SEMANTIC_REPRESENTATIONS)[number];

export function isSemanticRepresentation(v: unknown): v is SemanticRepresentation {
  return typeof v === "string" && (SEMANTIC_REPRESENTATIONS as readonly string[]).includes(v);
}

/** The semantic action vocabulary the choreography compiles into the
 *  renderer's event grammar (draw_path / write_text / reveal_color /
 *  move_object) and its fill law. Planning-level only: the scheduler owns
 *  the actual timing arithmetic (ONE implementation — timing.ts). */
export const VISUAL_ACTION_KINDS = [
  "draw-outline",
  "draw-detail",
  "write-label",
  "fill-region",
  "draw-arrow",
  "highlight",
  "circle",
  "underline",
  "point",
  "reveal",
  "erase",
  "move",
  "emphasize",
  "hold",
] as const;
export type VisualActionKind = (typeof VISUAL_ACTION_KINDS)[number];

export function isVisualActionKind(v: unknown): v is VisualActionKind {
  return typeof v === "string" && (VISUAL_ACTION_KINDS as readonly string[]).includes(v);
}

/** How important a proposition is. ESSENTIAL propositions gate the
 *  production (100% coverage required before render); SUPPORTING
 *  propositions enrich the board and may compress when the clock demands. */
export const SEMANTIC_IMPORTANCE_LEVELS = ["essential", "supporting"] as const;
export type SemanticImportanceLevel = (typeof SEMANTIC_IMPORTANCE_LEVELS)[number];

/** The narration timing provenance (the mandate's Phase H contract).
 *  `estimated` is the degraded mode and must be LABELED — never presented
 *  as measured alignment. */
export const NARRATION_TIMING_SOURCES = [
  "provider-timestamps",
  "forced-alignment",
  "measured-segment",
  "estimated",
] as const;
export type NarrationTimingSource = (typeof NARRATION_TIMING_SOURCES)[number];

/** The asset-resolution steps (the mandate's resolution order). `unresolved`
 *  is the honest failure state: the gate refuses, nothing substitutes. */
export const ASSET_RESOLUTION_STEPS = [
  "exact",
  "alias",
  "concept",
  "composition",
  "primitive",
  "unresolved",
] as const;
export type AssetResolutionStep = (typeof ASSET_RESOLUTION_STEPS)[number];

// ---------------------------------------------------------------------------
// Narration timing (Phase H)
// ---------------------------------------------------------------------------

/** One measured (or honestly-estimated) narration span. The compiler's
 *  timing windows ride THESE, never a second clock. */
export interface NarrationSpan {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  timingSource: NarrationTimingSource;
  confidence?: number;
}

// ---------------------------------------------------------------------------
// Semantic entities (Phase B vocabulary over the existing asset grammar)
// ---------------------------------------------------------------------------

/** One semantic PART of a compound entity — the independently addressable
 *  piece the mandate requires ("a plant asset must contain independently
 *  addressable roots, stem, leaves, veins and soil"). Parts resolve to
 *  their own library assets (the pack declares the leaf as a part with its
 *  own asset) or to the parent's drawn bounds via an anchor. */
export interface SemanticEntityPart {
  /** Stable part id (e.g. "roots", "leaves"). */
  id: string;
  /** Semantic role the part plays (roots, label, core, output...). */
  role: string;
  /** The library asset that DRAWS this part (absent = the part is an
   *  anchor region of the parent asset, addressed by `anchor`). */
  assetId?: string;
  /** The parent's semantic anchor this part sits at (see anchors). */
  anchor?: string;
  /** Relative scale when the part draws (1 = the pack's part scale). */
  scale?: number;
}

/** One semantic anchor — a NAMED, SEMANTIC attach point in asset space
 *  (fractions of the asset's viewBox: 0..1). "A water-flow arrow should
 *  attach to the root or stem anchor rather than an arbitrary screen
 *  coordinate" — anchors are how connections stay semantically attached. */
export interface SemanticEntityAnchor {
  /** Semantic name ("roots", "leaves", "top", "center"). */
  name: string;
  /** Fraction of the viewBox (0..1). */
  x: number;
  /** Fraction of the viewBox (0..1). */
  y: number;
  /** Which connection kinds may attach here. */
  accepts: readonly RelationshipKind[];
}

/** The semantic descriptor an entity's identity rides. The RESOLUTION
 *  (which library asset actually draws) lives on the resolved entity; this
 *  spec is the pack's declaration: what the entity MEANS, what words claim
 *  it, and where its parts and anchors sit. */
export interface SemanticEntitySpec {
  /** Stable entity id inside the pack ("plant", "sunlight", "glucose"). */
  id: string;
  /** Display name ("Plant", "Sunlight"). */
  name: string;
  /** Case-insensitive word forms that MENTION this entity in narration
   *  (regex sources or literal words; matched on word boundaries). */
  forms: string[];
  /** Concept tags the entity carries (act assignment + coverage reads). */
  concepts: string[];
  /** The library asset that draws this entity (absent = composition or
   *  primitive resolution; unresolved entities fail the gate). */
  assetId?: string;
  /** A GENERAL concept key for the cross-pack concept index (e.g. "energy
   *  source", "input"). Entities of different packs that share a concept
   *  resolve through the same generic entries. */
  category?: string;
  /** Deterministic diagram primitive when no asset applies: a labeled
   *  particle ("labeled-particle" — a circle the hand draws + a written
   *  label, the honest molecular species in a sketch explainer). */
  primitive?: "labeled-particle";
  /** The text the primitive writes (e.g. "CO2", "O2", "glucose"). */
  primitiveLabel?: string;
  /** When this entity is a NAMED PART of another entity ("the roots" of
   *  the plant): the parent entity id. The part has no board presence of
   *  its own — connections attach at the parent's matching anchor, and
   *  the story graph records the dependency. */
  partOf?: string;
  /** When true the entity's board presence is an ANNOTATION on its
   *  carrier asset (a written label + a circle mark at the anchor — the
   *  honest "chlorophyll inside the leaf" reading, never a substitute
   *  icon claiming to be the molecule). */
  labelEmphasis?: boolean;
  /** Semantic anchors in viewBox fractions (see SemanticEntityAnchor). */
  anchors?: SemanticEntityAnchor[];
  /** Independently addressable parts. */
  parts?: SemanticEntityPart[];
  /** Which entity kinds may connect INTO the named anchors (advisory,
   *  read by the composition director's connection seats). */
  scaleHint?: number;
}

// ---------------------------------------------------------------------------
// Relationships + requirements (Phase A)
// ---------------------------------------------------------------------------

/** One extracted relationship between two entities (the graph edge). */
export interface VisualRelationship {
  /** Stable id (rel-<n>). */
  id: string;
  from: string;
  kind: RelationshipKind;
  to: string;
  /** The clause text the relationship was extracted from (traceability). */
  evidence: string;
  /** The semantic anchor the FROM side attaches at (pack-declared). */
  fromAnchor?: string;
  /** The semantic anchor the TO side attaches at (pack-declared). */
  toAnchor?: string;
}

/** What must VISIBLY exist for a proposition to count as covered (the
 *  coverage law: a proposition counts as covered only when its required
 *  visual actions actually exist in the compiled production). */
export interface VisualRequirement {
  /** Stable id (vr-<beat>-<n>). */
  id: string;
  /** The entities the requirement needs visible (introduced here or
   *  carried forward by the story graph). */
  entityIds: string[];
  /** The semantic action that satisfies the requirement. */
  action: VisualActionKind;
  /** What kind of board object satisfies it. */
  kind: "asset" | "flow-connection" | "label" | "composition" | "summary";
  /** The relationship a flow-connection expresses. */
  relationship?: VisualRelationship;
}

// ---------------------------------------------------------------------------
// The semantic beat (Phase A)
// ---------------------------------------------------------------------------

/** One proposition-level beat: a meaningful narration clause, its entities,
 *  relationships, representation, importance, timing window, dependencies
 *  and visual requirements. The unit the quality gate measures coverage
 *  against — NOT the keyword chip. */
export interface SemanticBeat {
  /** Stable id: `beat-<nnn>` (001-based, deterministic). */
  id: string;
  /** The scene (act) the beat belongs to (`act-<nnn>`). */
  sceneId: string;
  /** The narration span ids this beat speaks (Phase H association). */
  narrationSpanIds: string[];
  /** The beat's narration text (the clause, verbatim). */
  narrationText: string;
  /** The beat's timing window INSIDE the production clock. */
  startMs: number;
  endMs: number;
  /** Concept tags (the pack's vocabulary the clause named). */
  concepts: string[];
  /** Entity ids participating (introduced or referenced). */
  entities: string[];
  /** What this beat teaches (the learning objective, derived from the
   *  act's objective + the proposition's relation). */
  learningObjective: string;
  /** Relationships extracted from this clause. */
  relationships: VisualRelationship[];
  /** What must visibly exist for this beat to count as covered. */
  visualRequirements: VisualRequirement[];
  /** The chosen representation. */
  representation: SemanticRepresentation;
  /** Gate weight: essential beats must cover; supporting beats may
   *  compress. */
  importance: SemanticImportanceLevel;
  /** The continuity group the beat's board belongs to (the act id —
   *  entities persist across beats of one continuity group). */
  continuityGroupId: string;
  /** Beat ids this beat depends on (the beats that introduced its
   *  entities). Acyclic; validated before compilation completes. */
  dependencies: string[];
}

// ---------------------------------------------------------------------------
// The visual story graph (Phase C)
// ---------------------------------------------------------------------------

/** One entity NODE of the story graph: identity, resolved asset, lifetime. */
export interface StoryGraphEntity {
  id: string;
  name: string;
  /** The pack entity spec the node came from. */
  specId: string;
  /** The resolved library asset (null when composition/primitive drew it
   *  — the placement ids carry the composition members). */
  assetId: string | null;
  resolution: AssetResolutionStep;
  /** The beat that introduced the entity (its lifetime start). */
  introducedAtBeat: string;
  /** The LAST beat that references the entity (its lifetime end before
   *  the summary; the summary board revives the cast it needs). */
  lastReferencedAtBeat: string | null;
  /** Beats that reference the entity (scene membership derives from
   *  these). */
  beats: string[];
  /** The acts the entity appears on. */
  scenes: string[];
  /** Parts + anchors (pack-declared, resolved at composition). */
  parts: SemanticEntityPart[];
  anchors: SemanticEntityAnchor[];
  concepts: string[];
  /** The entity's drawing strategy (the composition director reads these):
   *  an annotation entity draws a carrier asset + label + mark; a
   *  primitive entity draws its labeled particle; a partOf entity draws
   *  through its parent's anchors. */
  labelEmphasis?: boolean;
  partOf?: string | null;
  primitive?: boolean;
  primitiveLabel?: string | null;
}

/** One EDGE of the story graph: a relationship that survived validation,
 *  with the beats that express it and the anchors it attaches at. */
export interface StoryGraphEdge {
  id: string;
  from: string;
  kind: RelationshipKind;
  to: string;
  fromAnchor?: string;
  toAnchor?: string;
  /** The beats whose clauses express this relationship. */
  beats: string[];
}

/** The persistent visual story graph: entities persist across beats, edges
 *  connect them, and the carry-forward plan tells the compiler which
 *  entities stay on the board (the plant introduced in beat 1 receives
 *  sunlight, water and CO2 later WITHOUT being recreated per sentence). */
export interface StoryGraph {
  entities: StoryGraphEntity[];
  edges: StoryGraphEdge[];
  /** entity id → the acts it must remain visible on (its lifetime plus
   *  the acts' carry rules). */
  visibleOn: Record<string, string[]>;
}

// ---------------------------------------------------------------------------
// The semantic plan + quality gate (Phase K)
// ---------------------------------------------------------------------------

/** One act (scene): a semantic chapter of the production. Acts are the
 *  continuity groups: a board per act, entities carried within the act. */
export interface SemanticAct {
  /** Stable id `act-<nnn>`. */
  id: string;
  /** The act's title (written as the board's label line). */
  title: string;
  /** The layout family the composition director realizes. */
  representation: SemanticRepresentation;
  /** The act's learning objective. */
  learningObjective: string;
  /** Concept tags that route propositions into this act. */
  conceptTags: string[];
  /** The narration window the act's beats occupy. */
  startMs: number;
  endMs: number;
}

/** One act (scene) declaration inside a pack: the continuity group a
 *  proposition routes into, by best concept-tag match. */
export interface SemanticActSpec {
  /** Stable act key inside the pack ("intro", "inputs", ...). */
  key: string;
  /** The act's title (the board's written label line). */
  title: string;
  /** The layout family. */
  representation: SemanticRepresentation;
  /** What the act teaches. */
  learningObjective: string;
  /** Concept tags that route propositions here (best-match wins; ties go
   *  to the earliest act). */
  conceptTags: string[];
}

/** One DECLARED anchor binding: how a relationship's arrow attaches at
 *  semantic parts instead of arbitrary screen coordinates ("a water-flow
 *  arrow should attach to the root or stem anchor"). The compiler looks a
 *  relationship up here first; unmatched relationships fall back to the
 *  entities' declared anchors, then to centered connections. */
export interface SemanticConnectionBinding {
  from: string;
  kind: RelationshipKind;
  to: string;
  fromAnchor?: string;
  toAnchor?: string;
}

/** The semantic knowledge pack the compiler matches narration against. */
export interface SemanticPackContract {
  id: string;
  topic: string;
  category: string;
  matchSignature: string[];
  matchThreshold: number;
  /** The pack's protagonist — the entity pronouns ("it", "its") resolve
   *  to when the narration uses them (deterministic coreference). */
  primaryEntityId: string;
  entities: SemanticEntitySpec[];
  acts: SemanticActSpec[];
  essentialConcepts: string[];
  summaryEntities: string[];
  connections: SemanticConnectionBinding[];
}

/** The compiled semantic plan (the Beat Compiler's output). */
export interface SemanticPlan {
  /** The pack that matched (null for the generic planner). */
  packId: string | null;
  topic: string;
  /** The narration timing source the windows rode (the honesty label). */
  timingSource: NarrationTimingSource;
  narrationSpans: NarrationSpan[];
  acts: SemanticAct[];
  beats: SemanticBeat[];
  graph: StoryGraph;
  /** Unresolved entity ids (fail-closed: the gate refuses when a REQUIRED
   *  entity resolved to nothing). */
  unresolvedEntities: string[];
  /** Validation diagnostics collected during compilation (empty = clean). */
  diagnostics: string[];
}

// ---------------------------------------------------------------------------
// The fail-closed quality gate vocabulary (Phase K)
// ---------------------------------------------------------------------------

/** The gate's error codes (the mandate's actionable set). */
export const SEMANTIC_GATE_CODES = [
  "SEMANTIC_COVERAGE_INCOMPLETE",
  "REQUIRED_ASSET_UNRESOLVED",
  "VISUAL_RELATIONSHIP_MISSING",
  "INVALID_ACTION_DEPENDENCY",
  "HAND_RESOURCE_CONFLICT",
  "NARRATION_WINDOW_OVERFLOW",
  "CAMERA_TARGET_UNRESOLVED",
  "TEXT_READABILITY_FAILED",
  "FINAL_SUMMARY_INCOMPLETE",
] as const;
export type SemanticGateCode = (typeof SEMANTIC_GATE_CODES)[number];

/** One gate finding: the code, the human message, and the targeted repair
 *  instruction (the mandate: return actionable error codes + repair). */
export interface SemanticGateFinding {
  code: SemanticGateCode;
  message: string;
  repair: string;
  /** The beat/act/entity the finding names (when applicable). */
  subject?: string;
}

/** The coverage report (the mandate's semantic-coverage metric). */
export interface SemanticCoverage {
  totalEssential: number;
  coveredEssential: number;
  /** covered / total × 100 (0 when total is 0). */
  percent: number;
  /** The essential beats that did NOT cover (with their unmet requirements). */
  uncovered: { beatId: string; requirementIds: string[] }[];
  /** Supporting beats that covered (informational). */
  coveredSupporting: number;
  totalSupporting: number;
}

/** The full gate verdict. */
export interface SemanticGateReport {
  ok: boolean;
  coverage: SemanticCoverage;
  findings: SemanticGateFinding[];
  /** Objective measurements the post-render lane re-verifies (planning
   *  values here: window fit, hand exclusivity, readability floors). */
  metrics: {
    /** Σ beat window (ms) vs the production clock (ms). */
    narrationWindowMs: number;
    productionClockMs: number;
    /** Scenes whose scheduled work exceeded their clock (must be 0). */
    windowOverflows: string[];
    /** Scenes with overlapping draw demands on one hand (must be 0). */
    handConflicts: string[];
    /** Label text below the readability floor at camera scale. */
    unreadableLabels: string[];
    /** Entities clipped outside the safe margins (must be 0). */
    clippedEntities: string[];
  };
}
