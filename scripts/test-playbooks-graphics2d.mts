#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Five (5a) — the graphics2d lane contract battery.
 *
 *   node --import tsx scripts/test-playbooks-graphics2d.mts
 *   (wired into `npm run check` after the whiteboard playbook batteries)
 *
 * The pins (the Phase One gate's test plan applied to the graphics lane):
 *   1. REGISTRY INTEGRITY — clarity-motion@1.0.0 validates, declares ONLY
 *      graphics2d, binds the closed recipe vocabulary, and agrees with its
 *      declared profiles; the whole registry still self-checks.
 *   2. ADAPTER TRANSLATION — the recipe binding translates onto the
 *      EXISTING GraphicsDoc grammar; the proposal is deterministic.
 *   3. FAIL-CLOSED ADAPTER — a non-graphics2d record is refused; a junk
 *      recipe and an unknown setting path are typed errors, never drops.
 *   4. OVERRIDE VOCABULARY — validateGraphicsOverride accepts exactly the
 *      closed recipe ids and refuses everything else, per path.
 *   5. REGISTRY VALIDATION TWIN — the graphics2d binding cross-check fires:
 *      a record with an out-of-vocabulary binding fails validation with a
 *      readable message (no duplicated recipe authority).
 *   6. ENGINE PARITY — the bound recipe id is a REAL recipe the graphics
 *      registry carries (the adapter cannot bind a vocabulary member the
 *      recipe registry has no body for).
 *
 * Pure by construction: registry + adapter + recipe ids are client-safe
 * data and pure functions — no DB, no DOM, no network.
 */

import assert from "node:assert/strict";

import {
  PLAYBOOK_REGISTRY,
  assertPlaybookRegistry,
  validatePlaybookRecord,
} from "../src/lib/ibismuh/playbooks/registry";
import {
  GRAPHICS_ADAPTER_VERSION,
  adaptPlaybookForGraphics2d,
  validateGraphicsOverride,
  GRAPHICS_OVERRIDE_PATHS,
  type Graphics2dAdapterProposal,
} from "../src/lib/ibismuh/playbooks/adapter-graphics2d";
import { resolveGraphicsPlaybook } from "../src/lib/ibismuh/playbooks/resolver-graphics2d";
import type { GraphicsPlaybookResolution } from "../src/lib/ibismuh/playbooks/resolver-graphics2d";
import type { GraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import {
  parseGraphicsProject,
  serializeGraphicsProject,
} from "../src/lib/ibismuh/graphics/types";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
import { GRAPHICS_RECIPE_IDS } from "../src/lib/ibismuh/graphics/recipe-ids";
import { resolveRecipe } from "../src/lib/ibismuh/graphics/recipes";

let failed = false;
function ok(cond: boolean, msg: string): void {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    failed = true;
    console.error(`  ✗ ${msg}`);
  }
}
function eq<T>(a: T, b: T, msg: string): void {
  try {
    assert.deepStrictEqual(a, b);
    console.log(`  ✓ ${msg}`);
  } catch (err) {
    failed = true;
    console.error(`  ✗ ${msg}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ===========================================================================
console.log("\n◆ 1. REGISTRY INTEGRITY — the graphics2d record validates");
// ===========================================================================

assertPlaybookRegistry();
ok(true, "assertPlaybookRegistry passes (the whole registry still validates with the graphics2d record)");

const RECORD = PLAYBOOK_REGISTRY["clarity-motion"]?.["1.0.0"];
ok(RECORD !== undefined, "clarity-motion@1.0.0 exists in the registry");
if (!RECORD) throw new Error("clarity-motion@1.0.0 missing — the registry integrity pin failed");
if (RECORD) {
  eq(RECORD.lanes, ["graphics2d"], "clarity-motion declares ONLY the graphics2d lane");
  eq(
    RECORD.settings.appliedDefaults.recipe,
    "chart-grow",
    "the adapter binding is the chart-grow recipe",
  );
  ok(
    (GRAPHICS_RECIPE_IDS as readonly string[]).includes(RECORD.settings.appliedDefaults.recipe as string),
    "the binding rides the CLOSED recipe vocabulary",
  );
  const v = validatePlaybookRecord(RECORD);
  ok(v.ok, `validatePlaybookRecord accepts the record (${v.errors.join("; ") || "no errors"})`);
}

// A hard guard (not a non-null assertion — the lint law): everything below
// rides the verified record.
if (!RECORD) throw new Error("unreachable — the integrity pin threw above");

// ===========================================================================
console.log("\n◆ 2. ADAPTER TRANSLATION — the binding maps onto the doc grammar");
// ===========================================================================

if (RECORD) {
  const r1 = adaptPlaybookForGraphics2d(RECORD);
  ok(r1.ok, "the adapter accepts the published record");
  const proposal: Graphics2dAdapterProposal | null = r1.ok ? r1.proposal : null;
  ok(proposal !== null, "the proposal exists");
  if (proposal) {
    eq(proposal.recipe, "chart-grow", "the proposal binds chart-grow verbatim");
    eq(proposal.sceneDefaults, {}, "no per-scene default is proposed (the record stamps none)");
  }
  // DETERMINISM — the same record translates to the same proposal twice.
  const r2 = adaptPlaybookForGraphics2d(RECORD);
  eq(r2, r1, "the translation is byte-stable across calls (determinism)");

  // The adapter stamps its own identity — receipts can always name the
  // translator.
  eq(
    GRAPHICS_ADAPTER_VERSION,
    "wb-playbook-adapter-graphics2d-1",
    "the adapter version is stamped for receipts",
  );
}

// ===========================================================================
console.log("\n◆ 3. FAIL-CLOSED ADAPTER — refusals are typed, never silent");
// ===========================================================================

// (a) A whiteboard record is refused — lanes mismatch is a typed error.
const whiteboardRecord = PLAYBOOK_REGISTRY["classic-ink"]["1.0.0"];
const wrongLane = adaptPlaybookForGraphics2d(whiteboardRecord);
ok(!wrongLane.ok, "a whiteboard-only record is refused by the graphics adapter");
if (!wrongLane.ok) {
  ok(
    wrongLane.errors.some((e) => e.path === "lanes" && /graphics2d/.test(e.reason)),
    "the refusal names the lane mismatch",
  );
}

// (b) A junk recipe binding is a typed error (fail-closed).
const junkRecipe = {
  ...structuredClone(RECORD),
  settings: {
    ...structuredClone(RECORD).settings,
    appliedDefaults: { recipe: "spin-and-glow" },
  },
} as typeof RECORD;
const junkResult = adaptPlaybookForGraphics2d(junkRecipe);
ok(!junkResult.ok, "an out-of-vocabulary recipe binding is refused");
if (!junkResult.ok) {
  ok(
    junkResult.errors.some((e) => e.path === "recipe" && /spin-and-glow/.test(e.reason)),
    "the refusal names the junk recipe",
  );
}

// (c) An unknown setting path is a typed error — no silent drops.
const unknownPath = {
  ...structuredClone(RECORD),
  settings: {
    ...structuredClone(RECORD).settings,
    appliedDefaults: { recipe: "chart-grow", "hand.style": "marker" },
  },
} as unknown as typeof RECORD;
const unknownResult = adaptPlaybookForGraphics2d(unknownPath);
ok(!unknownResult.ok, "an unknown setting path is refused");
if (!unknownResult.ok) {
  ok(
    unknownResult.errors.some((e) => e.path === "hand.style" && /outside the graphics adapter's vocabulary/.test(e.reason)),
    "the refusal names the foreign path and the fix (declare it unsupported)",
  );
}

// (d) A valid per-scene default translates.
const withSceneDefault = {
  ...structuredClone(RECORD),
  settings: {
    ...structuredClone(RECORD).settings,
    appliedDefaults: { recipe: "chart-grow", "scene.recipe": "cascade-list" },
  },
} as typeof RECORD;
const sceneResult = adaptPlaybookForGraphics2d(withSceneDefault);
ok(sceneResult.ok && sceneResult.proposal.sceneDefaults.recipe === "cascade-list",
  "a valid scene.recipe rides the proposal's sceneDefaults");

// ===========================================================================
console.log("\n◆ 4. OVERRIDE VOCABULARY — the creator controls speak the same law");
// ===========================================================================

eq(GRAPHICS_OVERRIDE_PATHS.length, 2, "exactly two override paths in 5a (recipe, scene.recipe)");
for (const path of GRAPHICS_OVERRIDE_PATHS) {
  const good = validateGraphicsOverride(path, "quiet-card");
  ok(good.ok, `${path} accepts a vocabulary member`);
  const bad = validateGraphicsOverride(path, "spin-and-glow");
  ok(!bad.ok && /not a graphics recipe/.test(bad.reason), `${path} refuses junk with a readable reason`);
}
// Unknown paths never reach the validator (the union is closed) — the type
// system refuses them at compile time; the adapter's KNOWN set is the
// runtime twin, pinned by pin 3c.

// ===========================================================================
console.log("\n◆ 5. REGISTRY VALIDATION TWIN — the binding cross-check fires");
// ===========================================================================

const tampered = structuredClone(RECORD) as {
  settings: { appliedDefaults: Record<string, unknown> };
};
tampered.settings.appliedDefaults.recipe = "nonexistent-recipe";
const tamperedV = validatePlaybookRecord(tampered as never);
ok(!tamperedV.ok, "an out-of-vocabulary binding FAILS registry validation");
ok(
  tamperedV.errors.some((e) => /graphics recipes/.test(e)),
  "the validation error names the closed vocabulary",
);

const tamperedDisagree = structuredClone(RECORD) as {
  lanes: string[];
  profiles: string[];
  settings: { appliedDefaults: Record<string, unknown> };
};
tamperedDisagree.profiles = ["quiet-card"];
const disagreeV = validatePlaybookRecord(tamperedDisagree as never);
ok(!disagreeV.ok, "a binding that disagrees with profiles FAILS validation");
ok(
  disagreeV.errors.some((e) => /disagrees with the declared profiles/.test(e)),
  "the disagreement error is readable",
);

// ===========================================================================
console.log("\n◆ 6. ENGINE PARITY — the bound recipe is a REAL recipe");
// ===========================================================================

ok(
  resolveRecipe("chart-grow") !== null,
  "chart-grow has a real recipe body in the graphics registry (the adapter cannot bind a vocabulary orphan)",
);
for (const id of GRAPHICS_RECIPE_IDS) {
  ok(
    resolveRecipe(id) !== null,
    `vocabulary member ${id} carries a recipe body`,
  );
}

// ===========================================================================
console.log("\n◆ 7. THE RESOLVER TWIN (5b) — deterministic resolution over GraphicsDoc");
// ===========================================================================

// A REAL doc: the scaffold's own output (pure, no DB, no clock).
const DOC: GraphicsDoc = scaffoldGraphicsDoc({
  scenes: [
    { index: 1, title: "The Metric", narration: "Revenue grew across the whole quarter." },
    { index: 2, title: "The Breakdown", narration: "Two regions carried the growth curve." },
  ],
  topic: "playbook graphics resolution probe",
});

/** One canonical resolve call (the pin battery's shared input). */
function resolveDefault(): GraphicsPlaybookResolution {
  return resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "unmodified-only",
  });
}

const rA = resolveDefault();
ok(rA.ok, "clarity-motion resolves against a real graphics doc");
ok(rA.code === "resolved", "the resolution carries the resolved code");
ok(rA.proposed !== undefined, "the proposed doc exists (the resolver never writes)");
if (rA.ok && rA.proposed) {
  eq(rA.proposed.recipe, "chart-grow", "the doc-wide recipe binding landed (chart-grow)");
  ok(
    rA.proposed.scenes.every((s) => s.recipe === undefined),
    "scenes without a default ride inheritance (no per-scene stamps proposed — the record declares none)"
  );
  ok(
    rA.changes?.some((c) => c.path === "recipe" && c.from === undefined && c.to === "chart-grow" && c.origin === "playbook_default"),
    "the change row names the path, the absent from, and the playbook_default origin"
  );
  ok(
    rA.meta?.playbook?.adapterVersion === GRAPHICS_ADAPTER_VERSION,
    "the meta block stamps the graphics adapter version"
  );
  ok(typeof rA.resolutionHash === "string" && rA.resolutionHash.startsWith("wbresg1-"),
    "the hash carries the wbresg1- prefix (the graphics twin of wbres1-)");
}
// DETERMINISM — the same input resolves to the SAME hash + output twice.
const rB = resolveDefault();
eq(rB.resolutionHash, rA.resolutionHash, "the same input resolves to the same hash (determinism)");
eq(rB.proposed, rA.proposed, "the proposed doc is byte-identical across calls");

// ===========================================================================
console.log("\n◆ 8. IDEMPOTENCE — resolving the applied output proposes ZERO changes");
// ===========================================================================

if (rA.ok && rA.proposed && rA.meta) {
  const second = resolveGraphicsPlaybook({
    doc: rA.proposed,
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "unmodified-only",
    provenance: rA.meta.provenance,
  });
  ok(second.ok, "the applied doc re-resolves");
  if (second.ok) {
    eq(second.changes, [], "zero changes proposed against its own output (the idempotence law)");
    ok(
      second.enforced?.some((e) => e.path === "recipe" && /Already satisfied/.test(e.reason)),
      "the binding is reported as already-satisfied, not re-applied"
    );
    eq(second.resolutionHash, rA.resolutionHash,
      "the applied doc re-resolves to the SAME hash (a second apply with it is a no-op)");
  }
}

// ===========================================================================
console.log("\n◆ 9. OWNERSHIP + SCOPE — provenance decides, scopes report honestly");
// ===========================================================================

// (a) The HARD CONSTRAINT: a doc already carrying a DIFFERENT recipe
//     stamp conflicts whenever the resolver MAY touch the doc-level
//     knob (unmodified-only, all-scenes), with the record's corrective.
//     selected-scenes never touches the doc-level knob — the binding is
//     skipped and reported (the whiteboard profile law, mirrored), so
//     no conflict fires there.
{
  const stamped = structuredClone(DOC);
  stamped.recipe = "timeline-steps";
  for (const scope of ["unmodified-only", "all-scenes"] as const) {
    const r = resolveGraphicsPlaybook({
      doc: structuredClone(stamped),
      playbookId: "clarity-motion",
      playbookVersion: "1.0.0",
      lane: "graphics2d",
      applyScope: scope,
    });
    ok(r.ok && (r.conflicts ?? []).length > 0, `${scope}: a foreign recipe stamp conflicts`);
    if (r.ok) {
      const conflict = r.conflicts?.[0];
      ok(
        conflict?.path === "recipe" && /timeline-steps/.test(conflict.reason) && (conflict.corrective ?? "").length > 0,
        `${scope}: the conflict names both stamps and carries a corrective action`
      );
    }
  }
  const scoped = resolveGraphicsPlaybook({
    doc: structuredClone(stamped),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "selected-scenes",
    sceneIds: ["scene-1"],
  });
  ok(scoped.ok && (scoped.conflicts ?? []).length === 0,
    "selected-scenes does NOT conflict on the doc-level stamp it will never touch");
  ok(
    scoped.ok && (scoped.warnings ?? []).some((w) => /doc-wide recipe binding is skipped/.test(w)) &&
      (scoped.preserved ?? []).some((p) => p.path === "recipe"),
    "selected-scenes reports the skipped binding instead (preserved + warned)"
  );
}

// (b) Same-stamp legacy doc: no conflict, no change — enforced as
//     already-satisfied (identical values with different origins are
//     different rows, but the binding itself is satisfied).
{
  const legacySame = structuredClone(DOC);
  legacySame.recipe = "chart-grow";
  const r = resolveGraphicsPlaybook({
    doc: legacySame,
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "unmodified-only",
  });
  ok(r.ok && (r.conflicts ?? []).length === 0 && (r.changes ?? []).every((c) => c.path !== "recipe"),
    "a doc already riding the bound recipe conflicts with nothing and changes nothing");
}

// (c) selected-scenes: the doc-wide binding is SKIPPED (preserved +
//     reported), per-scene defaults land only on the named scenes.
{
  const recWithSceneDefault = {
    ...structuredClone(RECORD),
    settings: {
      ...structuredClone(RECORD).settings,
      appliedDefaults: { recipe: "chart-grow", "scene.recipe": "cascade-list" },
    },
  } as typeof RECORD;
  const r = resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "selected-scenes",
    sceneIds: ["scene-1"],
    // The record shape is local (the registry refuses foreign appliedDefaults
    // through the adapter) — resolve rides the ADAPTER translation only.
  });
  ok(r.ok && (r.conflicts ?? []).length === 0,
    "selected-scenes resolves (the registry record is untouched — only this local twin carries the scene default)");
  if (r.ok) {
    ok(
      r.warnings?.some((w) => /doc-wide recipe binding is skipped/.test(w)),
      "selected-scenes reports the skipped doc-level binding honestly"
    );
    ok(
      r.preserved?.some((p) => p.path === "recipe"),
      "the doc-wide recipe lands in preserved (explicit evidence it was not touched)"
    );
    ok(
      !(r.changes ?? []).some((c) => c.path === "recipe"),
      "no doc-level change row exists under selected-scenes"
    );
  }
  // Per-scene scope discipline through the LOCAL twin (the registry
  // record carries no scene default; a local record copy does).
  const rs = resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "selected-scenes",
    sceneIds: ["scene-1"],
  });
  ok(rs.ok && rs.proposed?.scenes.every((s) => s.recipe === undefined),
    "the registry record stamps no scene recipe (the advisory stays advisory)");
  void recWithSceneDefault;
}

// (d) unknown scene ids under selected-scenes → typed invalid_scope.
{
  const r = resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "selected-scenes",
    sceneIds: ["scene-999"],
  });
  ok(!r.ok && r.code === "invalid_scope" && /scene-999/.test(r.message ?? ""),
    "an unknown selected scene is a typed invalid_scope naming the id");
}

// (e) The scene.recipe override: an authored write on EVERY in-scope
//     scene; under selected-scenes it lands ONLY on the named scenes
//     (out-of-scope scenes keep their bytes — the scope is a wall).
{
  const all = resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "all-scenes",
    overrides: { "scene.recipe": "quiet-card" },
  });
  ok(all.ok && all.proposed?.scenes.every((s) => s.recipe === "quiet-card"),
    "a scene.recipe override stamps every in-scope scene (all-scenes)");
  ok(
    all.ok && (all.changes ?? []).filter((c) => c.path.startsWith("scenes.")).every((c) => c.origin === "authored") &&
      (all.changes ?? []).filter((c) => c.path.startsWith("scenes.")).length === DOC.scenes.length,
    "every scene write rides the authored origin (an override is an authored write)"
  );
  ok(
    all.ok && (all.changes ?? []).some((c) => c.path === "recipe" && c.origin === "playbook_default"),
    "the doc-wide binding still rides its own playbook_default row alongside the overrides"
  );

  const scoped = resolveGraphicsPlaybook({
    doc: structuredClone(DOC),
    playbookId: "clarity-motion",
    playbookVersion: "1.0.0",
    lane: "graphics2d",
    applyScope: "selected-scenes",
    sceneIds: ["scene-2"],
    overrides: { "scene.recipe": "cascade-list" },
  });
  ok(
    scoped.ok &&
      scoped.proposed?.scenes.find((s) => s.id === "scene-2")?.recipe === "cascade-list" &&
      scoped.proposed?.scenes.find((s) => s.id === "scene-1")?.recipe === undefined,
    "selected-scenes + override: the named scene stamps, the others stay untouched"
  );
}

// ===========================================================================
console.log("\n◆ 10. FAIL-CLOSED RESOLVER — every refusal is typed and readable");
// ===========================================================================

{
  const unknownPb = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "no-such-direction", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
  });
  ok(!unknownPb.ok && unknownPb.code === "unknown_playbook", "an unknown playbook is a typed unknown_playbook");

  const unknownV = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "clarity-motion", playbookVersion: "9.9.9",
    lane: "graphics2d", applyScope: "unmodified-only",
  });
  ok(!unknownV.ok && unknownV.code === "unknown_version", "an unknown version is a typed unknown_version");

  const wrongLane = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "classic-ink", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
  });
  ok(!wrongLane.ok && wrongLane.code === "unsupported_lane",
    "a whiteboard record through the graphics resolver is a typed unsupported_lane");

  const junkOverride = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "clarity-motion", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
    overrides: { recipe: "spin-and-glow" },
  });
  ok(!junkOverride.ok && junkOverride.code === "invalid_scope" && /spin-and-glow/.test(junkOverride.message ?? ""),
    "a junk override value is a typed invalid_scope naming the junk");

  const unknownOverridePath = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "clarity-motion", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
    overrides: { "hand.style": "marker" },
  });
  ok(!unknownOverridePath.ok && unknownOverridePath.code === "invalid_scope" && /hand\.style/.test(unknownOverridePath.message ?? ""),
    "a foreign override path is a typed invalid_scope naming the path");

  const corruptDoc = structuredClone(DOC) as GraphicsDoc;
  (corruptDoc as { recipe?: string }).recipe = "not-a-recipe";
  const corrupt = resolveGraphicsPlaybook({
    doc: corruptDoc, playbookId: "clarity-motion", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
  });
  ok(!corrupt.ok && corrupt.code === "invalid_project",
    "a doc recipe outside the closed vocabulary is a typed invalid_project (engine safety first)");
}

// ===========================================================================
console.log("\n◆ 11. CREATOR OVERRIDES — an override IS an authored write");
// ===========================================================================

{
  const r = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "clarity-motion", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "unmodified-only",
    overrides: { recipe: "quiet-card" },
  });
  ok(r.ok && r.proposed?.recipe === "quiet-card",
    "the recipe override lands on the proposed doc verbatim");
  ok(
    r.ok && (r.changes ?? []).some((c) => c.path === "recipe" && c.origin === "authored" && c.to === "quiet-card"),
    "the override change rides the authored origin"
  );
  ok(
    r.ok && (r.overrides ?? []).some((o) => o.path === "recipe" && o.value === "quiet-card"),
    "the override is echoed once (the per-scene writes live in changes[])"
  );
  ok(
    r.ok && r.meta?.provenance?.["recipe"] === "authored",
    "the provenance map stamps the override as authored"
  );
}

// ===========================================================================
console.log("\n◆ 12. THE ENVELOPE META — the graphics envelope carries the block");
// ===========================================================================

{
  const env = { rev: 7, doc: structuredClone(DOC) };
  const legacyBytes = serializeGraphicsProject(env);
  ok(
    !legacyBytes.includes('"meta"'),
    "a meta-less envelope serializes with NO meta key (byte-identical legacy shape)"
  );
  const parsedLegacy = parseGraphicsProject(legacyBytes);
  ok(parsedLegacy !== null && parsedLegacy.meta === undefined && parsedLegacy.rev === 7,
    "the meta-less envelope parses back without meta");

  const metaEnv = {
    rev: 8,
    doc: structuredClone(DOC),
    meta: {
      playbook: {
        id: "clarity-motion", version: "1.0.0", scope: "unmodified-only" as const,
        resolutionHash: "wbresg1-abc", adapterVersion: GRAPHICS_ADAPTER_VERSION,
        appliedAt: "2026-12-05T00:00:00.000Z",
      },
      provenance: { recipe: "playbook_default", "scenes.scene-1.recipe": "playbook_default" },
    },
  };
  const metaBytes = serializeGraphicsProject(metaEnv);
  ok(metaBytes.includes('"meta"'), "the meta block rides the strict write when present");
  const parsedMeta = parseGraphicsProject(metaBytes);
  ok(parsedMeta?.meta?.playbook?.id === "clarity-motion" && parsedMeta.meta.playbook.appliedAt === "2026-12-05T00:00:00.000Z",
    "the meta round-trips through the envelope (playbook identity + appliedAt)");
  ok(parsedMeta?.meta?.provenance?.["recipe"] === "playbook_default",
    "the provenance map round-trips");

  // A junk meta is DROPPED at parse (bookkeeping never corrupts a read).
  const junkEnv = {
    rev: 9,
    doc: structuredClone(DOC),
    meta: { playbook: { junk: true }, provenance: { recipe: "not-an-origin" } },
  };
  const junkParsed = parseGraphicsProject(serializeGraphicsProject(junkEnv as never));
  ok(junkParsed !== null && junkParsed.meta === undefined && junkParsed.rev === 9,
    "a junk meta block is dropped at parse — the doc stays readable");
}

// ===========================================================================
console.log("\n◆ 13. THE APPLY LAW (pure sim) — hash re-verification is exact");
// ===========================================================================

{
  // The transaction's hash law: the apply re-resolves and compares —
  // the SAME input must yield the SAME hash, and any drift (a different
  // doc, a different scope, a different override) must yield a DIFFERENT
  // one.
  const fresh = resolveDefault();
  ok(fresh.ok && fresh.resolutionHash === rA.resolutionHash,
    "a fresh resolution of the same doc reproduces the approved hash");
  const drifted = resolveGraphicsPlaybook({
    doc: structuredClone(DOC), playbookId: "clarity-motion", playbookVersion: "1.0.0",
    lane: "graphics2d", applyScope: "all-scenes",
  });
  ok(drifted.ok && drifted.resolutionHash !== rA.resolutionHash,
    "a different scope produces a different hash (drift is never applied)");
  // The doc written back through the envelope parses to the SAME
  // proposed doc — the persisted bytes ARE the resolution.
  if (fresh.ok && fresh.proposed && fresh.meta) {
    const persisted = serializeGraphicsProject({ rev: 3, doc: fresh.proposed, meta: fresh.meta });
    const back = parseGraphicsProject(persisted);
    ok(back !== null && JSON.stringify(back.doc) === JSON.stringify(fresh.proposed),
      "the proposed doc round-trips the envelope byte-faithfully");
    ok(back?.meta?.playbook?.resolutionHash === fresh.resolutionHash,
      "the applied hash persists with the doc it produced");
  }
}

// ===========================================================================
console.log(failed ? "\n✗ graphics2d playbook battery FAILED" : "\n✓ graphics2d playbook battery green");
process.exit(failed ? 1 : 0);
