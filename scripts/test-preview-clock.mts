#!/usr/bin/env node
/**
 * W9 — the preview clock battery (the injected-timing law).
 *
 *   node --import tsx scripts/test-preview-clock.mts
 *
 * The pre-W9 preview loop advanced one frame duration per rAF tick, so
 * playback speed was the DISPLAY REFRESH RATE over the project fps (2.5×
 * too fast at 60 Hz / 24 fps, 6× at 144 Hz) and froze in hidden tabs. The
 * W9 clock (src/lib/ibismuh/whiteboard/preview-clock.ts) maps scene time
 * absolutely onto the wall clock and quantizes to the export's frame
 * boundaries. This battery drives that clock with INJECTED rAF timestamp
 * sequences — no browser, no real time — and pins, in order:
 *
 *   1.  RATE LAW — at 60, 120 and 144 Hz the clock advances one wall second
 *       of 24 fps frames in one wall second (identical frame counts, ±1).
 *   2.  QUANTIZATION — every applied time is an exact frame boundary
 *       (f/fps·1000), clamped to [0, durationMs].
 *   3.  DROPPED FRAMES — short hitches (≤ stall threshold) ride the wall
 *       map: no drift accumulates across them.
 *   4.  HIDDEN TAB — a gap beyond the stall threshold does NOT count:
 *       playback resumes from the held frame with no leap.
 *   5.  PAUSE/RESUME — resume re-anchors at the held time (the paused
 *       frame re-applies; no 1-frame skip; no wall leak).
 *   6.  SEEK — clamps to [0, durationMs], re-anchors, and playback
 *       continues from the seek point at 1× wall rate.
 *   7.  END — `ended` fires only past durationMs + the ≤2-frame hold, with
 *       the applied time clamped to durationMs.
 *   8.  RESTART — re-play after the end restarts from t=0 (the studio's
 *       transport stops at the end; Play must replay).
 *   9.  NO DRIFT — a 60 s continuous run stays within one frame of the
 *       wall map.
 *  10.  THRESHOLD BOUNDARY — a gap just under the threshold counts; one
 *       just over does not.
 */

import assert from "node:assert/strict";

import { PREVIEW_STALL_GAP_MS, PreviewClock } from "../src/lib/ibismuh/whiteboard/preview-clock";

const FPS = 24;
const FRAME_MS = 1000 / FPS;
const EPS = 1e-6;

/** A fake rAF clock: deterministic wall timestamps from a fixed origin. */
function makeWall(origin = 1_000) {
  let t = origin;
  return {
    now: () => t,
    /** advance the wall clock manually (ms) */
    advance: (ms: number) => {
      t += ms;
    },
    get: () => t,
  };
}

/** Feed the clock `count` ticks spaced `intervalMs` apart (rAF cadence). */
function feed(
  clock: PreviewClock,
  durationMs: number,
  count: number,
  intervalMs: number,
  wall: ReturnType<typeof makeWall>
): { applied: number[]; advancedCount: number; ended: boolean } {
  const applied: number[] = [];
  let advancedCount = 0;
  let ended = false;
  for (let i = 0; i < count; i++) {
    wall.advance(intervalMs);
    const res = clock.tick(wall.get(), durationMs);
    applied.push(res.tMs);
    if (res.advanced) advancedCount++;
    if (res.ended) ended = true;
  }
  return { applied, advancedCount, ended };
}

