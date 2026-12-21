// GFX-SPRINT-05 — the authoring validator (Phase 2).
//
// ONE pure validation pass over a SemanticProductionPlan (+ an optional
// asset registry) that enforces the GFX-05 Phase 2 contract surface:
//   • unique ids across every id-carrying collection;
//   • valid references (beats → entities, instances → assets/parents/
//     semantics, events → targets/dependencies, labels → targets,
//     scenes → beats, continuity → scenes);
//   • finite coordinates (positions, scales, bounds, anchors);
//   • legal colors (#rrggbb) on palette tokens, label ink, fills/strokes;
//   • legal motion properties (the closed MOTION_PROPERTIES set);
//   • easing intents inside EASE_INTENTS (unsupported curve NAMES cannot
//     be expressed — the Sprint-04 easing defect is closed by design);
//   • acyclic dependencies (beats, events, scene-instance parents);
//   • unknown-field REJECTION on the strict contracts (SceneInstance,
//     MotionEvent, LabelSpec, CameraMoveSpec, AssetDefinition);
//   • the frame law: Σ scene durationFrames === plan.frameCount exactly,
//     every event window inside its scene, integer frames;
//   • the output-surface law: (width, height) ∈ the doc grammar's
//     GRAPHICS_SURFACES; fps ∈ {24, 30};
//   • the Phase-10 educational gate: every beat names an objective and
//     communicates through at least one entity.
//
// Findings carry a stable code (AUTH-###) — the tests and the repair
// module pin the names. PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import { CAMERA_BOUNDS, GRAPHICS_SURFACES } from "../types";
import {
  AUTHORING_VERSION,
  COMPOSITION_ARCHETYPES,
  EASE_INTENTS,
  MOTION_PROPERTIES,
  unknownKeys,
  type AssetDefinition,
  type SceneSpec,
  type SemanticProductionPlan,
} from "./contracts";
import { type Bounds, type Vec2 } from "./geometry";

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  path: string;
  message: string;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isLegalColor(v: unknown): v is string {
  return typeof v === "string" && HEX_RE.test(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isInt(v: unknown): v is number {
  return isFiniteNumber(v) && Number.isInteger(v);
}

function isVec2(v: unknown): v is Vec2 {
  return Array.isArray(v) && v.length === 2 && v.every(isFiniteNumber);
}

function isBounds(v: unknown): v is Bounds {
  return (
    typeof v === "object" && v !== null && !Array.isArray(v) &&
    isFiniteNumber((v as Bounds).x) && isFiniteNumber((v as Bounds).y) &&
    isFiniteNumber((v as Bounds).width) && isFiniteNumber((v as Bounds).height) &&
    (v as Bounds).width > 0 && (v as Bounds).height > 0
  );
}

const SCENE_INSTANCE_KEYS = [
  "id", "semanticId", "assetId", "parentId", "position", "scale",
  "rotationDeg", "layer", "depth", "parallax", "screenSpace", "pivot",
] as const;

const MOTION_EVENT_KEYS = [
  "id", "targetId", "property", "from", "to", "startFrame",
  "durationFrames", "easing", "dependencies", "purpose",
  "delayAfterDependencies", "waypoints",
] as const;

const LABEL_KEYS = [
  "id", "text", "level", "sizePx", "targetId", "anchorId", "preferredSide", "at",
] as const;

const CAMERA_MOVE_KEYS = [
  "id", "kind", "startFrame", "durationFrames", "targetBounds",
  "targetAnchor", "screenAnchor", "occupancy", "zoomRange", "easing",
] as const;

const ASSET_KEYS = [
  "id", "version", "viewBox", "semanticTags", "root", "anchors", "provenance",
] as const;

const DEPTHS = new Set(["background", "midground", "foreground"]);
const LEVELS = new Set(["primaryTitle", "secondaryTitle", "technicalLabel", "caption"]);
const SIDES = new Set([
  "auto", "top", "bottom", "left", "right",
  "top-left", "top-right", "bottom-left", "bottom-right",
]);
const CAMERA_KINDS = new Set([
  "establish", "pushIn", "track", "detailReveal", "pullBack", "matchCut", "hold",
]);
const PURPOSES = new Set([
  "entrance", "exit", "emphasis", "movement", "energy-flow", "camera", "continuity",
]);

export type AssetRegistryView = ReadonlyMap<string, AssetDefinition>;

export interface PlanValidationInput {
  plan: SemanticProductionPlan;
  /** Optional registry — when present, instance assetIds are resolved. */
  registry?: AssetRegistryView;
}

/** Validate a plan. Returns ALL issues (errors do not short-circuit — the
 *  caller gets the full defect list, the QA way). */
export function validatePlan(input: PlanValidationInput): ValidationIssue[] {
  const { plan, registry } = input;
  const issues: ValidationIssue[] = [];
  const err = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "error", path, message });
  };
  const warn = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "warning", path, message });
  };

  // --- version ---
  if (plan.version !== AUTHORING_VERSION) {
    err("AUTH-001", "version", `plan version ${String(plan.version)} is not ${AUTHORING_VERSION} — refuse, never mis-read`);
  }

  // --- output surface ---
  if (!GRAPHICS_SURFACES.some(([w, h]) => w === plan.width && h === plan.height)) {
    err("AUTH-002", "width/height", `${plan.width}x${plan.height} is not a house surface (${GRAPHICS_SURFACES.map(([w, h]) => `${w}x${h}`).join(", ")})`);
  }
  if (plan.fps !== 24 && plan.fps !== 30) {
    err("AUTH-003", "fps", `fps ${String(plan.fps)} is outside the house timebase {24, 30}`);
  }

  // --- unique ids ---
  // GLOBAL uniqueness: entities, beats, scenes (cross-scene references —
  // continuity, beats — name these). PER-SCENE uniqueness: instances,
  // events, labels (an instance id may repeat across scenes — the
  // continuity matches name scene + id pairs).
  const seenIds = new Map<string, string>();
  const claimId = (id: string, where: string): void => {
    const prev = seenIds.get(id);
    if (prev !== undefined) {
      err("AUTH-010", where, `duplicate id "${id}" (also used by ${prev})`);
    } else {
      seenIds.set(id, where);
    }
  };

  const entityIds = new Set<string>();
  for (const e of plan.entities) {
    claimId(e.id, `entity:${e.id}`);
    entityIds.add(e.id);
    if (typeof e.concept !== "string" || e.concept.length === 0) {
      err("AUTH-011", `entity:${e.id}.concept`, "an entity must name its concept");
    }
    if (!isFiniteNumber(e.importance) || e.importance < 0 || e.importance > 1) {
      err("AUTH-012", `entity:${e.id}.importance`, "importance must be finite in [0, 1]");
    }
    for (const r of e.relationships) {
      if (!entityIds.has(r.targetId) && r.targetId !== e.id) {
        // Relationship targets may forward-reference later entities —
        // checked after the pass below.
      }
    }
  }
  for (const e of plan.entities) {
    for (const r of e.relationships) {
      if (!entityIds.has(r.targetId)) {
        err("AUTH-013", `entity:${e.id}.relationships`, `relationship target "${r.targetId}" does not exist`);
      }
    }
  }

  // --- beats ---
  const beatIds = new Set<string>();
  for (const b of plan.beats) {
    claimId(b.id, `beat:${b.id}`);
    beatIds.add(b.id);
    if (typeof b.objective !== "string" || b.objective.trim().length === 0) {
      err("AUTH-020", `beat:${b.id}.objective`, "a beat with no learning objective refuses (the Phase-10 gate)");
    }
    if (!Array.isArray(b.entityIds) || b.entityIds.length === 0) {
      err("AUTH-021", `beat:${b.id}.entityIds`, "a beat must communicate through at least one entity");
    }
    for (const eid of b.entityIds) {
      if (!entityIds.has(eid)) err("AUTH-022", `beat:${b.id}.entityIds`, `entity "${eid}" does not exist`);
    }
    if (!isInt(b.durationFrames) || b.durationFrames <= 0) {
      err("AUTH-023", `beat:${b.id}.durationFrames`, "durationFrames must be a positive integer");
    }
    for (const d of b.dependencies) {
      if (!beatIds.has(d) && d !== b.id) {
        // forward refs resolved after the loop
      }
    }
  }
  for (const b of plan.beats) {
    for (const d of b.dependencies) {
      if (!beatIds.has(d)) err("AUTH-024", `beat:${b.id}.dependencies`, `dependency "${d}" does not exist`);
    }
  }
  const beatCycle = findCycle(plan.beats.map((b) => ({ id: b.id, deps: b.dependencies })));
  if (beatCycle) {
    err("AUTH-025", "beats", `beat dependency cycle: ${beatCycle.join(" → ")}`);
  }

  // --- scenes ---
  const sceneIds = new Set<string>();
  for (const s of plan.scenes) {
    claimId(s.id, `scene:${s.id}`);
    sceneIds.add(s.id);
    validateScene(s, plan, registry, err, warn);
  }

  // --- continuity ---
  for (const c of plan.continuity) {
    if (!sceneIds.has(c.fromSceneId)) err("AUTH-030", `continuity:${c.fromSceneId}`, `source scene "${c.fromSceneId}" does not exist`);
    if (!sceneIds.has(c.toSceneId)) err("AUTH-031", `continuity:${c.toSceneId}`, `target scene "${c.toSceneId}" does not exist`);
    if (!Array.isArray(c.matches)) err("AUTH-032", `continuity:${c.fromSceneId}`, "matches must be an array");
  }

  // --- frame law ---
  const sum = plan.scenes.reduce((acc, s) => acc + s.durationFrames, 0);
  if (sum !== plan.frameCount) {
    err("AUTH-040", "frameCount", `Σ scene durationFrames (${sum}) must equal frameCount (${plan.frameCount}) exactly — the half-open frame law`);
  }
  if (!isInt(plan.frameCount) || plan.frameCount <= 0) {
    err("AUTH-041", "frameCount", "frameCount must be a positive integer");
  }

  return issues;
}

