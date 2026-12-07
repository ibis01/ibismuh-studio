#!/usr/bin/env node
// whiteboard behaviour compiler suite — the parity review's Phase 3.
//
// The ELEMENT BEHAVIOUR COMPILER lowers per-placement enter/emphasis/exit
// specs into the EXISTING move_object grammar (no second scheduler, no
// second runtime — preview and export stay frame-identical because the
// emitted events ride scene.animations). The laws the battery pins:
//
//   1. VOCABULARY  — the four closed sets (enter/emphasis/exit/easing);
//                    junk refuses by name; keys ride placed placements.
//   2. GRAMMAR     — every emitted event is an ordinary move_object the
//                    validator accepts, placement-addressed (explicit
//                    placementId whenever the key ≠ assetId).
//   3. ENTRANCE    — move/bounce/drag compile a move TO the authored seat
//                    inside [0, firstStroke − gap]; the re-seat seam moves
//                    the placement to the FROM offset (one writer).
//                    Guards: too-short windows refuse honestly.
//   4. EMPHASIS    — pulse/shake/bounce are out-and-back pairs; spin is
//                    one +360° move. Guards: never overlaps the ink window,
//                    never runs past the scene clock.
//   5. EXIT        — move/slingshot compile to an off-board target (the
//                    authored `to` wins; nearest-edge otherwise, by half).
//                    fade/erase report themselves (the honest contract).
//   6. DETERMINISM — same inputs → the same events byte for byte; the
//                    input scene is never mutated.
//   7. VALIDATOR   — a staged scene (events + re-seats + specs) validates
//                    and the fill law leaves the explicit events senior.
//
// Run: npm run test:whiteboard-behaviours   (pure — no DB, no DOM; CI step)

import assert from "node:assert";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import {
  validateWhiteboardProject,
  type WhiteboardScene,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import { buildGeometry, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import {
  BEHAVIOUR_EASINGS,
  BEHAVIOUR_EMPHASIS_KINDS,
  BEHAVIOUR_ENTER_KINDS,
  BEHAVIOUR_EXIT_KINDS,
  compileBehaviours,
  entranceFromPlacement,
  validateBehavioursShape,
  type ElementBehaviourSpec,
} from "../src/lib/ibismuh/whiteboard/behaviours";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    failures.push(name);
    console.log(`  ✗ ${name}`);
    console.log(String(err instanceof Error ? err.message : err).split("\n").slice(0, 6).map((l) => `      ${l}`).join("\n"));
  }
}

function sceneWith(behaviours: Record<string, ElementBehaviourSpec>): WhiteboardScene {
  return {
    id: "scene-1",
    narration: "The system assembles while the narrator walks the corridor.",
    background: "#ffffff",
    placements: [
      { assetId: "train-engine", placement: { x: 400, y: 400, scale: 1, rotateDeg: 0 } },
      { assetId: "clock", placementId: "clock-2", placement: { x: 900, y: 300, scale: 1, rotateDeg: 0 } },
      { assetId: "pushpin-mark", placement: { x: 1300, y: 500, scale: 1, rotateDeg: 0 } },
    ],
    animations: [],
    camera: [],
    behaviours,
  };
}
const DURATION = 8000;
const WIDTH = 1920;
const HEIGHT = 1080;

/** The real schedule (the fill law's own output — the guards read the ink
 *  windows from it, exactly like the route). */
function scheduleFor(scene: WhiteboardScene) {
  const lib = loadLibrary();
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([entryId, ex]) => ({ id: entryId, paths: ex.paths }))
  );
  return scheduleScene(scene, DURATION, geometry);
}

