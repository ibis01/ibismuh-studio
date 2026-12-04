// W9 — the PREVIEW CLOCK (wall-clock paced, frame-quantized).
//
// THE LAW: the preview must run at 1× WALL-CLOCK speed at any display
// refresh rate (60/120/144 Hz), under dropped frames, and across hidden
// tabs — while painting EXACTLY the frame states the deterministic export
// samples. The pre-W9 loop advanced one frame duration per rAF tick, which
// tied playback speed to the display's refresh rate (2.5× too fast at
// 60 Hz / 24 fps, 6× at 144 Hz, frozen in hidden tabs). The clock below is
// the fix, extracted as a pure, injectable-time module so the pacing law is
// unit-testable without a browser (scripts/test-preview-clock.mts).
//
// SEMANTICS (each pinned by the battery):
//   - MAPPING — scene time = anchorScene + (wallNow − anchorWall). An
//     absolute mapping, never accumulation: zero cumulative drift by
//     construction, at any tick rate.
//   - QUANTIZATION — the applied time is the NEAREST frame boundary
//     (Math.round), clamped to [0, durationMs]: the preview paints exactly
//     the frame states the export samples at f/fps. Ticks that land on the
//     frame already applied report advanced=false so the caller skips the
//     redundant DOM write.
//   - PAUSE/RESUME — pause marks the clock un-started (the caller cancels
//     the rAF loop); resume re-anchors at the held time, so the paused
//     frame is re-applied (no 1-frame skip) and no wall time leaks across
//     the pause gap.
//   - RESTART — re-playing after the end fires restarts from t=0 (the
//     studio's transport stops at the end; pressing Play again must replay,
//     not immediately re-end from the final frame).
//   - SEEK — clamps to [0, durationMs] and re-anchors: a seek while playing
//     continues playback from the new position at 1× wall rate.
//   - HIDDEN TAB / LONG STALLS — a wall gap larger than the stall threshold
//     between ticks is treated as a stall (hidden tab, suspended rAF, long
//     main-thread block): the gap is NOT counted — playback resumes from
//     the current frame with no leap (the preview is silent, so no catch-up
//     is owed). Short dropped-frame gaps (≤ threshold) ride the wall map,
//     so pacing stays exact under ordinary frame drops.
//   - END — the loop ends when the wall target passes durationMs + the same
//     ≤2-frame hold the legacy loop used (identical end semantics).
//   - EXPORT TIMING IS UNTOUCHED — this module never touches render.ts; the
//     export clock stays frame-indexed (tMs = (f/fps)·1000) exactly as
//     shipped.
import { frameCount } from "./timing";

/** A wall gap above this between ticks is a stall (hidden tab / long
 *  block), not ordinary dropped frames: it does not count against the
 *  clock. 250 ms ≫ one dropped frame at any sane refresh rate, ≪ a tab
 *  switch. */
export const PREVIEW_STALL_GAP_MS = 250;

export interface PreviewClockOptions {
  /** The project's export frame rate — quantization boundaries. */
  fps: number;
  /** Injectable wall clock (tests). Defaults to performance.now. */
  now?: () => number;
  /** Wall gap above which a tick is treated as a stall (hidden tab). */
  stallGapMs?: number;
}

export interface PreviewTickResult {
  /** The quantized frame time to apply this tick. */
  tMs: number;
  /** True when the quantized frame changed since the previous tick. */
  advanced: boolean;
  /** True when playback passed duration + hold (the caller must end). */
  ended: boolean;
}

export class PreviewClock {
  readonly fps: number;
  private readonly nowFn: () => number;
  private readonly stallGapMs: number;
  /** Current scene time — quantized to a frame boundary, clamped. */
  private t = 0;
  /** Scene time mapped to anchorWall (the absolute wall→scene mapping). */
  private anchorScene = 0;
  /** Wall timestamp of the anchor. */
  private anchorWall = 0;
  /** Previous tick's wall timestamp (stall detection). */
  private lastWall = 0;
  /** Anchor live? (pause clears; start/seek/reset set). */
  private started = false;
  /** The loop ended and no seek/reset happened since — re-play restarts. */
  private endedFlag = false;

  constructor(options: PreviewClockOptions) {
    if (!(options.fps > 0) || !Number.isFinite(options.fps)) {
      throw new Error(
        `preview clock: fps must be a positive finite number (got ${options.fps})`
      );
    }
    this.fps = options.fps;
    this.nowFn = options.now ?? (() => performance.now());
    this.stallGapMs = options.stallGapMs ?? PREVIEW_STALL_GAP_MS;
  }

  /** The current scene time (quantized, clamped — safe for overlay math). */
  get time(): number {
    return this.t;
  }

  /** One frame's duration in ms (the quantization quantum). */
  get frameDurMs(): number {
    return 1000 / this.fps;
  }

  /** Begin (or resume) playback from the held time. Re-anchors: nothing
   *  before `now` counts against the clock. After an end, restarts from
   *  t=0 (the RESTART law). */
  start(now: number = this.nowFn()): void {
    if (this.endedFlag) {
      this.t = 0;
      this.endedFlag = false;
    }
    this.anchorScene = this.t;
    this.anchorWall = now;
    this.lastWall = now;
    this.started = true;
  }

  /** Pause: the caller cancels the rAF loop; the clock holds its time. */
  pause(): void {
    this.started = false;
  }

  /** Re-anchor after a hidden tab returns. Only counts while playing. */
  onVisible(now: number = this.nowFn()): void {
    if (!this.started) return;
    this.anchorScene = this.t;
    this.anchorWall = now;
    this.lastWall = now;
  }

  /** Seek: clamp to [0, durationMs] and re-anchor — playback continues
   *  from the new position when playing. Returns the clamped time. */
  seek(tMs: number, durationMs: number, now: number = this.nowFn()): number {
    const clamped = Math.max(0, Math.min(durationMs, tMs));
    this.t = clamped;
    this.anchorScene = clamped;
    this.anchorWall = now;
    this.lastWall = now;
    this.started = true;
    this.endedFlag = false;
    return clamped;
  }

  /** Reset to t=0 and keep the clock live from `now` — the scene-change
   *  path, which must not depend on the loop being re-created. */
  reset(now: number = this.nowFn()): void {
    this.t = 0;
    this.anchorScene = 0;
    this.anchorWall = now;
    this.lastWall = now;
    this.started = true;
    this.endedFlag = false;
  }

  /** One rAF tick. `now` is the rAF timestamp (same timeline as
   *  performance.now); `durationMs` is the CURRENT runtime's duration —
   *  read fresh by the caller every tick, never cached here. */
  tick(now: number, durationMs: number): PreviewTickResult {
    const frameDurMs = this.frameDurMs;
    // The legacy loop kept painting past the end for up to two frame
    // durations before firing onEnded — identical hold semantics.
    const holdMs = frameDurMs * Math.min(2, Math.max(1, frameCount(durationMs, this.fps)));
    let target = this.t;
    let ended = false;
    if (this.started) {
      const gap = now - this.lastWall;
      if (gap > this.stallGapMs) {
        // Hidden tab / long stall: the gap does not count — no leap.
        this.anchorScene = this.t;
        this.anchorWall = now;
      }
      this.lastWall = now;
      target = this.anchorScene + (now - this.anchorWall);
      ended = target >= durationMs + holdMs;
    }
    const idx = Math.max(0, Math.round(target / frameDurMs));
    const tMs = Math.min(idx * frameDurMs, durationMs);
    const advanced = tMs !== this.t;
    this.t = tMs;
    if (ended) this.endedFlag = true;
    return { tMs, advanced, ended };
  }
}
