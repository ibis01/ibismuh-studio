// Convert approved per-sentence 48kHz sample spans to the existing authored
// scene clock. The caller must first verify audio bytes and receipt authority
// through the existing authored narration path. No provider timestamps guessed.
import {classicLocalSentences} from "./native-classic-contract";
import {planGuidedFlow,type GuidedFlowResult,type GuidedFlowSpan} from "./authored-guided-flow-plan";
import type {AuthoredNarrationRow} from "./authored-slides-contract";
import type {AudioReceipt} from "./audio-receipt";
export function compileApprovedGuidedFlow(input:{sceneRef:string;labels:readonly string[];narration:string;durationMs:number;sceneStartMs:number;sentenceOffset:number;row:AuthoredNarrationRow;receipt:AudioReceipt}):GuidedFlowResult{
 const {row,receipt,sceneRef,sceneStartMs,sentenceOffset,durationMs,narration,labels}=input;
 const fail=(reason:string):GuidedFlowResult=>({ok:false,reason});
 const sentences=classicLocalSentences(narration),slot=durationMs*48;
 if(!Number.isSafeInteger(sceneStartMs)||sceneStartMs<0||!Number.isSafeInteger(sentenceOffset)||sentenceOffset<0||receipt.sampleRate!==48000||receipt.channels!==2||row.sceneRef!==sceneRef||row.startSample!==sceneStartMs*48||row.endSample!==row.startSample+slot||row.speechSamples+row.paddedSamples!==slot||!Number.isSafeInteger(row.speechSamples)||row.speechSamples<=0||!Number.isSafeInteger(row.paddedSamples)||row.paddedSamples<0||row.endSample>receipt.durationMs*48||row.sentenceSamples.length!==sentences.length)return fail("Approved scene narration clock differs.");
 let cursor=row.startSample;
 const spans:GuidedFlowSpan[]=[];
 for(const [i,sample] of row.sentenceSamples.entries()){
   if(!Number.isSafeInteger(sample.sampleCount)||sample.sampleCount<1)return fail("Approved sentence sample count is invalid.");
   const startMs=Math.round(cursor/48);cursor+=sample.sampleCount;
   const endMs=Math.round(cursor/48),receiptSpan=receipt.sentenceSpans[sentenceOffset+i];
   if(!receiptSpan||receiptSpan.id!==`sent-${sentenceOffset+i+1}`||receiptSpan.startMs!==startMs||receiptSpan.endMs!==endMs)return fail("Approved sentence receipt differs from measured samples.");
   spans.push({startMs:startMs-sceneStartMs,endMs:endMs-sceneStartMs});
 }
 if(cursor!==row.startSample+row.speechSamples||cursor>row.endSample)return fail("Approved sentence coverage differs.");
 return planGuidedFlow({labels,narration,sentences,spans,durationMs});
}
