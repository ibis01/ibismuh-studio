// WB-PLAYBOOKS Phase One — the typed, versioned playbook registry.
//
// THE LAWS:
//   IMMUTABLE — every published version is a frozen const record; its
//   canonical hash is pinned by scripts/test-playbooks-contract.mts. A
//   behavior change rides a NEW version — never a silent edit (the
//   directive's §7.1 rule 1).
//   NO DUPLICATED AUTHORITY — playbooks REFERENCE the existing profile
//   roster (whiteboard/profiles.ts); a record naming a profile id the
//   roster does not carry fails registry validation (fail-closed).
//   HONEST — v1 contains exactly the three directions the whiteboard
//   lane can genuinely support today. "Editorial Sketch" and "Bold
//   Social Motion" are EXCLUDED (no such profiles exist; advertising
//   them would be the lie §8.4 forbids).
//   FAIL-SAFE — unknown ids, unknown versions and retired versions
//   return typed failures with readable messages; nothing silently
//   falls back to a different direction.

import type {
  PlaybookAdvisory,
  PlaybookHardConstraint,
  PlaybookLaneId,
  PlaybookLifecycleStatus,
  PlaybookRecord,
  PlaybookUnsupportedSetting,
} from "./contract";
import { WHITEBOARD_PROFILE_IDS } from "../whiteboard/profiles";
import { WB_ID_RE } from "../whiteboard/storyboard";
import { GRAPHICS_RECIPE_IDS } from "../graphics/recipe-ids";
import { ADAPTER_VERSION } from "./adapter-whiteboard";

// ---------------------------------------------------------------------------
// The registry — id → version → record. Adding a version means adding a
// NEW frozen record here (and a catalog row); existing records never move.
// ---------------------------------------------------------------------------

const CLASSIC_INK_1_0_0: PlaybookRecord = {
  id: "classic-ink",
  version: "1.0.0",
  status: "published",
  changelog: ["1.0.0 — the first published version: maps onto the classic-whiteboard profile."],
  direction: {
    name: "Classic Ink",
    promise: "Clean whiteboard explanations with confident near-black strokes and restrained emphasis.",
    signature: "Marker pen on plain white, clean board per scene, ONE accent used sparingly.",
    audience: "General explainers, tutorials and instructional content.",
    bestFor: [
      "Step-by-step tutorials",
      "Product and concept explainers",
      "Training and onboarding overviews",
    ],
    avoidWhen: [
      "Warm human stories that want a softer paper feel",
      "Dense engineering diagrams that need fine line-work",
    ],
    paletteRoles: ["ink (near-black)", "ONE accent (emphasis only)", "white paper"],
    illustration:
      "Library concept assets render as-is; keep one idea per scene; the ONE-accent law colors emphasis, never decoration.",
    composition: "Spacious, clear visual hierarchy; title card, then one concept cluster per scene.",
    negativeSpace:
      "Keep margins around the safe area; the camera director's framing assumes breathing room.",
    motionPacing:
      "The scheduler owns timing; classic rides the draw order as-is. No pacing overrides in v1.",
    camera: "Ride the camera director's default policies; no camera keys recommended in v1.",
    audioCaptions: "Pen SFX off by default; narration via the standard VO ladder; captions via the standard pipeline.",
    accessibility: "High-contrast ink on white; keep narration and caption availability; reduced-motion rides the engine defaults.",
  },
  lanes: ["whiteboard"],
  profiles: ["classic-whiteboard"],
  settings: {
    appliedDefaults: {
      profile: "classic-whiteboard",
      "hand.style": "marker",
      "hand.scale": 1,
      sfxOn: false,
      "scene.background": "#ffffff",
      "scene.board.mode": "clean",
    },
    advisory: [
      {
        path: "scene.accent",
        note: "Classic Ink asks for ONE restrained accent on emphasis scenes; stamp the accent only where emphasis is wanted.",
      },
      {
        path: "recipe",
        note: "Prefer symbol-reveal / object-annotation / process-flow choreography (the registry classifies per scene; nothing is enforced).",
      },
    ],
    unsupported: [
      { path: "typography.family", reason: "Whiteboard text rides the library's letterforms; font families are not a schema-owned knob." },
      { path: "palette.multiAccent", reason: "The ONE-accent law (L4) collapses secondaries into a single accent; multi-accent palettes cannot render truthfully." },
      { path: "assets.texture", reason: "Per-asset stroke texture stays out of v1 (the P5 scope note); global derivation only." },
      { path: "camera.path", reason: "Camera keys are authored per scene; the playbook does not author camera paths." },
      { path: "motion.pacing", reason: "Pacing comes from measured narration and the scheduler; a playbook cannot promise tempo." },
    ],
    hardConstraints: [
      {
        path: "profile",
        expect: "classic-whiteboard",
        enforcement: "block-with-corrective-action",
        corrective:
          "Classic Ink is bound to the Classic Whiteboard profile. Remove the other profile stamp (revert to the house shape) to apply this direction, or skip the playbook.",
      },
    ],
    policyClasses: {
      profile: "hard",
      "hand.style": "advisory",
      "hand.scale": "advisory",
      sfxOn: "advisory",
      "scene.background": "advisory",
      "scene.board.mode": "advisory",
      "scene.accent": "advisory",
      "scene.surface": "advisory",
      "scene.board.exit": "advisory",
    },
  },
  authoring:
    "Write one idea per scene; let the classifier name the choreography; stamp accents only on scenes that need emphasis.",
  qualityChecks: [
    { id: "readability", label: "Label readability at output size", description: "Essential labels stay legible at the final resolution.", stage: "phase-three" },
    { id: "accent-law", label: "ONE-accent discipline", description: "Secondary colors collapse into the scene's single accent; ink stays ink.", stage: "postrender" },
  ],
  sample: {
    kind: "unavailable",
    note: "No canonical sample has been rendered for this playbook version yet (Phase Four). The catalogue shows this honestly.",
  },
};

