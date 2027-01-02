import { createHash,randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp,rm,stat as fileStat,copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Video } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx } from "./tenant";
import { currentJobLease, kickQueue, LeaseLostError } from "./queue";
import { JobCancelledError } from "./cancel";
import { lockStudioAdmission } from "./studio-render-queue";
import { gateTierRequest,gateTierRenderQuota } from "./tier-limits";
import { publishLeasedArtifact } from "./render";
import { materialize, stat,remove } from "./storage";
import { canonicalStringify,sha256Hex } from "./canonical";
import {compilePhotoSignalDeckPlans} from "./authored-photo-signal-deck";
import {photoSignalActive,type PhotoSignalPlan} from "./authored-photo-signal";
import {compileGuidedDeckPlans} from "./authored-guided-flow-deck";
import type {GuidedFlowPlan} from "./authored-guided-flow-plan";
import { resolveAuthoredMusicBinding,verifyAuthoredDeckMusic,getApprovedAuthoredMusic,authoredMusicStamp,verifyApprovedAuthoredMusicAdmission } from "./authored-slide-music-service";
import type { AuthoredSlideMusicQc } from "./authored-slide-music";
import { getApprovedAuthoredNarration,authoredNarrationStamp,prepareInheritedNarration,verifyInheritedNarrationAdmission,getMeasuredRetime } from "./authored-slide-narration";
import type { AuthoredSlideNarrationQc } from "./authored-slide-audio";
import { renderAuthoredSlides,type AuthoredDiagramQc,type AuthoredPhotoEditorialQc,type AuthoredGuidedFlowQc,type AuthoredPhotoSignalQc } from "./authored-slide-renderer";
import { AUTHORED_MAX_REVISIONS,authoredSlideLineage,requireCurrentAuthoredSlide,hasAuthoredRevisionLineage } from "./authored-slide-lineage";
import type { StudioRenderTx } from "./studio-render-queue";
import { resolveAuthoredSlideBindings,verifyAuthoredDeckImages } from "./authored-slide-assets";
import { authoredDeckAspect,authoredDeckDimensions,authoredDurationProfile,authoredCaptionAppearance,type AuthoredCaptionAppearance,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,isAuthoredPhotoEditorialRole,photoEditorialBitmapBounds,type AuthoredSlideCaptionCue,type AuthoredSlidesDeck,type AuthoredSlidesState,type AuthoredSlideRevisionHistory } from "./authored-slides-contract";

