// PERF01 — Story-only durable execution. Job owns dispatch/lease; RenderJob
// owns presentation/artifact. Neither row is enqueued independently.
import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, type RenderJob, type StudioProject } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx, orgId, withCtxNull } from "./tenant";
import { canonicalStringify, sha256Hex } from "./canonical";
import { ACTIVE_JOB_STATES, HttpError, parseLaneDoc } from "./dto-mappers";
import { currentJobLease, LeaseLostError } from "./queue";
import { gateTierRenderQuota } from "./tier-limits";
import { isLocalSqliteUrl, resolveDatabaseUrl } from "./datasource-url.mjs";
import { storyVideoAllowedForPolicy } from "./story-asset-catalog";
import { PermanentJobError } from "./permanent-failure";
import { isNativeClassicLocal, usesDurableStudioRender } from "./studio-catalogs";
import { parsePlanEnvelope } from "./plan-envelope";
import { validateClassicLocalNarration } from "./native-classic-render";
import { parseApprovedMusic, validateClassicMusicSnapshot } from "./studio-music";

export const STUDIO_RENDER_KIND = "studio-render" as const;
export type StudioRenderTx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
export interface StudioRenderPayload {
  version: 1;
  projectId: string;
  organizationId: string;
  renderId: string;
  revisionId: string;
  planFingerprint: string;
  snapshot: string;
  generation: number;
}

const execution = new AsyncLocalStorage<{jobId:string;leaseToken:number;renderId:string;payload:StudioRenderPayload}>();
export function studioRenderExecution() { return execution.getStore() ?? null; }

export async function withStudioRenderExecution<T>(payload: StudioRenderPayload, fn:()=>Promise<T>):Promise<T> {
  const lease=currentJobLease();
  if(!lease) throw new PermanentJobError("Story renderer must be executed by the durable queue");
  return execution.run({...lease,renderId:payload.renderId,payload},fn);
}
export function parseStudioRenderPayload(raw: unknown,renderId:string):StudioRenderPayload {
  const p=raw as Partial<StudioRenderPayload>|null;
  if(!p||p.version!==1||p.renderId!==renderId||p.organizationId!==orgId()||
    ![p.projectId,p.revisionId,p.planFingerprint,p.snapshot].every(v=>typeof v==="string"&&v.length>0)||
    !/^[a-f0-9]{64}$/.test(p.snapshot??"")||typeof p.generation!=="number"||!Number.isInteger(p.generation)||p.generation<0)
    throw new PermanentJobError("invalid or foreign Story render binding");
  return p as StudioRenderPayload;
}

// A conditional no-op update locks the authoritative generic Job row for the
// transaction. An expired/reaped/cancelled lease cannot authorize new writes.
// Cancellation finalization deliberately uses allowCancelled=true.
export async function assertStudioLeaseInTx(tx:StudioRenderTx,allowCancelled=false):Promise<void> {
  const e=studioRenderExecution();
  if(!e)return; // existing non-Story direct executor
  const held=await tx.job.updateMany({where:{id:e.jobId,entityId:e.renderId,organizationId:orgId(),kind:STUDIO_RENDER_KIND,
    leaseToken:e.leaseToken,status:"running",leaseExpiresAt:{gt:new Date()},...(allowCancelled?{}:{cancelRequested:false})},
    data:{leaseToken:{increment:0}}});
  if(held.count!==1)throw new LeaseLostError("Story render lease expired, was cancelled or was reclaimed");
}
export async function studioRenderWrite<T>(fn:(tx:StudioRenderTx)=>Promise<T>,allowCancelled=false):Promise<T>{
  return db.$transaction(async tx=>{await assertStudioLeaseInTx(tx,allowCancelled);return fn(tx);});
}
export async function verifyStudioLease():Promise<boolean>{
  const e=studioRenderExecution();if(!e)return false;
  const r=await db.job.findFirst({where:{id:e.jobId,entityId:e.renderId,organizationId:orgId(),kind:STUDIO_RENDER_KIND,status:"running",
    leaseToken:e.leaseToken,leaseExpiresAt:{gt:new Date()}},select:{cancelRequested:true}});
  if(!r)throw new LeaseLostError("Story render lease expired or reclaimed");
  return r.cancelRequested;
}

/** Revision, receipt, catalog rights and byte identities are bound at admission
 * and recomputed before execution and publication. Dates are serialized
 * explicitly (canonicalStringify deliberately does not serialize Date). */
