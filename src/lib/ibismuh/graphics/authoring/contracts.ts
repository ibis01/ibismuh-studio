// GFX-SPRINT-05 — the versioned authoring contracts (Phase 2).
//
// The typed intermediate representations the whole authoring subsystem
// speaks: semantic entities and beats, the art-direction spec, asset
// definitions with attachment anchors and provenance, scene instances,
// motion events with intent-based easing, label specs, camera moves, and
// the top-level SemanticProductionPlan.
//
// LAWS:
//   • VERSIONED — AUTHORING_VERSION gates every parse; a plan written by a
//     newer compiler refuses rather than silently mis-reads.
//   • STRICT WHERE IT MATTERS — SceneInstance, MotionEvent, LabelSpec,
//     CameraMoveSpec and AssetDefinition carry exact key sets; the
//     validator (validation.ts) REJECTS unknown fields on these (the
//     GFX-05 Phase 2 law: "Reject unknown fields where strict contracts
//     require it"). The top-level plan stays tolerant-read friendly via
//     explicit optional fields only.
//   • EASING INTENTS, NOT RAW CURVES — authors declare an INTENT
//     ("entrance", "standard", "exit", "linear", "camera-glide"); the
//     EASING_POLICY table maps every intent onto the graphics engine's
//     CLOSED Stage-S curve table (anim/easing.ts EaseName). This is the
//     mapping the GFX-05 Phase 7 prescribes ("Map these to existing legal
//     easing representations") — an authoring plan can never carry an
//     unsupported easing name (the Sprint-04 defect class).
//   • INTEGER FRAMES — every timing field is a frame count at the doc's
//     fps; ms conversion happens once, in the document compiler
//     (frameMs = 1000 / fps, Math.round at the boundary).
//   • PURE — types + tiny pure helpers only.
//
// Leaf-module law: imports the anim substrate's EaseName TYPE only (no
// runtime dependency) and nothing else from the engine.
// ---------------------------------------------------------------------------
import type { Vec2, Bounds } from "./geometry";

/** The authoring IR's version. First field on every plan. */
export const AUTHORING_VERSION = 1 as const;

// ---------------------------------------------------------------------------
// Semantic layer
// ---------------------------------------------------------------------------

export type SemanticRole =
  | "subject"
  | "support"
  | "environment"
  | "annotation"
  | "energy"
  | "transition";

export interface SemanticRelationship {
  targetId: string;
  kind: string;
}

export interface SemanticEntity {
  id: string;
  concept: string;
  role: SemanticRole;
  /** 0..1 — drives hierarchy penalties in the composition solver. */
  importance: number;
  relationships: SemanticRelationship[];
}

/** What the viewer should understand, and through which objects — the
 *  multimedia-learning gate (Phase 10): a beat with no objective or no
 *  communicating objects refuses. */
export interface SemanticBeat {
  id: string;
  objective: string;
  entityIds: string[];
  action: string;
  durationFrames: number;
  dependencies: string[];
}

// ---------------------------------------------------------------------------
// Art direction (Phase 5)
// ---------------------------------------------------------------------------

export interface TypographySpec {
  /** Design defaults at 1920×1080 (GFX-05 Phase 5): 72 / 52 / 34–42. */
  primaryTitlePx: number;
  secondaryTitlePx: number;
  technicalLabelPx: number;
  captionPx: number;
  /** Label ink — legal #rrggbb. */
  labelInk: string;
  /** The locally bundled family id (no remote fonts at render). */
  family: string;
}

export interface ArtDirectionSpec {
  version: 1;
  /** Semantic tokens → #rrggbb (the Phase 5 palette). */
  palette: Record<string, string>;
  typography: TypographySpec;
  strokeScale: number;
  /** Light direction from upper left — the shade-side law every asset
   *  compiler shares. */
  lightDirection: Vec2;
  perspective: "orthographic" | "oblique";
  /** 0.12–0.22 design band (Phase 5). */
  shadowOpacity: number;
  /** 8 px design default. */
  spacingUnit: number;
  /** 64 px screen safe margin (Phase 5). */
  safeMarginPx: number;
}

