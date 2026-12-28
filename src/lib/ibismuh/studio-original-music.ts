// MUS01: explicit tenant-scoped local score requests. Generic Job is the
// sole claim/retry authority. No project selection or render approval here.
import type { Job, MusicTrack } from "@prisma/client";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { db } from "./tenant-db";
import { assertCtx } from "./tenant";
import { HttpError } from "./dto-mappers";
import { canonicalStringify, sha256Hex, sha256HexBytes } from "./canonical";
import { lockStudioAdmission, type StudioRenderTx } from "./studio-render-queue";
import { currentJobLease, kickQueue, LeaseLostError } from "./queue";
import { JobCancelledError } from "./cancel";
import { PermanentJobError } from "./permanent-failure";
import { materialize, putFromPath, remove, stat as storageStat } from "./storage";
import { ORIGINAL_MUSIC_PROVIDER, ORIGINAL_MUSIC_PROVIDER_V2, ORIGINAL_MUSIC_PROVIDER_V3, originalMusicProviderFor, isOriginalMusicProvider, buildOriginalMusicRecipe, parseOriginalMusicControls, type OriginalMusicControls } from "./original-music-recipe";
import type { OriginalMusicRequestDTO } from "./studio-original-music-contract";

export { ORIGINAL_MUSIC_PROVIDER, ORIGINAL_MUSIC_PROVIDER_V2, ORIGINAL_MUSIC_PROVIDER_V3, isOriginalMusicProvider } from "./original-music-recipe";
export const ORIGINAL_MUSIC_PROVIDERS=[ORIGINAL_MUSIC_PROVIDER,ORIGINAL_MUSIC_PROVIDER_V2,ORIGINAL_MUSIC_PROVIDER_V3];
const KIND="studio-original-music" as const, MAX_BYTES=24*1024*1024;
const ACTIVE=["pending","running"];
const HASH=/^[a-f0-9]{64}$/;
function writer(){const ctx=assertCtx("Original music");if(!["owner","admin","editor"].includes(ctx.role))throw new HttpError(403,"Editor permission required");return ctx;}
function binding(org:string,controls:OriginalMusicControls){
  const recipe=buildOriginalMusicRecipe(controls),recipeFingerprint=sha256Hex(canonicalStringify(recipe));
  const trackId="om-"+sha256Hex(canonicalStringify({org,recipeFingerprint}));
  return {version:1 as const,organizationId:org,controls,recipe,recipeFingerprint,trackId};
}
type Binding=ReturnType<typeof binding>;
function parseBinding(j:Job):Binding{
  try{
    const v=JSON.parse(j.payload??"null"),b=binding(j.organizationId,parseOriginalMusicControls(v?.controls));
    if(j.kind!==KIND||j.entityId!==b.trackId||j.idempotencyKey!==KIND+":"+b.trackId||canonicalStringify(v)!==canonicalStringify(b))throw new Error();
    return b;
  }catch{throw new HttpError(409,"Original music request binding is invalid");}
}
const prefix=(b:Binding)=>"original-music/"+b.organizationId+"/"+b.trackId+"/";
interface Evidence{version:1;jobId:string;recipeFingerprint:string;controls:OriginalMusicControls;recipe:Binding["recipe"];sha256:string;bytes:number;durationSec:number;sampleCount:number;integratedLufs:number;truePeakDbtp:number;approvedBy?:string;approvedAt?:string}
function evidence(t:MusicTrack,b:Binding,j:Job):Evidence{
  const e=JSON.parse(t.provenanceJson??"null") as Evidence;
  if(!e||e.version!==1||e.jobId!==j.id||e.recipeFingerprint!==b.recipeFingerprint||
    canonicalStringify(e.recipe)!==canonicalStringify(b.recipe)||canonicalStringify(e.controls)!==canonicalStringify(b.controls)||
    t.id!==b.trackId||t.organizationId!==b.organizationId||t.sourceProvider!==originalMusicProviderFor(b.recipe.version)||!t.isOriginal||
    t.licenseCategory!=="platform_owned"||t.licenseType!=="Ibismuh Studio Original"||!t.licenseEvidence||!t.rightsVerifiedAt||!t.commercialUse||t.attributionRequired||t.territory!=="*"||t.licenseExpiry||
    !HASH.test(e.sha256)||t.fingerprint!==e.sha256||t.storageFingerprint!==e.sha256||t.fileSizeBytes!==e.bytes||!Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>MAX_BYTES||
    !Number.isFinite(e.integratedLufs)||Math.abs(e.integratedLufs+16)>2||!Number.isFinite(e.truePeakDbtp)||e.truePeakDbtp> -1||
    e.durationSec!==b.controls.durationSec||t.durationSec!==e.durationSec||e.sampleCount!==e.durationSec*48000||
    !t.filePath.startsWith(prefix(b))||!new RegExp("^attempt-\\d+-"+e.sha256+"\\.flac$").test(t.filePath.slice(prefix(b).length))||
    (t.isActive&&(!e.approvedBy||!e.approvedAt)))throw new HttpError(409,"Original music evidence is invalid");
  return e;
}
async function verifiedBytes(t:MusicTrack,b:Binding,j:Job){
  const e=evidence(t,b,j),info=await storageStat(t.filePath);
  if(!info||info.size!==e.bytes)throw new HttpError(410,"Original music audio missing or changed");
  const file=await materialize(t.filePath);
  if((await stat(/*turbopackIgnore: true*/file)).size!==e.bytes)throw new HttpError(410,"Original music bytes changed");
  const bytes=await readFile(/*turbopackIgnore: true*/file);
  if(bytes.length!==e.bytes||sha256HexBytes(bytes)!==e.sha256)throw new HttpError(410,"Original music bytes changed");
  return {bytes,e};
}
async function job(jobId:string){
  const ctx=assertCtx("Original music job");
  const j=await db.job.findFirst({where:{id:jobId,organizationId:ctx.organizationId,kind:KIND}});
  if(!j)throw new HttpError(404,"Original music request not found");return j;
}
async function dto(j:Job):Promise<OriginalMusicRequestDTO>{
  const b=parseBinding(j),t=await db.musicTrack.findFirst({where:{id:b.trackId,organizationId:b.organizationId}});
  let e:Evidence|null=null;
  if(t&&j.status==="done")try{e=evidence(t,b,j);}catch{/* damaged metadata is not ready */}
  const status:OriginalMusicRequestDTO["status"]=j.cancelRequested||j.status==="cancelled"?"cancelled":j.status==="pending"?"queued":j.status==="running"?"running":j.status==="done"&&e&&t?(t.isActive?"approved":"ready"):"failed";
  const ready=status==="approved"||status==="ready";
  return {jobId:j.id,status,controls:b.controls,recipeFingerprint:b.recipeFingerprint,progress:j.progress,trackId:ready?t?.id??null:null,storageFingerprint:ready?e?.sha256??null:null,durationSec:ready?e?.durationSec??null:null,integratedLufs:ready?e?.integratedLufs??null:null,truePeakDbtp:ready?e?.truePeakDbtp??null:null,auditionUrl:ready&&t?"/api/music/"+t.id+"/audio":null,error:status==="failed"?"Original music request failed or audio evidence is unavailable":null};
}
export async function listOriginalMusic():Promise<OriginalMusicRequestDTO[]>{
  const ctx=assertCtx("Original music requests");
  return Promise.all((await db.job.findMany({where:{organizationId:ctx.organizationId,kind:KIND},orderBy:{createdAt:"desc"},take:24})).map(dto));
}
export async function requestOriginalMusic(raw:unknown){
  const ctx=writer();
  let controls:OriginalMusicControls;try{controls=parseOriginalMusicControls(raw);}catch{throw new HttpError(400,"Invalid original music controls");}
  const b=binding(ctx.organizationId,controls);
  const j=await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,ctx.organizationId);
    const existing=await tx.job.findUnique({where:{idempotencyKey:KIND+":"+b.trackId}});
    if(existing)return existing;
    if(await tx.job.count({where:{organizationId:ctx.organizationId,kind:KIND,status:{in:ACTIVE}}})>=1)throw new HttpError(429,"One original music request is already outstanding");
    if(await tx.musicTrack.count({where:{organizationId:ctx.organizationId,sourceProvider:{in:ORIGINAL_MUSIC_PROVIDERS}}})>=24)throw new HttpError(429,"Original music library limit reached; remove unused tracks first");
    if(await tx.job.count({where:{organizationId:ctx.organizationId,kind:KIND,createdAt:{gte:new Date(Date.now()-86400000)}}})>=12)throw new HttpError(429,"Daily original music request limit reached");
    return tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,kind:KIND,entityId:b.trackId,idempotencyKey:KIND+":"+b.trackId,maxAttempts:2,status:"pending",payload:canonicalStringify(b)}});
  });kickQueue();return dto(j);
}
export async function cancelOriginalMusic(jobId:string){
  const ctx=writer();await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,ctx.organizationId);
    const j=await tx.job.findFirst({where:{id:jobId,organizationId:ctx.organizationId,kind:KIND}});
    if(!j)throw new HttpError(404,"Original music request not found");
    if(ACTIVE.includes(j.status)&&await tx.musicTrack.findFirst({where:{id:j.entityId,organizationId:ctx.organizationId,sourceProvider:{in:ORIGINAL_MUSIC_PROVIDERS}},select:{id:true}}))throw new HttpError(409,"Composition already published and finishing");
    if(ACTIVE.includes(j.status))await tx.job.updateMany({where:{id:j.id,leaseToken:j.leaseToken,status:j.status},data:{cancelRequested:true,...(j.status==="pending"?{status:"cancelled",endedAt:new Date()}:{})}});
  });return dto(await job(jobId));
}
export async function approveOriginalMusic(jobId:string){
  const ctx=writer(),j=await job(jobId),b=parseBinding(j);
  if(j.status!=="done"||j.cancelRequested)throw new HttpError(409,"Original music request is not ready");
  const t=await db.musicTrack.findFirst({where:{id:b.trackId,organizationId:ctx.organizationId}});
  if(!t)throw new HttpError(404,"Original music track not found");
  const {e}=await verifiedBytes(t,b,j);
  if(t.isActive)return dto(j);
  await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,ctx.organizationId);
    const current=await tx.job.findFirst({where:{id:j.id,organizationId:ctx.organizationId,status:"done",cancelRequested:false}});
    if(!current)throw new HttpError(409,"Original music request changed");
    const updated=await tx.musicTrack.updateMany({where:{id:t.id,organizationId:ctx.organizationId,updatedAt:t.updatedAt,storageFingerprint:e.sha256,provenanceJson:t.provenanceJson},data:{isActive:true,provenanceJson:canonicalStringify({...e,approvedBy:ctx.userId,approvedAt:new Date().toISOString()})}});
    if(updated.count!==1)throw new HttpError(409,"Original music track changed");
  });return dto(await job(jobId));
}
async function originalMusicBinding(track:MusicTrack,requireApproved=false,tx:StudioRenderTx=db){
  const ctx=assertCtx("Original music audio");
  if(track.organizationId!==ctx.organizationId||!isOriginalMusicProvider(track.sourceProvider))throw new HttpError(404,"Original music audition not ready");
  const j=await tx.job.findFirst({where:{organizationId:ctx.organizationId,kind:KIND,entityId:track.id,status:"done",cancelRequested:false}});
  if(!j)throw new HttpError(404,"Original music audition not ready");
  const b=parseBinding(j);
  evidence(track,b,j);
  if(requireApproved&&!track.isActive)throw new HttpError(409,"Original music track is not approved");
  return {j,b};
}
/** Generated-only metadata authority; existing render paths separately verify
 * the exact storage bytes and unchanged project approval fingerprint. */
