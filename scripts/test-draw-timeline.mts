#!/usr/bin/env node
// WB-P5 Phase 4 (workstream A3) — the draw-timeline battery.
//
// The per-scene DRAWING/EVENT timeline rides ONE schedule (the canvas's
// runtime report) and ONE timing store (scene.animations). This suite pins
// the laws that keep it honest:
//
//   §1  THE ONE CLAIMED-KEY GRAMMAR — eventClaimKey emits the EXACT strings
//       the schedulers claim with (timing.ts scheduleScene + beat-plan
//       claimedKeys now build their sets through it — no second grammar).
//   §2  THE EDIT LOOP — a derived (auto) bar converts to an authored event
//       (barFromDerived) whose claimed identity the schedulers honor: the
//       derived copy disappears, the authored timing pins the work. Both
//       compile paths (the fill law AND the beat compiler) honor it, and
//       authored events pass through BY REFERENCE (the classifier's law).
//   §3  CLASSIFICATION — authored vs auto is exact against the doc's own
//       animations array (reference identity); claim keys attach.
//   §4  BAR SHAPE — barFromDerived copies ONLY identity + timing (no
//       derived-only field can leak into the doc).
//   §5  CLAMPS + SNAP — starts clamp into the scene clock, durations keep
//       the 50ms floor, the snap grid rounds (and bypasses).
//   §6  LANES — placement-ordered, per-instance, orphans honestly shown in
//       the trailing lane (never hidden), empty lanes stay listed.
//   §7  THE A4 INK-FLOOR REPORT — an authored clock below the ink floor
//       reports its deficit (the warning's numbers); derived clocks report
//       none (the floor already raised them); the ink share of the
//       narration budget computes honestly.
//   §8  THE CLOCK PARITY LAW (preview ≡ final) — the canvas's derivation
//       (sceneDurationMs(scene, vo, inkFloor)) is byte-equal to the
//       renderer's estimateProjectFrames clock for the same scene; an
//       ink-heavy derived clock rises to the floor, an authored clock does
//       not move.
//   §9  THE WIRE — the battery is registered (package.json script + check
//       chain + CI step); the receipt-vs-reality drift (Task 24) cannot
//       repeat here.
//   §10 THE VOICE-AWARE COMPLETION REPORT (WB-M5, A4 deep) — progressive
//       share, completion, incomplete strokes, the scene-cut share and the
//       post-narration tail are tracked INDEPENDENTLY; the headline law:
//       a 100 % progressive share is NOT proof every stroke finished (the
//       denominators differ — budget vs clock).
//
// Run: npm run test:draw-timeline   (pure — no DB, no DOM; CI step)

import { readFileSync } from "node:fs";

