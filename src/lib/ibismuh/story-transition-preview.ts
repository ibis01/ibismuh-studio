// TR02: private, silent, short-lived native transition audition.
// Generic Job is the only retry/lease/cancel authority. Never touches RenderJob.
import type { StoryTransitionPreview, AssetRecord } from "@prisma/client";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "./tenant-db";
import { assertCtx, withCtx, withCtxNull } from "./tenant";
import { HttpError, parseLaneDoc } from "./dto-mappers";
import { parsePlanEnvelope } from "./plan-envelope";
import { validateStoryBoundaryMedia } from "./pipeline";
import { storyBoundaryClock, assertStoryBoundaryTimeline, isStoryTransitionStyle } from "./story-boundary";
import { canonicalStringify, sha256Hex } from "./canonical";
import { lockStudioAdmission, lockStoryPublicationInputs, storyRenderSnapshot, type StudioRenderTx } from "./studio-render-queue";
import { currentJobLease, kickQueue, LeaseLostError } from "./queue";
import { PermanentJobError } from "./permanent-failure";
import { JobCancelledError } from "./cancel";
import { materialize, putFromPath, remove, list, stat as storageStat } from "./storage";
import { RENDERER_VERSION } from "./planner-types";
import { STORY_PREVIEW_MAX_BYTES, type StoryTransitionPreviewDTO } from "./story-transition-preview-contract";
import type { ComposeSceneInput } from "./studio-compositor";

