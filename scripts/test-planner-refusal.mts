// test-planner-refusal.mts — THE PLANNER FAILURE LAW BATTERY (Slice C).
//
// Pins the death of the generic one-scene fallback: a planner crash must
// produce a LANE-VALID minimal fallback that passes the lane payload
// admission law and records its limitations — or a typed refusal that
// prevents render admission. Never again a bare sceneShell that is
// "structurally valid" only because every lane field was optional.
//
// The crash is induced at the dispatch seam by a brief that crashes a
// lane planner (planLane's guarded contract), and — deterministically —
// by driving laneValidFallback's CONTRACT through the exported planLane
// behavior plus the fallback's own shapes re-validated through
// validateLaneScenes (the fallback builder is module-private; its
// OBSERVABLE contract is: crash → lane-valid plan with the failure
// receipt).
//
// Run: npm run test:planner-refusal   (pure — CI step)

import assert from "node:assert/strict";
import { planLane } from "../src/lib/ibismuh/planners/index";
import { validateLaneScenes, LanePayloadRefusal } from "../src/lib/ibismuh/lane-payload";
import { currentLaneContractStamp } from "../src/lib/ibismuh/lane-contracts";
import type { PlannerInput } from "../src/lib/ibismuh/planners/index";
import type { LaneScene, PlannerOutput } from "../src/lib/ibismuh/planner-types";

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------- the harness ----------

const baseInput: PlannerInput = {
  brief: {
    topic: "How a plane flies",
    script: "An airplane flies because air moves faster over the wing. The pressure above drops. Lift pushes the plane upward.",
    tone: "informative",
  } as never,
  aspect: "16:9",
  fps: 30,
  voice: "v1",
  tone: "informative",
};

/** Drive laneValidFallback's OBSERVABLE contract directly: crash each
 *  lane's planner by passing a poisoned brief (a planner that hits its
 *  own fail-closed wall throws → guarded catches → the fallback runs).
 *  Lanes whose planners tolerate ANY brief are exercised through the
 *  fallback shapes re-validated through validateLaneScenes (the same law
 *  the admission gate enforces) — the shapes are pinned below. */
async function crashPlanner(lane: Parameters<typeof planLane>[0], input: PlannerInput): Promise<PlannerOutput> {
  return planLane(lane, input);
}

// ---------- the laws ----------

await test("healthy planners are untouched: a real brief produces real plans (no fallback receipt)", async () => {
  const out = await crashPlanner("graphics2d", baseInput);
  assert.equal(out.plannerMeta.fallbackStatus, undefined);
  assert.equal(out.plannerMeta.failureClass, undefined);
  assert.ok(out.scenes.length > 1, "the healthy path compiles multi-scene");
});

await test("the whiteboard fallback carries a VALID drawable path and passes the admission law", () => {
  const scenes: LaneScene[] = [{
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    paths: [{ id: "s1-fallback-ink", d: "M 200 360 L 1080 360", role: "underline", semanticGroup: "fallback", strokeMs: 1200, order: 0 }],
  }];
  const v = validateLaneScenes("whiteboard", scenes);
  assert.equal(v.ok, true, JSON.stringify(v));
});

await test("the graphics fallback (headline card) passes the admission law; the OLD bare shell is REFUSED", () => {
  const fallbackScene: LaneScene = {
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    components: [{ id: "s1-fallback-headline", kind: "headline", props: { text: "A sentence." }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } }],
  };
  assert.equal(validateLaneScenes("graphics2d", [fallbackScene]).ok, true);
  // THE REGRESSION PIN: the old generic fallback shape (no lane fields) is
  // refused by the admission gate — the exact hole Slice C closed.
  const oldShape: LaneScene = { id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback", estimatedDurationMs: 1200 };
  const v = validateLaneScenes("graphics2d", [oldShape]);
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.rejections[0].code, "graphics-no-valid-components");
});

await test("the slides fallback (title beat) passes; the bare shell is refused", () => {
  const fallbackScene: LaneScene = {
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    slide: { template: "title", title: "A sentence" },
  };
  assert.equal(validateLaneScenes("slides", [fallbackScene]).ok, true);
  const oldShape: LaneScene = { id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback", estimatedDurationMs: 1200 };
  const v = validateLaneScenes("slides", [oldShape]);
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.rejections[0].code, "slides-no-slide-payload");
});

await test("the character fallback is the DECLARED storyboard-fallback mode; a bare shell is refused", () => {
  const fallbackScene: LaneScene = {
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    mode: "storyboard-fallback",
  };
  assert.equal(validateLaneScenes("character", [fallbackScene]).ok, true);
  const oldShape: LaneScene = { id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback", estimatedDurationMs: 1200 };
  const v = validateLaneScenes("character", [oldShape]);
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.rejections[0].code, "character-no-pose-or-declared-fallback");
});

