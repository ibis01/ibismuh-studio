import { createHash,randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp,rm,stat as fileStat } from "node:fs/promises";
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
import { getApprovedAuthoredNarration,authoredNarrationStamp,prepareInheritedNarration,verifyInheritedNarrationAdmission } from "./authored-slide-narration";
import type { AuthoredSlideNarrationQc } from "./authored-slide-audio";
import { renderAuthoredSlides } from "./authored-slide-renderer";
import { AUTHORED_MAX_REVISIONS,authoredSlideLineage,requireCurrentAuthoredSlide,hasAuthoredRevisionLineage } from "./authored-slide-lineage";
import type { StudioRenderTx } from "./studio-render-queue";
import { resolveAuthoredSlideBindings,verifyAuthoredDeckImages } from "./authored-slide-assets";
import { authoredDeckAspect,authoredDeckDimensions,isAuthoredNarratedDeck,type AuthoredSlideCaptionCue,type AuthoredSlidesDeck,type AuthoredSlidesState,type AuthoredSlideRevisionHistory } from "./authored-slides-contract";

export { AuthoredSlidesError,authorSlides,readAuthoredSlidesDeck } from "./authored-slides-source";
import { refuse,obj,exact,hex,authorSlides,readAuthoredSlidesDeck } from "./authored-slides-source";
function requireDeck(video:Pick<Video,"authoredSlideDeckJson"|"format"|"renderMode"|"lane"|"hasVoiceover"|"aspectRatio"|"frameRate"|"musicEnabled"|"burnCaptions"|"authoredSlideNarrationJson">):AuthoredSlidesDeck{
 if(!video.authoredSlideDeckJson)return refuse("Not an authored slides project",409);
 const deck=readAuthoredSlidesDeck(video.authoredSlideDeckJson);
 if(video.format!=="story"||video.renderMode!=="slides"||video.lane!=="slides"||(isAuthoredNarratedDeck(deck)?video.hasVoiceover!==(video.authoredSlideNarrationJson!==null):video.hasVoiceover||video.authoredSlideNarrationJson!==null)||video.aspectRatio!==authoredDeckAspect(deck)||video.frameRate!==30||video.musicEnabled!==false||video.burnCaptions!==(deck.version===5))return refuse("Authored deck state or canvas changed",409);
 return deck;
}
export async function createAuthoredSlides(raw:unknown){
 const ctx=assertCtx("create authored slides");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 const {topic,deck}=authorSlides(raw,await resolveAuthoredSlideBindings(raw));
 const data={organizationId:ctx.organizationId,topic,title:topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",aspectRatio:authoredDeckAspect(deck),frameRate:30,musicEnabled:false,burnCaptions:deck.version===5,hasVoiceover:false,authoredSlideDeckJson:JSON.stringify(deck)};
 if(deck.version!==3&&!isAuthoredNarratedDeck(deck))return db.video.create({data});
 return db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   await verifyAuthoredDeckImages(deck,false,tx);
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
export async function saveAuthoredSlideRevision(video:Video,raw:unknown):Promise<Video>{
 const ctx=assertCtx("save authored deck revision");
 if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 if(video.organizationId!==ctx.organizationId)return refuse("Deck not found",404);
 const prior=requireDeck(video),lineage=requireCurrentAuthoredSlide(video);
 const body=obj(raw);exact(body,["expectedFingerprint","topic","rows","aspect","voice","captions"]);
 if(typeof body.expectedFingerprint!=="string"||!hex.test(body.expectedFingerprint))return refuse("Expected current deck fingerprint required");
 if(body.expectedFingerprint!==prior.fingerprint)return refuse("Authored version changed; reload the current version",409);
 const input={topic:body.topic,rows:body.rows,aspect:body.aspect===undefined?authoredDeckAspect(prior):body.aspect,...(body.voice!==undefined?{voice:body.voice}:isAuthoredNarratedDeck(prior)?{voice:prior.voice}:{}),...(body.captions!==undefined?{captions:body.captions}:prior.version===5?{captions:true}:{})};
 const {topic,deck}=authorSlides(input,await resolveAuthoredSlideBindings(input));
 if(topic===video.topic&&deck.fingerprint===prior.fingerprint)return refuse("No authored changes to save",409);
 const nextId=randomUUID(),inheritance=await prepareInheritedNarration(video,prior,deck,nextId);
 return db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh)return refuse("Deck not found",404);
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
   await verifyAuthoredDeckImages(deck,false,tx);
   if(inheritance){
     const source=await tx.video.findUnique({where:{id:inheritance.sourceId,organizationId:ctx.organizationId}});
     if(!source||fresh.authoredSlideNarrationJson!==inheritance.priorJson||source.authoredSlideNarrationJson!==inheritance.sourceJson||!history.versions.some(v=>v.videoId===source.id))return refuse("Approved narration lineage changed; reload",409);
   }
   const updated=await tx.video.updateMany({where:{id:fresh.id,organizationId:ctx.organizationId,authoredSlideDeckJson:fresh.authoredSlideDeckJson,
     authoredSlideRootId:fresh.authoredSlideRootId,authoredSlideRevision:fresh.authoredSlideRevision,authoredSlideCurrentRootId:fresh.authoredSlideCurrentRootId},
     data:{authoredSlideRootId:current.rootId,authoredSlideRevision:current.revision,authoredSlideCurrentRootId:null}});
   if(updated.count!==1)return refuse("Authored revision compare-and-swap refused",409);
   // New Video owns its own artifact and job history. Only the explicit
   // same-clock caption workflow can reference an earlier verified take.
   return tx.video.create({data:{...(inheritance?{id:nextId,authoredSlideNarrationJson:inheritance.json}:{}),organizationId:ctx.organizationId,topic,title:topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",
     aspectRatio:authoredDeckAspect(deck),frameRate:30,musicEnabled:false,burnCaptions:deck.version===5,hasVoiceover:!!inheritance,
     authoredSlideDeckJson:JSON.stringify(deck),authoredSlideRootId:current.rootId,authoredSlideParentId:fresh.id,authoredSlideRevision:current.revision+1,authoredSlideCurrentRootId:current.rootId}});
 });
}
interface LegacyReceipt {fingerprint:string;sceneRef:string|null;key:string;sha256:string;bytes:number;frames:number;jobId:string;leaseToken:number;}
interface LandscapeReceipt extends LegacyReceipt {version:2;aspect:"16:9";width:1920;height:1080;fps:30;audioStreams:0;blackFrames:0;}
interface ImageReceipt extends LegacyReceipt {version:3;aspect:"16:9"|"9:16";width:1920|1080;height:1080|1920;fps:30;audioStreams:0;blackFrames:0;}
// The v3 fingerprint already covers every bound image's immutable checksum,
// rights snapshot, crop choice and actual dimensions.
interface NarratedReceipt extends LegacyReceipt {version:4;aspect:"16:9"|"9:16";width:1920|1080;height:1080|1920;fps:30;audioStreams:0|1;blackFrames:0;narrationFingerprint?:string;narrationQc?:AuthoredSlideNarrationQc;}
interface CaptionQc {contract:"authored-slide-captions-v5";cues:number;checkedCueFrames:number;checkedClearFrames:number;minGlyphRecall:number;minPanelRecall:number;frameCount:number;}
interface CaptionedReceipt extends Omit<NarratedReceipt,"version"|"narrationFingerprint"> {version:5;narrationFingerprint:string;captionFingerprint:string;captionQc:CaptionQc;}
type Receipt=LegacyReceipt|LandscapeReceipt|ImageReceipt|NarratedReceipt|CaptionedReceipt;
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
function verifyCaptionQc(q:CaptionQc|undefined,frames:number,cues?:number){return !!q&&Object.keys(q).length===7&&q.contract==="authored-slide-captions-v5"&&q.frameCount===frames&&Number.isSafeInteger(q.cues)&&q.cues>0&&(cues===undefined||q.cues===cues)&&Number.isSafeInteger(q.checkedCueFrames)&&q.checkedCueFrames>=q.cues&&q.checkedCueFrames<=frames&&Number.isSafeInteger(q.checkedClearFrames)&&q.checkedClearFrames>=0&&q.checkedClearFrames<=frames&&Number.isFinite(q.minGlyphRecall)&&q.minGlyphRecall>=.98&&q.minGlyphRecall<=1&&Number.isFinite(q.minPanelRecall)&&q.minPanelRecall>=.95&&q.minPanelRecall<=1;}
function artifactReceipt(video:Video,sceneRef:string|null):Receipt|null{
 const deck=requireDeck(video),r=receiptMap(video)[slot(sceneRef)];
 if(!r)return null;
 // Never reinterpret a portrait receipt as landscape or a v2 receipt as
 // historical portrait. The v2 metadata describes the actual verified bytes.
 const expectedKeys=deck.version!==1?[...receiptKeys,...landscapeReceiptKeys,...(deck.version===5?["narrationFingerprint","captionFingerprint","captionQc",...(sceneRef===null?["narrationQc"]:[])]:deck.version===4&&sceneRef===null?["narrationFingerprint","narrationQc"]:[])]:receiptKeys;
 if(Object.keys(obj(r)).length!==expectedKeys.length||Object.keys(r).some(k=>!expectedKeys.includes(k)))return refuse("Authored artifact receipt version or canvas changed",409);
 if(deck.version!==1){
   const dims=authoredDeckDimensions(deck);
   if(!("version" in r)||r.version!==deck.version||r.aspect!==authoredDeckAspect(deck)||r.width!==dims.width||r.height!==dims.height||r.fps!==30||r.audioStreams!==(isAuthoredNarratedDeck(deck)&&sceneRef===null?1:0)||r.blackFrames!==0)
     return refuse("Authored artifact geometry, source version or silence proof missing or changed",409);
 }
 if(isAuthoredNarratedDeck(deck)&&(sceneRef===null||deck.version===5)){
   const n=authoredNarrationStamp(video,deck),q="narrationQc" in r?r.narrationQc:undefined;
   if(!n?.approved||!("narrationFingerprint" in r)||r.narrationFingerprint!==n.fingerprint||sceneRef===null&&!verifyNarrationQc(q,n.sourceHash,deck.rows.reduce((sum,row)=>sum+row.durationMs*48,0)))return refuse("Narrated artifact receipt is missing or stale",409);
   if(deck.version===5&&(!("captionFingerprint" in r)||!hex.test(r.captionFingerprint)||!verifyCaptionQc(r.captionQc,r.frames)))return refuse("Captioned artifact receipt missing or stale",409);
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
 if(isAuthoredNarratedDeck(deck)&&(sceneRef===null||deck.version===5)){const n=await getApprovedAuthoredNarration(video);if(deck.version===5&&(!("captionFingerprint" in receipt)||receipt.captionFingerprint!==n.captions?.fingerprint||!verifyCaptionQc(receipt.captionQc,receipt.frames,n.captions?.cues.filter(c=>!sceneRef||c.sceneRef===sceneRef).length)))return refuse("Caption receipt does not match exact measured narration",409);}
 const s=await stat(receipt.key);if(!s||s.size!==receipt.bytes)return null;
 const file=await materialize(receipt.key);
 const h=createHash("sha256");for await(const chunk of createReadStream(file))h.update(chunk as Buffer);
 if(h.digest("hex")!==receipt.sha256)return refuse("Authored artifact bytes differ from receipt",409);
 return {key:receipt.key,size:receipt.bytes,fileName:sceneRef?`scene-preview-${sceneRef.slice(1).padStart(2,"0")}.mp4`:"final.mp4"};
}
export interface AuthoredSlidesPayload {fingerprint:string;sceneRef:string|null;narrationFingerprint?:string;captionFingerprint?:string;}
export function parseAuthoredSlidesPayload(raw:unknown):AuthoredSlidesPayload{
 const r=obj(raw);exact(r,["fingerprint","sceneRef","narrationFingerprint","captionFingerprint"]);
 if(typeof r.fingerprint!=="string"||!hex.test(r.fingerprint)||r.sceneRef!==null&&(typeof r.sceneRef!=="string"||!/^s(?:[1-9]|10)$/.test(r.sceneRef)))return refuse("Invalid authored render payload");
 if(r.narrationFingerprint!==undefined&&(typeof r.narrationFingerprint!=="string"||!hex.test(r.narrationFingerprint)))return refuse("Invalid authored narration binding");
 if(r.captionFingerprint!==undefined&&(typeof r.captionFingerprint!=="string"||!hex.test(r.captionFingerprint)))return refuse("Invalid authored caption binding");
 return {fingerprint:r.fingerprint,sceneRef:r.sceneRef as string|null,...(typeof r.narrationFingerprint==="string"?{narrationFingerprint:r.narrationFingerprint}:{}),...(typeof r.captionFingerprint==="string"?{captionFingerprint:r.captionFingerprint}:{})};
}
export async function enqueueAuthoredSlides(video:Video,payload:AuthoredSlidesPayload){
 const ctx=assertCtx("enqueue authored slides");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 const deck=requireDeck(video);requireCurrentAuthoredSlide(video);
 if(payload.fingerprint!==deck.fingerprint||payload.sceneRef!==null&&!deck.rows.some(r=>r.sceneRef===payload.sceneRef))return refuse("Authored deck changed; reload",409);
 await verifyAuthoredDeckImages(deck,true);
 if(payload.narrationFingerprint!==undefined||payload.captionFingerprint!==undefined)return refuse("Render narration binding is server-owned");
 const narration=isAuthoredNarratedDeck(deck)&&(payload.sceneRef===null||deck.version===5)?await getApprovedAuthoredNarration(video):null;
 const sealed:AuthoredSlidesPayload={...payload,...(narration?{narrationFingerprint:narration.fingerprint}:{}) ,...(narration?.captions?{captionFingerprint:narration.captions.fingerprint}:{})};
 const tier=await gateTierRequest({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,scope:"render"});if(!tier.ok)return refuse(String(tier.body.error),tier.status);
 const result=await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const fresh=await tx.video.findUnique({where:{id:video.id,organizationId:ctx.organizationId}});
   if(!fresh||requireDeck(fresh).fingerprint!==deck.fingerprint)return refuse("Authored deck changed",409);
   requireCurrentAuthoredSlide(fresh);
   await verifyAuthoredDeckImages(deck,false,tx);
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
 if(Object.values(receiptMap(fresh)).some(r=>r.jobId===row.id)||(row.kind==="voiceover"&&isAuthoredNarratedDeck(requireDeck(fresh))&&fresh.authoredSlideNarrationJson!==null))return refuse("Artifact already published; finishing",409);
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
   if(durable.fingerprint!==payload.fingerprint||durable.sceneRef!==payload.sceneRef||durable.narrationFingerprint!==payload.narrationFingerprint||durable.captionFingerprint!==payload.captionFingerprint)throw new Error("Authored worker payload differs from admitted job");
 };
 await checkCancelled();
 const narratedFinal=isAuthoredNarratedDeck(deck)&&payload.sceneRef===null;
 const narration=narratedFinal||deck.version===5?await getApprovedAuthoredNarration(video):null;
 if(payload.narrationFingerprint!==narration?.fingerprint||payload.captionFingerprint!==narration?.captions?.fingerprint)throw Error("Authored render narration binding changed");
 await verifyAuthoredDeckImages(deck,false);
 // Generic executor can retry after publication but before marking done. Reuse only exact receipt for this job and verified actual bytes.
 const delivered=artifactReceipt(video,payload.sceneRef);
 if(delivered?.jobId===lease.jobId){await verifyAuthoredDeckImages(deck,true);if(await getBoundAuthoredSlideArtifact(video,payload.sceneRef))return;}
 const scratch=await mkdtemp(path.join(tmpdir(),"authored-slides-job-"));let publishedKey:string|null=null,committed=false;
 try{
  const images=await verifyAuthoredDeckImages(deck,true,db,scratch);
  const approved=narratedFinal?await getApprovedAuthoredNarration(video,scratch):null;
  if(approved&&(!approved.source.path||approved.fingerprint!==payload.narrationFingerprint))throw Error("Narration binding changed");
  const rendered=await renderAuthoredSlides({videoId:video.id,slides:deck.rows.map(r=>({sceneRef:r.sceneRef,spec:r.spec,frames:r.durationMs*30/1000,...(images.has(r.sceneRef)?{image:images.get(r.sceneRef)}:{})})),brand:null,outputDir:scratch,
   ...(deck.version!==1?{aspect:deck.aspect}:{}),...(deck.version===3||isAuthoredNarratedDeck(deck)&&images.size?{imageContract:"authored-slide-image-v3" as const}:{}),...(isAuthoredNarratedDeck(deck)?{narrationContract:"authored-slide-narration-v4" as const}:{}),...(deck.version===5?{captionContract:"authored-slide-captions-v5" as const,captions:narration?.captions?.cues as AuthoredSlideCaptionCue[]}:{}),...(approved&&approved.source.path?{narration:{...approved.source,path:approved.source.path}}:{}),...(payload.sceneRef?{selectedSceneRef:payload.sceneRef}:{}),checkCancelled});
  await checkCancelled();
  const expected=authoredDeckDimensions(deck),selected=payload.sceneRef?deck.rows.filter(r=>r.sceneRef===payload.sceneRef):deck.rows;
  if(rendered.width!==expected.width||rendered.height!==expected.height||rendered.fps!==expected.fps||rendered.audioStreams!==(narratedFinal?1:0)||rendered.blackFrames!==0||
     rendered.frames!==selected.reduce((n,r)=>n+r.durationMs*30/1000,0)||JSON.stringify(rendered.sceneRefs)!==JSON.stringify(selected.map(r=>r.sceneRef)))throw new Error("Authored renderer output differs from admitted canvas, clock or silence proof");
  await verifyAuthoredDeckImages(deck,true);
  if(narratedFinal||deck.version===5){const rechecked=await getApprovedAuthoredNarration(video);if(rechecked.fingerprint!==payload.narrationFingerprint||narratedFinal&&!verifyNarrationQc(rendered.narrationQc,rechecked.source.sha256,rechecked.source.samples)||deck.version===5&&(rechecked.captions?.fingerprint!==payload.captionFingerprint||!verifyCaptionQc(rendered.captionQc,rendered.frames,rechecked.captions?.cues.filter(c=>!payload.sceneRef||c.sceneRef===payload.sceneRef).length)))throw Error("Narration/caption QC or binding changed");}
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
   if(narration){if(fresh.authoredSlideNarrationJson!==video.authoredSlideNarrationJson)throw Error("Narration approval changed before publication");await verifyInheritedNarrationAdmission(fresh,tx,narration.fingerprint);}
   await verifyAuthoredDeckImages(deck,false,tx);
   const common:LegacyReceipt={fingerprint:deck.fingerprint,sceneRef:payload.sceneRef,key,sha256:rendered.sha256,bytes,frames:rendered.frames,jobId:lease.jobId,leaseToken:lease.leaseToken};
   const receipt:Receipt=deck.version===5?{...common,version:5,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,narrationFingerprint:payload.narrationFingerprint??refuse("Missing narrated fingerprint",409),captionFingerprint:payload.captionFingerprint??refuse("Missing caption fingerprint",409),captionQc:rendered.captionQc??refuse("Missing caption QC",409),...(narratedFinal?{narrationQc:rendered.narrationQc}:{})}:deck.version===4?{...common,version:4,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:narratedFinal?1:0,blackFrames:0,...(narratedFinal?{narrationFingerprint:payload.narrationFingerprint,narrationQc:rendered.narrationQc}:{})}:deck.version===3?{...common,version:3,aspect:deck.aspect,width:expected.width,height:expected.height,fps:30,audioStreams:0,blackFrames:0}:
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
