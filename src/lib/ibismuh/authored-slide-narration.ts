// SL01E1: an explicit measured local voice job for a single immutable authored
// deck version. Reuses pinned local TTS, shared WAV/receipt and durable queue.
import { createHash } from "node:crypto";
import { mkdtemp,writeFile,rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import type { Job,Video } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx } from "./tenant";
import { currentJobLease,kickQueue,LeaseLostError } from "./queue";
import { PermanentJobError } from "./permanent-failure";
import { JobCancelledError } from "./cancel";
import { lockStudioAdmission } from "./studio-render-queue";
import { gateTierRequest } from "./tier-limits";
import { publishLeasedArtifact } from "./render";
import { get,stat,remove } from "./storage";
import { runProcess } from "./proc";
import { pcmToWav,parseWav } from "./wav";
import { buildAudioReceipt,type AudioReceipt } from "./audio-receipt";
import { canonicalStringify } from "./canonical";
import { classicLocalSentences } from "./native-classic-contract";
import { LocalNarrationError,localNarrationIdentity,localNarrationTextHash,parseLocalNarrationWav,synthesizeLocalNarrationParts } from "./providers/story-local-tts";
import type { TtsResult } from "./providers/zai-tts";
import { AuthoredSlidesError,readAuthoredSlidesDeck,refuse,obj,exact,hex } from "./authored-slides-source";
import { authoredSlideLineage,requireCurrentAuthoredSlide } from "./authored-slide-lineage";
import { verifyAuthoredDeckImages } from "./authored-slide-assets";
import { isAuthoredNarratedDeck,isAuthoredCaptionedDeck,type AuthoredNarrationRow,type AuthoredNarratedDeck,type AuthoredSlidesDeck,type AuthoredSlidesNarrationState } from "./authored-slides-contract";
import { compileAuthoredSlideCaptions } from "./authored-slide-caption-contract";
import {compilePhotoSignalDeckPlans} from "./authored-photo-signal-deck";
import {compileGuidedDeckPlans} from "./authored-guided-flow-deck";
import { makeMeasuredTake,recoverMeasuredParts,retimedDeck,measuredTakeKey,measuredRetimeEligible,type MeasuredTake } from "./authored-slide-measured-retime";
import type { StudioRenderTx } from "./studio-render-queue";
const hash=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const rate=48000;
const totalSamples=(deck:AuthoredNarratedDeck)=>deck.rows.reduce((sum,r)=>sum+r.durationMs*48,0);
const fullText=(deck:AuthoredNarratedDeck)=>deck.rows.map(r=>r.narration).join(" ");
const active={in:["running","pending"]};
interface NarrationBinding {version:1;deckFingerprint:string;voice:AuthoredNarratedDeck["voice"];sourceSampleRate:number;rows:AuthoredNarrationRow[];receipt:AudioReceipt;key:string;bytes:number;jobId:string;leaseToken:number;}
export interface AuthoredNarrationReceipt extends NarrationBinding {fingerprint:string;approval:null|{actorId:string;approvedAt:string};}
/** A new revision binds an already approved take; it never fabricates the
 * original worker lease, approval, or source key as its own. */
