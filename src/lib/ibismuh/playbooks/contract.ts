// WB-PLAYBOOKS Phase One — the playbook contract types.
//
// The playbook system is a DECLARATIVE ORCHESTRATION LAYER over the
// existing Ibismuh capabilities (Phase Zero §3). It owns NO project
// truth: the authored project (Video.whiteboardProject) stays the sole
// editable source, the recipe registry (whiteboard/recipes.ts) stays
// the only recipe authority, and the profile roster
// (whiteboard/profiles.ts) stays the only profile authority. A playbook
// REFERENCES those authorities; it never defines a competing one.
//
// The laws this contract obeys:
//   VERSIONED — a published playbook version is immutable (pinned by
//   hash tests in scripts/test-playbooks-contract.mts); behavior changes
//   ride a NEW version, never a silent edit.
//   HONEST — every setting a playbook carries is classified
//   (applied | advisory | unsupported); an advisory recommendation is
//   NEVER displayed or applied as an applied setting, and an unsupported
//   setting is never advertised as available.
//   SAFE — unknown playbook ids, unknown versions, retired versions,
//   wrong lanes and malformed records fail CLOSED with a typed, readable
//   result (never a silent fallback to another playbook or renderer).
//   PURE — these types carry no I/O, no clock, no randomness.

// ---------------------------------------------------------------------------
// Provenance origins — field-level value ownership (the directive's §5).
// Identical values do not necessarily have identical ownership: a white
// background may be creator-picked, inherited, legacy-ambiguous, or
// playbook-stamped. The system never assumes they mean the same thing.
// ---------------------------------------------------------------------------

/** Where a setting's current value came from. Persisted per dotted path
 *  inside the doc envelope's `meta` (see playbooks/provenance.ts). */
export type ProvenanceOrigin =
  | "authored" // the creator explicitly chose this value
  | "playbook_default" // the active playbook populated it
  | "system_default" // the lane/house default populated it
  | "system_clamped" // the engine clamped an out-of-range authored value
  | "unknown_legacy"; // pre-playbook value of unknown ownership (PRESERVED)

// ---------------------------------------------------------------------------
// Setting classification + policy classes (the directive's §6.1/§9).
// ---------------------------------------------------------------------------

/** How a playbook setting manifests in the product. */
export type PlaybookSettingClass = "applied" | "advisory" | "unsupported";

/** The enforcement behavior a playbook setting carries. */
export type PlaybookPolicyClass =
  /** Engine-enforced (budgets, validator) — cannot be overridden. */
  | "invariant"
  /** Mandatory within its declared scope; conflicts block with an
   *  actionable result instead of silently overwriting. */
  | "hard"
  /** Advisory only — the creator may override it freely. */
  | "advisory";

// ---------------------------------------------------------------------------
// The apply scope (the directive's §10.5).
// ---------------------------------------------------------------------------

/** How widely a playbook resolution may write.
 *  - "unmodified-only" (the SAFE DEFAULT): playbook defaults land only on
 *    fields with no authored / unknown_legacy value.
 *  - "selected-scenes": per-scene fields only, on the named scenes;
 *    project-level fields are skipped (reported, never applied).
 *  - "all-scenes": the explicit broad restyle — per-scene fields across
 *    every scene INCLUDING unknown_legacy ones; authored values still
 *    preserved; project-level fields apply. Requires explicit UI
 *    confirmation before the resolver's output is applied. */
export type PlaybookApplyScope = "unmodified-only" | "selected-scenes" | "all-scenes";

// ---------------------------------------------------------------------------
// The playbook record — the versioned declarative contract (§4.1/§4.2/§9).
// ---------------------------------------------------------------------------

export type PlaybookLifecycleStatus = "draft" | "validated" | "published" | "deprecated" | "retired";

export type PlaybookLaneId =
  | "classic"
  | "story"
  | "whiteboard"
  | "graphics2d"
  | "character"
  | "slides";

