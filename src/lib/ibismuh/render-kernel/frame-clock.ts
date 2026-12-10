// render-kernel/frame-clock.ts — THE NEUTRAL FRAME CLOCK (Slice A of the
// multi-engine repair). Two responsibilities that are genuinely shared
// infrastructure moved here from the whiteboard package:
//
//   1. frameCount — the frame-quantization law (frames = round(seconds·fps),
//      floor 1). whiteboard/timing.ts re-exports it byte-identically; any
//      lane's clock math may ride the kernel directly.
//
//   2. PreviewClock — the W9 wall-clock-paced preview clock. Moved VERBATIM
//      from whiteboard/preview-clock.ts (which becomes a re-export shim, so
//      the whiteboard studio client and the preview-clock battery are
//      untouched). The pacing law is lane-neutral: 1× wall speed at any
//      refresh rate, frame-quantized to THE EXPORT's frame boundaries,
//      stall-immune (hidden tabs), seek/restart semantics pinned by
//      scripts/test-preview-clock.mts.
//
// PURE + injectable time: no fs, no browser, no DB, no lane imports.

/** Frame count for a duration — the quantization law (moved verbatim from
 *  whiteboard/timing.ts). */
export function frameCount(durationMs: number, fps: number): number {
  return Math.max(1, Math.round((durationMs / 1000) * fps));
}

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
