// scene-recipes.ts — the SCENE RECIPE COMPOSITION LAYER (the quality
// programme's Phase 3: "complete templates that place semantic groups in
// one operation — the process-lane template, the stakeholder map, the
// timeline").
//
// The engine's compound lane already expands ONE registered system at a
// time (compounds.ts) and the semantic layer describes what a cluster
// MEANS (semantic-groups.ts). What the authoring layer lacked is the
// TEMPLATE: one op that lands a whole board composition — several clusters
// of primitives and compounds at declared offsets — and stamps the
// director's metadata as it lands, so a VideoScribe-class author starts
// from a shaped board instead of an empty one.
//
// THE ONE-OP LAW: applySceneRecipe is a PURE scene transform — placements
// + semanticGroups in, nothing else touched, the input never mutated.
// The steps land in the recipe's array order (the draw order), every
// identity rides the derive laws (derivePlacementId for primitives,
// deriveCompoundInstanceId for compounds — the instance namespace), and
// the semantic stamps are judged by the SAME shape reader the validator
// uses (one parse, never a second).
//
// THE CLUSTER LAW: every step names its cluster; the recipe stamps one
// semanticGroups entry per cluster whose members are EXACTLY the
// placements the recipe landed for it (in draw order). A cluster built
// ENTIRELY from one compound expansion binds that instance (compoundGroup
// — one truth, not two rosters); a cluster mixing primitives with
// compound parts stays unbound (the binding would be a lie).
//
// THE DEAD-END LAW: every step must name a REGISTERED asset or compound —
// assertSceneRecipeRegistry is the mechanical gate the catalog manifest
// rides (a ghost step refuses the manifest, exactly like a ghost compound
// part).
//
// Laws (pinned by scripts/test-whiteboard-scene-recipes.mts):
//   · PURE — scene in, scene out; never mutates; deterministic.
//   · FAIL-CLOSED — an unknown recipe, a key collision, a budget burst,
//     or a stamp that fails the shape reader refuses (null), never a
//     silently half-applied board.
//   · DERIVE — compound expansions mint the instance namespace (first =
//     bare id, repeats = -2/-3); repeated primitives derive distinct
//     keys automatically; explicit placementIds win and must be free.
//   · CHARSET — every cluster id rides validWhiteboardId.
//   · READABLE — the applier's refusals carry a STRUCTURED reason when the
//     caller asks (the optional diag collector — the product route's
//     readable-refusal law, pinned by
//     scripts/test-whiteboard-scene-recipe-route.mts's agreement battery:
//     diagnose non-null ⟺ apply null, same inputs, same order).
import {
  deriveCompoundInstanceId,
  expandCompound,
  WB_COMPOUND_INDEX,
  type CompoundOrigin,
} from "./compounds";
import {
  derivePlacementId,
  placementKey,
  validWhiteboardId,
  WB_BUDGETS,
  type WhiteboardAssetPlacement,
  type WhiteboardScene,
} from "./storyboard";
import {
  validateSemanticGroupsShape,
  type SemanticImportance,
  type SemanticRole,
  type WhiteboardSemanticGroupMeta,
} from "./semantic-groups";

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

/** One recipe step: a PRIMITIVE asset or a COMPOUND expansion, landed at
 *  an offset from the recipe's origin, joined to one cluster. */
export interface WhiteboardSceneRecipeStep {
  /** The primitive asset id (exactly one of assetId/compoundId). */
  assetId?: string;
  /** The compound id — expands through the instance namespace. */
  compoundId?: string;
  /** The offset from the recipe origin (scene units, scaled). */
  dx?: number;
  dy?: number;
  scale?: number;
  /** The primitive's explicit placement key (wins over the derive law;
   *  must be free — a collision refuses). Compound steps derive their
   *  part keys from the instance id (never explicit). */
  placementId?: string;
  /** The cluster this step joins (the semantic stamp's key). The FIRST
   *  step of a cluster declares its metadata (role/importance/label/beat);
   *  later steps may name just the id — they join the existing
   *  declaration. */
  group: {
    id: string;
    role: SemanticRole;
    /** The cluster's priority (declared on the FIRST step of the cluster;
     *  later steps inherit). */
    importance?: SemanticImportance;
    /** The director's display name ("The stakeholders"). */
    label?: string;
    /** The narration beat this cluster lands on. */
    beatId?: string;
  };
}

