// Disposable SQLite preview authority test: actual local render, quota-admitted local storage, and exact claimed lease fixture. The separate native editor harness runs an actual worker process. No paid/provider or remote object-store calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TransitionStyle } from "../src/lib/ibismuh/transitions";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { assertStoryMotionTimeline } from "../src/lib/ibismuh/story-motion-contract";
import { storyBoundaryClock } from "../src/lib/ibismuh/story-boundary";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject,updateProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,repairProject,setStoryMotion,startRender,cancelActiveRender,resumeRender,generateNarrationReceipt,generateAssetsForPlan}=await import("../src/lib/ibismuh/pipeline");
const {buildAudioReceipt,serializeAudioReceipt,audioReceiptHash}=await import("../src/lib/ibismuh/audio-receipt");
const {put,materialize}=await import("../src/lib/ibismuh/storage");
const nonce=randomUUID(), org=await db.organization.create({data:{name:"MOT01 motion synthetic fixture",slug:"tr01-"+nonce}});
const other=await db.organization.create({data:{name:"TR01 foreign fixture",slug:"tr01-other-"+nonce}});
const user=await db.user.create({data:{email:`tr01-${nonce}@ibismuh.test`,passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
try{
  const requested=[{narration:"Inspect the bridge deck and identify the main support.",visualIntent:"Inspect bridge deck supports"},{narration:"Record the inspection findings and compare the steel supports.",visualIntent:"Record inspection of steel supports"},{narration:"Review the route before returning to the office.",visualIntent:"Review bridge route map"}];
  const projectFixture=await scoped(()=>createProject({lane:"story",topic:"Bridge inspection",voice:"tongtong",script:requested.map(s=>s.narration).join("\n\n"),scenes:requested}));
  const id=projectFixture.project.id, initial=await scoped(()=>compilePlan(id));
  const scenes=initial.laneScenes;assert(scenes.length>=3);
  const body=(rev:typeof initial,sceneRef:string,style:TransitionStyle,durationMs:number)=>({op:"scene-transition",sceneRef,expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,transition:{style,durationMs}});
  await assert.rejects(()=>scoped(()=>repairProject(id,body(initial,scenes[1].id,"fade",500))),/measured narration/);
  const settings={mode:"smart",intensity:12,curve:"smooth",vary:true} as const;
  const edit=(rev:typeof initial,sceneRef:string)=>({sceneRef,expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,action:"set" as const,settings});
  const reset=(rev:typeof initial,sceneRef:string)=>({sceneRef,expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,action:"reset" as const});
  await assert.rejects(()=>scoped(()=>setStoryMotion(id,edit(initial,scenes[0].id))),/measured narration/);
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

  const first=base.laneScenes[0].id, second=base.laneScenes[1].id;
  await approve(base);
  const legacyCamera=base.laneScenes[0].camera;
  const captions=base.plan.timeline.ops.filter(o=>o.op==="caption");
  const assetBytes=(await db.assetRecord.findMany({where:{projectId:id},orderBy:{id:"asc"}})).map(a=>[a.id,a.contentHash,a.storageKey]);
  assert.equal(storyBoundaryClock(base.laneScenes,base.plan.beats,base.plan.audioReceipt?.durationMs??null,base.plan.fps),null);
  await assert.rejects(()=>scoped(()=>setStoryMotion(id,{...edit(base,first),settings:{...settings,intensity:31}})),/Invalid Story Smart Motion settings/);
  await assert.rejects(()=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},()=>setStoryMotion(id,edit(base,first))),/not found/);
  const currentAsset=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:first}});
  await db.assetRecord.update({where:{id:currentAsset.id},data:{kind:"video"}});
  await assert.rejects(()=>scoped(()=>setStoryMotion(id,edit(base,first))),/verified still image/);
  await db.assetRecord.update({where:{id:currentAsset.id},data:{kind:"image"}});
  const authored=(await scoped(()=>setStoryMotion(id,edit(base,first)))).planRevision;
  const bound=authored.laneScenes[0].storyMotion;assert(bound);
  assert.equal(bound.assetId,catalog.get(first));assert.equal(bound.assetChecksum,currentAsset.contentHash);
  assert.equal(bound.receiptHash,audioReceiptHash(receipt));assert.deepEqual(bound.sourceSize,{width:640,height:360});
  assert.equal(bound.programFrameCount,76);assert.equal(bound.sourceFrameCount,76);
  assert.deepEqual(authored.laneScenes[0].camera,legacyCamera);
  assert.equal(authored.plan.timeline.ops.filter(o=>o.op==="transition").length,0,"motion activates exact cuts, no fictitious transition");
  assert.deepEqual(authored.plan.timeline.ops.filter(o=>o.op==="caption"),captions);
  assert.deepEqual((await db.assetRecord.findMany({where:{projectId:id},orderBy:{id:"asc"}})).map(a=>[a.id,a.contentHash,a.storageKey]),assetBytes);
  const clock=storyBoundaryClock(authored.laneScenes,authored.plan.beats,authored.plan.audioReceipt?.durationMs??null,authored.plan.fps);assert(clock);
  assertStoryMotionTimeline(authored.laneScenes,authored.plan.timeline.ops,clock);
  const corrupt=authored.plan.timeline.ops.map(o=>o.params?.contract==="story-motion-v1"?{...o,params:{...o.params,sourceFrameCount:77}}:o);
  assert.throws(()=>assertStoryMotionTimeline(authored.laneScenes,corrupt,clock),/differs from authored/);
  await assert.rejects(()=>scoped(()=>startRender(id)),/current visual approval|approvals are stale/);
  await assert.rejects(()=>scoped(()=>setStoryMotion(id,edit(base,first))),/revision changed/);
  await approve(authored);
  await assert.rejects(()=>scoped(()=>generateNarrationReceipt(id)),/Reset authored Story motion/);
  await assert.rejects(()=>scoped(()=>updateProject(id,{aspect:"9:16"})),/Reset authored Story motion/);
  const job=await scoped(()=>startRender(id));assert.equal(job.state,"queued");
  await assert.rejects(()=>scoped(()=>setStoryMotion(id,reset(authored,first))),/render is active/);
  await scoped(()=>cancelActiveRender(id));
  const cleared=(await scoped(()=>setStoryMotion(id,reset(authored,first)))).planRevision;
  assert.equal(cleared.laneScenes[0].storyMotion,undefined);assert.deepEqual(cleared.laneScenes[0].camera,legacyCamera);
  assert.equal(storyBoundaryClock(cleared.laneScenes,cleared.plan.beats,cleared.plan.audioReceipt?.durationMs??null,cleared.plan.fps),null);
  assert.deepEqual(cleared.plan.timeline.ops.filter(o=>o.op==="transition"),base.plan.timeline.ops.filter(o=>o.op==="transition"));
  await approve(cleared);
  const race=await Promise.allSettled([scoped(()=>setStoryMotion(id,edit(cleared,first))),scoped(()=>setStoryMotion(id,{...edit(cleared,first),settings:{...settings,mode:"zoom"}}))]);
  assert.equal(race.filter(r=>r.status==="fulfilled").length,1,"exact revision CAS single winner");
  const winner=race.find(r=>r.status==="fulfilled");assert(winner&&winner.status==="fulfilled");const current=winner.value.planRevision;
  await approve(current);
  const sameDoc=await scoped(()=>compilePlan(id));
  assert.deepEqual(sameDoc.laneScenes[0].storyMotion,current.laneScenes[0].storyMotion,"same-document recompile preserves exact authored motion");
  await approve(sameDoc);
  const planBefore=sameDoc.laneScenes[0].storyMotion;assert(planBefore);
  const transitioned=(await scoped(()=>repairProject(id,body(sameDoc,second,"fade",500)))).planRevision;
  const motionAfter=transitioned.laneScenes[0].storyMotion;assert(motionAfter);
  assert.equal(motionAfter.programFrameCount,76);assert.equal(motionAfter.sourceFrameCount,91);
  assert.deepEqual(motionAfter.plan,planBefore.plan);assert.deepEqual(motionAfter.settings,planBefore.settings);assert.deepEqual(motionAfter.baseCrop,planBefore.baseCrop);
  await assert.rejects(()=>scoped(()=>resumeRender(id)),/current visual approval|approvals are stale/);
  await approve(transitioned);
  const file=await materialize(currentAsset.storageKey),original=await readFile(file);
  await writeFile(file,Buffer.from("tampered"));
  await assert.rejects(()=>scoped(()=>startRender(id)),/source bytes missing|source bytes changed/);
  await writeFile(file,original);
  await db.mediaAsset.update({where:{id:catalog.get(first)},data:{requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center",safetyFlags:["unsafe"]})}});
  await assert.rejects(()=>scoped(()=>startRender(id)),/rights-cleared/);
  await assert.rejects(()=>scoped(()=>generateAssetsForPlan(id)),/rights-cleared/);
  await db.mediaAsset.update({where:{id:catalog.get(first)},data:{requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center"}),rightsStatus:"revoked"}});
  await assert.rejects(()=>scoped(()=>startRender(id)),/rights-cleared/);
  // Explicit reset removes the stale binding, not the underlying source or
  // transition, and does not authorize a render until review.
  const resetStale=(await scoped(()=>setStoryMotion(id,reset(transitioned,first)))).planRevision;
  assert.equal(resetStale.laneScenes[0].storyMotion,undefined);assert.deepEqual(resetStale.laneScenes[0].camera,legacyCamera);
  assert.deepEqual(resetStale.laneScenes[1].storyBoundary,transitioned.laneScenes[1].storyBoundary);
  await assert.rejects(()=>scoped(()=>startRender(id)),/approvals are stale|rights-cleared/);
  console.log("MOT01 SQLite motion admission PASS: measured actual still, strict approval/CAS/clock/fingerprint, unchanged captions/assets/legacy camera; transition post-roll rebind, stale bytes/rights/tenant/active/reset refusal");
}finally{await db.organization.delete({where:{id:org.id}});await db.organization.delete({where:{id:other.id}});await db.user.delete({where:{id:user.id}});await db.$disconnect();}
