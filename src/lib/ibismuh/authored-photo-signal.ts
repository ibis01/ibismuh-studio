// A single source-reviewed visual cue. No semantic detection, automatic
// coordinates, word timing, asset replacement or authoring permission.
import {classicLocalSentences} from "./native-classic-contract";
import type {AuthoredNarrationRow} from "./authored-slides-contract";
import type {AudioReceipt} from "./audio-receipt";

export const PHOTO_SIGNAL_RECIPE="photo-signal-v1" as const;
export interface PhotoSignalSelection {
  assetSha256:string;
  label:string;
  sentenceIndex:number;
  // Integer thousandths of the decoded, oriented ORIGINAL bitmap.
  region:{x:number;y:number;width:number;height:number};
}
export interface PhotoSignalPlan extends PhotoSignalSelection {
  recipe:typeof PHOTO_SIGNAL_RECIPE;
  sourceSha256:string;
  sentence:string;
  durationMs:number;
  startMs:number;
  endMs:number;
}
type Result={ok:true;plan:PhotoSignalPlan}|{ok:false;reason:string};
const hex=/^[a-f0-9]{64}$/;
const words=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const occurrences=(sentence:string,label:string)=>{
  const hay=words(sentence),needle=words(label);
  return needle.length?hay.filter((_,i)=>needle.every((w,j)=>hay[i+j]===w)).length:0;
};
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validPhotoSignalSelection(raw:unknown):raw is PhotoSignalSelection {
 if(!exact(raw,["assetSha256","label","sentenceIndex","region"]))return false;
 const {assetSha256,label,sentenceIndex,region}=raw;
 if(typeof assetSha256!=="string"||!hex.test(assetSha256)||typeof label!=="string"||label!==label.trim()||label.length<2||label.length>24||!words(label).length||! /^[\p{L}\p{N} -]+$/u.test(label)||!Number.isSafeInteger(sentenceIndex)||Number(sentenceIndex)<0||!exact(region,["x","y","width","height"]))return false;
 const {x,y,width,height}=region;
 if(![x,y,width,height].every(Number.isSafeInteger))return false;
 // Leave real outline clearance inside the raster; avoid whole-photo
 // or tiny unreadable attention targets. Do not substitute a center box.
 return Number(x)>=30&&Number(y)>=30&&Number(width)>=100&&Number(height)>=100&&Number(width)<=700&&Number(height)<=700&&Number(x)+Number(width)<=970&&Number(y)+Number(height)<=970;
}
/** Exact lexical source check independent of synthesis or an image guess. */
export function inspectPhotoSignalSource(selection:PhotoSignalSelection,actualAssetSha256:string,narration:string):{ok:true;sentence:string}|{ok:false;reason:string}{
 if(!validPhotoSignalSelection(selection)||selection.assetSha256!==actualAssetSha256)return {ok:false,reason:"Review the exact source image and annotation again."};
 const sentences=classicLocalSentences(narration),sentence=sentences[selection.sentenceIndex];
 if(!sentence||occurrences(sentence,selection.label)!==1||sentences.some((s,i)=>i!==selection.sentenceIndex&&occurrences(s,selection.label)>0))return {ok:false,reason:"The label must occur exactly once in its selected source sentence."};
 return {ok:true,sentence};
}
/** Caller has independently verified exact image bytes and approved WAV;
 * this binds the creator's region and literal spoken label to that clock. */
export function compileApprovedPhotoSignal(input:{selection:PhotoSignalSelection;actualAssetSha256:string;sceneRef:string;narration:string;durationMs:number;sceneStartMs:number;sentenceOffset:number;row:AuthoredNarrationRow;receipt:AudioReceipt}):Result {
 const {selection,actualAssetSha256,sceneRef,narration,durationMs,sceneStartMs,sentenceOffset,row,receipt}=input;
 const fail=(reason:string):Result=>({ok:false,reason});
 const inspected=inspectPhotoSignalSource(selection,actualAssetSha256,narration);if(!inspected.ok)return inspected;
 const sentences=classicLocalSentences(narration),sentence=inspected.sentence;
 const slot=durationMs*48;
 if(!Number.isSafeInteger(durationMs)||durationMs<6000||durationMs>12000||durationMs%1000||!Number.isSafeInteger(sceneStartMs)||sceneStartMs<0||!Number.isSafeInteger(sentenceOffset)||sentenceOffset<0||receipt.sampleRate!==48000||receipt.channels!==2||!hex.test(receipt.sourceHash)||row.sceneRef!==sceneRef||row.startSample!==sceneStartMs*48||row.endSample!==row.startSample+slot||!Number.isSafeInteger(row.speechSamples)||row.speechSamples<=0||!Number.isSafeInteger(row.paddedSamples)||row.paddedSamples<0||row.speechSamples+row.paddedSamples!==slot||row.endSample>receipt.durationMs*48||row.sentenceSamples.length!==sentences.length)return fail("Approved scene narration clock differs.");
 let cursor=row.startSample,startMs=0,endMs=0;
 for(const [i,part] of row.sentenceSamples.entries()){
   if(!Number.isSafeInteger(part.sampleCount)||part.sampleCount<1)return fail("Invalid measured sentence sample count.");
   const start=Math.round(cursor/48);cursor+=part.sampleCount;const end=Math.round(cursor/48),span=receipt.sentenceSpans[sentenceOffset+i];
   if(!span||span.id!==`sent-${sentenceOffset+i+1}`||span.startMs!==start||span.endMs!==end||end<=start)return fail("Approved receipt differs from measured samples.");
   if(i===selection.sentenceIndex){startMs=start-sceneStartMs;endMs=end-sceneStartMs;}
 }
 if(cursor!==row.startSample+row.speechSamples||cursor>row.endSample||endMs-startMs<1200||endMs>durationMs)return fail("Measured annotation focus is too short or outside the scene.");
 return {ok:true,plan:{recipe:PHOTO_SIGNAL_RECIPE,...selection,region:{...selection.region},sourceSha256:receipt.sourceHash,sentence,durationMs,startMs,endMs}};
}
export function assertPhotoSignalPlan(plan:PhotoSignalPlan,assetSha256:string,durationMs:number):void {
 if(!exact(plan,["recipe","assetSha256","label","sentenceIndex","region","sourceSha256","sentence","durationMs","startMs","endMs"])||plan.recipe!==PHOTO_SIGNAL_RECIPE||!validPhotoSignalSelection({assetSha256:plan.assetSha256,label:plan.label,sentenceIndex:plan.sentenceIndex,region:plan.region})||plan.assetSha256!==assetSha256||!hex.test(plan.sourceSha256)||typeof plan.sentence!=="string"||plan.sentence.length>250||occurrences(plan.sentence,plan.label)!==1||plan.durationMs!==durationMs||!Number.isSafeInteger(durationMs)||durationMs<6000||durationMs>12000||durationMs%1000||!Number.isSafeInteger(plan.startMs)||!Number.isSafeInteger(plan.endMs)||plan.startMs<0||plan.endMs-plan.startMs<1200||plan.endMs>durationMs)throw Error("Invalid source-bound photo signal plan");
}
export function photoSignalActive(plan:PhotoSignalPlan,timeMs:number):boolean {
 if(!Number.isFinite(timeMs)||timeMs<0||timeMs>plan.durationMs)throw Error("Invalid photo signal clock");
 return timeMs>=plan.startMs&&timeMs<plan.endMs;
}
