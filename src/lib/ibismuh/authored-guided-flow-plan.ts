// Source-bound native Slides guided process recipe.
// An explicit guided process uses one source-confirmed narration sentence
// per step, with measured sentence boundaries. It NEVER guesses word times.
export const GUIDED_FLOW_PROFILE = "guided-flow-v1" as const;
export const FLOW_MIN_FOCUS_MS = 1200;
export interface GuidedFlowSpan {startMs:number;endMs:number;}
export interface GuidedFlowBeat extends GuidedFlowSpan {label:string;sentence:string;}
export interface GuidedFlowPlan {durationMs:number;beats:GuidedFlowBeat[];}
export interface GuidedFlowFrame {states:("upcoming"|"active"|"complete")[];activeIndex:number|null;}
export type GuidedFlowResult={ok:true;plan:GuidedFlowPlan}|{ok:false;reason:string};
const words=(text:string)=>text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const normalize=(t:string)=>words(t).join(" ");
function countMatches(sentence:string,label:string):number{
 const hay=words(sentence),needle=words(label);if(!needle.length||needle.length>hay.length)return 0;
 let matches=0;
 for(let i=0;i<=hay.length-needle.length;i++)if(needle.every((w,j)=>hay[i+j]===w))matches++;
 return matches;
}
/** Caller must pass the canonical source sentence split plus its actual measured
 * millisecond spans on the scene-local clock. Validate source order and exact
 * words before granting any timing plan. A mismatched editor needs to revise,
 * not an automatic guess. */
export function planGuidedFlow(input:{labels:readonly string[];narration:string;sentences:readonly string[];spans:readonly GuidedFlowSpan[];durationMs:number}):GuidedFlowResult{
 const {labels,narration,sentences,spans,durationMs}=input;
 const fail=(reason:string):GuidedFlowResult=>({ok:false,reason});
 if(!Number.isSafeInteger(durationMs)||durationMs<6000||durationMs>12000||labels.length<2||labels.length>4||sentences.length!==labels.length||spans.length!==labels.length)return fail("Use two to four steps and one measured source sentence per step.");
 if(sentences.join(" ").trim().replace(/\s+/g," ")!==narration.trim().replace(/\s+/g," ")||!normalize(narration))return fail("Narration source and sentence split differ.");
 if(labels.some(l=>!l.trim()||l.trim().length>32)||new Set(labels.map(normalize)).size!==labels.length)return fail("Use distinct concise process labels.");
 const beats:GuidedFlowBeat[]=[];let previousEnd=0;
 for(const [i,label] of labels.entries()){
  const s=spans[i],sentence=sentences[i];
  if(countMatches(sentence,label)!==1)return fail(`Step ${i+1} is not uniquely stated in its corresponding narration sentence. Revise the sequence or spoken text.`);
  if(labels.some((other,j)=>i!==j&&countMatches(sentence,other)>0))return fail(`Step ${i+1} mentions another step label. Clarify the spoken sequence.`);
  if(!s||!Number.isSafeInteger(s.startMs)||!Number.isSafeInteger(s.endMs)||s.startMs!==previousEnd||s.endMs-s.startMs<FLOW_MIN_FOCUS_MS||s.endMs>durationMs)return fail("Measured step timing is incomplete or too short. Revise or retime the narration.");
  beats.push({label:label.trim(),sentence,...s});previousEnd=s.endMs;
 }
 return {ok:true,plan:{durationMs,beats}};
}
export function guidedFlowFrameAt(plan:GuidedFlowPlan,tMs:number):GuidedFlowFrame{
 if(!Number.isFinite(tMs)||tMs<0||tMs>plan.durationMs)throw Error("Invalid guided-flow clock");
 const activeIndex=plan.beats.findIndex(b=>tMs>=b.startMs&&tMs<b.endMs);
 return {activeIndex:activeIndex<0?null:activeIndex,states:plan.beats.map(b=>tMs>=b.endMs?"complete":tMs>=b.startMs?"active":"upcoming")};
}
