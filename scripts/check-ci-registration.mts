#!/usr/bin/env node
// M1 evidence closure — the CI-registration drift assertion (npm run
// test:ci-registration).
//
// The drift this kills: test:p2b-integration, test:compiled-stroke-ir and
// test:stroke-choreography were registered in package.json at 5659982 and CI
// never ran them — the workflow-file write had been refused for lack of the
// `workflow` scope (recorded honestly in PR #92's body), and nothing failed
// as a result. A registered gate that no CI runs is a receipt-vs-reality
// drift, the exact failure mode the M0 baseline's §7 honesty note documents.
//
// The law this battery enforces, for every script registered in package.json
// under test:* or bench:*:
//
//   1. MUST-RUN — the P2B batteries (test:p2b-integration,
//      test:compiled-stroke-ir, test:stroke-choreography), the rendered
//      benchmark (bench:p2b-render) and this script sit on an UNSHIELDABLE
//      list: each MUST appear in .github/workflows/ci.yml. Absent = fail,
//      with no exclusion mechanism.
//   2. CHAIN LAW — the three P2B batteries and this script must ALSO ride the
//      local `npm run check` chain, so the local/CI split cannot regrow on
//      them silently (the R-7 lesson: "a local curated battery is not the CI
//      chain" — both surfaces must carry them).
//   3. NO SILENT ABSENCE — every other registered script must appear in
//      ci.yml OR on the exclusion table below. An exclusion whose claim stops
//      holding FAILS the run: exclusion reasons cannot rot silently.
//   4. NO DEAD STEPS — every test:*/bench:* script named in ci.yml must be
//      registered in package.json (a step that runs nothing is drift too).
//
// The exclusion table's claims are STRUCTURAL and runtime-verified here:
//   - bench-harness: an on-demand benchmark/evidence harness — the claim
//     holds only while the script is NEITHER a check-chain member NOR a
//     ci.yml step (if it joins either, the "on-demand" claim is false and
//     the entry must be reclassified, not silently kept).
//   - check-chain-local: the suite rides the local `npm run check` chain;
//     CI runs its neighbors as individual steps and has never run this one.
//     The claim holds only while the script STAYS in the chain and OUT of
//     ci.yml — a CI-widening decision (adding it to ci.yml) or a chain
//     removal both invalidate the entry on the next run.
//   - drill: an individually-noted on-demand drill, with the note recording
//     what the drill actually needs; the structural claim is the same as
//     bench-harness, and drills that name a toolchain claim carry a
//     source-level check (e.g. test:drill:pg must still boot its own
//     embedded PostgreSQL).
//
// The contract surface is ci.yml (nightly.yml exists; no registered script
// is nightly-only today — if one ever is, it lands on this table with its
// own note, not in an implicit hole).

import fs from "node:fs";
import path from "node:path";

import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function fail(msg: string): void {
  failures += 1;
  console.error(`  ✗ ${msg}`);
}
function ok(msg: string): void {
  console.log(`  ✓ ${msg}`);
}

// --- the registered scripts -------------------------------------------------

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
};
const scriptNames = Object.keys(pkg.scripts);
const registered = scriptNames.filter((s) => /^(test|bench):/.test(s));

// --- the CI contract surface ------------------------------------------------

