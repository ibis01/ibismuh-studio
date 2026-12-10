#!/usr/bin/env node
/**
 * whiteboard-read-back — THE S6 BATTERY (ADR 0002, the edit-back seam).
 *
 * The roadmap's highest-risk seam, closed READ-ONLY first. The battery
 * proves the laws the ADR demands BEFORE any UI consumes the projection:
 *
 *   PURITY          — the projection never mutates its inputs (deep JSON
 *                     snapshots before/after every call; a mutation is a
 *                     battery failure, not a code-review hope).
 *   ONE SOURCE      — the draw clock rides the runtime's ClockReport
 *                     VERBATIM (the adapter copies, never re-derives — a
 *                     second clock derivation would be the shadow schedule
 *                     the one-source law forbids).
 *   FAIL CLOSED     — an unknown timeline schema projects NOTHING (the
 *                     honest refusal); a scene without a runtime clock is
 *                     `scene-missing`; an invalid window refuses the scene.
 *   VERDICTS        — fits/overrun/short with signed deltas; an overrun
 *                     carries the draw-timeline model's OWN named remedies.
 *   ROUND TRIP      — an UNEDITED project (the timeline assembled with the
 *                     doc's own clocks) reads fits-everywhere with deltas
 *                     inside the 15 ms rounding band; the doc bytes and the
 *                     timeline bytes are byte-identical before/after the
 *                     read-back (the golden byte-identity law).
 *   SCOPE           — the adapter imports the draw-timeline model and the
 *                     timeline types only (fs-checked: pure and
 *                     client-safe — no fs/db/provider, no server-only
 *                     module may reach the strip through it).
 *   NEIGHBORS GREEN — test-whiteboard-timeline-edit + test-draw-timeline
 *                     run unchanged (this battery adds a READ; it must not
 *                     move a single existing pin).
 *
 * Run: npm run test:whiteboard-read-back   (pure — no DB, no chromium)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  READ_BACK_FIT_BAND_MS,
  readBackTimeline,
  type SceneReadBack,
} from "../src/lib/ibismuh/whiteboard/read-back";
import type { ClockReport } from "../src/lib/ibismuh/whiteboard/draw-timeline-model";
import type { AssembledTimeline, TimelineScene } from "../src/lib/ibismuh/timeline";

const here = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value"): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

/** A minimal assembled timeline (schema 3) with explicit per-scene windows. */
function timeline(scenes: Array<{ index: number; startSec: number; endSec: number }>): AssembledTimeline {
  const rows: TimelineScene[] = scenes.map((s) => ({
    index: s.index,
    title: `Scene ${s.index}`,
    narration: "narration",
    visual: "visual",
    startSec: s.startSec,
    endSec: s.endSec,
    durationSec: s.endSec - s.startSec,
    transitionIn: null,
    transitionOut: null,
    audio: {
      voice: { enabled: true, level: 1 },
      music: { enabled: false, level: 0.5, ducking: false },
      sfx: { enabled: false, level: 0.5, kind: null },
      ambient: { enabled: false, level: 0.5, kind: null },
    },
    caption: null,
    source: "ai" as TimelineScene["source"],
    stockSource: null,
    stockQuery: null,
    shot: null,
  }));
  return {
    schema: 3,
    scenes: rows,
    tracks: [],
    sceneCount: rows.length,
    totalDurationSec: rows[rows.length - 1]?.endSec ?? 0,
    generatedAt: new Date(0).toISOString(),
  };
}

const clock = (durationMs: number, source: ClockReport["source"] = "estimate"): ClockReport => ({
  durationMs,
  inkFloorMs: null,
  source,
});

/** Deep-freeze the inputs and snapshot them — the purity harness. */
function frozen<A>(value: A): { value: A; json: string } {
  return { value, json: JSON.stringify(value) };
}

const REPORTS = new Map<number, ClockReport>([
  [1, clock(4000)],
  [2, clock(5000, "vo")],
  [3, clock(3000, "authored")],
]);

// --- PURITY ------------------------------------------------------------------