console.log("\n== 1. THE CLOSED VOCABULARIES ==");
check("the four sets are declared and non-empty", () => {
  assert.ok(BEHAVIOUR_ENTER_KINDS.includes("draw") && BEHAVIOUR_ENTER_KINDS.includes("move"));
  assert.ok(BEHAVIOUR_EMPHASIS_KINDS.includes("pulse") && BEHAVIOUR_EMPHASIS_KINDS.includes("spin"));
  assert.ok(BEHAVIOUR_EXIT_KINDS.includes("slingshot") && BEHAVIOUR_EXIT_KINDS.includes("erase"));
  assert.ok(BEHAVIOUR_EASINGS.includes("spring"));
});
check("the shape validator refuses every defect by name", () => {
  const ok: ElementBehaviourSpec = { enter: "move", enterMs: 400, emphasis: { kind: "pulse", startMs: 3000, durationMs: 400 }, exit: { kind: "move", startMs: 7000, durationMs: 500 }, easing: "spring" };
  assert.deepEqual(validateBehavioursShape({ "train-engine": ok }, new Set(["train-engine"])).errors, []);
  const cases: [string, unknown][] = [
    ["ghost key", { ghost: { enter: "move" } }],
    ["junk enter", { "train-engine": { enter: "explode" } }],
    ["junk enterMs", { "train-engine": { enterMs: -5 } }],
    ["junk emphasis kind", { "train-engine": { emphasis: { kind: "wobble", startMs: 0, durationMs: 10 } } }],
    ["junk emphasis start", { "train-engine": { emphasis: { kind: "pulse", startMs: -1, durationMs: 10 } } }],
    ["junk exit kind", { "train-engine": { exit: { kind: "implode", startMs: 0, durationMs: 10 } } }],
    ["junk exit to", { "train-engine": { exit: { kind: "move", startMs: 0, durationMs: 10, to: { x: "a" } } } }],
    ["junk easing", { "train-engine": { easing: "rubber" } }],
  ];
  for (const [name, raw] of cases) {
    const v = validateBehavioursShape(raw, new Set(["train-engine"]));
    assert.ok(v.errors.length > 0, `${name} must refuse`);
  }
});

console.log("\n== 2. THE ENTRANCE LAWS ==");
check("a move-in compiles one move TO the authored seat, ending before the ink", () => {
  const scene = sceneWith({ "train-engine": { enter: "move" } });
  const schedule = scheduleFor(scene);
  const firstStroke = Math.min(...schedule.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs));
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, []);
  const moves = events.filter((e) => e.type === "move_object");
  assert.equal(moves.length, 1);
  const move = moves[0] as Extract<(typeof events)[number], { type: "move_object" }>;
  assert.equal(move.startMs, 0);
  assert.ok(move.durationMs + 60 <= firstStroke, `the entrance finishes ${move.durationMs}ms before the ink at ${firstStroke}ms`);
  assert.deepEqual(move.to, { x: 400, y: 400, scale: 1, rotateDeg: 0 }, "the move lands on the authored seat");
});
check("the re-seat seam moves the placement to the FROM offset (one writer)", () => {
  const scene = sceneWith({ "train-engine": { enter: "move" } });
  const reseated = entranceFromPlacement(scene, "train-engine");
  assert.ok(reseated);
  assert.equal(reseated.from.x, 400 - 220);
  assert.equal(reseated.from.y, 400 + 40);
  assert.equal(reseated.scene.placements[0].placement.x, 180);
  // bounce enters from above; drag enters from below-right.
  const bounce = entranceFromPlacement(sceneWith({ "train-engine": { enter: "bounce" } }), "train-engine");
  assert.ok(bounce, "bounce re-seats");
  assert.equal(bounce.from.y, 400 - 160);
  const drag = entranceFromPlacement(sceneWith({ "train-engine": { enter: "drag" } }), "train-engine");
  assert.ok(drag, "drag re-seats");
  assert.equal(drag.from.x, 400 + 120);
});
check("an entrance with no ink room reports unsupported honestly", () => {
  const scene = sceneWith({ "train-engine": { enter: "move" } });
  // A schedule whose ink starts at 100ms: the fill law's window cannot fit
  // a 200ms entrance before it → unsupported, named.
  const schedule = [{ type: "draw_path" as const, assetId: "train-engine", pathId: "p1", startMs: 100, durationMs: 400 }];
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.equal(events.length, 0);
  assert.ok(report.unsupported.some((u) => u.stage === "enter:move"));
});
check("a pen-draw entrance is an honest no-op row (the fill law's draw)", () => {
  const scene = sceneWith({ "train-engine": { enter: "pen-draw" } });
  const schedule = scheduleFor(scene);
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.equal(events.length, 0);
  assert.equal(report.applied.length, 1);
  assert.ok(report.applied[0].stages[0].includes("pen-draw"));
});