/** One board template: the declared composition + its footprint. */
export interface WhiteboardSceneRecipeSpec {
  id: string;
  /** The editor's display name. */
  label: string;
  /** What the template choreographs (the picker's honest description). */
  intent: string;
  /** The steps, in DRAW ORDER. */
  steps: WhiteboardSceneRecipeStep[];
  /** The declared footprint at scale 1 (the editor's box — declared, not
   *  derived: the honest number). */
  footprint: { w: number; h: number };
}

export const SCENE_RECIPE_IDS = [
  "stakeholder-map",
  "process-lane",
  "journey-board",
  "comparison-split",
  "timeline-milestones",
  "farm-system-board",
  "instruction-board",
  "cycle-board",
  "transport-board",
] as const;
export type WhiteboardSceneRecipeId = (typeof SCENE_RECIPE_IDS)[number];

export const SCENE_RECIPES: Readonly<Record<WhiteboardSceneRecipeId, WhiteboardSceneRecipeSpec>> = {
  "stakeholder-map": {
    id: "stakeholder-map",
    label: "Stakeholder map",
    intent: "The community boards as one ecosystem: figures, a handshake, a voice and an avatar — every cluster named for the camera.",
    steps: [
      { assetId: "char-explain", dx: -280, dy: -60, scale: 1.0, group: { id: "stakeholders", role: "stakeholder", importance: "primary", label: "Stakeholders" } },
      { assetId: "char-think", dx: 260, dy: -80, scale: 0.95, group: { id: "stakeholders", role: "stakeholder" } },
      { assetId: "handshake-arms", dx: 0, dy: 110, scale: 1.1, group: { id: "stakeholders", role: "stakeholder" } },
      { assetId: "fx-speech-bubble", dx: -140, dy: -210, scale: 0.9, group: { id: "voices", role: "annotation", importance: "secondary", label: "Voices" } },
      { assetId: "medallion-avatar", dx: 130, dy: 10, scale: 0.7, group: { id: "stakeholders", role: "stakeholder" } },
      { assetId: "ground-line", dx: 0, dy: 240, scale: 1.2, group: { id: "stage", role: "decoration", importance: "detail" } },
    ],
    footprint: { w: 820, h: 560 },
  },
  "process-lane": {
    id: "process-lane",
    label: "Process lane",
    intent: "The how-it-works board: steps land in reading order with the flow arrows and the timing mark.",
    steps: [
      { assetId: "flow-steps", dx: 0, dy: 0, scale: 1.2, group: { id: "process", role: "process", importance: "primary", label: "Process" } },
      { assetId: "arrow-curve", dx: 420, dy: -140, scale: 0.9, group: { id: "process", role: "process" } },
      { assetId: "dashed-box", dx: -380, dy: -160, scale: 0.9, group: { id: "inputs", role: "annotation", importance: "secondary", label: "Inputs" } },
      { assetId: "clock", dx: 430, dy: 260, scale: 0.8, group: { id: "schedule", role: "process", importance: "detail", beatId: "timeline" } },
    ],
    footprint: { w: 900, h: 480 },
  },
  "journey-board": {
    id: "journey-board",
    label: "Journey board",
    intent: "The journey boards as one map: the route, the pins, the compass and the traveller.",
    steps: [
      { assetId: "map-scroll", dx: 0, dy: 0, scale: 1.4, group: { id: "map", role: "map", importance: "primary", label: "The route" } },
      { assetId: "pushpin-mark", dx: -180, dy: -120, scale: 0.8, group: { id: "map", role: "map" } },
      { assetId: "compass", dx: 340, dy: -160, scale: 0.8, group: { id: "map", role: "map" } },
      { assetId: "char-walk", dx: -340, dy: 160, scale: 1.0, group: { id: "traveller", role: "stakeholder", importance: "secondary", label: "The traveller" } },
      { assetId: "road-sign", dx: 340, dy: 140, scale: 0.8, group: { id: "milestones", role: "annotation", importance: "secondary", beatId: "milestone", label: "Destination" } },
    ],
    footprint: { w: 860, h: 560 },
  },
  "comparison-split": {
    id: "comparison-split",
    label: "Comparison split",
    intent: "The two sides board together: this against that, each side boxed and labelled.",
    steps: [
      { assetId: "dashed-box", dx: -300, dy: -60, scale: 1.3, group: { id: "side-a", role: "annotation", importance: "primary", label: "Before" } },
      { assetId: "dashed-box", dx: 300, dy: -60, scale: 1.3, placementId: "dashed-box-after", group: { id: "side-b", role: "annotation", importance: "primary", label: "After" } },
      { assetId: "arrow-curve", dx: 0, dy: -60, scale: 0.9, group: { id: "bridge", role: "annotation", importance: "secondary", label: "The change" } },
      { assetId: "check-badge", dx: 300, dy: -220, scale: 0.8, group: { id: "side-b", role: "annotation" } },
    ],
    footprint: { w: 900, h: 420 },
  },
  "timeline-milestones": {
    id: "timeline-milestones",
    label: "Timeline milestones",
    intent: "The when board: the calendar, the milestones and the rising chart on one clock.",
    steps: [
      { assetId: "arrow-curve", dx: 0, dy: 60, scale: 1.6, group: { id: "timeline", role: "process", importance: "primary", beatId: "timeline", label: "The road" } },
      { assetId: "medal-prize", dx: -320, dy: -80, scale: 0.8, group: { id: "timeline", role: "process", beatId: "milestone", label: "Milestone" } },
      { assetId: "calendar-page", dx: 0, dy: -220, scale: 0.9, group: { id: "schedule", role: "data", importance: "secondary", beatId: "timeline" } },
      { assetId: "chart-line-up", dx: 360, dy: -40, scale: 0.9, group: { id: "results", role: "data", importance: "secondary", label: "Results" } },
    ],
    footprint: { w: 820, h: 480 },
  },
  "farm-system-board": {
    id: "farm-system-board",
    label: "Farm system board",
    intent: "The whole-farm composition boards as ONE compound system, with the stage and the yield chart around it — the recipe lane's compound expansion path.",
    steps: [
      { compoundId: "smart-farm-system", dx: 0, dy: -40, scale: 1.1, group: { id: "farm", role: "system", importance: "primary", beatId: "system", label: "The farm system" } },
      { assetId: "ground-line", dx: 0, dy: 260, scale: 1.3, group: { id: "farm", role: "decoration", importance: "detail" } },
      { assetId: "chart-line-up", dx: 420, dy: -220, scale: 0.9, group: { id: "results", role: "data", importance: "secondary", label: "Yield" } },
    ],
    footprint: { w: 980, h: 620 },
  },
  "instruction-board": {
    id: "instruction-board",
    label: "Instruction board",
    intent: "The lesson boards as one teaching scene: the board, the teacher, the idea and the callout.",
    steps: [
      { assetId: "blackboard-wb", dx: 0, dy: -40, scale: 1.3, group: { id: "board", role: "process", importance: "primary", label: "The lesson" } },
      { assetId: "char-present", dx: -320, dy: 120, scale: 1.0, group: { id: "teacher", role: "stakeholder", importance: "secondary", label: "Teacher" } },
      { assetId: "lightbulb", dx: 340, dy: -220, scale: 0.9, group: { id: "idea", role: "annotation", importance: "secondary", beatId: "idea", label: "The idea" } },
      { assetId: "fx-speech-bubble", dx: 300, dy: 60, scale: 0.8, group: { id: "voices", role: "annotation", importance: "detail" } },
    ],
    footprint: { w: 880, h: 520 },
  },
  "cycle-board": {
    id: "cycle-board",
    label: "Cycle board",
    intent: "The cycle boards as one loop: the recycle arrows with the water and growth stages around them.",
    steps: [
      { assetId: "recycle-arrows", dx: 0, dy: 0, scale: 1.2, group: { id: "cycle", role: "process", importance: "primary", label: "The cycle" } },
      { assetId: "droplet", dx: -320, dy: -160, scale: 0.8, group: { id: "cycle", role: "process" } },
      { assetId: "sprout", dx: 320, dy: -140, scale: 0.8, group: { id: "cycle", role: "process" } },
      { assetId: "sun-nature", dx: 0, dy: -280, scale: 0.8, group: { id: "cycle", role: "process", beatId: "cycle" } },
      { assetId: "water-can", dx: -300, dy: 160, scale: 0.9, group: { id: "cycle", role: "process" } },
    ],
    footprint: { w: 860, h: 560 },
  },
  "transport-board": {
    // S-PAK-5's product entry (the productization milestone's C2): the
    // reference-style infographic as ONE recipe — the compound lands the
    // route/vehicle/stakeholders/site/milestone/outcome clusters, and the
    // process boxes + the caution mark frame them below and above. The
    // compound cluster rides the compound-instance law; the primitive
    // boxes derive distinct keys (pb repeats), the two explicit keys must
    // be free.
    id: "transport-board",
    label: "Transport system board",
    intent: "The reference infographic in one op: the route, the train, the crew, the site work, the milestone and the outcome chart as one system, framed by the three process stages and the caution mark.",
    steps: [
      { compoundId: "transport-infrastructure-system", dx: 0, dy: -40, scale: 1.05, group: { id: "transport", role: "system", importance: "primary", beatId: "system", label: "The transport system" } },
      { assetId: "process-box", dx: -430, dy: 250, scale: 0.85, group: { id: "stages", role: "process", importance: "secondary", label: "The stages" } },
      { assetId: "process-box", dx: 0, dy: 265, scale: 0.85, placementId: "process-box-mid", group: { id: "stages", role: "process" } },
      { assetId: "process-box", dx: 430, dy: 250, scale: 0.85, placementId: "process-box-end", group: { id: "stages", role: "process" } },
      { assetId: "warning-triangle", dx: -430, dy: -260, scale: 0.6, group: { id: "risks", role: "annotation", importance: "detail", label: "The risks" } },
    ],
    footprint: { w: 1020, h: 660 },
  },
};