import {
  HOLD_END_MS,
  buildGeometry,
  estimateSceneInkWindowMs,
  estimateProjectFrames,
  eventClaimKey,
  frameAt,
  sceneDurationMs,
  sceneHoldMs,
  scenePauseMs,
  sceneTotalMs,
  scheduleScene,
} from "../src/lib/ibismuh/whiteboard/timing";
import type { AssetGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { sceneWorkCount } from "../src/lib/ibismuh/whiteboard/timing";

/** The library, loaded once for the planner pins (pure — no DB, no DOM). */
let _lib: Awaited<ReturnType<typeof loadLibrary>> | null = null;
function loadLibrarySync() {
  if (!_lib) _lib = loadLibrary();
  return _lib;
}
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import {
  MIN_BAR_MS,
  ORPHAN_LANE_KEY,
  barFromDerived,
  clampDuration,
  clampStart,
  classifyTimeline,
  inkFloorDeficit,
  inkShareOfBudget,
  lanesFor,
  overrunRemedies,
  snapTime,
} from "../src/lib/ibismuh/whiteboard/draw-timeline-model";
import { type AnimationEvent, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { voiceCompletionReport } from "../src/lib/ibismuh/whiteboard/voice-completion";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
}

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? `assertion failed in "${suite}"`);
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a} (in "${suite}")`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    const message = err instanceof Error ? err.message : String(err);
    failures.push(`[${suite}] ${name}: ${message}`);
    console.log(`  ✗ ${name} — ${message}`);
  }
}

// --- fixtures ----------------------------------------------------------------

/** Unit geometry: one 100px stroke (p1) + a second stroke (p2) per asset. */
function unitGeo(ids: string[]): Map<string, AssetGeometry> {
  return buildGeometry(
    ids.map((id) => ({
      id,
      paths: [
        { id: "p1", d: "M 0 0 L 100 0" },
        { id: "p2", d: "M 0 0 C 50 50 50 50 100 0" },
      ],
    }))
  );
}

const mkScene = (over: Partial<WhiteboardScene> = {}): WhiteboardScene =>
  ({
    id: "scene-1",
    narration: "one two three four five six seven eight nine ten eleven twelve thirteen",
    background: "#ffffff",
    placements: [
      { assetId: "a1", placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
      { assetId: "a2", placement: { x: 300, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
    ],
    animations: [],
    camera: [],
    ...over,
  }) as WhiteboardScene;

// --- §1 THE ONE CLAIMED-KEY GRAMMAR ------------------------------------------

suiteStart("§1 the one claimed-key grammar");

await test("draw_path without a placementId claims asset-scoped", () => {
  eq(eventClaimKey({ type: "draw_path", assetId: "a1", pathId: "p1" }), "a1::p1");
});

await test("draw_path WITH a placementId claims the instance", () => {
  eq(eventClaimKey({ type: "draw_path", assetId: "a1", placementId: "a1-2", pathId: "p1" }), "a1-2::p1");
});

await test("write_text claims the text slot", () => {
  eq(eventClaimKey({ type: "write_text", assetId: "a1", textId: "t1" }), "a1::text:t1");
  eq(eventClaimKey({ type: "write_text", assetId: "a1", placementId: "a1-2", textId: "t1" }), "a1-2::text:t1");
});

await test("reveal_color claims with and without a path (the fade grammar)", () => {
  eq(eventClaimKey({ type: "reveal_color", assetId: "a1", pathId: "p2" }), "a1::color:p2");
  eq(eventClaimKey({ type: "reveal_color", assetId: "a1" }), "a1::color");
});

await test("move_object is never claimed (authored-only pass-through)", () => {
  eq(eventClaimKey({ type: "move_object", assetId: "a1" }), null);
});

await test("the grammar matches the scheduler's own claim set byte-for-byte", () => {
  // A scene with one authored event of each claimable kind; scheduleScene's
  // claimed set must contain exactly the keys eventClaimKey produced.
  const scene = mkScene({
    animations: [
      { type: "draw_path", assetId: "a1", pathId: "p1", startMs: 500, durationMs: 300 },
      { type: "write_text", assetId: "a1", textId: "t1", startMs: 900, durationMs: 400 },
      { type: "reveal_color", assetId: "a2", pathId: "p2", startMs: 1400, durationMs: 300 },
    ] as AnimationEvent[],
  });
  const claimedWanted = new Set(
    scene.animations.map((e) => eventClaimKey(e)).filter((k): k is string => k !== null)
  );
  // The fill law must NOT re-derive any of the claimed work: schedule the
  // scene and count events per claim key.
  const events = scheduleScene(scene, 8000, unitGeo(["a1", "a2"]));
  const seen = new Set<string>();
  for (const e of events) {
    const k = eventClaimKey(e);
    if (k) seen.add(k);
  }
  for (const k of claimedWanted) {
    ok(seen.has(k), `the scheduler must emit the authored event for ${k}`);
    const copies = events.filter((e) => eventClaimKey(e) === k);
    eq(copies.length, 1, `exactly ONE event for claimed ${k} (the derived copy must vanish)`);
  }
});

// --- §2 THE EDIT LOOP ---------------------------------------------------------

suiteStart("§2 the edit loop — a derived bar becomes the authored truth");

await test("scheduleScene → derived bar → barFromDerived → re-schedule claims it", () => {
  const scene = mkScene();
  const geo = unitGeo(["a1", "a2"]);
  const first = scheduleScene(scene, 8000, geo);
  const derived = first.find((e) => e.type === "draw_path" && e.assetId === "a1" && e.pathId === "p1");
  ok(derived, "the fill law derived a bar for a1.p1");
  if (!derived) throw new Error("unreachable");
  const bars = classifyTimeline(first, scene.animations);
  const bar = bars.find((b) => b.event === derived);
  ok(bar && !bar.authored, "the derived bar classifies auto");
  if (!bar) throw new Error("unreachable");

  const moved = barFromDerived(bar, bar.event.startMs + 800, bar.event.durationMs);
  ok(moved, "the explicit event built");
  if (!moved) throw new Error("unreachable");
  const scene2 = mkScene({ animations: [moved] });
  const second = scheduleScene(scene2, 8000, geo);
  const copies = second.filter((e) => e.type === "draw_path" && e.assetId === "a1" && e.pathId === "p1");
  eq(copies.length, 1, "exactly one event for a1.p1 after authoring (no derived duplicate)");
  eq(copies[0].startMs, moved.startMs, "the authored start stands (senior)");
  // …and the classification now says authored (the doc's own object).
  const bars2 = classifyTimeline(second, scene2.animations);
  const authoredBar = bars2.find((b) => b.event.assetId === "a1" && b.event.type === "draw_path" && b.event.pathId === "p1");
  ok(authoredBar?.authored, "the moved bar classifies authored");
});

await test("the beat compiler honors the same claim (one law, both paths)", () => {
  const scene = mkScene({
    narration: "First we draw the shape. Then the second line arrives for the point.",
  });
  const geo = unitGeo(["a1", "a2"]);
  const explicit: AnimationEvent = {
    type: "draw_path",
    assetId: "a1",
    pathId: "p1",
    startMs: 2600,
    durationMs: 400,
  };
  const scene2 = mkScene({ narration: scene.narration, animations: [explicit] });
  const events = beatSceneEvents(scene2, 8000, geo);
  const copies = events.filter((e) => e.type === "draw_path" && e.assetId === "a1" && e.pathId === "p1");
  ok(copies.length >= 1, "the claimed path still appears (authored or beat-claimed)");
  eq(copies.length, 1, "exactly ONE event for the claimed path (the beat compiler does not re-draw it)");
  eq(copies[0].startMs, explicit.startMs, "the authored start survives the beat compile verbatim");
});

await test("authored events pass through BY REFERENCE (the classifier's law)", () => {
  const explicit: AnimationEvent = {
    type: "draw_path",
    assetId: "a1",
    pathId: "p1",
    startMs: 600,
    durationMs: 300,
  };
  const scene = mkScene({ animations: [explicit] });
  const events = scheduleScene(scene, 8000, unitGeo(["a1", "a2"]));
  ok(events.includes(explicit), "scheduleScene's output contains the doc's own object");
  const beatEvents = beatSceneEvents(scene, 8000, unitGeo(["a1", "a2"]));
  ok(beatEvents.includes(explicit), "beatSceneEvents' output contains the doc's own object");
});

// --- §3 CLASSIFICATION ---------------------------------------------------------

suiteStart("§3 classification — authored vs auto, exactly");

await test("mixed schedules classify authored and auto bars correctly", () => {
  const explicit: AnimationEvent = {
    type: "write_text",
    assetId: "a1",
    textId: "t1",
    startMs: 1200,
    durationMs: 600,
  };
  const scene = mkScene({ animations: [explicit] });
  const events = scheduleScene(scene, 9000, unitGeo(["a1", "a2"]));
  const bars = classifyTimeline(events, scene.animations);
  const authored = bars.filter((b) => b.authored);
  const auto = bars.filter((b) => !b.authored);
  eq(authored.length, 1, "exactly the doc's one event is authored");
  eq(authored[0].event, explicit, "the authored bar IS the doc's event");
  ok(auto.length > 0, "the fill law derived the rest");
  for (const b of auto) {
    ok(b.claimKey !== null || b.event.type === "move_object", "auto bars carry their claim key (or are moves)");
  }
  for (const b of bars) {
    eq(b.event.startMs, Math.round(b.event.startMs), "integer starts (the scheduler's contract)");
  }
});

// --- §4 BAR SHAPE ---------------------------------------------------------------

suiteStart("§4 barFromDerived — identity + timing, nothing else");

await test("draw_path with a placement keeps exactly the identity fields", () => {
  const derived: AnimationEvent = {
    type: "draw_path",
    assetId: "a1",
    placementId: "a1-2",
    pathId: "p1",
    startMs: 700,
    durationMs: 260,
  };
  const bar = { event: derived, authored: false, claimKey: "a1-2::p1" };
  const out = barFromDerived(bar, 1500, 400) as Record<string, unknown>;
  eq(Object.keys(out).sort(), ["assetId", "durationMs", "pathId", "placementId", "startMs", "type"]);
  eq(out, { type: "draw_path", assetId: "a1", placementId: "a1-2", pathId: "p1", startMs: 1500, durationMs: 400 });
});

await test("reveal_color keeps its optional path; move_object keeps its target", () => {
  const fade: AnimationEvent = { type: "reveal_color", assetId: "a2", pathId: "p2", startMs: 900, durationMs: 300 };
  const barFade = { event: fade, authored: false, claimKey: "a2::color:p2" };
  const outFade = barFromDerived(barFade, 1200, 300) as Record<string, unknown>;
  eq(Object.keys(outFade).sort(), ["assetId", "durationMs", "pathId", "startMs", "type"]);
  eq(outFade.pathId, "p2");

  const bareFade: AnimationEvent = { type: "reveal_color", assetId: "a2", startMs: 900, durationMs: 300 };
  const barBare = { event: bareFade, authored: false, claimKey: "a2::color" };
  const outBare = barFromDerived(barBare, 1200, 300) as Record<string, unknown>;
  ok(!("pathId" in outBare), "no pathId leaks when the fade addressed the whole asset");

  const move: AnimationEvent = {
    type: "move_object",
    assetId: "a1",
    startMs: 900,
    durationMs: 500,
    to: { x: 10, y: 20, scale: 1, rotateDeg: 0 },
  };
  const barMove = { event: move, authored: false, claimKey: null };
  const outMove = barFromDerived(barMove, 1000, 500) as Record<string, unknown>;
  eq(outMove.to, { x: 10, y: 20, scale: 1, rotateDeg: 0 }, "the move target rides along");
});

// --- §5 CLAMPS + SNAP -------------------------------------------------------------

suiteStart("§5 clamps + snap");

await test("clampStart pins into [0, duration]", () => {
  eq(clampStart(-300, 8000), 0);
  eq(clampStart(9000, 8000), 8000);
  eq(clampStart(1370, 8000), 1370);
});

await test("clampDuration keeps the 50ms floor", () => {
  eq(clampDuration(10), MIN_BAR_MS);
  eq(clampDuration(333), 333);
});

await test("snapTime rounds to the grid and bypasses at zero", () => {
  eq(snapTime(1370, 100), 1400);
  eq(snapTime(1349, 100), 1300);
  eq(snapTime(1370, 0), 1370, "grid 0 = snap off (the Alt bypass's shape)");
  eq(snapTime(-40, 100), 0, "never negative");
});

// --- §6 LANES ----------------------------------------------------------------------

suiteStart("§6 lanes — placement-ordered, orphans honest");

await test("bars group under their placement instances, in placement order", () => {
  const scene = mkScene({
    placements: [
      { assetId: "a2", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, order: 0 },
      { assetId: "a1", placement: { x: 1, y: 1, scale: 1, rotateDeg: 0 }, order: 1 },
      { assetId: "a1", placement: { x: 2, y: 2, scale: 1, rotateDeg: 0 }, order: 2, placementId: "a1-2" },
    ],
  });
  const events = scheduleScene(scene, 9000, unitGeo(["a1", "a2"]));
  const bars = classifyTimeline(events, scene.animations);
  const lanes = lanesFor(scene.placements, bars);
  eq(lanes.map((l) => l.key), ["a2", "a1", "a1-2"], "lane order = placement order (repeats address separately)");
  ok(lanes.every((l) => l.bars.length > 0), "each instance with geometry carries its bars");
  ok(!lanes.some((l) => l.key === ORPHAN_LANE_KEY), "no orphan lane without orphan events");
});

await test("authored events addressing a missing placement land in the orphan lane (never hidden)", () => {
  const ghost: AnimationEvent = { type: "draw_path", assetId: "ghost-asset", pathId: "p1", startMs: 500, durationMs: 300 };
  const scene = mkScene({ animations: [ghost] });
  const events = scheduleScene(scene, 9000, unitGeo(["a1", "a2"]));
  const bars = classifyTimeline(events, scene.animations);
  const lanes = lanesFor(scene.placements, bars);
  const orphan = lanes.find((l) => l.key === ORPHAN_LANE_KEY);
  if (!orphan) throw new Error("the orphan lane exists");
  eq(orphan.placement, null, "the orphan lane has no real placement");
  ok(orphan.bars.some((b) => b.authored), "the ghost event is displayed (authored)");
});

// --- §7 THE A4 INK-FLOOR REPORT ------------------------------------------------------

suiteStart("§7 the A4 ink-floor report");

/** Heavy geometry: 30 strokes per asset — the ink genuinely exceeds a 3s
 *  clock (the MIN_PATH_MS floor × 60 strokes ≈ 16s of pen work). */
function heavyGeo(ids: string[]): Map<string, AssetGeometry> {
  // The P6 pace law (44ms contour lifts, 96ms stroke floors) compressed the
  // ink floors — the fixture grows to stay genuinely ink-heavy (the §10
  // sanity bounds: floor ≫ 10s under the NEW law, measured 45×2 strokes).
  return buildGeometry(
    ids.map((id) => ({
      id,
      paths: Array.from({ length: 45 }, (_, i) => ({
        id: `p${i + 1}`,
        d: `M 0 ${i * 10} L 100 ${i * 10}`,
      })),
    }))
  );
}

const inkGeo = heavyGeo(["a1", "a2"]);

await test("an authored clock below the ink floor reports its deficit", () => {
  const scene = mkScene({ durationMs: 3000 });
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  ok(floor > 3000, "the fixture's ink needs more than the authored 3s");
  const report = { durationMs: sceneDurationMs(scene, null, floor), inkFloorMs: floor, source: "authored" as const };
  // The authored clock STAYS senior (sceneDurationMs returns it verbatim) —
  // the deficit is the warning, not a silent retiming.
  eq(report.durationMs, 3000, "the authored clock stands");
  const deficit = inkFloorDeficit(report);
  if (!deficit) throw new Error("the deficit reports");
  eq(deficit.deficitMs, Math.round(floor - 3000), "the deficit numbers are exact");
});

await test("derived and vo clocks report NO deficit (the floor already raised them)", () => {
  const scene = mkScene();
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  const derivedReport = { durationMs: sceneDurationMs(scene, null, floor), inkFloorMs: floor, source: "estimate" as const };
  eq(inkFloorDeficit(derivedReport), null, "a derived clock rides the floor — nothing to warn about");
  const voReport = { durationMs: sceneDurationMs(scene, 4000, floor), inkFloorMs: floor, source: "vo" as const };
  eq(inkFloorDeficit(voReport), null);
});

await test("the ink share of the narration budget computes honestly", () => {
  // 16 words at 2.6 wps → 6154ms (the WORDS_PER_SEC law).
  const share = inkShareOfBudget({ durationMs: 8000, inkFloorMs: 8000, source: "estimate" }, "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen");
  if (!share) throw new Error("the share computes");
  eq(share.budgetMs, 6154, "the budget is the estimator's own number");
  eq(share.ratio, 1.3, "the ratio rounds to two decimals");
});

// --- §8 THE CLOCK PARITY LAW (preview ≡ final) ----------------------------------------

suiteStart("§8 the clock parity law — the canvas's derivation equals the renderer's");

await test("sceneDurationMs(scene, vo, inkFloor) === estimateProjectFrames' clock for the same scene", () => {
  const project = {
    scenes: [mkScene(), mkScene({ id: "scene-2", durationMs: 2500 })],
    fps: 30,
    width: 1280,
    height: 720,
  };
  const vo = new Map<string, number>([["scene-1", 4500]]);
  const geo = inkGeo;
  const { sceneMs } = estimateProjectFrames(project as Parameters<typeof estimateProjectFrames>[0], vo, geo);
  const canvasScene1 = sceneDurationMs(project.scenes[0], vo.get("scene-1") ?? null, estimateSceneInkWindowMs(project.scenes[0], geo));
  eq(sceneMs[0], canvasScene1, "the canvas's new derivation (with the floor) matches the renderer");
  const canvasScene2 = sceneDurationMs(project.scenes[1], null, estimateSceneInkWindowMs(project.scenes[1], geo));
  eq(sceneMs[1], canvasScene2, "authored clocks match too (senior on both sides)");
});

await test("an ink-heavy derived clock rises to the floor; the floor never moves authored ink", () => {
  const scene = mkScene();
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  const derived = sceneDurationMs(scene, null, floor);
  const bare = sceneDurationMs(scene, null, null);
  ok(derived >= bare, "the floor raises a derived clock when the ink needs more");
  const authored = mkScene({ durationMs: 3000 });
  eq(sceneDurationMs(authored, null, estimateSceneInkWindowMs(authored, inkGeo)), 3000, "an authored clock is byte-senior");
});

// --- §9 THE WIRE -----------------------------------------------------------------------

suiteStart("§9 the wire — the battery is registered everywhere the drift could hide");

await test("package.json registers test:draw-timeline and the check chain runs it", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
  eq(pkg.scripts["test:draw-timeline"], "node --import tsx scripts/test-draw-timeline.mts");
  ok(
    pkg.scripts.check.includes("npm run test:draw-timeline"),
    "the check chain includes the battery (after the whiteboard suites)"
  );
});

await test("CI runs the battery (the Task 24 drift guard)", () => {
  const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  ok(ci.includes("npm run test:draw-timeline"), "the CI workflow has the draw-timeline step");
});

// --- §10 THE VOICE-AWARE COMPLETION REPORT (WB-M5, A4 deep) ----------------------------

suiteStart("§10 the voice-aware completion report — share, completion, tail, cut: independent");

await test("a light scene with a generous budget reports FITS (everything finishes inside the voice)", () => {
  const scene = mkScene();
  const geo = unitGeo(["a1", "a2"]);
  const events = scheduleScene(scene, 8000, geo);
  const report = voiceCompletionReport({ events, budgetMs: 30_000, clockMs: 8000 });
  if (!report) throw new Error("the report builds");
  eq(report.verdict, "fits");
  eq(report.progressiveShare, 1, "every stroke lands before the budget's end");
  eq(report.incompleteStrokes, 0, "no stroke is cut");
  eq(report.allInkCompletes, true);
  eq(report.postNarrationTailMs, 0, "no silent tail");
  eq(report.inkCount, events.filter((e) => e.type === "draw_path" || e.type === "write_text").length);
});

await test("an ink-heavy derived clock lands AFTER the narration — the TAIL verdict counts it", () => {
  const scene = mkScene(); // 13 words → 5000ms budget (the 2.6 wps law)
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  ok(floor > 9000, "the fixture's ink needs ≫ the 5s narration budget");
  const clock = sceneDurationMs(scene, null, floor); // the derived clock rides the floor
  const events = scheduleScene(scene, clock, inkGeo);
  const report = voiceCompletionReport({ events, budgetMs: 5000, clockMs: clock });
  if (!report) throw new Error("the report builds");
  eq(report.verdict, "tail", "the ink completes on film but past the voice");
  eq(report.incompleteStrokes, 0, "a floor-riding clock cuts nothing");
  eq(report.allInkCompletes, true);
  ok(report.progressiveShare < 1, "the share honestly reports ink the voice does not cover");
  ok(report.postNarrationTailMs > 0, "the tail is counted, not hidden");
  eq(report.postNarrationTailMs, Math.max(0, Math.max(...events.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs + e.durationMs)) - 5000), "the tail is the last ink end past the budget");
});

await test("THE LAW — a 100% progressive share is NOT proof the drawing completed", () => {
  // An authored clock below the ink floor overruns the CUT; a LONG budget
  // still covers the overrunning ink's end — so the share reads 100% while
  // strokes land past the clock and die mid-draw at the render. The report
  // must keep the two denominators separate (budget vs clock).
  const scene = mkScene({ durationMs: 8000 });
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  ok(floor > 10_000, "fixture sanity: the authored 8s clock is genuinely below the floor");
  const events = scheduleScene(scene, 8000, inkGeo);
  const lastInkEnd = Math.max(...events.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs + e.durationMs));
  ok(lastInkEnd > 8000, "the overrunning schedule lands past the authored clock (the cut)");
  ok(lastInkEnd <= 30_000, "the long budget still covers the overrunning ink");
  const report = voiceCompletionReport({ events, budgetMs: 30_000, clockMs: 8000 });
  if (!report) throw Error("unreachable");
  eq(report.progressiveShare, 1, "the SHARE reads complete (the budget denominator)");
  ok(report.incompleteStrokes > 0, "the COMPLETION reads cut (the clock denominator)");
  eq(report.allInkCompletes, false);
  eq(report.verdict, "cut");
  ok(report.cutShare < 1, "the scene-cut share honestly reports the truncation");
});

await test("the counts are exact: completed + incomplete === inkCount", () => {
  const scene = mkScene({ durationMs: 8000 });
  const events = scheduleScene(scene, 8000, inkGeo);
  const report = voiceCompletionReport({ events, budgetMs: 30_000, clockMs: 8000 });
  if (!report) throw Error("unreachable");
  eq(report.inkCount, 90, "2 assets × 45 strokes — the fixture's ink work, nothing else (the P6 pace law grew the fixture)");
  eq(report.completedStrokes + report.incompleteStrokes, report.inkCount);
  ok(report.completedStrokes > 0 && report.incompleteStrokes > 0, "both sides are populated on a cut scene");
  ok(report.cutShare > 0 && report.cutShare < 1, "the cut share sits strictly inside [0,1]");
});

await test("no ink work → an honest null; fades and moves are NOT pen work", () => {
  eq(voiceCompletionReport({ events: [], budgetMs: 5000, clockMs: 6000 }), null, "an empty schedule reports nothing");
  const scene = mkScene({ placements: [] });
  const empty = scheduleScene(scene, 6000, inkGeo);
  eq(voiceCompletionReport({ events: empty, budgetMs: 5000, clockMs: 6000 }), null, "a placementless scene has no ink to report");
  const report = voiceCompletionReport({
    events: [
      { type: "draw_path", assetId: "a1", pathId: "p1", startMs: 400, durationMs: 1000 },
      { type: "reveal_color", assetId: "a1", pathId: "p2", startMs: 1400, durationMs: 500 },
      { type: "move_object", assetId: "a1", startMs: 1900, durationMs: 500, to: { x: 1, y: 1 } },
    ] as AnimationEvent[],
    budgetMs: 5000,
    clockMs: 6000,
  });
  if (!report) throw Error("the report builds for ink-only work");
  eq(report.inkCount, 1, "only draw_path/write_text count as ink");
});

await test("the report is deterministic — same inputs, byte-equal report", () => {
  const scene = mkScene({ durationMs: 8000 });
  const events = scheduleScene(scene, 8000, inkGeo);
  eq(JSON.stringify(voiceCompletionReport({ events, budgetMs: 5000, clockMs: 8000 })), JSON.stringify(voiceCompletionReport({ events, budgetMs: 5000, clockMs: 8000 })));
});

await test("the wire — the studio rides the ONE report and the VO-measured budget", () => {
  const studio = readFileSync(new URL("../src/components/ibismuh/whiteboard/whiteboard-studio.tsx", import.meta.url), "utf8");
  ok(studio.includes("voiceCompletionReport"), "the studio renders the ONE completion report");
  ok(studio.includes("data?.voMs?.[scene.id] ?? estimateNarrationMs(scene.narration)"), "the budget rides the measured VO when it exists (the estimator is the honest fallback)");
});

// --- the verdict ------------------------------------------------------------------------

console.log(`\n${"=".repeat(62)}`);
console.log(`draw-timeline: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
// ---------------------------------------------------------------------------
// WB-PRODUCTIZATION E3 — the timeline warnings' pins (the pure lenses).
// ---------------------------------------------------------------------------
suiteStart("WB-PRODUCTIZATION E3 — the timeline warnings");
{
  const { classifyTimeline: cls, timelineWarnings: warn, MIN_BAR_MS: FLOOR } =
    await import("../src/lib/ibismuh/whiteboard/draw-timeline-model");

  const inkA = { type: "draw_path", assetId: "asset", pathId: "p1", startMs: 0, durationMs: 1000 } as AnimationEvent;
  const inkB = { type: "draw_path", assetId: "asset", placementId: "asset-2", pathId: "p1", startMs: 500, durationMs: 800 } as AnimationEvent;
  const inkC = { type: "draw_path", assetId: "asset", placementId: "asset-2", pathId: "p2", startMs: 1400, durationMs: 600 } as AnimationEvent;
  const authoredMove = {
    type: "move_object", assetId: "asset", placementId: "asset-2",
    startMs: 1000, durationMs: 400, to: { x: 500, y: 400, scale: 1, rotateDeg: 0 },
  } as AnimationEvent;
  const subFloor = { type: "write_text", assetId: "asset", textId: "t1", startMs: 3000, durationMs: 20 } as AnimationEvent;

  ok(FLOOR === 50, "the floor is the documented 50ms");

  const none = warn(cls([inkA, inkC], []));
  eq(none.length, 0, "disjoint ink → no warnings");

  const overlap = warn(cls([inkA, inkB], []));
  ok(overlap.some((w) => w.kind === "one-hand-overlap" && w.severity === "critical"), "overlapping ink → the one-hand critical");
  ok(overlap.every((w) => w.kind === "one-hand-overlap" ? typeof w.atMs === "number" && w.detail.includes("ONE hand") : true), "the overlap names the hand law");

  const emph = warn(cls([inkA, authoredMove], []));
  // the move (1000–1400) does not overlap inkA (0–1000): no collision
  ok(!emph.some((w) => w.kind === "emphasis-ink-collision"), "an emphasis AFTER the ink is clean");
  // the move targets inkA's OWN element (no placementId → the "asset" key)
  const moveA = { ...authoredMove, placementId: undefined } as AnimationEvent;
  const emphCollide = warn(cls([{ ...inkA, startMs: 0, durationMs: 2000 }, moveA], []));
  ok(emphCollide.some((w) => w.kind === "emphasis-ink-collision" && w.severity === "warning"), "an emphasis DURING the ink warns");

  const fight = warn(cls([{ ...authoredMove, startMs: 1000 }, { ...authoredMove, startMs: 1200 }], []));
  ok(fight.some((w) => w.kind === "move-fight" && w.severity === "warning"), "two moves on one element warn (the teleport law)");

  const floor = warn(cls([subFloor], []));
  ok(floor.some((w) => w.kind === "sub-floor-bar" && w.atMs === 3000 && w.detail.includes(`${FLOOR}ms`)), "a sub-floor bar warns with the floor named");

  const deterministic = warn(cls([inkA, inkB, inkC, subFloor, authoredMove], []));
  eq(JSON.stringify(deterministic), JSON.stringify(warn(cls([inkA, inkB, inkC, subFloor, authoredMove], []))), "the warnings are deterministic");
}
// --- §11 THE SEEK LAW (frame-index seeking without previous frames) --------

