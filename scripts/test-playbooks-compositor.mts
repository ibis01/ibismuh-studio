#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Six — the ROW-LANE contract battery (compositor
 * family + slides).
 *
 *   node --import tsx scripts/test-playbooks-compositor.mts
 *   (wired into `npm run check` after the graphics2d batteries)
 *
 * The pins (the Phase One/5a gate's test plan applied to the row lanes):
 *   1. REGISTRY INTEGRITY — the five new records validate, declare their
 *      lanes, and agree with their bound settings; the whole registry
 *      (including the doc-lane records) still self-checks.
 *   2. ADAPTER TRANSLATION — the row bindings translate onto the EXISTING
 *      Video column vocabulary (motionMode/motionIntensity/…/brandAccent);
 *      the proposal is deterministic (same record → same proposal).
 *   3. FAIL-CLOSED ADAPTER — a doc-lane record is refused by BOTH row
 *      adapters; a junk value and an unknown setting path are typed
 *      errors, never drops.
 *   4. OVERRIDE VOCABULARY — validateCompositorOverride /
 *      validateSlidesOverride accept exactly the closed dotted paths and
 *      refuse everything else, per path (including the slides-only
 *      brand.accent boundary: a compositor-lane override of brand.accent
 *      is refused, a slides-lane override of it is accepted).
 *   5. REGISTRY VALIDATION TWIN — an out-of-vocabulary appliedDefault
 *      path, a phantom hard constraint, an expect/default disagreement
 *      and a non-"row-defaults" profiles list all FAIL record validation
 *      with readable messages (no duplicated authority drift).
 *   6. ENGINE-CATALOG PARITY — every bound value is a REAL member of the
 *      catalogs the render pipeline reads (motion modes/curves/intensity
 *      window, transition ids, music moods, duck intensities) and the
 *      slides accent survives sanitizeBrandAccent — the adapter cannot
 *      bind a value the engine would sanitize away.
 *   7. RESOLVER PRECEDENCE — a fresh row lands every default with
 *      playbook_default origin; authored and unknown_legacy values are
 *      preserved under the safe scopes; all-scenes restyles unknown_legacy
 *      but never authored; overrides land as authored writes.
 *   8. RESOLVER HARD CONSTRAINT — a row carrying a DIFFERENT value on the
 *      bound knob conflicts under EVERY scope with the record's corrective
 *      action; a matching value is enforced; a NULL row lets it land.
 *   9. RESOLVER IDEMPOTENCE + DETERMINISM — resolving the applied output
 *      again proposes ZERO changes; the same inputs produce the same hash
 *      twice; conflicting resolutions carry a hash but an EMPTY proposal.
 *  10. SCOPE + LANE LAWS — selected-scenes is invalid for row lanes; a
 *      doc-lane claim is refused; a lane the record does not declare is
 *      refused.
 *
 * Pure by construction: registry + adapters + resolver + catalogs are
 * client-safe data and pure functions — no DB, no DOM, no network.
 */

import {
  PLAYBOOK_REGISTRY,
  PLAYBOOK_CURRENT_VERSION,
  assertPlaybookRegistry,
  validatePlaybookRecord,
  type PlaybookRecord,
} from "../src/lib/ibismuh/playbooks/registry";
import {
  COMPOSITOR_ADAPTER_VERSION,
  SLIDES_ADAPTER_VERSION,
  COMPOSITOR_LANES,
  COMPOSITOR_PATH_TO_COLUMN,
  SLIDES_PATH_TO_COLUMN,
  adaptPlaybookForCompositor,
  adaptPlaybookForSlides,
  validateCompositorValue,
  validateSlidesValue,
  validateCompositorOverride,
  validateSlidesOverride,
} from "../src/lib/ibismuh/playbooks/adapter-compositor";
import {
  resolveRowPlaybook,
  seatableRowLanes,
  type RowSettingsSlice,
  type RowPlaybookResolution,
} from "../src/lib/ibismuh/playbooks/resolver-row";
import { MOTION_MODE_IDS, MOTION_CURVE_IDS, MOTION_INTENSITY_MIN, MOTION_INTENSITY_MAX } from "../src/lib/ibismuh/motion";
import { TRANSITION_IDS } from "../src/lib/ibismuh/transitions";
import { MUSIC_MOODS } from "../src/lib/ibismuh/types";
import { DUCK_INTENSITIES } from "../src/lib/ibismuh/audiomix-duck";
import { sanitizeBrandAccent } from "../src/lib/ibismuh/slides-brand";

let failed = false;
function ok(cond: boolean, msg: string): void {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failed = true;
    console.error(`  ✗ ${msg}`);
  }
}

