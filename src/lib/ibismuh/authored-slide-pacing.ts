// Editorial review only. Measured local speech determines a proposed shorter
// scene clock; the original deck and take are never changed or approved here.
import {authoredDurationProfile,shortDurationEligible,SHORT_NARRATED_DURATION_PROFILE,type AuthoredDurationProfile,type AuthoredNarratedDeck,type AuthoredSlidesNarrationState} from "./authored-slides-contract";
import {sequenceLimits} from "./authored-slide-sequence";
import {classicLocalSentences} from "./native-classic-contract";
type Take=NonNullable<AuthoredSlidesNarrationState["narration"]>;
export interface MeasuredPacingProposal {
 durationProfile?:AuthoredDurationProfile;
 deckFingerprint:string; narrationFingerprint:string; originalMs:number; proposedMs:number;
 speechSamples:number; originalPaddingSamples:number; proposedPaddingSamples:number;
 rows:{sceneRef:string;originalMs:number;proposedMs:number;speechSamples:number}[];
}
const hash=/^[0-9a-f]{64}$/;
export function proposeMeasuredPacing(deck:AuthoredNarratedDeck,take:Take,videoId:string,allowShort=false):MeasuredPacingProposal|null {
 // Music has independent approval/clock. Leave that workflow alone.
 if(deck.version===6||take.voice!==deck.voice||!hash.test(deck.fingerprint)||!hash.test(take.fingerprint)||
    take.audioUrl!==`/api/videos/${videoId}/authored-slides/narration/audio`||
    !take.receipt||take.receipt.sampleRate!==48000||take.receipt.channels!==2||!hash.test(take.receipt.sourceHash))return null;
 const existingShort=!!authoredDurationProfile(deck);
 if((allowShort||existingShort)&&!shortDurationEligible(deck))return null;
 const short=allowShort||existingShort;
 const limits=sequenceLimits(true,short);
 if(deck.rows.length<limits.minRows||deck.rows.length>limits.maxRows||!Array.isArray(take.rows)||take.rows.length!==deck.rows.length)return null;
 let cursor=0,speechSamples=0;
 const rows:MeasuredPacingProposal["rows"]=[];
 for(const [i,scene] of deck.rows.entries()){
   const row=take.rows[i],slot=scene.durationMs*48;
   if(scene.sceneRef!==`s${i+1}`||!Number.isSafeInteger(scene.durationMs)||scene.durationMs%1000||
      scene.durationMs<limits.minSlideMs||scene.durationMs>limits.maxSlideMs||
      !row||row.sceneRef!==scene.sceneRef||row.startSample!==cursor||row.endSample!==cursor+slot||
      !Number.isSafeInteger(row.speechSamples)||row.speechSamples<=0||
      !Number.isSafeInteger(row.paddedSamples)||row.paddedSamples<0||row.speechSamples+row.paddedSamples!==slot||
      !Array.isArray(row.sentenceSamples)||row.sentenceSamples.length!==classicLocalSentences(scene.narration).length||
      row.sentenceSamples.some(s=>!Number.isSafeInteger(s.sampleCount)||s.sampleCount<=0||!Number.isSafeInteger(s.sourceSamples)||s.sourceSamples<=0)||
      row.sentenceSamples.reduce((sum,s)=>sum+s.sampleCount,0)!==row.speechSamples)return null;
   // Keep the original speech samples, a 350ms editorial hold when possible,
   // and 6s minimum. Never lengthen a creator's existing scene.
   const holdSamples=16800;
   const proposedMs=Math.min(scene.durationMs,Math.max(limits.minSlideMs,Math.ceil((row.speechSamples+holdSamples)/48000)*1000));
   rows.push({sceneRef:scene.sceneRef,originalMs:scene.durationMs,proposedMs,speechSamples:row.speechSamples});
   cursor+=slot;speechSamples+=row.speechSamples;
 }
 const originalMs=cursor/48;
 if(originalMs!==take.receipt.durationMs||originalMs<limits.minMs||originalMs>limits.maxMs)return null;
 let proposedMs=rows.reduce((sum,r)=>sum+r.proposedMs,0);
 // The native narrated deck still requires 60s. Allocate only necessary
 // residual holds to the least padded eligible scenes, never lengthening
 // past their saved duration. Stable ties preserve source order.
 while(proposedMs<limits.minMs){
   const choices=rows.filter(r=>r.proposedMs<r.originalMs).sort((a,b)=>(a.proposedMs*48-a.speechSamples)-(b.proposedMs*48-b.speechSamples));
   if(!choices.length)return null;
   choices[0].proposedMs+=1000;proposedMs+=1000;
 }
 if(proposedMs>=originalMs)return null;
 return {...(short?{durationProfile:SHORT_NARRATED_DURATION_PROFILE}:{}),deckFingerprint:deck.fingerprint,narrationFingerprint:take.fingerprint,originalMs,proposedMs,speechSamples,
  originalPaddingSamples:cursor-speechSamples,proposedPaddingSamples:proposedMs*48-speechSamples,rows};
}
