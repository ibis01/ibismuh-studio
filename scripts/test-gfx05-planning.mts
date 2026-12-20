#!/usr/bin/env node
// GFX-SPRINT-05 M3/M4 — the composition solver, choreography, camera
// planner, continuity and typography battery.
//
// Run: node --import tsx scripts/test-gfx05-planning.mts   (pure, no DB)
// ---------------------------------------------------------------------------

import assert from "node:assert/strict";

import {
  after,
  animatedInstanceIds,
  followPath,
  focus,
  hold,
  matchTransition,
  parallel,
  samplePathKeys,
  scheduleEvents,
  sequence,
  stagger,
} from "../src/lib/ibismuh/graphics/authoring/choreography";
import {
  cameraForAnchor,
  planCamera,
  worldToScreen,
  zoomForTarget,
} from "../src/lib/ibismuh/graphics/authoring/camera-planner";
import { evaluateContinuity } from "../src/lib/ibismuh/graphics/authoring/continuity";
import {
  ARCHETYPE_REGIONS,
  COST_WEIGHTS,
  solveComposition,
} from "../src/lib/ibismuh/graphics/authoring/composition-solver";
import {
  captionBarFinding,
  placeLabel,
  placeSceneLabels,
} from "../src/lib/ibismuh/graphics/authoring/typography";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { validatePlan } from "../src/lib/ibismuh/graphics/authoring/validation";
import { EASING_POLICY } from "../src/lib/ibismuh/graphics/authoring/contracts";
import type {
  MotionEvent,
  SceneInstance,
  SceneSpec,
  SemanticProductionPlan,
} from "../src/lib/ibismuh/graphics/authoring/contracts";
import type { AssetDefinition, ContinuitySpec } from "../src/lib/ibismuh/graphics/authoring/contracts";
import type { Bounds } from "../src/lib/ibismuh/graphics/authoring/geometry";

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    if (process.env.STACK === "1" && e instanceof Error) console.error(e.stack);
    console.error(`  FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const ev = (id: string, startFrame: number, durationFrames: number, extra: Partial<MotionEvent> = {}): MotionEvent => ({
  id,
  targetId: "t",
  property: "position.x",
  from: 0,
  to: 100,
  startFrame,
  durationFrames,
  easing: "standard",
  dependencies: [],
  purpose: "movement",
  ...extra,
});

// ---------------------------------------------------------------------------
// CHOREOGRAPHY
// ---------------------------------------------------------------------------

check("choreography: sequence chains dependencies in order", () => {
  const [, b, c] = sequence([ev("a", 0, 10), ev("b", 0, 10), ev("c", 0, 10)]);
  assert.deepEqual(b.dependencies, ["a"]);
  assert.deepEqual(c.dependencies, ["b"]);
});

check("choreography: parallel adds no constraints", () => {
  const [a, b] = parallel([ev("a", 0, 10), ev("b", 0, 10)]);
  assert.deepEqual(a.dependencies, []);
  assert.deepEqual(b.dependencies, []);
});

check("choreography: stagger lays out explicit integer starts", () => {
  const events = stagger([ev("a", 5, 10), ev("b", 5, 10), ev("c", 5, 10)], 3);
  assert.deepEqual(events.map((e) => e.startFrame), [5, 8, 11]);
});

check("choreography: after() carries the delay into the scheduling law", () => {
  const a = ev("a", 0, 24);
  const b = after(ev("b", 0, 10), "a", 12);
  const { scheduled, issues } = scheduleEvents([a, b]);
  assert.deepEqual(issues, []);
  const sb = scheduled.find((s) => s.event.id === "b");
  assert.ok(sb !== undefined);
  // start = max(explicit 0, depEnd 24 + delay 12) = 36
  assert.equal(sb.start, 36);
});

check("choreography: hold advances the frame cursor", () => {
  assert.equal(hold(10, 24), 34);
  assert.throws(() => hold(0, 0), /positive/);
});

check("choreography: followPath carries waypoints and validates position-only", () => {
  const p = followPath("pellet", [[0, 0], [100, 40], [200, 0]], { id: "path", startFrame: 0, durationFrames: 48 });
  assert.equal(p.waypoints?.length, 3);
  assert.equal(p.property, "position.x");
  const plan = basePlan();
  plan.scenes[0].events.push({ ...p, targetId: "i2" });
  const issues = validatePlan({ plan });
  assert.deepEqual(issues.filter((i) => i.severity === "error"), []);
});

check("choreography: the scheduler implements start = max(explicit, depEnd)", () => {
  const a = ev("a", 10, 20);
  const b = ev("b", 0, 10, { dependencies: ["a"] });
  const { scheduled } = scheduleEvents([b, a]);
  const sb = scheduled.find((s) => s.event.id === "b");
  assert.ok(sb !== undefined);
  assert.equal(sb.start, 30);
});

check("choreography: cycles refuse with a named finding", () => {
  const a = ev("a", 0, 10, { dependencies: ["b"] });
  const b = ev("b", 0, 10, { dependencies: ["a"] });
  const { issues } = scheduleEvents([a, b]);
  assert.ok(issues.some((i) => i.code === "CHORE-010"));
});

check("choreography: post-schedule overlapping writes refuse", () => {
  // b depends on a; b's scheduled start [30, 50) overlaps a second x event
  // explicitly written across [35, 55) on the same property
  const a = ev("a", 10, 20);
  const b = ev("b", 0, 20, { dependencies: ["a"] });
  const x = ev("x", 35, 20);
  const { issues } = scheduleEvents([a, b, x]);
  assert.ok(issues.some((i) => i.code === "CHORE-020"), JSON.stringify(issues));
});

check("choreography: focus() is an emphasis-scale event; matchTransition fades in", () => {
  const f = focus("cell", { id: "focus-1", startFrame: 10, durationFrames: 12 });
  assert.equal(f.purpose, "emphasis");
  assert.equal(f.property, "scale");
  const m = matchTransition("house", { id: "mt", startFrame: 0, durationFrames: 12 });
  assert.equal(m.purpose, "continuity");
  assert.equal(m.property, "opacity");
});

check("choreography: path sampling keeps endpoints and the key wall", () => {
  const keys = samplePathKeys([[0, 0], [480, -100], [960, 0]], 64);
  assert.deepEqual(keys[0], [0, 0]);
  assert.ok(Math.abs(keys[keys.length - 1][0] - 960) < 1e-6);
  assert.ok(keys.length <= 17, `keys ${keys.length} > 17`);
});
check("choreography: animated ids include the whole parent chain", () => {
  const instances: SceneInstance[] = [
    { id: "parent", semanticId: "e", assetId: "a", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 1 },
    { id: "child", semanticId: "e", assetId: "a", parentId: "parent", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 2 },
  ];
  const ids = animatedInstanceIds([ev("m", 0, 10, { targetId: "child" })], instances);
  assert.ok(ids.has("child") && ids.has("parent"));
});

check("choreography: the easing policy rides the engine's closed curves", () => {
  assert.equal(EASING_POLICY["camera-glide"], "glide");
  assert.equal(EASING_POLICY.entrance, "measured-out");
});

// ---------------------------------------------------------------------------
// CAMERA PLANNER
// ---------------------------------------------------------------------------

check("camera: the zoom law is min(aw/tw, ah/th) clamped", () => {
  // board 1920x1080; target 960x540 at occupancy 1 → min(2, 2) = 2
  assert.equal(zoomForTarget({ x: 0, y: 0, width: 960, height: 540 }, 1920, 1080, 1), 2);
  // a full-width short target → width binds at 1 (already the zoom floor)
  assert.equal(zoomForTarget({ x: 0, y: 0, width: 1920, height: 360 }, 1920, 1080, 1), 1);
  // clamp to zoomMax 4
  assert.equal(zoomForTarget({ x: 0, y: 0, width: 240, height: 135 }, 1920, 1080, 1), 4);
  // occupancy scales the available viewport
  assert.equal(zoomForTarget({ x: 0, y: 0, width: 960, height: 540 }, 1920, 1080, 0.5), 1);
});

check("camera: placement lands the anchor exactly on the screen point (#gcam parity)", () => {
  const cam = cameraForAnchor([1300, 700], [900, 400], 2.5, 1920, 1080);
  const screen = worldToScreen([1300, 700], cam, 1920, 1080);
  assert.ok(Math.abs(screen[0] - 900) < 1e-9, `x ${screen}`);
  assert.ok(Math.abs(screen[1] - 400) < 1e-9, `y ${screen}`);
});

check("camera: the plan compiles to strictly ascending keys inside the clock", () => {
  const moves = [
    { id: "m1", kind: "establish" as const, startFrame: 0, durationFrames: 24 },
    { id: "m2", kind: "pushIn" as const, startFrame: 24, durationFrames: 40, targetBounds: { x: 800, y: 200, width: 700, height: 420 }, occupancy: 0.9 },
    { id: "m3", kind: "hold" as const, startFrame: 64, durationFrames: 32 },
  ];
  const plan = planCamera(moves, 24, 1920, 1080, 96);
  assert.deepEqual(plan.issues, []);
  assert.ok(plan.keys.length >= 2 && plan.keys.length <= 16);
  for (let i = 1; i < plan.keys.length; i++) {
    assert.ok(plan.keys[i].tMs > plan.keys[i - 1].tMs, `keys ascend at ${i}`);
  }
  assert.equal(plan.keys[plan.keys.length - 1].tMs, 4000);
  // zoom stays inside the engine bounds
  for (const k of plan.keys) assert.ok(k.zoom >= 1 && k.zoom <= 4);
});

check("camera: a matchCut lands instantly (same-timestamp collapse)", () => {
  const plan = planCamera([
    { id: "hold1", kind: "hold", startFrame: 0, durationFrames: 12 },
    { id: "cut", kind: "matchCut", startFrame: 12, durationFrames: 1, targetBounds: { x: 500, y: 300, width: 800, height: 400 }, occupancy: 0.9 },
  ], 24, 1920, 1080, 24);
  const cutKey = plan.keys.find((k) => k.zoom > 1);
  assert.ok(cutKey !== undefined, "the cut zooms");
});

// ---------------------------------------------------------------------------
// CONTINUITY
// ---------------------------------------------------------------------------

const boardW = 1920;
const boardH = 1080;

function boxAsset(id: string): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: -120, width: 120, height: 120 },
    semanticTags: ["test"],
    root: {
      kind: "path",
      id: `${id}-b`,
      commands: [
        { cmd: "M", coords: [0, -120] },
        { cmd: "L", coords: [120, -120] },
        { cmd: "L", coords: [120, 0] },
        { cmd: "L", coords: [0, 0] },
        { cmd: "Z", coords: [] },
      ],
      fill: "#aabbcc",
    },
    anchors: [{ id: "center", position: [60, -60] }],
    provenance: { author: "GFX-05 test fixture", license: "UNLICENSED (house original)" },
  };
}

const reg = new Map<string, AssetDefinition>([["asset/box", boxAsset("asset/box")]]);

function continuityPlan(): SemanticProductionPlan {
  return {
    version: 1,
    id: "cont",
    title: "Continuity test",
    fps: 24,
    width: 1920,
    height: 1080,
    frameCount: 48,
    entities: [{ id: "orb", concept: "the orb", role: "subject", importance: 1, relationships: [] }],
    beats: [{ id: "b", objective: "follow the orb", entityIds: ["orb"], action: "move", durationFrames: 24, dependencies: [] }],
    scenes: [
      {
        id: "s1", title: "A", archetype: "object-close-up", durationFrames: 24,
        background: "#A8D8EA", narrative: "The orb sits.", beatIds: ["b"],
        instances: [{ id: "orb-a", semanticId: "orb", assetId: "asset/box", position: [960, 800], scale: [1, 1], rotationDeg: 0, layer: 1 }],
        events: [], labels: [],
      },
      {
        id: "s2", title: "B", archetype: "object-close-up", durationFrames: 24,
        background: "#A8D8EA", narrative: "The orb continues.", beatIds: ["b"],
        instances: [{ id: "orb-b", semanticId: "orb", assetId: "asset/box", position: [400, 300], scale: [1, 1], rotationDeg: 0, layer: 1 }],
        events: [], labels: [],
      },
    ],
    continuity: [{
      fromSceneId: "s1", toSceneId: "s2",
      matches: [{ sourceId: "orb-a", targetId: "orb-b" }],
      policy: "interpolate",
    }],
  };
}

check("continuity: the interpolate correction closes the anchor jump to ≤ 2px", () => {
  const plan = continuityPlan();
  const camS1 = { zoom: 1, tx: 0, ty: 0 };
  const camS2 = { zoom: 2, tx: -300, ty: -150 };
  const input = {
    plan,
    registry: reg,
    cameraAt: (sceneId: string, _b: "start" | "end") => (sceneId === "s1" ? camS1 : camS2),
  };
  const before = evaluateContinuity(plan.continuity[0], input, boardW, boardH);
  assert.ok(before.anchors[0].jumpPx > 2, `expected an initial jump, got ${before.anchors[0]?.jumpPx}`);
  // apply the correction, then re-evaluate
  const corrected = before.corrections.get("orb-b");
  assert.ok(corrected !== undefined);
  plan.scenes[1].instances[0].position = corrected;
  const afterEval = evaluateContinuity(plan.continuity[0], input, boardW, boardH);
  assert.deepEqual(afterEval.issues.filter((i) => i.severity === "error"), [], JSON.stringify(afterEval.issues));
  assert.ok(afterEval.anchors[0].jumpPx <= 2, `post-correction jump ${afterEval.anchors[0].jumpPx}px`);
});

check("continuity: crossfade maps to the native crossfade; mask-reveal to iris", () => {
  const plan = continuityPlan();
  const cam = { zoom: 1, tx: 0, ty: 0 };
  const input = { plan, registry: reg, cameraAt: () => cam };
  const cf: ContinuitySpec = { ...plan.continuity[0], policy: "crossfade" };
  const mr: ContinuitySpec = { ...plan.continuity[0], policy: "mask-reveal" };
  assert.equal(evaluateContinuity(cf, input, boardW, boardH).transitions.get("s1->s2")?.type, "crossfade");
  assert.equal(evaluateContinuity(mr, input, boardW, boardH).transitions.get("s1->s2")?.type, "iris");
});

// ---------------------------------------------------------------------------
// TYPOGRAPHY
// ---------------------------------------------------------------------------

const style = defaultArtDirection();

check("typography: a label places beside its target inside the safe area", () => {
  const result = placeLabel({
    label: { id: "l1", text: "Solar modules", level: "technicalLabel", targetId: "t" },
    targetBounds: { x: 800, y: 500, width: 300, height: 200 },
    occupied: [],
    placedLabels: [],
    board: { width: 1920, height: 1080 },
    style,
  });
  assert.ok(result.ok, JSON.stringify(result));
  const safeX = 64, safeY = 64;
  assert.ok(result.placement.bounds.x >= safeX && result.placement.bounds.y >= safeY);
  assert.ok(result.placement.bounds.x + result.placement.bounds.width <= 1920 - safeX);
});

check("typography: a label that cannot fit refuses with a typed failure", () => {
  const result = placeLabel({
    label: { id: "lbig", text: "This is an enormously long label that cannot possibly fit anywhere on the board at all", level: "primaryTitle" },
    targetBounds: { x: 100, y: 100, width: 1700, height: 800 },
    occupied: [],
    placedLabels: [],
    board: { width: 1920, height: 1080 },
    style,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "TYPO-010");
});

check("typography: the caption-bar finding flags the slide-deck pattern", () => {
  const placements = [1, 2, 3].map((i) => ({
    labelId: `l${i}`,
    side: "bottom" as const,
    position: [100 * i, 900] as [number, number],
    bounds: { x: 100 * i, y: 900, width: 80, height: 36 },
    score: 0.5,
  }));
  assert.ok(captionBarFinding(placements, { width: 1920, height: 1080 }) !== undefined);
  assert.ok(captionBarFinding(placements.slice(0, 1), { width: 1920, height: 1080 }) === undefined);
});

check("typography: sequential placement avoids label–label collisions", () => {
  const { placements, failures } = placeSceneLabels(
    [
      { id: "a", text: "Roof plane", level: "technicalLabel", targetId: "t" },
      { id: "b", text: "Cell grid", level: "technicalLabel", targetId: "t" },
    ],
    () => ({ targetBounds: { x: 900, y: 400, width: 240, height: 160 }, occupied: [] }),
    { width: 1920, height: 1080 },
    style,
  );
  assert.deepEqual(failures, []);
  const hit = (a: Bounds, b: Bounds): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  assert.ok(!hit(placements[0].bounds, placements[1].bounds), "two labels share one box");
});

// ---------------------------------------------------------------------------
// COMPOSITION SOLVER
// ---------------------------------------------------------------------------

check("solver: cost weights sum to one", () => {
  const sum = COST_WEIGHTS.focalPlacement + COST_WEIGHTS.hierarchy + COST_WEIGHTS.labelReadability +
    COST_WEIGHTS.alignment + COST_WEIGHTS.balance + COST_WEIGHTS.continuity;
  assert.ok(Math.abs(sum - 1) < 1e-9, `weights sum ${sum}`);
});

function solveFixtureScene(): { plan: SemanticProductionPlan; scene: SceneSpec } {
  const scene: SceneSpec = {
    id: "s", title: "Close-up", archetype: "object-close-up", durationFrames: 48,
    background: "#A8D8EA", narrative: "The module fills the frame.", beatIds: [],
    instances: [
      { id: "mod", semanticId: "module", assetId: "asset/box", position: [960, 700], scale: [1, 1], rotationDeg: 0, layer: 2 },
      { id: "note", semanticId: "label", assetId: "asset/box", position: [200, 300], scale: [1, 1], rotationDeg: 0, layer: 1 },
    ],
    events: [], labels: [],
  };
  const plan: SemanticProductionPlan = {
    version: 1, id: "solver", title: "Solver test", fps: 24, width: 1920, height: 1080, frameCount: 48,
    entities: [
      { id: "module", concept: "a solar module", role: "subject", importance: 1, relationships: [] },
      { id: "label", concept: "a note", role: "support", importance: 0.3, relationships: [] },
    ],
    beats: [], scenes: [scene], continuity: [],
  };
  return { plan, scene };
}

check("solver: a valid close-up solves deterministically with the exact cost law", () => {
  const { plan, scene } = solveFixtureScene();
  const result = solveComposition({
    plan,
    scene,
    entityOf: (id) => plan.entities.find((e) => e.id === id),
    localBounds: new Map([
      ["mod", { x: 0, y: -400, width: 600, height: 400 }],
      ["note", { x: 0, y: -80, width: 120, height: 80 }],
    ]),
    board: { width: 1920, height: 1080 },
    safeMarginPx: 64,
  });
  assert.ok(result.ok, JSON.stringify(result));
  const expected = Object.entries(COST_WEIGHTS).reduce((acc, [k, w]) => acc + w * result.decision.penalties[k as keyof typeof result.decision.penalties], 0);
  assert.ok(Math.abs(result.decision.cost - Math.round(expected * 10000) / 10000) < 1e-9,
    `cost ${result.decision.cost} vs weighted ${expected}`);
  const again = solveComposition({
    plan, scene,
    entityOf: (id) => plan.entities.find((e) => e.id === id),
    localBounds: new Map([
      ["mod", { x: 0, y: -400, width: 600, height: 400 }],
      ["note", { x: 0, y: -80, width: 120, height: 80 }],
    ]),
    board: { width: 1920, height: 1080 },
    safeMarginPx: 64,
  });
  assert.equal(result.decision.id, (again as { ok: true; decision: { id: string } }).decision.id);
});

check("solver: an impossible scene returns a typed failure with the conflicts", () => {
  const { plan, scene } = solveFixtureScene();
  scene.archetype = "technical-cutaway";
  scene.instances[0].scale = [1, 1];
  const result = solveComposition({
    plan, scene,
    entityOf: (id) => plan.entities.find((e) => e.id === id),
    localBounds: new Map([["mod", { x: 0, y: -3000, width: 4000, height: 3000 }]]),
    board: { width: 1920, height: 1080 },
    safeMarginPx: 64,
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "COMP-010");
    assert.ok(result.conflictingConstraints.length > 0);
  }
});

check("solver: the archetype regions are normalized inside the unit square", () => {
  for (const [name, region] of Object.entries(ARCHETYPE_REGIONS)) {
    for (const r of [...region.primary, ...region.support]) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1.001 && r.y + r.height <= 1.001, `${name}: ${JSON.stringify(r)}`);
      void 0;
    }
  }
});

// ---------------------------------------------------------------------------
// VALIDATION OF THE NEW EVENT FIELDS
// ---------------------------------------------------------------------------

function basePlan(): SemanticProductionPlan {
  return {
    version: 1,
    id: "t",
    title: "T",
    fps: 24,
    width: 1920,
    height: 1080,
    frameCount: 48,
    entities: [{ id: "e", concept: "thing", role: "subject", importance: 1, relationships: [] }],
    beats: [],
    scenes: [{
      id: "s", title: "S", archetype: "object-close-up", durationFrames: 48,
      background: "#A8D8EA", narrative: "A test.", beatIds: [],
      instances: [{ id: "i", semanticId: "e", assetId: "a", position: [100, 100], scale: [1, 1], rotationDeg: 0, layer: 1 },
        { id: "i2", semanticId: "e", assetId: "a", position: [900, 500], scale: [1, 1], rotationDeg: 0, layer: 2 }],
      events: [ev("m", 0, 24, { targetId: "i" })],
      labels: [],
    }],
    continuity: [],
  };
}

check("validation: waypoints on a non-position property refuse (AUTH-095)", () => {
  const plan = basePlan();
  plan.scenes[0].events.push({ ...ev("w", 0, 12, { targetId: "i", property: "opacity", waypoints: [[0, 0], [10, 10]] }) });
  const issues = validatePlan({ plan });
  assert.ok(issues.some((i) => i.code === "AUTH-095"));
});

check("validation: negative delayAfterDependencies refuses (AUTH-094)", () => {
  const plan = basePlan();
  plan.scenes[0].events.push({ ...ev("d", 0, 12, { targetId: "i", delayAfterDependencies: -4 }) });
  const issues = validatePlan({ plan });
  assert.ok(issues.some((i) => i.code === "AUTH-094"));
});

// ---------------------------------------------------------------------------

console.log(`GFX-05 planning battery: ${passed}/${passed + failed} checks pass`);
process.exit(failed > 0 ? 1 : 0);
