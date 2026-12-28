// Immutable plan-envelope camera binding for the optional Story Smart Motion path.
import type { LaneScene } from "./planner-types";
import type { TimelineOp } from "./timeline-ops";
import { canonicalStringify } from "./canonical-json";
import { storyFrameMs, type storyBoundaryClock } from "./story-boundary";
import { validateStoryMotionBinding, type StoryMotionBinding } from "./story-motion-binding";
type Clock=NonNullable<ReturnType<typeof storyBoundaryClock>>;
export function storyMotionCameraParams(binding:StoryMotionBinding,startFrame:number):Record<string,string|number>{
  return {contract:"story-motion-v1",motion:canonicalStringify(binding),startFrame,programFrameCount:binding.programFrameCount,sourceFrameCount:binding.sourceFrameCount};
}
export function assertStoryMotionClock(scenes:readonly LaneScene[],clock:Clock,receiptHash:string,width:number,height:number):void{
  for(const [i,s] of scenes.entries()){
    const motion=s.storyMotion;
    if(!motion)continue;
    validateStoryMotionBinding(motion);
    const frame=clock.clock.scenes[i];
    const [w,h]=motion.aspect.split(":").map(Number);
    if(motion.sceneRef!==s.id||motion.receiptHash!==receiptHash||motion.fps!==clock.clock.fps||w*height!==h*width||
      motion.programFrameCount!==frame.frameCount||motion.sourceFrameCount!==frame.sourceFrameCount)
      throw Error("Story motion source clock or measured receipt changed; reset or explicitly reauthor movement");
  }
}
export function assertStoryMotionTimeline(scenes:readonly LaneScene[],ops:readonly TimelineOp[],clock:Clock):void{
  const authored=scenes.filter(s=>s.storyMotion!==undefined);
  const bound=ops.filter(o=>o.op==="cameraMove"&&o.params?.contract==="story-motion-v1");
  if(bound.length!==authored.length||authored.some(s=>{
    const i=scenes.indexOf(s),f=clock.clock.scenes[i],m=s.storyMotion;
    const all=ops.filter(o=>o.op==="cameraMove"&&o.sceneRef===s.id);
    if(!m||all.length!==1)return true;
    const o=all[0];
    return canonicalStringify(o.params)!==canonicalStringify(storyMotionCameraParams(m,f.startFrame))||
      o.startMs!==storyFrameMs(f.startFrame,clock.clock.fps)||o.endMs!==storyFrameMs(f.startFrame+f.frameCount,clock.clock.fps);
  }))throw Error("Story motion camera timeline differs from authored binding");
}
