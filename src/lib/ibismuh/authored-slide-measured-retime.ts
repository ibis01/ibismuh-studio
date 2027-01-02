// A provisional measurement has no render or approval authority. Its only
// purpose is to preserve a local take when an authored V5 or narrated-captioned V9 clock is too short.
import {createHash} from "node:crypto";
import {canonicalStringify} from "./canonical";
import {classicLocalSentences} from "./native-classic-contract";
import {localNarrationIdentity,parseLocalNarrationWav} from "./providers/story-local-tts";
import type {TtsResult} from "./providers/zai-tts";
import {pcmToWav,parseWav} from "./wav";
import {authorSlides,refuse} from "./authored-slides-source";
import type {AuthoredNarratedDeck,AuthoredSlidesDeckV5,AuthoredCaptionedDeckV9,AuthoredSlidesDeck,AuthoredSlideImageBinding} from "./authored-slides-contract";
const hash=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
export interface MeasuredRetimeRow {sceneRef:string;oldMs:number;nextMs:number;sourceSamples:number;parts:{samples:number;sha256:string}[]}
export interface MeasuredTake {version:1;sourceVideoId:string;deckFingerprint:string;voice:AuthoredSlidesDeckV5["voice"];sampleRate:number;rows:MeasuredRetimeRow[];key:string;bytes:number;sha256:string;jobId:string;leaseToken:number;fingerprint:string}
export function measuredTakeKey(id:string,fp:string,job:string,lease:number){
 if(!/^[\w-]+$/.test(id)||! /^[a-f0-9]{64}$/.test(fp)||! /^[\w-]+$/.test(job)||!Number.isSafeInteger(lease)||lease<1)return refuse("Invalid measured take identity",409);
 return `${id}/authored/${fp}/measured-${job}-${lease}.wav`;
}
export type MeasuredRetimeDeck=AuthoredSlidesDeckV5|AuthoredCaptionedDeckV9;
export function measuredRetimeEligible(deck:AuthoredSlidesDeck):deck is MeasuredRetimeDeck{
 return (deck.version===5||deck.version===9&&deck.audioMode==="narrated-captioned")&&!deck.durationProfile;
}
export function retimeInput(deck:MeasuredRetimeDeck,rows:MeasuredRetimeRow[],topic:string){
 if(!measuredRetimeEligible(deck)||rows.length!==deck.rows.length||rows.some((r,i)=>r.sceneRef!==deck.rows[i].sceneRef||r.oldMs!==deck.rows[i].durationMs||!Number.isSafeInteger(r.nextMs)||r.nextMs<r.oldMs))return refuse("Measured retime may only extend the exact eligible deck slots",409);
 return {topic,aspect:deck.aspect,voice:deck.voice,captions:true,...(deck.version===9&&deck.captionProfile?{captionProfile:deck.captionProfile}:{}),...(deck.version===9&&deck.captionAppearance?{captionAppearance:deck.captionAppearance}:{}),rows:deck.rows.map((r,i)=>({durationMs:rows[i].nextMs,layout:r.spec.layout,headline:r.spec.headline,narration:r.narration,...(r.presentation?{presentation:r.presentation}:{}),...(r.image?{image:{assetId:r.image.assetId,fit:r.image.fit}}:{}),...(r.spec.layout==="steps"?{steps:r.spec.steps.map(s=>s.label)}:{}),...(r.spec.layout==="bars"?{bars:r.spec.bars.map(b=>({label:b.label,value:Number(b.valueText)})),source:r.spec.source??""}:{})}))};
}
export function retimedDeck(deck:MeasuredRetimeDeck,rows:MeasuredRetimeRow[]){
 const bindings=new Map<string,AuthoredSlideImageBinding>();for(const r of deck.rows)if(r.image)bindings.set(r.sceneRef,r.image);
 const next=authorSlides(retimeInput(deck,rows,"Verification"),bindings).deck;
 if(!measuredRetimeEligible(next)||next.version!==deck.version)return refuse("Measured retime cannot change authored format",409);
 const withoutClock=(d:MeasuredRetimeDeck)=>{const {fingerprint:_fingerprint,rows,...rest}=d;void _fingerprint;return {...rest,rows:rows.map(({durationMs,...row})=>{void durationMs;return row;})};};
 if(canonicalStringify(withoutClock(next))!==canonicalStringify(withoutClock(deck))||next.rows.some((r,i)=>r.durationMs!==rows[i].nextMs))return refuse("Measured retime cannot change source, editorial or caption authority",409);
 return next;
}
export function measureRetime(deck:AuthoredNarratedDeck,parts:readonly TtsResult[]){
 if(!measuredRetimeEligible(deck))return null; // retain frozen special timing contracts
 const identity=localNarrationIdentity(deck.voice);if(!identity)return refuse("Unsupported measured voice",409);
 let cursor=0,overrun=false;const pcm:Buffer[]=[];
 const rows=deck.rows.map(r=>{
   let samples=0,converted=0;const spans=classicLocalSentences(r.narration).map(()=>{
     if(!parts[cursor])return refuse("Incomplete measured take",409);
     const wav=Buffer.from(parts[cursor++].wav);parseLocalNarrationWav(wav,identity.sampleRate);
     const n=(wav.length-44)/2;samples+=n;converted+=Math.ceil(n*48000/identity.sampleRate);pcm.push(wav.subarray(44));return {samples:n,sha256:hash(wav)};
   });
   const nextMs=converted>r.durationMs*48?(overrun=true,Math.ceil((converted/48+350)/1000)*1000):r.durationMs;
   return {sceneRef:r.sceneRef,oldMs:r.durationMs,nextMs,sourceSamples:samples,parts:spans};
 });
 if(cursor!==parts.length)return refuse("Unexpected measured take parts",409);
 if(!overrun)return null;
 retimedDeck(deck,rows); // normal authoring budget is the authority
 return {rows,sampleRate:identity.sampleRate,wav:pcmToWav(Buffer.concat(pcm),identity.sampleRate,1,16)};
}
export function makeMeasuredTake(deck:AuthoredNarratedDeck,parts:readonly TtsResult[],sourceVideoId:string,jobId:string,leaseToken:number){
 const measured=measureRetime(deck,parts);if(!measured)return null;
 const {wav,...measurement}=measured;
 const body={version:1 as const,sourceVideoId,deckFingerprint:deck.fingerprint,voice:deck.voice,...measurement,key:measuredTakeKey(sourceVideoId,deck.fingerprint,jobId,leaseToken),bytes:wav.length,sha256:hash(wav),jobId,leaseToken};
 return {wav,take:{...body,fingerprint:hash(canonicalStringify(body))} satisfies MeasuredTake};
}
export function recoverMeasuredParts(deck:AuthoredNarratedDeck,take:MeasuredTake,wav:Buffer){
 if(!measuredRetimeEligible(deck)||take.deckFingerprint!==deck.fingerprint||take.voice!==deck.voice||take.key!==measuredTakeKey(take.sourceVideoId,take.deckFingerprint,take.jobId,take.leaseToken)||take.bytes!==wav.length||take.sha256!==hash(wav))return refuse("Measured take identity changed",409);
 const {fingerprint,...body}=take;if(fingerprint!==hash(canonicalStringify(body)))return refuse("Measured take receipt changed",409);
 const wave=parseWav(wav);if(wave.channels!==1||wave.bitsPerSample!==16||wave.sampleRate!==take.sampleRate||!wav.equals(pcmToWav(wave.pcm,take.sampleRate,1,16)))return refuse("Measured take PCM changed",409);
 let cursor=0;const parts=take.rows.flatMap(r=>r.parts.map(p=>{
   if(!Number.isSafeInteger(p.samples)||p.samples<1||cursor+p.samples*2>wave.pcm.length)return refuse("Measured take offsets changed",409);
   const raw=pcmToWav(wave.pcm.subarray(cursor,cursor+p.samples*2),take.sampleRate,1,16);cursor+=p.samples*2;
   if(hash(raw)!==p.sha256)return refuse("Measured sentence bytes changed",409);return parseLocalNarrationWav(raw,take.sampleRate);
 }));
 const reconstructed=makeMeasuredTake(deck,parts,take.sourceVideoId,take.jobId,take.leaseToken);
 if(cursor!==wave.pcm.length||!reconstructed||canonicalStringify(reconstructed.take)!==canonicalStringify(take))return refuse("Measured take binding changed",409);
 return parts;
}
