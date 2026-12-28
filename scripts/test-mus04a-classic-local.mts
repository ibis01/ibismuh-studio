// MUS04A disposable SQLite authority. CI is dependency-free: an explicitly
// fictional PCM/receipt fixture tests admission, not speech quality. Set
// MUS04A_REAL_PIPER=1 with already provisioned pinned local models to exercise
// the actual native narration service. No paid/provider or production calls.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,readFile,rm,writeFile} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject,updateProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateNarrationReceipt,generateAssetsForPlan,startRender,cancelActiveRender,resumeRender}=await import("../src/lib/ibismuh/pipeline");
const {storyRenderSnapshot,parseStudioRenderPayload,validateStudioRenderBinding,withStudioRenderExecution,studioRenderWrite,reconcileStudioRenderQueue}=await import("../src/lib/ibismuh/studio-render-queue");
const {claimJob,reapExpiredLeases,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {sha256HexBytes}=await import("../src/lib/ibismuh/canonical");
const {safeAssetPath}=await import("../src/lib/ibismuh/dto-mappers");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts");
const {put,remove,materialize}=await import("../src/lib/ibismuh/storage");
const {usesDurableStudioRender}=await import("../src/lib/ibismuh/studio-catalogs");
const nonce=randomUUID(),org=await db.organization.create({data:{name:"MUS04A fixture",slug:"mus04a-"+nonce}});
const other=await db.organization.create({data:{name:"MUS04A foreign fixture",slug:"mus04a-other-"+nonce}});
const user=await db.user.create({data:{email:"mus04a-"+nonce+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
const foreign=<T>(f:()=>Promise<T>)=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},f);
const voice="piper:en_US-joe-medium",narration="A bridge connects two river banks. Inspect the deck for cracks. Record each inspection finding.";
const originalPython=process.env.IBISMUH_LOCAL_TTS_PYTHON,originalModels=process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const storageKeys:string[]=[];let projectId="";
try {
  registerDefaultHandlers();
  assert(usesDurableStudioRender("classic",voice));assert(!usesDurableStudioRender("classic","tongtong"));assert(!usesDurableStudioRender("slides",voice));
  await assert.rejects(()=>scoped(()=>createProject({lane:"slides",topic:"Fixture",voice})),/only in Story and Classic/);
  const state=await scoped(()=>createProject({lane:"classic",topic:"Synthetic inspection",script:narration,voice}));projectId=state.project.id;
  const first=await scoped(()=>compilePlan(projectId));
  assert.equal(first.laneScenes.length,3);
  assert.equal(first.laneScenes.map(s=>s.narration).join(" "),narration);
  delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
  await assert.rejects(()=>scoped(()=>generateNarrationReceipt(projectId)),/not configured/);
  assert.equal(await db.audioReceiptRecord.count({where:{projectId}}),0);
  assert.equal(await db.assetRecord.count({where:{projectId,kind:"audio"}}),0);
  if(originalPython!==undefined)process.env.IBISMUH_LOCAL_TTS_PYTHON=originalPython;
  if(originalModels!==undefined)process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=originalModels;
  let measured:Awaited<ReturnType<typeof compilePlan>>;
  if(process.env.MUS04A_REAL_PIPER==="1"){
    const result=await scoped(()=>generateNarrationReceipt(projectId));measured=result.planRevision;
    assert.equal(result.audioReceipt.provider,"piper-local");assert.equal(result.audioReceipt.model,"Piper/en_US-joe-medium@6992629");
    assert.equal(result.audioReceipt.sampleRate,22050);assert.equal(result.audioReceipt.channels,1);
    console.log("MUS04A real native Piper Joe synthesis: "+result.audioReceipt.durationMs+"ms measured");
  }else{
    // Fictional 3s bounded PCM signal, not real speech or a provider output.
    // Inject it only to test the persisted authority/queue without a model in CI.
    const samples=22050*3,pcm=Buffer.alloc(44+samples*2);
    pcm.write("RIFF",0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write("WAVEfmt ",8);
    pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);
    pcm.writeUInt32LE(22050,24);pcm.writeUInt32LE(44100,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);
    pcm.write("data",36);pcm.writeUInt32LE(samples*2,40);for(let i=0;i<samples;i++)pcm.writeInt16LE(i%2?100:-100,44+i*2);
    const hash=sha256HexBytes(pcm),storageKey=projectId+"/narration-"+hash+".wav",file=safeAssetPath(storageKey);
    await mkdir(path.dirname(file),{recursive:true});await writeFile(file,pcm);
    const asset=await db.assetRecord.create({data:{projectId,organizationId:org.id,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:"piper-local",storageKey,contentHash:hash,durationMs:3000,license:"Fictional non-speech authority fixture",bytes:pcm.length}});
    const receipt=buildAudioReceipt({sourceHash:hash,narrationTextHash:localNarrationTextHash(narration),durationMs:3000,sampleRate:22050,channels:1,sentenceSpans:first.laneScenes.map((_,i)=>({id:"sent-"+(i+1),startMs:i*1000,endMs:(i+1)*1000})),normalization:{applied:false},provider:"piper-local",model:"Piper/en_US-joe-medium@6992629"});
    await db.audioReceiptRecord.create({data:{projectId,organizationId:org.id,sourceHash:hash,durationMs:3000,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:asset.id}});
    measured=await scoped(()=>compilePlan(projectId));
    console.log("MUS04A CI: fictional measured PCM/identity fixture (not actual synthesis)");
  }
  assert(measured.plan.audioReceipt&&measured.plan.narration.source==="sentence-timestamps");
  assert.equal(measured.plan.beats.at(-1)?.narrationWindow.endMs,measured.plan.audioReceipt.durationMs);
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/Approve the current Classic still/);
  assert.equal(await db.renderJob.count({where:{projectId}}),0);
  const images=new Map<string,string>();
  for(const [i,s] of measured.laneScenes.entries()){
    const bytes=await sharp({create:{width:128,height:96,channels:3,background:{r:40+i*30,g:60,b:90}}}).png().toBuffer();
    const key="mus04a/"+nonce+"/"+s.id+".png";storageKeys.push(key);await scoped(()=>put(key,bytes));
    const lib=await db.mediaAsset.create({data:{organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-test-only",providerAssetId:nonce+"-"+s.id,sourcePageUrl:"https://example.test/fictional-fixture",storageKey:key,contentHash:sha256HexBytes(bytes),bytes:bytes.length,width:128,height:96,licenseLabel:"Fictional CC0 test fixture",licenseUrl:"https://example.test/fixture-license",attributionRequired:false,rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({faceStatus:"none",safetyFlags:[]})}});
    images.set(s.id,lib.id);
  }
  async function approve(rev:typeof measured){
    for(const s of rev.laneScenes){
      const id=images.get(s.id);assert(id);
      const lib=await db.mediaAsset.findUniqueOrThrow({where:{id}});
      await db.studioEvent.create({data:{projectId,organizationId:org.id,stage:"story-asset-decision",sceneRef:s.id,level:"info",message:JSON.stringify({sceneId:s.id,assetId:id,status:"approved",mediaKind:"image",approvedContentHash:lib.contentHash,actor:user.id,planRevisionId:rev.id,planRevision:rev.revision,planFingerprint:rev.fingerprint,contentPolicy:"standard"})}});
    }
  }
  await approve(measured);await scoped(()=>generateAssetsForPlan(projectId));
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/stale or missing approval/);
  const {getProjectState}=await import("../src/lib/ibismuh/repo");
  const current=(await scoped(()=>getProjectState(projectId))).planRevision;assert(current);
  await approve(current);
  await assert.rejects(()=>foreign(()=>startRender(projectId)),/not found/);
  await db.studioProject.update({where:{id:projectId},data:{musicSelectionJson:"{}"}});
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/stored music approval is invalid/);
  await db.studioProject.update({where:{id:projectId},data:{musicSelectionJson:null}});
  const sound=await db.assetRecord.findFirstOrThrow({where:{projectId,kind:"audio"}});
  const file=safeAssetPath(sound.storageKey),original=await readFile(file);
  await writeFile(file,Buffer.from("tampered"));await assert.rejects(()=>scoped(()=>startRender(projectId)),/audio bytes changed/);await writeFile(file,original);
  const libId=images.values().next().value;assert(libId);
  const lib=await db.mediaAsset.findUniqueOrThrow({where:{id:libId}});
  assert(lib.storageKey);const local=await scoped(()=>materialize(lib.storageKey as string)),image=await readFile(local);
  await writeFile(local,Buffer.from("tampered"));await assert.rejects(()=>scoped(()=>startRender(projectId)),/bytes missing or changed/);await writeFile(local,image);
  await db.mediaAsset.update({where:{id:lib.id},data:{rightsStatus:"unverified"}});
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/rights\/content changed/);await db.mediaAsset.update({where:{id:lib.id},data:{rightsStatus:"approved"}});
  const render=await scoped(()=>startRender(projectId));assert.equal(render.state,"queued");
  const generic=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:render.id,organizationId:org.id}});
  assert.equal(generic.status,"pending");assert(generic.payload);
  const payload=await scoped(async()=>parseStudioRenderPayload(JSON.parse(generic.payload as string),render.id));
  await scoped(()=>validateStudioRenderBinding(payload));
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/already/);
  await assert.rejects(()=>scoped(()=>compilePlan(projectId)),/cannot modify Classic/);
  await assert.rejects(()=>scoped(()=>generateNarrationReceipt(projectId)),/cannot modify Classic/);
  await assert.rejects(()=>scoped(()=>updateProject(projectId,{title:"stale edit"})),/render job is active/);
  const claim=await claimJob(generic.id,"fixture:classic");assert(claim.claimed);
  const fenced=(token:number,label:string)=>scoped(()=>runWithJobLease(generic.id,token,()=>withStudioRenderExecution(payload,()=>studioRenderWrite(tx=>tx.renderJob.update({where:{id:render.id},data:{label}})))));
  await fenced(claim.leaseToken,"original holder");
  await db.job.update({where:{id:generic.id},data:{leaseExpiresAt:new Date(Date.now()-1)}});
  await reapExpiredLeases();const reclaimed=await claimJob(generic.id,"fixture:classic-reclaim");assert(reclaimed.claimed);
  await assert.rejects(()=>fenced(claim.leaseToken,"stale holder"));
  await fenced(reclaimed.leaseToken,"new holder");
  await db.job.update({where:{id:generic.id},data:{leaseExpiresAt:new Date(Date.now()-1)}});
  await reapExpiredLeases();await reconcileStudioRenderQueue();
  assert.equal((await db.renderJob.findUniqueOrThrow({where:{id:render.id}})).state,"failed");
  const resumed=await scoped(()=>resumeRender(projectId));assert.equal(resumed.state,"queued");
  const row=await db.studioProject.findUniqueOrThrow({where:{id:projectId}});
  const q=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:resumed.id}});
  const next=await scoped(async()=>parseStudioRenderPayload(JSON.parse(q.payload as string),resumed.id));
  assert.equal(await scoped(()=>storyRenderSnapshot(db,row)),next.snapshot);
  assert.equal((await scoped(()=>cancelActiveRender(projectId))).state,"cancelled");
  assert.equal((await db.job.findUniqueOrThrow({where:{id:q.id}})).status,"cancelled");
  console.log("MUS04A Classic measured local narration, approved still binding, durable snapshot/admission/lease reclaim/cancel/resume and tamper/tenant/active/music refusal PASS");
}finally{
  for(const key of storageKeys)await scoped(()=>remove(key)).catch(()=>undefined);
  if(projectId)await rm(safeAssetPath(projectId),{recursive:true,force:true});
  await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});
  await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
}
