// WB-01 — THE CANONICAL WHITEBOARD PRODUCTION CONFIGURATION.
//
// WHAT THIS IS: the ONE resolver the planner, the workflow coordinator,
// the editor, the render admission and the receipts share — it answers,
// from a stored project alone, "which production configuration will
// actually execute?" as a versioned, explicit, diagnostic-carrying value
// (the WB-01 spec §5). It extends the EXISTING contracts (the project
// schema's `qualityProfile` stamp + the scene `strokeChoreography` opt-in
// + the additive `productionIntent` stamp) — it does not create a second
// schema, a second store, or a competing profile vocabulary.
//
// THE LAWS IT OBEYS (spec §5.1 — the resolver properties):
//   PURE          — no fs, no network, no clock, no randomness. Same
//                   normalized input → the same resolved config, always.
//   IDEMPOTENT    — resolving a resolved config again is a no-op
//                   (repeated execution is safe; pinned by the battery).
//   NON-MUTATING  — the input project object is never touched.
//   EXPLICIT      — an ABSENT field is not an INVALID field. A missing
//                   legacy field preserves the legacy byte-for-byte
//                   behavior (the additive law); an authored-invalid value
//                   is an ERROR diagnostic that the render admission
//                   refuses (never silently degraded). A professional
//                   intent without its quality profile is actionable.
//   PRECEDENCE    — valid authored configuration > the explicitly
//                   requested creation/migration policy > legacy
//                   compatibility (spec §5.3). The resolver never
//                   upgrades a historical project and never downgrades a
//                   professional one (spec §5.4).
//   NO INFERENCE  — professional mode is never inferred from the artistic
//                   profile, the subscription, the UI route, or the
//                   presence of an advanced asset (spec §5.2). Only the
//                   stored stamps and the explicit caller policies speak.
//
// THE ORIGIN HONESTY (spec §5 `ConfigurationOrigin`): the origin records
// HOW the effective configuration came to be AT THE BOUNDARY THAT RESOLVED
// IT. A creation boundary passes `originHint: "creation-default"` (or
// "migration"); an ordinary render/read boundary derives the origin from
// content: an authored stamp is "authored", an absent one is
// "legacy-compatibility". The hint is a LABEL, never an upgrade path: a
// hint cannot turn an absent legacy field into premium (spec §5.5 — the
// professional defaults activate only through the explicit experimental
// creation policy, which is the planner's `productionIntent: "professional"`
// input, not this resolver's default behavior).

import {
  resolveQualityLaws,
  resolveWhiteboardQualityProfile,
  WHITEBOARD_QUALITY_PROFILE_IDS,
  WHITEBOARD_QUALITY_PROFILES,
  type WhiteboardQualityLawName,
} from "./quality-profile";
import type { AnimationEvent, CameraEvent, WhiteboardProject, WhiteboardScene } from "./storyboard";
import { strokeVelocityRoleOf } from "./timing";
import type { ScheduleFeasibilityReport } from "./schedule-capacity";

// ---------------------------------------------------------------------------
// The closed vocabularies (spec §5).
// ---------------------------------------------------------------------------

/** The production intent: what the project MEANS to be. `legacy` = the
 *  historical shape (no production config); `draft` = a deliberately
 *  non-professional authored tier; `professional` = the experimental
 *  professional configuration. Derived from the stored stamps — never
 *  inferred from anything else (spec §5.2). */
export type WhiteboardProductionIntent = "legacy" | "draft" | "professional";

/** Where the effective configuration came from, as resolved at THIS
 *  boundary (the header's origin honesty). */
export type ConfigurationOrigin =
  | "authored"
  | "creation-default"
  | "migration"
  | "legacy-compatibility";

/** The version of THIS resolver's output contract. Bump when the resolved
 *  shape or the precedence law changes — receipts cite it. */
export const WB_PRODUCTION_CONFIG_SCHEMA_VERSION = 1;