export async function storyRenderSnapshot(tx:StudioRenderTx, project:StudioProject):Promise<string>{
  const org=project.organizationId;
  const revision=await tx.planRevision.findFirst({where:{id:project.currentPlanRevisionId??"",projectId:project.id,organizationId:org},
    select:{id:true,planJson:true,laneDocJson:true}});
  if(!revision)throw new HttpError(409,"current Story revision is missing");
  if(isNativeClassicLocal(project.lane,project.voice)){
    const full=await tx.planRevision.findFirst({where:{id:revision.id,projectId:project.id,organizationId:org}});
    if(!full)throw new HttpError(409,"current Classic revision missing");
    const doc=parseLaneDoc(full.laneDocJson),plan=parsePlanEnvelope(full.planJson);
    await validateClassicLocalNarration(tx,project,full,doc,plan,false);
    await (await import("./classic-local-assets")).validateClassicApprovedAssets(tx,project,full,doc,plan,false);
    await validateClassicMusicSnapshot(tx,project);
  }
  const receipt=await tx.audioReceiptRecord.findFirst({where:{projectId:project.id,organizationId:org},orderBy:[{createdAt:"desc"},{id:"desc"}],
    select:{id:true,sourceHash:true,receiptJson:true,narrationAssetId:true,durationMs:true}});
  const assets=await tx.assetRecord.findMany({where:{projectId:project.id,organizationId:org},orderBy:{id:"asc"},
    select:{id:true,assetId:true,sceneRef:true,kind:true,sourceKind:true,provider:true,storageKey:true,contentHash:true,width:true,height:true,durationMs:true,license:true,bytes:true}});
  const keys=assets.filter(a=>a.kind==="image"||a.kind==="video").map(a=>a.storageKey);
  const catalog=keys.length?await tx.mediaAsset.findMany({where:{organizationId:org,storageKey:{in:keys},OR:[{videoId:null},{videoId:project.id}]},
    orderBy:{id:"asc"},select:{id:true,storageKey:true,kind:true,contentHash:true,rightsStatus:true,verificationStatus:true,verificationJson:true,requestJson:true,
      licenseLabel:true,licenseUrl:true,attributionRequired:true,attributionText:true,sourcePageUrl:true,bytes:true,width:true,height:true,durationMs:true}}):[];
  let islamicHistory=true;
  try{islamicHistory=JSON.parse(project.briefJson).contentPolicy==="islamic-history";}catch{/* fail closed */}
  const decisions=await tx.studioEvent.findMany({where:{projectId:project.id,organizationId:org,stage:"story-asset-decision"},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,sceneRef:true,message:true}});
  const byScene=new Map<string,typeof decisions[number]>();
  for(const d of decisions){if(d.sceneRef&&!byScene.has(d.sceneRef))byScene.set(d.sceneRef,d);}
  for(const a of assets.filter(a=>a.kind==="image"||a.kind==="video")){
    let rows=catalog.filter(c=>c.storageKey===a.storageKey);
    if(a.sourceKind==="reused"&&rows.length>0){
      const d=a.sceneRef?byScene.get(a.sceneRef):undefined;
      let selection: {assetId?:string;status?:string;contentPolicy?:string;approvedContentHash?:string}|null=null;
      try{selection=d?JSON.parse(d.message):null;}catch{/* fail closed */}
      if(!selection||selection.status!=="approved"||selection.contentPolicy!==(islamicHistory?"islamic-history":"standard")||
          (a.kind==="video"&&selection.approvedContentHash!==a.contentHash))throw new HttpError(409,"Story catalog evidence approval stale");
      rows=rows.filter(r=>r.id===selection?.assetId);
      if(rows.length!==1)throw new HttpError(409,"Story approved catalog evidence missing");
    }
    if(rows.length>0 && !rows.some(r=>r.contentHash===a.contentHash&&r.verificationStatus==="pass"&&
      ["approved","provider-licensed","attribution-required"].includes(r.rightsStatus)&&storyVideoAllowedForPolicy(r,islamicHistory)))
      throw new HttpError(409,"Story visual rights or policy binding is stale");
    if((a.kind==="video"||a.sourceKind==="reused")&&rows.length===0)
      throw new HttpError(409,"Story catalog evidence is missing; review asset");
  }
  const music=parseApprovedMusic(project.musicSelectionJson);
  const trackIds=music?.mode==="cues"?music.trackReceipts.map(r=>r.trackId):music?[music.trackId]:[];
  const tracks=trackIds.length?await tx.musicTrack.findMany({where:{id:{in:trackIds},organizationId:org},orderBy:{id:"asc"}}):[];
  if(tracks.length!==new Set(trackIds).size||tracks.some(t=>!t.isActive||(t.licenseExpiry!==null&&t.licenseExpiry<=new Date())))
    throw new HttpError(409,"approved music rights are missing, revoked or expired");
  const musicRights=JSON.parse(JSON.stringify(tracks)); // serialize Dates before canonical hash
  return sha256Hex(canonicalStringify({project:{id:project.id,organizationId:org,lane:project.lane,briefHash:project.briefHash,
    briefJson:project.briefJson,voice:project.voice,fps:project.fps,aspect:project.aspect,music:project.musicSelectionJson},
    revision,receipt,assets,catalog,decisions:[...byScene.values()].sort((a,b)=>a.id.localeCompare(b.id)),musicRights}));
}