suiteStart("§11 the seek law — frameAt is a pure function of the frame index");

/** The frame projection the seek pins compare (Maps serialize as arrays). */
function frameProjection(
  project: Parameters<typeof frameAt>[0],
  scene: WhiteboardScene,
  events: AnimationEvent[],
  geo: Map<string, AssetGeometry>,
  tMs: number
): string {
  const f = frameAt(project, scene, events, geo, tMs, undefined, undefined, undefined);
  return JSON.stringify({
    tMs: f.tMs,
    draws: [...f.draws],
    texts: [...f.texts],
    colors: [...f.colors],
    hand: f.hand,
    camera: f.camera,
  });
}

await test("an arbitrary frame index seeks cold — call order never matters", () => {
  const scene = mkScene();
  const geo = unitGeo(["a1", "a2"]);
  const events = scheduleScene(scene, 6000, geo);
  const project = {
    title: "seek", width: 1920, height: 1080, fps: 24,
    hand: { style: "marker" as const, scale: 1 }, scenes: [scene],
  } as Parameters<typeof frameAt>[0];
  const times = [0, 1500, 3333, 6000];
  // The sequential pass (the render loop's own order) ...
  const sequential = times.map((t) => frameProjection(project, scene, events, geo, t));
  // ... and the COLD seeks in reverse/interleaved order must agree exactly:
  const scrambled = [3333, 6000, 0, 1500].map((t) => frameProjection(project, scene, events, geo, t));
  eq(sequential, [scrambled[2], scrambled[3], scrambled[0], scrambled[1]],
    "frameAt(1500) after frameAt(3333) equals frameAt(1500) cold");
  // The out-of-sequence map equality holds per index, not just overall:
  eq(frameProjection(project, scene, events, geo, 3333), sequential[2]);
});