/** The experimental professional creation policy id (spec §5.5): the ONLY
 *  sanctioned way a NEW project defaults to premium + choreography — an
 *  explicit caller request (planner input), never a global default. */
export const WB_EXPERIMENTAL_PROFESSIONAL_INTENT: WhiteboardProductionIntent = "professional";

/** The quality profile the experimental professional creation stamps. */
export const WB_PROFESSIONAL_QUALITY_PROFILE = "whiteboard-premium-v1" as const;

// ---------------------------------------------------------------------------
// The resolved shape (spec §5 — semantic, mapped onto the repo's types).
// ---------------------------------------------------------------------------

export interface WhiteboardSceneConfiguration {
  sceneId: string;
  /** The scene's effective choreography opt-in: the authored boolean, or
   *  false when absent. The resolved config is EXPLICIT — a consumer
   *  never re-derives "absent means off" (spec §5.4's explicitness law). */
  strokeChoreography: boolean;
}

export interface WhiteboardProductionDiagnostic {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
}

export interface ResolvedWhiteboardProductionConfig {
  schemaVersion: number;
  intent: WhiteboardProductionIntent;
  /** The artistic profile stamp (`profile`) — the CREATIVE recipe id, kept
   *  strictly separate from the execution profile (spec §5, §2.2). Null
   *  when the project carries no artistic stamp. */
  artisticProfileId: string | null;
  /** The EXECUTION quality profile id — the closed roster id the laws ride.
   *  Null when the project rides the implicit legacy-off behavior. */
  qualityProfileId: string | null;
  /** The effective law set — every law name, ON or OFF, explicit. */
  effectiveQualityLaws: Readonly<Record<WhiteboardQualityLawName, boolean>>;
  sceneConfigurations: ReadonlyArray<WhiteboardSceneConfiguration>;
  origin: ConfigurationOrigin;
  diagnostics: ReadonlyArray<WhiteboardProductionDiagnostic>;
}

/** The one-line summary receipts and the editor inspector ride. */
export function describeWhiteboardProductionConfig(
  config: ResolvedWhiteboardProductionConfig
): string {
  const lawsOn = (Object.keys(config.effectiveQualityLaws) as WhiteboardQualityLawName[]).filter(
    (k) => config.effectiveQualityLaws[k]
  );
  const choreo = config.sceneConfigurations.filter((s) => s.strokeChoreography).length;
  return [
    `intent=${config.intent}`,
    `quality=${config.qualityProfileId ?? "legacy-off"}`,
    `artistic=${config.artisticProfileId ?? "none"}`,
    `lawsOn=${lawsOn.length}`,
    `choreoScenes=${choreo}/${config.sceneConfigurations.length}`,
    `origin=${config.origin}`,
    `schema=v${config.schemaVersion}`,
  ].join(" ");
}

/** True when the resolved config carries an ERROR diagnostic — the render
 *  admission refuses such a project (spec §5.3: invalid professional
 *  configuration cannot silently degrade). */
export function hasBlockingDiagnostic(config: ResolvedWhiteboardProductionConfig): boolean {
  return config.diagnostics.some((d) => d.severity === "error");
}

// ---------------------------------------------------------------------------
// The resolver (spec §5.1–§5.4).
// ---------------------------------------------------------------------------

export interface ResolveWhiteboardProductionConfigOptions {
  /** The origin label for a creation/migration boundary. Absent → derived
   *  from content ("authored" / "legacy-compatibility"). A hint NEVER
   *  upgrades an absent legacy configuration (spec §5.5). */
  originHint?: ConfigurationOrigin;
  /** The intent the CREATION boundary declares for a NEWLY BUILT project
   *  (the experimental policy path). Ordinary read/render boundaries omit
   *  it — intent then derives from the stored stamps only. */
  creationIntent?: WhiteboardProductionIntent;
}