// ---------------------------------------------------------------------------
// Assets (Phase 4)
// ---------------------------------------------------------------------------

export type PathCommand = { cmd: "M" | "L" | "Q" | "C" | "Z"; coords: number[] };

export interface AttachmentPoint {
  id: string;
  /** Asset-local coordinates. */
  position: Vec2;
  /** Optional outward direction for cable/flow attachment. */
  direction?: Vec2;
}

export interface AssetProvenance {
  /** Who authored the vector art — e.g. "GFX-05 authoring compiler — original". */
  author: string;
  /** The license the art rides under — original work cites the house
   *  license; third-party art MUST cite its own. */
  license: string;
  /** Optional free-text note (source URL, derivation). */
  note?: string;
}

/** A typed vector subtree. Groups nest freely HERE (the authoring IR);
 *  the document compiler flattens into the doc grammar's one-level groups
 *  and ≤32 elements per scene. */
export type VectorNode =
  | {
      kind: "group";
      id: string;
      tags?: readonly string[];
      children: readonly VectorNode[];
    }
  | {
      kind: "path";
      id: string;
      commands: readonly PathCommand[];
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
      tags?: readonly string[];
    };

export interface AssetDefinition {
  id: string;
  version: number;
  viewBox: Bounds;
  semanticTags: string[];
  root: VectorNode;
  anchors: AttachmentPoint[];
  provenance: AssetProvenance;
}

// ---------------------------------------------------------------------------
// Scenes + instances (Phase 3)
// ---------------------------------------------------------------------------

export type DepthLayer = "background" | "midground" | "foreground";

export interface SceneInstance {
  id: string;
  /** The semantic entity this instance materializes. */
  semanticId: string;
  assetId: string;
  parentId?: string;
  /** World position of the instance's pivot, scene units. */
  position: Vec2;
  /** Nonuniform scale — the scene graph carries it exactly; the document
   *  compiler bakes nonuniform components into baked geometry. */
  scale: Vec2;
  rotationDeg: number;
  /** Explicit paint order (ascending). */
  layer: number;
  /** Parallax band (Phase 9) — background 0.25 / midground 0.60 /
   *  foreground 1.00 by default. */
  depth?: DepthLayer;
  /** Parallax factor override; absent ⇒ the depth band's factor. */
  parallax?: number;
  /** Screen-space nodes (annotations, captions) BYPASS the world camera
   *  transform (Phase 3 law). */
  screenSpace?: boolean;
  /** Explicit pivot in asset-local coordinates (the documented TRS order). */
  pivot?: Vec2;
}

// ---------------------------------------------------------------------------
// Motion (Phase 7)
// ---------------------------------------------------------------------------

/** The closed motion-property set (Phase 2: "legal motion properties").
 *  Position/rotation/scale/opacity ride instances; camera.* rides the
 *  scene camera plan; progress drives reveal-channel tweens. */
export type MotionProperty =
  | "position.x"
  | "position.y"
  | "rotation"
  | "scale.x"
  | "scale.y"
  | "scale"
  | "opacity"
  | "progress"
  | "camera.zoom"
  | "camera.tx"
  | "camera.ty";

export const MOTION_PROPERTIES: readonly MotionProperty[] = [
  "position.x", "position.y", "rotation", "scale.x", "scale.y", "scale",
  "opacity", "progress", "camera.zoom", "camera.tx", "camera.ty",
];

/** The intent vocabulary — authors never name raw curves. */
export type EaseIntent = "standard" | "entrance" | "exit" | "linear" | "camera-glide";

