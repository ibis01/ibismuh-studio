// Disposable SQLite preview authority test: actual local render, quota-admitted local storage, and exact claimed lease fixture. The separate native editor harness runs an actual worker process. No paid/provider or remote object-store calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TransitionStyle } from "../src/lib/ibismuh/transitions";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,repairProject}=await import("../src/lib/ibismuh/pipeline");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {requestStoryTransitionPreview,getStoryTransitionPreview,cancelStoryTransitionPreview,getStoryTransitionPreviewArtifact,runStoryTransitionPreviewJob,reconcileStoryTransitionPreviews}=await import("../src/lib/ibismuh/story-transition-preview");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {put,materialize,stat}=await import("../src/lib/ibismuh/storage");
const nonce=randomUUID(), org=await db.organization.create({data:{name:"TR02 preview synthetic fixture",slug:"tr01-"+nonce}});
const other=await db.organization.create({data:{name:"TR01 foreign fixture",slug:"tr01-other-"+nonce}});
const user=await db.user.create({data:{email:`tr01-${nonce}@ibismuh.test`,passwordHash:"fixture-no-login",emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
try{
  const requested=[{narration:"Inspect the bridge deck and identify the main support.",visualIntent:"Inspect bridge deck supports"},{narration:"Record the inspection findings and compare the steel supports.",visualIntent:"Record inspection of steel supports"},{narration:"Review the route before returning to the office.",visualIntent:"Review bridge route map"}];
  const projectFixture=await scoped(()=>createProject({lane:"story",topic:"Bridge inspection",voice:"tongtong",script:requested.map(s=>s.narration).join("\n\n"),scenes:requested}));
  const id=projectFixture.project.id, initial=await scoped(()=>compilePlan(id));
  const scenes=initial.laneScenes;assert(scenes.length>=3);
  const body=(rev:typeof initial,sceneRef:string,style:TransitionStyle,durationMs:number)=>({op:"scene-transition",sceneRef,expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,transition:{style,durationMs}});
  await assert.rejects(()=>scoped(()=>repairProject(id,body(initial,scenes[1].id,"fade",500))),/measured narration/);
  const hash="a".repeat(64);
  const voice=await db.assetRecord.create({data:{projectId:id,organizationId:org.id,assetId:"narration",kind:"audio",sourceKind:"generated",provider:"fixture",storageKey:`tr01/${nonce}/fixture.wav`,contentHash:hash,license:"synthetic test",bytes:100}});
  const durationMs=scenes.length*2517;
  const receipt=buildAudioReceipt({sourceHash:hash,durationMs,sampleRate:24000,channels:1,sentenceSpans:scenes.map((s,i)=>({id:s.id,startMs:i*2517,endMs:(i+1)*2517})),provider:"flite",normalization:{applied:false}});
  await db.audioReceiptRecord.create({data:{projectId:id,organizationId:org.id,sourceHash:hash,durationMs,sampleRate:24000,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:voice.id}});
  const catalog=new Map<string,string>();
  for(const [i,scene] of scenes.entries()){
    const bytes=await readFile(i%2?"public/transitions/scene-b.jpg":"public/transitions/scene-a.jpg"),contentHash=createHash("sha256").update(bytes).digest("hex"),storageKey=`tr02/${nonce}/img-${i}.jpg`;
    await scoped(()=>put(storageKey,bytes));
    const lib=await db.mediaAsset.create({data:{organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fixture",providerAssetId:`tr01-${nonce}-${i}`,sourcePageUrl:"https://example.test/source",storageKey,contentHash,bytes:bytes.length,width:640,height:360,licenseLabel:"repository-owned test fixture",licenseUrl:"https://example.test/repository-fixture",attributionRequired:false,rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center"})}});
    catalog.set(scene.id,lib.id);
    await db.assetRecord.create({data:{projectId:id,organizationId:org.id,assetId:`img-${scene.id}`,kind:"image",sourceKind:"reused",provider:"fixture",storageKey,contentHash,width:640,height:360,license:"repository-owned test fixture",sceneRef:scene.id,bytes:bytes.length}});
  }
  const base=await scoped(()=>compilePlan(id));assert(base.plan.audioReceipt);
  async function approve(rev:typeof base){
    for(const s of rev.laneScenes){
      const asset=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:s.id}});
      await db.studioEvent.create({data:{projectId:id,organizationId:org.id,stage:"story-asset-decision",sceneRef:s.id,level:"info",message:JSON.stringify({sceneId:s.id,status:"approved",assetId:catalog.get(s.id),planRevisionId:rev.id,planFingerprint:rev.fingerprint,contentPolicy:"standard",...(asset.kind==="video"?{approvedContentHash:asset.contentHash,mediaKind:"video"}:{})})}});
    }
  }
  const dest=base.laneScenes[1].id;await approve(base);

  let transition=(await scoped(()=>repairProject(id,body(base,dest,"radial",500)))).planRevision;
  await approve(transition);
  const third=transition.laneScenes[2].id;
  transition=(await scoped(()=>repairProject(id,body(transition,third,"hblur",500)))).planRevision;
  const req={sceneRef:dest,expectedPlanRevisionId:transition.id,expectedPlanFingerprint:transition.fingerprint};
  await assert.rejects(()=>scoped(()=>requestStoryTransitionPreview(id,req)),/approvals are stale/);
  await approve(transition);
  // Concurrent idempotent admissions bind one preview and generic Job only.
  const results=await Promise.all([scoped(()=>requestStoryTransitionPreview(id,req)),scoped(()=>requestStoryTransitionPreview(id,req))]);
  assert.equal(results[0].id,results[1].id);
  const p=results[0];assert.equal(p.status,"queued");assert.equal(p.artifactUrl,null);
  assert.equal(await db.storyTransitionPreview.count({where:{projectId:id}}),1);
  assert.equal(await db.renderJob.count({where:{projectId:id}}),0);
  await assert.rejects(()=>scoped(()=>requestStoryTransitionPreview(id,{...req,sceneRef:third})),/already has an outstanding/);
  await assert.rejects(()=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},()=>getStoryTransitionPreviewArtifact(id,p.id)),/not found/);
  await assert.rejects(()=>scoped(()=>getStoryTransitionPreviewArtifact(id,p.id)),/not ready/);
  await scoped(()=>cancelStoryTransitionPreview(id,p.id));
  assert.equal((await scoped(()=>getStoryTransitionPreview(id,dest)))?.status,"cancelled");
  const running=await scoped(()=>requestStoryTransitionPreview(id,req));assert.notEqual(running.id,p.id);
  const cancelledJob=await db.job.findFirstOrThrow({where:{kind:"studio-transition-preview",entityId:running.id}});
  const cancelledLease=await claimJob(cancelledJob.id,"fixture:preview-cancel");assert(cancelledLease.claimed);
  await scoped(()=>cancelStoryTransitionPreview(id,running.id));
  assert(cancelledJob.payload);const cancelledPayload=JSON.parse(cancelledJob.payload);
  await assert.rejects(()=>scoped(()=>runWithJobLease(cancelledJob.id,cancelledLease.leaseToken,()=>runStoryTransitionPreviewJob(running.id,cancelledPayload))),/cancelled or lost/);
  assert.equal((await db.storyTransitionPreview.findUniqueOrThrow({where:{id:running.id}})).outputKey,null);
  await db.job.updateMany({where:{id:cancelledJob.id,status:"running",leaseToken:cancelledLease.leaseToken,cancelRequested:true},data:{status:"cancelled",endedAt:new Date()}});
  const next=await scoped(()=>requestStoryTransitionPreview(id,req));assert.notEqual(next.id,running.id);
  const q=await db.job.findFirstOrThrow({where:{kind:"studio-transition-preview",entityId:next.id}});
  const claim=await claimJob(q.id,"fixture:preview");assert(claim.claimed);
  // Actual handler under a real DB lease; generic completion is separately
  // exercised by queue batteries, here terminal CAS is explicit fixture step.
  assert(q.payload);const previewPayload=JSON.parse(q.payload);
  await scoped(()=>runWithJobLease(q.id,claim.leaseToken,()=>runStoryTransitionPreviewJob(next.id,previewPayload)));
  const completed=await db.job.updateMany({where:{id:q.id,status:"running",leaseToken:claim.leaseToken,cancelRequested:false},data:{status:"done",endedAt:new Date()}});
  assert.equal(completed.count,1);
  const ready=await scoped(()=>getStoryTransitionPreview(id,dest));assert.equal(ready?.status,"ready");
  assert(ready?.frameCount&&ready.frameCount<=75);assert(ready.startFrame!==null);
  const duplicateReady=await scoped(()=>requestStoryTransitionPreview(id,req));assert.equal(duplicateReady.id,next.id);
  const artifact=await scoped(()=>getStoryTransitionPreviewArtifact(id,next.id));
  const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-show_entries","stream=codec_type,width,height,r_frame_rate,nb_read_frames","-of","json",artifact.filePath],{encoding:"utf8"}));
  assert.equal(probe.streams.length,1);assert.equal(probe.streams[0].codec_type,"video");assert.equal(probe.streams[0].width,1280);assert.equal(probe.streams[0].height,720);assert.equal(Number(probe.streams[0].nb_read_frames),ready.frameCount);
  assert.equal(probe.streams[0].r_frame_rate,"30/1");
  assert(artifact.bytes>0);assert.equal(artifact.sha256,createHash("sha256").update(await readFile(artifact.filePath)).digest("hex"));
  assert.equal(await db.renderJob.count({where:{projectId:id}}),0);
  const stored=await db.storyTransitionPreview.findUniqueOrThrow({where:{id:next.id}});
  const a=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:dest}});
  const file=await materialize(a.storageKey),original=await readFile(file);
  await writeFile(file,Buffer.from("tampered"));
  await assert.rejects(()=>scoped(()=>getStoryTransitionPreviewArtifact(id,next.id)),/source bytes changed/);
  await writeFile(file,original);
  await db.mediaAsset.update({where:{id:catalog.get(dest)},data:{rightsStatus:"revoked"}});
  await assert.rejects(()=>scoped(()=>getStoryTransitionPreviewArtifact(id,next.id)),/rights-cleared|rights.*stale/);
  await db.mediaAsset.update({where:{id:catalog.get(dest)},data:{rightsStatus:"approved"}});
  const changed=(await scoped(()=>repairProject(id,body(transition,dest,"wipeleft",500)))).planRevision;
  assert.notEqual(changed.id,transition.id);
  await assert.rejects(()=>scoped(()=>getStoryTransitionPreviewArtifact(id,next.id)),/revision is stale/);
  await db.storyTransitionPreview.update({where:{id:next.id},data:{expiresAt:new Date(Date.now()-180000)}});
  await assert.rejects(()=>scoped(()=>getStoryTransitionPreviewArtifact(id,next.id)),/expired/);
  const usageBefore=(await db.storageUsage.findUniqueOrThrow({where:{organizationId:org.id}})).bytes;
  await reconcileStoryTransitionPreviews();
  const usageAfter=(await db.storageUsage.findUniqueOrThrow({where:{organizationId:org.id}})).bytes;
  assert.equal(Number(usageBefore-usageAfter),artifact.bytes);
  const cleaned=await db.storyTransitionPreview.findUniqueOrThrow({where:{id:next.id}});assert(cleaned.cleanedAt);assert.equal(cleaned.outputKey,null);assert(stored.outputKey);assert.equal(await stat(stored.outputKey),null);
  console.log("TR02 preview admission PASS: concurrent dedupe, scoped authorization, cancelled/requeued, actual silent compositor under DB lease, hash/rights/stale/expiry refusal and quota cleanup; no RenderJob");
}finally{await db.organization.delete({where:{id:org.id}});await db.organization.delete({where:{id:other.id}});await db.user.delete({where:{id:user.id}});await db.$disconnect();}
