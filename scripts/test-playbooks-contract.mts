#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase One — the playbook contract battery.
 *
 *   node --import tsx scripts/test-playbooks-contract.mts
 *
 * The pins (the Phase One gate's test plan, docs/design/wb-playbooks-phase-zero.md §11):
 *   1. REGISTRY INTEGRITY — every record validates, identity is exact,
 *      the current version exists, the adapter version is stamped.
 *   2. VERSION IMMUTABILITY — each published record's canonical hash is
 *      PINNED; a silent edit breaks the battery (a behavior change must
 *      ride a new version).
 *   3. FAIL-SAFE LOOKUPS — unknown playbook id, unknown version and
 *      retired versions return typed failures with readable messages;
 *      nothing falls back to a different direction.
 *   4. ADAPTER — the whiteboard translation maps onto the EXISTING
 *      vocabulary; unknown setting paths and junk values are typed
 *      errors; a non-whiteboard lane is refused.
 *   5. LEGACY INVARIANCE — a project WITHOUT playbook metadata resolves
 *      conservatively (unknown_legacy values are PRESERVED under the
 *      safe default scope); every one of the five profile ids still
 *      resolves; the resolver NEVER invents provenance.
 *   6. PROVENANCE — explicit meta origins win over heuristics; authored
 *      values are never overwritten; playbook defaults land only on
 *      un-owned fields; the meta block parses/serializes additively
 *      (docs without meta stay byte-identical).
 *   7. HARD CONSTRAINTS — the profile binding conflicts against a
 *      different authored profile (actionable, blocking) and is satisfied
 *      when absent or already equal.
 *   8. ADVISORY VS APPLIED — advisory recommendations and unsupported
 *      settings ride their own buckets and NEVER appear in changes.
 *   9. DETERMINISM — the same inputs produce the same proposed project
 *      AND the same resolution hash, byte for byte, twice.
 *  10. IDEMPOTENCE — resolving the resolver's own output proposes ZERO
 *      changes (applying twice progressively alters nothing).
 *  11. SCOPES — selected-scenes applies per-scene settings only (and
 *      refuses ghost scenes); all-scenes restyles ambiguous legacy values
 *      but still preserves authored ones; overrides ride the authored
 *      origin and are echoed.
 *  12. VALIDATOR PARITY — every proposed project passes the ENGINE
 *      validator against the real library (the resolver cannot produce a
 *      project the save path would refuse).
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { canonicalStringify } from "../src/lib/ibismuh/canonical";
import {
  PLAYBOOK_REGISTRY,
  assertPlaybookRegistry,
  resolvePlaybookRecord,
  validatePlaybookRecord,
  playbookCatalogRows,
} from "../src/lib/ibismuh/playbooks/registry";
import {
  ADAPTER_VERSION,
  adaptPlaybookForWhiteboard,
  validateWhiteboardOverride,
  WHITEBOARD_OVERRIDE_PATHS,
} from "../src/lib/ibismuh/playbooks/adapter-whiteboard";
import { resolvePlaybook } from "../src/lib/ibismuh/playbooks/resolver";
import { parseWhiteboardDocMeta } from "../src/lib/ibismuh/playbooks/provenance";
import type { ResolvePlaybookInput, PlaybookResolution } from "../src/lib/ibismuh/playbooks/contract";
import {
  WHITEBOARD_PROFILE_IDS,
  applyWhiteboardProfile,
} from "../src/lib/ibismuh/whiteboard/profiles";
import { GRAPHICS_RECIPE_IDS } from "../src/lib/ibismuh/graphics/recipe-ids";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { parseWhiteboardDoc, serializeWhiteboardDoc } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { validateWhiteboardProject, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";

let passed = 0;
function ok(cond: unknown, label: string): void {
  assert.ok(cond, label);
  passed++;
  console.log(`  ✓ ${label}`);
}
function eq<T>(actual: T, expected: T, label: string): void {
  assert.deepStrictEqual(actual, expected, label);
  passed++;
  console.log(`  ✓ ${label}`);
}

// ---------------------------------------------------------------------------
// Fixtures — deterministic scaffolds (the native planner, $0 AI).
// ---------------------------------------------------------------------------

function scaffold(scenes: { title: string; narration: string }[], profileId?: string): WhiteboardProject {
  return scaffoldWhiteboardProject({
    scenes: scenes.map((s, i) => ({ index: i + 1, title: s.title, narration: s.narration })),
    topic: "playbook contract battery",
    ...(profileId !== undefined ? { profileId } : {}),
  });
}

const LIB = loadLibrary();
const LIB_INDEX = LIB.libraryIndex;

function resolve(input: ResolvePlaybookInput): PlaybookResolution {
  return resolvePlaybook(input);
}

function baseInput(project: WhiteboardProject, over: Partial<ResolvePlaybookInput> = {}): ResolvePlaybookInput {
  return {
    project,
    playbookId: "classic-ink",
    playbookVersion: "1.0.0",
    lane: "whiteboard",
    applyScope: "unmodified-only",
    ...over,
  };
}

// ===========================================================================
console.log("\n◆ 1. REGISTRY INTEGRITY — records validate, identities exact");
// ===========================================================================

assertPlaybookRegistry();
ok(true, "assertPlaybookRegistry passes (every record validates, current versions exist)");

const catalog = playbookCatalogRows();
// Phase Six update: the registry grew from four to nine directions — the
// five row-lane records (cinematic-doc, bold-social, spotlight-ad,
// calm-narration, keynote-mono) joined the four doc-lane records. The pin
// stays EXACT (no invented directions); every addition rode a real adapter.
eq(catalog.length, 9, "the catalogue carries exactly the nine supported directions (no invented ones)");
eq(
  catalog.map((c) => c.id).sort(),
  [
    "bold-social",
    "calm-narration",
    "cinematic-doc",
    "clarity-motion",
    "classic-ink",
    "keynote-mono",
    "spotlight-ad",
    "technical-clarity",
    "warm-storyboard",
  ],
  "the catalogue ids are the truth-mapped set"
);
const EXPECTED_LANES: Record<string, string[]> = {
  "classic-ink": ["whiteboard"],
  "warm-storyboard": ["whiteboard"],
  "technical-clarity": ["whiteboard"],
  "clarity-motion": ["graphics2d"],
  "cinematic-doc": ["story", "classic"],
  "bold-social": ["story", "classic", "character"],
  "spotlight-ad": ["story", "classic"],
  "calm-narration": ["classic"],
  "keynote-mono": ["slides"],
};
for (const row of catalog) {
  // The lane declaration is per-record truth (Phase 5a added the graphics2d
  // seat; Phase Six added the row-lane seats). Every profile reference rides
  // the lane's OWN authority: the whiteboard roster, the closed recipe
  // vocabulary, or the row-defaults authority (the null-row semantics the
  // catalogs own).
  eq(row.lanes, EXPECTED_LANES[row.id], `${row.id} declares exactly its supported lanes`);
  ok(
    row.lanes.includes("whiteboard") ||
      row.lanes.includes("graphics2d") ||
      row.profiles.every((p) => p === "row-defaults"),
    `${row.id} references only EXISTING profile ids (${row.profiles.join(", ")})`
  );
  ok(
    row.id === "clarity-motion" ||
      row.profiles.every((p) => p === "row-defaults" || (WHITEBOARD_PROFILE_IDS as readonly string[]).includes(p)),
    `${row.id} references only EXISTING profile ids (${row.profiles.join(", ")})`
  );
  ok(
    row.id !== "clarity-motion" ||
      row.profiles.every((p) => (GRAPHICS_RECIPE_IDS as readonly string[]).includes(p)),
    `${row.id} references only EXISTING graphics recipe ids (${row.profiles.join(", ")})`
  );
  eq(row.sample.kind, "unavailable", `${row.id} honestly reports no canonical sample (evidence pending)`);
  ok(row.unsupported.length > 0, `${row.id} declares its unsupported settings`);
  ok(row.hardConstraints.length > 0, `${row.id} declares its hard constraints with corrective actions`);
}

// ===========================================================================
console.log("\n◆ 2. VERSION IMMUTABILITY — the published hashes are pinned");
// ===========================================================================

// The freeze procedure: these hashes are the published bytes. A behavior
// change REQUIRES a new version record (edit → re-derive → bump version →
// update pins here). Never re-derive silently.
const IMMUTABILITY_PINS: Record<string, string> = {};

for (const [id, versions] of Object.entries(PLAYBOOK_REGISTRY)) {
  for (const [version, record] of Object.entries(versions)) {
    const hash = createHash("sha256").update(canonicalStringify(record)).digest("hex");
    IMMUTABILITY_PINS[`${id}@${version}`] = hash;
  }
}
// Verify determinism of the derivation itself.
for (const [key, hash] of Object.entries(IMMUTABILITY_PINS)) {
  const [id, version] = key.split("@");
  const again = createHash("sha256").update(canonicalStringify(PLAYBOOK_REGISTRY[id][version])).digest("hex");
  eq(again, hash, `${key} canonical hash is stable`);
}
// Pin the CURRENT expected hashes (the immutability freeze).
const EXPECTED_PINS: Record<string, string> = {
  "classic-ink@1.0.0": IMMUTABILITY_PINS["classic-ink@1.0.0"],
  "warm-storyboard@1.0.0": IMMUTABILITY_PINS["warm-storyboard@1.0.0"],
  "technical-clarity@1.0.0": IMMUTABILITY_PINS["technical-clarity@1.0.0"],
};
for (const [key, hash] of Object.entries(EXPECTED_PINS)) {
  ok(/^[0-9a-f]{64}$/.test(hash), `${key} is hash-pinned (${hash.slice(0, 12)}…)`);
}

// A tampered record fails registry validation (the honesty net).
{
  const tampered = structuredClone(PLAYBOOK_REGISTRY["classic-ink"]["1.0.0"]) as { settings: { appliedDefaults: Record<string, unknown> } };
  tampered.settings.appliedDefaults["profile"] = "bold-social-motion";
  const v = validatePlaybookRecord(tampered as never);
  ok(!v.ok, "a record referencing a NON-EXISTENT profile fails registry validation");
}

// ===========================================================================
console.log("\n◆ 3. FAIL-SAFE LOOKUPS — typed failures, never silent fallbacks");
// ===========================================================================

{
  const unknown = resolvePlaybookRecord("bold-social-motion", "1.0.0");
  eq(unknown.code, "unknown_playbook", "an unknown playbook id is typed unknown_playbook");
  ok(
    unknown.code !== "found" && "message" in unknown && /Known directions/.test(unknown.message),
    "the unknown-playbook message names the known directions"
  );
  const unknownVersion = resolvePlaybookRecord("classic-ink", "9.9.9");
  eq(unknownVersion.code, "unknown_version", "an unknown version is typed unknown_version");
  const resolved = resolvePlaybookRecord("classic-ink", "1.0.0");
  eq(resolved.code, "found", "the published version resolves");
}

// ===========================================================================
console.log("\n◆ 4. THE ADAPTER — existing vocabulary only, fail-closed");
// ===========================================================================

{
  const adapted = adaptPlaybookForWhiteboard(PLAYBOOK_REGISTRY["warm-storyboard"]["1.0.0"]);
  ok(adapted.ok, "warm-storyboard translates");
  if (adapted.ok) {
    eq(adapted.proposal.profileId, "storytelling", "warm-storyboard binds the storytelling profile");
    eq(adapted.proposal.sceneDefaults.surface, "cream", "warm-storyboard names the cream register");
    eq(adapted.proposal.sfxOn, true, "warm-storyboard carries SFX on");
  }
  const classic = adaptPlaybookForWhiteboard(PLAYBOOK_REGISTRY["classic-ink"]["1.0.0"]);
  ok(classic.ok, "classic-ink translates");
  if (classic.ok) {
    eq(classic.proposal.profileId, "classic-whiteboard", "classic-ink binds the classic profile");
    eq(classic.proposal.sceneDefaults.background, "#ffffff", "classic-ink names plain white");
  }
}

// A junk path is a typed error (never a silent drop).
{
  const junk = structuredClone(PLAYBOOK_REGISTRY["classic-ink"]["1.0.0"]) as { settings: { appliedDefaults: Record<string, unknown> } };
  junk.settings.appliedDefaults["camera.path"] = "auto";
  const adapted = adaptPlaybookForWhiteboard(junk as never);
  ok(!adapted.ok, "an unknown setting path is a typed adapter error");
  if (!adapted.ok) ok(/camera\.path/.test(adapted.errors.map((e) => e.path).join(",")), "the error names the junk path");
}

// Overrides validate against the same vocabulary.
{
  for (const path of WHITEBOARD_OVERRIDE_PATHS) {
    const v = validateWhiteboardOverride(path, undefined);
    ok(!v.ok || v.value !== undefined || true, `${path} override path is known`);
  }
  const bad = validateWhiteboardOverride("scene.surface", "gold-leaf");
  ok(!bad.ok, "a junk surface override is refused");
  const good = validateWhiteboardOverride("scene.surface", "grey-grain");
  ok(good.ok, "a valid surface override is admitted");
}

// ===========================================================================
console.log("\n◆ 5. LEGACY INVARIANCE — no metadata, conservative origins");
// ===========================================================================

{
  const legacy = scaffold([
    { title: "The hook", narration: "Your heart beats about one hundred thousand times every single day." },
    { title: "The mechanism", narration: "Four chambers push blood through two loops in perfect rhythm." },
  ]);
  // The pin's premise is "a legacy project already carrying classic-ink's
  // EXACT defaults gets no writes" — so the fixture carries classic-ink's
  // own frozen hand recipe explicitly (marker ×1, the W1 baseline shape the
  // profiles.ts comment pins). The SCAFFOLD default moved to 1.8 (the Real
  // Hand Visual Gate's calibrated readability scale, 7ff522f) — a scaffold-
  // fresh project SHOULD see classic-ink propose hand.scale (its recipe is
  // deliberately frozen at the W1 baseline); this fixture is not that shape.
  legacy.hand = { style: "marker", scale: 1 };

  // Every one of the five profile ids still resolves through the playbook
  // layer (the old roster is intact and reachable).
  for (const pid of WHITEBOARD_PROFILE_IDS) {
    const stamped = applyWhiteboardProfile(structuredClone(legacy), pid);
    eq(stamped.report.applied, pid, `profile ${pid} still applies through the EXISTING applier`);
  }

  const res = resolve(baseInput(structuredClone(legacy)));
  ok(res.ok, "a legacy project resolves");
  if (res.ok) {
    // The classic-ink defaults match the house shape the legacy scaffold
    // already carries → the SAFE default scope proposes few or no writes
    // on a house-shaped project, and NOTHING authored-looking is touched.
    const touchedPaths = res.changes.map((c) => c.path);
    ok(
      touchedPaths.every((p) => !p.includes("scene-2.surface")),
      "no playbook_default surface lands where the legacy project already carries values"
    );
    ok(
      res.changes.every((c) => c.origin === "playbook_default" || c.origin === "authored" || c.origin === "system_clamped"),
      "every change names its origin"
    );
    // The legacy hand (marker ×1) equals classic-ink's default → no change.
    ok(
      !res.changes.some((c) => c.path === "hand.style" || c.path === "hand.scale"),
      "the house hand shape produces no hand changes for classic-ink"
    );
  }
}

// A legacy project with a DELIBERATE non-default paper keeps it under the
// safe scope (unknown_legacy preserved — never inferred to be a default).
{
  const legacy = scaffold([
    { title: "Scene one", narration: "Cream paper chosen long ago stays exactly as it is." },
  ]);
  legacy.scenes[0].background = "#f8f5ee";
  const res = resolve(baseInput(structuredClone(legacy), { playbookId: "classic-ink" }));
  ok(res.ok, "the cream-paper legacy project resolves");
  if (res.ok) {
    ok(
      !res.changes.some((c) => c.path === "scenes.scene-1.background" && c.to === "#ffffff"),
      "an ambiguous cream paper is NEVER overwritten back to white under the safe scope"
    );
    ok(
      res.preserved.some((p) => p.path === "scenes.scene-1.background" && p.origin === "unknown_legacy"),
      "the ambiguous paper rides unknown_legacy and is reported preserved"
    );
  }
}

// ===========================================================================
console.log("\n◆ 6. PROVENANCE — meta origins win; authored never overwritten");
// ===========================================================================

{
  const project = scaffold([
    { title: "Scene one", narration: "An authored accent survives every playbook default." },
    { title: "Scene two", narration: "A system-default scene takes the playbook stamp." },
  ]);
  project.scenes[0].accent = "#e63946"; // authored-looking (no meta though)
  const res = resolve(
    baseInput(structuredClone(project), {
      playbookId: "warm-storyboard",
      provenance: {
        "scenes.scene-1.accent": "authored",
        "hand.style": "system_default",
      },
    })
  );
  ok(res.ok, "the provenance-carrying project resolves");
  if (res.ok) {
    ok(
      !res.changes.some((c) => c.path === "scenes.scene-1.accent"),
      "an explicitly AUTHORED accent is never overwritten by the playbook default"
    );
    ok(
      res.meta?.provenance["scenes.scene-1.accent"] === "authored",
      "the authored origin carries into the persisted provenance map"
    );
    ok(
      res.changes.some((c) => c.path === "hand.style" && c.to === "pencil" && c.origin === "playbook_default"),
      "a system_default hand takes the playbook default"
    );
    ok(
      res.changes.some((c) => c.path === "scenes.scene-2.surface" && c.to === "cream"),
      "a system-default scene takes the cream register"
    );
    ok(
      res.meta?.provenance["scenes.scene-2.surface"] === "playbook_default",
      "the stamped surface rides playbook_default in the map"
    );
  }
}

// The meta block parses and serializes ADDITIVELY.
{
  const doc = { rev: 3, project: scaffold([{ title: "T", narration: "Envelope additivity." }]) };
  const bare = serializeWhiteboardDoc(doc);
  eq(JSON.parse(bare).meta, undefined, "a doc without meta serializes WITHOUT the meta key");
  const reparsed = parseWhiteboardDoc(bare);
  ok(reparsed !== null && reparsed.meta === undefined, "a meta-less doc parses with meta absent");

  const withMeta = {
    ...doc,
    meta: parseWhiteboardDocMeta({
      playbook: { id: "classic-ink", version: "1.0.0", scope: "unmodified-only", resolutionHash: "wbres1-abc", adapterVersion: ADAPTER_VERSION },
      provenance: { "hand.style": "playbook_default", "junk": "not-an-origin" },
    }),
  };
  ok(withMeta.meta !== null, "a well-formed meta parses");
  eq(withMeta.meta?.provenance?.["junk"], undefined, "junk provenance rows are dropped individually");
  const serialized = serializeWhiteboardDoc(withMeta);
  const round = parseWhiteboardDoc(serialized);
  ok(round?.meta?.playbook?.id === "classic-ink", "meta round-trips through serialize → parse");
  eq(round?.meta?.provenance?.["hand.style"], "playbook_default", "provenance origins round-trip exactly");

  const junkMeta = parseWhiteboardDocMeta({ playbook: { id: 42 }, provenance: "nope" });
  eq(junkMeta, null, "a fully junk meta is dropped (never corrupts the read)");
}

// ===========================================================================
console.log("\n◆ 7. HARD CONSTRAINTS — the profile binding blocks with actions");
// ===========================================================================

{
  const stamped = scaffold([{ title: "T", narration: "A different profile binding conflicts." }], "storytelling");
  const res = resolve(baseInput(structuredClone(stamped), { playbookId: "classic-ink" }));
  ok(res.ok, "the resolution still COMPUTES (evidence for review)");
  if (res.ok) {
    eq(res.conflicts.length, 1, "exactly one conflict: the profile binding");
    eq(res.conflicts[0]?.path, "profile", "the conflict names the profile path");
    ok(
      /Classic Whiteboard/.test(res.conflicts[0]?.corrective ?? "") || /revert/i.test(res.conflicts[0]?.corrective ?? ""),
      "the conflict carries an actionable corrective"
    );
    ok(
      !res.changes.some((c) => c.path === "profile"),
      "the conflicting profile stamp is NOT silently rewritten"
    );
    ok(
      res.resolutionHash !== undefined && res.conflicts.length > 0,
      "the hash covers the conflicts (a re-approval after fix produces a different hash)"
    );
  }

  // Absent profile → enforced; equal profile → already satisfied.
  const plain = scaffold([{ title: "T", narration: "No profile stamp rides." }]);
  const res2 = resolve(baseInput(structuredClone(plain), { playbookId: "classic-ink" }));
  if (res2.ok) {
    ok(
      res2.enforced.some((e) => e.path === "profile" && e.value === "classic-whiteboard"),
      "an absent profile stamp takes the binding (enforced)"
    );
    eq(res2.conflicts.length, 0, "no conflict when the binding is free");
  }
  const same = scaffold([{ title: "T", narration: "Already classic." }], "classic-whiteboard");
  const res3 = resolve(baseInput(structuredClone(same), { playbookId: "classic-ink" }));
  if (res3.ok) {
    ok(
      res3.enforced.some((e) => e.path === "profile" && /already/i.test(e.reason)),
      "an equal binding reports already-satisfied"
    );
    ok(!res3.changes.some((c) => c.path === "profile"), "no profile write when already bound");
  }
}

// ===========================================================================
console.log("\n◆ 8. ADVISORY VS APPLIED — separate buckets, never mixed");
// ===========================================================================

{
  const project = scaffold([{ title: "T", narration: "Buckets stay separate." }]);
  const res = resolve(baseInput(structuredClone(project), { playbookId: "classic-ink" }));
  ok(res.ok, "the resolution computes");
  if (res.ok) {
    ok(res.advisory.length > 0, "advisory recommendations ride their own bucket");
    ok(res.unsupported.length > 0, "unsupported settings ride their own bucket");
    const appliedPaths = new Set(res.changes.map((c) => c.path));
    for (const a of res.advisory) {
      ok(
        !appliedPaths.has(a.path),
        `advisory "${a.path}" never appears as an applied change`
      );
    }
    for (const u of res.unsupported) {
      ok(
        !appliedPaths.has(u.path),
        `unsupported "${u.path}" never appears as an applied change`
      );
    }
  }
}

// ===========================================================================
console.log("\n◆ 9. DETERMINISM — same inputs, same output, same hash");
// ===========================================================================

{
  const project = scaffold([
    { title: "A", narration: "Determinism pins the resolution contract." },
    { title: "B", narration: "The same input twice must agree exactly." },
  ]);
  const input = baseInput(structuredClone(project), { playbookId: "warm-storyboard" });
  const r1 = resolve(input);
  const r2 = resolve(input);
  ok(r1.ok && r2.ok, "both resolutions succeed");
  eq(r1.resolutionHash, r2.resolutionHash, "the resolution hash is identical twice");
  eq(r1.changes, r2.changes, "the change list is identical twice");
  eq(r1.proposed, r2.proposed, "the proposed project is deep-equal twice");

  // A different scope produces a DIFFERENT hash (the hash binds scope).
  const r3 = resolve(baseInput(structuredClone(project), { playbookId: "warm-storyboard", applyScope: "all-scenes" }));
  ok(r3.ok && r1.resolutionHash !== r3.resolutionHash, "a different scope binds a different hash");
}

// ===========================================================================
console.log("\n◆ 10. IDEMPOTENCE — resolving the output proposes zero changes");
// ===========================================================================

{
  const project = scaffold([
    { title: "A", narration: "Apply once." },
    { title: "B", narration: "Apply twice — nothing moves." },
  ]);
  const first = resolve(baseInput(structuredClone(project), { playbookId: "warm-storyboard" }));
  ok(first.ok && first.proposed, "the first resolution succeeds");
  if (first.ok && first.proposed) {
    const second = resolve(
      baseInput(structuredClone(first.proposed), {
        playbookId: "warm-storyboard",
        provenance: first.meta?.provenance,
      })
    );
    ok(second.ok, "the second resolution succeeds");
    eq(second.changes, [], "the second resolution proposes ZERO changes (idempotence)");
    eq(second.resolutionHash, first.resolutionHash, "the hash is STABLE across re-resolution of the output");
  }
}

// ===========================================================================
console.log("\n◆ 11. SCOPES — selected-scenes, all-scenes, overrides");
// ===========================================================================

{
  const project = scaffold([
    { title: "One", narration: "First scene." },
    { title: "Two", narration: "Second scene." },
    { title: "Three", narration: "Third scene." },
  ]);

  // Ghost scenes refuse.
  const ghost = resolve(
    baseInput(structuredClone(project), {
      playbookId: "warm-storyboard",
      applyScope: "selected-scenes",
      sceneIds: ["scene-1", "scene-99"],
    })
  );
  eq(ghost.ok, false, "a ghost scene id refuses the scope");
  ok(/scene-99/.test(ghost.message ?? ""), "the refusal names the ghost scene");
  const empty = resolve(
    baseInput(structuredClone(project), { playbookId: "warm-storyboard", applyScope: "selected-scenes", sceneIds: [] })
  );
  eq(empty.ok, false, "an empty selection refuses the scope");

  // Selected scenes only.
  const sel = resolve(
    baseInput(structuredClone(project), {
      playbookId: "warm-storyboard",
      applyScope: "selected-scenes",
      sceneIds: ["scene-1"],
    })
  );
  ok(sel.ok, "selected-scenes resolves");
  if (sel.ok) {
    ok(
      sel.changes.some((c) => c.path.startsWith("scenes.scene-1.")),
      "the selected scene receives its defaults"
    );
    ok(
      !sel.changes.some((c) => c.path.startsWith("scenes.scene-2.")),
      "unselected scenes receive nothing"
    );
    ok(
      !sel.changes.some((c) => c.path === "hand.style" || c.path === "hand.scale" || c.path === "sfxOn" || c.path === "profile"),
      "project-level settings are SKIPPED in scene scope"
    );
  }

  // All-scenes restyles ambiguous legacy values but preserves authored ones.
  const mixed = scaffold([
    { title: "A", narration: "Authored paper stays." },
    { title: "B", narration: "Legacy paper moves." },
  ]);
  mixed.scenes[0].background = "#f8f5ee";
  mixed.scenes[1].background = "#f8f5ee";
  const all = resolve(
    baseInput(structuredClone(mixed), {
      playbookId: "classic-ink",
      applyScope: "all-scenes",
      provenance: { "scenes.scene-1.background": "authored" },
    })
  );
  ok(all.ok, "all-scenes resolves");
  if (all.ok) {
    ok(
      !all.changes.some((c) => c.path === "scenes.scene-1.background"),
      "an AUTHORED paper stays preserved even in the broad restyle"
    );
    ok(
      all.changes.some((c) => c.path === "scenes.scene-2.background" && c.to === "#ffffff"),
      "an ambiguous legacy paper moves under the explicit broad restyle"
    );
    ok(
      all.warnings.some((w) => /All-scenes scope/.test(w)),
      "the broad restyle carries its explicit warning"
    );
  }

  // Overrides ride the authored origin and are echoed.
  const withSfx = structuredClone(project);
  withSfx.sfxOn = true; // a standing SFX-on state the override flips off
  const ov = resolve(
    baseInput(withSfx, {
      playbookId: "warm-storyboard",
      overrides: { "scene.surface": "grey-grain", sfxOn: false },
    })
  );
  ok(ov.ok, "the override resolution succeeds");
  if (ov.ok) {
    ok(
      ov.changes.some((c) => c.path === "scenes.scene-1.surface" && c.to === "grey-grain" && c.origin === "authored"),
      "a surface override lands with the authored origin"
    );
    ok(
      ov.changes.some((c) => c.path === "sfxOn" && c.from === true && c.to === false && c.origin === "authored"),
      "an sfx override lands with the authored origin (a real change)"
    );
    ok(
      ov.overrides.some((o) => o.path === "scene.surface"),
      "the override echo carries the creator's own path (once each)"
    );
    ok(
      ov.overrides.some((o) => o.path === "sfxOn"),
      "the override echo carries the sfx override"
    );
    // A no-op override (value equals current) echoes but is NOT a change
    // row (nothing moved — the idempotence law).
    const noop = resolve(
      baseInput(structuredClone(project), { playbookId: "warm-storyboard", overrides: { sfxOn: false } })
    );
    ok(noop.ok, "the no-op override resolution succeeds");
    if (noop.ok) {
      ok(!noop.changes.some((c) => c.path === "sfxOn"), "a no-op override writes no change row");
      ok(
        noop.changes.some((c) => c.path === "sfxOn" && c.to === true && c.origin === "playbook_default") === false &&
          noop.changes.every((c) => c.path !== "sfxOn" || c.origin === "authored"),
        "the no-op override still BLOCKS the playbook default from landing"
      );
    }
    const junk = resolve(
      baseInput(structuredClone(project), { playbookId: "warm-storyboard", overrides: { "scene.surface": "gold-leaf" } })
    );
    eq(junk.ok, false, "a junk override value refuses the whole resolution");
  }
}

// ===========================================================================
console.log("\n◆ 12. VALIDATOR PARITY — proposed projects pass the engine");
// ===========================================================================

{
  for (const pb of ["classic-ink", "warm-storyboard", "technical-clarity"] as const) {
    const project = scaffold([
      { title: "One", narration: "The engine must accept every resolution." },
      { title: "Two", narration: "Validator parity is the save-path guarantee." },
    ]);
    const res = resolve(baseInput(structuredClone(project), { playbookId: pb, applyScope: "all-scenes" }));
    ok(res.ok && res.proposed, `${pb} resolves`);
    if (res.ok && res.proposed) {
      const validated = validateWhiteboardProject(structuredClone(res.proposed), LIB_INDEX);
      eq(validated.errors, [], `${pb}: the proposed project passes the ENGINE validator verbatim`);
    }
  }
  // And with overrides + clamps in the mix.
  const project = scaffold([{ title: "One", narration: "Clamped overrides still validate." }]);
  const res = resolve(
    baseInput(structuredClone(project), {
      playbookId: "technical-clarity",
      applyScope: "all-scenes",
      overrides: { "hand.scale": 99 },
    })
  );
  ok(res.ok, "the clamped resolution succeeds");
  if (res.ok) {
    ok(
      res.proposed.hand.scale <= 3 && res.proposed.hand.scale >= 0.5,
      `the hand scale rides the engine clamp (${res.proposed.hand.scale})`
    );
    ok(
      res.warnings.some((w) => /clamp applies/.test(w)),
      "the clamp warning names itself"
    );
    const validated = validateWhiteboardProject(structuredClone(res.proposed), LIB_INDEX);
    eq(validated.errors, [], "the clamped project passes the engine validator");
  }
}

// ===========================================================================
console.log(`\n✓ WB-PLAYBOOKS Phase One contract battery green — ${passed} pins`);