/** The GFX-05 Phase 7 mapping, onto the Stage-S CLOSED curve table
 *  (anim/easing.ts): standard movement (0.4, 0, 0.2, 1)-shaped → the
 *  measured-in-out symmetric family; entrances → measured-out (fast away
 *  from rest, long settle); exits → measured-in (accelerating away);
 *  continuous energy-flow indicators → linear; camera moves → glide (the
 *  measured smootherstep the camera grammar rides). Names here are the
 *  ENGINE'S names — a validator checks membership, so an unsupported name
 *  cannot reach the renderer (the Sprint-04 easing defect, closed). */
export const EASE_INTENTS: readonly EaseIntent[] = [
  "standard", "entrance", "exit", "linear", "camera-glide",
];

export type MotionPurpose =
  | "entrance"
  | "exit"
  | "emphasis"
  | "movement"
  | "energy-flow"
  | "camera"
  | "continuity";

export interface MotionEvent {
  id: string;
  /** The SceneInstance id this event drives (or "camera" for camera.*). */
  targetId: string;
  property: MotionProperty;
  from: number;
  to: number;
  /** Integer frames, half-open [startFrame, startFrame + durationFrames). */
  startFrame: number;
  durationFrames: number;
  easing: EaseIntent;
  dependencies: string[];
  purpose: MotionPurpose;
  /** The `after(eventId, delayFrames)` op's delay: the event's scheduled
   *  start = max(startFrame, dependency ends + THIS delay). Integer
   *  frames, default 0. */
  delayAfterDependencies?: number;
  /** The `followPath(targetId, waypoints)` op's payload: the world-space
   *  waypoints the position tween rides (smoothed quadratically at
   *  compile). Only legal on position.* properties. */
  waypoints?: Vec2[];
}

// ---------------------------------------------------------------------------
// Typography (Phase 6 annotation placement / WP-05E)
// ---------------------------------------------------------------------------

export type LabelLevel = "primaryTitle" | "secondaryTitle" | "technicalLabel" | "caption";

export interface LabelSpec {
  id: string;
  text: string;
  level: LabelLevel;
  /** GFX-05B §5 — an explicit drawn size. Validated against the published
   *  typography bands (hero 64–88 · section 48–64 · explanation 36–48 ·
   *  diagram 30–38 · annotation 26–32, ±2px); outside every band is the
   *  TYPO-030 refusal. Absent ⇒ the level default. The application's 12px
   *  CSS floor is a separate law — exported-video text floors at 26px. */
  sizePx?: number;
  /** The semantic target the label annotates (a SceneInstance id). */
  targetId?: string;
  /** The asset anchor the label attaches to (leader line lands here). */
  anchorId?: string;
  /** Preferred side; "auto" lets the scorer pick from all 8 candidates. */
  preferredSide?: "auto" | "top" | "bottom" | "left" | "right" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
  /** Optional explicit screen position (scene units); absent ⇒ the solver
   *  places it. Explicit positions still pass the safe-area gate. */
  at?: Vec2;
}

// ---------------------------------------------------------------------------
// Camera planning (Phase 9)
// ---------------------------------------------------------------------------

export type CameraMoveKind =
  | "establish"
  | "pushIn"
  | "track"
  | "detailReveal"
  | "pullBack"
  | "matchCut"
  | "hold";

export interface CameraMoveSpec {
  id: string;
  kind: CameraMoveKind;
  startFrame: number;
  durationFrames: number;
  /** Object-relative targeting: the world-space bounds to frame. */
  targetBounds?: Bounds;
  /** The world anchor that must land at `screenAnchor`. */
  targetAnchor?: Vec2;
  /** Desired screen position (screen units) for `targetAnchor`. */
  screenAnchor?: Vec2;
  /** Desired occupancy 0..1 of the viewport — the zoom law input. */
  occupancy?: number;
  /** Zoom clamp override; defaults to the engine's CAMERA_BOUNDS. */
  zoomRange?: { min: number; max: number };
  /** The ease intent for the move (default camera-glide). */
  easing?: EaseIntent;
}