interface InheritedNarrationBinding {version:2;deckFingerprint:string;targetVideoId:string;rootId:string;sourceVideoId:string;sourceDeckFingerprint:string;sourceFingerprint:string;sourceHash:string;approvalHash:string;}
interface InheritedNarrationReference extends InheritedNarrationBinding {fingerprint:string;}
type NarrationReader=Pick<StudioRenderTx,"video">;
function sameNarrationClock(a:AuthoredNarratedDeck,b:AuthoredNarratedDeck){return a.voice===b.voice&&canonicalStringify(a.rows.map(r=>({sceneRef:r.sceneRef,durationMs:r.durationMs,narration:r.narration})))===canonicalStringify(b.rows.map(r=>({sceneRef:r.sceneRef,durationMs:r.durationMs,narration:r.narration})));}
export type AuthoredNarrationPayload={version:1;deckFingerprint:string}|{version:2;deckFingerprint:string;sourceVideoId:string;sourceJobId:string;sourceTakeFingerprint:string};
export function parseAuthoredNarrationPayload(raw:unknown):AuthoredNarrationPayload{
 const p=obj(raw);if(p.version===2){exact(p,["version","deckFingerprint","sourceVideoId","sourceJobId","sourceTakeFingerprint"]);if(typeof p.deckFingerprint!=="string"||!hex.test(p.deckFingerprint)||typeof p.sourceTakeFingerprint!=="string"||!hex.test(p.sourceTakeFingerprint)||typeof p.sourceVideoId!=="string"||typeof p.sourceJobId!=="string"||! /^[\w-]+$/.test(p.sourceVideoId)||! /^[\w-]+$/.test(p.sourceJobId))return refuse("Invalid measured retime payload");return {version:2,deckFingerprint:p.deckFingerprint,sourceVideoId:p.sourceVideoId,sourceJobId:p.sourceJobId,sourceTakeFingerprint:p.sourceTakeFingerprint};}exact(p,["version","deckFingerprint"]);if(p.version!==1||typeof p.deckFingerprint!=="string"||!hex.test(p.deckFingerprint))return refuse("Invalid authored narration payload");
 return {version:1,deckFingerprint:p.deckFingerprint};
}
function deckFor(video:Video):AuthoredNarratedDeck{
 if(video.organizationId!==assertCtx("authored narration").organizationId||!video.authoredSlideDeckJson)return refuse("Deck not found",404);
 const deck=readAuthoredSlidesDeck(video.authoredSlideDeckJson);
 if(!isAuthoredNarratedDeck(deck)||video.lane!=="slides"||video.format!=="story"||video.renderMode!=="slides"||video.aspectRatio!==deck.aspect||video.frameRate!==30||video.musicEnabled!==(deck.version===6)||video.burnCaptions!==isAuthoredCaptionedDeck(deck)||video.hasVoiceover!==(video.authoredSlideNarrationJson!==null))return refuse("Explicit narrated authored deck required",409);
 return deck;
}
function narrationKey(videoId:string,deckFingerprint:string,jobId:string,leaseToken:number){
 if(!/^[a-zA-Z0-9_-]+$/.test(videoId)||!hex.test(deckFingerprint)||!(/^[a-zA-Z0-9_-]+$/.test(jobId))||!Number.isSafeInteger(leaseToken)||leaseToken<1)return refuse("Invalid narration identity",409);
 return `${videoId}/authored/${deckFingerprint}/narration-${jobId}-${leaseToken}.wav`;
}
/** Derive the canonical receipt from measured source/converted sample counts,
 * not word estimates. The only silence claimed is deliberately appended pad. */