export { AuthoredSlidesError,authorSlides,readAuthoredSlidesDeck } from "./authored-slides-source";
import { refuse,obj,exact,hex,authorSlides,readAuthoredSlidesDeck } from "./authored-slides-source";
function requireDeck(video:Pick<Video,"authoredSlideDeckJson"|"format"|"renderMode"|"lane"|"hasVoiceover"|"aspectRatio"|"frameRate"|"musicEnabled"|"burnCaptions"|"authoredSlideNarrationJson"|"authoredSlideMusicJson"|"contentPolicy">):AuthoredSlidesDeck{
 if(!video.authoredSlideDeckJson)return refuse("Not an authored slides project",409);
 const deck=readAuthoredSlidesDeck(video.authoredSlideDeckJson);
 if(video.format!=="story"||video.renderMode!=="slides"||video.lane!=="slides"||(isAuthoredNarratedDeck(deck)?video.hasVoiceover!==(video.authoredSlideNarrationJson!==null):video.hasVoiceover||video.authoredSlideNarrationJson!==null)||video.aspectRatio!==authoredDeckAspect(deck)||video.frameRate!==30||video.musicEnabled!==(deck.version===6)||video.burnCaptions!==isAuthoredCaptionedDeck(deck)||deck.version===6&&video.contentPolicy!==null&&video.contentPolicy!=="standard"||deck.version!==6&&video.authoredSlideMusicJson!==null)return refuse("Authored deck state or canvas changed",409);
 return deck;
}
export async function createAuthoredSlides(raw:unknown){
 const ctx=assertCtx("create authored slides");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 const {topic,deck}=authorSlides(raw,await resolveAuthoredSlideBindings(raw),await resolveAuthoredMusicBinding(raw));
 const data={organizationId:ctx.organizationId,topic,title:topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",aspectRatio:authoredDeckAspect(deck),frameRate:30,musicEnabled:deck.version===6,burnCaptions:isAuthoredCaptionedDeck(deck),hasVoiceover:false,authoredSlideDeckJson:JSON.stringify(deck)};
 if(deck.version!==3&&deck.version!==8&&deck.version!==9&&!isAuthoredNarratedDeck(deck))return db.video.create({data});
 return db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   await verifyAuthoredDeckImages(deck,false,tx);await verifyAuthoredDeckMusic(deck,false,tx);
   return tx.video.create({data});
 });
}
const historySelect={id:true,organizationId:true,authoredSlideDeckJson:true,authoredSlideRootId:true,authoredSlideParentId:true,authoredSlideRevision:true,authoredSlideCurrentRootId:true,topic:true,createdAt:true,hasVideo:true} as const;
type HistoryReader=Pick<StudioRenderTx,"video">;
async function authoredHistory(video:Video,reader:HistoryReader=db):Promise<AuthoredSlideRevisionHistory>{
 requireDeck(video);
 if(video.organizationId!==assertCtx("authored deck history").organizationId)return refuse("Deck not found",404);
 const lineage=authoredSlideLineage(video);
 const rows=hasAuthoredRevisionLineage(video)?
   await reader.video.findMany({where:{organizationId:video.organizationId,authoredSlideRootId:lineage.rootId},orderBy:{authoredSlideRevision:"desc"},take:AUTHORED_MAX_REVISIONS+1,select:historySelect}):
   [video];
 if(rows.length===0||rows.length>AUTHORED_MAX_REVISIONS)return refuse("Authored revision history is corrupt",409);
 const ascending=[...rows].reverse();
 const versions=ascending.map((row,i)=>{
   const l=authoredSlideLineage(row);
   if(row.organizationId!==video.organizationId||l.rootId!==lineage.rootId||l.revision!==i+1||l.parentId!==(i?ascending[i-1].id:null)||
      l.current!==(i===ascending.length-1)||!row.authoredSlideDeckJson)return refuse("Authored revision chain is incomplete or corrupt",409);
   const deck=readAuthoredSlidesDeck(row.authoredSlideDeckJson);
   return {videoId:row.id,revision:l.revision,parentId:l.parentId,current:l.current,topic:row.topic,fingerprint:deck.fingerprint,createdAt:row.createdAt.toISOString(),hasVideo:row.hasVideo};
 });
 if(!versions.some(v=>v.videoId===video.id))return refuse("Authored version is missing from its history",409);
 return {rootId:lineage.rootId,currentId:versions[versions.length-1].videoId,versions:versions.reverse()};
}
export async function getAuthoredSlideHistory(video:Video):Promise<AuthoredSlideRevisionHistory>{return authoredHistory(video);}
export async function saveAuthoredSlideRevision(video:Video,raw:unknown,measured?:Awaited<ReturnType<typeof getMeasuredRetime>>):Promise<Video>{
 const ctx=assertCtx("save authored deck revision");
 if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 if(video.organizationId!==ctx.organizationId)return refuse("Deck not found",404);
 const prior=requireDeck(video),lineage=requireCurrentAuthoredSlide(video);
 const body=obj(raw);exact(body,["expectedFingerprint","topic","rows","aspect","voice","captions","music","captionProfile","captionAppearance","durationProfile"]);
 if(typeof body.expectedFingerprint!=="string"||!hex.test(body.expectedFingerprint))return refuse("Expected current deck fingerprint required");
 if(body.expectedFingerprint!==prior.fingerprint)return refuse("Authored version changed; reload the current version",409);
 const input={topic:body.topic,rows:body.rows,aspect:body.aspect===undefined?authoredDeckAspect(prior):body.aspect,...(body.voice!==undefined?{voice:body.voice}:isAuthoredNarratedDeck(prior)?{voice:prior.voice}:{}),...(body.captions!==undefined?{captions:body.captions}:isAuthoredCaptionedDeck(prior)?{captions:true}:{}),...(Object.hasOwn(body,"captionProfile")?{captionProfile:body.captionProfile}:(prior.version===9||prior.version===10||prior.version===11)&&prior.audioMode==="narrated-captioned"&&prior.captionProfile?{captionProfile:prior.captionProfile}:{}),...(Object.hasOwn(body,"captionAppearance")?{captionAppearance:body.captionAppearance}:authoredCaptionAppearance(prior)?{captionAppearance:authoredCaptionAppearance(prior)}:{}),...(Object.hasOwn(body,"durationProfile")?{durationProfile:body.durationProfile}:authoredDurationProfile(prior)?{durationProfile:authoredDurationProfile(prior)}:{}),...(body.music!==undefined?{music:body.music}:prior.version===6?{music:{trackId:prior.music.trackId,gain:prior.music.gain,fadeInSec:prior.music.fadeInSec,fadeOutSec:prior.music.fadeOutSec,duckIntensity:prior.music.duckIntensity}}:{})};
 const {topic,deck}=authorSlides(input,await resolveAuthoredSlideBindings(input),await resolveAuthoredMusicBinding(input));
 if(deck.version===6&&video.contentPolicy!==null&&video.contentPolicy!=="standard")return refuse("Music is not allowed by current content policy",409);
 if(topic===video.topic&&deck.fingerprint===prior.fingerprint)return refuse("No authored changes to save",409);
 const nextId=randomUUID(),inheritance=await prepareInheritedNarration(video,prior,deck,nextId);
 if(measured){if(measured.deck.fingerprint!==prior.fingerprint||measured.next.fingerprint!==deck.fingerprint||inheritance)return refuse("Measured retime revision differs",409);const tier=await gateTierRequest({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,scope:"render"});if(!tier.ok)return refuse(String(tier.body.error),tier.status);}
 const result=await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh)return refuse("Deck not found",404);
   if(deck.version===6&&fresh.contentPolicy!==null&&fresh.contentPolicy!=="standard")return refuse("Music is not allowed by current content policy",409);
   const current=requireCurrentAuthoredSlide(fresh);
   if(current.rootId!==lineage.rootId||current.revision!==lineage.revision||requireDeck(fresh).fingerprint!==body.expectedFingerprint||fresh.topic!==video.topic)
     return refuse("Authored version changed; reload the current version",409);
   const history=await authoredHistory(fresh,tx);
   if(history.currentId!==fresh.id)return refuse("Authored current version changed",409);
   if(history.versions.length>=AUTHORED_MAX_REVISIONS)return refuse("Authored deck revision limit reached (50)",409);
   if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:{in:history.versions.map(v=>v.videoId)},status:{in:["pending","running"]}}}))
     return refuse("Wait for the active authored deck job before saving a revision",409);
   // Replacement of a revoked prior image is allowed, but every new source
   // must pass current approval. Historical playback retains its own checks.
   await verifyAuthoredDeckImages(deck,false,tx);await verifyAuthoredDeckMusic(deck,false,tx);
   if(inheritance){
     const source=await tx.video.findUnique({where:{id:inheritance.sourceId,organizationId:ctx.organizationId}});
     if(!source||fresh.authoredSlideNarrationJson!==inheritance.priorJson||source.authoredSlideNarrationJson!==inheritance.sourceJson||!history.versions.some(v=>v.videoId===source.id))return refuse("Approved narration lineage changed; reload",409);
   }
   if(measured){
     const j=await tx.job.findUnique({where:{id:measured.job.id,organizationId:ctx.organizationId}});if(!j||j.userId!==ctx.userId||j.status!=="done"||j.cancelRequested||j.resultJson!==measured.job.resultJson||j.leaseToken!==measured.job.leaseToken||fresh.authoredSlideNarrationJson)return refuse("Measured retime take changed",409);
     if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,kind:"voiceover",status:{in:["pending","running"]}}}))return refuse("A voiceover job is active",429);
   }
   const updated=await tx.video.updateMany({where:{id:fresh.id,organizationId:ctx.organizationId,authoredSlideDeckJson:fresh.authoredSlideDeckJson,
     authoredSlideRootId:fresh.authoredSlideRootId,authoredSlideRevision:fresh.authoredSlideRevision,authoredSlideCurrentRootId:fresh.authoredSlideCurrentRootId},
     data:{authoredSlideRootId:current.rootId,authoredSlideRevision:current.revision,authoredSlideCurrentRootId:null}});
   if(updated.count!==1)return refuse("Authored revision compare-and-swap refused",409);
   // New Video owns its own artifact and job history. Only the explicit
   // same-clock caption workflow can reference an earlier verified take.
   const next=await tx.video.create({data:{...(inheritance?{id:nextId,authoredSlideNarrationJson:inheritance.json}:{}),organizationId:ctx.organizationId,topic,title:topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",
     aspectRatio:authoredDeckAspect(deck),frameRate:30,musicEnabled:deck.version===6,burnCaptions:isAuthoredCaptionedDeck(deck),hasVoiceover:!!inheritance,...(deck.version===6?{contentPolicy:video.contentPolicy??"standard"}:{}),
     authoredSlideDeckJson:JSON.stringify(deck),authoredSlideRootId:current.rootId,authoredSlideParentId:fresh.id,authoredSlideRevision:current.revision+1,authoredSlideCurrentRootId:current.rootId}});
   if(measured)await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,entityId:next.id,kind:"voiceover",status:"pending",payload:JSON.stringify({authoredNarration:{version:2,deckFingerprint:deck.fingerprint,sourceVideoId:fresh.id,sourceJobId:measured.job.id,sourceTakeFingerprint:measured.take.fingerprint}}),maxAttempts:2}});
   return next;
 });
 if(measured)kickQueue();return result;
}
interface LegacyReceipt {fingerprint:string;sceneRef:string|null;key:string;sha256:string;bytes:number;frames:number;jobId:string;leaseToken:number;}
interface LandscapeReceipt extends LegacyReceipt {version:2;aspect:"16:9";width:1920;height:1080;fps:30;audioStreams:0;blackFrames:0;}
interface ImageReceipt extends LegacyReceipt {version:3;aspect:"16:9"|"9:16";width:1920|1080;height:1080|1920;fps:30;audioStreams:0;blackFrames:0;}
// The v3 fingerprint already covers every bound image's immutable checksum,
// rights snapshot, crop choice and actual dimensions.
interface NarratedReceipt extends LegacyReceipt {version:4;aspect:"16:9"|"9:16";width:1920|1080;height:1080|1920;fps:30;audioStreams:0|1;blackFrames:0;narrationFingerprint?:string;narrationQc?:AuthoredSlideNarrationQc;}
type CaptionQc=import("./authored-slide-captions").AuthoredSlideCaptionQc;
interface CaptionedReceipt extends Omit<NarratedReceipt,"version"|"narrationFingerprint"> {version:5;narrationFingerprint:string;captionFingerprint:string;captionQc:CaptionQc;}
interface PictureSource {videoId:string;sha256:string;}
interface ScoredReceipt extends Omit<NarratedReceipt,"version"> {version:6;captionFingerprint?:string;captionQc?:CaptionQc;musicFingerprint?:string;musicQc?:AuthoredSlideMusicQc;pictureSource?:PictureSource|null;}
interface FocusReceipt extends Omit<ImageReceipt,"version"> {version:8;diagramFocusQc:AuthoredDiagramQc[];}
interface EditorialReceipt extends Omit<NarratedReceipt,"version"> {version:9;aspect:"16:9";captionFingerprint?:string;captionQc?:CaptionQc;photoEditorialQc:AuthoredPhotoEditorialQc[];}
interface GuidedReceipt extends Omit<EditorialReceipt,"version"> {version:10;guidedFlowFingerprint:string;guidedFlowQc:AuthoredGuidedFlowQc[];}
interface SignalReceipt extends Omit<EditorialReceipt,"version"> {version:11;photoSignalFingerprint:string;photoSignalQcs:AuthoredPhotoSignalQc[];guidedFlowFingerprint?:string;guidedFlowQc?:AuthoredGuidedFlowQc[];}
type Receipt=LegacyReceipt|LandscapeReceipt|ImageReceipt|NarratedReceipt|CaptionedReceipt|ScoredReceipt|FocusReceipt|EditorialReceipt|GuidedReceipt|SignalReceipt;
type Receipts=Record<string,Receipt>;
const receiptKeys=["fingerprint","sceneRef","key","sha256","bytes","frames","jobId","leaseToken"];
const landscapeReceiptKeys=["version","aspect","width","height","fps","audioStreams","blackFrames"];
function receiptMap(video:Pick<Video,"authoredSlideArtifactsJson">):Receipts {
 if(!video.authoredSlideArtifactsJson)return {};
 let r:unknown;try{r=JSON.parse(video.authoredSlideArtifactsJson);}catch{return refuse("Corrupt authored artifact receipt",409);}
 return obj(r) as Receipts;
}
const slot=(sceneRef:string|null)=>sceneRef??"final";
function verifyNarrationQc(q:AuthoredSlideNarrationQc|undefined,sha256:string,samples:number){
 return !!q&&Object.keys(q).length===8&&q.sourceSha256===sha256&&q.sourceSamples===samples&&q.audioSamples===samples&&
  Number.isSafeInteger(q.primingSamples)&&q.primingSamples>=0&&q.primingSamples<=4096&&
  Number.isSafeInteger(q.paddingSamples)&&q.paddingSamples>=0&&q.paddingSamples<=1023&&q.decodedSamples===samples+q.paddingSamples&&
  Number.isFinite(q.integratedLUFS)&&q.integratedLUFS>=-18&&q.integratedLUFS<=-14&&Number.isFinite(q.truePeakDBTP)&&q.truePeakDBTP<=-1;
}
function verifyCaptionQc(q:CaptionQc|undefined,frames:number,cues?:number,appearance?:AuthoredCaptionAppearance){return !!q&&Object.keys(q).length===(appearance?9:7)&&q.appearance===appearance&&(appearance?typeof q.minBackdropRecall==="number"&&Number.isFinite(q.minBackdropRecall)&&q.minBackdropRecall>=.99&&q.minBackdropRecall<=1:q.minBackdropRecall===undefined)&&q.contract==="authored-slide-captions-v5"&&q.frameCount===frames&&Number.isSafeInteger(q.cues)&&q.cues>0&&(cues===undefined||q.cues===cues)&&Number.isSafeInteger(q.checkedCueFrames)&&q.checkedCueFrames>=q.cues&&q.checkedCueFrames<=frames&&Number.isSafeInteger(q.checkedClearFrames)&&q.checkedClearFrames>=0&&q.checkedClearFrames<=frames&&Number.isFinite(q.minGlyphRecall)&&q.minGlyphRecall>=.98&&q.minGlyphRecall<=1&&Number.isFinite(q.minPanelRecall)&&q.minPanelRecall>=.95&&q.minPanelRecall<=1;}
function verifyMusicQc(q:AuthoredSlideMusicQc|undefined,samples:number,mix:{mixHash?:string;source?:{sha256:string};audioPacketDigest:string;audioPackets:number;decodedPcmSha256:string},picture:PictureSource|null){return !!q&&Object.keys(q).length===9&&q.mixSha256===(mix.mixHash??mix.source?.sha256)&&q.samples===samples&&q.audioPacketDigest===mix.audioPacketDigest&&q.audioPackets===mix.audioPackets&&q.decodedPcmSha256===mix.decodedPcmSha256&&q.pictureReused===!!picture&&hex.test(q.pictureSourceSha256)&&(!picture||q.pictureSourceSha256===picture.sha256)&&hex.test(q.picturePacketDigest)&&Number.isSafeInteger(q.picturePackets)&&q.picturePackets>0;}
function verifyDiagramFocusQc(q:AuthoredDiagramQc[]|undefined,deck:AuthoredSlidesDeck,sceneRef:string|null):q is AuthoredDiagramQc[] {
 if(deck.version!==8||!Array.isArray(q))return false;
 const expected=deck.rows.filter(r=>r.presentation==="diagram-focus-v1"&&(!sceneRef||r.sceneRef===sceneRef));
 return q.length===expected.length&&q.every((r,i)=>!!r&&Object.keys(r).length===6&&r.sceneRef===expected[i].sceneRef&&r.recipe==="diagram-focus-v1"&&r.checkedFrames===expected[i].durationMs*30/1000&&Number.isFinite(r.minBitmapArea)&&r.minBitmapArea>=1920*1080*.45&&r.minBitmapArea<=1344.1*840.1&&Number.isFinite(r.minTitleGap)&&r.minTitleGap>=12&&r.settledOpacity===1);
}
function verifyPhotoEditorialQc(q:AuthoredPhotoEditorialQc[]|undefined,deck:AuthoredSlidesDeck,sceneRef:string|null):q is AuthoredPhotoEditorialQc[]{
 if(deck.version!==9&&deck.version!==10&&deck.version!==11||!Array.isArray(q))return false;
 const captioned=isAuthoredCaptionedDeck(deck),expected=deck.rows.filter(r=>isAuthoredPhotoEditorialRole(r.presentation)&&(!sceneRef||r.sceneRef===sceneRef));
 return q.length===expected.length&&q.every((r,i)=>{
   const row=expected[i];if(!r||!row.image||!isAuthoredPhotoEditorialRole(row.presentation)||Object.keys(r).length!==9)return false;
   const bounds=photoEditorialBitmapBounds(row.presentation,captioned,row.image);
   return r.sceneRef===row.sceneRef&&r.role===row.presentation&&r.checkedFrames===row.durationMs*30/1000&&Number.isFinite(r.minBitmapArea)&&r.minBitmapArea>=bounds.minArea*.99&&Number.isFinite(r.maxBitmapArea)&&r.maxBitmapArea>=bounds.maxArea*.99&&r.maxBitmapArea<=bounds.maxArea*1.01&&r.maxBitmapArea>r.minBitmapArea&&Number.isFinite(r.minTitleGap)&&r.minTitleGap>=12&&Number.isFinite(r.minContrast)&&r.minContrast>=4.5&&r.settledOpacity===1&&(captioned?typeof r.maxContentBottom==="number"&&Number.isFinite(r.maxContentBottom)&&r.maxContentBottom>0&&r.maxContentBottom<=792:r.maxContentBottom===null);
 });
}
function hasGuided(deck:AuthoredSlidesDeck){return (deck.version===10||deck.version===11)&&deck.rows.some(r=>r.presentation==="guided-flow-v1");}
function guidedBinding(deck:AuthoredSlidesDeck,narration:Awaited<ReturnType<typeof getApprovedAuthoredNarration>>|null){
 if(!hasGuided(deck))return null;
 if(!narration?.captions)return refuse("Approve exact measured narration before guided process rendering",409);
 const result=compileGuidedDeckPlans(deck,deck.rows.filter(r=>r.presentation==="guided-flow-v1").map(r=>r.sceneRef),{...narration,deckFingerprint:deck.fingerprint,captions:narration.captions});
 if(!result.ok)return refuse((result.sceneRef?result.sceneRef+": ":"")+result.reason,409);
 return result;
}
function verifyGuidedQc(q:AuthoredGuidedFlowQc[]|undefined,deck:AuthoredSlidesDeck,sceneRef:string|null,plans?:Readonly<Record<string,GuidedFlowPlan>>):q is AuthoredGuidedFlowQc[]{
 if(!hasGuided(deck)||!Array.isArray(q))return false;
 const expected=deck.rows.filter(r=>r.presentation==="guided-flow-v1"&&(!sceneRef||sceneRef===r.sceneRef));
 return q.length===expected.length&&q.every((r,i)=>!!r&&Object.keys(r).length===4&&r.sceneRef===expected[i].sceneRef&&r.recipe==="guided-flow-v1"&&r.checkedFrames===expected[i].durationMs*30/1000&&hex.test(r.planHash)&&(!plans||!!plans[r.sceneRef]&&r.planHash===sha256Hex(canonicalStringify(plans[r.sceneRef]))));
}
function signalBinding(deck:AuthoredSlidesDeck,narration:Awaited<ReturnType<typeof getApprovedAuthoredNarration>>|null){
 if(deck.version!==11)return null;
 if(!narration?.captions)return refuse("Approve exact measured narration before photo highlight rendering",409);
 const result=compilePhotoSignalDeckPlans(deck,{...narration,deckFingerprint:deck.fingerprint,captions:narration.captions});
 if(!result.ok)return refuse((result.sceneRef?result.sceneRef+": ":"")+result.reason,409);
 return result;
}
function verifyPhotoSignalQc(q:AuthoredPhotoSignalQc[]|undefined,deck:AuthoredSlidesDeck,sceneRef:string|null,plans?:Readonly<Record<string,PhotoSignalPlan>>):q is AuthoredPhotoSignalQc[]{
 if(deck.version!==11||!Array.isArray(q))return false;
 const expected=deck.rows.filter(r=>r.photoSignal&&(!sceneRef||r.sceneRef===sceneRef));
 return q.length===expected.length&&q.every((r,i)=>{
   if(!r||Object.keys(r).length!==5||r.sceneRef!==expected[i].sceneRef||r.recipe!=="photo-signal-v1"||r.checkedFrames!==expected[i].durationMs*30/1000||!Number.isSafeInteger(r.activeFrames)||r.activeFrames<36||r.activeFrames>r.checkedFrames||!hex.test(r.planHash))return false;
   if(!plans)return true;
   const plan=plans[r.sceneRef];if(!plan||r.planHash!==sha256Hex(canonicalStringify(plan)))return false;
   return r.activeFrames===Array.from({length:r.checkedFrames},(_,f)=>photoSignalActive(plan,f*1000/30)).filter(Boolean).length;
 });
}
function artifactReceipt(video:Video,sceneRef:string|null):Receipt|null{
 const deck=requireDeck(video),r=receiptMap(video)[slot(sceneRef)];
 if(!r)return null;
 // Never reinterpret a portrait receipt as landscape or a v2 receipt as
 // historical portrait. The v2 metadata describes the actual verified bytes.
 const expectedKeys=deck.version!==1?[...receiptKeys,...landscapeReceiptKeys,...(isAuthoredCaptionedDeck(deck)?["narrationFingerprint","captionFingerprint","captionQc",...(sceneRef===null?["narrationQc"]:[])]:isAuthoredNarratedDeck(deck)&&sceneRef===null?["narrationFingerprint","narrationQc"]:[]),...(deck.version===6&&sceneRef===null?["musicFingerprint","musicQc","pictureSource"]:[]),...(deck.version===8?["diagramFocusQc"]:[]),...(deck.version===9||deck.version===10||deck.version===11?["photoEditorialQc"]:[]),...(hasGuided(deck)?["guidedFlowFingerprint","guidedFlowQc"]:[]),...(deck.version===11?["photoSignalFingerprint","photoSignalQcs"]:[])]:receiptKeys;
 if(Object.keys(obj(r)).length!==expectedKeys.length||Object.keys(r).some(k=>!expectedKeys.includes(k)))return refuse("Authored artifact receipt version or canvas changed",409);
 if(deck.version!==1){
   const dims=authoredDeckDimensions(deck);
   if(!("version" in r)||r.version!==deck.version||r.aspect!==authoredDeckAspect(deck)||r.width!==dims.width||r.height!==dims.height||r.fps!==30||r.audioStreams!==(isAuthoredNarratedDeck(deck)&&sceneRef===null?1:0)||r.blackFrames!==0)
     return refuse("Authored artifact geometry, source version or silence proof missing or changed",409);
 }
 if(deck.version===8&&(!("diagramFocusQc" in r)||!verifyDiagramFocusQc(r.diagramFocusQc,deck,sceneRef)))return refuse("V8 diagram focus artifact is stale or incomplete",409);
 if((deck.version===9||deck.version===10||deck.version===11)&&(!("photoEditorialQc" in r)||!verifyPhotoEditorialQc(r.photoEditorialQc,deck,sceneRef)))return refuse("V9 photo editorial artifact is stale or incomplete",409);
 if(hasGuided(deck)&&(!("guidedFlowQc" in r)||!verifyGuidedQc(r.guidedFlowQc,deck,sceneRef)||typeof r.guidedFlowFingerprint!=="string"||!hex.test(r.guidedFlowFingerprint)))return refuse("Guided process artifact is stale or incomplete",409);
 if(deck.version===11&&(!("photoSignalQcs" in r)||!verifyPhotoSignalQc(r.photoSignalQcs,deck,sceneRef)||!hex.test(r.photoSignalFingerprint)))return refuse("Photo highlight artifact is stale or incomplete",409);
 if(isAuthoredNarratedDeck(deck)&&(sceneRef===null||isAuthoredCaptionedDeck(deck))){
   const n=authoredNarrationStamp(video,deck),q="narrationQc" in r?r.narrationQc:undefined;
   if(!n?.approved||!("narrationFingerprint" in r)||r.narrationFingerprint!==n.fingerprint||sceneRef===null&&!verifyNarrationQc(q,n.sourceHash,deck.rows.reduce((sum,row)=>sum+row.durationMs*48,0)))return refuse("Narrated artifact receipt is missing or stale",409);
   if(isAuthoredCaptionedDeck(deck)&&(!("captionFingerprint" in r)||!r.captionFingerprint||!hex.test(r.captionFingerprint)||!verifyCaptionQc(r.captionQc,r.frames,undefined,authoredCaptionAppearance(deck))))return refuse("Captioned artifact receipt missing or stale",409);
 }
 if(deck.version===6&&sceneRef===null){
   const m=authoredMusicStamp(video,deck);
   if(!m?.approved||!("musicFingerprint" in r)||r.musicFingerprint!==m.fingerprint||!("pictureSource" in r)||r.pictureSource===undefined||!verifyMusicQc(r.musicQc,deck.rows.reduce((n,r)=>n+r.durationMs*48,0),m,r.pictureSource))return refuse("Soundtrack artifact receipt is stale",409);
 }
 const rows=sceneRef?deck.rows.filter(row=>row.sceneRef===sceneRef):deck.rows;
 const requiredKey=authoredArtifactKey(video.id,deck.fingerprint,sceneRef,r.jobId,r.leaseToken);
 if(r.fingerprint!==deck.fingerprint||r.sceneRef!==sceneRef||!hex.test(r.sha256)||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.frames!==rows.reduce((n,row)=>n+row.durationMs*30/1000,0)||r.key!==requiredKey)return refuse("Authored artifact receipt is stale or corrupt",409);
 return r;
}
function authoredArtifactKey(id:string,fingerprint:string,sceneRef:string|null,jobId:string,leaseToken:number){
 if(!/^[a-zA-Z0-9_-]+$/.test(id)||!hex.test(fingerprint)||!(/^[a-zA-Z0-9_-]+$/.test(jobId))||!Number.isSafeInteger(leaseToken)||leaseToken<1||sceneRef!==null&&!/^s(?:[1-9]|10)$/.test(sceneRef))return refuse("Invalid authored artifact identity",409);
 // Unique per job/lease, so even a stale storage promotion cannot replace a committed artifact.
 return `${id}/authored/${fingerprint}/${slot(sceneRef)}-${jobId}-${leaseToken}.mp4`;
}
export async function authoredSlidesState(video:Video):Promise<AuthoredSlidesState>{
 const deck=requireDeck(video);
 const job=await db.job.findFirst({where:{entityId:video.id,kind:"render"},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{status:true,error:true,progress:true,label:true}});
 // Active poll does metadata/rights checks only; the worker checks actual
 // bytes independently. Settled status and explicit playback verify bytes.
 await verifyAuthoredDeckImages(deck,job?.status!=="pending"&&job?.status!=="running");
 const previewReadyIndices:number[]=[];
 for(const [i,r] of deck.rows.entries()){const a=artifactReceipt(video,r.sceneRef);if(a&&await getBoundAuthoredSlideArtifact(video,r.sceneRef).catch(()=>null))previewReadyIndices.push(i+1);}
 const a=artifactReceipt(video,null);
 const finalReady=!!a&&!!await getBoundAuthoredSlideArtifact(video,null).catch(()=>null);
 return {deck,previewReadyIndices,finalReady,job};
}
export async function getAuthoredSlideArtifact(video:Video,sceneRef:string|null){
 await verifyAuthoredDeckImages(requireDeck(video),true);
 return getBoundAuthoredSlideArtifact(video,sceneRef);
}
async function getBoundAuthoredSlideArtifact(video:Video,sceneRef:string|null){
 const receipt=artifactReceipt(video,sceneRef);if(!receipt)return null;
 const deck=requireDeck(video);
 if(isAuthoredNarratedDeck(deck)&&(sceneRef===null||isAuthoredCaptionedDeck(deck))){const n=await getApprovedAuthoredNarration(video);if(isAuthoredCaptionedDeck(deck)&&(!("captionFingerprint" in receipt)||receipt.captionFingerprint!==n.captions?.fingerprint||!verifyCaptionQc(receipt.captionQc,receipt.frames,n.captions?.cues.filter(c=>!sceneRef||c.sceneRef===sceneRef).length,authoredCaptionAppearance(deck))))return refuse("Caption receipt does not match exact measured narration",409);const guided=guidedBinding(deck,n);if(guided&&(!("guidedFlowFingerprint" in receipt)||receipt.guidedFlowFingerprint!==guided.fingerprint||!verifyGuidedQc(receipt.guidedFlowQc,deck,sceneRef,guided.plans)))return refuse("Guided process receipt does not match exact measured narration",409);const signal=signalBinding(deck,n);if(signal&&(!("photoSignalFingerprint" in receipt)||receipt.photoSignalFingerprint!==signal.fingerprint||!verifyPhotoSignalQc(receipt.photoSignalQcs,deck,sceneRef,signal.plans)))return refuse("Photo highlight receipt does not match approved source and narration",409);}
 if(deck.version===6&&sceneRef===null){const m=await getApprovedAuthoredMusic(video);if(!("musicFingerprint" in receipt)||receipt.musicFingerprint!==m.fingerprint)return refuse("Approved soundtrack changed",409);if(receipt.pictureSource&&!await priorPicture(video,receipt.pictureSource))return refuse("Prior picture source changed",409);}
 const s=await stat(receipt.key);if(!s||s.size!==receipt.bytes)return null;
 const file=await materialize(receipt.key);
 const h=createHash("sha256");for await(const chunk of createReadStream(file))h.update(chunk as Buffer);
 if(h.digest("hex")!==receipt.sha256)return refuse("Authored artifact bytes differ from receipt",409);
 return {key:receipt.key,size:receipt.bytes,fileName:sceneRef?`scene-preview-${sceneRef.slice(1).padStart(2,"0")}.mp4`:"final.mp4"};
}
/** Reuse an earlier exact V4/V5 native picture in this logical deck only.
 * Compare actual visual source specs, aspect, approved narration bytes and
 * derived caption cues (not the V6 deck fingerprint, which includes music).
 * A changed picture simply renders normally; a pinned corrupt source refuses. */