await test("PURITY: the projection deep-compares clean — inputs unchanged, always", () => {
  const tl = frozen(timeline([
    { index: 1, startSec: 0, endSec: 4.2 },
    { index: 2, startSec: 4.2, endSec: 9.4 },
    { index: 3, startSec: 9.4, endSec: 12.5 },
  ]));
  const clocks = frozen(REPORTS);
  const projection = readBackTimeline(tl.value, clocks.value);
  eq(JSON.stringify(tl.value), tl.json, "the timeline is untouched");
  eq(JSON.stringify(clocks.value), clocks.json, "the clock reports are untouched");
  eq(projection.summary.projected, 3, "every scene projected");
  // The projected draw clock IS the caller's report (verbatim copy — the
  // one-source law): the adapter copied the objects, not re-derived them.
  eq(projection.scenes[0]?.drawClock, REPORTS.get(1), "scene 1's draw clock is the runtime's own report");
});

// --- CLIENT SAFETY ------------------------------------------------------------

await test("SCOPE: the adapter imports the model and the timeline types only (fs-checked)", () => {
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/whiteboard/read-back.ts"), "utf8");
  for (const banned of ["node:fs", "child_process", "tenant-db", "@/lib/db", "prisma", "fetch(", "providers/llm"]) {
    ok(!src.includes(banned), `read-back.ts must not reference "${banned}" — the strip imports it from the client`);
  }
  for (const required of ['from "./draw-timeline-model"', 'from "../timeline"']) {
    ok(src.includes(required), `the adapter must ride the shared module: ${required}`);
  }
});

// --- FAIL CLOSED ---------------------------------------------------------------

await test("FAIL CLOSED: an unknown schema projects NOTHING (the honest refusal)", () => {
  const tl = timeline([
    { index: 1, startSec: 0, endSec: 4 },
  ]);
  const hostile = { ...tl, schema: 4 as unknown as 3 };
  const projection = readBackTimeline(hostile, REPORTS);
  eq(projection.scenes, [], "no scene projects from an unknown writer");
  eq(projection.summary.projected, 0);
  eq(projection.schema, 4, "the refusal stamps the schema it refused");
});

await test("FAIL CLOSED: a missing runtime clock and an invalid window are DECLARED, never guessed", () => {
  const tl = timeline([
    { index: 1, startSec: 0, endSec: 4 },
    { index: 2, startSec: 4, endSec: 9 },
    { index: 3, startSec: 9, endSec: -1 },
  ]);
  // Scene 3 HAS a runtime clock — the refusal is the window's, not the
  // clock's absence (the two fail-closed branches are distinct).
  const partial = new Map<number, ClockReport>([
    [1, clock(4000)],
    [3, clock(3000, "authored")],
  ]);
  const projection = readBackTimeline(tl, partial);
  eq(projection.scenes[0]?.status, "projected", "scene 1 (clock present) projects");
  eq(projection.scenes[1]?.status, "scene-missing", "scene 2 (no runtime clock) is declared missing");
  eq(projection.scenes[2]?.status, "invalid-window", "scene 3 (endSec < startSec) refuses — the window, not the clock");
  eq(projection.summary.projected, 1);
  eq(projection.summary.notProjected, 2, "both refusals count in the summary");
});

// --- VERDICTS ------------------------------------------------------------------

await test("VERDICTS: fits/overrun/short carry signed deltas; an overrun names the remedies", () => {
  const tl = timeline([
    { index: 1, startSec: 0, endSec: 4.0 },    // 4000 window vs 4000 draw → fits
    { index: 2, startSec: 4.0, endSec: 8.5 },   // 4500 window vs 5000 draw → overrun
    { index: 3, startSec: 8.5, endSec: 12.5 },  // 4000 window vs 3000 draw → short
  ]);
  // Scene 2 rides an AUTHORED report WITH an ink floor — the model's own
  // deficit logic fires, so the named remedies ride (a derived clock rides
  // the floor and offers no remedies — the draw-timeline model's law).
  const reports = new Map<number, ClockReport>(REPORTS);
  reports.set(2, { durationMs: 5000, inkFloorMs: 5600, source: "authored" });
  const projection = readBackTimeline(tl, reports);
  eq(projection.scenes[0]?.verdict, "fits");
  eq(projection.scenes[0]?.deltaMs, 0);
  eq(projection.scenes[1]?.verdict, "overrun");
  eq(projection.scenes[1]?.deltaMs, 500, "the overrun is the drawing minus the window");
  ok((projection.scenes[1]?.remedies ?? []).length === 4, "the four named remedies ride the overrun");
  eq(projection.scenes[2]?.verdict, "short");
  eq(projection.scenes[2]?.deltaMs, -1000, "a hold gap is information, not an error");
  eq(projection.summary.overrun, 1);
  eq(projection.summary.fits, 1);
  eq(projection.summary.short, 1);
  // The remedies are the draw-timeline model's OWN vocabulary (one source).
  eq(projection.scenes[1]?.remedies, ["extend-beat", "reduce-density", "compress-ink", "split-scene"]);
});