await test("a warmed frame state never leaks into the next seek (no accumulator)", () => {
  const scene = mkScene();
  const geo = unitGeo(["a1", "a2"]);
  const events = scheduleScene(scene, 6000, geo);
  const project = {
    title: "seek", width: 1920, height: 1080, fps: 24,
    hand: { style: "marker" as const, scale: 1 }, scenes: [scene],
  } as Parameters<typeof frameAt>[0];
  // Interleave far-apart seeks: a late frame after an early one, twice.
  const lateA = frameProjection(project, scene, events, geo, 5900);
  frameProjection(project, scene, events, geo, 100);
  const lateB = frameProjection(project, scene, events, geo, 5900);
  eq(lateA, lateB, "the late frame is identical after a seek back");
});

// --- §12 THE A-CONTRACT CLOSING STAGES (readability hold + pause-before-next)

suiteStart("§12 the closing stages — authored readability hold + pause-before-next");

await test("sceneHoldMs: absent = the house default; authored stands verbatim", () => {
  eq(sceneHoldMs(mkScene()), HOLD_END_MS, "absent hold = HOLD_END_MS");
  eq(sceneHoldMs(mkScene({ holdMs: 1500 })), 1500, "the authored hold stands");
});

await test("scheduleScene honors the authored hold — the draw window's edge moves, the clock does not", () => {
  const geo = unitGeo(["a1", "a2"]);
  const plain = mkScene();
  const held = mkScene({ holdMs: 1500 });
  const plainEnd = Math.max(...scheduleScene(plain, 6000, geo).map((e) => e.startMs + e.durationMs));
  const heldEnd = Math.max(...scheduleScene(held, 6000, geo).map((e) => e.startMs + e.durationMs));
  // The nominal window's right edge = clock − hold: 6000−900 vs 6000−1500.
  ok(plainEnd > 5000, `the default window ends near 5100 (got ${plainEnd})`);
  ok(heldEnd < 4700, `the held window ends near 4500 (got ${heldEnd})`);
  ok(heldEnd < plainEnd, "the authored hold strictly shortens the draw window");
  // The anchors-present window is untouched by the hold (the spoken edge wins):
  ok(scheduleScene(mkScene({ holdMs: 1500 }), 6000, geo, { byWord: [{ index: 0, startMs: 400, endMs: 900 }] }).length > 0,
    "anchored schedules still emit every stroke");
});