async function priorPicture(video:Video,required?:PictureSource,scratch?:string){
 const deck=requireDeck(video);if(deck.version!==6)return null;
 const lineage=authoredSlideLineage(video);if(lineage.revision<2){if(required)return refuse("Prior picture is outside this lineage",409);return null;}
 const n=await getApprovedAuthoredNarration(video);
 const visual=(d:AuthoredSlidesDeck)=>canonicalStringify({aspect:authoredDeckAspect(d),rows:d.rows.map(r=>({sceneRef:r.sceneRef,durationMs:r.durationMs,spec:r.spec,image:r.image??null})),captioned:isAuthoredCaptionedDeck(d)});
 const candidates=await db.video.findMany({where:{organizationId:video.organizationId,authoredSlideRootId:lineage.rootId,authoredSlideRevision:{lt:lineage.revision},hasVideo:true,...(required?{id:required.videoId}:{})},orderBy:{authoredSlideRevision:"desc"},take:AUTHORED_MAX_REVISIONS});
 for(const old of candidates){const d=requireDeck(old);if(d.version!==4&&d.version!==5)continue;
   if(visual(d)!==visual(deck)||!isAuthoredNarratedDeck(d)||d.voice!==deck.voice||canonicalStringify(d.rows.map(r=>r.narration))!==canonicalStringify(deck.rows.map(r=>r.narration))||authoredNarrationStamp(old,d)?.sourceHash!==n.source.sha256)continue;
   const oldN=await getApprovedAuthoredNarration(old);if(n.source.sha256!==oldN.source.sha256||canonicalStringify(oldN.captions?.cues??null)!==canonicalStringify(n.captions?.cues??null))continue;
   const receipt=artifactReceipt(old,null);if(!receipt||required&&receipt.sha256!==required.sha256)return refuse("Prior picture receipt changed",409);
   const media=await getAuthoredSlideArtifact(old,null);if(!media)return refuse("Prior picture unavailable",409);
   const file=scratch?path.join(scratch,"approved-prior-picture.mp4"):undefined;if(file)await copyFile(await materialize(media.key),file);
   return {binding:{videoId:old.id,sha256:receipt.sha256},frames:receipt.frames,captionQc:"captionQc" in receipt?receipt.captionQc:undefined,file};
 }
 if(required)return refuse("Prior picture no longer matches approved visual/caption/narration identity",409);return null;
}
export interface AuthoredSlidesPayload {fingerprint:string;sceneRef:string|null;narrationFingerprint?:string;captionFingerprint?:string;musicFingerprint?:string;pictureSource?:PictureSource;guidedFlowFingerprint?:string;photoSignalFingerprint?:string;}
export function parseAuthoredSlidesPayload(raw:unknown):AuthoredSlidesPayload{
 const r=obj(raw);exact(r,["fingerprint","sceneRef","narrationFingerprint","captionFingerprint","musicFingerprint","pictureSource","guidedFlowFingerprint","photoSignalFingerprint"]);
 if(typeof r.fingerprint!=="string"||!hex.test(r.fingerprint)||r.sceneRef!==null&&(typeof r.sceneRef!=="string"||!/^s(?:[1-9]|10)$/.test(r.sceneRef)))return refuse("Invalid authored render payload");
 if(r.narrationFingerprint!==undefined&&(typeof r.narrationFingerprint!=="string"||!hex.test(r.narrationFingerprint)))return refuse("Invalid authored narration binding");
 if(r.captionFingerprint!==undefined&&(typeof r.captionFingerprint!=="string"||!hex.test(r.captionFingerprint)))return refuse("Invalid authored caption binding");
 if(r.photoSignalFingerprint!==undefined&&(typeof r.photoSignalFingerprint!=="string"||!hex.test(r.photoSignalFingerprint)))return refuse("Invalid photo highlight binding");
 if(r.guidedFlowFingerprint!==undefined&&(typeof r.guidedFlowFingerprint!=="string"||!hex.test(r.guidedFlowFingerprint)))return refuse("Invalid guided process binding");
 if(r.musicFingerprint!==undefined&&(typeof r.musicFingerprint!=="string"||!hex.test(r.musicFingerprint)))return refuse("Invalid authored soundtrack binding");
 let pictureSource:PictureSource|undefined;if(r.pictureSource!==undefined){const p=obj(r.pictureSource);exact(p,["videoId","sha256"]);if(typeof p.videoId!=="string"||!p.videoId||typeof p.sha256!=="string"||!hex.test(p.sha256))return refuse("Invalid prior picture binding");pictureSource={videoId:p.videoId,sha256:p.sha256};}
 return {fingerprint:r.fingerprint,sceneRef:r.sceneRef as string|null,...(typeof r.narrationFingerprint==="string"?{narrationFingerprint:r.narrationFingerprint}:{}),...(typeof r.captionFingerprint==="string"?{captionFingerprint:r.captionFingerprint}:{}),...(typeof r.musicFingerprint==="string"?{musicFingerprint:r.musicFingerprint}:{}),...(pictureSource?{pictureSource}:{}),...(typeof r.guidedFlowFingerprint==="string"?{guidedFlowFingerprint:r.guidedFlowFingerprint}:{}),...(typeof r.photoSignalFingerprint==="string"?{photoSignalFingerprint:r.photoSignalFingerprint}:{})};
}
export async function enqueueAuthoredSlides(video:Video,payload:AuthoredSlidesPayload){
 const ctx=assertCtx("enqueue authored slides");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 const deck=requireDeck(video);requireCurrentAuthoredSlide(video);
 if(payload.fingerprint!==deck.fingerprint||payload.sceneRef!==null&&!deck.rows.some(r=>r.sceneRef===payload.sceneRef))return refuse("Authored deck changed; reload",409);
 await verifyAuthoredDeckImages(deck,true);
 if(payload.narrationFingerprint!==undefined||payload.captionFingerprint!==undefined||payload.musicFingerprint!==undefined||payload.pictureSource!==undefined||payload.guidedFlowFingerprint!==undefined||payload.photoSignalFingerprint!==undefined)return refuse("Render narration binding is server-owned");
 const narration=isAuthoredNarratedDeck(deck)&&(payload.sceneRef===null||isAuthoredCaptionedDeck(deck))?await getApprovedAuthoredNarration(video):null;
 const guided=guidedBinding(deck,narration),signal=signalBinding(deck,narration);
 const music=deck.version===6&&payload.sceneRef===null?await getApprovedAuthoredMusic(video):null;
 const prior=music?await priorPicture(video):null;
 const sealed:AuthoredSlidesPayload={...payload,...(narration?{narrationFingerprint:narration.fingerprint}:{}) ,...(narration?.captions?{captionFingerprint:narration.captions.fingerprint}:{}) ,...(music?{musicFingerprint:music.fingerprint}:{}) ,...(prior?{pictureSource:prior.binding}:{}),...(guided?{guidedFlowFingerprint:guided.fingerprint}:{}),...(signal?{photoSignalFingerprint:signal.fingerprint}:{})};
 const tier=await gateTierRequest({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,scope:"render"});if(!tier.ok)return refuse(String(tier.body.error),tier.status);
 const result=await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh||requireDeck(fresh).fingerprint!==deck.fingerprint)return refuse("Authored deck changed",409);
   requireCurrentAuthoredSlide(fresh);
   await verifyAuthoredDeckImages(deck,false,tx);await verifyAuthoredDeckMusic(deck,false,tx);
   if(music){if(fresh.authoredSlideMusicJson!==video.authoredSlideMusicJson)return refuse("Soundtrack changed before render admission",409);await verifyApprovedAuthoredMusicAdmission(fresh,tx,music.fingerprint);}
   if(narration){if(fresh.authoredSlideNarrationJson!==video.authoredSlideNarrationJson)return refuse("Narration changed before render admission",409);await verifyInheritedNarrationAdmission(fresh,tx,narration.fingerprint);}
   if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:video.id,status:{in:["pending","running"]}}}))return refuse("A deck job is active",409);
   const r=artifactReceipt(fresh,payload.sceneRef);
   if(r&&await getBoundAuthoredSlideArtifact(fresh,payload.sceneRef).catch(()=>null))return {accepted:false};
   const active=await tx.job.count({where:{organizationId:ctx.organizationId,kind:"render",status:{in:["pending","running"]}}});
   if(active>=4)return refuse("Render queue is full",429);
   if(payload.sceneRef===null){const gate=await gateTierRenderQuota({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,tier:tier.tier,tx});if(!gate.ok)return refuse(String(gate.body.error),gate.status);}
   await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,entityId:video.id,kind:"render",status:"pending",payload:JSON.stringify({authoredSlides:sealed}),maxAttempts:2}});
   return {accepted:true};
 });
 if(result.accepted)kickQueue();
 return result;
}
/** Re-use the same admission lock so deletion cannot race queue admission
 * or finish a live render. Existing storage prefix cleanup is done by the
 * canonical DELETE route only after this tenant-scoped deletion commits. */