function expectedReceipt(deck:AuthoredNarratedDeck,rows:AuthoredNarrationRow[],sourceHash:string):AudioReceipt{
 const identity=localNarrationIdentity(deck.voice);if(!identity||rows.length!==deck.rows.length||!hex.test(sourceHash))return refuse("Invalid narration measurement",409);
 let cursor=0,sentenceIndex=0;
 const spans:AudioReceipt["sentenceSpans"]=[],silenceSpans:AudioReceipt["silenceSpans"]=[];
 for(const [i,scene] of deck.rows.entries()){
   const r=rows[i],slot=scene.durationMs*48;
   const expected=classicLocalSentences(scene.narration);
   if(r)exact(obj(r),["sceneRef","startSample","speechSamples","paddedSamples","endSample","sentenceSamples"]);
   if(!r||r.sceneRef!==scene.sceneRef||r.startSample!==cursor||r.endSample!==cursor+slot||!Number.isSafeInteger(r.speechSamples)||r.speechSamples<1||!Number.isSafeInteger(r.paddedSamples)||r.paddedSamples<0||r.speechSamples+r.paddedSamples!==slot||!Array.isArray(r.sentenceSamples)||r.sentenceSamples.length!==expected.length)return refuse("Narration slide clock changed",409);
   let sentenceStart=cursor;
   for(const s of r.sentenceSamples){
     exact(obj(s),["sourceSamples","sampleCount"]);
     if(!Number.isSafeInteger(s.sourceSamples)||s.sourceSamples<1||!Number.isSafeInteger(s.sampleCount)||s.sampleCount<1||Math.abs(s.sampleCount-s.sourceSamples*rate/identity.sampleRate)>2)return refuse("Invalid measured sentence sample conversion",409);
     const startMs=Math.round(sentenceStart/48);sentenceStart+=s.sampleCount;const endMs=Math.round(sentenceStart/48);
     if(endMs<=startMs)return refuse("Narration sentence too short",409);
     spans.push({id:`sent-${++sentenceIndex}`,startMs,endMs});
   }
   if(sentenceStart!==cursor+r.speechSamples)return refuse("Narration sentence coverage differs",409);
   if(r.paddedSamples&&Math.round(sentenceStart/48)<r.endSample/48)silenceSpans.push({startMs:Math.round(sentenceStart/48),endMs:r.endSample/48});
   cursor=r.endSample;
 }
 return buildAudioReceipt({sourceHash,narrationTextHash:localNarrationTextHash(fullText(deck)),durationMs:cursor/48,sampleRate:rate,channels:2,sentenceSpans:spans,silenceSpans,normalization:{applied:false},provider:identity.provider,model:identity.model});
}
export function readAuthoredNarrationReceipt(video:Video,deck:AuthoredNarratedDeck):AuthoredNarrationReceipt|null{
 if(!video.authoredSlideNarrationJson)return null;
 let r:AuthoredNarrationReceipt;try{r=JSON.parse(video.authoredSlideNarrationJson);}catch{return refuse("Corrupt narration receipt",409);}
 exact(obj(r),["version","deckFingerprint","voice","sourceSampleRate","rows","receipt","key","bytes","jobId","leaseToken","fingerprint","approval"]);
 const identity=localNarrationIdentity(deck.voice);
 if(r.version!==1||r.deckFingerprint!==deck.fingerprint||r.voice!==deck.voice||r.sourceSampleRate!==identity?.sampleRate||!Array.isArray(r.rows)||r.bytes!==44+totalSamples(deck)*4||r.key!==narrationKey(video.id,deck.fingerprint,r.jobId,r.leaseToken)||typeof r.fingerprint!=="string"||!hex.test(r.fingerprint))return refuse("Narration receipt identity changed",409);
 const {fingerprint,approval,...binding}=r;
 if(hash(canonicalStringify(binding))!==fingerprint||canonicalStringify(expectedReceipt(deck,r.rows,r.receipt.sourceHash))!==canonicalStringify(r.receipt))return refuse("Narration receipt source or clock changed",409);
 if(approval!==null&&(!approval||Object.keys(approval).length!==2||typeof approval.actorId!=="string"||!approval.actorId||typeof approval.approvedAt!=="string"||!Number.isFinite(Date.parse(approval.approvedAt))))return refuse("Invalid narration approval",409);
 return r;
}
function readInheritedReference(video:Video,deck:AuthoredNarratedDeck):InheritedNarrationReference|null{
 if(!video.authoredSlideNarrationJson)return null;
 const raw=obj(JSON.parse(video.authoredSlideNarrationJson));if(raw.version!==2)return null;
 exact(raw,["version","deckFingerprint","targetVideoId","rootId","sourceVideoId","sourceDeckFingerprint","sourceFingerprint","sourceHash","approvalHash","fingerprint"]);
 const r=raw as unknown as InheritedNarrationReference,{fingerprint,...binding}=r,lineage=authoredSlideLineage(video);
 if(r.deckFingerprint!==deck.fingerprint||r.targetVideoId!==video.id||r.rootId!==lineage.rootId||lineage.revision<2||r.sourceVideoId===video.id||typeof r.sourceVideoId!=="string"||!r.sourceVideoId||!hex.test(r.sourceDeckFingerprint)||!hex.test(r.sourceFingerprint)||!hex.test(r.sourceHash)||!hex.test(r.approvalHash)||!hex.test(fingerprint)||fingerprint!==hash(canonicalStringify(binding)))return refuse("Inherited narration binding is corrupt",409);
 return r;
}
async function resolveNarration(video:Video,deck:AuthoredNarratedDeck,reader:NarrationReader=db){
 const ref=readInheritedReference(video,deck);
 if(!ref){const receipt=readAuthoredNarrationReceipt(video,deck);return receipt?{receipt,fingerprint:receipt.fingerprint,sourceVideo:video,inherited:false}:null;}
 const source=await reader.video.findUnique({where:{id:ref.sourceVideoId,organizationId:video.organizationId}});
 if(!source)return refuse("Approved narration source unavailable",409);
 const sourceDeck=deckFor(source),sourceLine=authoredSlideLineage(source),targetLine=authoredSlideLineage(video);
 if(sourceLine.rootId!==targetLine.rootId||sourceLine.revision>=targetLine.revision||sourceDeck.fingerprint!==ref.sourceDeckFingerprint||!sameNarrationClock(sourceDeck,deck))return refuse("Inherited narration is not an exact earlier lineage take",409);
 // Flat original reference; no recursive chains or cross-tenant keys.
 const receipt=readAuthoredNarrationReceipt(source,sourceDeck);
 if(!receipt?.approval||receipt.fingerprint!==ref.sourceFingerprint||receipt.receipt.sourceHash!==ref.sourceHash||hash(canonicalStringify(receipt.approval))!==ref.approvalHash)return refuse("Inherited narration source approval changed",409);
 return {receipt,fingerprint:ref.fingerprint,sourceVideo:source,inherited:true};
}
function validateGuidedNarration(deck:AuthoredNarratedDeck,r:AuthoredNarrationReceipt){
 if(deck.version!==10&&deck.version!==11)return;
 const captions=compileAuthoredSlideCaptions(deck,r.rows,r.receipt);
 const approval={deckFingerprint:deck.fingerprint,fingerprint:r.fingerprint,receipt:r.receipt,rows:r.rows,source:{sha256:r.receipt.sourceHash,samples:totalSamples(deck)},captions};
 const guidedRefs=deck.rows.filter(row=>row.presentation==="guided-flow-v1").map(row=>row.sceneRef);
 if(guidedRefs.length){const checked=compileGuidedDeckPlans(deck,guidedRefs,approval);if(!checked.ok)return refuse((checked.sceneRef?checked.sceneRef+": ":"")+checked.reason,409);}
 if(deck.version===11){const checked=compilePhotoSignalDeckPlans(deck,approval);if(!checked.ok)return refuse((checked.sceneRef?checked.sceneRef+": ":"")+checked.reason,409);}
}
/** A version-specific immutable binding stamp. Full resolution/bytes are
 * independently checked before read, admission and publication. */
