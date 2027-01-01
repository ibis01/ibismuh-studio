// Server-only bridge for normal approved authored narration. No new data
// store, provider, guessed timestamps or implicit selection. Persisting the
// requested recipe and enabling the renderer are independent version gates.
import {canonicalStringify,sha256Hex} from "./canonical";
import {validateAudioReceiptShape,type AudioReceipt} from "./audio-receipt";
import {isAuthoredCaptionedDeck,type AuthoredSlidesDeck,type AuthoredNarrationRow} from "./authored-slides-contract";
import {compileAuthoredSlideCaptions} from "./authored-slide-caption-contract";
import {classicLocalSentences,collapseClassic} from "./native-classic-contract";
import {compileApprovedGuidedFlow} from "./authored-guided-flow-clock";
import {inspectGuidedFlowSource,type GuidedFlowPlan} from "./authored-guided-flow-plan";
const hex=/^[a-f0-9]{64}$/;
type GuidedSourceResult={ok:true;sceneRefs:string[]}|{ok:false;sceneRef:string|null;reason:string};
/** Validate explicitly selected scenes against the creator source before
 * narration. This cannot indicate measured fit or authorize rendering. */
export function inspectGuidedDeckSelection(deck:AuthoredSlidesDeck,selected:readonly string[]):GuidedSourceResult{
 const fail=(reason:string,sceneRef:string|null=null):GuidedSourceResult=>({ok:false,reason,sceneRef});
 if(!isAuthoredCaptionedDeck(deck)||deck.version===6||deck.aspect!=="16:9")return fail("Guided process requires captioned landscape narration without background music.");
 if(!Array.isArray(selected)||!selected.length||selected.length>deck.rows.length||new Set(selected).size!==selected.length||selected.some(r=>typeof r!=="string"||!deck.rows.some(s=>s.sceneRef===r)))return fail("Select distinct existing process scenes.");
 if((deck.version===10||deck.version===11)&&canonicalStringify([...selected].sort())!==canonicalStringify(deck.rows.filter(r=>r.presentation==="guided-flow-v1").map(r=>r.sceneRef).sort()))return fail("Explicit selection differs from immutable guided scene intent.");
 const sceneRefs:string[]=[];
 for(const row of deck.rows){
  if(!selected.includes(row.sceneRef))continue;
  if(row.spec.layout!=="steps"||row.image||row.presentation&&row.presentation!=="guided-flow-v1"||row.spec.headline.trim().length>44)return fail("Guided process requires a concise title and text-only ordered steps.",row.sceneRef);
  const source=inspectGuidedFlowSource({labels:row.spec.steps.map(s=>s.label),narration:row.narration,sentences:classicLocalSentences(row.narration),durationMs:row.durationMs});
  if(!source.ok)return fail(source.reason,row.sceneRef);
  sceneRefs.push(row.sceneRef);
 }
 return {ok:true,sceneRefs};
}
export interface VerifiedGuidedNarration {
 /** Must come from existing getApprovedAuthoredNarration(video); this helper
  * checks clock/source consistency, not tenant, byte or approval authority. */
 deckFingerprint:string;fingerprint:string;receipt:AudioReceipt;rows:readonly AuthoredNarrationRow[];
 source:{sha256:string;samples:number};captions:{fingerprint:string};
}
type DeckPlanResult={ok:true;plans:Readonly<Record<string,GuidedFlowPlan>>;fingerprint:string}|{ok:false;sceneRef:string|null;reason:string};
/** Exact full-program binding, then deterministic local plans for only the
 * explicitly selected source scenes. The same output is used for a selected
 * preview and native export; no client timing data or per-preview estimation. */
export function compileGuidedDeckPlans(deck:AuthoredSlidesDeck,selected:readonly string[],approved:VerifiedGuidedNarration):DeckPlanResult{
 const fail=(reason:string,sceneRef:string|null=null):DeckPlanResult=>({ok:false,reason,sceneRef});
 const source=inspectGuidedDeckSelection(deck,selected);
 if(!source.ok)return source;
 if(!isAuthoredCaptionedDeck(deck))return fail("Captioned narration required.");
 try{
  const receipt=validateAudioReceiptShape(approved.receipt),samples=deck.rows.reduce((n,r)=>n+r.durationMs*48,0);
  if(approved.deckFingerprint!==deck.fingerprint||!hex.test(approved.fingerprint)||receipt.sourceHash!==approved.source.sha256||receipt.narrationTextHash!==sha256Hex(collapseClassic(deck.rows.map(r=>r.narration).join(" ")))||approved.source.samples!==samples||receipt.durationMs*48!==samples||receipt.sampleRate!==48000||receipt.channels!==2||approved.rows.length!==deck.rows.length)return fail("Approved narration source or complete deck clock differs.");
  const captions=compileAuthoredSlideCaptions(deck,approved.rows,receipt);
  if(captions.fingerprint!==approved.captions.fingerprint)return fail("Approved caption fingerprint differs from source clock.");
  const plans:Record<string,GuidedFlowPlan>={};let sceneStartMs=0,sentenceOffset=0;
  for(const [i,row] of deck.rows.entries()){
   const measured=approved.rows[i];
   if(source.sceneRefs.includes(row.sceneRef)){
    const result=compileApprovedGuidedFlow({sceneRef:row.sceneRef,labels:row.spec.steps.map(s=>s.label),narration:row.narration,durationMs:row.durationMs,sceneStartMs,sentenceOffset,row:measured,receipt});
    if(!result.ok)return fail(result.reason,row.sceneRef);
    plans[row.sceneRef]=result.plan;
   }
   sceneStartMs+=row.durationMs;sentenceOffset+=classicLocalSentences(row.narration).length;
  }
  const fingerprint=sha256Hex(canonicalStringify({contract:"guided-flow-deck-v1",deckFingerprint:deck.fingerprint,narrationFingerprint:approved.fingerprint,captionFingerprint:captions.fingerprint,sourceHash:receipt.sourceHash,plans}));
  return {ok:true,plans,fingerprint};
 }catch{return fail("Approved narration or caption clock could not be verified.");}
}
