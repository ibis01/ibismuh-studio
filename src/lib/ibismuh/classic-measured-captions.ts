// Opted local Classic only. Reuse Story's lossless readable chunks, but bind
// the sentence-derived cue clock to Classic's literal authored measured PCM
// receipt and legacy independently rounded scene frames. Browser safe.
import type { CameraPose } from "./planner-types";
import type { AudioReceipt } from "./audio-receipt";
import { assertClassicMeasuredWindows, classicLocalSentences } from "./native-classic-contract";
import { storyCaptionWindows } from "./kenburns-quality";
import { validatedStoryCaptionCues, type StoryCaptionCue } from "./story-caption-style";

export const CLASSIC_MEASURED_CAPTION_CONTRACT="classic-measured-captions-v1" as const;
export const CLASSIC_MEASURED_CAPTION_TIMING="sentence-timestamps/proportional-words" as const;
type CaptionScene={id:string;narration:string;camera?:CameraPose|null;storyBoundary?:unknown;storyMotion?:unknown};
type CaptionBeat={id:string;sceneRef?:string;narrationWindow:{startMs:number;endMs:number}};
export type CaptionOpLike={op:string;startMs:number;endMs:number;sceneRef?:string;beatId?:string;role?:string;params?:Record<string,unknown>};
export interface ClassicMeasuredCue extends StoryCaptionCue {
  sceneRef:string;
  contract:typeof CLASSIC_MEASURED_CAPTION_CONTRACT;
  timingSource:typeof CLASSIC_MEASURED_CAPTION_TIMING;
}
export function hasClassicMeasuredCaptionContract(ops:readonly CaptionOpLike[]):boolean{
  return ops.some(op=>op.op==="caption"&&op.params?.contract===CLASSIC_MEASURED_CAPTION_CONTRACT);
}
function requireClassicReceipt(receipt:AudioReceipt|null|undefined):AudioReceipt{
  if(!receipt||!["piper-local","kokoro-local"].includes(receipt.provider??"")||
    !/^[a-f0-9]{64}$/.test(receipt.sourceHash)||!/^[a-f0-9]{64}$/.test(receipt.narrationTextHash??"")||
    receipt.channels!==1||receipt.sampleRate!==(receipt.provider==="piper-local"?22050:24000))
    throw Error("Classic measured captions require the current verified local narration receipt");
  assertClassicMeasuredWindows(receipt.sentenceSpans,receipt.durationMs,1);
  return receipt;
}
export function compileClassicMeasuredCaptions(scenes:readonly CaptionScene[],beats:readonly CaptionBeat[],rawReceipt:AudioReceipt|null|undefined):ClassicMeasuredCue[]{
  const receipt=requireClassicReceipt(rawReceipt);
  if(!scenes.length||scenes.length!==beats.length||new Set(scenes.map(s=>s.id)).size!==scenes.length)
    throw Error("Classic measured caption scene coverage differs from the plan");
  assertClassicMeasuredWindows(beats.map(b=>b.narrationWindow),receipt.durationMs);
  let cursor=0;
  const result:ClassicMeasuredCue[]=[];
  for(const [i,scene] of scenes.entries()){
    const beat=beats[i],sentences=classicLocalSentences(scene.narration);
    if((beat.sceneRef??beat.id)!==scene.id||!sentences.length||cursor+sentences.length>receipt.sentenceSpans.length)
      throw Error("Classic measured caption scene/sentence identity mismatch");
    const spans=receipt.sentenceSpans.slice(cursor,cursor+sentences.length);cursor+=sentences.length;
    if(spans[0].startMs!==beat.narrationWindow.startMs||spans[spans.length-1].endMs!==beat.narrationWindow.endMs)
      throw Error("Classic caption sentence windows differ from measured scene");
    // Current local CPU models don't supply word-level timestamps. Every cue
    // belongs to exactly one measured sentence, apportioned by its word count.
    for(const [j,sentence] of sentences.entries()){
      for(const cue of storyCaptionWindows(sentence,spans[j].startMs,spans[j].endMs)){
        if(!cue.text.trim()||cue.endMs<=cue.startMs)throw Error("Classic measured caption is too dense for its sentence clock");
        result.push({...cue,sceneRef:scene.id,contract:CLASSIC_MEASURED_CAPTION_CONTRACT,timingSource:CLASSIC_MEASURED_CAPTION_TIMING});
      }
    }
  }
  if(cursor!==receipt.sentenceSpans.length)throw Error("Classic measured caption sentence coverage incomplete");
  assertClassicMeasuredWindows(result,receipt.durationMs,1);
  return result;
}
/** Keep the exact existing Classic per-scene rounding, not Story's
 * cumulative-motion/transition clock. Only the caption overlay is new. */