export function authoredNarrationStamp(video:Video,deck:AuthoredNarratedDeck){
 const ref=readInheritedReference(video,deck);if(ref)return {fingerprint:ref.fingerprint,sourceHash:ref.sourceHash,approved:true};
 const r=readAuthoredNarrationReceipt(video,deck);return r?{fingerprint:r.fingerprint,sourceHash:r.receipt.sourceHash,approved:!!r.approval}:null;
}
export async function prepareInheritedNarration(prior:Video,oldDeck:AuthoredSlidesDeck,nextDeck:AuthoredSlidesDeck,nextId:string){
 // Preserve the previously accepted V4->V4 behavior. Reuse only within the
 // new captioned revision workflow, never from an unrelated project or take.
 if(!isAuthoredNarratedDeck(oldDeck)||!isAuthoredNarratedDeck(nextDeck)||oldDeck.version===4&&nextDeck.version===4||!sameNarrationClock(oldDeck,nextDeck)||!prior.authoredSlideNarrationJson)return null;
 const resolved=await resolveNarration(prior,oldDeck);if(!resolved?.receipt.approval)return null;
 await verifiedBytes(resolved.receipt);
 const source=resolved.sourceVideo,sourceDeck=deckFor(source),r=resolved.receipt;
 if(isAuthoredCaptionedDeck(nextDeck)&&(nextDeck.version===9||nextDeck.version===10||nextDeck.version===11)&&nextDeck.captionProfile)compileAuthoredSlideCaptions(nextDeck,r.rows,r.receipt);
 validateGuidedNarration(nextDeck,r);
 const binding:InheritedNarrationBinding={version:2,deckFingerprint:nextDeck.fingerprint,targetVideoId:nextId,rootId:authoredSlideLineage(prior).rootId,sourceVideoId:source.id,sourceDeckFingerprint:sourceDeck.fingerprint,sourceFingerprint:r.fingerprint,sourceHash:r.receipt.sourceHash,approvalHash:hash(canonicalStringify(r.approval))};
 return {json:JSON.stringify({...binding,fingerprint:hash(canonicalStringify(binding))}),sourceId:source.id,sourceJson:source.authoredSlideNarrationJson,priorJson:prior.authoredSlideNarrationJson};
}
export async function verifyInheritedNarrationAdmission(video:Video,reader:NarrationReader,expectedFingerprint:string){
 const deck=deckFor(video),r=await resolveNarration(video,deck,reader);if(!r?.receipt.approval||r.fingerprint!==expectedFingerprint)return refuse("Narration source/approval changed before admission",409);
}
async function verifiedBytes(r:AuthoredNarrationReceipt):Promise<Buffer>{
 if((await stat(r.key))?.size!==r.bytes)return refuse("Narration bytes missing or changed",409);
 const bytes=await get(r.key);
 if(bytes.length!==r.bytes||hash(bytes)!==r.receipt.sourceHash)return refuse("Narration bytes changed",409);
 const wave=parseWav(bytes);
 if(wave.channels!==2||wave.sampleRate!==rate||wave.bitsPerSample!==16||wave.pcm.length!==r.bytes-44||!bytes.equals(pcmToWav(wave.pcm,rate,2,16)))return refuse("Narration PCM geometry changed",409);
 for(const region of r.rows){const spoken=wave.pcm.subarray(region.startSample*4,(region.startSample+region.speechSamples)*4),pad=wave.pcm.subarray((region.startSample+region.speechSamples)*4,region.endSample*4);if(!spoken.some(b=>b!==0)||pad.some(b=>b!==0))return refuse("Narration speech/padding bytes changed",409);}
 return bytes;
}
export async function getAuthoredNarrationBytes(video:Video){const deck=deckFor(video);await verifyAuthoredDeckImages(deck,true);const resolved=await resolveNarration(video,deck);if(!resolved)return refuse("No measured narration yet",404);return verifiedBytes(resolved.receipt);}
export async function getApprovedAuthoredNarration(video:Video,scratch?:string){
 const deck=deckFor(video),resolved=await resolveNarration(video,deck),r=resolved?.receipt;
 if(!resolved||!r?.approval)return refuse("Approve the exact measured narration before rendering",409);
 const bytes=await verifiedBytes(r);
 const file=scratch?path.join(scratch,"approved-narration.wav"):undefined;
 if(file)await writeFile(file,bytes,{flag:"wx",mode:0o600});
 return {fingerprint:resolved.fingerprint,receipt:r.receipt,rows:r.rows,source:{path:file,sha256:r.receipt.sourceHash,samples:totalSamples(deck)},...(isAuthoredCaptionedDeck(deck)?{captions:compileAuthoredSlideCaptions(deck,r.rows,r.receipt)}:{})};
}
async function decodeMeasuredTake(video:Video,deck:AuthoredNarratedDeck,j:Job,allowRunning=false){
 const ctx=assertCtx("measured narration");if(!j.resultJson||j.organizationId!==ctx.organizationId||j.userId!==ctx.userId||j.entityId!==video.id||j.kind!=="voiceover"||j.cancelRequested||(!allowRunning&&j.status!=="done")||(allowRunning&&j.status!=="running")||j.payload!==JSON.stringify({authoredNarration:{version:1,deckFingerprint:deck.fingerprint}}))return refuse("Measured take is unavailable",409);
 let take:MeasuredTake;try{take=JSON.parse(j.resultJson);}catch{return refuse("Measured take receipt corrupt",409);}
 if(!take||take.sourceVideoId!==video.id||take.jobId!==j.id||take.deckFingerprint!==deck.fingerprint||take.leaseToken>j.leaseToken||take.key!==measuredTakeKey(video.id,deck.fingerprint,j.id,take.leaseToken)||!Number.isSafeInteger(take.bytes)||take.bytes<46||take.bytes>5_000_000)return refuse("Measured take job changed",409);
 if((await stat(take.key))?.size!==take.bytes)return refuse("Measured take bytes missing",409);
 const parts=recoverMeasuredParts(deck,take,await get(take.key));return {take,parts};
}
export async function getMeasuredRetime(video:Video,expectedFingerprint:unknown,expectedTake:unknown){
 requireEditor();requireCurrentAuthoredSlide(video);const deck=deckFor(video);
 if(!measuredRetimeEligible(deck)||deck.fingerprint!==expectedFingerprint||video.authoredSlideNarrationJson)return refuse("Measured retime deck changed",409);
 const j=await db.job.findFirst({where:{entityId:video.id,kind:"voiceover",status:"done",resultJson:{not:null}},orderBy:{createdAt:"desc"}});
 if(!j)return refuse("No measured retime take",409);const {take}=await decodeMeasuredTake(video,deck,j);
 if(take.fingerprint!==expectedTake)return refuse("Measured retime receipt changed",409);
 return {deck,take,job:j,next:retimedDeck(deck,take.rows)};
}
export async function authoredNarrationState(video:Video):Promise<AuthoredSlidesNarrationState>{
 const deck=deckFor(video),job=await db.job.findFirst({where:{entityId:video.id,kind:"voiceover",payload:{startsWith:'{"authoredNarration":'}},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{status:true,error:true,progress:true,label:true}});
 await verifyAuthoredDeckImages(deck,job?.status!=="pending"&&job?.status!=="running");
 const resolved=await resolveNarration(video,deck),r=resolved?.receipt;if(r)await verifiedBytes(r);
 const measuredJob=measuredRetimeEligible(deck)&&!r?await db.job.findFirst({where:{entityId:video.id,kind:"voiceover",status:"done",resultJson:{not:null}},orderBy:{createdAt:"desc"}}):null;
 const measured=measuredJob&&measuredJob.userId===assertCtx("measured narration").userId?await decodeMeasuredTake(video,deck,measuredJob):null;
 const captions=isAuthoredCaptionedDeck(deck)&&r?.approval?{...compileAuthoredSlideCaptions(deck,r.rows,r.receipt),srtUrl:`/api/videos/${video.id}/authored-slides/narration/captions`}:null;
 return {narration:r&&resolved?{fingerprint:resolved.fingerprint,receipt:r.receipt,approved:!!r.approval,voice:r.voice,rows:r.rows,audioUrl:`/api/videos/${video.id}/authored-slides/narration/audio`,...(resolved.inherited?{inheritedFromVideoId:resolved.sourceVideo.id}:{})}:null,job,...(measured?{retimeRequired:{fingerprint:measured.take.fingerprint,rows:measured.take.rows.map(({sceneRef,oldMs,nextMs,sourceSamples})=>({sceneRef,oldMs,nextMs,measuredMs:Math.ceil(sourceSamples*1000/measured.take.sampleRate)}))}}:{}),...(isAuthoredCaptionedDeck(deck)?{captions}:{})};
}
function requireEditor(){const ctx=assertCtx("author narration");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);return ctx;}
export async function enqueueAuthoredNarration(video:Video,expectedFingerprint:unknown){
 const ctx=requireEditor(),deck=deckFor(video);requireCurrentAuthoredSlide(video);
 if(expectedFingerprint!==deck.fingerprint)return refuse("Authored deck changed; reload",409);
 await verifyAuthoredDeckImages(deck,true);
 if(video.authoredSlideNarrationJson)return refuse("Narration already measured; save a new revision to change it",409);
 const tier=await gateTierRequest({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,scope:"render"});if(!tier.ok)return refuse(String(tier.body.error),tier.status);
 await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh||deckFor(fresh).fingerprint!==deck.fingerprint||fresh.authoredSlideNarrationJson)return refuse("Authored narration version changed",409);
   requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(deck,false,tx);
   if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:video.id,status:active}}))return refuse("A deck job is active",409);
   if(await tx.job.findFirst({where:{entityId:video.id,kind:"voiceover",OR:[{resultJson:{not:null}},{payload:{startsWith:'{"authoredNarration":{"version":2,'}}]}}))return refuse("Measured narration recovery already exists; reload the recovery or make an explicit new revision",409);
   // One active narration per organization across worker processes. Keep the
   // legacy durable voiceover kind and process-local pinned model semaphore.
   if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,kind:"voiceover",status:active}}))return refuse("A voiceover job is active for this organization",429);
   const payload:AuthoredNarrationPayload={version:1,deckFingerprint:deck.fingerprint};
   await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,entityId:video.id,kind:"voiceover",status:"pending",payload:JSON.stringify({authoredNarration:payload}),maxAttempts:2}});
 });kickQueue();return {accepted:true};
}
export async function approveAuthoredNarration(video:Video,expectedFingerprint:unknown,expectedNarrationFingerprint:unknown){
 const ctx=requireEditor(),deck=deckFor(video);requireCurrentAuthoredSlide(video);
 const ref=readInheritedReference(video,deck);if(ref)return refuse("This revision already binds an approved narration take",409);
 const r=readAuthoredNarrationReceipt(video,deck);
 if(expectedFingerprint!==deck.fingerprint||!r||r.fingerprint!==expectedNarrationFingerprint)return refuse("Narration or deck version changed",409);
 await verifyAuthoredDeckImages(deck,true);await verifiedBytes(r);
 if(isAuthoredCaptionedDeck(deck)&&(deck.version===9||deck.version===10||deck.version===11)&&deck.captionProfile)compileAuthoredSlideCaptions(deck,r.rows,r.receipt);
 validateGuidedNarration(deck,r);
 await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh||deckFor(fresh).fingerprint!==deck.fingerprint||fresh.authoredSlideNarrationJson!==video.authoredSlideNarrationJson)return refuse("Narration changed; reload",409);
   requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(deck,false,tx);
   if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:video.id,status:active}}))return refuse("Wait for the active authored deck job",409);
   if(r.approval)return;
   const change=await tx.video.updateMany({where:{id:video.id,organizationId:ctx.organizationId,authoredSlideNarrationJson:video.authoredSlideNarrationJson},data:{authoredSlideNarrationJson:JSON.stringify({...r,approval:{actorId:ctx.userId,approvedAt:new Date().toISOString()}})}});
   if(change.count!==1)return refuse("Narration approval compare-and-swap refused",409);
 });return {approved:true};
}
/** Verified local TTS per sentence, actual sample conversion, zero pad only.
 * Pure assembly seam accepts already measured local PCM for fixture coverage. */