export async function lockStoryPublicationInputs(tx:StudioRenderTx,project:StudioProject):Promise<void>{
  if(isLocalSqliteUrl(resolveDatabaseUrl()))return; // lease CAS owns SQLite writer lock
  const org=project.organizationId;
  // Lock in deterministic order; user edit/rights revocation cannot race the
  // final metadata transaction after the bound metadata is validated.
  await tx.$queryRaw`SELECT id FROM "StudioProject" WHERE id=${project.id} AND "organizationId"=${org} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "PlanRevision" WHERE id=${project.currentPlanRevisionId??""} AND "organizationId"=${org} FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM "AssetRecord" WHERE "projectId"=${project.id} AND "organizationId"=${org} ORDER BY id FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM "AudioReceiptRecord" WHERE "projectId"=${project.id} AND "organizationId"=${org} ORDER BY id FOR SHARE`;
  await tx.$queryRaw`SELECT m.id FROM "MediaAsset" m WHERE m."organizationId"=${org} AND EXISTS (SELECT 1 FROM "AssetRecord" a WHERE a."projectId"=${project.id} AND a."organizationId"=${org} AND a."storageKey"=m."storageKey") ORDER BY m.id FOR SHARE`;
  const music=parseApprovedMusic(project.musicSelectionJson);
  const ids=music?.mode==="cues"?music.trackReceipts.map(r=>r.trackId):music?[music.trackId]:[];
  if(ids.length)await tx.$queryRaw(Prisma.sql`SELECT id FROM "MusicTrack" WHERE "organizationId"=${org} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE`);
}

export async function validateStudioRenderBinding(payload:StudioRenderPayload):Promise<void>{
  const project=await db.studioProject.findFirst({where:{id:payload.projectId,organizationId:payload.organizationId}});
  if(!project||!usesDurableStudioRender(project.lane,project.voice)||project.currentPlanRevisionId!==payload.revisionId||
    await storyRenderSnapshot(db,project)!==payload.snapshot)
    throw new HttpError(409,"Story render inputs changed since admission; review and start again");
}

/** Single row lock per organization serializes pending-budget admissions in
 * PostgreSQL. SQLite's transaction write lock/CAS serializes local writers. */
export async function lockStudioAdmission(tx:StudioRenderTx,organizationId:string):Promise<void>{
  if(!isLocalSqliteUrl(resolveDatabaseUrl())){
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Organization" WHERE id=${organizationId} FOR UPDATE`;
    if(rows.length!==1)throw new HttpError(404,"organization not found");
  }else{
    await tx.$executeRaw`UPDATE "Organization" SET id=id WHERE 1=0`;
    if(!await tx.organization.findUnique({where:{id:organizationId},select:{id:true}}))throw new HttpError(404,"organization not found");
  }
}
export async function enqueueStudioRenderInTx(tx:StudioRenderTx,project:StudioProject,render:RenderJob,tier:string,charge:boolean):Promise<void>{
  const ctx=assertCtx("enqueueStudioRenderInTx");
  if(project.organizationId!==ctx.organizationId||render.organizationId!==ctx.organizationId||render.projectId!==project.id)
    throw new HttpError(404,"project not found");
  const active=await tx.job.count({where:{organizationId:ctx.organizationId,kind:STUDIO_RENDER_KIND,status:{in:["pending","running"]}}});
  const cap=Number(process.env.IBISMUH_STUDIO_MAX_PENDING_RENDER_JOBS??4);
  if(!Number.isInteger(cap)||cap<1||cap>100)throw new HttpError(503,"Story queue admission limit not configured safely");
  if(active>=cap)throw new HttpError(429,"organization Story render queue is full; wait for existing jobs");
  if(charge){
    const gate=await gateTierRenderQuota({organizationId:ctx.organizationId,userId:ctx.userId,role:ctx.role,tier,tx});
    if(!gate.ok)throw new HttpError(gate.status,String(gate.body.error),String(gate.body.code));
  }
  if(!project.currentPlanRevisionId||!render.planFingerprint)throw new HttpError(409,"Story render plan binding missing");
  const payload:StudioRenderPayload={version:1,projectId:project.id,organizationId:ctx.organizationId,renderId:render.id,
    revisionId:project.currentPlanRevisionId,planFingerprint:render.planFingerprint,snapshot:await storyRenderSnapshot(tx,project),
    generation:render.retryCount};
  await tx.job.create({data:{organizationId:ctx.organizationId,userId:ctx.userId,kind:STUDIO_RENDER_KIND,entityId:render.id,
    idempotencyKey:`studio-render:${render.id}:${render.retryCount}`,status:"pending",payload:canonicalStringify(payload),maxAttempts:2}});
}