/** The creator-facing identity of a playbook (the VISUAL DIRECTION). */
export interface PlaybookDirection {
  /** Stable display name ("Classic Ink"). */
  name: string;
  /** One-sentence promise (what choosing this feels like). */
  promise: string;
  /** The visual signature in one line. */
  signature: string;
  /** Who this direction serves. */
  audience: string;
  /** Use cases this direction fits. */
  bestFor: string[];
  /** Use cases to avoid. */
  avoidWhen: string[];
  /** Palette roles the direction names (display + validation). */
  paletteRoles: string[];
  /** Illustration guidance (advisory prose for creators). */
  illustration: string;
  /** Composition / density guidance. */
  composition: string;
  /** Negative-space and safe-area guidance. */
  negativeSpace: string;
  /** Motion and pacing guidance (advisory — the scheduler owns timing). */
  motionPacing: string;
  /** Camera recommendations (advisory — the camera director owns motion). */
  camera: string;
  /** Audio and caption expectations (advisory). */
  audioCaptions: string;
  /** Accessibility expectations. */
  accessibility: string;
}

/** The sample-output policy — an honest catalogue never invents evidence. */
export type PlaybookSamplePolicy =
  | { kind: "unavailable"; note: string }
  | { kind: "canonical"; artifactKey: string; note: string }
  | { kind: "illustrative"; note: string };

/** One declared quality check the direction asks QA to care about. */
export interface PlaybookQualityCheck {
  id: string;
  label: string;
  /** What the check inspects. */
  description: string;
  /** Which existing pipeline stage consumes it (honest wiring or
   *  "phase-three" while the render integration is pending). */
  stage: "preflight" | "postrender" | "phase-three";
}

/** A hard constraint declared by the playbook (scope-declared mandatory). */
export interface PlaybookHardConstraint {
  /** The dotted setting path the constraint guards. */
  path: string;
  /** The value (or predicate name) the path must carry inside scope. */
  expect: string;
  /** What happens on conflict — the directive requires an actionable
   *  result, so every hard constraint declares its enforcement here. */
  enforcement: "block-with-corrective-action";
  /** The corrective action the UI should offer. */
  corrective: string;
}

/** An advisory recommendation (never enforced, never displayed as applied). */
export interface PlaybookAdvisory {
  path: string;
  note: string;
}

/** A setting the LANE cannot genuinely implement for this playbook. */
export interface PlaybookUnsupportedSetting {
  path: string;
  reason: string;
}

/** The full versioned contract (the directive's §9 required fields, in
 *  order). Every published record carries ALL of them — the registry
 *  validator refuses an incomplete record (fail-closed honesty). */
export interface PlaybookRecord {
  /** Stable id ("classic-ink") — the id charset matches WB_ID_RE. */
  id: string;
  /** Immutable semantic version ("1.0.0"). Published versions never
   *  silently change; behavior edits ride a new version. */
  version: string;
  /** Lifecycle status. Only "published"/"deprecated" resolve for apply;
   *  "draft"/"validated" resolve for preview-only surfaces. */
  status: PlaybookLifecycleStatus;
  /** What changed in this version (human-readable). */
  changelog: string[];
  /** The visual direction (the creator-facing identity). */
  direction: PlaybookDirection;
  /** Lanes this playbook supports (must intersect the adapter's lane). */
  lanes: PlaybookLaneId[];
  /** EXISTING profile ids this playbook maps onto (references, never
   *  re-definitions — the profile roster stays the only authority). */
  profiles: string[];
  /** The playbook's own settings vocabulary: applied defaults (dotted
   *  paths → values the adapter owns translating), advisory notes,
   *  unsupported declarations, hard constraints. */
  settings: {
    /** Applied playbook defaults, dotted paths (e.g. "hand.style"). */
    appliedDefaults: Record<string, unknown>;
    advisory: PlaybookAdvisory[];
    unsupported: PlaybookUnsupportedSetting[];
    hardConstraints: PlaybookHardConstraint[];
    policyClasses: Record<string, PlaybookPolicyClass>;
  };
  /** Authoring guidance (advisory prose). */
  authoring: string;
  /** Quality checks the direction requests. */
  qualityChecks: PlaybookQualityCheck[];
  /** Sample-output policy (honest: no invented evidence). */
  sample: PlaybookSamplePolicy;
}