export async function assembleAuthoredNarration(deck:AuthoredNarratedDeck,parts:readonly TtsResult[],scratch:string,checkCancelled:()=>Promise<void>){
 const identity=localNarrationIdentity(deck.voice);if(!identity)return refuse("Unsupported local narration voice");
 const expectedCount=deck.rows.reduce((n,r)=>n+classicLocalSentences(r.narration).length,0);
 if(parts.length!==expectedCount)return refuse("Incomplete narration sentence batch",409);
 const pcm=Buffer.alloc(totalSamples(deck)*4),rows:AuthoredNarrationRow[]=[];let part=0,cursor=0;
 for(const slide of deck.rows){
   const startSample=cursor,slot=slide.durationMs*48;let speechSamples=0;const sentenceSamples:AuthoredNarrationRow["sentenceSamples"]=[];
   const sentenceCount=classicLocalSentences(slide.narration).length;
   for(let j=0;j<sentenceCount;j++){
     await checkCancelled();const raw=Buffer.from(parts[part].wav);parseLocalNarrationWav(raw,identity.sampleRate);
     const sourceSamples=(raw.length-44)/2,source=path.join(scratch,`sentence-${part++}.wav`);
     // Reject overflow BEFORE a potentially long conversion. Only the exact
     // measured resample is then accepted, not a duration flag or trim.
     if(sourceSamples*rate/identity.sampleRate>slot-speechSamples+2)return refuse(`${slide.sceneRef}: narration does not fit ${slide.durationMs/1000}s; shorten text or extend the slide in a new revision`,409);
     await writeFile(source,raw,{flag:"wx",mode:0o600});
     const converted=(await runProcess("ffmpeg",["-nostdin","-v","error","-protocol_whitelist","file,pipe","-i",source,"-ar","48000","-ac","2","-c:a","pcm_s16le","-f","s16le","pipe:1"],{timeoutMs:30000,label:"authored narration measured PCM conversion"})).stdoutBuf;
     const sampleCount=converted.length/4;
     if(!Number.isSafeInteger(sampleCount)||sampleCount<1||speechSamples+sampleCount>slot)return refuse(`${slide.sceneRef}: narration exceeds its slide clock; make a new revision`,409);
     converted.copy(pcm,(startSample+speechSamples)*4);speechSamples+=sampleCount;sentenceSamples.push({sourceSamples,sampleCount});
   }
   cursor+=slot;rows.push({sceneRef:slide.sceneRef,startSample,speechSamples,paddedSamples:slot-speechSamples,endSample:cursor,sentenceSamples});
 }
 const wav=pcmToWav(pcm,rate,2,16),receipt=expectedReceipt(deck,rows,hash(wav));return {wav,rows,receipt,sourceSampleRate:identity.sampleRate};
}
export async function runAuthoredNarrationJob(videoId:string,raw:unknown){
 const ctx=requireEditor(),lease=currentJobLease();if(!lease)throw new Error("Authored narration requires durable lease");
 const payload=parseAuthoredNarrationPayload(raw),serialized=JSON.stringify({authoredNarration:payload});
 const checkCancelled=async()=>{const job=await db.job.findFirst({where:{id:lease.jobId,entityId:videoId,organizationId:ctx.organizationId,kind:"voiceover",status:"running",leaseToken:lease.leaseToken,leaseExpiresAt:{gt:new Date()}}});if(!job)throw new LeaseLostError("Authored narration lease lost");if(job.cancelRequested)throw new JobCancelledError();if(job.payload!==serialized)throw Error("Authored narration payload differs from admitted job");};
 await checkCancelled();const video=await db.video.findUnique({where:{id:videoId,organizationId:ctx.organizationId}});if(!video)return refuse("Deck not found",404);
 const deck=deckFor(video);requireCurrentAuthoredSlide(video);if(deck.fingerprint!==payload.deckFingerprint)return refuse("Authored narration version changed",409);
 await verifyAuthoredDeckImages(deck,true);if(readInheritedReference(video,deck))return refuse("Inherited narration has already been approved",409);const delivered=readAuthoredNarrationReceipt(video,deck);
 if(delivered){if(delivered.jobId!==lease.jobId)return refuse("Narration already measured",409);await verifiedBytes(delivered);return;}
 const scratch=await mkdtemp(path.join(tmpdir(),"authored-narration-"));let key=narrationKey(video.id,deck.fingerprint,lease.jobId,lease.leaseToken);let published=false,committed=false;
 try{
   let parts:readonly TtsResult[];
   if(payload.version===2){
     const source=await db.video.findUnique({where:{id:payload.sourceVideoId,organizationId:ctx.organizationId}}),sourceJob=await db.job.findUnique({where:{id:payload.sourceJobId}});
     if(!source||!sourceJob||!measuredRetimeEligible(deck)||authoredSlideLineage(video).parentId!==source.id||authoredSlideLineage(source).rootId!==authoredSlideLineage(video).rootId)return refuse("Measured retime lineage changed",409);
     const original=deckFor(source),recovered=await decodeMeasuredTake(source,original,sourceJob);
     if(!measuredRetimeEligible(original)||recovered.take.fingerprint!==payload.sourceTakeFingerprint||retimedDeck(original,recovered.take.rows).fingerprint!==deck.fingerprint)return refuse("Measured retime revision changed",409);
     parts=recovered.parts;
   }else{
     const existing=await db.job.findUnique({where:{id:lease.jobId}});
     if(existing?.resultJson){await decodeMeasuredTake(video,deck,existing,true);return;}
     const batch=await synthesizeLocalNarrationParts(deck.rows.flatMap(r=>classicLocalSentences(r.narration)),deck.voice);parts=batch.parts;
     await checkCancelled();const provisional=makeMeasuredTake(deck,parts,video.id,lease.jobId,lease.leaseToken);
     if(provisional){
       key=provisional.take.key;const file=path.join(scratch,"measured.wav");await writeFile(file,provisional.wav,{flag:"wx",mode:0o600});
       await checkCancelled();await verifyAuthoredDeckImages(deck,true);published=true;await publishLeasedArtifact(video.id,key,file);recoverMeasuredParts(deck,provisional.take,await get(key));
       await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);
         const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});if(!fresh||deckFor(fresh).fingerprint!==deck.fingerprint||fresh.authoredSlideNarrationJson)return refuse("Measured take deck changed",409);
         requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(deck,false,tx);
         const membership=await tx.membership.findFirst({where:{organizationId:ctx.organizationId,userId:ctx.userId},select:{role:true}});if(!membership||!["owner","admin","editor"].includes(membership.role))return refuse("Measured take editor no longer authorized",403);
         const saved=await tx.job.updateMany({where:{id:lease.jobId,userId:ctx.userId,organizationId:ctx.organizationId,entityId:video.id,kind:"voiceover",status:"running",leaseToken:lease.leaseToken,cancelRequested:false,leaseExpiresAt:{gt:new Date()},payload:serialized,resultJson:null},data:{resultJson:JSON.stringify(provisional.take),label:"Measured narration needs longer slots"}});if(saved.count!==1)throw new LeaseLostError("Measured take publication refused");
       });committed=true;return;
     }
   }
   await checkCancelled();const {wav,rows,receipt,sourceSampleRate}=await assembleAuthoredNarration(deck,parts,scratch,checkCancelled);
   const binding:NarrationBinding={version:1,deckFingerprint:deck.fingerprint,voice:deck.voice,sourceSampleRate,rows,receipt,key,bytes:wav.length,jobId:lease.jobId,leaseToken:lease.leaseToken};
   const r:AuthoredNarrationReceipt={...binding,fingerprint:hash(canonicalStringify(binding)),approval:null};
   const file=path.join(scratch,"narration.wav");await writeFile(file,wav,{flag:"wx",mode:0o600});
   await checkCancelled();await verifyAuthoredDeckImages(deck,true);published=true;await publishLeasedArtifact(video.id,key,file);await verifiedBytes(r);
   await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);
     const locked=await tx.job.updateMany({where:{id:lease.jobId,organizationId:ctx.organizationId,entityId:videoId,kind:"voiceover",status:"running",leaseToken:lease.leaseToken,cancelRequested:false,leaseExpiresAt:{gt:new Date()},payload:serialized},data:{label:"Publishing measured local narration"}});if(locked.count!==1)throw new LeaseLostError("Narration publication refused");
     const fresh=await tx.video.findUnique({where:{id:videoId,organizationId:ctx.organizationId}});if(!fresh||deckFor(fresh).fingerprint!==deck.fingerprint||fresh.authoredSlideNarrationJson)return refuse("Authored narration version changed",409);
     requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(deck,false,tx);
     const saved=await tx.video.updateMany({where:{id:videoId,organizationId:ctx.organizationId,authoredSlideDeckJson:fresh.authoredSlideDeckJson,authoredSlideNarrationJson:null},data:{authoredSlideNarrationJson:JSON.stringify(r),hasVoiceover:true}});if(saved.count!==1)throw Error("Narration publication CAS refused");
   });committed=true;
 }catch(e){
   // A measured slot overflow or missing pinned runtime needs an explicit
   // creator/operator correction, not another expensive synthesis attempt.
   if(e instanceof AuthoredSlidesError||e instanceof LocalNarrationError&&(e.status===400||e.status===503))throw new PermanentJobError(e.message);
   throw e;
 }finally{if(published&&!committed)await remove(key).catch(()=>undefined);await rm(scratch,{recursive:true,force:true}).catch(()=>undefined);}
}