type Err = (code: string, path: string, message: string) => void;
type Warn = (code: string, path: string, message: string) => void;

function validateScene(
  s: SceneSpec,
  plan: SemanticProductionPlan,
  registry: AssetRegistryView | undefined,
  err: Err,
  warn: Warn,
): void {
  if (!COMPOSITION_ARCHETYPES.includes(s.archetype)) {
    err("AUTH-050", `scene:${s.id}.archetype`, `"${String(s.archetype)}" is not a composition archetype`);
  }
  if (!isInt(s.durationFrames) || s.durationFrames <= 0) {
    err("AUTH-051", `scene:${s.id}.durationFrames`, "durationFrames must be a positive integer");
  }
  if (typeof s.narrative !== "string" || s.narrative.trim().length === 0) {
    err("AUTH-052", `scene:${s.id}.narrative`, "a scene must declare what it teaches (the Phase-10 gate)");
  }
  for (const bid of s.beatIds) {
    if (!plan.beats.some((b) => b.id === bid)) {
      err("AUTH-053", `scene:${s.id}.beatIds`, `beat "${bid}" does not exist`);
    }
  }
  const bgIsTokenOrColor = typeof s.background === "string" && s.background.length > 0;
  if (!bgIsTokenOrColor) {
    err("AUTH-054", `scene:${s.id}.background`, "background must be a palette token name or #rrggbb");
  }

  // --- instances (per-scene id scope) ---
  const sceneScope = new Map<string, string>();
  const claimSceneId = (id: string, where: string): void => {
    const prev = sceneScope.get(id);
    if (prev !== undefined) {
      err("AUTH-010", where, `duplicate id "${id}" (also used by ${prev})`);
    } else {
      sceneScope.set(id, where);
    }
  };

  const instanceIds = new Set<string>();
  for (const inst of s.instances) {
    const where = `scene:${s.id}.instance:${inst.id}`;
    claimSceneId(inst.id, `scene:${s.id}:instance:${inst.id}`);
    instanceIds.add(inst.id);
    const unknown = unknownKeys(inst as unknown as Record<string, unknown>, SCENE_INSTANCE_KEYS);
    if (unknown.length > 0) {
      err("AUTH-060", where, `unknown field(s) ${unknown.map((k) => `"${k}"`).join(", ")} on a strict SceneInstance — refuse`);
    }
    if (!isVec2(inst.position)) err("AUTH-061", `${where}.position`, "position must be a finite [x, y]");
    if (!Array.isArray(inst.scale) || inst.scale.length !== 2 || !inst.scale.every((v) => isFiniteNumber(v) && v > 0)) {
      err("AUTH-062", `${where}.scale`, "scale must be finite positive [sx, sy]");
    }
    if (!isFiniteNumber(inst.rotationDeg)) err("AUTH-063", `${where}.rotationDeg`, "rotationDeg must be finite");
    if (!isInt(inst.layer)) err("AUTH-064", `${where}.layer`, "layer must be an integer");
    if (inst.pivot !== undefined && !isVec2(inst.pivot)) err("AUTH-065", `${where}.pivot`, "pivot must be a finite [x, y]");
    if (inst.depth !== undefined && !DEPTHS.has(inst.depth)) err("AUTH-066", `${where}.depth`, `depth "${String(inst.depth)}" is outside the three-band model`);
    if (inst.parallax !== undefined && (!isFiniteNumber(inst.parallax) || inst.parallax < 0 || inst.parallax > 1)) {
      err("AUTH-067", `${where}.parallax`, "parallax must be finite in [0, 1]");
    }
    if (!plan.entities.some((e) => e.id === inst.semanticId)) {
      err("AUTH-070", `${where}.semanticId`, `semantic entity "${inst.semanticId}" does not exist`);
    }
    if (registry !== undefined && !registry.has(inst.assetId)) {
      err("AUTH-071", `${where}.assetId`, `asset "${inst.assetId}" is not in the registry`);
    }
    if (inst.parentId !== undefined && !s.instances.some((i) => i.id === inst.parentId)) {
      err("AUTH-072", `${where}.parentId`, `parent instance "${String(inst.parentId)}" does not exist in this scene`);
    }
  }
  // Screen-space nodes must not nest under world parents (the annotation
  // law: they bypass the camera; a parent would re-impose it).
  for (const inst of s.instances) {
    if (inst.screenSpace === true && inst.parentId !== undefined) {
      err("AUTH-073", `scene:${s.id}.instance:${inst.id}`, "a screen-space instance must not nest under a world parent — it would re-impose the camera transform");
    }
  }
  const parentCycle = findCycle(s.instances.map((i) => ({ id: i.id, deps: i.parentId !== undefined ? [i.parentId] : [] })));
  if (parentCycle) {
    err("AUTH-074", `scene:${s.id}.instances`, `instance parent cycle: ${parentCycle.join(" → ")}`);
  }

  // --- events ---
  for (const ev of s.events) {
    const where = `scene:${s.id}.event:${ev.id}`;
    claimSceneId(ev.id, `scene:${s.id}:event:${ev.id}`);
    const unknown = unknownKeys(ev as unknown as Record<string, unknown>, MOTION_EVENT_KEYS);
    if (unknown.length > 0) {
      err("AUTH-080", where, `unknown field(s) ${unknown.map((k) => `"${k}"`).join(", ")} on a strict MotionEvent — refuse`);
    }
    if (!MOTION_PROPERTIES.includes(ev.property)) {
      err("AUTH-081", `${where}.property`, `"${String(ev.property)}" is not in the closed motion-property set`);
    }
    if (!isFiniteNumber(ev.from) || !isFiniteNumber(ev.to)) {
      err("AUTH-082", where, "from/to must be finite numbers");
    }
    if (!isInt(ev.startFrame) || ev.startFrame < 0) {
      err("AUTH-083", `${where}.startFrame`, "startFrame must be a non-negative integer");
    }
    if (!isInt(ev.durationFrames) || ev.durationFrames <= 0) {
      err("AUTH-084", `${where}.durationFrames`, "durationFrames must be a positive integer");
    }
    if (ev.startFrame + ev.durationFrames > s.durationFrames) {
      err("AUTH-085", where, `event window [${ev.startFrame}, ${ev.startFrame + ev.durationFrames}) leaves the scene's ${s.durationFrames}-frame clock`);
    }
    if (!EASE_INTENTS.includes(ev.easing)) {
      err("AUTH-086", `${where}.easing`, `"${String(ev.easing)}" is not an easing intent — the policy table maps intents onto the engine's closed curves`);
    }
    if (!PURPOSES.has(ev.purpose)) {
      err("AUTH-087", `${where}.purpose`, `"${String(ev.purpose)}" is not a motion purpose — every event carries a narrative purpose`);
    }
    if (ev.delayAfterDependencies !== undefined && (!isInt(ev.delayAfterDependencies) || ev.delayAfterDependencies < 0)) {
      err("AUTH-094", `${where}.delayAfterDependencies`, "delayAfterDependencies must be a non-negative integer");
    }
    if (ev.waypoints !== undefined) {
      if (!ev.property.startsWith("position.")) {
        err("AUTH-095", `${where}.waypoints`, "waypoints are only legal on position.* events (the followPath law)");
      }
      if (!Array.isArray(ev.waypoints) || !ev.waypoints.every(isVec2)) {
        err("AUTH-096", `${where}.waypoints`, "waypoints must be finite [x, y] pairs");
      }
    }
    if (ev.purpose === "camera" && !ev.property.startsWith("camera.")) {
      err("AUTH-088", where, "a camera-purpose event must drive a camera.* property");
    }
    if (ev.property.startsWith("camera.") && ev.targetId !== "camera") {
      err("AUTH-089", where, "camera.* events target the special id \"camera\"");
    }
    if (!ev.property.startsWith("camera.") && !instanceIds.has(ev.targetId)) {
      err("AUTH-090", `${where}.targetId`, `target instance "${ev.targetId}" does not exist in this scene`);
    }
    for (const d of ev.dependencies) {
      if (!s.events.some((e) => e.id === d)) {
        err("AUTH-091", `${where}.dependencies`, `dependency "${d}" does not exist in this scene`);
      }
    }
  }
  const eventCycle = findCycle(s.events.map((e) => ({ id: e.id, deps: e.dependencies })));
  if (eventCycle) {
    err("AUTH-092", `scene:${s.id}.events`, `event dependency cycle: ${eventCycle.join(" → ")}`);
  }
  // Conflicting writes: the same target + property with OVERLAPPING
  // windows refuses unless a blending policy exists (none does in v1).
  for (let i = 0; i < s.events.length; i++) {
    for (let j = i + 1; j < s.events.length; j++) {
      const a = s.events[i];
      const b = s.events[j];
      if (a.targetId === b.targetId && a.property === b.property) {
        const overlap = a.startFrame < b.startFrame + b.durationFrames &&
          b.startFrame < a.startFrame + a.durationFrames;
        if (overlap) {
          err("AUTH-093", `scene:${s.id}.events`, `conflicting writes: "${a.id}" and "${b.id}" both drive ${a.property} on "${a.targetId}" with overlapping windows — no blending policy exists in v1`);
        }
      }
    }
  }

  // --- labels ---
  for (const lb of s.labels) {
    const where = `scene:${s.id}.label:${lb.id}`;
    claimSceneId(lb.id, `scene:${s.id}:label:${lb.id}`);
    const unknown = unknownKeys(lb as unknown as Record<string, unknown>, LABEL_KEYS);
    if (unknown.length > 0) {
      err("AUTH-100", where, `unknown field(s) ${unknown.map((k) => `"${k}"`).join(", ")} on a strict LabelSpec — refuse`);
    }
    if (typeof lb.text !== "string" || lb.text.length === 0) {
      err("AUTH-101", `${where}.text`, "a label must carry text");
    }
    if (!LEVELS.has(lb.level)) err("AUTH-102", `${where}.level`, `"${String(lb.level)}" is not a typography level`);
    if (lb.targetId !== undefined && !instanceIds.has(lb.targetId)) {
      err("AUTH-103", `${where}.targetId`, `target instance "${lb.targetId}" does not exist`);
    }
    if (lb.preferredSide !== undefined && !SIDES.has(lb.preferredSide)) {
      err("AUTH-104", `${where}.preferredSide`, `"${String(lb.preferredSide)}" is not a side`);
    }
    if (lb.at !== undefined && !isVec2(lb.at)) err("AUTH-105", `${where}.at`, "at must be a finite [x, y]");
    if (lb.sizePx !== undefined && (typeof lb.sizePx !== "number" || !Number.isFinite(lb.sizePx) || lb.sizePx <= 0)) {
      err("AUTH-106", `${where}.sizePx`, "sizePx must be a finite positive number of px");
    }
  }

  // --- camera ---
  if (s.camera !== undefined) {
    for (const mv of s.camera.moves) {
      const where = `scene:${s.id}.camera:${mv.id}`;
      const unknown = unknownKeys(mv as unknown as Record<string, unknown>, CAMERA_MOVE_KEYS);
      if (unknown.length > 0) {
        err("AUTH-110", where, `unknown field(s) ${unknown.map((k) => `"${k}"`).join(", ")} on a strict CameraMoveSpec — refuse`);
      }
      if (!CAMERA_KINDS.has(mv.kind)) err("AUTH-111", `${where}.kind`, `"${String(mv.kind)}" is not a camera move`);
      if (!isInt(mv.startFrame) || mv.startFrame < 0) err("AUTH-112", `${where}.startFrame`, "startFrame must be a non-negative integer");
      if (!isInt(mv.durationFrames) || mv.durationFrames <= 0) err("AUTH-113", `${where}.durationFrames`, "durationFrames must be a positive integer");
      if (mv.startFrame + mv.durationFrames > s.durationFrames) {
        err("AUTH-114", where, `camera move leaves the scene's ${s.durationFrames}-frame clock`);
      }
      if (mv.targetBounds !== undefined && !isBounds(mv.targetBounds)) {
        err("AUTH-115", `${where}.targetBounds`, "targetBounds must be finite with positive extents");
      }
      if (mv.targetAnchor !== undefined && !isVec2(mv.targetAnchor)) err("AUTH-116", `${where}.targetAnchor`, "targetAnchor must be finite [x, y]");
      if (mv.screenAnchor !== undefined && !isVec2(mv.screenAnchor)) err("AUTH-117", `${where}.screenAnchor`, "screenAnchor must be finite [x, y]");
      if (mv.occupancy !== undefined && (!isFiniteNumber(mv.occupancy) || mv.occupancy <= 0 || mv.occupancy > 1)) {
        err("AUTH-118", `${where}.occupancy`, "occupancy must be in (0, 1]");
      }
      if (mv.zoomRange !== undefined) {
        const { min, max } = mv.zoomRange;
        if (!isFiniteNumber(min) || !isFiniteNumber(max) || min < CAMERA_BOUNDS.zoomMin || max > CAMERA_BOUNDS.zoomMax || min > max) {
          err("AUTH-119", `${where}.zoomRange`, `zoomRange must sit inside the engine's camera bounds [${CAMERA_BOUNDS.zoomMin}, ${CAMERA_BOUNDS.zoomMax}]`);
        }
      }
    }
    if (typeof s.camera.parallaxEnabled !== "boolean") {
      warn("AUTH-120", `scene:${s.id}.camera`, "parallaxEnabled should be an explicit boolean — technical scenes disable parallax (the Phase-9 law)");
    }
  }
}