/** The canonical resolver. PURE + deterministic + idempotent + non-mutating.
 *
 *  Precedence (spec §5.3):
 *   1. valid explicitly authored configuration (the stored stamps);
 *   2. the explicitly declared creation/migration policy (hints — labels
 *      and intent declaration only, never silent upgrades);
 *   3. legacy compatibility (absent fields → the byte-identical OFF set).
 *
 *  Invalid authored values are ERROR diagnostics, never treated as absent
 *  (spec §5.3): the stored `qualityProfile` string that names no roster id
 *  arrives here only when a boundary skipped the project validator (the
 *  project validator refuses it first — this resolver is the second gate
 *  the worker-side admission rides). */
export function resolveWhiteboardProductionConfig(
  project: WhiteboardProject,
  opts: ResolveWhiteboardProductionConfigOptions = {}
): ResolvedWhiteboardProductionConfig {
  const diagnostics: WhiteboardProductionDiagnostic[] = [];

  // ---- the execution quality profile: absent ≠ invalid (spec §5.3) ----
  const authoredQuality = project.qualityProfile;
  let qualityProfileId: string | null = null;
  let effectiveQualityLaws: Readonly<Record<WhiteboardQualityLawName, boolean>> = resolveQualityLaws(null);
  let qualityAuthored = false;

  if (authoredQuality === undefined || authoredQuality === null) {
    // Absent: the legacy-off behavior, byte for byte (the additive law).
    qualityProfileId = null;
    diagnostics.push({
      code: "wb-production-quality-absent",
      severity: "info",
      message:
        "No qualityProfile stamp — every premium law OFF (the legacy frame plan, byte for byte).",
    });
  } else if (typeof authoredQuality !== "string" || !resolveWhiteboardQualityProfile(authoredQuality)) {
    // Authored-INVALID: an error diagnostic, never a silent fallback
    // (spec §2.1's honest contract — the validator refuses it first; this
    // resolver restates it for boundaries that skipped that gate).
    qualityProfileId = null;
    diagnostics.push({
      code: "wb-production-quality-invalid",
      severity: "error",
      message: `qualityProfile "${String(authoredQuality).slice(0, 40)}" is not one of the quality profiles (${WHITEBOARD_QUALITY_PROFILE_IDS.join(", ")}) — refusing; fix the stamp or remove it.`,
    });
  } else {
    // Authored-valid: honored exactly as written.
    qualityProfileId = authoredQuality;
    qualityAuthored = true;
    effectiveQualityLaws = resolveQualityLaws(authoredQuality);
  }

  // ---- the artistic profile (kept distinct — spec §2.2) ----
  const artisticProfileId =
    typeof project.profile === "string" && project.profile ? project.profile : null;

  // ---- the intent (stored stamp > creation declaration > derivation) ----
  let intent: WhiteboardProductionIntent;
  const storedIntent = project.productionIntent;
  if (storedIntent !== undefined) {
    // The stored stamp is senior — the creation boundary wrote it.
    if (storedIntent === "legacy" || storedIntent === "draft" || storedIntent === "professional") {
      intent = storedIntent;
    } else {
      intent = authoredQuality === undefined ? "legacy" : qualityProfileId === WB_PROFESSIONAL_QUALITY_PROFILE ? "professional" : "draft";
      diagnostics.push({
        code: "wb-production-intent-invalid",
        severity: "error",
        message: `productionIntent "${String(storedIntent).slice(0, 40)}" is not one of legacy | draft | professional — refusing.`,
      });
    }
  } else if (opts.creationIntent !== undefined) {
    // The creation boundary's explicit declaration (the experimental
    // professional policy path — spec §5.5). A label, never a content
    // upgrade: if the built project carries no premium stamp the intent
    // declaration alone cannot turn laws on.
    intent = opts.creationIntent;
    if (opts.creationIntent === "professional" && qualityProfileId !== WB_PROFESSIONAL_QUALITY_PROFILE) {
      diagnostics.push({
        code: "wb-production-professional-without-premium",
        severity: "error",
        message: `Creation declared intent "professional" but the project does not ride "${WB_PROFESSIONAL_QUALITY_PROFILE}" — the professional configuration is incomplete (spec §5.4: resolve explicitly at creation or reject at admission).`,
      });
    }
  } else {
    intent =
      authoredQuality === undefined
        ? "legacy"
        : qualityProfileId === WB_PROFESSIONAL_QUALITY_PROFILE
          ? "professional"
          : "draft";
  }

  // ---- the professional pairing checks (spec §5.4's matrix rows) ----
  if (intent === "professional") {
    if (qualityProfileId === null) {
      diagnostics.push({
        code: "wb-production-professional-missing-quality",
        severity: "error",
        message:
          'The project declares intent "professional" but carries no qualityProfile — an invalid professional configuration cannot silently degrade (spec §5.3). Stamp "' +
          WB_PROFESSIONAL_QUALITY_PROFILE +
          '" or drop the intent.',
      });
    } else if (qualityProfileId !== WB_PROFESSIONAL_QUALITY_PROFILE) {
      diagnostics.push({
        code: "wb-production-professional-non-premium",
        severity: "error",
        message: `The project declares intent "professional" but rides "${qualityProfileId}" — a professional project rides the premium tier (no silent downgrade, spec §5.4).`,
      });
    }
    const implicitScenes = project.scenes.filter((s) => s.strokeChoreography === undefined);
    if (implicitScenes.length > 0) {
      diagnostics.push({
        code: "wb-production-professional-implicit-choreography",
        severity: "warning",
        message: `${implicitScenes.length} scene(s) carry no explicit strokeChoreography (${implicitScenes
          .slice(0, 5)
          .map((s) => `"${s.id}"`)
          .join(", ")}${implicitScenes.length > 5 ? ", …" : ""}) — resolved OFF. A professional project states its choreography explicitly (spec §5.4).`,
      });
    }
  }

  // ---- the scene choreography configuration: explicit in, explicit out ----
  const sceneConfigurations: WhiteboardSceneConfiguration[] = project.scenes.map((s) => ({
    sceneId: s.id,
    strokeChoreography: s.strokeChoreography === true,
  }));

  // ---- the origin (the header's origin honesty) ----
  const origin: ConfigurationOrigin =
    opts.originHint ??
    (qualityAuthored || storedIntent !== undefined ? "authored" : "legacy-compatibility");
  if (opts.originHint && qualityProfileId === null && storedIntent === undefined) {
    diagnostics.push({
      code: "wb-production-origin-hint-inert",
      severity: "info",
      message: `The caller declared origin "${opts.originHint}" but the project carries no authored production stamps — the hint is a label only; the legacy-off behavior stands (spec §5.5).`,
    });
  }

  return {
    schemaVersion: WB_PRODUCTION_CONFIG_SCHEMA_VERSION,
    intent,
    artisticProfileId,
    qualityProfileId,
    effectiveQualityLaws,
    sceneConfigurations,
    origin,
    diagnostics,
  };
}

