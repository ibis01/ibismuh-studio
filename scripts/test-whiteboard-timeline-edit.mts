#!/usr/bin/env node
// whiteboard timeline-edit suite — the parity review's Phase 4 (the pure
// model half: snapping, ripple, batch duration, locks, the overlap warner).
//
// THE ONE-SOURCE LAW: these verbs are pure transforms over the doc's only
// timing store (scene.animations) — the component layer commits them
// through the studio's existing mutation paths. The laws the battery pins:
//
//   1. SNAP      — nearest target within tolerance; ties break EARLIER;
//                  out of range → null; the targets ride the real
//                  schedule's edges + word anchors + the scene boundary.
//   2. RETIME    — exactly ONE event changes (structurally); the floor
//                  rides MIN_BAR_MS; a no-op still round-trips the array.
//   3. RIPPLE    — every event at/after the boundary shifts by the delta;
//                  locked events HOLD the wave (they do not move) and the
//                  receipt names how many moved.
//   4. BATCH     — every matching event rides the new duration; locked
//                  refusals come back by name.
//   5. LOCKS     — a locked placement key (or its group id) refuses the
//                  retime/batch fail-closed (null / named refusals).
//   6. OVERLAPS  — the one-hand-law warner: every overlapping pen pair,
//                  in schedule order (deterministic).
//
// Run: npm run test:whiteboard-timeline-edit   (pure — no DB, no DOM; CI step)

import assert from "node:assert";