export async function assertApprovedOriginalMusicTrack(track:MusicTrack,tx:StudioRenderTx=db){
  await originalMusicBinding(track,true,tx);
}
export async function readOriginalMusicBytes(track:MusicTrack){
  const {j,b}=await originalMusicBinding(track);
  return (await verifiedBytes(track,b,j)).bytes;
}
async function checkLease(b:Binding,tx:StudioRenderTx=db,lock=false){
  const lease=currentJobLease();if(!lease)throw new PermanentJobError("Original music requires durable queue lease");
  const where={id:lease.jobId,organizationId:b.organizationId,kind:KIND,entityId:b.trackId,status:"running",leaseToken:lease.leaseToken,leaseExpiresAt:{gt:new Date()},cancelRequested:false};
  const good=lock?(await tx.job.updateMany({where,data:{leaseToken:{increment:0}}})).count===1:!!await tx.job.findFirst({where,select:{id:true}});
  if(!good){
    if(await tx.job.findFirst({where:{id:lease.jobId,organizationId:b.organizationId,kind:KIND,entityId:b.trackId,leaseToken:lease.leaseToken,cancelRequested:true},select:{id:true}}))throw new JobCancelledError();
    throw new LeaseLostError("Original music lease cancelled or lost");
  }return lease;
}
export async function runOriginalMusicJob(trackId:string,payload:unknown):Promise<void>{
  const ctx=assertCtx("Original music worker"),lease=currentJobLease();
  if(!lease)throw new PermanentJobError("Missing original music lease");
  const j=await job(lease.jobId),b=parseBinding(j);
  if(trackId!==b.trackId||canonicalStringify(payload)!==canonicalStringify(b)||ctx.organizationId!==b.organizationId)throw new PermanentJobError("Original music payload mismatch");
  await checkLease(b);
  const existing=await db.musicTrack.findFirst({where:{id:b.trackId,organizationId:b.organizationId}});
  if(existing){await verifiedBytes(existing,b,j);await checkLease(b);return;}
  const dir=await mkdtemp(path.join(tmpdir(),"studio-original-music-"));
  let key:string|null=null,published=false;
  try{
    const {generateOriginalMusic}=await import("./original-music-composer");
    const out=await generateOriginalMusic({controls:b.controls,outputPath:path.join(/*turbopackIgnore: true*/dir,"score.flac"),checkCancelled:async()=>{await checkLease(b);}});
    if(out.recipeHash!==b.recipeFingerprint||canonicalStringify(out.recipe)!==canonicalStringify(b.recipe)||out.durationSec!==b.controls.durationSec||out.sampleCount!==out.durationSec*48000||out.bytes<=0||out.bytes>MAX_BYTES||!HASH.test(out.sha256)||!Number.isFinite(out.measurement.integratedLUFS)||Math.abs(out.measurement.integratedLUFS+16)>2||!Number.isFinite(out.measurement.truePeakDBTP)||out.measurement.truePeakDBTP> -1)throw new PermanentJobError("Invalid original composition receipt");
    const actual=await readFile(/*turbopackIgnore: true*/out.path);if(actual.length!==out.bytes||sha256HexBytes(actual)!==out.sha256)throw new PermanentJobError("Original composition bytes changed");
    key=prefix(b)+"attempt-"+lease.leaseToken+"-"+out.sha256+".flac";
    await checkLease(b);await putFromPath(key,out.path);
    const e:Evidence={version:1,jobId:j.id,recipeFingerprint:b.recipeFingerprint,controls:b.controls,recipe:b.recipe,sha256:out.sha256,bytes:out.bytes,durationSec:out.durationSec,sampleCount:out.sampleCount,integratedLufs:out.measurement.integratedLUFS,truePeakDbtp:out.measurement.truePeakDBTP};
    await db.$transaction(async tx=>{
      await lockStudioAdmission(tx,ctx.organizationId);await checkLease(b,tx,true);
      await tx.musicTrack.create({data:{id:b.trackId,organizationId:ctx.organizationId,name:"Original "+b.controls.mood+" "+b.recipeFingerprint.slice(0,12),moods:b.recipe.engine.moods.join(","),genre:b.recipe.engine.genre,filePath:key as string,fileSizeBytes:out.bytes,durationSec:out.durationSec,isOriginal:true,isActive:false,licenseType:"Ibismuh Studio Original",licenseCategory:"platform_owned",commercialUse:true,attributionRequired:false,licenseEvidence:"Original deterministic local composition; no third-party samples. Recipe "+b.recipe.version+", checksum in provenance.",sourceProvider:originalMusicProviderFor(b.recipe.version),territory:"*",fingerprint:out.sha256,storageFingerprint:out.sha256,rightsVerifiedAt:new Date(),provenanceJson:canonicalStringify(e)}});
    });published=true;
  }finally{
    await rm(/*turbopackIgnore: true*/dir,{recursive:true,force:true});
    if(key&&!published){const saved=await db.musicTrack.findFirst({where:{id:b.trackId,organizationId:b.organizationId},select:{filePath:true}}).catch(()=>undefined);if(saved!==undefined&&saved?.filePath!==key)await remove(key).catch(()=>undefined);}
  }
}