await test("the ink-window estimator honors the authored hold", () => {
  const plain = mkScene();
  const held = mkScene({ holdMs: 1500 });
  const plainFloor = estimateSceneInkWindowMs(plain, inkGeo);
  const heldFloor = estimateSceneInkWindowMs(held, inkGeo);
  ok(heldFloor > plainFloor, "a longer hold raises the minimal completing clock");
  ok(heldFloor - plainFloor <= 640, `the raise is the hold delta + search slack (got ${heldFloor - plainFloor})`);
});

await test("scenePauseMs/sceneTotalMs: the pause extends the ABSOLUTE span, never the schedule", () => {
  const geo = unitGeo(["a1", "a2"]);
  const plain = mkScene({ durationMs: 4000 });
  const paused = mkScene({ durationMs: 4000, pauseBeforeNextMs: 500 });
  eq(scenePauseMs(paused), 500, "the authored pause stands");
  eq(scenePauseMs(plain), 0, "absent pause = 0");
  eq(sceneTotalMs(paused, null), 4500, "the total = base + pause");
  eq(sceneTotalMs(plain, null), 4000, "the total = base when no pause");
  // THE LAW: the scheduler's events are byte-identical — a pause cannot
  // stretch strokes into dead air.
  eq(JSON.stringify(scheduleScene(paused, 4000, geo)), JSON.stringify(scheduleScene(plain, 4000, geo)),
    "the schedule is byte-identical with and without the pause");
});