export const STORY_TRANSITION_PREVIEW_KIND = "studio-transition-preview" as const;
const TTL_MS=10*60_000, INPUT_LIMIT=200*1024*1024;
type Request = {sceneRef:string;expectedPlanRevisionId:string;expectedPlanFingerprint:string};
const live=["pending","running"];
const prefix=(p:StoryTransitionPreview)=>`story-transition-previews/${p.organizationId}/${p.projectId}/${p.id}`;
async function hashFile(file:string, maxBytes:number):Promise<{bytes:number;sha256:string}>{
  const size=(await stat(file)).size;
  if(!Number.isSafeInteger(size)||size<=0||size>maxBytes)throw new HttpError(409,"Story transition preview file exceeds safe bound or is missing");
  const h=createHash("sha256");let bytes=0;
  for await(const chunk of createReadStream(/*turbopackIgnore: true*/file)){bytes+=(chunk as Buffer).length;if(bytes>maxBytes)throw new HttpError(409,"Story transition preview input exceeds safe bound");h.update(chunk as Buffer);}
  if(bytes!==size)throw new HttpError(409,"Story transition preview file changed while reading");
  return {bytes,sha256:h.digest("hex")};
}
async function checkedSource(a:AssetRecord,scratch?:string):Promise<string>{
  // Only currently approved reused tenant library rows, never a client key.
  const info=await storageStat(a.storageKey);
  if(!info||info.size!==a.bytes||info.size>INPUT_LIMIT)throw new HttpError(409,"Story transition preview source bytes changed or unavailable");
  const source=await materialize(a.storageKey);
  const file=scratch?path.join(/*turbopackIgnore: true*/scratch,sha256Hex(a.id)+(a.kind==="video"?".mp4":path.extname(a.storageKey)||".png")):source;
  if(scratch)await copyFile(/*turbopackIgnore: true*/source,/*turbopackIgnore: true*/file);
  const actual=await hashFile(file,INPUT_LIMIT);
  if(actual.sha256!==a.contentHash||actual.bytes!==a.bytes)throw new HttpError(409,"Story transition preview source bytes changed");
  return file;
}
async function binding(tx:StudioRenderTx,projectId:string,sceneRef:string,expected?:Request){
  const org=assertCtx("Story transition preview").organizationId;
  const project=await tx.studioProject.findFirst({where:{id:projectId,organizationId:org}});
  if(!project||project.lane!=="story")throw new HttpError(404,"Story project not found");
  const revision=await tx.planRevision.findFirst({where:{id:project.currentPlanRevisionId??"",projectId,organizationId:org}});
  if(!revision||expected&&(revision.id!==expected.expectedPlanRevisionId||revision.fingerprint!==expected.expectedPlanFingerprint))throw new HttpError(409,"Story preview revision is stale");
  const doc=parseLaneDoc(revision.laneDocJson),plan=parsePlanEnvelope(revision.planJson);
  if(plan.fingerprint!==revision.fingerprint||plan.fps>30)throw new HttpError(409,"Story preview requires a valid plan at 30 fps or lower");
  const i=doc.scenes.findIndex(s=>s.id===sceneRef);
  const boundary=doc.scenes[i]?.storyBoundary;
  if(i<1||boundary?.version!==2||!isStoryTransitionStyle(boundary.style))throw new HttpError(409,"Save the exact current transition before requesting a preview");
  const clock=storyBoundaryClock(doc.scenes,plan.beats,plan.audioReceipt?.durationMs??null,plan.fps);
  if(!clock)throw new HttpError(409,"Measured Story transition required");
  assertStoryBoundaryTimeline(doc.scenes,plan.timeline.ops,clock);
  await validateStoryBoundaryMedia(tx,project,revision,doc,plan,true);
  const sources=await tx.assetRecord.findMany({where:{projectId,organizationId:org,assetId:{in:[`img-${doc.scenes[i-1].id}`,`img-${sceneRef}`]}}});
  const pair=[sources.find(a=>a.sceneRef===doc.scenes[i-1].id),sources.find(a=>a.sceneRef===sceneRef)];
  if(pair.some(a=>!a||a.sourceKind!=="reused"||!["image","video"].includes(a.kind)||!a.width||!a.height||!a.bytes||a.bytes>INPUT_LIMIT||!/^([a-f0-9]{64})$/.test(a.contentHash)))throw new HttpError(409,"Story preview requires two current approved bounded visual sources");
  const assets=pair as [AssetRecord,AssetRecord];
  if(assets[0].bytes+assets[1].bytes>INPUT_LIMIT)throw new HttpError(409,"Story preview sources exceed bounded input budget");
  const scale=Math.min(1,1280/Math.max(plan.width,plan.height),720/Math.min(plan.width,plan.height));
  const dims={width:Math.max(2,Math.round(plan.width*scale/2)*2),height:Math.max(2,Math.round(plan.height*scale/2)*2)};
  const snapshot=await storyRenderSnapshot(tx,project);
  const sourceHashes:[string,string]=[assets[0].contentHash,assets[1].contentHash];
  const previewFingerprint=sha256Hex(canonicalStringify({snapshot,sceneRef,boundary,sourceHashes,clock:clock.clock,dims,renderer:RENDERER_VERSION,contract:"story-boundary-preview-v1"}));
  return {project,revision,doc,plan,clock,i,boundary,assets,dims,sourceHashes,previewFingerprint};
}
async function current(p:StoryTransitionPreview,tx:StudioRenderTx=db){
  if(p.expiresAt<=new Date())throw new HttpError(410,"Story preview expired");
  const b=await binding(tx,p.projectId,p.sceneRef,{sceneRef:p.sceneRef,expectedPlanRevisionId:p.planRevisionId,expectedPlanFingerprint:p.planFingerprint});
  if(b.previewFingerprint!==p.previewFingerprint)throw new HttpError(409,"Story preview inputs changed; request a fresh preview");
  return b;
}
async function dto(p:StoryTransitionPreview):Promise<StoryTransitionPreviewDTO>{
  const q=await db.job.findFirst({where:{kind:STORY_TRANSITION_PREVIEW_KIND,entityId:p.id,organizationId:p.organizationId},select:{status:true,cancelRequested:true}});
  const status:StoryTransitionPreviewDTO["status"]=p.expiresAt<=new Date()?"expired":q?.cancelRequested||q?.status==="cancelled"?"cancelled":q?.status==="pending"?"queued":q?.status==="running"?"running":q?.status==="done"&&p.outputKey&&p.outputSha256&&p.outputBytes&&p.frameCount?"ready":"failed";
  if(!isStoryTransitionStyle(p.style))throw new HttpError(409,"Story preview style is unsupported");
  return {id:p.id,projectId:p.projectId,sceneRef:p.sceneRef,planRevisionId:p.planRevisionId,planFingerprint:p.planFingerprint,previewFingerprint:p.previewFingerprint,sourceHashes:JSON.parse(p.sourceHashesJson),style:p.style,status,startFrame:p.startFrame,frameCount:p.frameCount,fps:p.fps,expiresAt:p.expiresAt.toISOString(),artifactUrl:status==="ready"?`/api/projects/${p.projectId}/transition-preview/${p.id}`:null,error:status==="failed"?"Transition preview failed; request a fresh preview":null};
}
export async function requestStoryTransitionPreview(projectId:string,req:Request):Promise<StoryTransitionPreviewDTO>{
  const ctx=assertCtx("requestStoryTransitionPreview");
  const first=await binding(db,projectId,req.sceneRef,req);
  await Promise.all(first.assets.map(a=>checkedSource(a)));
  // Dedupe a completed artifact only when its bytes still match. If a
  // prior private object was removed/tampered, explicit request can recover.
  const verifiedReady=new Set<string>();
  const prior=await db.storyTransitionPreview.findMany({where:{organizationId:ctx.organizationId,projectId,sceneRef:req.sceneRef,previewFingerprint:first.previewFingerprint,expiresAt:{gt:new Date()},outputKey:{not:null}},orderBy:{createdAt:"desc"},take:4});
  for(const p of prior){
    if(!p.outputKey||!p.outputSha256||!p.outputBytes||!p.outputKey.startsWith(prefix(p)+"/")||p.outputBytes>STORY_PREVIEW_MAX_BYTES)continue;
    try{
      const info=await storageStat(p.outputKey);
      if(!info||info.size!==p.outputBytes)continue;
      const actual=await hashFile(await materialize(p.outputKey),STORY_PREVIEW_MAX_BYTES);
      if(actual.bytes===p.outputBytes&&actual.sha256===p.outputSha256)verifiedReady.add(p.id);
    }catch{/* broken private artifact is not a reusable cache hit */}
  }
  const row=await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,ctx.organizationId);
    // Locks current plan, rights and bound rows against concurrent changes.
    await lockStoryPublicationInputs(tx,first.project);
    const b=await binding(tx,projectId,req.sceneRef,req);
    if(b.previewFingerprint!==first.previewFingerprint)throw new HttpError(409,"Story preview inputs changed during admission");
    const existing=await tx.storyTransitionPreview.findMany({where:{organizationId:ctx.organizationId,projectId,sceneRef:req.sceneRef,previewFingerprint:b.previewFingerprint,expiresAt:{gt:new Date()}},orderBy:{createdAt:"desc"},take:4});
    for(const p of existing){
      const j=await tx.job.findFirst({where:{kind:STORY_TRANSITION_PREVIEW_KIND,entityId:p.id,organizationId:ctx.organizationId}});
      if(j&&!j.cancelRequested&&(live.includes(j.status)||j.status==="done"&&verifiedReady.has(p.id)))return p;
    }
    if(await tx.job.count({where:{organizationId:ctx.organizationId,kind:STORY_TRANSITION_PREVIEW_KIND,status:{in:live}}})>=1)throw new HttpError(429,"Organization already has an outstanding transition preview");
    const p=await tx.storyTransitionPreview.create({data:{organizationId:ctx.organizationId,projectId,userId:ctx.userId,sceneRef:req.sceneRef,planRevisionId:b.revision.id,planFingerprint:b.revision.fingerprint,previewFingerprint:b.previewFingerprint,sourceHashesJson:JSON.stringify(b.sourceHashes),style:b.boundary.style,fps:b.plan.fps,expiresAt:new Date(Date.now()+TTL_MS)}});
    await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,kind:STORY_TRANSITION_PREVIEW_KIND,entityId:p.id,status:"pending",idempotencyKey:`story-transition-preview:${p.id}`,maxAttempts:1,payload:canonicalStringify({version:1,previewId:p.id,organizationId:ctx.organizationId,previewFingerprint:b.previewFingerprint})}});
    return p;
  });
  kickQueue();return dto(row);
}
export async function getStoryTransitionPreview(projectId:string,sceneRef:string):Promise<StoryTransitionPreviewDTO|null>{
  const ctx=assertCtx("getStoryTransitionPreview");
  const project=await db.studioProject.findFirst({where:{id:projectId,organizationId:ctx.organizationId}});
  if(!project||project.lane!=="story")throw new HttpError(404,"Story project not found");
  const p=await db.storyTransitionPreview.findFirst({where:{projectId,organizationId:ctx.organizationId,sceneRef,expiresAt:{gt:new Date()}},orderBy:{createdAt:"desc"}});
  if(!p)return null;
  await current(p);return dto(p);
}
export async function cancelStoryTransitionPreview(projectId:string,previewId:string):Promise<StoryTransitionPreviewDTO|null>{
  const ctx=assertCtx("cancelStoryTransitionPreview");
  const p=await db.storyTransitionPreview.findFirst({where:{id:previewId,projectId,organizationId:ctx.organizationId}});
  if(!p)throw new HttpError(404,"Story preview not found");
  await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,ctx.organizationId);
    const q=await tx.job.findFirst({where:{kind:STORY_TRANSITION_PREVIEW_KIND,entityId:p.id,organizationId:ctx.organizationId}});
    if(q&&live.includes(q.status))await tx.job.updateMany({where:{id:q.id,organizationId:ctx.organizationId,status:q.status,leaseToken:q.leaseToken},data:{cancelRequested:true,...(q.status==="pending"?{status:"cancelled",endedAt:new Date()}: {})}});
  });
  return dto(p);
}
export async function getStoryTransitionPreviewArtifact(projectId:string,previewId:string):Promise<{filePath:string;bytes:number;sha256:string}>{
  const ctx=assertCtx("getStoryTransitionPreviewArtifact");
  const p=await db.storyTransitionPreview.findFirst({where:{id:previewId,projectId,organizationId:ctx.organizationId}});
  if(!p)throw new HttpError(404,"Story preview not found");
  const b=await current(p),d=await dto(p);
  if(d.status!=="ready"||!p.outputKey||!p.outputBytes||!p.outputSha256||!p.outputKey.startsWith(prefix(p)+"/"))throw new HttpError(409,"Story preview is not ready");
  await Promise.all(b.assets.map(a=>checkedSource(a)));
  const info=await storageStat(p.outputKey);
  if(!info||info.size!==p.outputBytes||info.size>STORY_PREVIEW_MAX_BYTES)throw new HttpError(410,"Story preview artifact changed or missing");
  const filePath=await materialize(p.outputKey),actual=await hashFile(filePath,STORY_PREVIEW_MAX_BYTES);
  if(actual.bytes!==p.outputBytes||actual.sha256!==p.outputSha256)throw new HttpError(410,"Story preview artifact changed or missing");
  await current(p); // revalidate metadata after byte verification
  return {filePath,...actual};
}
async function checkLease(p:StoryTransitionPreview,tx:StudioRenderTx=db,lock=false){
  const lease=currentJobLease();
  if(!lease)throw new PermanentJobError("Story preview requires durable queue lease");
  const where={id:lease.jobId,organizationId:p.organizationId,kind:STORY_TRANSITION_PREVIEW_KIND,entityId:p.id,status:"running",leaseToken:lease.leaseToken,leaseExpiresAt:{gt:new Date()},cancelRequested:false};
  const held=lock?(await tx.job.updateMany({where,data:{leaseToken:{increment:0}}})).count===1:!!await tx.job.findFirst({where,select:{id:true}});
  if(!held)throw new LeaseLostError("Story preview lease cancelled or lost");
  if(p.expiresAt<=new Date())throw new JobCancelledError();
}
export async function runStoryTransitionPreviewJob(previewId:string,payload:unknown):Promise<void>{
  const ctx=assertCtx("runStoryTransitionPreviewJob");
  const p=await db.storyTransitionPreview.findFirst({where:{id:previewId,organizationId:ctx.organizationId}});
  const raw=payload as {version?:number;previewId?:string;organizationId?:string;previewFingerprint?:string}|null;
  if(!p||raw?.version!==1||raw.previewId!==p.id||raw.organizationId!==p.organizationId||raw.previewFingerprint!==p.previewFingerprint)throw new PermanentJobError("Invalid or foreign Story preview job binding");
  await checkLease(p);
  const b=await current(p);
  const dir=await mkdtemp(path.join(tmpdir(),"story-transition-preview-"));
  const lease=currentJobLease();if(!lease)throw new PermanentJobError("Story preview requires durable lease");
  const key=`${prefix(p)}/attempt-${lease.leaseToken}.mp4`;
  let published=false;
  try{
    const paths=await Promise.all(b.assets.map(a=>checkedSource(a,dir)));
    const scenes:ComposeSceneInput[]=b.doc.scenes.map((s,i)=>{
      const a=i===b.i-1?b.assets[0]:i===b.i?b.assets[1]:undefined;
      const src=i===b.i-1?paths[0]:i===b.i?paths[1]:undefined;
      return {sceneRef:s.id,durationMs:b.clock.durations[i],...(s.storyBoundary?{transition:{kind:s.storyBoundary.style,durationMs:s.storyBoundary.requestedMs}}:{}),imagePath:a?.kind==="image"?src??null:null,...(a?.kind==="video"?{videoPath:src}:{}),camera:a?.kind==="image"?s.camera??null:null,...(a?.kind==="image"&&s.storyMotion?{storyMotion:s.storyMotion}:{}),...(a?.kind==="image"&&a.width&&a.height?{storySourceSize:{width:a.width,height:a.height}}:{})};
    });
    const {renderStoryBoundaryPreview}=await import("./studio-compositor");
    const out=await renderStoryBoundaryPreview({ctx:{jobId:p.id,width:b.dims.width,height:b.dims.height,fps:b.plan.fps,scenes,narrationPath:null,storyTransitions:true,checkCancelled:()=>checkLease(p),onSceneDone:async()=>{}},scratch:dir,dims:b.dims,fps:b.plan.fps,boundaryIndex:b.i});
    const actual=await hashFile(out.file,STORY_PREVIEW_MAX_BYTES);
    if(out.frameCount<=0||out.frameCount>Math.ceil(b.plan.fps*2.5)||out.startFrame<0||out.startFrame+out.frameCount>b.clock.clock.totalFrames)throw new PermanentJobError("Story preview exceeds bounded frame window");
    await checkLease(p);await current(p);
    await putFromPath(key,out.file);
    await db.$transaction(async tx=>{
      await checkLease(p,tx,true);await lockStoryPublicationInputs(tx,b.project);await current(p,tx);
      const n=await tx.storyTransitionPreview.updateMany({where:{id:p.id,organizationId:p.organizationId,outputKey:null,expiresAt:{gt:new Date()}},data:{startFrame:out.startFrame,frameCount:out.frameCount,outputKey:key,outputBytes:actual.bytes,outputSha256:actual.sha256}});
      if(n.count!==1)throw new LeaseLostError("Story preview pointer no longer publishable");
    });published=true;
  }finally{
    await rm(dir,{recursive:true,force:true});
    // A transport error after a successful commit is ambiguous: never
    // remove a key if it was actually published. Expiry GC handles orphans.
    if(!published){
      const saved=await db.storyTransitionPreview.findFirst({where:{id:p.id,organizationId:p.organizationId},select:{outputKey:true}}).catch(()=>null);
      if(saved&&saved.outputKey!==key)await remove(key).catch(()=>undefined);
    }
  }
}
// Expiry becomes immediately unservable irrespective of maintenance cadence.
// The bounded cleanup loop shares existing worker maintenance. It cancels
// expired pending jobs, waits for running workers to stop, and uses a cleanup
// lease to prevent duplicate cross-process quota release.
export async function reconcileStoryTransitionPreviews():Promise<void>{
  await withCtxNull(async()=>{
    const now=new Date();
    const rows=await db.storyTransitionPreview.findMany({where:{expiresAt:{lte:now},cleanedAt:null,OR:[{cleanupLeaseUntil:null},{cleanupLeaseUntil:{lte:now}}]},orderBy:{expiresAt:"asc"},take:16});
    for(const row of rows){
      const q=await db.job.findFirst({where:{kind:STORY_TRANSITION_PREVIEW_KIND,entityId:row.id,organizationId:row.organizationId}});
      if(q&&live.includes(q.status)){
        await db.job.updateMany({where:{id:q.id,organizationId:row.organizationId,status:q.status,leaseToken:q.leaseToken},data:{cancelRequested:true,...(q.status==="pending"?{status:"cancelled",endedAt:now}:{})}});
        continue;
      }
      // Wait out one lease after TTL before deleting orphaned attempt keys.
      if(row.expiresAt.getTime()+120_000>Date.now())continue;
      const leaseUntil=new Date(Date.now()+120_000);
      const claimed=await db.storyTransitionPreview.updateMany({where:{id:row.id,cleanedAt:null,OR:[{cleanupLeaseUntil:null},{cleanupLeaseUntil:{lte:now}}]},data:{cleanupLeaseUntil:leaseUntil}});
      if(claimed.count!==1)continue;
      // Internal storage GC: authoritative row supplies org; no user request.
      await withCtx({organizationId:row.organizationId,userId:row.userId,role:"storage-maintenance"},async()=>{
        const keys=await list(prefix(row));
        for(const key of keys){if(!key.startsWith(prefix(row)+"/"))throw Error("preview cleanup key escaped prefix");await remove(key);}
      }).then(()=>db.storyTransitionPreview.updateMany({where:{id:row.id,cleanupLeaseUntil:leaseUntil},data:{cleanedAt:new Date(),cleanupLeaseUntil:null,outputKey:null,outputBytes:null,outputSha256:null}})).catch(()=>undefined);
    }
  });
}