import type { AnimationEvent } from "../src/lib/ibismuh/whiteboard/storyboard";
import {
  batchDuration,
  claimKeyOf,
  findOverlaps,
  retimeEvent,
  rippleEvents,
  snapMs,
  snapTargetsForScene,
  type SnapTarget,
} from "../src/lib/ibismuh/whiteboard/timeline-edit";
import { eventClaimKey, buildGeometry, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";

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

// The claim keys of the pure verbs match THE engine grammar (one claim
// vocabulary — the battery pins the two implementations equal).
check("claimKeyOf rides the engine's eventClaimKey byte for byte", () => {
  const events: AnimationEvent[] = [
    { type: "draw_path", assetId: "clock", placementId: "clock-2", pathId: "p1", startMs: 0, durationMs: 100 },
    { type: "write_text", assetId: "clock", textId: "t1", startMs: 0, durationMs: 100 },
    { type: "reveal_color", assetId: "clock", pathId: "p2", startMs: 0, durationMs: 100 },
    { type: "reveal_color", assetId: "clock", startMs: 0, durationMs: 100 },
    { type: "move_object", assetId: "clock", startMs: 0, durationMs: 100, to: { x: 0, y: 0, scale: 1, rotateDeg: 0 } },
  ];
  for (const e of events) {
    assert.equal(claimKeyOf(e), eventClaimKey(e), `${e.type} claim keys match`);
  }
});

// ---------------------------------------------------------------------------
// The snap laws
// ---------------------------------------------------------------------------

const TARGETS: SnapTarget[] = [
  { ms: 500, kind: "word", label: "bridge" },
  { ms: 1200, kind: "event-end" },
  { ms: 8000, kind: "scene-boundary", label: "scene end" },
];
check("snapMs takes the nearest target within tolerance", () => {
  assert.deepEqual(snapMs(530, TARGETS), { ms: 500, kind: "word", label: "bridge" });
  assert.deepEqual(snapMs(1180, TARGETS, 90), { ms: 1200, kind: "event-end" });
});
check("a time in no target's range refuses (null — free placement)", () => {
  assert.equal(snapMs(3000, TARGETS, 90), null);
});
check("ties break to the EARLIER target (deterministic)", () => {
  const ties: SnapTarget[] = [
    { ms: 1000, kind: "event-end" },
    { ms: 1000, kind: "event-start" },
  ];
  assert.equal(snapMs(1000, ties)?.kind, "event-end", "the first-declared (earlier) target wins");
});
check("snapTargetsForScene rides the real schedule + anchors + the boundary", () => {
  const scene: WhiteboardScene = {
    id: "scene-1",
    narration: "The train crosses the bridge at dawn.",
    background: "#ffffff",
    placements: [{ assetId: "train-engine", placement: { x: 500, y: 500, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const lib = loadLibrary();
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const schedule = scheduleScene(scene, 6000, geometry);
  const targets = snapTargetsForScene(schedule, {
    durationMs: 6000,
    anchors: { byWord: [{ index: 0, startMs: 400, endMs: 700 }, { index: 1, startMs: 700, endMs: 1100 }], narration: scene.narration },
    gridMs: 1000,
  });
  // The schedule's event edges + the two words' edges + the boundary + the grid.
  assert.ok(targets.some((t) => t.kind === "event-start" && t.ms === schedule[0].startMs));
  assert.ok(targets.some((t) => t.kind === "word" && t.ms === 400 && t.label === "The"));
  assert.ok(targets.some((t) => t.kind === "scene-boundary" && t.ms === 6000));
  assert.ok(targets.some((t) => t.kind === "grid" && t.ms === 3000));
  // Sorted ascending — the magnetic scan is binary-search-ready.
  const sorted = [...targets].every((t, i) => i === 0 || t.ms >= targets[i - 1].ms);
  assert.ok(sorted, "the targets sort ascending");
});

// ---------------------------------------------------------------------------
// The retime laws
// ---------------------------------------------------------------------------

const EVENTS: AnimationEvent[] = [
  { type: "draw_path", assetId: "train-engine", pathId: "p1", startMs: 400, durationMs: 800 },
  { type: "draw_path", assetId: "train-engine", pathId: "p2", startMs: 1330, durationMs: 600 },
  { type: "move_object", assetId: "train-engine", startMs: 2000, durationMs: 400, to: { x: 900, y: 500, scale: 1, rotateDeg: 0 } },
];
check("retimeEvent changes exactly one event; the floor rides MIN_BAR_MS", () => {
  const next = retimeEvent(EVENTS, EVENTS[0], { startMs: 300, durationMs: 10 });
  assert.ok(next, "the retime applies");
  assert.equal(next[0].startMs, 300);
  assert.equal(next[0].durationMs, 50, "the duration rides the 50ms floor");
  assert.deepEqual(next.slice(1), EVENTS.slice(1), "the other events stay byte-identical");
  assert.notEqual(next[0], EVENTS[0], "the edited event is a copy (the input is untouched)");
  assert.deepEqual(EVENTS[0].startMs, 400, "the input array never mutates");
});
check("retimeEvent refuses unknown events and locked keys (fail-closed)", () => {
  const stranger: AnimationEvent = { type: "draw_path", assetId: "train-engine", pathId: "pX", startMs: 0, durationMs: 100 };
  assert.equal(retimeEvent(EVENTS, stranger, { startMs: 1 }), null, "an unknown event refuses");
  const locked = new Set(["train-engine"]);
  assert.equal(retimeEvent(EVENTS, EVENTS[0], { startMs: 1 }, { locked }), null, "a locked key refuses");
});
check("a no-op retime still round-trips the array (the commit seam)", () => {
  const next = retimeEvent(EVENTS, EVENTS[1], {});
  assert.ok(next, "the no-op round-trips");
  assert.deepEqual(next, EVENTS);
});

// ---------------------------------------------------------------------------
// The ripple laws
// ---------------------------------------------------------------------------

check("rippleEvents shifts every event at/after the boundary", () => {
  const { events, moved } = rippleEvents(EVENTS, EVENTS[1].startMs, 200);
  assert.equal(moved, 2);
  assert.equal(events[0].startMs, 400, "the earlier event holds");
  assert.equal(events[1].startMs, 1530);
  assert.equal(events[2].startMs, 2200);
});
check("locked events HOLD the wave (they do not move)", () => {
  const { events, moved } = rippleEvents(EVENTS, 1000, 200, { locked: new Set(["train-engine"]) });
  assert.equal(moved, 0, "every moved event belongs to the locked placement");
  assert.deepEqual(events, EVENTS);
});
check("a zero delta is an honest no-op", () => {
  const { events, moved } = rippleEvents(EVENTS, 1000, 0);
  assert.equal(moved, 0);
  assert.deepEqual(events, EVENTS);
});

// ---------------------------------------------------------------------------
// The batch laws
// ---------------------------------------------------------------------------

check("batchDuration rides the predicate; locked refusals come back by name", () => {
  const { events, changed, refused } = batchDuration(
    EVENTS,
    (e) => e.type === "draw_path",
    400,
    { locked: new Set(["p1-lock"]) }
  );
  assert.equal(changed, 2);
  assert.equal(events[0].durationMs, 400);
  assert.equal(events[1].durationMs, 400);
  assert.equal(events[2].durationMs, 400, "the move_object is untouched by the predicate");
  assert.deepEqual(refused, []);
});
check("a locked batch names its refusals", () => {
  const { events, changed, refused } = batchDuration(
    EVENTS,
    (e) => e.type === "draw_path",
    400,
    { locked: new Set(["train-engine"]) }
  );
  assert.equal(changed, 0);
  assert.deepEqual(refused, ["train-engine", "train-engine"]);
  assert.deepEqual(events, EVENTS);
});

// ---------------------------------------------------------------------------
// The overlap warner
// ---------------------------------------------------------------------------

check("findOverlaps names every overlapping pen pair in schedule order", () => {
  const overlapping: AnimationEvent[] = [
    { type: "draw_path", assetId: "a", pathId: "p1", startMs: 0, durationMs: 500 },
    { type: "draw_path", assetId: "b", pathId: "p1", startMs: 200, durationMs: 500 },
    { type: "write_text", assetId: "c", textId: "t", startMs: 400, durationMs: 300 },
    { type: "draw_path", assetId: "d", pathId: "p1", startMs: 1000, durationMs: 100 },
  ];
  const pairs = findOverlaps(overlapping);
  // a∩b, a∩c, b∩c — every intersecting pair, in schedule order.
  assert.equal(pairs.length, 3);
  assert.equal(claimKeyOf(pairs[0].a), "a::p1");
  assert.equal(claimKeyOf(pairs[0].b), "b::p1");
  assert.equal(claimKeyOf(pairs[1].a), "a::p1");
  assert.equal(claimKeyOf(pairs[1].b), "c::text:t");
  assert.equal(claimKeyOf(pairs[2].a), "b::p1");
  assert.equal(claimKeyOf(pairs[2].b), "c::text:t");
  // A clean schedule (the fill law's back-to-back packing) warns nothing.
  assert.deepEqual(findOverlaps(EVENTS), []);
});
check("the fill law's own packed schedule overlaps nothing (the one-hand law)", () => {
  const scene: WhiteboardScene = {
    id: "scene-1",
    narration: "The train crosses the bridge at dawn.",
    background: "#ffffff",
    placements: [{ assetId: "train-engine", placement: { x: 500, y: 500, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const lib = loadLibrary();
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const schedule = scheduleScene(scene, 8000, geometry);
  assert.deepEqual(findOverlaps(schedule), [], "the packed schedule never overlaps");
});

console.log(`\nwhiteboard-timeline-edit: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