// ---------------------------------------------------------------------------
// The admission boundary (spec §7.9 — validate BEFORE rendering).
// ---------------------------------------------------------------------------

/** The render admission verdict: a project whose resolved config carries an
 *  error diagnostic is refused with the verbatim diagnostics (fail-closed).
 *  PURE — the caller decides how to surface the refusal. */
export function admitWhiteboardProductionConfig(
  config: ResolvedWhiteboardProductionConfig
): { ok: boolean; errors: string[] } {
  const errors = config.diagnostics
    .filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// The capability evidence (spec §6 — configured ≠ executed).
// ---------------------------------------------------------------------------

export type WhiteboardCapabilityApplicability = "applicable" | "not-applicable" | "blocked";

/** One capability's execution evidence for ONE render (spec §6's
 *  CapabilityExecutionEvidence). A configured law is not necessarily an
 *  executed law — the receipt distinguishes the four honest states. */
export interface WhiteboardCapabilityExecutionEvidence {
  capabilityId: string;
  configured: boolean;
  applicability: WhiteboardCapabilityApplicability;
  executionCount: number;
  reason?: string;
}

/** The deterministic aggregate: one entry per law name (the closed law
 *  set), in the registry's declaration order — same input, same rows.
 *  Inputs are per-scene evidence rows already computed against the real
 *  execution data; this helper only folds them (pure, no re-derivation). */
export function aggregateWhiteboardCapabilityEvidence(
  rows: ReadonlyArray<WhiteboardCapabilityExecutionEvidence>
): WhiteboardCapabilityExecutionEvidence[] {
  const byId = new Map<string, WhiteboardCapabilityExecutionEvidence>();
  // WB-SPRINT-01B-R WP2 — the fold's reason can no longer contradict the
  // summed counts. The legacy fold kept the FIRST non-applicable reason, so
  // a mixed outcome (e.g. one scene's capacity row reports the typed
  // refusal while the others report acceptance) aggregated into a row
  // whose reason said "accepted" while the summed executionCount exposed
  // the refusal — the per-scene failure was concealed by prose that
  // disagreed with its own arithmetic. The fold now counts DISTINCT
  // reasons: agreeing rows keep the single reason byte-identical (the
  // legacy shape, pinned by the batteries); disagreeing rows fold into a
  // deterministic counted summary (insertion order, `n× reason`), so the
  // aggregate's prose always matches its counts.
  const reasonCountsById = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const prev = byId.get(row.capabilityId);
    if (!prev) {
      byId.set(row.capabilityId, { ...row });
      const counts = new Map<string, number>();
      if (row.reason) counts.set(row.reason, 1);
      reasonCountsById.set(row.capabilityId, counts);
      continue;
    }
    // Deterministic fold: execution counts sum; applicability escalates
    // blocked > applicable > not-applicable (one blocked instance blocks
    // the aggregate claim — an honest receipt never averages away a
    // refusal); reasons are counted, never averaged away.
    const rank: Record<WhiteboardCapabilityApplicability, number> = {
      "not-applicable": 0,
      applicable: 1,
      blocked: 2,
    };
    const applicability: WhiteboardCapabilityApplicability =
      rank[row.applicability] > rank[prev.applicability] ? row.applicability : prev.applicability;
    byId.set(row.capabilityId, {
      capabilityId: row.capabilityId,
      configured: prev.configured && row.configured,
      applicability,
      executionCount: prev.executionCount + row.executionCount,
      ...(prev.reason ?? row.reason ? { reason: prev.reason ?? row.reason } : {}),
    });
    const counts = reasonCountsById.get(row.capabilityId) as Map<string, number>;
    if (row.reason) counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
  }
  return [...byId.values()].map((row) => {
    const counts = reasonCountsById.get(row.capabilityId);
    if (!counts || counts.size <= 1) return row;
    const summary = [...counts.entries()].map(([reason, n]) => `${n}× ${reason}`).join(" · ");
    return { ...row, reason: summary };
  });
}

