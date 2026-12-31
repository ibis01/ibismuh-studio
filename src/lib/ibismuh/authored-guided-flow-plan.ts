// Source-bound native Slides guided process recipe.
// An explicit guided process uses one source-confirmed narration sentence
// per step, with measured sentence boundaries. It NEVER guesses word times.
import {classicLocalSentences} from "./native-classic-contract";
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
/** Lexical source preflight for creator-facing review before any synthesis.
 * No timestamps, sentence duration guesses, or permission to render. */
export function inspectGuidedFlowSource(input:{labels:readonly string[];narration:string;sentences:readonly string[];durationMs:number}):{ok:true}|{ok:false;reason:string}{
 const {labels,narration,sentences,durationMs}=input;
 const fail=(reason:string)=>({ok:false as const,reason});
 if(!Number.isSafeInteger(durationMs)||durationMs<6000||durationMs>12000||labels.length<2||labels.length>4||sentences.length!==labels.length)return fail("Use two to four steps and one source sentence per step.");
 if(sentences.join(" ").trim().replace(/\s+/g," ")!==narration.trim().replace(/\s+/g," ")||!normalize(narration))return fail("Narration source and sentence split differ.");
 if(labels.some(l=>!l.trim()||l.trim().length>32)||new Set(labels.map(normalize)).size!==labels.length)return fail("Use distinct concise process labels.");
 for(const [i,label] of labels.entries()){
  const sentence=sentences[i];
  if(countMatches(sentence,label)!==1)return fail(`Step ${i+1} is not uniquely stated in its corresponding narration sentence. Revise the sequence or spoken text.`);
  if(labels.some((other,j)=>i!==j&&countMatches(sentence,other)>0))return fail(`Step ${i+1} mentions another step label. Clarify the spoken sequence.`);
 }
 return {ok:true};
}
/** Conservative authoring suggestion: only offer a sequence when the source
 * itself explicitly marks the ordering. Preserve literal words, require a
 * short complete phrase, and never infer chronology from arbitrary sentences. */
export function suggestExplicitGuidedSteps(narration:string,durationMs:number):string[]|null{
 const sentences=classicLocalSentences(narration);
 if(sentences.length<2||sentences.length>4)return null;
 const labels=sentences.map((sentence,index)=>{
  const marker=index===0?/^first[,.:]\s+/i:index===sentences.length-1?/^(?:finally|lastly|next|then)[,.:]\s+/i:/^(?:next|then)[,.:]\s+/i;
  if(!marker.test(sentence))return "";
  const label=sentence.replace(marker,"").replace(/[.!?…]+$/u,"").trim();
  return label;
 });
 return inspectGuidedFlowSource({labels,narration,sentences,durationMs}).ok?labels:null;
}
/** Caller must pass the canonical source sentence split plus its actual measured
 * millisecond spans on the scene-local clock. A mismatched editor needs to
 * revise, not an automatic guess. */
export function planGuidedFlow(input:{labels:readonly string[];narration:string;sentences:readonly string[];spans:readonly GuidedFlowSpan[];durationMs:number}):GuidedFlowResult{
 const {labels,sentences,spans,durationMs}=input;
 const fail=(reason:string):GuidedFlowResult=>({ok:false,reason});
 const source=inspectGuidedFlowSource(input);if(!source.ok)return source;
 if(spans.length!==labels.length)return fail("Use one measured source sentence per step.");
 const beats:GuidedFlowBeat[]=[];let previousEnd=0;
 for(const [i,label] of labels.entries()){
  const s=spans[i],sentence=sentences[i];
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