const WARM_STORYBOARD_1_0_0: PlaybookRecord = {
  id: "warm-storyboard",
  version: "1.0.0",
  status: "published",
  changelog: ["1.0.0 — the first published version: maps onto the storytelling profile."],
  direction: {
    name: "Warm Storyboard",
    promise: "Warm paper, a human pencil hand and a board that flows — stories that feel drawn, not typed.",
    signature: "Pencil on cream paper, continuous board with carried ink, soft pen sounds.",
    audience: "Human-centred stories, onboarding and educational explanations.",
    bestFor: [
      "Founding stories and brand narratives",
      "Educational walkthroughs with a conversational voice",
      "Onboarding flows that benefit from continuity",
    ],
    avoidWhen: [
      "Strict technical diagrams needing pure white precision",
      "Snappy social cuts that want hard scene wipes",
    ],
    paletteRoles: ["ink (near-black pencil)", "cream paper", "ONE accent (optional warmth)"],
    illustration:
      "Softer illustration character; room/character kit assets fit the register; keep clusters conversational.",
    composition: "Thoughtful composition with conversational pauses; carried ink keeps context across scenes.",
    negativeSpace: "Cream paper tolerates denser clusters; still keep the safe-area margins.",
    motionPacing:
      "Continuous board holds let scenes breathe; the scheduler keeps its measured narration clock — no tempo promises.",
    camera: "Ride the camera director's defaults; carried-ink scenes frame continuity themselves.",
    audioCaptions: "Pen SFX on by default (the profile's own flag); narration and captions via the standard pipelines.",
    accessibility: "Cream paper keeps strong ink contrast; captions unchanged; reduced-motion rides the engine defaults.",
  },
  lanes: ["whiteboard"],
  profiles: ["storytelling"],
  settings: {
    appliedDefaults: {
      profile: "storytelling",
      "hand.style": "pencil",
      "hand.scale": 1.05,
      sfxOn: true,
      "scene.background": "#f8f5ee",
      "scene.surface": "cream",
      "scene.board.mode": "continuous",
      "scene.board.exit": "keep",
    },
    advisory: [
      {
        path: "scene.accent",
        note: "Warmth, not alarm: pick a soft accent if scenes need one; accent-less scenes are fine.",
      },
      {
        path: "recipe",
        note: "Handwriting-title and person-prop beats suit the register (advisory; the classifier decides per scene).",
      },
    ],
    unsupported: [
      { path: "typography.family", reason: "Whiteboard text rides the library's letterforms; font families are not a schema-owned knob." },
      { path: "palette.multiAccent", reason: "The ONE-accent law (L4) collapses secondaries into a single accent; multi-accent palettes cannot render truthfully." },
      { path: "board.carryList", reason: "Carry lists are authored per scene (which placements continue); a playbook cannot guess them." },
      { path: "camera.path", reason: "Camera keys are authored per scene; the playbook does not author camera paths." },
      { path: "motion.pacing", reason: "Pacing comes from measured narration and the scheduler; a playbook cannot promise tempo." },
    ],
    hardConstraints: [
      {
        path: "profile",
        expect: "storytelling",
        enforcement: "block-with-corrective-action",
        corrective:
          "Warm Storyboard is bound to the Storytelling profile. Remove the other profile stamp (revert to the house shape) to apply this direction, or skip the playbook.",
      },
    ],
    policyClasses: {
      profile: "hard",
      "hand.style": "advisory",
      "hand.scale": "advisory",
      sfxOn: "advisory",
      "scene.background": "advisory",
      "scene.surface": "advisory",
      "scene.board.mode": "advisory",
      "scene.board.exit": "advisory",
      "scene.accent": "advisory",
    },
  },
  authoring:
    "Write for the pause: short sentences, one beat per scene; trust the carried ink to keep context.",
  qualityChecks: [
    { id: "continuity", label: "Carried-ink integrity", description: "Continuous-board scenes resolve their carried placements cleanly.", stage: "postrender" },
    { id: "readability", label: "Label readability at output size", description: "Essential labels stay legible on cream paper.", stage: "phase-three" },
  ],
  sample: {
    kind: "unavailable",
    note: "No canonical sample has been rendered for this playbook version yet (Phase Four). The catalogue shows this honestly.",
  },
};

