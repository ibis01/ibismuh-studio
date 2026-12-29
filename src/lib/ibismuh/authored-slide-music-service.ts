// SL01E3: existing explicitly approved V3 workshop track + existing shared
// audio mixer. A durable whole-mix audition is independently approved before
// final delivery; no provider, new composition or mutable legacy track path.
import { createHash } from "node:crypto";
import { mkdtemp,readFile,writeFile,rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import type { Video,MusicTrack } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx } from "./tenant";
import { currentJobLease,kickQueue,LeaseLostError } from "./queue";
import { PermanentJobError } from "./permanent-failure";
import { JobCancelledError } from "./cancel";
import { lockStudioAdmission,type StudioRenderTx } from "./studio-render-queue";
import { gateTierRequest } from "./tier-limits";
import { publishLeasedArtifact } from "./render";
import { get,stat,remove } from "./storage";
import { canonicalStringify } from "./canonical";
import { readOriginalMusicBytes } from "./studio-original-music";
import { ORIGINAL_MUSIC_PROVIDER_V3 } from "./original-music-recipe";
import { rightsFingerprint,validateClassicTrackMetadata,verifyClassicTrackAudio } from "./studio-music";
import { renderStudioMusicMix } from "./studio-audio-mix";
import { type AuthoredSlideNarrationQc } from "./authored-slide-audio";
import { verifyPreparedAuthoredSlideMusic } from "./authored-slide-music";
import { AuthoredSlidesError,readAuthoredSlidesDeck,parseAuthoredMusicControls,refuse,obj,exact,hex } from "./authored-slides-source";
import { requireCurrentAuthoredSlide } from "./authored-slide-lineage";
import { verifyAuthoredDeckImages } from "./authored-slide-assets";
import { getApprovedAuthoredNarration,verifyInheritedNarrationAdmission } from "./authored-slide-narration";
import type { AuthoredSlideMusicTrackBinding,AuthoredSlideMusicTrackDTO,AuthoredSlideMusicState,AuthoredSlidesDeck,AuthoredSlidesDeckV6 } from "./authored-slides-contract";
const hash=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const durationMs=(d:AuthoredSlidesDeck)=>d.rows.reduce((n,r)=>n+r.durationMs,0);
const active={in:["pending","running"]};
const jobPrefix='{"authoredMusicMix":';
const maxMixBytes=4*1024*1024;
function policyAllowsMusic(v:Video){return v.contentPolicy===null||v.contentPolicy==="standard";}
function writer(){const ctx=assertCtx("authored soundtrack");if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);return ctx;}
function stamp(track:MusicTrack):AuthoredSlideMusicTrackBinding{
 if(!track.storageFingerprint||!hex.test(track.storageFingerprint)||!Number.isSafeInteger(track.durationSec*48000))return refuse("Invalid original V3 track source",409);
 return {trackId:track.id,trackHash:track.storageFingerprint,rightsFingerprint:hash(canonicalStringify({rights:rightsFingerprint(track),provenance:track.provenanceJson})),name:track.name,licenseType:track.licenseType,licenseUrl:track.licenseUrl,attributionText:track.attributionText,sourceSamples:track.durationSec*48000};
}
async function trackMetadata(id:string,totalMs:number,tx:StudioRenderTx=db){
 const track=await tx.musicTrack.findFirst({where:{id,organizationId:assertCtx("authored music track").organizationId,sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3}});if(!track)return refuse("Approved original V3 track unavailable",404);
 try{await validateClassicTrackMetadata(track,totalMs,tx);}catch{return refuse("Approved original V3 track rights or duration unavailable",409);}
 return {track,binding:stamp(track)};
}
async function actualTrack(track:MusicTrack,totalMs:number,scratch:string){
 let bytes:Buffer;try{bytes=await readOriginalMusicBytes(track);}catch{return refuse("Approved original V3 bytes unavailable or changed",409);}
 if(hash(bytes)!==track.storageFingerprint)return refuse("Approved original V3 bytes changed",409);
 const file=path.join(scratch,"approved-authored-bed.flac");await writeFile(file,bytes,{flag:"wx",mode:0o600});
 try{await verifyClassicTrackAudio(track,file,totalMs);}catch{return refuse("Approved V3 source sample clock differs or is too short",409);}
 return file;
}
export async function listAuthoredSlideTracks():Promise<AuthoredSlideMusicTrackDTO[]>{
 const rows=await db.musicTrack.findMany({where:{organizationId:assertCtx("authored music tracks").organizationId,sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3,isActive:true,durationSec:{gte:60}},orderBy:[{createdAt:"desc"},{id:"asc"}],take:24});
 const tracks:AuthoredSlideMusicTrackDTO[]=[];
 for(const row of rows){try{await validateClassicTrackMetadata(row,60000);tracks.push({id:row.id,name:row.name,durationSec:row.durationSec,licenseType:row.licenseType,attributionText:row.attributionText,previewUrl:`/api/music/${row.id}/audio`});}catch{/* metadata unavailable, never recommend */}}
 return tracks;
}
export async function resolveAuthoredMusicBinding(raw:unknown){
 const p=obj(raw);if(p.music===undefined||p.music===null)return undefined;
 const controls=parseAuthoredMusicControls(p.music);
 if(!Array.isArray(p.rows)||p.rows.length<8||p.rows.length>10)return refuse("Music requires 8–10 authored narrated slides");
 const totalMs=p.rows.reduce((n,r)=>{const ms=obj(r).durationMs;if(typeof ms!=="number"||!Number.isInteger(ms)||ms<6000||ms>12000||ms%1000)return refuse("Invalid authored slide clock");return n+ms;},0);
 if(totalMs<60000||totalMs>90000)return refuse("Music requires a 60–90s program");
 const {track,binding}=await trackMetadata(controls.trackId,totalMs);const scratch=await mkdtemp(path.join(tmpdir(),"authored-bed-verify-"));
 try{await actualTrack(track,totalMs,scratch);return binding;}finally{await rm(scratch,{recursive:true,force:true});}
}
export async function verifyAuthoredDeckMusic(deck:AuthoredSlidesDeck,verifyBytes:boolean,tx:StudioRenderTx=db,scratch?:string){
 if(deck.version!==6)return null;
 const {track,binding}=await trackMetadata(deck.music.trackId,durationMs(deck),tx);
 if(canonicalStringify(binding)!==canonicalStringify(deck.music.serverBoundTrack))return refuse("Authored music rights or source changed; revise the deck",409);
 if(!verifyBytes)return null;
 const work=scratch??await mkdtemp(path.join(tmpdir(),"authored-bed-verify-"));
 try{const file=await actualTrack(track,durationMs(deck),work);return scratch?file:null;}finally{if(!scratch)await rm(work,{recursive:true,force:true});}
}
function deckFor(v:Video):AuthoredSlidesDeckV6{
 if(v.organizationId!==assertCtx("authored soundtrack").organizationId||!v.authoredSlideDeckJson)return refuse("Deck not found",404);
 const d=readAuthoredSlidesDeck(v.authoredSlideDeckJson);
 if(d.version!==6||!v.musicEnabled||!policyAllowsMusic(v)||v.burnCaptions!==(d.captionMode==="burned")||v.lane!=="slides"||v.renderMode!=="slides"||v.format!=="story"||v.aspectRatio!==d.aspect||v.frameRate!==30)return refuse("Explicit V6 standard-policy soundtrack required",409);return d;
}
interface MixJobPayload {version:1;deckFingerprint:string;narrationFingerprint:string;}
function parsePayload(raw:unknown):MixJobPayload{const p=obj(raw);exact(p,["version","deckFingerprint","narrationFingerprint"]);if(p.version!==1||typeof p.deckFingerprint!=="string"||!hex.test(p.deckFingerprint)||typeof p.narrationFingerprint!=="string"||!hex.test(p.narrationFingerprint))return refuse("Invalid authored music job binding",409);return {version:1,deckFingerprint:p.deckFingerprint,narrationFingerprint:p.narrationFingerprint};}
function mixKey(videoId:string,deckFingerprint:string,jobId:string,leaseToken:number){if(!/^[a-zA-Z0-9_-]+$/.test(videoId)||!hex.test(deckFingerprint)||!/^[a-zA-Z0-9_-]+$/.test(jobId)||!Number.isSafeInteger(leaseToken)||leaseToken<1)return refuse("Invalid authored mix identity",409);return `${videoId}/authored/${deckFingerprint}/music-${jobId}-${leaseToken}.m4a`;}
interface MixBinding {version:1;deckFingerprint:string;narrationFingerprint:string;narrationHash:string;trackHash:string;rightsFingerprint:string;mixHash:string;bytes:number;key:string;jobId:string;leaseToken:number;qc:AuthoredSlideNarrationQc;audioPacketDigest:string;audioPackets:number;decodedPcmSha256:string;}
interface MixReceipt extends MixBinding {fingerprint:string;approval:null|{actorId:string;approvedAt:string};}
function validQc(q:AuthoredSlideNarrationQc,sha:string,samples:number){return !!q&&Object.keys(q).length===8&&q.sourceSha256===sha&&q.sourceSamples===samples&&q.audioSamples===samples&&Number.isSafeInteger(q.primingSamples)&&q.primingSamples>=0&&q.primingSamples<=4096&&Number.isSafeInteger(q.paddingSamples)&&q.paddingSamples>=0&&q.paddingSamples<=1023&&q.decodedSamples===samples+q.paddingSamples&&Number.isFinite(q.integratedLUFS)&&q.integratedLUFS>=-18&&q.integratedLUFS<=-14&&Number.isFinite(q.truePeakDBTP)&&q.truePeakDBTP<=-1;}
function readReceipt(v:Video,d:AuthoredSlidesDeckV6):MixReceipt|null{
 if(!v.authoredSlideMusicJson)return null;
 let r:MixReceipt;try{r=JSON.parse(v.authoredSlideMusicJson);}catch{return refuse("Corrupt authored soundtrack receipt",409);}
 exact(obj(r),["version","deckFingerprint","narrationFingerprint","narrationHash","trackHash","rightsFingerprint","mixHash","bytes","key","jobId","leaseToken","qc","audioPacketDigest","audioPackets","decodedPcmSha256","fingerprint","approval"]);
 const {fingerprint,approval,...binding}=r;
 if(r.version!==1||r.deckFingerprint!==d.fingerprint||!hex.test(r.narrationFingerprint)||!hex.test(r.narrationHash)||r.trackHash!==d.music.serverBoundTrack.trackHash||r.rightsFingerprint!==d.music.serverBoundTrack.rightsFingerprint||!hex.test(r.mixHash)||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>maxMixBytes||r.key!==mixKey(v.id,d.fingerprint,r.jobId,r.leaseToken)||hash(canonicalStringify(binding))!==fingerprint||!validQc(r.qc,r.mixHash,durationMs(d)*48)||!hex.test(r.audioPacketDigest)||!Number.isSafeInteger(r.audioPackets)||r.audioPackets<1||!hex.test(r.decodedPcmSha256))return refuse("Authored soundtrack receipt changed",409);
 if(approval!==null&&(!approval||Object.keys(approval).length!==2||typeof approval.actorId!=="string"||!approval.actorId||typeof approval.approvedAt!=="string"||!Number.isFinite(Date.parse(approval.approvedAt))))return refuse("Invalid soundtrack approval",409);
 return r;
}
export function authoredMusicStamp(v:Video,d:AuthoredSlidesDeckV6){const r=readReceipt(v,d);return r?{fingerprint:r.fingerprint,mixHash:r.mixHash,approved:!!r.approval,audioPacketDigest:r.audioPacketDigest,audioPackets:r.audioPackets,decodedPcmSha256:r.decodedPcmSha256}:null;}
async function mixBytes(r:MixReceipt){if((await stat(r.key))?.size!==r.bytes)return refuse("Prepared music mix missing or changed",409);const bytes=await get(r.key);if(bytes.length!==r.bytes||hash(bytes)!==r.mixHash)return refuse("Prepared music mix bytes changed",409);return bytes;}
async function measuredBinding(v:Video,d:AuthoredSlidesDeckV6,r:MixReceipt){const n=await getApprovedAuthoredNarration(v);if(n.fingerprint!==r.narrationFingerprint||n.source.sha256!==r.narrationHash)return refuse("Soundtrack narration binding changed",409);await verifyAuthoredDeckImages(d,true);await verifyAuthoredDeckMusic(d,true);return mixBytes(r);}
export async function authoredMusicState(v:Video):Promise<AuthoredSlideMusicState>{const d=deckFor(v),job=await db.job.findFirst({where:{entityId:v.id,kind:"voiceover",payload:{startsWith:jobPrefix}},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{status:true,error:true,progress:true,label:true}}),r=readReceipt(v,d);
 if(r)await measuredBinding(v,d,r);else await verifyAuthoredDeckMusic(d,false);
 return {mix:r?{fingerprint:r.fingerprint,approved:!!r.approval,audioUrl:`/api/videos/${v.id}/authored-slides/music/audio`,trackName:d.music.serverBoundTrack.name,qc:r.qc}:null,job};}
