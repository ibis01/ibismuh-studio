// TR01R moving visual overlap. Each outgoing source has real post-roll
// frames; the legacy visual overlap consumes only that post-roll, never
// the measured narration program. Audio and captions remain unchanged.
import { TRANSITION_DURATION_MAX, TRANSITION_DURATION_MIN } from "./transitions";

export type StoryTransitionKind = "cut" | "fade";
export interface StoryTransitionSpec { kind: StoryTransitionKind; durationMs: number }
export interface StorySceneFrames {
  startFrame: number;
  frameCount: number;
  fadeFrames: number;
  postRollFrames: number;
  sourceFrameCount: number;
}
export interface StoryTransitionClock {
  fps: number;
  totalMs: number;
  totalFrames: number;
  scenes: StorySceneFrames[];
}

export const STORY_CUT: StoryTransitionSpec = Object.freeze({ kind: "cut", durationMs: 0 });

/** Strict validation: never sanitize an unsupported persisted transition to
 * a different effect. In Story only the existing catalog's cut and fade are
 * admitted, with its 200–1500ms duration bounds for a real fade. */
export function validateStoryTransition(spec: StoryTransitionSpec, sceneIndex: number, durationMs: number): void {
  if (spec.kind === "cut") {
    if (spec.durationMs !== 0) throw new Error("Story cut duration must be zero");
    return;
  }
  if (spec.kind !== "fade") throw new Error("Unsupported Story transition; use cut or fade");
  if (sceneIndex === 0) throw new Error("The first Story scene cannot fade from a previous scene");
  if (!Number.isInteger(spec.durationMs) || spec.durationMs < TRANSITION_DURATION_MIN * 1000 ||
    spec.durationMs > TRANSITION_DURATION_MAX * 1000 || spec.durationMs > durationMs) {
    throw new Error("Story fade must be 200–1500ms and fit inside the incoming scene");
  }
}

/** Round only cumulative boundaries, never independently round every scene.
 * The sum of allocations therefore equals round(narrated duration * fps),
 * with no overlap, gap or accumulating per-scene rounding drift. Omitted
 * incoming settings are legacy hard cuts. An explicit vector must match the
 * scene vector length, so a boundary cannot accidentally move to a new scene. */
export function allocateStoryTransitionFrames(
  durationsMs: readonly number[], fps: number,
  incoming?: readonly (StoryTransitionSpec | undefined)[],
): StoryTransitionClock {
  if (!Number.isInteger(fps) || fps < 1 || fps > 60 || !durationsMs.length) throw new Error("Invalid Story transition frame clock");
  if (incoming && incoming.length !== durationsMs.length) throw new Error("Story transitions must align with scene order");
  let totalMs = 0;
  let startFrame = 0;
  const scenes = durationsMs.map((durationMs, i): StorySceneFrames => {
    if (!Number.isSafeInteger(durationMs) || durationMs <= 0) throw new Error("Story scene duration must be a positive integer millisecond count");
    totalMs += durationMs;
    if (!Number.isSafeInteger(totalMs * fps)) throw new Error("Story transition clock overflow");
    const endFrame = Math.round(totalMs * fps / 1000);
    const frameCount = endFrame - startFrame;
    if (frameCount < 1) throw new Error("Story scene contains no allocated video frame");
    const transition = incoming?.[i] ?? STORY_CUT;
    validateStoryTransition(transition, i, durationMs);
    const fadeFrames = transition.kind === "fade" ? Math.round(transition.durationMs * fps / 1000) : 0;
    if (transition.kind === "fade") {
      const previousStartFrame = Math.round((totalMs - durationMs - durationsMs[i-1]) * fps / 1000);
      const previousFrameCount = startFrame - previousStartFrame;
      const cap = Math.floor(Math.min(previousFrameCount, frameCount) * 0.4);
      if (fadeFrames < 2 || fadeFrames > cap) throw new Error("Story fade must allocate at least two frames and at most 40% of the shorter adjacent scene");
    }
    const window = { startFrame, frameCount, fadeFrames, postRollFrames: 0, sourceFrameCount: frameCount };
    startFrame = endFrame;
    return window;
  });
  for (let i=0;i<scenes.length-1;i++) {
    scenes[i].postRollFrames=scenes[i+1].fadeFrames;
    scenes[i].sourceFrameCount=scenes[i].frameCount+scenes[i].postRollFrames;
  }
  return { fps, totalMs, totalFrames: startFrame, scenes };
}

/** Incoming image opacity on the exact frame clock. First fade frame is
 * entirely the previous moving source; the first post-overlap frame is entirely incoming.
 * Cut and all post-fade frames are fully incoming. */
export function storyTransitionProgress(localFrame: number, fadeFrames: number): number {
  if (!Number.isInteger(localFrame) || localFrame < 0 || !Number.isInteger(fadeFrames) || fadeFrames < 0 || fadeFrames === 1) throw new Error("Invalid Story transition sample");
  return fadeFrames === 0 ? 1 : Math.min(1, localFrame / fadeFrames);
}

/** Same first/last frame sampling convention as the Story zoompan renderer. */
export function storySceneProgress(localFrame: number, frameCount: number): number {
  if (!Number.isInteger(localFrame) || localFrame < 0 || !Number.isInteger(frameCount) || frameCount < 1 || localFrame >= frameCount) throw new Error("Invalid Story camera frame sample");
  return localFrame / Math.max(1, frameCount - 1);
}

/** Resolve timeline time to the allocated scene and local frame. At/after
 * the final boundary, still display the actual last frame, never a new shot. */
export function storyFrameAtTime(clock: StoryTransitionClock, timeMs: number): { frame: number; sceneIndex: number; localFrame: number } {
  if (!Number.isFinite(timeMs)) throw new Error("Invalid Story timeline time");
  const frame = Math.min(clock.totalFrames - 1, Math.max(0, Math.floor(timeMs * clock.fps / 1000 + 1e-8)));
  const sceneIndex = clock.scenes.findIndex((window) => frame >= window.startFrame && frame < window.startFrame + window.frameCount);
  if (sceneIndex < 0) throw new Error("Story timeline has no frame at this time");
  return { frame, sceneIndex, localFrame: frame - clock.scenes[sceneIndex].startFrame };
}