const TECHNICAL_CLARITY_1_0_0: PlaybookRecord = {
  id: "technical-clarity",
  version: "1.0.0",
  status: "published",
  changelog: ["1.0.0 — the first published version: maps onto the technical-engineering profile."],
  direction: {
    name: "Technical Clarity",
    promise: "Precise labels, consistent line weights and structured diagrams for engineering-grade explanations.",
    signature: "Fine pencil line-work on clean white, strict clean boards, minimal decoration.",
    audience: "Engineering, science, education and process explanations.",
    bestFor: [
      "Architecture and system walkthroughs",
      "Process and compliance explanations",
      "Scientific concepts with labelled structure",
    ],
    avoidWhen: [
      "Emotional brand stories that want warmth",
      "Content that needs decorative flourish",
    ],
    paletteRoles: ["ink (near-black pencil)", "white paper", "ONE accent (labels/annotations only)"],
    illustration:
      "Diagram kit assets (connectors, dashed boxes, counters) carry structure; the diagram grammar (L10) is the composition law.",
    composition: "Logical grouping, aligned structure, minimal decoration; one diagram per scene when possible.",
    negativeSpace: "Label space is sacred — leave room around connectors and boxes for annotation.",
    motionPacing:
      "No pacing overrides; measured narration drives reveal order and the beat plan owns draw order.",
    camera: "Ride the camera director's defaults; diagrams frame themselves via the declared policies.",
    audioCaptions: "SFX off; captions via the standard pipeline; label-dense scenes benefit from captions.",
    accessibility: "Maximum contrast on white; captions strongly recommended; reduced-motion rides the engine defaults.",
  },
  lanes: ["whiteboard"],
  profiles: ["technical-engineering"],
  settings: {
    appliedDefaults: {
      profile: "technical-engineering",
      "hand.style": "pencil",
      "hand.scale": 1.15,
      sfxOn: false,
      "scene.background": "#ffffff",
      "scene.board.mode": "clean",
    },
    advisory: [
      {
        path: "scene.accent",
        note: "Reserve the accent for annotations and callouts; structure itself stays ink.",
      },
      {
        path: "recipe",
        note: "Process-flow and compare-states beats fit explanations (advisory; the classifier decides per scene).",
      },
    ],
    unsupported: [
      { path: "typography.family", reason: "Whiteboard text rides the library's letterforms; font families are not a schema-owned knob." },
      { path: "palette.multiAccent", reason: "The ONE-accent law (L4) collapses secondaries into a single accent; multi-accent palettes cannot render truthfully." },
      { path: "assets.lineWidth", reason: "Line-weight hierarchy is baked into the library packs (L5); per-scene overrides are not a v1 knob." },
      { path: "camera.path", reason: "Camera keys are authored per scene; the playbook does not author camera paths." },
      { path: "motion.pacing", reason: "Pacing comes from measured narration and the scheduler; a playbook cannot promise tempo." },
    ],
    hardConstraints: [
      {
        path: "profile",
        expect: "technical-engineering",
        enforcement: "block-with-corrective-action",
        corrective:
          "Technical Clarity is bound to the Technical & Engineering profile. Remove the other profile stamp (revert to the house shape) to apply this direction, or skip the playbook.",
      },
    ],
    policyClasses: {
      profile: "hard",
      "hand.style": "advisory",
      "hand.scale": "advisory",
      sfxOn: "advisory",
      "scene.background": "advisory",
      "scene.board.mode": "advisory",
      "scene.accent": "advisory",
    },
  },
  authoring:
    "Label first: name every connector and box; let the diagram grammar group related parts; keep decoration out.",
  qualityChecks: [
    { id: "label-fit", label: "Essential label readability", description: "Labels stay legible at final size on clean white.", stage: "phase-three" },
    { id: "structure", label: "Diagram grammar discipline", description: "Connectors/boxes/grouping ride the L10 grammar (advisory lens).", stage: "postrender" },
  ],
  sample: {
    kind: "unavailable",
    note: "No canonical sample has been rendered for this playbook version yet (Phase Four). The catalogue shows this honestly.",
  },
};