const ciPath = path.join(ROOT, ".github", "workflows", "ci.yml");
if (!fs.existsSync(ciPath)) {
  console.error("ci.yml is missing — the CI contract surface is gone");
  process.exit(1);
}
// Strip line comments so a commented-out `npm run` step never counts as
// coverage. Run-block shell comments are comments too; stripping both is
// the honest reading of "appears in ci.yml".
const ci = fs
  .readFileSync(ciPath, "utf8")
  .split("\n")
  .map((l) => l.replace(/(^|\s)#.*$/, ""))
  .join("\n");
const ciRuns = new Set([...ci.matchAll(/npm run ([a-z0-9:_-]+)/gi)].map((m) => m[1]));

// --- the local check chain --------------------------------------------------

const checkChain = (pkg.scripts.check ?? "").match(/npm run ([a-z0-9:_-]+)/g)?.map((s) => s.replace("npm run ", "")) ?? [];
const chainSet = new Set(checkChain);

// --- 1. the unshieldable must-run list --------------------------------------

console.log("\n1. the must-run list (unshieldable — every entry must be a ci.yml step)");
const MUST_RUN = [
  "test:compiled-stroke-ir",
  "test:stroke-choreography",
  "test:p2b-integration",
  "bench:p2b-render",
  "test:ci-registration",
] as const;
for (const s of MUST_RUN) {
  if (!scriptNames.includes(s)) fail(`${s} is on the must-run list but is not registered in package.json`);
  else if (ciRuns.has(s)) ok(`${s} runs in ci.yml`);
  else fail(`${s} is registered but ci.yml never runs it — the P2B registration drift regrowed`);
}

// --- 2. the local/CI chain law ----------------------------------------------

console.log("\n2. the chain law (the batteries + this script must ride the local check chain too)");
const CHAIN_REQUIRED = ["test:compiled-stroke-ir", "test:stroke-choreography", "test:p2b-integration", "test:ci-registration"] as const;
for (const s of CHAIN_REQUIRED) {
  if (chainSet.has(s)) ok(`${s} rides the local npm run check chain`);
  else fail(`${s} left the local check chain — the local/CI split regrowed`);
}

// --- 3. the exclusion table -------------------------------------------------
// Every entry: [script, category, note]. The notes are the documented reasons;
// the category's structural claim is verified below and fails when stale.

const EXCLUSIONS: Array<[string, "bench-harness" | "check-chain-local" | "drill", string]> = [
  // bench harnesses — on-demand measurement/evidence harnesses (not gates)
  ["bench:whiteboard-recon", "bench-harness", "the whiteboard reconstruction quality benchmark (wb-recon-quality-benchmark.mts) — an on-demand measurement harness over generated reconstructions"],
  ["bench:whiteboard-recon-provider", "bench-harness", "the reconstruction provider experiment (wb-recon-provider-experiment.mts) — an on-demand provider experiment harness, not a gate"],
  ["bench:lanes", "bench-harness", "the phase-7 lane manifest builder (phase7-lane-manifest.mts) — regenerates docs/baselines/mp7-lane-manifest-*.json on demand"],
  ["bench:stroke-choreography", "bench-harness", "the algorithmic three-arm choreography benchmark (wb-choreography-benchmark.mts) — pen-travel measurement, on demand"],
  ["bench:classic", "bench-harness", "the classic-lane benchmark harness (benchmark-classic.mts) — on-demand measurement"],
  ["bench:story", "bench-harness", "the story-lane benchmark harness (benchmark-story.mts) — on-demand measurement"],
  ["bench:character", "bench-harness", "the character-lane benchmark harness (benchmark-character.mts) — on-demand measurement"],
  ["bench:failure-injection", "bench-harness", "the lane failure-injection drill (lane-failure-injection.mts) — arms chaos against live lanes, on demand"],
  ["test:whiteboard-wb02b-graph-extraction", "check-chain-local", "rides the local check chain — the WB-02B junction-aware graph-extraction battery (25 pins); CI-widening is a per-suite decision recorded HERE when made"],
  // check-chain suites awaiting a deliberate CI-widening decision — each rides
  // the local `npm run check` chain; CI runs its own step list and has never
  // run these as steps. Widening CI is a per-suite decision (runner minutes),
  // recorded HERE when made — never silently.
  // WB-SPRINT-01B-R WP8 widening (recorded): the EIGHT whiteboard acceptance
  // suites (wb02a, zs-canonical, wb03a, wb03b, wb03bs-capacity,
  // wb03bs-production-receipt, upload-transport, visual-gates) graduated
  // from chain-only to REAL CI steps in the dedicated `wb-acceptance` job
  // (ci.yml) — their exclusion rows were PRUNED per this checker's own
  // drift law (a claimed-claim must match reality).
  // WB-SPRINT-01B-R4 (recorded): the TWO milestone batteries (wb03c-s1-
  // adaptive-threshold, wb04a-centerline-handwriting) are registered +
  // chain-only because the ci.yml step write is BLOCKED at the transport:
  // the connected GitHub App lacks the `workflows` permission — writing
  // .github/workflows/ci.yml refuses with 403 "Resource not accessible by
  // integration" (the exact PR #92/M1 precedent, measured twice this
  // sprint: the two-file push silently dropped the ci.yml body, and the
  // single-file push refused). The rows hold while the scripts stay in the
  // chain and OUT of ci.yml; the CI-widening decision (adding the two
  // wb-acceptance steps and pruning these rows) rides an authorized
  // transport — recorded HERE, never silently.
  ["test:whiteboard-wb03c-s1-adaptive-threshold", "check-chain-local", "rides the local check chain — the WB-03C S1 Bradley–Roth adaptive-threshold battery (28 pins); the ci.yml wb-acceptance step is pending an authorized transport (the workflows-scope 403, PR #92 precedent) — recorded here per the drift law, never silently"],
  ["test:whiteboard-wb04a-centerline-handwriting", "check-chain-local", "rides the local check chain — the WB-04a centerline-handwriting battery (44 pins); the ci.yml wb-acceptance step is pending an authorized transport (the workflows-scope 403, PR #92 precedent) — recorded here per the drift law, never silently"],
  ["test:whiteboard-quality-profile", "check-chain-local", "rides the local check chain"],
  // WB-SPRINT-01B-R4 widening reconciliation (recorded): main widened the
  // WB-01 battery into ci.yml (via the PR #116/#129 merge lineage — main's
  // ci.yml carries the step while this branch's ci.yml copy predates it).
  // On the pull_request MERGE tree the step exists, so the chain-local row
  // below it claimed against STALE reality and this checker's own drift law
  // fired on CI ("claims chain-only but ci.yml now runs it — prune the
  // entry and record it"). The row is PRUNED per the law; on a branch-only
  // checkout (whose ci.yml still predates main's widening) the battery is
  // accounted by main's ci.yml step through the merge — and the recovery
  // artifact (docs/wb-sprint-01b lineage) carries main's ci.yml verbatim
  // plus the two R4 milestone steps, so the pruned state holds everywhere.
  // (The one-command completion for the two R4 batteries rides an
  // authorized transport — the workflows-scope 403 recorded above.)
  ["test:whiteboard-e2-boundary", "check-chain-local", "rides the local check chain — the R6 e2/ boundary battery (mission M1); CI-widening is a per-suite decision recorded HERE when made"],
  ["test:playbooks", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-workspace", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-render", "check-chain-local", "rides the local check chain"],
  ["test:playbook-create-flow", "check-chain-local", "rides the local check chain"],
  ["test:nvidia", "check-chain-local", "rides the local check chain"],
  ["test:s186-truncation", "check-chain-local", "rides the local check chain"],
  ["test:voice-director", "check-chain-local", "rides the local check chain"],
  ["test:tts-contract", "check-chain-local", "rides the local check chain"],
  ["test:voice-router-identity", "check-chain-local", "rides the local check chain"],
  ["test:voice-library", "check-chain-local", "rides the local check chain"],
  ["test:voice-segments", "check-chain-local", "rides the local check chain"],
  ["test:media-ledger", "check-chain-local", "rides the local check chain"],
  ["test:journey-ux", "check-chain-local", "rides the local check chain"],
  ["test:stage-cache", "check-chain-local", "rides the local check chain"],
  ["test:net-guard", "check-chain-local", "rides the local check chain"],
  ["test:tenant-registry", "check-chain-local", "rides the local check chain"],
  ["test:tenant-isolation", "check-chain-local", "rides the local check chain"],
  ["test:upload-limits", "check-chain-local", "rides the local check chain"],
  ["test:api-schemas", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-camera-groups", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-semantic-groups", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-behaviours", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-timeline-edit", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-path-authoring", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-scene-recipes", "check-chain-local", "rides the local check chain"],
  ["test:scene-recipe-route", "check-chain-local", "rides the local check chain"],
  ["test:whiteboard-layout", "check-chain-local", "rides the local check chain"],
  ["test:draw-map-route", "check-chain-local", "rides the local check chain"],
  ["test:log-contract", "check-chain-local", "rides the local check chain"],
  ["test:provider-status", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-graphics2d", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-graphics-workspace", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-compositor", "check-chain-local", "rides the local check chain"],
  ["test:playbooks-row-workspace", "check-chain-local", "rides the local check chain"],
  // five individually-noted drills
  ["test:import-wall", "drill", "the S140 serialized-admission race drill — fires concurrent imports against a live DB lane to prove the atomic wall; a fault-injection drill, not a per-push gate"],
  ["test:voicestudio", "drill", "drives a VoiceStudio-shaped loopback HTTP service over the real providerFetch path (live-shape adapter test with a local server), on demand"],
  ["test:s3-signer", "drill", "the fake-S3 signature-verification battery — its own local HTTP server rebuilds and verifies canonical requests; an on-demand signature drill"],
  ["test:drill:pg", "drill", "boots a scratch PostgreSQL 17 cluster via embedded-postgres and runs the production-lane recovery drill; CI's postgres job covers migrations + wedge recovery via pg-ci-verify"],
  ["test:whiteboard-e2", "drill", "the full-project E2 battery (real ffmpeg + real resvg render, sha256 determinism over a full render); CI covers the same surface with smoke-render + runtime-P0 + trace"],
];

console.log("\n3. the exclusion table (structural claims verified at runtime)");
const excluded = new Set<string>();
const byCategory = { "bench-harness": 0, "check-chain-local": 0, drill: 0 } as Record<string, number>;
for (const [script, category, _note] of EXCLUSIONS) {
  excluded.add(script);
  byCategory[category] += 1;
  if (!scriptNames.includes(script)) {
    fail(`exclusion entry ${script} (${category}) is stale: the script is no longer registered — prune the entry`);
    continue;
  }
  const inChain = chainSet.has(script);
  const inCI = ciRuns.has(script);
  if (category === "bench-harness" || category === "drill") {
    if (inCI) fail(`exclusion entry ${script} (${category}) claims an on-demand harness but ci.yml now runs it — reclassify or prune`);
    else if (inChain) fail(`exclusion entry ${script} (${category}) claims an on-demand harness but it joined the check chain — reclassify`);
    else ok(`${script} (${category}) — on-demand, claimed`);
  } else {
    if (inCI) fail(`exclusion entry ${script} (${category}) claims chain-only but ci.yml now runs it — the CI-widening decision happened; prune the entry and record it`);
    else if (!inChain) fail(`exclusion entry ${script} (${category}) claims it rides the check chain but the chain no longer runs it — the entry's claim stopped holding`);
    else ok(`${script} (${category}) — chain-only, claimed`);
  }
  if (category === "drill" && script === "test:drill:pg") {
    const src = path.join(ROOT, "scripts", "pg-drill.mts");
    const toolClaim = fs.existsSync(src) && fs.readFileSync(src, "utf8").includes("embedded-postgres");
    if (!toolClaim) fail(`exclusion entry ${script} names the embedded-postgres toolchain as its reason, but scripts/pg-drill.mts no longer references it — the note rotted`);
  }
}

// --- 4. no silent absence ---------------------------------------------------

console.log("\n4. no silent absence (every registered script is a ci.yml step or an exclusion)");
const unexplained: string[] = [];
for (const s of registered) {
  if (!ciRuns.has(s) && !excluded.has(s)) unexplained.push(s);
}
if (unexplained.length === 0) ok(`all ${registered.length} registered test:*/bench:* scripts accounted for`);
else for (const s of unexplained) fail(`${s} is registered but runs nowhere in ci.yml and carries no exclusion entry — the drift this battery exists for`);

// --- 5. no dead steps -------------------------------------------------------

console.log("\n5. no dead steps (every test:*/bench:* step in ci.yml is a registered script)");
const orphans = [...ciRuns].filter((s) => /^(test|bench):/.test(s) && !scriptNames.includes(s));
if (orphans.length === 0) ok("no dead test:*/bench:* steps in ci.yml");
else for (const s of orphans) fail(`ci.yml runs ${s} but package.json does not register it — a dead step`);

// --- summary ----------------------------------------------------------------

const inCI = registered.filter((s) => ciRuns.has(s)).length;
console.log("\n--- summary ---");
console.log(`registered test:*/bench:* scripts: ${registered.length}`);
console.log(`running as ci.yml steps:            ${inCI}`);
console.log(`exclusions: bench-harness ${byCategory["bench-harness"]}, check-chain-local ${byCategory["check-chain-local"]}, drill ${byCategory.drill} (total ${EXCLUSIONS.length})`);
console.log(`unexplained: ${unexplained.length}`);

if (failures > 0) {
  console.error(`\nFAILED: ${failures} registration-drift violation(s)`);
  process.exit(1);
}
console.log("\nPASSED: CI registration matches package.json — no silent absence, no dead steps, no rotted exclusions");