const passed: string[] = [];
const failures: string[] = [];
function pin(name: string, fn: () => void) {
  try {
    fn();
    passed.push(name);
    console.log(`  PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`  FAIL ${name}`);
    console.error(err);
  }
}

function main() {
  console.log("W9 — the preview clock battery (injected timing)\n");

  // 1 — the rate law at three refresh rates.
  for (const hz of [60, 120, 144]) {
    pin(`rate law @ ${hz} Hz / 24 fps: one wall second = ~24 frames`, () => {
      const wall = makeWall();
      const clock = new PreviewClock({ fps: FPS, now: wall.now });
      clock.start(wall.get());
      const run = feed(clock, 60_000, hz, 1000 / hz, wall); // one wall second
      assert.ok(
        Math.abs(run.applied[run.applied.length - 1] - 1000) <= FRAME_MS + 1e-3,
        `final t ${run.applied[run.applied.length - 1]} must be within one frame of 1000ms`
      );
      assert.ok(
        Math.abs(run.advancedCount - FPS) <= 1,
        `advanced ${run.advancedCount} frames, expected ~${FPS}`
      );
    });
  }
  pin("rate law: 60/120/144 Hz produce identical frame counts (±1)", () => {
    const counts = [60, 120, 144].map((hz) => {
      const wall = makeWall();
      const clock = new PreviewClock({ fps: FPS, now: wall.now });
      clock.start(wall.get());
      return feed(clock, 60_000, hz, 1000 / hz, wall).advancedCount;
    });
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `counts diverged: ${counts}`);
  });

  // 2 — quantization + clamping.
  pin("quantization: every applied time is an exact frame boundary", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    const run = feed(clock, 5_000, 300, 1000 / 60, wall); // irregular vs 24fps
    for (const t of run.applied) {
      const k = Math.round(t / FRAME_MS);
      assert.ok(Math.abs(t - k * FRAME_MS) < EPS, `t=${t} is not a frame boundary`);
      assert.ok(t >= 0 && t <= 5_000, `t=${t} out of [0, duration]`);
    }
  });
  pin("quantization: t clamps to durationMs at the end", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    const run = feed(clock, 500, 200, 1000 / 60, wall); // way past the end
    assert.equal(run.applied[run.applied.length - 1], 500);
  });

  // 3 — dropped frames: short hitches ride the wall map.
  pin("dropped frames: a 100 ms hitch leaves no drift (wall map holds)", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    feed(clock, 60_000, 30, 1000 / 60, wall); // ~500ms in
    wall.advance(100); // one long hitch (< the 250ms stall threshold)
    feed(clock, 60_000, 30, 1000 / 60, wall); // ~500ms more (incl. the hitch)
    // Wall since start ≈ 30·16.67 + 100 + 30·16.67 ≈ 1100ms — the clock
    // must sit within one frame of it.
    const t = clock.time;
    const wallElapsed = wall.get() - 1_000;
    assert.ok(
      Math.abs(t - wallElapsed) <= FRAME_MS + 1e-3,
      `t=${t} vs wall ${wallElapsed} — drift beyond one frame`
    );
  });

  // 4 — hidden tab: the gap does not count, no leap.
  pin("hidden tab: a 2 s gap does not leap; playback resumes from the held frame", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    feed(clock, 60_000, 30, 1000 / 60, wall); // ~500ms in
    const before = clock.time;
    wall.advance(2_000); // hidden-tab-sized gap
    const res = clock.tick(wall.get(), 60_000); // first tick after return
    assert.ok(
      res.tMs <= before + FRAME_MS + 1e-3,
      `leaped: ${before} → ${res.tMs} across the hidden gap`
    );
    // And the clock keeps running at 1× from there.
    feed(clock, 60_000, 60, 1000 / 60, wall);
    const after = clock.time;
    const sinceReturn = wall.get() - (1_000 + 30 * (1000 / 60) + 2_000);
    assert.ok(
      Math.abs(after - before - sinceReturn) <= FRAME_MS + 1e-3,
      `post-gap pacing wrong: ${before} → ${after} over ~${sinceReturn}ms`
    );
  });

  // 5 — pause/resume.
  pin("pause/resume: resume re-anchors at the held frame (no leap, no skip)", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    const run = feed(clock, 60_000, 30, 1000 / 60, wall);
    const held = clock.time;
    clock.pause();
    wall.advance(1_500);
    clock.start(wall.get()); // resume
    assert.equal(clock.time, held, "resume must hold the paused time");
    const run2 = feed(clock, 60_000, 30, 1000 / 60, wall);
    // ~500ms of playback after resume — NOT 1500ms of wall leak.
    assert.ok(
      Math.abs(clock.time - (held + 500)) <= FRAME_MS + 1e-3,
      `resume drifted: held=${held}, now=${clock.time}`
    );
    assert.ok(run2.applied[0] >= held - EPS, "the paused frame must re-apply (no skip)");
    void run;
  });

  // 6 — seek.
  pin("seek: clamps high/low, re-anchors, playback continues from the point", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    assert.equal(clock.seek(9_999, 2_000, wall.get()), 2_000, "high clamp");
    assert.equal(clock.seek(-5, 2_000, wall.get()), 0, "low clamp");
    assert.equal(clock.seek(500, 2_000, wall.get()), 500, "in-range seek");
    const run = feed(clock, 2_000, 60, 1000 / 60, wall); // ~1s after seek
    assert.ok(
      Math.abs(clock.time - 1_500) <= FRAME_MS + 1e-3,
      `post-seek pacing wrong: ${clock.time} vs ~1500`
    );
    void run;
  });

  // 7 — end semantics. (Boundary math uses an infinite stall threshold —
  // the injectable option — so large single wall jumps aren't eaten by the
  // hidden-tab law; the integrated gradual run below proves the real path.)
  pin("end: ended fires only past duration + the 2-frame hold; t clamps", () => {
    const wall = makeWall();
    const clock = new PreviewClock({
      fps: FPS,
      now: wall.now,
      stallGapMs: Number.POSITIVE_INFINITY,
    });
    clock.start(wall.get());
    const hold = FRAME_MS * 2;
    const duration = 1_000;
    // Target exactly at duration: NOT ended (hold still running).
    const early = clock.tick(wall.get() + duration, duration);
    assert.equal(early.ended, false, `ended early at target=${duration} (hold=${hold})`);
    // Target past duration + hold: ended, applied time clamped.
    const late = clock.tick(wall.get() + duration + hold + 1, duration);
    assert.equal(late.ended, true, "must end past duration + hold");
    assert.equal(late.tMs, duration, "applied time clamps to duration");
  });
  pin("end (integrated): a gradual 60 Hz run ends just past duration + hold", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    const duration = 1_000;
    const hold = FRAME_MS * 2;
    let ticksAtEnd = -1;
    for (let i = 0; i < 40; i++) {
      wall.advance(50);
      if (clock.tick(wall.get(), duration).ended) {
        ticksAtEnd = i + 1;
        break;
      }
    }
    assert.ok(ticksAtEnd > 0, "must end within the run");
    // 50ms steps: the end can only fire on the tick whose wall target
    // crossed duration + hold (between 1083.3ms and 1133.3ms → ticks 22-23).
    assert.ok(
      ticksAtEnd >= Math.ceil((duration + hold) / 50) &&
        ticksAtEnd <= Math.ceil((duration + hold) / 50) + 1,
      `ended at tick ${ticksAtEnd} — outside the duration + hold window`
    );
    assert.equal(clock.time, duration, "applied time clamps to duration");
  });

  // 8 — restart after end.
  pin("restart: re-play after the end restarts from t=0", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    feed(clock, 500, 200, 1000 / 60, wall); // run past the end
    assert.equal(clock.time, 500);
    clock.start(wall.get()); // the transport's Play again
    feed(clock, 500, 12, 1000 / 60, wall); // ~200ms of replay
    assert.ok(
      clock.time >= 4 * FRAME_MS - 1e-3,
      `restart must play forward, got ${clock.time}`
    );
    assert.ok(clock.time < 500, `restart must begin near 0, got ${clock.time}`);
  });

  // 9 — no drift over a long run.
  pin("no drift: 60 s at 60 Hz stays within one frame of the wall map", () => {
    const wall = makeWall();
    const clock = new PreviewClock({ fps: FPS, now: wall.now });
    clock.start(wall.get());
    feed(clock, 120_000, 3_600, 1000 / 60, wall);
    const wallElapsed = wall.get() - 1_000;
    assert.ok(
      Math.abs(clock.time - wallElapsed) <= FRAME_MS + 1e-3,
      `60s drift: t=${clock.time} vs wall=${wallElapsed}`
    );
  });

  // 10 — stall threshold boundary.
  pin(`stall boundary: a ${PREVIEW_STALL_GAP_MS - 10}ms gap counts; ${PREVIEW_STALL_GAP_MS + 10}ms does not`, () => {
    // Under the threshold: rides the wall map.
    const wallA = makeWall();
    const clockA = new PreviewClock({ fps: FPS, now: wallA.now });
    clockA.start(wallA.get());
    feed(clockA, 60_000, 30, 1000 / 60, wallA);
    wallA.advance(PREVIEW_STALL_GAP_MS - 10);
    clockA.tick(wallA.get(), 60_000);
    assert.ok(
      Math.abs(clockA.time - (wallA.get() - 1_000)) <= FRAME_MS + 1e-3,
      `sub-threshold gap must count: t=${clockA.time}`
    );
    // Over the threshold: does not leap.
    const wallB = makeWall();
    const clockB = new PreviewClock({ fps: FPS, now: wallB.now });
    clockB.start(wallB.get());
    feed(clockB, 60_000, 30, 1000 / 60, wallB);
    const beforeB = clockB.time;
    wallB.advance(PREVIEW_STALL_GAP_MS + 10);
    const resB = clockB.tick(wallB.get(), 60_000);
    assert.ok(
      resB.tMs <= beforeB + FRAME_MS + 1e-3,
      `over-threshold gap must NOT count: ${beforeB} → ${resB.tMs}`
    );
  });

  console.log(`\n${passed.length} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.error(`FAILED PINS: ${failures.join(" · ")}`);
    process.exit(1);
  }
  console.log("ALL CHECKS PASS");
}

main();