// WB-PLAYBOOKS Phase Five (5a) — the FIRST graphics2d record. The lanes
// vocabulary already reserved the seat (contract.ts); this record fills it
// with exactly what the S123 graphics engine genuinely supports today: the
// doc-wide motion grammar (recipe) bound to the CLOSED recipe vocabulary
// (graphics/recipe-ids.ts) — nothing else (the honesty law: "Editorial
// Sketch" taught the registry to exclude what the lane cannot deliver).
// The apply path (resolver → graphics save route) is Phase 5b and is NOT
// wired yet; the record's unsupported list and the catalogue say so.
const CLARITY_MOTION_1_0_0: PlaybookRecord = {
  id: "clarity-motion",
  version: "1.0.0",
  status: "published",
  changelog: [
    "1.0.0 — the first graphics2d direction: binds the doc-wide motion grammar to the chart-grow recipe.",
  ],
  direction: {
    name: "Clarity Motion",
    promise: "Explain numbers, lists and steps with quiet deterministic motion that never steals the scene.",
    signature: "Native graphics choreography — one motion grammar per project: charts grow, lists cascade, cards land softly.",
    audience: "Data explainers, product metrics walkthroughs and process overviews rendered on the 2D-graphics lane.",
    bestFor: [
      "KPI and metrics explainers",
      "Ranked lists and comparisons",
      "Step-by-step process walkthroughs",
    ],
    avoidWhen: [
      "Warm human stories that want hand-drawn ink",
      "Cinematic footage-led narratives",
    ],
    paletteRoles: ["data ink (near-black)", "ONE accent (the measured value)", "house surface"],
    illustration:
      "Icons and bars ride the graphics library's native shapes; the ONE-accent law colors the measured value, never the chrome.",
    composition: "One claim per scene: a title, one data object, no competing clusters.",
    negativeSpace:
      "Charts keep their axes' breathing room; the recipe's layouts assume the element walls (32/scene) are respected.",
    motionPacing:
      "The recipe owns entrance timing (deterministic, frame-planned); narration stays the clock. No pacing overrides in 5a.",
    camera: "The graphics lane rides the compositor's default projection; no camera keys recommended in 5a.",
    audioCaptions: "No SFX by default; narration via the standard VO ladder; captions via the standard pipeline.",
    accessibility: "House-contrast surfaces; reduced-motion rides the engine defaults; captions always available.",
  },
  lanes: ["graphics2d"],
  profiles: ["chart-grow"],
  settings: {
    appliedDefaults: {
      recipe: "chart-grow",
    },
    advisory: [
      {
        path: "scene.recipe",
        note: "Scenes that make a different claim may name their own recipe (cascade-list for ranked lists, timeline-steps for sequences); stamp only where the claim changes.",
      },
    ],
    unsupported: [
      { path: "typography.family", reason: "Graphics text rides the engine's font metrics; font families are not a schema-owned knob." },
      { path: "palette.multiAccent", reason: "The ONE-accent law collapses secondaries into the measured value; multi-accent palettes cannot render truthfully." },
      { path: "fps", reason: "The output clock (24|30) is timing truth — rewriting it re-times every scene against measured narration." },
      { path: "surface.size", reason: "The doc surface is one of the three house aspects; a direction does not rescale projects." },
      { path: "motion.pacing", reason: "Pacing comes from measured narration and the recipe's frame plan; a playbook cannot promise tempo." },
      { path: "camera.path", reason: "The graphics lane rides the compositor's projection; per-scene camera keys are not a 5a knob." },
    ],
    hardConstraints: [
      {
        path: "recipe",
        expect: "chart-grow",
        enforcement: "block-with-corrective-action",
        corrective:
          "Clarity Motion is bound to the chart-grow recipe. Clear the doc's recipe stamp (revert to the house baseline) to apply this direction, or skip the playbook.",
      },
    ],
    policyClasses: {
      recipe: "hard",
      "scene.recipe": "advisory",
    },
  },
  authoring:
    "One claim per scene; let the recipe name the choreography; stamp a per-scene recipe only where the claim changes shape.",
  qualityChecks: [
    { id: "recipe-fit", label: "Recipe fit per scene", description: "Each scene's chosen recipe matches its claim (charts for measures, lists for ranks, steps for sequences).", stage: "preflight" },
    { id: "readability", label: "Label readability at output size", description: "Essential labels stay legible at the final resolution.", stage: "phase-three" },
    { id: "accent-law", label: "ONE-accent discipline", description: "Secondary colors collapse into the measured value; data ink stays ink.", stage: "postrender" },
  ],
  sample: {
    kind: "unavailable",
    note: "No canonical sample has been rendered for this playbook version yet (Phase Four). The catalogue shows this honestly.",
  },
};