export async function getAuthoredMusicBytes(v:Video){const d=deckFor(v),r=readReceipt(v,d);if(!r)return refuse("No prepared soundtrack yet",404);return measuredBinding(v,d,r);}
export async function getApprovedAuthoredMusic(v:Video,scratch?:string){const d=deckFor(v),r=readReceipt(v,d);if(!r?.approval)return refuse("Approve the exact whole soundtrack audition before final render",409);const bytes=await measuredBinding(v,d,r);const file=scratch?path.join(scratch,"approved-authored-mix.m4a"):undefined;if(file)await writeFile(file,bytes,{flag:"wx",mode:0o600});return {fingerprint:r.fingerprint,qc:r.qc,source:{path:file,sha256:r.mixHash,samples:durationMs(d)*48},audioPacketDigest:r.audioPacketDigest,audioPackets:r.audioPackets,decodedPcmSha256:r.decodedPcmSha256};}
export async function verifyApprovedAuthoredMusicAdmission(v:Video,tx:StudioRenderTx,fingerprint:string){const d=deckFor(v),r=readReceipt(v,d);if(!r?.approval||r.fingerprint!==fingerprint)return refuse("Prepared soundtrack approval changed",409);await verifyAuthoredDeckMusic(d,false,tx);await verifyInheritedNarrationAdmission(v,tx,r.narrationFingerprint);}
export async function enqueueAuthoredMusic(v:Video,expectedFingerprint:unknown){const ctx=writer(),d=deckFor(v);requireCurrentAuthoredSlide(v);if(expectedFingerprint!==d.fingerprint||v.authoredSlideMusicJson)return refuse("Deck or prepared mix changed; revise to change music",409);
 const n=await getApprovedAuthoredNarration(v);await verifyAuthoredDeckImages(d,true);await verifyAuthoredDeckMusic(d,true);
 const tier=await gateTierRequest({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,scope:"render"});if(!tier.ok)return refuse(String(tier.body.error),tier.status);
 await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);const fresh=await tx.video.findUnique({where:{id:v.id,organizationId:ctx.organizationId}});if(!fresh||deckFor(fresh).fingerprint!==d.fingerprint||fresh.authoredSlideMusicJson||fresh.authoredSlideNarrationJson!==v.authoredSlideNarrationJson)return refuse("Soundtrack source changed",409);requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(d,false,tx);await verifyAuthoredDeckMusic(d,false,tx);await verifyInheritedNarrationAdmission(fresh,tx,n.fingerprint);
 if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:v.id,status:active}}))return refuse("A deck job is active",409);
 if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,kind:"voiceover",status:active}}))return refuse("A voice/audio job is active for this organization",429);
 const payload:MixJobPayload={version:1,deckFingerprint:d.fingerprint,narrationFingerprint:n.fingerprint};await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,entityId:v.id,kind:"voiceover",status:"pending",payload:JSON.stringify({authoredMusicMix:payload}),maxAttempts:2}});
 });kickQueue();return {accepted:true};}