// ---------------------------------------------------------------------------
// The dead-end gate (the manifest's own law)
// ---------------------------------------------------------------------------

/** Assert every step of every recipe names a REGISTERED asset or compound
 *  and every cluster id rides the charset — the catalog manifest rides
 *  this gate (a ghost step refuses the manifest build, fail-closed, the
 *  same law assertCompoundRegistry pins for compounds). The id sets come
 *  INJECTED (this module stays leaf-pure — assets.ts's registry is the
 *  caller's seam, never an import cycle). */
export function assertSceneRecipeRegistry(
  recipes: readonly WhiteboardSceneRecipeSpec[] = Object.values(SCENE_RECIPES),
  ids: { assetIds: ReadonlySet<string>; compoundIds: ReadonlySet<string> }
): void {
  for (const recipe of recipes) {
    if (!validWhiteboardId(recipe.id)) {
      throw new Error(`scene recipe id "${recipe.id}" violates the id charset (namespace separators --/:: and exotic characters are forbidden)`);
    }
    if (!Number.isFinite(recipe.footprint.w) || recipe.footprint.w <= 0 || !Number.isFinite(recipe.footprint.h) || recipe.footprint.h <= 0) {
      throw new Error(`scene recipe "${recipe.id}" carries a junk footprint (w and h must be positive finite numbers)`);
    }
    if (recipe.steps.length === 0) {
      throw new Error(`scene recipe "${recipe.id}" carries no steps (a template that lands nothing is a lie)`);
    }
    for (const step of recipe.steps) {
      const assetId = typeof step.assetId === "string" && step.assetId ? step.assetId : null;
      const compoundId = typeof step.compoundId === "string" && step.compoundId ? step.compoundId : null;
      if ((assetId !== null) === (compoundId !== null)) {
        throw new Error(`scene recipe "${recipe.id}" has a step naming ${assetId !== null ? "BOTH" : "NEITHER"} assetId/compoundId (exactly one)`);
      }
      if (assetId !== null && !ids.assetIds.has(assetId)) {
        throw new Error(`scene recipe "${recipe.id}" names asset "${assetId}", which the registry does not carry (the dead-end law)`);
      }
      if (compoundId !== null && !ids.compoundIds.has(compoundId)) {
        throw new Error(`scene recipe "${recipe.id}" names compound "${compoundId}", which the registry does not carry (the dead-end law)`);
      }
      if (!validWhiteboardId(step.group.id)) {
        throw new Error(`scene recipe "${recipe.id}" cluster id "${step.group.id}" violates the id charset`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The applier — one op, the whole board
// ---------------------------------------------------------------------------

export interface SceneRecipeApplyResult {
  /** The new scene (placements + semanticGroups stamped; nothing else). */
  scene: WhiteboardScene;
  /** The derived placement keys in DRAW order (the selection hand-back). */
  addedKeys: string[];
  /** The cluster ids the recipe stamped (first-appearance order). */
  clusterKeys: string[];
  /** The compound instance ids the recipe minted (expansion order). */
  instanceIds: string[];
}

// ---------------------------------------------------------------------------
// THE READABLE REFUSAL — the applier's null verdicts, structured.
// ---------------------------------------------------------------------------

/** WHY applySceneRecipe refused. The codes are the product contract (the
 *  route maps them onto statuses; the picker shows them verbatim): an
 *  unknown recipe, a junk origin, a registry-shaped recipe that no longer
 *  passes the shape gate, a budget burst, a placement-key collision, and
 *  a semantic stamp the shape reader refused. The engine is the ONE
 *  writer of these verdicts — the route never re-derives them. */
export type SceneRecipeRefusal =
  | { code: "unknown-recipe"; recipeId: string; detail: string }
  | { code: "junk-origin"; recipeId: string; detail: string }
  | { code: "malformed-recipe"; recipeId: string; detail: string }
  | {
      code: "over-budget";
      recipeId: string;
      detail: string;
      current: number;
      adding: number;
      budget: number;
    }
  | { code: "placement-collision"; recipeId: string; detail: string; key: string }
  | { code: "semantic-stamp-refused"; recipeId: string; detail: string; errors: string[] };

/** The optional diagnostic collector (the agreement law's seam — callers
 *  that never pass it see the exact pre-diagnostic behavior, byte-identical
 *  laws, the additive contract). */
export interface SceneRecipeDiag {
  refusals: SceneRecipeRefusal[];
}

/** The mechanical core (the registry wrapper's own seam — the battery
 *  drives SYNTHETIC specs through it to pin the laws the shipped recipes
 *  don't exercise). Same laws, same fail-closed refusals. The origin is
 *  TOLERANT: scale defaults to 1 and rotateDeg to 0 (the editor passes
 *  {x, y} constantly — a full CompoundOrigin is welcome, a partial one is
 *  not a defect). PURE. */
export function applyRecipeSpec(
  scene: WhiteboardScene,
  spec: WhiteboardSceneRecipeSpec,
  origin: { x: number; y: number; scale?: number; rotateDeg?: number },
  opts?: { baseOrder?: number },
  diag?: SceneRecipeDiag
): SceneRecipeApplyResult | null {
  const refuse = (r: SceneRecipeRefusal): null => {
    if (diag) diag.refusals.push(r);
    return null;
  };
  // The shape gate: steps non-empty, every step names exactly one of
  // assetId/compoundId, cluster ids charset-legal.
  if (spec.steps.length === 0) {
    return refuse({ code: "malformed-recipe", recipeId: spec.id, detail: "the recipe carries no steps" });
  }
  const effOrigin: CompoundOrigin = {
    x: origin.x,
    y: origin.y,
    scale: origin.scale ?? 1,
    rotateDeg: origin.rotateDeg ?? 0,
  };
  if (!Number.isFinite(effOrigin.x) || !Number.isFinite(effOrigin.y) || !(effOrigin.scale > 0) || !Number.isFinite(effOrigin.scale) || !Number.isFinite(effOrigin.rotateDeg)) {
    return refuse({
      code: "junk-origin",
      recipeId: spec.id,
      detail: "origin x/y must be finite, scale must be a positive finite number, rotateDeg must be finite",
    });
  }
  for (const step of spec.steps) {
    const assetId = typeof step.assetId === "string" && step.assetId ? step.assetId : null;
    const compoundId = typeof step.compoundId === "string" && step.compoundId ? step.compoundId : null;
    if ((assetId !== null) === (compoundId !== null)) {
      return refuse({
        code: "malformed-recipe",
        recipeId: spec.id,
        detail: `a step names ${assetId !== null ? "BOTH assetId and compoundId" : "NEITHER assetId nor compoundId"} (exactly one)`,
      });
    }
    if (!validWhiteboardId(step.group.id)) {
      return refuse({ code: "malformed-recipe", recipeId: spec.id, detail: `cluster id "${step.group.id}" violates the id charset` });
    }
    if (step.placementId !== undefined && !validWhiteboardId(step.placementId)) {
      return refuse({ code: "malformed-recipe", recipeId: spec.id, detail: `explicit placementId "${step.placementId}" violates the id charset` });
    }
  }

  // THE BUDGET LAW: the whole board lands or nothing does (a half-applied
  // template is worse than a refused one — the caller shows why).
  let addedCount = 0;
  for (const step of spec.steps) {
    if (typeof step.assetId === "string" && step.assetId) addedCount += 1;
    else {
      const compoundSpec = WB_COMPOUND_INDEX.get(step.compoundId ?? "");
      if (compoundSpec === undefined) {
        return refuse({
          code: "malformed-recipe",
          recipeId: spec.id,
          detail: `the step names compound "${step.compoundId ?? ""}", which the registry does not carry`,
        });
      }
      addedCount += compoundSpec.parts.length;
    }
  }
  if (scene.placements.length + addedCount > WB_BUDGETS.placementsPerScene) {
    return refuse({
      code: "over-budget",
      recipeId: spec.id,
      detail: `applying "${spec.id}" would land ${addedCount} more placements on a scene already carrying ${scene.placements.length} — the ${WB_BUDGETS.placementsPerScene}-placement scene budget refuses (the whole board lands or nothing does)`,
      current: scene.placements.length,
      adding: addedCount,
      budget: WB_BUDGETS.placementsPerScene,
    });
  }

  const baseOrder = opts?.baseOrder ?? scene.placements.length;
  const placements: WhiteboardAssetPlacement[] = [];
  const addedKeys: string[] = [];
  const instanceIds: string[] = [];
  // The cluster collector: first-appearance order, members in draw order.
  const clusters = new Map<
    string,
    {
      role: SemanticRole;
      importance: SemanticImportance;
      members: string[];
      label?: string;
      beatId?: string;
      compoundInstance?: string;
      mixed: boolean;
    }
  >();
  let cursor = 0;

  const joinCluster = (
    group: WhiteboardSceneRecipeStep["group"],
    memberKeys: string[],
    compoundInstance: string | undefined
  ): void => {
    const existing = clusters.get(group.id);
    if (existing === undefined) {
      clusters.set(group.id, {
        role: group.role,
        // The FIRST declaration owns the metadata (the shape reader
        // requires importance — a join-only step inherits it here).
        importance: group.importance ?? "detail",
        members: [...memberKeys],
        ...(group.label !== undefined ? { label: group.label } : {}),
        ...(group.beatId !== undefined ? { beatId: group.beatId } : {}),
        ...(compoundInstance !== undefined ? { compoundInstance } : {}),
        mixed: compoundInstance === undefined,
      });
      return;
    }
    existing.members.push(...memberKeys);
    if (compoundInstance === undefined || (existing.compoundInstance !== undefined && existing.compoundInstance !== compoundInstance)) {
      existing.mixed = true;
    }
  };

  for (const step of spec.steps) {
    const stepOrigin: CompoundOrigin = {
      x: effOrigin.x + (step.dx ?? 0) * effOrigin.scale,
      y: effOrigin.y + (step.dy ?? 0) * effOrigin.scale,
      scale: effOrigin.scale * (step.scale ?? 1),
      rotateDeg: effOrigin.rotateDeg,
    };
    if (typeof step.assetId === "string" && step.assetId) {
      // THE PRIMITIVE LAW: the explicit placementId wins (must be free);
      // otherwise the derive law speaks — undefined means the asset is
      // placed ZERO times, so the BARE assetId IS the derived key (the
      // legacy-compatible single placement); a repeat mints the next -N.
      const working = { placements: [...scene.placements, ...placements] };
      const key = step.placementId ?? derivePlacementId(working, step.assetId) ?? step.assetId;
      const workingKeys = new Set([...scene.placements, ...placements].map(placementKey));
      if (workingKeys.has(key)) {
        // a collision refuses (fail-closed) — named, for the editor
        return refuse({
          code: "placement-collision",
          recipeId: spec.id,
          detail: `the recipe's placement key "${key}" is already on this board (explicit placementIds must be free; derived keys must be fresh)`,
          key,
        });
      }
      placements.push({
        assetId: step.assetId,
        placement: {
          x: Math.round(stepOrigin.x),
          y: Math.round(stepOrigin.y),
          scale: Math.round(stepOrigin.scale * 100) / 100,
          rotateDeg: stepOrigin.rotateDeg,
        },
        // THE ADDRESSING LAW: the derived key lands ON the placement —
        // an explicit placementId whenever the key differs from the bare
        // assetId (the same Phase B addressing law the events speak; a
        // derived -2 that never landed would collide with the first
        // instance on the next derive).
        ...(key !== step.assetId ? { placementId: key } : {}),
        order: baseOrder + cursor,
      });
      addedKeys.push(key);
      joinCluster(step.group, [key], undefined);
      cursor += 1;
    } else {
      // THE COMPOUND LAW: the instance namespace (first = bare id, repeats
      // = -2/-3 off the derive law), the parts land in the spec's draw
      // order, every part carries the instance mark (the group law judges
      // them against the registry).
      const compoundSpec = WB_COMPOUND_INDEX.get(step.compoundId ?? "");
      if (compoundSpec === undefined) {
        return refuse({
          code: "malformed-recipe",
          recipeId: spec.id,
          detail: `the step names compound "${step.compoundId ?? ""}", which the registry does not carry`,
        });
      }
      const working = { placements: [...scene.placements, ...placements] };
      const instanceId = deriveCompoundInstanceId(working, compoundSpec);
      const parts = expandCompound(compoundSpec, stepOrigin, baseOrder + cursor, instanceId);
      placements.push(...parts.map((p) => ({
        assetId: p.assetId,
        placementId: p.placementId,
        groupId: p.groupId,
        placement: p.placement,
        order: p.order,
      })));
      addedKeys.push(...parts.map((p) => p.placementId));
      instanceIds.push(instanceId);
      joinCluster(step.group, parts.map((p) => p.placementId), instanceId);
      cursor += parts.length;
    }
  }

  // THE STAMP: one semanticGroups entry per cluster, judged by the SAME
  // shape reader the validator rides (one parse — a junk stamp refuses
  // the whole op, fail-closed).
  const allKeys = new Set([...scene.placements, ...placements].map(placementKey));
  const groupMembers = new Map<string, string[]>();
  for (const pl of [...scene.placements, ...placements]) {
    if (pl.groupId === undefined) continue;
    const list = groupMembers.get(pl.groupId) ?? [];
    list.push(placementKey(pl));
    groupMembers.set(pl.groupId, list);
  }
  const semanticGroups: Record<string, WhiteboardSemanticGroupMeta> = { ...(scene.semanticGroups ?? {}) };
  for (const [key, cluster] of clusters) {
    const meta: WhiteboardSemanticGroupMeta = {
      role: cluster.role,
      importance: cluster.importance,
      members: [...cluster.members],
      ...( !cluster.mixed && cluster.compoundInstance !== undefined ? { compoundGroup: cluster.compoundInstance } : {}),
      ...(cluster.label !== undefined ? { label: cluster.label } : {}),
      ...(cluster.beatId !== undefined ? { beatId: cluster.beatId } : {}),
    };
    const verdict = validateSemanticGroupsShape({ [key]: meta }, { placementKeys: allKeys, groupMembers });
    if (verdict.errors.length > 0) {
      return refuse({
        code: "semantic-stamp-refused",
        recipeId: spec.id,
        detail: `the cluster "${key}"'s semantic stamp failed the shape reader`,
        errors: verdict.errors,
      });
    }
    semanticGroups[key] = meta;
  }

  // The house renumber law: the scene's draw order stays dense 0..n-1.
  const renumbered = [...scene.placements, ...placements].map((pl, i) => ({ ...pl, order: i }));
  return {
    scene: {
      ...scene,
      placements: renumbered,
      semanticGroups,
    },
    addedKeys,
    clusterKeys: [...clusters.keys()],
    instanceIds,
  };
}

/** The registry wrapper: the one op a designer reaches for. An unknown
 *  recipe refuses (null — the closed vocabulary). The origin rides the
 *  same tolerant defaults as the core (scale 1, rotate 0). PURE +
 *  deterministic. */
export function applySceneRecipe(
  scene: WhiteboardScene,
  recipeId: string,
  origin: { x: number; y: number; scale?: number; rotateDeg?: number },
  opts?: { baseOrder?: number },
  diag?: SceneRecipeDiag
): SceneRecipeApplyResult | null {
  const spec = (SCENE_RECIPES as Readonly<Record<string, WhiteboardSceneRecipeSpec | undefined>>)[recipeId];
  if (spec === undefined) {
    if (diag) {
      diag.refusals.push({
        code: "unknown-recipe",
        recipeId,
        detail: `"${recipeId}" is not in the recipe vocabulary (${SCENE_RECIPE_IDS.join(", ")})`,
      });
    }
    return null;
  }
  return applyRecipeSpec(scene, spec, origin, opts, diag);
}

/** The readable-refusal seam: ONE apply, its verdict structured. null =
 *  the recipe applies (the same verdict applySceneRecipe gives); non-null
 *  = the FIRST refusal, in the applier's own check order. The agreement
 *  battery pins the two together — a verdict can never drift from the
 *  applier, because it IS the applier. */
export function diagnoseSceneRecipeApply(
  scene: WhiteboardScene,
  recipeId: string,
  origin: { x: number; y: number; scale?: number; rotateDeg?: number },
  opts?: { baseOrder?: number }
): SceneRecipeRefusal | null {
  const diag: SceneRecipeDiag = { refusals: [] };
  applySceneRecipe(scene, recipeId, origin, opts, diag);
  return diag.refusals.length > 0 ? diag.refusals[0] : null;
}