export const PLAYBOOK_REGISTRY: Readonly<Record<string, Readonly<Record<string, PlaybookRecord>>>> = {
  "classic-ink": { "1.0.0": CLASSIC_INK_1_0_0 },
  "warm-storyboard": { "1.0.0": WARM_STORYBOARD_1_0_0 },
  "technical-clarity": { "1.0.0": TECHNICAL_CLARITY_1_0_0 },
  "clarity-motion": { "1.0.0": CLARITY_MOTION_1_0_0 },
};

/** The version a NEW project pins when it selects a playbook id without
 *  naming one (the latest published version for that id). */
export const PLAYBOOK_CURRENT_VERSION: Readonly<Record<string, string>> = {
  "classic-ink": "1.0.0",
  "warm-storyboard": "1.0.0",
  "technical-clarity": "1.0.0",
  "clarity-motion": "1.0.0",
};

// ---------------------------------------------------------------------------
// Registry validation — fail-closed on malformed records (the directive's
// §16: unknown or malformed playbooks fail safely with actionable errors).
// ---------------------------------------------------------------------------

export interface PlaybookRecordValidation {
  ok: boolean;
  errors: string[];
}

const LANE_IDS: readonly PlaybookLaneId[] = ["classic", "story", "whiteboard", "graphics2d", "character", "slides"];
const STATUSES: readonly PlaybookLifecycleStatus[] = ["draft", "validated", "published", "deprecated", "retired"];