export async function approveAuthoredMusic(v:Video,expectedFingerprint:unknown,expectedMixFingerprint:unknown){const ctx=writer(),d=deckFor(v),r=readReceipt(v,d);requireCurrentAuthoredSlide(v);if(expectedFingerprint!==d.fingerprint||!r||expectedMixFingerprint!==r.fingerprint)return refuse("Deck or mix changed",409);await measuredBinding(v,d,r);
 await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);const fresh=await tx.video.findUnique({where:{id:v.id,organizationId:ctx.organizationId}});if(!fresh||deckFor(fresh).fingerprint!==d.fingerprint||fresh.authoredSlideMusicJson!==v.authoredSlideMusicJson||fresh.authoredSlideNarrationJson!==v.authoredSlideNarrationJson)return refuse("Soundtrack changed",409);requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckMusic(d,false,tx);await verifyAuthoredDeckImages(d,false,tx);await verifyInheritedNarrationAdmission(fresh,tx,r.narrationFingerprint);if(await tx.job.findFirst({where:{organizationId:ctx.organizationId,entityId:v.id,status:active}}))return refuse("Wait for the active deck job",409);if(r.approval)return;const change=await tx.video.updateMany({where:{id:v.id,organizationId:ctx.organizationId,authoredSlideMusicJson:v.authoredSlideMusicJson},data:{authoredSlideMusicJson:JSON.stringify({...r,approval:{actorId:ctx.userId,approvedAt:new Date().toISOString()}})}});if(change.count!==1)return refuse("Soundtrack approval CAS refused",409);});return {approved:true};}
