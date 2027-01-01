// SL01E2: one deterministic measured caption authority for authored V5.
// No ASR/word timestamp claim: split exact sentence text proportionally to
// its actual converted sample span; the deliberate slot padding stays blank.
import { createHash } from "node:crypto";
import { storyCaptionWindows } from "./kenburns-quality";
import { balancedMeasuredCaptionWindows,BALANCED_CAPTION_PROFILE } from "./balanced-approved-caption-windows";
import { classicLocalSentences } from "./native-classic-contract";
import { validatedStoryCaptionCues } from "./story-caption-style";
import { canonicalStringify } from "./canonical";
import type { AuthoredNarrationRow,AuthoredSlideCaptionCue,AuthoredCaptionedDeck } from "./authored-slides-contract";
import type { AudioReceipt } from "./audio-receipt";
import { refuse } from "./authored-slides-source";
export const AUTHORED_CAPTION_CONTRACT="authored-slide-captions-v5" as const;
export const AUTHORED_CAPTION_TIMING="sentence-timestamps/proportional-words" as const;
export function compileAuthoredSlideCaptions(deck:AuthoredCaptionedDeck,rows:readonly AuthoredNarrationRow[],receipt:AudioReceipt){
 const result:AuthoredSlideCaptionCue[]=[];let cursor=0,sentenceIndex=0;
 if(rows.length!==deck.rows.length||receipt.sampleRate!==48000||receipt.channels!==2)return refuse("Measured caption source is invalid",409);
 for(const [i,scene] of deck.rows.entries()){
   const r=rows[i],sentences=classicLocalSentences(scene.narration);
   if(r.sceneRef!==scene.sceneRef||r.startSample!==cursor||r.endSample!==cursor+scene.durationMs*48||r.sentenceSamples.length!==sentences.length)return refuse("Measured caption slide clock changed",409);
   let offset=r.startSample;
   for(const [j,text] of sentences.entries()){
     const startMs=Math.round(offset/48);offset+=r.sentenceSamples[j].sampleCount;const endMs=Math.round(offset/48),span=receipt.sentenceSpans[sentenceIndex++];
     if(!span||span.startMs!==startMs||span.endMs!==endMs||span.id!==`sent-${sentenceIndex}`||endMs<=startMs)return refuse("Measured caption sentence differs from audio receipt",409);
     const balanced=(deck.version===9||deck.version===10||deck.version===11)&&deck.captionProfile===BALANCED_CAPTION_PROFILE?balancedMeasuredCaptionWindows(text,startMs,endMs):null;
     if(balanced&&!balanced.ok)return refuse(`${scene.sceneRef}: ${balanced.message}`,409);
     for(const cue of balanced?.ok?balanced.cues:storyCaptionWindows(text,startMs,endMs)){
       if(cue.endMs<=cue.startMs||Math.round(cue.endMs*30/1000)<=Math.round(cue.startMs*30/1000))return refuse("Measured caption too short for a visible frame; revise narration",409);
       result.push({...cue,sceneRef:scene.sceneRef,contract:AUTHORED_CAPTION_CONTRACT,timingSource:AUTHORED_CAPTION_TIMING});
     }
   }
   if(offset!==r.startSample+r.speechSamples||offset>r.endSample)return refuse("Caption sentence exceeds authored slide slot",409);cursor=r.endSample;
 }
 if(cursor/48!==receipt.durationMs||sentenceIndex!==receipt.sentenceSpans.length)return refuse("Measured caption clock or coverage is incomplete",409);
 validatedStoryCaptionCues(result.map(c=>({op:"caption",startMs:c.startMs,endMs:c.endMs,params:{text:c.text}})),deck.rows.map(r=>r.narration).join(" "),receipt.durationMs);
 const fingerprint=createHash("sha256").update(canonicalStringify({contract:AUTHORED_CAPTION_CONTRACT,deckFingerprint:deck.fingerprint,sourceHash:receipt.sourceHash,cues:result})).digest("hex");
 return {fingerprint,timingSource:AUTHORED_CAPTION_TIMING,cues:result};
}

/** Format already-validated measured windows unchanged (legacy SRT formatter
 * adjusts short cues and refresh gaps, which would diverge from burned frames). */
export function formatAuthoredSlideSrt(cues:readonly AuthoredSlideCaptionCue[]):string{
 const time=(ms:number)=>`${String(Math.floor(ms/3600000)).padStart(2,"0")}:${String(Math.floor(ms/60000)%60).padStart(2,"0")}:${String(Math.floor(ms/1000)%60).padStart(2,"0")},${String(ms%1000).padStart(3,"0")}`;
 return cues.map((cue,i)=>`${i+1}\n${time(cue.startMs)} --> ${time(cue.endMs)}\n${cue.text}\n`).join("\n");
}