const ROW_RECORD_IDS = ["cinematic-doc", "bold-social", "spotlight-ad", "calm-narration", "keynote-mono"];

const FRESH_ROW: RowSettingsSlice = {
  motionMode: null,
  motionIntensity: null,
  motionCurve: null,
  motionVary: null,
  transitionStyle: null,
  transitionDuration: null,
  musicMood: null,
  musicDucking: null,
  musicDuckingIntensity: null,
};

function recordOf(id: string): PlaybookRecord {
  const record = PLAYBOOK_REGISTRY[id]?.[PLAYBOOK_CURRENT_VERSION[id]];
  if (!record) throw new Error(`registry lost ${id}`);
  return record;
}

function resolveOrThrow(input: Parameters<typeof resolveRowPlaybook>[0]): RowPlaybookResolution {
  const resolution = resolveRowPlaybook(input);
  if (!resolution.ok) throw new Error(`resolution failed: ${resolution.message}`);
  return resolution;
}

async function main(): Promise<void> {
  console.log("\n◆ WB-PLAYBOOKS Phase Six — the row-lane contract battery");

  // =====================================================================
  console.log("\n◆ 1. REGISTRY INTEGRITY — five records, whole registry self-checks");
  // =====================================================================
  {
    assertPlaybookRegistry();
    ok(true, "the whole registry self-checks (including the five new records)");

    for (const id of ROW_RECORD_IDS) {
      const record = recordOf(id);
      const v = validatePlaybookRecord(record);
      ok(v.ok, `${id}@${record.version} validates (${v.errors.join("; ") || "clean"})`);
      ok(record.status === "published", `${id} is published`);
    }
    ok(PLAYBOOK_REGISTRY["cinematic-doc"]["1.0.0"].lanes.join(",") === "story,classic", "cinematic-doc declares story+classic");
    ok(PLAYBOOK_REGISTRY["bold-social"]["1.0.0"].lanes.join(",") === "story,classic,character", "bold-social declares story+classic+character");
    ok(PLAYBOOK_REGISTRY["calm-narration"]["1.0.0"].lanes.join(",") === "classic", "calm-narration declares classic only");
    ok(PLAYBOOK_REGISTRY["keynote-mono"]["1.0.0"].lanes.join(",") === "slides", "keynote-mono declares slides only");
    ok(PLAYBOOK_REGISTRY["spotlight-ad"]["1.0.0"].profiles.join(",") === "row-defaults", "spotlight-ad references the row-defaults authority");
    // The doc-lane records are untouched.
    ok(PLAYBOOK_REGISTRY["classic-ink"]["1.0.0"].lanes.join(",") === "whiteboard", "classic-ink is unchanged (whiteboard)");
    ok(PLAYBOOK_REGISTRY["clarity-motion"]["1.0.0"].lanes.join(",") === "graphics2d", "clarity-motion is unchanged (graphics2d)");
  }

  // =====================================================================
  console.log("\n◆ 2. ADAPTER TRANSLATION — row-vocabulary proposals, deterministic");
  // =====================================================================
  {
    const doc = recordOf("cinematic-doc");
    const a1 = adaptPlaybookForCompositor(doc);
    const a2 = adaptPlaybookForCompositor(doc);
    ok(a1.ok && a2.ok, "cinematic-doc translates");
    if (a1.ok && a2.ok) {
      ok(JSON.stringify(a1.proposal) === JSON.stringify(a2.proposal), "the proposal is deterministic (byte-stable)");
      ok(a1.proposal.motionMode === "pan", "motion.mode → motionMode = pan");
      ok(a1.proposal.motionIntensity === 8, "motion.intensity → motionIntensity = 8");
      ok(a1.proposal.transitionStyle === "fadeblack", "transition.style → transitionStyle = fadeblack");
      ok(a1.proposal.transitionDuration === 1.0, "transition.durationSec → transitionDuration = 1.0");
      ok(a1.proposal.musicMood === "cinematic", "music.mood → musicMood = cinematic");
      ok(a1.proposal.musicDucking === true && a1.proposal.musicDuckingIntensity === "standard", "ducking block translates");
      ok(!("brandAccent" in a1.proposal), "the compositor proposal never carries brandAccent");
    }

    const mono = adaptPlaybookForSlides(recordOf("keynote-mono"));
    ok(mono.ok, "keynote-mono translates through the slides adapter");
    if (mono.ok) {
      ok(mono.proposal.brandAccent === "#0d0d0f", "brand.accent → brandAccent = #0d0d0f (sanitized)");
      ok(mono.proposal.transitionStyle === "cut", "the deck grammar rides transitionStyle");
    }

    const monoOnCompositor = adaptPlaybookForCompositor(recordOf("keynote-mono"));
    ok(!monoOnCompositor.ok, "the compositor adapter refuses the slides-only record");
  }

  // =====================================================================
  console.log("\n◆ 3. FAIL-CLOSED ADAPTER — typed errors, never silent drops");
  // =====================================================================
  {
    const refused = adaptPlaybookForSlides(recordOf("cinematic-doc"));
    ok(!refused.ok, "the slides adapter refuses a non-slides record");
    const refused2 = adaptPlaybookForCompositor(recordOf("classic-ink"));
    ok(!refused2.ok, "the compositor adapter refuses a whiteboard record");

    const junk = validateCompositorValue("motion.intensity", 45);
    ok(!junk.ok, `an out-of-window intensity is a typed error (${junk.ok ? "" : junk.reason.slice(0, 60)})`);
    const junkMode = validateCompositorValue("motion.mode", "spiral");
    ok(!junkMode.ok, "an unknown motion mode is a typed error");
    const junkTransition = validateCompositorValue("transition.style", "spiralwipe");
    ok(!junkTransition.ok, "an unknown transition is a typed error");
    const junkMood = validateCompositorValue("music.mood", "funk");
    ok(!junkMood.ok, "an unknown mood is a typed error");
    const junkDuck = validateCompositorValue("music.duckingIntensity", "extreme");
    ok(!junkDuck.ok, "an unknown duck intensity is a typed error");
    const unknownPath = validateCompositorValue("scene.art", "noir");
    ok(!unknownPath.ok, "an unknown setting path is a typed error (never a drop)");
    const junkAccent = validateSlidesValue("brand.accent", "not-a-color");
    ok(!junkAccent.ok, "a junk accent is a typed error on the slides lane");
    const threeHex = validateSlidesValue("brand.accent", "#abc");
    ok(threeHex.ok && threeHex.value === "#aabbcc", "a 3-digit accent expands through the house sanitizer");
  }

  // =====================================================================
  console.log("\n◆ 4. OVERRIDE VOCABULARY — closed paths, lane boundaries");
  // =====================================================================
  {
    const good = validateCompositorOverride("transition.style", "fade");
    ok(good.ok, "a compositor override of transition.style is accepted");
    const accentOnCompositor = validateCompositorOverride("brand.accent", "#112233");
    ok(!accentOnCompositor.ok, "brand.accent is NOT a compositor-lane override (slides-only knob)");
    const accentOnSlides = validateSlidesOverride("brand.accent", "#112233");
    ok(accentOnSlides.ok, "brand.accent IS a slides-lane override");
    const mood = validateSlidesOverride("music.mood", "calm");
    ok(mood.ok, "the shared music.mood vocabulary rides the slides lane too");
    const junk = validateCompositorOverride("music.mood", "funk");
    ok(!junk.ok, "a junk override value is refused");
    const junkPath = validateCompositorOverride("scene.art", "noir");
    ok(!junkPath.ok, "an unknown override path is refused");
    ok(
      Object.keys(SLIDES_PATH_TO_COLUMN).length === Object.keys(COMPOSITOR_PATH_TO_COLUMN).length + 1,
      "the slides vocabulary is exactly the compositor vocabulary + brand.accent"
    );
  }

  // =====================================================================
  console.log("\n◆ 5. REGISTRY VALIDATION TWIN — vocabulary drift fails validation");
  // =====================================================================
  {
    const base = recordOf("cinematic-doc");
    const clone = (mutate: (r: PlaybookRecord) => void): PlaybookRecord => {
      const copy = JSON.parse(JSON.stringify(base, (k, v) => (k === "__proto__" ? undefined : v))) as PlaybookRecord;
      mutate(copy);
      return copy;
    };

    const badPath = clone((r) => {
      r.settings.appliedDefaults["made.up.path"] = "x";
    });
    const v1 = validatePlaybookRecord(badPath);
    ok(!v1.ok && v1.errors.some((e) => e.includes("made.up.path")), "an out-of-vocabulary appliedDefault fails validation");

    const badProfiles = clone((r) => {
      r.profiles = ["classic-whiteboard"];
    });
    const v2 = validatePlaybookRecord(badProfiles);
    ok(!v2.ok && v2.errors.some((e) => e.includes("row-defaults")), "a non-row-defaults profiles list fails validation");

    // The constraint stays but the bound default is removed — a constraint
    // must guard a setting the record itself binds (no phantom constraints).
    const phantom = clone((r) => {
      delete r.settings.appliedDefaults["transition.style"];
    });
    const v3 = validatePlaybookRecord(phantom);
    ok(!v3.ok && v3.errors.some((e) => e.includes("phantom") || e.includes("guard")), "a phantom hard constraint fails validation");

    const disagree = clone((r) => {
      r.settings.hardConstraints = [
        { path: "transition.style", expect: "cut", enforcement: "block-with-corrective-action", corrective: "clear it" },
      ];
    });
    const v4 = validatePlaybookRecord(disagree);
    ok(!v4.ok && v4.errors.some((e) => e.includes("disagrees")), "an expect/default disagreement fails validation");

    const slidesPathOnCompositor = clone((r) => {
      r.settings.appliedDefaults["brand.accent"] = "#112233";
    });
    const v5 = validatePlaybookRecord(slidesPathOnCompositor);
    ok(!v5.ok && v5.errors.some((e) => e.includes("brand.accent")), "a slides-only path on a compositor record fails validation");
  }

  // =====================================================================
  console.log("\n◆ 6. ENGINE-CATALOG PARITY — every bound value is a REAL member");
  // =====================================================================
  {
    for (const id of ROW_RECORD_IDS) {
      const record = recordOf(id);
      const isSlides = record.lanes.includes("slides");
      const adapted = isSlides ? adaptPlaybookForSlides(record) : adaptPlaybookForCompositor(record);
      ok(adapted.ok, `${id} translates (adapter-level parity)`);
      if (!adapted.ok) continue;
      for (const [column, value] of Object.entries(adapted.proposal)) {
        switch (column) {
          case "motionMode":
            ok(MOTION_MODE_IDS.includes(String(value)), `${id}: motionMode "${value}" is a REAL motion mode`);
            break;
          case "motionIntensity": {
            const n = Number(value);
            ok(Number.isInteger(n) && n >= MOTION_INTENSITY_MIN && n <= MOTION_INTENSITY_MAX, `${id}: motionIntensity ${value} is in the engine window`);
            break;
          }
          case "motionCurve":
            ok(MOTION_CURVE_IDS.includes(String(value)), `${id}: motionCurve "${value}" is a REAL curve`);
            break;
          case "transitionStyle":
            ok(TRANSITION_IDS.has(String(value) as never), `${id}: transitionStyle "${value}" is a REAL transition`);
            break;
          case "transitionDuration": {
            const n = Number(value);
            ok(n >= 0.2 && n <= 1.5, `${id}: transitionDuration ${value} is in the blend window`);
            break;
          }
          case "musicMood":
            ok(MUSIC_MOODS.some((m) => m.id === value), `${id}: musicMood "${value}" is a REAL mood`);
            break;
          case "musicDucking":
            ok(typeof value === "boolean", `${id}: musicDucking is a boolean`);
            break;
          case "musicDuckingIntensity":
            ok(DUCK_INTENSITIES.some((d) => d.id === value), `${id}: ducking intensity "${value}" is a REAL intensity`);
            break;
          case "brandAccent":
            ok(sanitizeBrandAccent(value) === value, `${id}: brandAccent "${value}" survives the house sanitizer verbatim`);
            break;
        }
      }
    }
    ok(COMPOSITOR_LANES.join(",") === "classic,story,character", "the compositor family is classic+story+character");
    ok(COMPOSITOR_ADAPTER_VERSION !== SLIDES_ADAPTER_VERSION, "the two adapters carry distinct identities");
  }

  // =====================================================================
  console.log("\n◆ 7. RESOLVER PRECEDENCE — fresh row lands; authored preserved");
  // =====================================================================
  {
    const fresh = resolveOrThrow({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    const freshChanges = fresh.changes ?? [];
    ok(freshChanges.length === 9, `a fresh row lands all nine defaults (${freshChanges.length})`);
    ok(freshChanges.every((c) => c.origin === "playbook_default"), "every landing carries playbook_default origin");
    ok(fresh.proposed?.motionMode === "pan" && fresh.proposed?.transitionStyle === "fadeblack", "the proposal carries the direction's values");
    ok(!("brandAccent" in (fresh.proposed ?? {})), "the story-lane proposal never touches brandAccent");
    ok(fresh.resolutionHash?.startsWith("wbresr1-"), "the row hash carries the wbresr1- prefix");
    ok(fresh.meta?.playbook?.adapterVersion === COMPOSITOR_ADAPTER_VERSION, "the receipt names the compositor adapter");
    ok((fresh.enforced ?? []).some((e) => e.path === "transition.style"), "the hard constraint reports ENFORCED on a fresh row (it landed)");

    // An unknown_legacy row (values present, no receipt): preserved under
    // the safe scope, restyled under all-scenes.
    const legacyRow: RowSettingsSlice = { ...FRESH_ROW, transitionStyle: "wipeleft", motionMode: "zoom" };
    const safe = resolveOrThrow({
      row: legacyRow,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(!safe.ok || (safe.conflicts ?? []).length > 0, "the legacy row CONFLICTS on the bound knob (a different transition stamp)");
    // The conflict is the hard constraint, NOT the advisory knobs — clear
    // the constraint and the advisory knobs ride the preservation law.
    const nonConstraint = resolveOrThrow({
      row: { ...FRESH_ROW, musicMood: "funk".replace("funk", "calm") },
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(
      (nonConstraint.preserved ?? []).some((p) => p.path === "music.mood" && p.origin === "unknown_legacy"),
      "an unknown_legacy music mood is PRESERVED under the safe scope"
    );
    ok(
      (nonConstraint.changes ?? []).some((c) => c.path === "transition.style"),
      "the constraint knob still lands when its own column is null"
    );
    const broad = resolveOrThrow({
      row: { ...FRESH_ROW, musicMood: "calm" },
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "all-scenes",
    });
    ok(
      (broad.changes ?? []).some((c) => c.path === "music.mood" && c.origin === "playbook_default"),
      "all-scenes restyles the unknown_legacy mood"
    );

    // An AUTHORED value (explicit receipt provenance) is preserved under
    // EVERY scope — even all-scenes.
    const authoredRow: RowSettingsSlice = { ...FRESH_ROW, musicMood: "calm" };
    const authoredBroad = resolveOrThrow({
      row: authoredRow,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "all-scenes",
      provenance: { "music.mood": "authored" },
    });
    ok(
      !(authoredBroad.changes ?? []).some((c) => c.path === "music.mood") &&
        (authoredBroad.preserved ?? []).some((p) => p.path === "music.mood" && p.origin === "authored"),
      "an authored mood is preserved even under all-scenes"
    );

    // An override IS an authored write.
    const overrideRun = resolveOrThrow({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
      overrides: { "music.mood": "emotional" },
    });
    ok(
      (overrideRun.changes ?? []).some((c) => c.path === "music.mood" && c.to === "emotional" && c.origin === "authored"),
      "an override lands as an authored write"
    );
    ok((overrideRun.overrides ?? []).some((o) => o.path === "music.mood"), "the override is echoed");
  }

  // =====================================================================
  console.log("\n◆ 8. RESOLVER HARD CONSTRAINT — conflict, enforcement, clearing");
  // =====================================================================
  {
    const conflict = resolveOrThrow({
      row: { ...FRESH_ROW, transitionStyle: "wipeleft" },
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    const conflicts = conflict.conflicts ?? [];
    ok(conflicts.length === 1 && conflicts[0]?.path === "transition.style", "a different transition stamp conflicts");
    ok((conflicts[0]?.corrective ?? "").includes("null"), "the corrective action names the clearing pick");
    ok(Object.keys(conflict.proposed ?? {}).length === 0, "a conflicted resolution proposes NOTHING");
    ok((conflict.changes ?? []).length === 0, "a conflicted resolution changes NOTHING");

    const broadConflict = resolveOrThrow({
      row: { ...FRESH_ROW, transitionStyle: "wipeleft" },
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "all-scenes",
    });
    ok((broadConflict.conflicts ?? []).length === 1, "the hard constraint conflicts under ALL-SCENES too (never silently rebound)");

    const matching = resolveOrThrow({
      row: { ...FRESH_ROW, transitionStyle: "fadeblack" },
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(
      (matching.enforced ?? []).some((e) => e.path === "transition.style" && e.reason.includes("Already satisfied")),
      "a matching constraint value is ENFORCED (already satisfied)"
    );
    ok(!(matching.changes ?? []).some((c) => c.path === "transition.style"), "the matching knob proposes no write");
  }

  // =====================================================================
  console.log("\n◆ 9. RESOLVER IDEMPOTENCE + DETERMINISM — zero changes, stable hash");
  // =====================================================================
  {
    const first = resolveOrThrow({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    // Simulate the apply: patch the row + persist the receipt provenance.
    const appliedRow: RowSettingsSlice = { ...FRESH_ROW };
    for (const [column, value] of Object.entries(first.proposed ?? {})) {
      (appliedRow as Record<string, unknown>)[column] = value;
    }
    const second = resolveOrThrow({
      row: appliedRow,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
      provenance: first.meta?.provenance,
    });
    ok((second.changes ?? []).length === 0, `re-resolving the applied output proposes ZERO changes (${(second.changes ?? []).length})`);

    const again = resolveRowPlaybook({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(again.ok && again.resolutionHash === first.resolutionHash, "the same inputs produce the same hash (determinism)");

    const slidesFirst = resolveOrThrow({
      row: { ...FRESH_ROW, brandAccent: null },
      playbookId: "keynote-mono",
      playbookVersion: "1.0.0",
      lane: "slides",
      applyScope: "unmodified-only",
    });
    ok(slidesFirst.resolutionHash?.startsWith("wbresr1-"), "the slides resolution rides the same row hash vocabulary");
    ok(slidesFirst.meta?.playbook?.adapterVersion === SLIDES_ADAPTER_VERSION, "the slides receipt names the slides adapter");
  }

  // =====================================================================
  console.log("\n◆ 10. SCOPE + LANE LAWS — typed refusals");
  // =====================================================================
  {
    const selected = resolveRowPlaybook({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "selected-scenes",
      sceneIds: ["s1"],
    });
    ok(!selected.ok && selected.code === "invalid_scope", "selected-scenes is invalid for row lanes (typed)");

    const whiteboardClaim = resolveRowPlaybook({
      row: FRESH_ROW,
      playbookId: "cinematic-doc",
      playbookVersion: "1.0.0",
      lane: "whiteboard",
      applyScope: "unmodified-only",
    });
    ok(!whiteboardClaim.ok && whiteboardClaim.code === "unsupported_lane", "a doc-lane claim is refused with a pointer");

    const wrongRecord = resolveRowPlaybook({
      row: FRESH_ROW,
      playbookId: "calm-narration",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(!wrongRecord.ok && wrongRecord.code === "unsupported_lane", "a record that does not declare the claimed lane is refused");

    const unknown = resolveRowPlaybook({
      row: FRESH_ROW,
      playbookId: "no-such-direction",
      playbookVersion: "1.0.0",
      lane: "story",
      applyScope: "unmodified-only",
    });
    ok(!unknown.ok && unknown.code === "unknown_playbook", "an unknown playbook id fails safely");

    ok(JSON.stringify(seatableRowLanes("script", "kenburns")) === '["classic"]', "script rows seat classic");
    ok(JSON.stringify(seatableRowLanes("story", "slides")) === '["slides"]', "slides rows seat slides");
    ok(JSON.stringify(seatableRowLanes("story", "kenburns")) === '["story","character"]', "story+kenburns seats the ambiguous pair");
    ok(JSON.stringify(seatableRowLanes("story", "whiteboard")) === "[]", "whiteboard rows seat nothing here (their own path)");
  }

  console.log(failed ? "\n  RESULT: FAIL" : "\n  RESULT: PASS — the row-lane contract battery");
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