export async function deleteAuthoredSlides(video:Video):Promise<void>{
 const ctx=assertCtx("delete authored deck");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 await db.$transaction(async tx=>{
  await lockStudioAdmission(tx,ctx.organizationId);
  const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
  if(!fresh||fresh.authoredSlideDeckJson===null)return refuse("Deck not found",404);
  if(hasAuthoredRevisionLineage(fresh))return refuse("This deck has retained revision history; individual versions cannot be deleted",409);
  if(await tx.job.findFirst({where:{entityId:video.id,organizationId:ctx.organizationId,status:{in:["pending","running"]}}}))return refuse("Cancel the active deck job and wait for it to settle before deleting",409);
  await tx.video.delete({where:{id:video.id,organizationId:ctx.organizationId}});
 });
}
export async function cancelAuthoredSlides(video:Video){
 const ctx=assertCtx("cancel authored slides");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);requireDeck(video);
 return db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);
 const row=await tx.job.findFirst({where:{entityId:video.id,organizationId:ctx.organizationId,kind:{in:["render","voiceover"]},status:{in:["pending","running"]}}});
 if(!row)return refuse("No active authored deck job",409);
 const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
 if(!fresh)return refuse("Deck not found",404);
 if(Object.values(receiptMap(fresh)).some(r=>r.jobId===row.id)||(row.kind==="voiceover"&&(row.payload?.startsWith('{"authoredMusicMix":')?fresh.authoredSlideMusicJson!==null:isAuthoredNarratedDeck(requireDeck(fresh))&&fresh.authoredSlideNarrationJson!==null)))return refuse("Artifact already published; finishing",409);
 const changed=await tx.job.updateMany({where:{id:row.id,organizationId:ctx.organizationId,status:row.status,leaseToken:row.leaseToken},data:{cancelRequested:true,...(row.status==="pending"?{status:"cancelled",endedAt:new Date()}: {})}});
 if(changed.count!==1)return refuse("Deck job changed",409);return {ok:true};
 });
}
export async function runAuthoredSlidesJob(video:Video,raw:unknown):Promise<void>{
 const ctx=assertCtx("authored slides worker"),lease=currentJobLease();if(!lease)throw new Error("Authored deck requires durable lease");
 if(!["owner","admin","editor"].includes(ctx.role))throw new Error("Authored deck editor permission revoked");
 const deck=requireDeck(video),payload=parseAuthoredSlidesPayload(raw);requireCurrentAuthoredSlide(video);
 if(payload.fingerprint!==deck.fingerprint||payload.sceneRef!==null&&!deck.rows.some(r=>r.sceneRef===payload.sceneRef))throw new Error("Authored render binding changed");
 const checkCancelled=async()=>{
   const row=await db.job.findFirst({where:{id:lease.jobId,entityId:video.id,organizationId:ctx.organizationId,kind:"render",status:"running",leaseToken:lease.leaseToken,leaseExpiresAt:{gt:new Date()}}});
   if(!row)throw new LeaseLostError("Authored render lease lost");if(row.cancelRequested)throw new JobCancelledError();
   let persisted:unknown;try{persisted=JSON.parse(row.payload??"null");}catch{throw new Error("Invalid persisted authored render payload");}
   const durable=parseAuthoredSlidesPayload(obj(persisted).authoredSlides);
   if(durable.fingerprint!==payload.fingerprint||durable.sceneRef!==payload.sceneRef||durable.narrationFingerprint!==payload.narrationFingerprint||durable.captionFingerprint!==payload.captionFingerprint||durable.guidedFlowFingerprint!==payload.guidedFlowFingerprint||durable.photoSignalFingerprint!==payload.photoSignalFingerprint||durable.musicFingerprint!==payload.musicFingerprint||canonicalStringify(durable.pictureSource??null)!==canonicalStringify(payload.pictureSource??null))throw new Error("Authored worker payload differs from admitted job");
 };
 await checkCancelled();
 const narratedFinal=isAuthoredNarratedDeck(deck)&&payload.sceneRef===null;
 const narration=narratedFinal||isAuthoredCaptionedDeck(deck)?await getApprovedAuthoredNarration(video):null;
 const guided=guidedBinding(deck,narration),signal=signalBinding(deck,narration);if(payload.guidedFlowFingerprint!==guided?.fingerprint)throw Error("Guided process binding changed");if(payload.photoSignalFingerprint!==signal?.fingerprint)throw Error("Photo highlight binding changed");
 const music=deck.version===6&&narratedFinal?await getApprovedAuthoredMusic(video):null;
 if(payload.musicFingerprint!==music?.fingerprint||payload.pictureSource&&!music)throw Error("Authored soundtrack binding changed");
 if(payload.narrationFingerprint!==narration?.fingerprint||payload.captionFingerprint!==narration?.captions?.fingerprint)throw Error("Authored render narration binding changed");
 await verifyAuthoredDeckImages(deck,false);
 // Generic executor can retry after publication but before marking done. Reuse only exact receipt for this job and verified actual bytes.
 const delivered=artifactReceipt(video,payload.sceneRef);
 if(delivered?.jobId===lease.jobId){await verifyAuthoredDeckImages(deck,true);if(await getBoundAuthoredSlideArtifact(video,payload.sceneRef))return;}
 const scratch=await mkdtemp(path.join(tmpdir(),"authored-slides-job-"));let publishedKey:string|null=null,committed=false;
 try{
  const images=await verifyAuthoredDeckImages(deck,true,db,scratch);
  const approved=narratedFinal?await getApprovedAuthoredNarration(video,scratch):null;
  const mixed=music?await getApprovedAuthoredMusic(video,scratch):null;
  if(mixed&&(!mixed.source.path||mixed.fingerprint!==payload.musicFingerprint))throw Error("Soundtrack source changed");
  const prior=payload.pictureSource?await priorPicture(video,payload.pictureSource,scratch):null;
  if(payload.pictureSource&&!prior?.file)throw Error("Prior picture proof changed");
  if(approved&&(!approved.source.path||approved.fingerprint!==payload.narrationFingerprint))throw Error("Narration binding changed");
  const rendered=await renderAuthoredSlides({videoId:video.id,slides:deck.rows.map(r=>({sceneRef:r.sceneRef,spec:r.spec,frames:r.durationMs*30/1000,...(images.has(r.sceneRef)?{image:images.get(r.sceneRef)}:{})})),brand:null,outputDir:scratch,
   ...(deck.version!==1?{aspect:deck.aspect}:{}),...(deck.version===3||deck.version===8||deck.version===9||deck.version===10||deck.version===11||isAuthoredNarratedDeck(deck)&&images.size?{imageContract:"authored-slide-image-v3" as const}:{}),...(isAuthoredNarratedDeck(deck)?{narrationContract:"authored-slide-narration-v4" as const}:{}),...(authoredDurationProfile(deck)?{durationProfile:authoredDurationProfile(deck)}:{}),...(authoredCaptionAppearance(deck)?{captionAppearance:authoredCaptionAppearance(deck)}:{}),...(isAuthoredCaptionedDeck(deck)?{captionContract:"authored-slide-captions-v5" as const,captions:narration?.captions?.cues as AuthoredSlideCaptionCue[]}:{}),...(deck.version===6?{musicContract:"authored-slide-music-v6" as const}:{}),...(mixed&&mixed.source.path?{musicMix:{...mixed.source,path:mixed.source.path}}:{}),...(prior?.file?{reusePicture:{path:prior.file,sha256:prior.binding.sha256,frames:prior.frames,...(prior.captionQc?{captionQc:prior.captionQc}:{})}}:{}),...(approved&&approved.source.path?{narration:{...approved.source,path:approved.source.path}}:{}),...(payload.sceneRef?{selectedSceneRef:payload.sceneRef}:{}),...(deck.version===8?{diagramFocusScenes:deck.rows.filter(r=>r.presentation==="diagram-focus-v1").map(r=>r.sceneRef)}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.rows.some(r=>isAuthoredPhotoEditorialRole(r.presentation))?{photoEditorialScenes:Object.fromEntries(deck.rows.flatMap(r=>isAuthoredPhotoEditorialRole(r.presentation)?[[r.sceneRef,r.presentation] as const]:[]))}:{}),...(guided?{guidedFlowScenes:guided.plans}:{}),...(signal?{photoSignalScenes:signal.plans}:{}),checkCancelled});
  await checkCancelled();
  const expected=authoredDeckDimensions(deck),selected=payload.sceneRef?deck.rows.filter(r=>r.sceneRef===payload.sceneRef):deck.rows;
  if(rendered.width!==expected.width||rendered.height!==expected.height||rendered.fps!==expected.fps||rendered.audioStreams!==(narratedFinal?1:0)||rendered.blackFrames!==0||
     rendered.frames!==selected.reduce((n,r)=>n+r.durationMs*30/1000,0)||JSON.stringify(rendered.sceneRefs)!==JSON.stringify(selected.map(r=>r.sceneRef)))throw new Error("Authored renderer output differs from admitted canvas, clock or silence proof");
  await verifyAuthoredDeckImages(deck,true);
  if(deck.version===8&&!verifyDiagramFocusQc(rendered.diagramFocusQc,deck,payload.sceneRef))throw Error("V8 diagram focus QC binding changed");
  if((deck.version===9||deck.version===10||deck.version===11)&&!verifyPhotoEditorialQc(rendered.photoEditorialQc??[],deck,payload.sceneRef))throw Error("V9 photo editorial QC binding changed");
  if(guided&&!verifyGuidedQc(rendered.guidedFlowQc,deck,payload.sceneRef,guided.plans))throw Error("Guided process frame proof changed");
  if(signal&&!verifyPhotoSignalQc(rendered.photoSignalQcs,deck,payload.sceneRef,signal.plans))throw Error("Photo highlight frame proof changed");
  if(narratedFinal||isAuthoredCaptionedDeck(deck)){const rechecked=await getApprovedAuthoredNarration(video);if(guided&&guidedBinding(deck,rechecked)?.fingerprint!==guided.fingerprint)throw Error("Guided process measured timing changed");if(signal&&signalBinding(deck,rechecked)?.fingerprint!==signal.fingerprint)throw Error("Photo highlight source or measured timing changed");if(rechecked.fingerprint!==payload.narrationFingerprint||narratedFinal&&!verifyNarrationQc(rendered.narrationQc,rechecked.source.sha256,rechecked.source.samples)||isAuthoredCaptionedDeck(deck)&&(rechecked.captions?.fingerprint!==payload.captionFingerprint||!verifyCaptionQc(rendered.captionQc,rendered.frames,rechecked.captions?.cues.filter(c=>!payload.sceneRef||c.sceneRef===payload.sceneRef).length,authoredCaptionAppearance(deck))))throw Error("Narration/caption QC or binding changed");}
  if(music){const rechecked=await getApprovedAuthoredMusic(video);if(rechecked.fingerprint!==payload.musicFingerprint||!verifyMusicQc(rendered.musicQc,rechecked.source.samples,rechecked,payload.pictureSource??null))throw Error("Final soundtrack packet/sample binding changed");if(payload.pictureSource&&!await priorPicture(video,payload.pictureSource))throw Error("Prior picture source changed");}
  const bytes=(await fileStat(rendered.outputPath)).size;
  const key=authoredArtifactKey(video.id,deck.fingerprint,payload.sceneRef,lease.jobId,lease.leaseToken);
  publishedKey=key;
  await publishLeasedArtifact(video.id,key,rendered.outputPath);
  const stored=await materialize(key);
  const hash=createHash("sha256");for await(const chunk of createReadStream(stored))hash.update(chunk as Buffer);
  if(hash.digest("hex")!==rendered.sha256||(await stat(key))?.size!==bytes)throw new Error("Authored artifact publish verification failed");
  await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const locked=await tx.job.updateMany({where:{id:lease.jobId,entityId:video.id,organizationId:ctx.organizationId,kind:"render",status:"running",leaseToken:lease.leaseToken,cancelRequested:false,payload:JSON.stringify({authoredSlides:payload}),leaseExpiresAt:{gt:new Date()}},data:{label:"Publishing verified authored deck"}});
   if(locked.count!==1)throw new LeaseLostError("Authored render publication refused (cancelled or stale lease)");
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh||requireDeck(fresh).fingerprint!==deck.fingerprint)throw new Error("Authored deck changed before publication");
   requireCurrentAuthoredSlide(fresh);
   if(music){if(fresh.authoredSlideMusicJson!==video.authoredSlideMusicJson)throw Error("Soundtrack approval changed before publication");await verifyApprovedAuthoredMusicAdmission(fresh,tx,music.fingerprint);}
   if(narration){if(fresh.authoredSlideNarrationJson!==video.authoredSlideNarrationJson)throw Error("Narration approval changed before publication");await verifyInheritedNarrationAdmission(fresh,tx,narration.fingerprint);}
   await verifyAuthoredDeckImages(deck,false,tx);
   const common:LegacyReceipt={fingerprint:deck.fingerprint,sceneRef:payload.sceneRef,key,sha256:rendered.sha256,bytes,frames:rendered.frames,jobId:lease.jobId,leaseToken:lease.leaseToken};
   const receipt:Receipt=deck.version===11?{...common,version:11,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,photoEditorialQc:rendered.photoEditorialQc??[],photoSignalFingerprint:signal?.fingerprint??refuse("Missing photo highlight binding",409),photoSignalQcs:rendered.photoSignalQcs??refuse("Missing photo highlight geometry",409),...(guided?{guidedFlowFingerprint:guided.fingerprint,guidedFlowQc:rendered.guidedFlowQc??refuse("Missing guided geometry proof",409)}:{}),narrationFingerprint:payload.narrationFingerprint??refuse("Missing narrated fingerprint",409),captionFingerprint:payload.captionFingerprint??refuse("Missing caption fingerprint",409),captionQc:rendered.captionQc??refuse("Missing caption QC",409),...(narratedFinal?{narrationQc:rendered.narrationQc}:{})}:deck.version===10?{...common,version:10,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,photoEditorialQc:rendered.photoEditorialQc??[],guidedFlowFingerprint:guided?.fingerprint??refuse("Missing guided process binding",409),guidedFlowQc:rendered.guidedFlowQc??refuse("Missing guided geometry proof",409),narrationFingerprint:payload.narrationFingerprint??refuse("Missing narrated fingerprint",409),captionFingerprint:payload.captionFingerprint??refuse("Missing caption fingerprint",409),captionQc:rendered.captionQc??refuse("Missing caption QC",409),...(narratedFinal?{narrationQc:rendered.narrationQc}:{})}:deck.version===9?{...common,version:9,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,photoEditorialQc:rendered.photoEditorialQc??refuse("Missing V9 photo editorial QC",409),...(isAuthoredCaptionedDeck(deck)?{narrationFingerprint:payload.narrationFingerprint??refuse("Missing narrated fingerprint",409),captionFingerprint:payload.captionFingerprint??refuse("Missing caption fingerprint",409),captionQc:rendered.captionQc??refuse("Missing caption QC",409),...(narratedFinal?{narrationQc:rendered.narrationQc}:{})}:{} )}:deck.version===6?{...common,version:6,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,...(narratedFinal||isAuthoredCaptionedDeck(deck)?{narrationFingerprint:payload.narrationFingerprint}:{}),...(isAuthoredCaptionedDeck(deck)?{captionFingerprint:payload.captionFingerprint,captionQc:rendered.captionQc}:{}),...(narratedFinal?{narrationQc:rendered.narrationQc,musicFingerprint:payload.musicFingerprint,musicQc:rendered.musicQc,pictureSource:payload.pictureSource??null}:{})}:deck.version===5?{...common,version:5,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,narrationFingerprint:payload.narrationFingerprint??refuse("Missing narrated fingerprint",409),captionFingerprint:payload.captionFingerprint??refuse("Missing caption fingerprint",409),captionQc:rendered.captionQc??refuse("Missing caption QC",409),...(narratedFinal?{narrationQc:rendered.narrationQc}:{})}:deck.version===4?{...common,version:4,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,...(narratedFinal?{narrationFingerprint:payload.narrationFingerprint,narrationQc:rendered.narrationQc}:{})}:deck.version===8?{...common,version:8,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:0,blackFrames:0,diagramFocusQc:rendered.diagramFocusQc??refuse("Missing V8 focus QC",409)}:deck.version===3?{...common,version:3,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:0,blackFrames:0}:
      deck.version===2?{...common,version:2,aspect:"16:9",width:1920,height:1080,fps:30,audioStreams:0,blackFrames:0}:common;
   const receipts={...receiptMap(fresh),[slot(payload.sceneRef)]:receipt};
   const result=await tx.video.updateMany({where:{id:video.id,organizationId:ctx.organizationId,authoredSlideDeckJson:fresh.authoredSlideDeckJson},data:{authoredSlideArtifactsJson:JSON.stringify(receipts),...(payload.sceneRef===null?{hasVideo:true,videoDuration:rendered.frames/30,status:"ready"}:{})}});
   if(result.count!==1)throw new Error("Authored deck publication CAS refused");
  });
  committed=true;
 }finally{
  if(publishedKey&&!committed)await remove(publishedKey).catch(()=>undefined);
  await rm(scratch,{recursive:true,force:true}).catch(()=>undefined);
 }
}
