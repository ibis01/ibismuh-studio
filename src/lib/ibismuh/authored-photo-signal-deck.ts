import {isLandscapePhotoSignalRole} from "./authored-slides-contract";
// Verified full-program binding. Existing narration authority verifies the
// exact WAV and approval; this derives only source-selected scene plans.
import {canonicalStringify,sha256Hex} from "./canonical";
import {validateAudioReceiptShape} from "./audio-receipt";
import {compileAuthoredSlideCaptions} from "./authored-slide-caption-contract";
import {classicLocalSentences,collapseClassic} from "./native-classic-contract";
import {compileApprovedPhotoSignal,inspectPhotoSignalSource,type PhotoSignalPlan} from "./authored-photo-signal";
import type {AuthoredSlidesDeck} from "./authored-slides-contract";
import type {VerifiedGuidedNarration} from "./authored-guided-flow-deck";
type Result={ok:true;plans:Readonly<Record<string,PhotoSignalPlan>>;fingerprint:string}|{ok:false;sceneRef:string|null;reason:string};
export function compilePhotoSignalDeckPlans(deck:AuthoredSlidesDeck,approved:VerifiedGuidedNarration):Result{
 const fail=(reason:string,sceneRef:string|null=null):Result=>({ok:false,reason,sceneRef});
 if(deck.version!==11||!deck.rows.some(r=>r.photoSignal))return fail("Explicit V11 source photo highlights required.");
 try{
  const receipt=validateAudioReceiptShape(approved.receipt),samples=deck.rows.reduce((n,r)=>n+r.durationMs*48,0);
  if(approved.deckFingerprint!==deck.fingerprint||! /^[a-f0-9]{64}$/.test(approved.fingerprint)||receipt.sourceHash!==approved.source.sha256||receipt.narrationTextHash!==sha256Hex(collapseClassic(deck.rows.map(r=>r.narration).join(" ")))||approved.source.samples!==samples||receipt.durationMs*48!==samples||receipt.sampleRate!==48000||receipt.channels!==2||approved.rows.length!==deck.rows.length)return fail("Approved narration source or full deck clock changed.");
  const captions=compileAuthoredSlideCaptions(deck,approved.rows,receipt);if(captions.fingerprint!==approved.captions.fingerprint)return fail("Approved caption fingerprint changed.");
  const plans:Record<string,PhotoSignalPlan>={};let sceneStartMs=0,sentenceOffset=0;
  for(const [i,row] of deck.rows.entries()){
   if(row.photoSignal){
    if(!isLandscapePhotoSignalRole(row.presentation)||row.spec.layout!=="photo"||!row.image||row.image.fit!=="contain")return fail("Reviewed contained landscape photo required",row.sceneRef);
    const inspected=inspectPhotoSignalSource(row.photoSignal,row.image.contentHash,row.narration);if(!inspected.ok)return fail(inspected.reason,row.sceneRef);
    const result=compileApprovedPhotoSignal({selection:row.photoSignal,actualAssetSha256:row.image.contentHash,sceneRef:row.sceneRef,narration:row.narration,durationMs:row.durationMs,sceneStartMs,sentenceOffset,row:approved.rows[i],receipt});
    if(!result.ok)return fail(result.reason,row.sceneRef);plans[row.sceneRef]=result.plan;
   }
   sceneStartMs+=row.durationMs;sentenceOffset+=classicLocalSentences(row.narration).length;
  }
  return {ok:true,plans,fingerprint:sha256Hex(canonicalStringify({contract:"photo-signal-deck-v1",deckFingerprint:deck.fingerprint,narrationFingerprint:approved.fingerprint,captionFingerprint:captions.fingerprint,sourceHash:receipt.sourceHash,plans}))};
 }catch{return fail("Approved photo highlight clock or source could not be verified.");}
}