console.log("\n== 3. THE EMPHASIS LAWS ==");
check("a pulse is an out-and-back pair landing after the ink", () => {
  const scene = sceneWith({ "train-engine": { emphasis: { kind: "pulse", startMs: 6000, durationMs: 500 } } });
  const schedule = scheduleFor(scene);
  const lastStrokeEnd = Math.max(...schedule.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs + e.durationMs));
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, [], `last stroke ends ${lastStrokeEnd}`);
  const moves = events.filter((e) => e.type === "move_object") as Extract<(typeof events)[number], { type: "move_object" }>[];
  assert.equal(moves.length, 2);
  assert.equal(moves[0].startMs, 6000);
  assert.equal(moves[0].to.scale, 1.12);
  assert.equal(moves[1].startMs, 6250);
  assert.deepEqual(moves[1].to, { x: 400, y: 400, scale: 1, rotateDeg: 0 }, "the pulse returns to the authored seat");
});
check("a spin is one +360° move on the same seat", () => {
  const scene = sceneWith({ "clock-2": { emphasis: { kind: "spin", startMs: 6500, durationMs: 800 } } });
  const schedule = scheduleFor(scene);
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, []);
  const moves = events.filter((e) => e.type === "move_object") as Extract<(typeof events)[number], { type: "move_object" }>[];
  assert.equal(moves.length, 1);
  assert.equal(moves[0].to.rotateDeg, 360);
  // The placement-addressed grammar: clock-2 ≠ clock → the explicit id.
  assert.equal(moves[0].placementId, "clock-2");
  assert.equal(moves[0].assetId, "clock");
});
check("an emphasis fighting the ink refuses with the honest reason", () => {
  const scene = sceneWith({ "train-engine": { emphasis: { kind: "pulse", startMs: 0, durationMs: 500 } } });
  const schedule = scheduleFor(scene);
  const { report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.ok(report.unsupported.some((u) => u.stage === "emphasis:pulse" && u.reason.includes("ink")));
});

console.log("\n== 4. THE EXIT LAWS ==");
check("a move-off exit targets the nearest edge by half (no authored to)", () => {
  const scene = sceneWith({ "train-engine": { exit: { kind: "move", startMs: 7400, durationMs: 500 } } });
  const schedule = scheduleFor(scene);
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, []);
  const moves = events.filter((e) => e.type === "move_object") as Extract<(typeof events)[number], { type: "move_object" }>[];
  assert.equal(moves.length, 1);
  // train sits at x=400 (< width/2) → exits through the LEFT edge (-320).
  assert.equal(moves[0].to.x, -320);
});
check("an authored exit `to` wins over the nearest-edge default", () => {
  const scene = sceneWith({ "train-engine": { exit: { kind: "move", startMs: 7400, durationMs: 500, to: { x: 500, y: 1600, scale: 1, rotateDeg: 0 } } } });
  const schedule = scheduleFor(scene);
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, []);
  const move = events.find((e) => e.type === "move_object") as Extract<(typeof events)[number], { type: "move_object" }>;
  assert.deepEqual(move.to, { x: 500, y: 1600, scale: 1, rotateDeg: 0 });
});
check("a slingshot is a wind-up pop then the launch (two moves)", () => {
  const scene = sceneWith({ "train-engine": { exit: { kind: "slingshot", startMs: 7200, durationMs: 600 } } });
  const schedule = scheduleFor(scene);
  const { events, report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.deepEqual(report.unsupported, []);
  const moves = events.filter((e) => e.type === "move_object") as Extract<(typeof events)[number], { type: "move_object" }>[];
  assert.equal(moves.length, 2);
  assert.equal(moves[0].to.scale, 1.12, "the wind-up pops the scale");
  assert.equal(moves[1].to.x, -320, "the launch rides the nearest edge");
});
check("fade and erase exits report themselves (the honest contract)", () => {
  const scene = sceneWith({
    "train-engine": { exit: { kind: "fade", startMs: 7000, durationMs: 500 } },
    "clock-2": { exit: { kind: "erase", startMs: 7000, durationMs: 500 } },
  });
  const schedule = scheduleFor(scene);
  const { report } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  const stages = report.unsupported.map((u) => u.stage);
  assert.ok(stages.includes("exit:fade") && stages.some((s) => s.includes("fade")));
  assert.ok(stages.some((s) => s.includes("erase")));
  const eraseRow = report.unsupported.find((u) => u.stage.includes("erase"));
  assert.ok(eraseRow);
  assert.ok(eraseRow.reason.includes("board policy"));
});

console.log("\n== 5. THE DETERMINISM + VALIDATOR LAWS ==");
check("the compile is deterministic and never mutates its input", () => {
  const scene = sceneWith({
    "train-engine": { enter: "bounce", emphasis: { kind: "shake", startMs: 6000, durationMs: 400 } },
    "clock-2": { exit: { kind: "slingshot", startMs: 7300, durationMs: 500 } },
  });
  const schedule = scheduleFor(scene);
  const frozen = JSON.stringify(scene);
  const a = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  const b = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  assert.equal(JSON.stringify(a), JSON.stringify(b), "same inputs → the same compile");
  assert.equal(JSON.stringify(scene), frozen, "the input scene is untouched");
});
check("the staged scene (events + re-seats + specs) validates and schedules senior", () => {
  const scene = sceneWith({
    "train-engine": { enter: "move", exit: { kind: "move", startMs: 7400, durationMs: 500 } },
    "clock-2": { emphasis: { kind: "pulse", startMs: 6200, durationMs: 500 } },
  });
  const schedule = scheduleFor(scene);
  const lib = loadLibrary();
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([entryId, ex]) => ({ id: entryId, paths: ex.paths }))
  );
  const { events } = compileBehaviours({ scene, width: WIDTH, height: HEIGHT, durationMs: DURATION, schedule });
  // The route's exact staging: events written back + the entrance re-seats.
  let staged: WhiteboardScene = { ...scene, animations: [...scene.animations, ...events] };
  for (const key of Object.keys(scene.behaviours ?? {})) {
    const spec = scene.behaviours?.[key];
    if (spec === undefined) continue; // unreachable: keys iterate the record
    const enter = spec.enter ?? "draw";
    if (enter === "move" || enter === "bounce" || enter === "drag") {
      const r = entranceFromPlacement(staged, key);
      if (r !== null) staged = r.scene;
    }
  }
  const verdict = validateWhiteboardProject(
    { title: "T", width: WIDTH, height: HEIGHT, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [staged as unknown as Record<string, unknown>] },
    lib.libraryIndex
  );
  assert.deepEqual(verdict.errors, []);
  // Explicit events are senior: the schedule carries them VERBATIM (the
  // validator rebuilds the doc, so seniority is judged STRUCTURALLY —
  // every compiled move appears unchanged in the reschedule).
  const project = verdict.project;
  assert.ok(project, "the staged scene validates");
  const rescheduled = scheduleScene(project.scenes[0], DURATION, geometry);
  for (const e of events) {
    assert.ok(
      rescheduled.some((r) => JSON.stringify(r) === JSON.stringify(e)),
      `the compiled move stays senior: ${JSON.stringify(e.to)}`
    );
  }
  // The placement re-seat holds: the train's placement sits at the FROM
  // offset, and the compiled move animates it to the authored seat.
  const train = project.scenes[0].placements.find((pl) => pl.assetId === "train-engine");
  assert.ok(train, "the train placement survives");
  assert.equal(train.placement.x, 180);
});

console.log(`\nwhiteboard-behaviours: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