export function classicCaptionProgramFrames(beats:readonly CaptionBeat[],fps:number):number{
  if(!Number.isInteger(fps)||fps<=0||!beats.length)throw Error("Classic caption program frame clock invalid");
  const windows=beats.map(b=>b.narrationWindow);
  assertClassicMeasuredWindows(windows,windows[windows.length-1].endMs);
  const frames=windows.reduce((sum,w)=>sum+Math.max(1,Math.round(((w.endMs-w.startMs)/1000)*fps)),0);
  if(!Number.isSafeInteger(frames)||frames<=0)throw Error("Classic caption program frame count invalid");
  return frames;
}
export function classicCaptionFrameInterval(cue:StoryCaptionCue,fps:number,totalFrames:number):{startFrame:number;endFrame:number}{
  if(!Number.isInteger(fps)||fps<=0||!Number.isSafeInteger(totalFrames)||totalFrames<1||!Number.isInteger(cue.startMs)||!Number.isInteger(cue.endMs)||cue.startMs<0||cue.endMs<=cue.startMs)
    throw Error("Classic measured caption frame window invalid");
  return {startFrame:Math.min(totalFrames,Math.round(cue.startMs*fps/1000)),endFrame:Math.min(totalFrames,Math.round(cue.endMs*fps/1000))};
}
export function validateClassicMeasuredCaptionCues(ops:readonly CaptionOpLike[],scenes:readonly CaptionScene[],beats:readonly CaptionBeat[],receipt:AudioReceipt|null|undefined,fps:number):ClassicMeasuredCue[]{
  if(!hasClassicMeasuredCaptionContract(ops))throw Error("Compile the Classic plan to enable full measured captions; reapprove visual and music inputs");
  // Native Classic still-camera rendering emits the exact independent frame
  // allocation. Historical null-camera paths use -t rounding instead and
  // stay clean-only; never invent a new camera or change its clean bytes.
  for(const scene of scenes){
    const camera=scene.camera;
    if(scene.storyBoundary!==undefined||scene.storyMotion!==undefined||!camera||!["linear","smooth"].includes(camera.easing)||[camera.start,camera.end].some(rect=>!rect||![rect.x,rect.y,rect.w,rect.h].every(Number.isFinite)||rect.x<0||rect.y<0||rect.w<=0||rect.h<=0||rect.x+rect.w>1+1e-8||rect.y+rect.h>1+1e-8))
      throw Error("Classic measured captions require the existing valid still camera pose");
  }
  const expected=compileClassicMeasuredCaptions(scenes,beats,receipt);
  const actual=ops.filter(op=>op.op==="caption").slice().sort((a,b)=>a.startMs-b.startMs);
  if(actual.length!==expected.length)throw Error("Classic measured caption count mismatch");
  for(const [i,c] of expected.entries()){
    const op=actual[i];
    if(op.sceneRef!==c.sceneRef||op.beatId!==c.sceneRef||op.role!=="caption"||op.startMs!==c.startMs||op.endMs!==c.endMs||
       op.params?.text!==c.text||op.params?.contract!==c.contract||op.params?.timingSource!==c.timingSource)
      throw Error("Classic measured caption contract differs from exact narration");
  }
  const duration=receipt?.durationMs??0;
  validatedStoryCaptionCues(actual,scenes.map(s=>s.narration).join(" "),duration);
  const totalFrames=classicCaptionProgramFrames(beats,fps);
  for(const cue of expected){
    const {startFrame,endFrame}=classicCaptionFrameInterval(cue,fps,totalFrames);
    if(endFrame<=startFrame)throw Error("Classic measured caption is shorter than a visible program frame");
  }
  return expected;
}
export function classicMeasuredCaptionReady(ops:readonly CaptionOpLike[],scenes:readonly CaptionScene[],beats:readonly CaptionBeat[],receipt:AudioReceipt|null|undefined,fps:number):boolean{
  try{validateClassicMeasuredCaptionCues(ops,scenes,beats,receipt,fps);return true;}catch{return false;}
}
/** Exact half-open global cue interval used by the actual final overlay. */
export function classicCaptionFrameAt<T extends StoryCaptionCue>(cues:readonly T[],tMs:number,fps:number,totalFrames:number):T|undefined{
  if(!Number.isFinite(tMs)||tMs<0)return undefined;
  const frame=Math.floor(tMs*fps/1000);
  if(frame>=totalFrames)return undefined;
  return cues.find(c=>{const {startFrame,endFrame}=classicCaptionFrameInterval(c,fps,totalFrames);return frame>=startFrame&&frame<endFrame;});
}
export function classicCaptionRunCues(cues:readonly StoryCaptionCue[],startFrame:number,frameCount:number,fps:number,totalFrames:number):StoryCaptionCue[]{
  if(!Number.isInteger(startFrame)||startFrame<0||!Number.isInteger(frameCount)||frameCount<=0||startFrame+frameCount>totalFrames)
    throw Error("Classic caption segment frame range invalid");
  return cues.flatMap(c=>{
    const w=classicCaptionFrameInterval(c,fps,totalFrames);
    const start=Math.max(startFrame,w.startFrame),end=Math.min(startFrame+frameCount,w.endFrame);
    return end>start?[{text:c.text,startMs:(start-startFrame)*1000/fps,endMs:(end-startFrame)*1000/fps}]:[];
  });
}

/** A ready scored-caption artifact is never a reusable QC report for a new
 * clean or burned Classic delivery. Keep the original clean→clean cache law. */
export function classicCaptionQcMustRecheck(currentMode:string,priorMode:string|null|undefined):boolean {
  return currentMode==="burned"||priorMode==="burned";
}