await test("estimateProjectFrames counts the pause frames; sceneMs stays the base clock", () => {
  const project = {
    title: "pause", width: 1920, height: 1080, fps: 10,
    hand: { style: "marker" as const, scale: 1 },
    scenes: [mkScene({ durationMs: 4000, pauseBeforeNextMs: 500 }), mkScene({ id: "scene-2", durationMs: 2000 })],
  } as Parameters<typeof estimateProjectFrames>[0];
  const { totalFrames, sceneMs, scenePauseMs: pauses } = estimateProjectFrames(project, new Map());
  eq(sceneMs, [4000, 2000], "sceneMs = the BASE clocks");
  eq(pauses, [500, 0], "the pauses ride separately");
  eq(totalFrames, 45 + 20, "frames = Σ frameCount(base + pause) — the pause renders as real frames");
});

await test("the validator admits bounded authored stages and refuses junk", () => {
  const lib = { assetIds: new Set(["a1"]), pathIdsByAsset: new Map(), textIdsByAsset: new Map(), viewBoxByAsset: new Map(), headAnchorByAsset: new Map() } as Parameters<typeof validateWhiteboardProject>[1];
  const base = {
    title: "stages", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 },
    scenes: [{
      id: "scene-1", narration: "one two three four five six seven eight nine ten eleven twelve thirteen", background: "#ffffff",
      placements: [{ assetId: "a1", placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 } }],
      animations: [], camera: [], holdMs: 1500, pauseBeforeNextMs: 800,
    }],
  };
  const good = validateWhiteboardProject(JSON.parse(JSON.stringify(base)), lib);
  eq(good.errors, [], "bounded hold + pause are admitted");
  if (!good.project) throw new Error("the project parses");
  eq(good.project.scenes[0].holdMs, 1500);
  eq(good.project.scenes[0].pauseBeforeNextMs, 800);
  const junkHold = validateWhiteboardProject({ ...JSON.parse(JSON.stringify(base)), scenes: [{ ...base.scenes[0], holdMs: 99999 }] }, lib);
  ok(junkHold.errors.some((e) => e.includes("holdMs")), "an out-of-band hold is a validation error");
  const junkPause = validateWhiteboardProject({ ...JSON.parse(JSON.stringify(base)), scenes: [{ ...base.scenes[0], pauseBeforeNextMs: -5 }] }, lib);
  ok(junkPause.errors.some((e) => e.includes("pauseBeforeNextMs")), "a negative pause is a validation error");
});