/** Validate ONE record's shape + references. Pure; used by the registry
 *  self-check and the contract tests. */
export function validatePlaybookRecord(record: PlaybookRecord): PlaybookRecordValidation {
  const errors: string[] = [];
  const push = (e: string) => errors.push(e);

  if (!WB_ID_RE.test(record.id) || record.id.includes("--") || record.id.includes("::")) {
    push(`id "${record.id}" violates the playbook id charset`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(record.version)) {
    push(`version "${record.version}" is not semantic (major.minor.patch)`);
  }
  if (!STATUSES.includes(record.status)) {
    push(`status "${String(record.status)}" is outside the lifecycle vocabulary`);
  }
  if (!Array.isArray(record.changelog) || record.changelog.length === 0) {
    push("changelog must be a non-empty list");
  }
  if (!record.direction || typeof record.direction.name !== "string" || !record.direction.name) {
    push("direction.name is required");
  }
  if (typeof record.direction?.promise !== "string" || !record.direction.promise) {
    push("direction.promise is required (the one-sentence promise)");
  }
  if (!Array.isArray(record.lanes) || record.lanes.length === 0) {
    push("lanes must be a non-empty list");
  } else if (record.lanes.some((l) => !LANE_IDS.includes(l))) {
    push(`lanes contains an unknown lane id (vocabulary: ${LANE_IDS.join(", ")})`);
  }
  if (!Array.isArray(record.profiles) || record.profiles.length === 0) {
    push("profiles must reference at least one EXISTING profile id");
  } else if (
    record.lanes.includes("whiteboard") &&
    record.profiles.some((p) => !(WHITEBOARD_PROFILE_IDS as readonly string[]).includes(p))
  ) {
    push(
      `profiles references an id the whiteboard roster does not carry (roster: ${WHITEBOARD_PROFILE_IDS.join(", ")}) — no duplicated profile authority`
    );
  } else if (
    record.lanes.includes("graphics2d") &&
    record.profiles.some((p) => !(GRAPHICS_RECIPE_IDS as readonly string[]).includes(p))
  ) {
    push(
      `profiles references an id the graphics recipe vocabulary does not carry (vocabulary: ${GRAPHICS_RECIPE_IDS.join(", ")}) — no duplicated recipe authority`
    );
  }
  if (!record.settings || typeof record.settings.appliedDefaults !== "object") {
    push("settings.appliedDefaults is required");
  }
  // The profile binding cross-check: the adapter's binding path must be a
  // string, must reference the EXISTING roster (no duplicated authority),
  // and must agree with the record's declared profiles array.
  const bindingProfile = record.settings?.appliedDefaults?.profile;
  if (record.lanes.includes("whiteboard")) {
    if (typeof bindingProfile !== "string" || !bindingProfile) {
      push("settings.appliedDefaults.profile is required for a whiteboard playbook (the adapter's binding)");
    } else {
      if (!(WHITEBOARD_PROFILE_IDS as readonly string[]).includes(bindingProfile)) {
        push(
          `settings.appliedDefaults.profile "${bindingProfile}" is not one of the production profiles (${WHITEBOARD_PROFILE_IDS.join(", ")})`
        );
      }
      if (!record.profiles.includes(bindingProfile)) {
        push(`settings.appliedDefaults.profile "${bindingProfile}" disagrees with the declared profiles (${record.profiles.join(", ")})`);
      }
    }
  }
  // The graphics2d twin (Phase 5a): the recipe binding must exist, ride the
  // CLOSED recipe vocabulary, and agree with the declared profiles.
  const bindingRecipe = record.settings?.appliedDefaults?.recipe;
  if (record.lanes.includes("graphics2d")) {
    if (typeof bindingRecipe !== "string" || !bindingRecipe) {
      push("settings.appliedDefaults.recipe is required for a graphics2d playbook (the adapter's binding)");
    } else {
      if (!(GRAPHICS_RECIPE_IDS as readonly string[]).includes(bindingRecipe)) {
        push(
          `settings.appliedDefaults.recipe "${bindingRecipe}" is not one of the graphics recipes (${GRAPHICS_RECIPE_IDS.join(", ")})`
        );
      }
      if (!record.profiles.includes(bindingRecipe)) {
        push(`settings.appliedDefaults.recipe "${bindingRecipe}" disagrees with the declared profiles (${record.profiles.join(", ")})`);
      }
    }
  }
  if (!Array.isArray(record.settings?.advisory)) {
    push("settings.advisory must be a list");
  }
  if (!Array.isArray(record.settings?.unsupported)) {
    push("settings.unsupported must be a list");
  }
  if (!Array.isArray(record.settings?.hardConstraints)) {
    push("settings.hardConstraints must be a list");
  }
  for (const hc of record.settings?.hardConstraints ?? []) {
    if (hc.enforcement !== "block-with-corrective-action") {
      push(`hard constraint ${hc.path}: enforcement must be block-with-corrective-action`);
    }
    if (!hc.corrective) {
      push(`hard constraint ${hc.path}: a corrective action is required`);
    }
  }
  if (typeof record.authoring !== "string" || !record.authoring) {
    push("authoring guidance is required");
  }
  if (!Array.isArray(record.qualityChecks)) {
    push("qualityChecks must be a list");
  }
  if (
    record.sample?.kind !== "unavailable" &&
    record.sample?.kind !== "canonical" &&
    record.sample?.kind !== "illustrative"
  ) {
    push("sample policy must be unavailable | canonical | illustrative (no invented evidence)");
  }
  return { ok: errors.length === 0, errors };
}

/** The registry self-check: every record validates. Exported for the
 *  contract tests (the recipes.ts assertWhiteboardRecipeRegistry pattern). */
export function assertPlaybookRegistry(): void {
  for (const [id, versions] of Object.entries(PLAYBOOK_REGISTRY)) {
    if (Object.keys(versions).length === 0) {
      throw new Error(`playbook registry: ${id} carries no versions`);
    }
    for (const [version, record] of Object.entries(versions)) {
      if (record.id !== id || record.version !== version) {
        throw new Error(`playbook registry: ${id}@${version} record identity mismatch`);
      }
      const v = validatePlaybookRecord(record);
      if (!v.ok) {
        throw new Error(`playbook registry: ${id}@${version} is malformed — ${v.errors.join("; ")}`);
      }
    }
    const current = PLAYBOOK_CURRENT_VERSION[id];
    if (!current || !versions[current]) {
      throw new Error(`playbook registry: ${id} has no current version`);
    }
  }
}

// ---------------------------------------------------------------------------
// Typed, fail-safe lookups.
// ---------------------------------------------------------------------------

export type PlaybookLookup =
  | { code: "found"; record: PlaybookRecord }
  | { code: "unknown_playbook"; message: string }
  | { code: "unknown_version"; message: string }
  | { code: "retired"; message: string };

/** Resolve ONE playbook version. Deprecated stays readable (the directive's
 *  §7.1 rule 7); retired fails safely; unknown ids/versions never fall
 *  back to a different direction (§16). */
export function resolvePlaybookRecord(id: string, version: string): PlaybookLookup {
  const versions = PLAYBOOK_REGISTRY[id];
  if (!versions) {
    return {
      code: "unknown_playbook",
      message: `Unknown production playbook "${id}". Known directions: ${Object.keys(PLAYBOOK_REGISTRY).join(", ")}.`,
    };
  }
  const record = versions[version];
  if (!record) {
    return {
      code: "unknown_version",
      message: `Playbook "${id}" has no version ${version}. Available: ${Object.keys(versions).join(", ")}.`,
    };
  }
  if (record.status === "retired") {
    return {
      code: "retired",
      message: `Playbook "${id}" version ${version} is retired and can no longer be applied. The project keeps its last applied direction.`,
    };
  }
  return { code: "found", record };
}

/** The catalogue rows the Phase Two direction workspace renders (honest
 *  support status included). */
export function playbookCatalogRows(): {
  id: string;
  version: string;
  name: string;
  promise: string;
  signature: string;
  audience: string;
  bestFor: string[];
  avoidWhen: string[];
  lanes: PlaybookLaneId[];
  profiles: string[];
  status: PlaybookLifecycleStatus;
  unsupported: PlaybookUnsupportedSetting[];
  hardConstraints: PlaybookHardConstraint[];
  advisory: PlaybookAdvisory[];
  sample: PlaybookRecord["sample"];
}[] {
  assertPlaybookRegistry();
  return Object.entries(PLAYBOOK_REGISTRY).flatMap(([id, versions]) => {
    const current = PLAYBOOK_CURRENT_VERSION[id];
    const record = versions[current];
    if (!record || record.status === "retired") return [];
    return [
      {
        id: record.id,
        version: record.version,
        name: record.direction.name,
        promise: record.direction.promise,
        signature: record.direction.signature,
        audience: record.direction.audience,
        bestFor: [...record.direction.bestFor],
        avoidWhen: [...record.direction.avoidWhen],
        lanes: [...record.lanes],
        profiles: [...record.profiles],
        status: record.status,
        unsupported: record.settings.unsupported.map((u) => ({ ...u })),
        hardConstraints: record.settings.hardConstraints.map((h) => ({ ...h })),
        advisory: record.settings.advisory.map((a) => ({ ...a })),
        sample: record.sample,
      },
    ];
  });
}

// The adapter version this registry ships against (single source).
export { ADAPTER_VERSION };

// ---------------------------------------------------------------------------
// Preflight findings (the directive's §17.1 — honest statuses only).
// A check that did not execute must never be represented as passed, so the
// helper speaks the three-state vocabulary and reports ABSENT as "unmeasured"
// (never a pass). The playbook is provenance, never a runtime dependency:
// findings never BLOCK a render — the doc's settings are self-contained.
// ---------------------------------------------------------------------------

export interface PlaybookPreflightFinding {
  check: "playbook-existence" | "playbook-version" | "adapter-support";
  status: "pass" | "warning" | "unmeasured";
  /** The actionable detail (the corrective step when a warning stands). */
  detail: string;
}

/** The preflight findings for a doc's persisted playbook block (absent meta
 *  = a legacy project → the direction checks report "unmeasured", honestly). */
export function playbookPreflightFindings(meta: {
  id?: string;
  version?: string;
  adapterVersion?: string;
} | null | undefined): PlaybookPreflightFinding[] {
  if (!meta?.id || !meta.version) {
    return [
      {
        check: "playbook-existence",
        status: "unmeasured",
        detail: "No production direction is pinned on this board — nothing to verify.",
      },
    ];
  }
  const lookup = resolvePlaybookRecord(meta.id, meta.version);
  if (lookup.code === "unknown_playbook" || lookup.code === "unknown_version") {
    return [
      {
        check: "playbook-existence",
        status: "warning",
        detail: `The pinned direction "${meta.id}" version ${meta.version} is no longer in the registry. The board keeps its settings; re-apply a direction to refresh the provenance.`,
      },
    ];
  }
  if (lookup.code === "retired") {
    return [
      {
        check: "playbook-existence",
        status: "warning",
        detail: `The pinned direction "${meta.id}" version ${meta.version} is retired. The board keeps its settings; pick a current direction when you next restyle.`,
      },
    ];
  }
  const adapterCurrent = lookup.record.status === "published" || lookup.record.status === "deprecated";
  return [
    {
      check: "playbook-existence",
      status: "pass",
      detail: `"${meta.id}" version ${meta.version} resolves (${lookup.record.status}).`,
    },
    {
      check: "adapter-support",
      status: adapterCurrent ? "pass" : "warning",
      detail: adapterCurrent
        ? `The doc was resolved by ${meta.adapterVersion}; the live adapter is ${ADAPTER_VERSION}.`
        : `The pinned record is ${lookup.record.status} — readable, but not publishable for new applies.`,
    },
  ];
}
