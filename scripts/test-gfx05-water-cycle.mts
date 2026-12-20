#!/usr/bin/env node
// GFX-SPRINT-05 M7 — the WATER-CYCLE generalization fixture battery
// (Phase 15): the non-solar sequence compiles through the SAME public
// entry point with a registry that carries NO solar assets.
//
// Run: node --import tsx scripts/test-gfx05-water-cycle.mts  (pure)
// ---------------------------------------------------------------------------
import assert from "node:assert/strict";

import { compileVisualProduction } from "../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { waterCyclePlan, waterCycleRegistry } from "../src/lib/ibismuh/graphics/authoring/fixtures/water-cycle";

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`  FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const registry = waterCycleRegistry();
const plan = waterCyclePlan(registry);
const style = defaultArtDirection();
const result = compileVisualProduction(plan, style, registry);

check("fixture: the registry carries NO solar assets (the no-benchmark logic law)", () => {
  for (const a of registry.list()) {
    assert.ok(!a.id.includes("solar"), `solar asset "${a.id}" leaked into the fixture pack`);
    assert.ok(!a.semanticTags.includes("solar"), `solar tag on "${a.id}"`);
  }
});

check("fixture: the plan validates with zero errors", () => {
  const errors = result.qualityReport.planIssues.filter((i) => i.severity === "error");
  assert.deepEqual(errors, [], JSON.stringify(errors));
});

check("fixture: the doc compiles clean (0 doc errors, 0 compile issues)", () => {
  assert.ok(result.doc !== null, "doc refused");
  assert.deepEqual(result.qualityReport.docErrors, []);
  assert.deepEqual(result.qualityReport.compileIssues, []);
});

check("fixture: exactly 144 frames = 6 seconds at 24 fps", () => {
  assert.equal(plan.frameCount, 144);
  const sum = plan.scenes.reduce((n, s) => n + s.durationFrames, 0);
  assert.equal(sum, 144);
});

check("fixture: cloud + terrain assets are REUSED from the environment family", () => {
  const ids = registry.list().map((a) => a.id);
  assert.ok(ids.includes("env/cloud"));
  assert.ok(ids.includes("env/terrain"));
  assert.ok(ids.includes("env/hills"));
  const cloudInstance = plan.scenes[0].instances.find((i) => i.assetId === "env/cloud");
  assert.ok(cloudInstance !== undefined, "the cloud instance is missing");
});

check("fixture: the raindrops ride semantic path events with causal scheduling", () => {
  const drops = plan.scenes[0].events.filter((e) => e.targetId.startsWith("drop-") && e.property === "position.y");
  assert.equal(drops.length, 3);
  for (const d of drops) {
    assert.ok(d.startFrame >= 48 && d.startFrame + d.durationFrames <= 96, `${d.id} leaves the rain window`);
    assert.equal(d.easing, "linear", "the continuous fall rides linear easing");
  }
  // causal chain: every fall depends on its entrance, every exit on its fall
  const d1fall = drops.find((d) => d.targetId === "drop-1");
  assert.ok(d1fall !== undefined && d1fall.dependencies.includes("d1-in"));
  const d1out = plan.scenes[0].events.find((e) => e.id === "d1-out");
  assert.ok(d1out !== undefined && d1out.dependencies.includes("d1-fall"));
});

check("fixture: the puddle grows as the CAUSAL consequence of the rain", () => {
  const grow = plan.scenes[0].events.find((e) => e.id === "puddle-grow");
  assert.ok(grow !== undefined);
  assert.equal(grow.property, "scale");
  // the TRANSITIVE causal chain: grow waits on puddle-in, which waits on
  // the last droplet's exit (the rain)
  const puddleIn = plan.scenes[0].events.find((e) => e.id === "puddle-in");
  const d3out = plan.scenes[0].events.find((e) => e.id === "d3-out");
  assert.ok(grow.dependencies.includes("puddle-in"), "the grow waits on the puddle entrance");
  assert.ok(puddleIn !== undefined && puddleIn.dependencies.includes("d3-out"), "the puddle waits for the rain");
  assert.ok(d3out !== undefined && grow.startFrame >= d3out.startFrame + d3out.durationFrames);
});

check("fixture: the labels place inside the safe area (0 failures)", () => {
  assert.deepEqual(result.qualityReport.creativeFindings.filter((f) => f.code === "TYPO-010"), []);
});

check("fixture: the compiled doc passes the production QA sweep", () => {
  const fails = result.qualityReport.qaFindings.filter((f) => f.severity === "error");
  assert.deepEqual(fails, [], JSON.stringify(fails.slice(0, 6)));
});

check("fixture: the motion schedule carries the staggered, causal timings", () => {
  const schedule = result.motionSchedule["water-cycle"];
  assert.ok(schedule !== undefined && schedule.length >= 12, `schedule ${schedule?.length}`);
  const d1 = schedule.find((s) => s.eventId === "d1-fall");
  const d2 = schedule.find((s) => s.eventId === "d2-fall");
  assert.ok(d1 !== undefined && d2 !== undefined && d2.startFrame > d1.startFrame, "the stagger is lost");
});

console.log(`GFX-05 water-cycle battery: ${passed}/${passed + failed} checks pass`);
process.exit(failed > 0 ? 1 : 0);
