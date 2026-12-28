// Versioned, explicit Story-only visual boundary contract. Legacy planner
// transitionIn is not executable in this lane. No audio/beat/caption edits.
import type { LaneScene } from "./planner-types";
import type { PlanBeat } from "./plan-envelope";
import type { TimelineOp } from "./timeline-ops";
import { allocateStoryTransitionFrames, type StoryTransitionSpec } from "./story-transition-clock";
import { TRANSITION_IDS, type TransitionStyle } from "./transitions";
export function isStoryTransitionStyle(value: unknown): value is TransitionStyle {
  return typeof value === "string" && TRANSITION_IDS.has(value as TransitionStyle);
}
export interface StoryBoundary {
  version: 1 | 2; // v1 retained only for explicit visible reauthoring
  style: TransitionStyle;
  requestedMs: number;
  fromSceneRef: string;
  toSceneRef: string;
}
export function storyBoundaryClock(scenes: readonly LaneScene[], beats: readonly PlanBeat[], receiptDurationMs: number | null, fps: number, forceExplicit=false) {
  if (!forceExplicit && !scenes.some(s => s.storyBoundary !== undefined || s.storyMotion !== undefined)) return null;
  if (receiptDurationMs === null || !Number.isSafeInteger(receiptDurationMs) || receiptDurationMs <= 0 || scenes.length !== beats.length) throw Error("Story boundary requires measured narration and ordered beats");
  const incoming: (StoryTransitionSpec | undefined)[] = scenes.map((s,i) => {
    const b = s.storyBoundary;
    if (b === undefined) return undefined;
    if (b?.version === 1) throw Error("Obsolete Story v1 transitions require explicit reauthoring before rendering");
    if (!b || b.version !== 2 || i === 0 || b.fromSceneRef !== scenes[i-1].id || b.toSceneRef !== s.id ||
      !isStoryTransitionStyle(b.style) || !Number.isSafeInteger(b.requestedMs))
      throw Error("invalid or nonadjacent Story boundary");
    return { kind: b.style, durationMs: b.requestedMs };
  });
  const durations = beats.map((b,i) => {
    if (b.sceneRef !== scenes[i].id || !Number.isSafeInteger(b.narrationWindow.startMs) || !Number.isSafeInteger(b.narrationWindow.endMs) ||
      b.narrationWindow.startMs < 0 || b.narrationWindow.endMs <= b.narrationWindow.startMs ||
      b.narrationWindow.endMs > receiptDurationMs ||
      (i > 0 && b.narrationWindow.startMs < beats[i-1].narrationWindow.endMs))
      throw Error("Story boundary requires valid ordered measured beat windows");
    const start = i === 0 ? 0 : b.narrationWindow.startMs;
    const end = i+1 === beats.length ? receiptDurationMs : beats[i+1].narrationWindow.startMs;
    return end-start;
  });
  return { durations, incoming, clock: allocateStoryTransitionFrames(durations, fps, incoming) };
}

/** The envelope serializes noninteger numbers to six decimal places; the
 * integer frame is authoritative, and both ends share the persisted form. */
export function storyFrameMs(frame:number,fps:number):number {
  // Same six-decimal canonical numeric representation, browser-safe (no Node crypto import).
  if (!Number.isSafeInteger(frame)||frame<0||!Number.isInteger(fps)||fps<=0)throw Error("invalid Story frame time");
  return Number((frame*1000/fps).toFixed(6));
}
export function assertStoryBoundaryTimeline(scenes:readonly LaneScene[], ops:readonly TimelineOp[], boundary:NonNullable<ReturnType<typeof storyBoundaryClock>>):void {
  const authored=scenes.filter(s=>s.storyBoundary!==undefined);
  const transitions=ops.filter(o=>o.op==="transition");
  if(transitions.length!==authored.length||transitions.some(o=>o.params?.contract!=="story-boundary-v2")||
    authored.some(s=>{const b=s.storyBoundary;if(!b)return true;const i=scenes.indexOf(s);const f=boundary.clock.scenes[i];const previous=boundary.clock.scenes[i-1];const o=transitions.find(o=>o.sceneRef===s.id);
      return !o||o.params?.fromSceneRef!==b.fromSceneRef||o.params?.toSceneRef!==b.toSceneRef||o.params?.style!==b.style||o.params?.requestedMs!==b.requestedMs||o.params?.startFrame!==f.startFrame||o.params?.effectiveFrames!==f.fadeFrames||o.params?.outgoingPostRollFrames!==previous.postRollFrames||o.params?.outgoingSourceFrames!==previous.sourceFrameCount||o.params?.incomingSourceFrames!==f.sourceFrameCount||o.startMs!==storyFrameMs(f.startFrame,boundary.clock.fps)||o.endMs!==storyFrameMs(f.startFrame+f.fadeFrames,boundary.clock.fps)||o.params?.durationMs!==storyFrameMs(f.fadeFrames,boundary.clock.fps);
    }))throw Error("Story boundary timeline binding differs from authored contract");
}