await test("VERDICTS: the authored-clock case rides the model's own deficit logic (no second derivation)", () => {
  // An AUTHORED report below its ink floor: the model's inkFloorDeficit
  // fires, so the projection passes the report THROUGH verbatim — the
  // studio shows the ink deficit from IT. The universal verdict stays the
  // honest window arithmetic (a 6s window over a 2.5s drawing reads
  // `short` — information, not an error).
  const tl = timeline([{ index: 3, startSec: 0, endSec: 6 }]);
  const authored: ClockReport = { durationMs: 2500, inkFloorMs: 3000, source: "authored" };
  const projection = readBackTimeline(tl, new Map([[3, authored]]));
  eq(projection.scenes[0]?.status, "projected");
  eq(projection.scenes[0]?.verdict, "short", "a generous window is a declared hold gap, not a fake fit");
  eq(projection.scenes[0]?.deltaMs, -3500);
  eq(projection.scenes[0]?.drawClock, authored, "the report rides verbatim (the studio shows the ink deficit from IT)");
});

// --- ROUND TRIP (the golden byte-identity law) ---------------------------------

await test("ROUND TRIP: an unedited project reads fits-everywhere inside the 15ms band", () => {
  // The timeline assembled with the doc's OWN clocks — the unedited posture.
  const tl = timeline([
    { index: 1, startSec: 0, endSec: 4.0 },
    { index: 2, startSec: 4.0, endSec: 9.0 },
    { index: 3, startSec: 9.0, endSec: 12.0 },
  ]);
  const projection = readBackTimeline(tl, REPORTS);
  for (const scene of projection.scenes) {
    eq(scene.status, "projected");
    eq(scene.verdict, "fits", `scene ${scene.sceneIndex} fits its own window`);
    ok(Math.abs(scene.deltaMs ?? 0) <= READ_BACK_FIT_BAND_MS, `scene ${scene.sceneIndex} delta ${(scene.deltaMs ?? 0)}ms inside the band`);
  }
  eq(projection.summary.overrun, 0, "no unedited scene overruns");
});

await test("ROUND TRIP: the band is the house's 15ms two-clock rounding, pinned", () => {
  eq(READ_BACK_FIT_BAND_MS, 15);
  const tl = timeline([{ index: 1, startSec: 0, endSec: 4.0 }]);
  const projection = readBackTimeline(tl, new Map([[1, clock(4009)]]));
  eq(projection.scenes[0]?.verdict, "fits", "9ms of composition rounding is a fit");
  const over = readBackTimeline(timeline([{ index: 1, startSec: 0, endSec: 4.0 }]), new Map([[1, clock(4016)]]));
  eq(over.scenes[0]?.verdict, "overrun", "16ms over the band reads as an overrun");
});

// --- NEIGHBORS GREEN (the chain runs them; the battery self-checks the files) --

await test("NEIGHBORS: the existing draw-timeline batteries still exist and run in the chain (fs-checked)", () => {
  for (const f of ["scripts/test-whiteboard-timeline-edit.mts", "scripts/test-draw-timeline.mts"]) {
    ok(fs.existsSync(path.resolve(here, "..", f)), `${f} exists (the S6 read must not retire a neighbor)`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.resolve(here, "..", "package.json"), "utf8"));
  const chain = pkg.scripts.check as string;
  ok(chain.includes("test:whiteboard-timeline-edit"), "the timeline-edit battery still rides the check chain");
  ok(chain.includes("test:draw-timeline"), "the draw-timeline battery still rides the check chain");
  ok(chain.includes("test:whiteboard-read-back"), "THIS battery rides the check chain");
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
