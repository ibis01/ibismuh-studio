// MUS04A opted Classic/Narration: no provider planning, exact measured scene
// clock. All historic cloud Classic and Story behavior stays unchanged.
import type { StudioBrief } from "./planner-types";
export const collapseClassic=(s:string)=>s.replace(/\s+/g," ").trim();
export function classicLocalSentences(text:string):string[]{
  const t=collapseClassic(text);
  return t?t.split(/(?<=[.!?…])\s+/).filter(Boolean):[];
}
export function classicLocalScript(brief:StudioBrief):string{
  const script=collapseClassic(brief.script??"");
  const scenes=brief.scenes?.map(s=>collapseClassic(s.narration))??[];
  if(scenes.some(s=>!s))throw Error("Classic local narration requires nonempty authored scenes");
  const authored=scenes.join(" ");
  if(script&&authored&&script!==authored)throw Error("Classic authored scenes must preserve the complete narration script");
  const text=authored||script;
  if(!text||text.length>18000)throw Error("Classic local narration requires an authored script of 1–18000 characters");
  return text;
}
export function assertClassicMeasuredWindows(windows:readonly {startMs:number;endMs:number}[],durationMs:number,minDurationMs=200){
  let cursor=0;
  for(const w of windows){
    if(!Number.isInteger(w.startMs)||!Number.isInteger(w.endMs)||w.startMs!==cursor||w.endMs-w.startMs<minDurationMs)throw Error("Classic local narration clock has a gap, overlap or invalid duration");
    cursor=w.endMs;
  }
  if(!windows.length||cursor!==durationMs)throw Error("Classic local narration clock differs from the measured audio receipt");
}
