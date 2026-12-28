// TR01R moving visual overlap. Each outgoing source has real post-roll
// frames; the legacy visual overlap consumes only that post-roll, never
// the measured narration program. Audio and captions remain unchanged.
import { TRANSITION_DURATION_MAX, TRANSITION_DURATION_MIN, TRANSITION_IDS, presetDurationSec, type TransitionStyle } from "./transitions";

export type StoryTransitionKind = TransitionStyle;
export interface StoryTransitionSpec { kind: StoryTransitionKind; durationMs: number }
export interface StorySceneFrames {
  style: TransitionStyle;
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

export function storyTransitionDefaultMs(style:TransitionStyle):number {
  if(!TRANSITION_IDS.has(style))throw new Error("Unsupported Story transition");
  return style==="cut"?0:Math.round(presetDurationSec(style)*1000);
}

export const STORY_CUT: StoryTransitionSpec = Object.freeze({ kind: "cut", durationMs: 0 });

/** Strict validation: never sanitize an unsupported persisted transition to
 * a different effect. Story admits the existing catalog, and preserves the
 * 200–1500ms duration bounds for every real overlap. */
export function validateStoryTransition(spec: StoryTransitionSpec, sceneIndex: number, durationMs: number): void {
  if (spec.kind === "cut") {
    if (spec.durationMs !== 0) throw new Error("Story cut duration must be zero");
    return;
  }
  if (!TRANSITION_IDS.has(spec.kind)) throw new Error("Unsupported Story transition");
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
    const fadeFrames = transition.kind !== "cut" ? Math.round(transition.durationMs * fps / 1000) : 0;
    if (transition.kind !== "cut") {
      const previousStartFrame = Math.round((totalMs - durationMs - durationsMs[i-1]) * fps / 1000);
      const previousFrameCount = startFrame - previousStartFrame;
      const cap = Math.floor(Math.min(previousFrameCount, frameCount) * 0.4);
      if (fadeFrames < 2 || fadeFrames > cap) throw new Error("Story fade must allocate at least two frames and at most 40% of the shorter adjacent scene");
    }
    const window = { style: transition.kind, startFrame, frameCount, fadeFrames, postRollFrames: 0, sourceFrameCount: frameCount };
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

/** Source-independent conservative envelope for the existing FFmpeg
 * fadeblack style (vf_xfade.c FADEBLACK_TRANSITION, phase .2). The filter
 * dips earlier than halfway: progress runs from 1 to 0. Compute the luma
 * of legal white (235) against the filter's zero black, and admit only
 * frames guaranteed below blackdetect's limited-range 0.10 pixel threshold
 * (16 + 0.10 * 219), never the entire overlap. Source-specific darkness
 * beyond this envelope remains unexplained, rather than widening the gate.
 * Formula pinned against real FFmpeg white→white decoded frame samples. */
export function storyIntentionalBlackWindows(clock:StoryTransitionClock): {startFrame:number;endFrame:number}[] {
  const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  const windows:{startFrame:number;endFrame:number}[]=[];
  for(const scene of clock.scenes){
    if(scene.style!=="fadeblack"||scene.fadeFrames<2)continue;
    for(let k=0;k<scene.fadeFrames;k++){
      const p=1-k/scene.fadeFrames;
      const weight=p*smooth(.8,1,p)+(1-p)*(1-smooth(.2,1,p));
      if(235*weight>16+.10*219)continue;
      const frame=scene.startFrame+k,last=windows.at(-1);
      if(last?.endFrame===frame)last.endFrame=frame+1;
      else windows.push({startFrame:frame,endFrame:frame+1});
    }
  }
  return windows;
}
export function storyBlackIntervalIsIntentional(clock:StoryTransitionClock,startFrame:number,endFrame:number):boolean {
  if(!Number.isInteger(startFrame)||!Number.isInteger(endFrame)||startFrame<0||endFrame<=startFrame)return false;
  return storyIntentionalBlackWindows(clock).some(w=>startFrame>=w.startFrame&&endFrame<=w.endFrame);
}