/** The law names whose evidence must appear in a receipt, in registry
 *  declaration order (the battery pins the completeness). */
export function whiteboardCapabilityIds(): WhiteboardQualityLawName[] {
  return Object.keys(WHITEBOARD_QUALITY_PROFILES[WHITEBOARD_QUALITY_PROFILE_IDS[2]].laws) as WhiteboardQualityLawName[];
}

// ---------------------------------------------------------------------------
// The per-scene evidence derivation (the seam render.ts + the preview ride).
//
// THE COUNT SEMANTICS (the receipt's honest vocabulary): executionCount is
// the number of times the law's GATE ran in this scene's execution path —
// per-stroke laws count pen events, per-travel laws count pen-up windows,
// per-scene compile laws count the one compile, camera laws count the
// produced travel keys. A gate that ran and declined still counts (its
// applicability/reason says what it saw); a gate that never ran is
// not-applicable or blocked with the reason — never a fabricated count.
// PURE: derived from the scene's ALREADY-PRODUCED execution data (the
// events the beat compiler emitted, the camera keys the director produced)
// — no second execution, no per-frame logging (spec §6).
// ---------------------------------------------------------------------------

/** The fx- family prefixes the beat compiler's rhetorical accent emits
 *  (beat-plan.ts RHETORICAL_MARK_RULES). A produced fx event IS the
 *  accent's execution receipt. */