export interface CameraPlanSpec {
  moves: CameraMoveSpec[];
  /** Phase 9: parallax disabled where it would break technical geometry
   *  (cutaways, close-ups) — the flag the scene graph reads. */
  parallaxEnabled: boolean;
}

// ---------------------------------------------------------------------------
// Continuity (Phase 8)
// ---------------------------------------------------------------------------

export type ContinuityPolicy =
  | "interpolate"
  | "crossfade"
  | "mask-reveal"
  | "matched-cut";

export interface ContinuityMatch {
  sourceId: string;
  targetId: string;
  /** Optional component-level match inside the asset (anchor id). */
  componentAnchor?: string;
}

export interface ContinuitySpec {
  fromSceneId: string;
  toSceneId: string;
  matches: ContinuityMatch[];
  policy: ContinuityPolicy;
  /** The anchor continuity law: ≤ 2 px of unintended screen-position
   *  discontinuity at designated matched boundaries. */
  maxAnchorJumpPx?: number;
}

// ---------------------------------------------------------------------------
// Composition (Phase 6)
// ---------------------------------------------------------------------------

export type CompositionArchetype =
  | "environmental-establishing"
  | "object-close-up"
  | "technical-cutaway"
  | "exploded-diagram"
  | "process-flow"
  | "comparison"
  | "narrative-resolution";

export const COMPOSITION_ARCHETYPES: readonly CompositionArchetype[] = [
  "environmental-establishing",
  "object-close-up",
  "technical-cutaway",
  "exploded-diagram",
  "process-flow",
  "comparison",
  "narrative-resolution",
];

// ---------------------------------------------------------------------------
// Scenes + the top-level plan
// ---------------------------------------------------------------------------

export interface SceneSpec {
  id: string;
  title: string;
  archetype: CompositionArchetype;
  /** Integer frames — the half-open window [start, start + durationFrames). */
  durationFrames: number;
  /** Background token name or literal #rrggbb (resolved via the style). */
  background: string;
  /** What this scene teaches (Phase 10 gate). */
  narrative: string;
  beatIds: string[];
  instances: SceneInstance[];
  events: MotionEvent[];
  labels: LabelSpec[];
  camera?: CameraPlanSpec;
}

export interface SemanticProductionPlan {
  version: 1;
  id: string;
  title: string;
  fps: 24 | 30;
  width: number;
  height: number;
  /** The EXACT total frame count (Phase 11 acceptance: exactly 672 for the
   *  flagship) — Σ scene durationFrames must equal it. */
  frameCount: number;
  entities: SemanticEntity[];
  beats: SemanticBeat[];
  scenes: SceneSpec[];
  continuity: ContinuitySpec[];
  /** Optional style reference note. */
  styleRef?: string;
  /** DECLARED visual-QA allowances (the Sprint-04 mechanism): exact
   *  [elementIdA, elementIdB] pairs and [prefixA, prefixB] prefix pairs
   *  whose overlap is the DESIGNED painter's order or a mounted
   *  relationship. Data, never a compiler loophole — every pair names two
   *  semantic groups. */
  qaAllowPairs?: [string, string][];
  qaAllowPrefixPairs?: [string, string][];
}

// ---------------------------------------------------------------------------
// Strictness helpers (the unknown-field law)
// ---------------------------------------------------------------------------

/** Exact-key check for the strict contracts — returns the unknown keys. */
export function unknownKeys(obj: Record<string, unknown>, declared: readonly string[]): string[] {
  const known = new Set(declared);
  return Object.keys(obj).filter((k) => !known.has(k));
}

/** Compile the intent table onto the engine's closed curve names — the
 *  one place the mapping lives (documented in the EASE_INTENTS block). */
export const EASING_POLICY: Record<EaseIntent, string> = {
  standard: "measured-in-out",
  entrance: "measured-out",
  exit: "measured-in",
  linear: "linear",
  "camera-glide": "glide",
};