// Keep the paired mirror honest if a generic job terminalizes before handler
// entry (queued cancellation, missing membership, exhausted crash attempts).
// Select only bounded candidates; history and old pre-queue rows untouched.
async function reconcileOne(render:Pick<RenderJob,"id"|"projectId"|"organizationId"|"state">):Promise<void>{
  // Fast-path live queue rows, no lock or mutation on routine status polling.
  const standing=await db.job.findFirst({where:{kind:STUDIO_RENDER_KIND,entityId:render.id,organizationId:render.organizationId},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{status:true}});
  if(standing&&["pending","running"].includes(standing.status))return;
  await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,render.organizationId);
    const q=await tx.job.findFirst({where:{kind:STUDIO_RENDER_KIND,entityId:render.id,organizationId:render.organizationId},orderBy:[{createdAt:"desc"},{id:"desc"}]});
    if(q&&["pending","running"].includes(q.status))return;
    const cancel=q?.status==="cancelled";
    const row=await tx.renderJob.updateMany({where:{id:render.id,organizationId:render.organizationId,kind:STUDIO_RENDER_KIND,state:{in:ACTIVE_JOB_STATES}},
      data:{state:cancel?"cancelled":"failed",cancelRequested:cancel,endedAt:new Date(),
        failureClass:cancel?"user-cancelled":"worker-crash",label:cancel?"Cancelled":"Render interrupted",
        failureDetail:cancel?"Cancelled by user":"Durable render execution did not complete; review and explicitly resume"}});
    if(row.count)await tx.studioProject.updateMany({where:{id:render.projectId,organizationId:render.organizationId,status:"rendering"},data:{status:cancel?"planned":"failed"}});
  });
}
export async function reconcileStudioRenderForProject(projectId:string):Promise<void>{
  const row=await db.renderJob.findFirst({where:{projectId,organizationId:orgId(),kind:STUDIO_RENDER_KIND,state:{in:ACTIVE_JOB_STATES}},
    select:{id:true,projectId:true,organizationId:true,state:true}});
  if(row)await reconcileOne(row);
}
let maintenanceCursor:string|null=null;
let settledCursor:string|null=null;
export async function reconcileStudioRenderQueue():Promise<void>{
  await withCtxNull(async()=>{
    const rows=await db.renderJob.findMany({where:{kind:STUDIO_RENDER_KIND,state:{in:ACTIVE_JOB_STATES},...(maintenanceCursor?{id:{gt:maintenanceCursor}}:{})},
      orderBy:{id:"asc"},take:32,select:{id:true,projectId:true,organizationId:true,state:true}});
    maintenanceCursor=rows.length===32?rows[rows.length-1].id:null;
    for(const row of rows)await reconcileOne(row);
    // Crash after the authoritative ready commit but before generic outcome.
    // A failed/cancelled generic row may be repaired only with actual ready
    // metadata pointing to that exact Job-specific immutable key.
    const outcomes=await db.job.findMany({where:{kind:STUDIO_RENDER_KIND,status:{in:["failed","cancelled","interrupted"]},...(settledCursor?{id:{gt:settledCursor}}:{})},
      orderBy:{id:"asc"},take:32,select:{id:true,organizationId:true,entityId:true,status:true,leaseToken:true}});
    settledCursor=outcomes.length===32?outcomes[outcomes.length-1].id:null;
    for(const q of outcomes){
      const r=await db.renderJob.findFirst({where:{id:q.entityId,organizationId:q.organizationId,kind:STUDIO_RENDER_KIND,state:"ready"},
        select:{outputKey:true,outputSha256:true,outputBytes:true,validatedAt:true}});
      if(r?.outputKey?.endsWith(".mp4")&&r.outputKey.includes("/"+q.id+"-lease-")&&r.outputSha256&&r.outputBytes&&r.validatedAt)
        await db.job.updateMany({where:{id:q.id,organizationId:q.organizationId,status:q.status,leaseToken:q.leaseToken},data:{status:"done",progress:1,error:null,endedAt:r.validatedAt}});
    }
  });
}