const WB_RHETORICAL_ACCENT_PREFIX = "fx-";

export function capabilityEvidenceForScene(
  scene: WhiteboardScene,
  durationMs: number,
  events: AnimationEvent[],
  camKeys: CameraEvent[],
  config: ResolvedWhiteboardProductionConfig,
  // WP5 (Issue #120 defect 1) — the scheduler's TYPED §6 feasibility
  // report, threaded from the parallel choreography report map by the
  // production renderer (choreographyReportOf(events)). undefined = a
  // pre-WP5 caller shape (the report was never threaded — the row keeps
  // the legacy shape with an honest reason); null = the law rode but the
  // compile took a fallback path (no scheduler execution); present = the
  // verdict drives executionCount honestly.
  capacityFeasibility?: ScheduleFeasibilityReport | null
): WhiteboardCapabilityExecutionEvidence[] {
  const laws = config.effectiveQualityLaws;
  const penEvents = events.filter((e) => e.type === "draw_path" || e.type === "write_text");
  const penCount = penEvents.length;
  const travelWindows = penCount > 1 ? penCount - 1 : 0;
  const textEvents = events.filter((e) => e.type === "write_text");
  const drawEvents = events.filter((e) => e.type === "draw_path");
  const fillEvents = drawEvents.filter((e) => strokeVelocityRoleOf(e.pathId) === "fill");
  const fxAccents = events.filter((e) => e.assetId.startsWith(WB_RHETORICAL_ACCENT_PREFIX));
  const hasInk = penCount > 0;
  const cameraTravels = Math.max(0, camKeys.length - 1);
  const authoredCamera = scene.camera.length > 0;

  const row = (
    capabilityId: WhiteboardQualityLawName,
    evidence: { applicability: WhiteboardCapabilityApplicability; executionCount: number; reason?: string }
  ): WhiteboardCapabilityExecutionEvidence => ({
    capabilityId,
    configured: laws[capabilityId] === true,
    ...evidence,
  });

  // WP5 (Issue #120 defect 1) — the capacity row's verdict-aware shape.
  // undefined feasibility = a pre-WP5 caller (the report was never threaded)
  // → the legacy shape with an honest reason; null = the law rode but the
  // compile took a fallback path (no scheduler execution → 0); a typed
  // CONFLICT verdict → 0 + the conflict codes in the reason (never silently
  // "executed" while refused); feasible → 1.
  const capacityRow = (): {
    applicability: WhiteboardCapabilityApplicability;
    executionCount: number;
    reason?: string;
  } => {
    if (!(drawEvents.length > 0)) {
      return { applicability: "not-applicable", executionCount: 0, reason: "no draw strokes — nothing for the capacity negotiation to schedule" };
    }
    if (capacityFeasibility === undefined) {
      return {
        applicability: "applicable",
        executionCount: laws.capacityAwareScheduling ? 1 : 0,
        ...(laws.capacityAwareScheduling ? { reason: "pre-WP5 caller: the §6 feasibility report was not threaded — the verdict is unverified by this row" } : {}),
      };
    }
    if (capacityFeasibility === null) {
      return laws.capacityAwareScheduling
        ? {
            applicability: "applicable",
            executionCount: 0,
            reason: "the compile took the fallback path (traced-split/degenerate beats) — the capacity scheduler did not execute",
          }
        : {
            applicability: "applicable",
            executionCount: 0,
            reason: "the capacity law is off — no capacity compile ran",
          };
    }
    if (capacityFeasibility.verdict === "conflict") {
      const codes = capacityFeasibility.conflicts.map((c) => c.code).join(",") || "untyped";
      return {
        applicability: "applicable",
        executionCount: 0,
        reason: `the scheduler REFUSED this window (verdict conflict: ${codes}; requiredDrawingTimeMs ${capacityFeasibility.requiredDrawingTimeMs}ms vs availableDrawingTimeMs ${capacityFeasibility.availableDrawingTimeMs}ms) — the typed §6 conflict rides the receipt`,
      };
    }
    return {
      applicability: "applicable",
      executionCount: laws.capacityAwareScheduling ? 1 : 0,
      reason: `the scheduler accepted this window (verdict ${capacityFeasibility.verdict}; maxEffectiveVelocity ${Math.round(capacityFeasibility.maxEffectiveVelocity)} units/s)`,
    };
  };

  return [
    // Per-stroke orientation laws: the stable-tangent + pose-family
    // arithmetic runs inside handAt for EVERY pen event (timing.ts).
    row("tangentOrientation", {
      applicability: hasInk ? "applicable" : "not-applicable",
      executionCount: laws.tangentOrientation ? penCount : 0,
      ...(hasInk ? {} : { reason: "no pen events in this scene — nothing for the orientation laws to ride" }),
    }),
    row("poseFamilies", {
      applicability: hasInk ? "applicable" : "not-applicable",
      executionCount: laws.poseFamilies ? penCount : 0,
      ...(hasInk ? {} : { reason: "no pen events in this scene" }),
    }),
    // Per-travel law: the phased travel gate runs for every pen-up window
    // between consecutive pen events (timing.ts).
    row("easedTravel", {
      applicability: travelWindows > 0 ? "applicable" : "not-applicable",
      executionCount: laws.easedTravel ? travelWindows : 0,
      ...(travelWindows > 0
        ? {}
        : { reason: "no pen-up transitions in this scene (single stroke or empty board)" }),
    }),
    // The park decision runs once per scene with ink (the tail park).
    row("inkAwarePark", {
      applicability: hasInk ? "applicable" : "not-applicable",
      executionCount: laws.inkAwarePark && hasInk ? 1 : 0,
      ...(hasInk ? {} : { reason: "no ink to park beside" }),
    }),
    // The contact shadow is a compose-time element: one per scene with ink.
    row("contactShadow", {
      applicability: hasInk ? "applicable" : "not-applicable",
      executionCount: laws.contactShadow && hasInk ? 1 : 0,
      ...(hasInk ? {} : { reason: "no ink under the hand" }),
    }),
    // Per-travel law: the payload detour gate runs for every pen-up window;
    // the detour itself depends on the payload rects the window crosses.
    row("payloadOcclusion", {
      applicability: travelWindows > 0 ? "applicable" : "not-applicable",
      executionCount: laws.payloadOcclusion ? travelWindows : 0,
      ...(travelWindows > 0
        ? {}
        : { reason: "no pen-up transitions — the payload-detour gate never ran" }),
    }),
    // Pressure profiles: the width arithmetic rides every stroke the
    // applier composes (render.ts's roleRows gate).
    row("pressureProfiles", {
      applicability: hasInk ? "applicable" : "not-applicable",
      executionCount: laws.pressureProfiles ? penCount : 0,
      ...(hasInk ? {} : { reason: "no strokes to profile" }),
    }),
    // Glyph variants: glyph-outline text only (wb-page.ts compose gate).
    row("glyphVariants", {
      applicability: textEvents.length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.glyphVariants ? textEvents.length : 0,
      ...(textEvents.length > 0
        ? {}
        : { reason: "no supported glyph/text events in this scene" }),
    }),
    // The beat-compile laws: the compiler consumed the laws once per scene
    // (beat-plan.ts) — per-pause/marker detail rides the frame plan.
    row("microPauses", {
      applicability: penCount > 1 ? "applicable" : "not-applicable",
      executionCount: laws.microPauses && penCount > 1 ? 1 : 0,
      ...(penCount > 1 ? {} : { reason: "fewer than two strokes — no multi-beat window to pause inside" }),
    }),
    row("minorPropFastReveal", {
      applicability: scene.placements.length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.minorPropFastReveal && scene.placements.length > 0 ? 1 : 0,
      ...(scene.placements.length > 0 ? {} : { reason: "no placements — no prop share to compress" }),
    }),
    // The camera laws: the director's travel gate runs per produced key
    // beyond the first. BLOCKED when the scene carries AUTHORED keys —
    // the author's keys are senior (effectiveCameraKeys returns them
    // verbatim) and the content-directed lane (the laws' only consumer)
    // never ran. A blocked law is never reported executed.
    row("cameraArrivalHold", {
      applicability: authoredCamera ? "blocked" : cameraTravels > 0 ? "applicable" : "not-applicable",
      executionCount: laws.cameraArrivalHold && !authoredCamera ? cameraTravels : 0,
      ...(authoredCamera
        ? { reason: "authored camera keys are senior — the content-directed lane that consumes this law did not run" }
        : cameraTravels > 0
          ? {}
          : { reason: "no camera travel in this scene" }),
    }),
    row("cameraDistanceTravel", {
      applicability: authoredCamera ? "blocked" : cameraTravels > 0 ? "applicable" : "not-applicable",
      executionCount: laws.cameraDistanceTravel && !authoredCamera ? cameraTravels : 0,
      ...(authoredCamera
        ? { reason: "authored camera keys are senior — the content-directed lane that consumes this law did not run" }
        : cameraTravels > 0
          ? {}
          : { reason: "no camera travel in this scene" }),
    }),
    // The rhetorical accent: the HONEST count is the fx marks the compile
    // actually emitted (beat-plan.ts RHETORICAL_MARK_RULES → fx- events).
    row("rhetoricalAccents", {
      applicability: scene.narration.trim().length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.rhetoricalAccents ? fxAccents.length : 0,
      ...(scene.narration.trim().length > 0
        ? {}
        : { reason: "no narration — no rhetorical lens to classify" }),
    }),
    // ---- WB-03B — the drawing-performance capabilities (§5/§6/§9/§11).
    // Per-stroke: the velocity LUT gate runs for every draw_path event
    // (timing.ts — the ONE mapping the ink front and the hand share).
    row("naturalVelocity", {
      applicability: drawEvents.length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.naturalVelocity ? drawEvents.length : 0,
      ...(drawEvents.length > 0
        ? {}
        : { reason: "no draw strokes — text wipes keep penProgress (a wipe is a mask reveal, not a pen move)" }),
    }),
    // Per-travel: the connected-junction gate runs for every pen-up window.
    row("connectedPenFlow", {
      applicability: travelWindows > 0 ? "applicable" : "not-applicable",
      executionCount: laws.connectedPenFlow ? travelWindows : 0,
      ...(travelWindows > 0
        ? {}
        : { reason: "no pen-up transitions — nothing for the junction gate to classify" }),
    }),
    // Per-fill-guide: the sweep profile classifies the fill family.
    row("fillSweeps", {
      applicability: fillEvents.length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.fillSweeps ? fillEvents.length : 0,
      ...(fillEvents.length > 0
        ? {}
        : { reason: "no fill-guide strokes in this scene" }),
    }),
    // The exit decision: once per scene with ink (the tail law). BLOCKED
    // when the scene carries authored camera keys? No — the exit is a
    // TAIL law, orthogonal to the camera; blocked only when the scene has
    // no ink (nothing to exit from).
    row("handExit", {
      applicability: drawEvents.length > 0 ? "applicable" : "not-applicable",
      executionCount: laws.handExit && drawEvents.length > 0 ? 1 : 0,
      ...(drawEvents.length > 0 ? {} : { reason: "no ink — no hand journey to end" }),
    }),
    // WB-03B-S — the capacity negotiation: once per compile (the beat
    // compiler's ordered §4 options over the scene's draw demand; the
    // §6 feasibility contract rides the same compile). WP5 (Issue #120):
    // the row reads the scheduler's TYPED verdict — a refused window is
    // never counted as "executed".
    row("capacityAwareScheduling", capacityRow()),
  ];
}
