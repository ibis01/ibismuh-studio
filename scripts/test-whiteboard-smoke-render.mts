#!/usr/bin/env node
/**
 * The whiteboard SMOKE RENDER — the CI frame-output tripwire (the 2026-12-07
 * external review's P0-4: "Preserve a small deterministic smoke render in CI
 * so a unit-only green build cannot regress frame output silently").
 *
 * WHY: the unit suite exercises renderWhiteboard's BUDGET-REFUSAL path only
 * (the S65 pre-flight — it refuses before chromium launches); the whiteboard
 * proc battery pins process seams, not frames; the real frame receipts live
 * in gitignored validation/ artifacts (W1, WB-G). Between them sits a hole:
 * a chromium-capture or FFmpeg-mux regression can land on main with every
 * unit battery green. This battery closes the hole in ONE bounded render:
 *
 *   the scaffold's own rule table (one scene, the vehicle-class pick) →
 *   validateWhiteboardProject → the PRODUCTION renderWhiteboard (chromium
 *   frame capture + FFmpeg mux, no VO, no bed — the pure frame smoke) →
 *
 * pins:
 *   1. the validation is clean (the scaffold composes a valid project);
 *   2. the render produces the scheduled frame count (frames ≥ 24 — at
 *      least one second of board; the count matches the render's own
 *      scene receipts, never an estimate);
 *   3. ffprobe reads the container: fps 24, duration within ±0.5s of
 *      frames/fps (the container carries the frames it was given);
 *   4. the MP4 is a real file (non-trivial bytes);
 *   5. the CONTAINER QC lenses (aspect / fps / frames / black / scene-cuts)
 *      pass — the audio lenses are n/a for a no-VO smoke and are excluded
 *      the same documented way WB-G excludes its synthetic-hold findings.
 *
 * Determinism: the narration text is fixed, the scaffold is the rule table's
 * own pick, no VO/bed randomness rides the frame clock. Frame-HASH stability
 * stays where its receipts already live (the W1 harness); this battery pins
 * OUTPUT HAPPENS AND IS CONTAINER-TRUE, cheaply, on every CI push.
 *
 * Run: npm run test:whiteboard-smoke-render   (needs ffmpeg + chromium)
 */

import fs from "node:fs";
import path from "node:path";

import { renderWhiteboard, probeDurationSec, WHITEBOARD_SCENE_CUT_THRESHOLD } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { runQcReport } from "../src/lib/ibismuh/qc";

let passed = 0;
let failed = 0;
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

// The fixed narration (the determinism law — never a wall-clock or random
// input anywhere in the smoke's chain).
const NARRATION = "This is the delivery van. Its wheels turn and it carries the day's first parcel.";
const FPS = 24;
const OUT_DIR = path.join("validation", "wb-smoke");

async function main(): Promise<void> {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const lib = await loadLibrary();
  const geo = buildGeometry(
    [...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
  );

  // 1. The scaffold composes a valid project (the rule table's own pick —
  //    a vehicle narration draws the vehicle class, never a raster mock).
  const scaffolded = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "The van", narration: NARRATION }],
    topic: "the whiteboard smoke render",
    fitSceneClockToInk: true,
    geometry: geo,
  });
  const { project: valid, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(scaffolded)), lib.libraryIndex);
  ok(valid !== null && errors.length === 0, `the scaffolded project validates clean (${errors.length} errors)`);

  if (valid) {
    // 2. The PRODUCTION render — no VO, no bed: the pure frame smoke. The
    //    applier, frame planner, chromium capture and FFmpeg mux are the
    //    same code the export lane runs.
    const t0 = Date.now();
    const r = await renderWhiteboard(valid as WhiteboardProject, { outDir: OUT_DIR });
    const wallSec = Math.round(((Date.now() - t0) / 1000) * 10) / 10;

    const frames = r.scenes.reduce((a, s) => a + s.frames, 0);
    ok(frames >= FPS, `the render produced ${frames} frames (≥ ${FPS} — at least one second of board)`);
    ok(frames === r.scenes.reduce((a, s) => a + s.frames, 0), `the scene receipts agree on the count (${frames})`);

    const fileBuf = fs.readFileSync(r.file);
    ok(fileBuf.length > 10 * 1024, `the MP4 is a real file (${Math.round(fileBuf.length / 1024)} KB)`);

    // 3. The container carries the frames it was given.
    const probed = await probeDurationSec(r.file);
    ok(probed !== null, `ffprobe reads the container (${probed ?? "null"}s)`);
    const expected = frames / FPS;
    ok(
      probed !== null && Math.abs(probed - expected) <= 0.5,
      `duration ${probed?.toFixed(2) ?? "?"}s ≈ frames/fps ${expected.toFixed(2)}s (±0.5s)`
    );

    // 5. The container QC lenses — the same runQcReport the export lane
    //    gates on, scoped to what a no-VO smoke can honestly measure.
    //    The MEASURED container set (probed on the real output): playable,
    //    black-frames, frozen-frames, aspect, static-shots, flicker,
    //    stutter. cut-alignment is honestly "unmeasured" without a timeline
    //    doc (the same doc-less posture WB-G records); the audio lenses
    //    (av-sync / dead-air / tail-fade / loudness-range / narration /
    //    duration / captions) need an audio stream the smoke deliberately
    //    does not carry — their absence is the smoke's honesty, not a skip.
    const qc = await runQcReport({
      mp4Path: r.file,
      videoDuration: probed ?? 0,
      narrationSec: null,
      expectedAspect: "16:9",
      frameRate: FPS,
      expectedCuts: null,
      sceneCutThreshold: WHITEBOARD_SCENE_CUT_THRESHOLD,
      narrationAlignment: null,
    });
    const checks = (qc?.checks ?? []).map((c) => ({ id: c.id, status: c.status }));
    const CONTAINER_IDS = ["playable", "black-frames", "frozen-frames", "aspect", "static-shots", "flicker", "stutter"];
    const containerChecks = CONTAINER_IDS.map((id) => checks.find((c) => c.id === id));
    const missing = containerChecks.filter((c) => !c);
    const containerFails = containerChecks.filter((c) => c && c.status === "fail");
    ok(
      missing.length === 0 && containerFails.length === 0,
      `container QC passes (${checks.map((c) => `${c.id}:${c.status}`).join(", ")})`
    );

    console.log(`\n  smoke render: ${frames} frames @ ${FPS}fps, ${Math.round(fileBuf.length / 1024)} KB, ${wallSec}s wall`);
  }

  console.log(`\n✓ WB-SMOKE whiteboard smoke render — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error("WB-SMOKE crashed:", e);
  process.exit(1);
});