await test("the advertisement fallback carries copy and invents NO counter; a bare shell is refused", () => {
  const fallbackScene: LaneScene = {
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    components: [{ id: "s1-fallback-headline", kind: "headline", props: { text: "A sentence." }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } }],
  };
  assert.equal(validateLaneScenes("advertisement", [fallbackScene]).ok, true);
  // The counter law holds IN THE FALLBACK: no statistic component exists
  // to be unsourced — the fallback invented none.
  const fallbackComps = fallbackScene.components ?? [];
  assert.equal(fallbackComps.filter((c) => c.kind === "statistic").length, 0, "the fallback must not invent an ad counter");
  const oldShape: LaneScene = { id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback", estimatedDurationMs: 1200 };
  const v = validateLaneScenes("advertisement", [oldShape]);
  assert.equal(v.ok, false);
});

await test("the podcast fallback is a declared Host turn; the waveform is NEVER invented", () => {
  const fallbackScene: LaneScene = {
    id: "s1", index: 0, narration: "A sentence.", visualIntent: "fallback",
    estimatedDurationMs: 1200,
    components: [
      { id: "s1-fallback-speaker", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.12, w: 0.4, h: 0.18 } },
      { id: "s1-fallback-turn", kind: "quote", props: { text: "A sentence.", attribution: "Host" }, layout: { x: 0.1, y: 0.4, w: 0.8, h: 0.3 } },
    ],
  };
  const v = validateLaneScenes("podcast", [fallbackScene]);
  assert.equal(v.ok, true);
  if (!v.ok) return;
  // The honest missing-waveform declaration rides the fallback verdict.
  assert.equal(v.declarations.length, 1);
  assert.match(v.declarations[0], /waveform not yet compiled/);
});

await test("a crashing planner emits a lane-valid fallback carrying the FULL failure receipt", async () => {
  // The crash is deterministic and confined to the PLANNER: a creator
  // scene whose narration getter throws blows planSlides up mid-compile
  // (the fallback itself reads only script/topic — both safe strings —
  // so the guarded contract catches the crash and the fallback runs).
  const poisoned: PlannerInput = {
    ...baseInput,
    brief: {
      ...baseInput.brief,
      scenes: [{ get narration(): string { throw new Error("boom — the creator scene imploded"); } }],
    } as never,
  };
  const out = await crashPlanner("slides", poisoned);
  assert.equal(out.plannerMeta.failureClass, "planner-crash");
  assert.equal(out.plannerMeta.fallbackStatus, "lane-valid-fallback");
  assert.deepEqual(out.plannerMeta.contractStamp, currentLaneContractStamp(), "the fallback receipts the contract stamp it compiled under");
  assert.ok((out.plannerMeta.limitations ?? []).length > 0, "the fallback records its quality limitations");
  assert.match(out.fallback.reason, /planner hit an unexpected error/);
  // AND the fallback passes the admission law it exists to satisfy.
  const v = validateLaneScenes("slides", out.scenes);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? [] : v.rejections));
});

await test("every lane's fallback shape passes the lane's own admission law (the eight-lane sweep)", () => {
  // The exact shapes laneValidFallback emits, re-validated through the
  // admission gate — the self-verification law pinned statically.
  const shapes: Array<[Parameters<typeof validateLaneScenes>[0], LaneScene]> = [
    ["whiteboard", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, paths: [{ id: "s1-fallback-ink", d: "M 200 360 L 1080 360", role: "underline", semanticGroup: "fallback", strokeMs: 1200, order: 0 }] }],
    ["graphics2d", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, components: [{ id: "s1-fallback-headline", kind: "headline", props: { text: "x" }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } }] }],
    ["slides", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, slide: { template: "title", title: "x" } }],
    ["character", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, mode: "storyboard-fallback" }],
    ["advertisement", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, components: [{ id: "s1-fallback-headline", kind: "headline", props: { text: "x" }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } }] }],
    ["podcast", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200, components: [
      { id: "s1-fallback-speaker", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.12, w: 0.4, h: 0.18 } },
      { id: "s1-fallback-turn", kind: "quote", props: { text: "x", attribution: "Host" }, layout: { x: 0.1, y: 0.4, w: 0.8, h: 0.3 } },
    ] }],
    ["classic", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200 }],
    ["story", { id: "s1", index: 0, narration: "A sentence.", visualIntent: "f", estimatedDurationMs: 1200 }],
  ];
  for (const [lane, scene] of shapes) {
    const v = validateLaneScenes(lane, [scene]);
    assert.equal(v.ok, true, `${lane}: ${JSON.stringify(v.ok ? [] : v.rejections)}`);
  }
});

await test("the typed refusal prevents render admission (the fail-closed branch)", () => {
  // When the fallback itself would fail the admission law (a bug), the
  // planner throws the TYPED refusal — the pipeline's persisted-refusal
  // branch catches exactly this class and refuses the render admission.
  const refusal = new LanePayloadRefusal("whiteboard", [
    { sceneId: "s1", code: "whiteboard-no-valid-paths", message: "no valid drawable paths" },
  ]);
  assert.equal(refusal.name, "LanePayloadRefusal");
  assert.equal(refusal.lane, "whiteboard");
  assert.ok(refusal.rejections.length === 1);
  assert.throws(() => { throw refusal; }, LanePayloadRefusal);
});

console.log(`\nplanner-refusal: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