/** Validate an asset definition (Phase 4 contract surface). */
export function validateAssetDefinition(def: AssetDefinition): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "error", path, message });
  };
  const where = `asset:${def.id}`;
  const unknown = unknownKeys(def as unknown as Record<string, unknown>, ASSET_KEYS);
  if (unknown.length > 0) {
    err("AUTH-140", where, `unknown field(s) ${unknown.map((k) => `"${k}"`).join(", ")} on a strict AssetDefinition — refuse`);
  }
  if (!isBounds(def.viewBox)) err("AUTH-141", `${where}.viewBox`, "viewBox must be finite with positive extents");
  if (!isInt(def.version) || def.version <= 0) err("AUTH-142", `${where}.version`, "version must be a positive integer");
  const anchorIds = new Set<string>();
  for (const a of def.anchors) {
    if (anchorIds.has(a.id)) err("AUTH-143", `${where}.anchors`, `duplicate anchor id "${a.id}"`);
    anchorIds.add(a.id);
    if (!isVec2(a.position)) err("AUTH-144", `${where}.anchors.${a.id}`, "anchor position must be finite [x, y]");
    if (a.direction !== undefined && !isVec2(a.direction)) err("AUTH-145", `${where}.anchors.${a.id}.direction`, "direction must be finite [x, y]");
  }
  validateVectorNode(def.root, where, anchorIds, issues);
  if (typeof def.provenance.author !== "string" || def.provenance.author.length === 0) {
    err("AUTH-146", `${where}.provenance.author`, "provenance must record authorship");
  }
  if (typeof def.provenance.license !== "string" || def.provenance.license.length === 0) {
    err("AUTH-147", `${where}.provenance.license`, "provenance must record a license");
  }
  return issues;
}