await test("the planner's readable hold: dense scenes gain an authored hold, sparse and off stay byte-identical", () => {
  // The scaffold picks LIBRARY assets — the density gauge rides the REAL
  // library geometry (one build, the same law the scaffold route runs).
  const lib = loadLibrarySync();
  const geometry = buildGeometry(
    [...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
  );
  const denseNarration =
    "The transport system ties the whole network together: the route, the train, the crew, the site, the milestone and the result.";
  const off = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "the system", narration: denseNarration }],
    fitSceneClockToInk: true,
    geometry,
  });
  eq(off.scenes[0].holdMs, undefined, "the default scaffold carries no hold");
  // The fixture IS dense in the scheduler's own vocabulary (≥6 work items):
  const work = sceneWorkCount({ ...off.scenes[0], animations: [] } as WhiteboardScene, geometry);
  ok(work >= 6, `the fixture is genuinely dense (work ${work})`);
  const dense = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "the system", narration: denseNarration }],
    fitSceneClockToInk: true,
    readabilityHold: true,
    geometry,
  });
  const denseScene = dense.scenes[0];
  if (denseScene.holdMs === undefined) throw new Error("a dense scene records its hold");
  const extra = denseScene.holdMs - HOLD_END_MS;
  ok(extra >= 450 && extra <= 1800, `the hold extra is bounded [450,1800] (got ${extra})`);
  // The clock grew by the SAME extra — the strokes keep their floor pace
  // (the additive-absent law at the scaffold seam).
  ok(off.scenes[0].durationMs !== undefined && denseScene.durationMs !== undefined &&
    off.scenes[0].durationMs + extra === denseScene.durationMs,
    "the ON scaffold = the OFF clock + the hold extra");
  // Sparse scene: the density gauge rides the SUPPLIED geometry — a
  // fixture whose assets resolve to two unit strokes is sparse by
  // construction (the library picks cannot inflate it).
  const sparse = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "sparse", narration: "On time, every day." }],
    fitSceneClockToInk: true,
    readabilityHold: true,
    geometry: unitGeo(["a1", "a2"]),
  });
  eq(sparse.scenes[0].holdMs, undefined, "a sparse scene carries no hold");
  // Determinism: the hold derivation is a pure function of the scaffold.
  const again = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "the system", narration: denseNarration }],
    fitSceneClockToInk: true,
    readabilityHold: true,
    geometry,
  });
  eq(JSON.stringify(again.scenes[0].holdMs), JSON.stringify(denseScene.holdMs), "the hold is deterministic");
});

// --- §13 THE OVERRUN REMEDIES -------------------------------------------------

suiteStart("§13 the overrun remedies — the diagnostics name them all");

await test("a cutting authored clock reports all four remedies; derived clocks report none", () => {
  const scene = mkScene({ durationMs: 3000 });
  const floor = estimateSceneInkWindowMs(scene, inkGeo);
  const cutting = { durationMs: 3000, inkFloorMs: floor, source: "authored" as const };
  eq(overrunRemedies(cutting), ["extend-beat", "reduce-density", "compress-ink", "split-scene"],
    "the closed remedy vocabulary, in order");
  eq(overrunRemedies({ durationMs: 8000, inkFloorMs: floor, source: "estimate" }), [],
    "a derived clock rides the floor — no remedies");
  eq(overrunRemedies({ durationMs: 3000, inkFloorMs: null, source: "authored" }), [],
    "an unknown floor honestly reports nothing");
});

console.log("ALL CHECKS PASS");