// ---------------------------------------------------------------------------
// The resolution result (the directive's §6.2).
// ---------------------------------------------------------------------------

/** One field-level change the resolution proposes. */
export interface PlaybookFieldChange {
  /** Dotted path: "hand.style", "sfxOn", "scenes.<sceneId>.surface". */
  path: string;
  from: unknown;
  to: unknown;
  /** Always "applied" for entries here (advisory/unsupported land in
   *  their own buckets — never mixed). */
  classification: "applied";
  /** The origin the new value will carry in the provenance map. */
  origin: ProvenanceOrigin;
}

/** A preserved value (explicit evidence the resolver did NOT touch it). */
export interface PlaybookPreservation {
  path: string;
  value: unknown;
  /** Why it was preserved. */
  origin: ProvenanceOrigin;
}

/** An actionable conflict (hard-constraint violation or scope invalidity). */
export interface PlaybookConflict {
  path: string;
  reason: string;
  corrective: string;
}

/** A creator override the resolution honored (explicit authored writes). */
export interface PlaybookOverrideEcho {
  path: string;
  value: unknown;
}

/** The typed, fail-safe resolution output. `ok` is true ONLY when a
 *  deterministic proposed project + hash were produced; every failure
 *  carries a readable message and (where applicable) a corrective path. */
export interface PlaybookResolution {
  ok: boolean;
  code:
    | "resolved"
    | "unknown_playbook"
    | "unknown_version"
    | "retired"
    | "unsupported_lane"
    | "invalid_scope"
    | "invalid_project"
    | "invalid_record";
  message?: string;
  playbook?: { id: string; version: string; name: string };
  /** The proposed project (pure output — the caller persists it through
   *  the EXISTING save path; the resolver never writes). */
  proposed?: import("../whiteboard/storyboard").WhiteboardProject;
  changes?: PlaybookFieldChange[];
  preserved?: PlaybookPreservation[];
  conflicts?: PlaybookConflict[];
  unsupported?: PlaybookUnsupportedSetting[];
  advisory?: PlaybookAdvisory[];
  /** Hard constraints the resolution ENFORCED (no conflict existed). */
  enforced?: { path: string; value: unknown; reason: string }[];
  /** Creator overrides honored by this resolution. */
  overrides?: PlaybookOverrideEcho[];
  warnings?: string[];
  /** Deterministic comparison key over the full resolution identity +
   *  proposed output (sha256 over canonical JSON). The same inputs
   *  always produce the same hash; the apply transaction re-verifies it. */
  resolutionHash?: string;
  /** The doc-envelope meta the apply should persist alongside the
   *  proposed project (playbook block + field provenance). The
   *  appliedAt timestamp is NOT set here — the apply stamps it at save
   *  time, keeping the resolution itself pure and clock-free. */
  meta?: import("./provenance").WhiteboardDocMeta;
}

/** Creator overrides of playbook defaults (Phase Two fine-tune controls).
 *  Keys are playbook setting paths; values are the creator's explicit
 *  choices (validated by the adapter's vocabulary). Overrides ride the
 *  "authored" origin — an explicit choice is an authored value. */
export type PlaybookOverrides = Record<string, unknown>;

/** The resolver's input (the directive's §6.2 signature). */
export interface ResolvePlaybookInput {
  project: import("../whiteboard/storyboard").WhiteboardProject;
  playbookId: string;
  playbookVersion: string;
  lane: PlaybookLaneId | string;
  applyScope: PlaybookApplyScope;
  /** Required when applyScope is "selected-scenes"; ignored otherwise. */
  sceneIds?: string[];
  /** Creator overrides of playbook defaults (explicit authored writes). */
  overrides?: PlaybookOverrides;
  /** The doc's existing provenance map (absent on legacy projects —
   *  every existing value then rides the unknown_legacy law). */
  provenance?: Record<string, ProvenanceOrigin>;
}