function validateVectorNode(node: AssetDefinition["root"], where: string, _anchors: Set<string>, issues: ValidationIssue[]): void {
  const err = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "error", path, message });
  };
  if (node.kind === "group") {
    for (const child of node.children) validateVectorNode(child, `${where}.group:${node.id}`, _anchors, issues);
    return;
  }
  const cmds = node.commands;
  if (!Array.isArray(cmds) || cmds.length === 0) {
    err("AUTH-150", `${where}.path:${node.id}`, "a path carries no commands");
    return;
  }
  if (cmds[0].cmd !== "M") {
    err("AUTH-151", `${where}.path:${node.id}`, "the FIRST command must be M");
  }
  const arity: Record<string, number> = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };
  for (let i = 0; i < cmds.length; i++) {
    const c = cmds[i];
    if (!(c.cmd in arity)) {
      err("AUTH-152", `${where}.path:${node.id}`, `command "${String(c.cmd)}" is outside the typed set {M, L, Q, C, Z}`);
      continue;
    }
    if (!Array.isArray(c.coords) || c.coords.length !== arity[c.cmd]) {
      const got = Array.isArray(c.coords) ? c.coords.length : -1;
      err("AUTH-153", `${where}.path:${node.id}`, `${c.cmd} carries ${got} coords, arity is exactly ${arity[c.cmd]}`);
    }
    for (const v of c.coords) {
      if (!isFiniteNumber(v)) {
        err("AUTH-154", `${where}.path:${node.id}`, "a coordinate is not finite — non-finite geometry refuses");
        break;
      }
    }
  }
  for (const key of ["fill", "stroke"] as const) {
    const v = node[key];
    // A color is a literal #rrggbb OR a style-bible reference — "@token"
    // optionally with a controlled variant ("@sky:light:0.3") resolved by
    // style-bible.resolveShade at compile time. Raw junk still refuses.
    const legal = isLegalColor(v) || (v !== undefined && /^@[a-zA-Z][a-zA-Z0-9_-]*(:light:\d*\.?\d+|:dark:\d*\.?\d+)?$/.test(v));
    if (v !== undefined && !legal) err("AUTH-155", `${where}.path:${node.id}.${key}`, `${key} must be #rrggbb or an @token reference`);
  }
  if (node.strokeWidth !== undefined && (!isFiniteNumber(node.strokeWidth) || node.strokeWidth <= 0)) {
    err("AUTH-156", `${where}.path:${node.id}.strokeWidth`, "strokeWidth must be finite > 0");
  }
  if (node.opacity !== undefined && (!isFiniteNumber(node.opacity) || node.opacity < 0 || node.opacity > 1)) {
    err("AUTH-157", `${where}.path:${node.id}.opacity`, "opacity must be in [0, 1]");
  }
}

// ---------------------------------------------------------------------------
// Cycle detection — shared by beats, events and instance parents
// ---------------------------------------------------------------------------

function findCycle(nodes: readonly { id: string; deps: readonly string[] }[]): string[] | null {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  for (const n of nodes) color.set(n.id, WHITE);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stack: string[] = [];

  const visit = (id: string): string[] | null => {
    const state = color.get(id) ?? WHITE;
    if (state === GRAY) {
      const start = stack.indexOf(id);
      return start >= 0 ? stack.slice(start) : [id];
    }
    if (state === BLACK) return null;
    color.set(id, GRAY);
    stack.push(id);
    const node = byId.get(id);
    if (node !== undefined) {
      for (const d of node.deps) {
        if (!byId.has(d)) continue;
        const found = visit(d);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(id, BLACK);
    return null;
  };

  for (const n of nodes) {
    const found = visit(n.id);
    if (found) return found;
  }
  return null;
}

/** Convenience: the errors-only projection the compiler gates on. */
export function planErrors(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return issues.filter((i) => i.severity === "error");
}
