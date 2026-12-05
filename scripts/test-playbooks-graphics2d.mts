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
console.log(failed ? "\n✗ graphics2d playbook battery FAILED" : "\n✓ graphics2d playbook battery green");
process.exit(failed ? 1 : 0);