export async function runAuthoredMusicJob(videoId:string,raw:unknown){const ctx=writer(),lease=currentJobLease();if(!lease)throw new PermanentJobError("Authored soundtrack requires durable lease");const payload=parsePayload(raw),serialized=JSON.stringify({authoredMusicMix:payload});
 const checkCancelled=async()=>{const j=await db.job.findFirst({where:{id:lease.jobId,organizationId:ctx.organizationId,entityId:videoId,kind:"voiceover",status:"running",leaseToken:lease.leaseToken,leaseExpiresAt:{gt:new Date()}}});if(!j)throw new LeaseLostError("Authored soundtrack lease lost");if(j.cancelRequested)throw new JobCancelledError();if(j.payload!==serialized)throw new PermanentJobError("Authored soundtrack job payload changed");};
 await checkCancelled();const v=await db.video.findUnique({where:{id:videoId,organizationId:ctx.organizationId}});if(!v)return refuse("Deck not found",404);const d=deckFor(v);requireCurrentAuthoredSlide(v);if(d.fingerprint!==payload.deckFingerprint)return refuse("Authored soundtrack revision changed",409);
 const existing=readReceipt(v,d);if(existing){if(existing.jobId!==lease.jobId)return refuse("Soundtrack already prepared",409);await measuredBinding(v,d,existing);return;}
 const scratch=await mkdtemp(path.join(tmpdir(),"authored-mix-")),key=mixKey(v.id,d.fingerprint,lease.jobId,lease.leaseToken);let published=false,committed=false;
 try{const n=await getApprovedAuthoredNarration(v,scratch);if(n.fingerprint!==payload.narrationFingerprint||!n.source.path)return refuse("Approved narration changed",409);await verifyAuthoredDeckImages(d,true);const bedPath=await verifyAuthoredDeckMusic(d,true,db,scratch);if(!bedPath)return refuse("Approved V3 bed missing",409);await checkCancelled();
 const mix=await renderStudioMusicMix({narrationPath:n.source.path,bedPath,mix:{gain:d.music.gain,fadeInSec:d.music.fadeInSec,fadeOutSec:d.music.fadeOutSec,duckIntensity:d.music.duckIntensity},totalMs:durationMs(d),scratch,checkCancelled});
 const bytes=await readFile(mix.audioPath),mixHash=hash(bytes);if(bytes.length<1||bytes.length>maxMixBytes)return refuse("Authored mix byte bound exceeded",409);
 const proof=await verifyPreparedAuthoredSlideMusic(mix.audioPath,{path:mix.audioPath,sha256:mixHash,samples:durationMs(d)*48},checkCancelled),qc=proof.qc;if(!validQc(qc,mixHash,durationMs(d)*48))return refuse("Prepared soundtrack QC failed",409);
 const binding:MixBinding={version:1,deckFingerprint:d.fingerprint,narrationFingerprint:n.fingerprint,narrationHash:n.source.sha256,trackHash:d.music.serverBoundTrack.trackHash,rightsFingerprint:d.music.serverBoundTrack.rightsFingerprint,mixHash,bytes:bytes.length,key,jobId:lease.jobId,leaseToken:lease.leaseToken,qc,audioPacketDigest:proof.packetProof.digest,audioPackets:proof.packetProof.packets,decodedPcmSha256:proof.decoded.sha256};const r:MixReceipt={...binding,fingerprint:hash(canonicalStringify(binding)),approval:null};
 await checkCancelled();await verifyAuthoredDeckImages(d,true);await verifyAuthoredDeckMusic(d,true);if((await getApprovedAuthoredNarration(v)).fingerprint!==n.fingerprint)return refuse("Narration changed before mix publication",409);published=true;await publishLeasedArtifact(v.id,key,mix.audioPath);await mixBytes(r);
 await db.$transaction(async tx=>{await lockStudioAdmission(tx,ctx.organizationId);const locked=await tx.job.updateMany({where:{id:lease.jobId,entityId:videoId,organizationId:ctx.organizationId,kind:"voiceover",status:"running",leaseToken:lease.leaseToken,cancelRequested:false,leaseExpiresAt:{gt:new Date()},payload:serialized},data:{label:"Publishing verified soundtrack audition"}});if(locked.count!==1)throw new LeaseLostError("Soundtrack publication refused");const fresh=await tx.video.findUnique({where:{id:v.id,organizationId:ctx.organizationId}});if(!fresh||deckFor(fresh).fingerprint!==d.fingerprint||fresh.authoredSlideMusicJson||fresh.authoredSlideNarrationJson!==v.authoredSlideNarrationJson)return refuse("Soundtrack source changed",409);requireCurrentAuthoredSlide(fresh);await verifyAuthoredDeckImages(d,false,tx);await verifyAuthoredDeckMusic(d,false,tx);await verifyInheritedNarrationAdmission(fresh,tx,n.fingerprint);const saved=await tx.video.updateMany({where:{id:v.id,organizationId:ctx.organizationId,authoredSlideDeckJson:fresh.authoredSlideDeckJson,authoredSlideMusicJson:null},data:{authoredSlideMusicJson:JSON.stringify(r)}});if(saved.count!==1)throw new Error("Soundtrack publication CAS refused");});committed=true;
 }catch(e){if(e instanceof AuthoredSlidesError)throw new PermanentJobError(e.message);throw e;}finally{if(published&&!committed)await remove(key).catch(()=>undefined);await rm(scratch,{recursive:true,force:true}).catch(()=>undefined);}}
