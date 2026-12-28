// Disposable actual SQLite + private local storage. Existing repository-owned
// narration fixture; no speech/music generation. Only explicitly approved
// original non-musical wind and rain recipes produce new audio in this test.
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production")throw Error("SND01 fixture requires disposable local SQLite");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,startRender,cancelActiveRender,resumeRender}=await import("../src/lib/ibismuh/pipeline");
const {getStudioStorySound,approveStudioSound,parseApprovedSound,validatedStudioSound}=await import("../src/lib/ibismuh/studio-story-sound");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {put,materialize,remove}=await import("../src/lib/ibismuh/storage");
const {storyRenderSnapshot,parseStudioRenderPayload}=await import("../src/lib/ibismuh/studio-render-queue");
const {claimJob,reapExpiredLeases}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
registerDefaultHandlers();
const {canonicalStringify,sha256Hex}=await import("../src/lib/ibismuh/canonical");
const {computeStageFingerprint}=await import("../src/lib/ibismuh/studio-stages");
const nonce=randomUUID(),org=await db.organization.create({data:{name:"SND01 fictional",slug:"snd01-"+nonce}}),foreign=await db.organization.create({data:{name:"SND01 foreign",slug:"snd01-foreign-"+nonce}});
const user=await db.user.create({data:{email:`snd01-${nonce}@example.test`,passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const keys:string[]=[];
try{
  const scenes=[{narration:"Inspect the outdoor electrical connection in the wind.",visualIntent:"Inspect an exposed connection"},{narration:"Review the reading during a rain shower.",visualIntent:"Review readings in rain"}];
  const project=await scoped(()=>createProject({lane:"story",topic:"Fictional weather inspection",script:scenes.map(s=>s.narration).join("\n\n"),voice:"tongtong",scenes}));
  const id=project.project.id;
  const off=await scoped(()=>getStudioStorySound(id));assert.equal(off.selection.mode,"off");assert.equal(off.narrationReady,false);
  assert.equal((await scoped(()=>approveStudioSound(id,{mode:"off"}))).selection.mode,"off");
  const initial=await scoped(()=>compilePlan(id));
  assert.equal(initial.laneScenes.length,2);
  const controls=(r:typeof initial)=>({mode:"scenes",expectedPlanRevisionId:r.id,expectedPlanFingerprint:r.fingerprint,cues:[{sceneRef:r.laneScenes[0].id,kind:"wind",gain:0.1},{sceneRef:r.laneScenes[1].id,kind:"rain",gain:0.1}]});
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,controls(initial))),/measured Story narration/);
  assert.equal(await db.mediaAsset.count({where:{organizationId:org.id,kind:"audio"}}),0);
  // Reuse existing authorized 5.300s narration bytes purely as a measured
  // clock fixture; not a claim of semantic fidelity to fictional scene text.
  const voice=await readFile("docs/demos/wbsprint01b-solar-benchmark/narration/grid-load.wav"),voiceKey=`snd01-fixture/${nonce}/voice.wav`;
  keys.push(voiceKey);await scoped(()=>put(voiceKey,voice));
  const narration=await db.assetRecord.create({data:{projectId:id,organizationId:org.id,assetId:"narration",kind:"audio",sourceKind:"generated",provider:"repository-fixture",storageKey:voiceKey,contentHash:hash(voice),license:"Repository-owned measured narration fixture",bytes:voice.length}});
  const receipt=buildAudioReceipt({sourceHash:hash(voice),durationMs:5300,sampleRate:22050,channels:1,sentenceSpans:initial.laneScenes.map((s,i)=>({id:s.id,startMs:i*2650,endMs:(i+1)*2650})),provider:"flite",normalization:{applied:false}});
  await db.audioReceiptRecord.create({data:{projectId:id,organizationId:org.id,sourceHash:hash(voice),durationMs:5300,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:narration.id}});
  const catalog=new Map<string,string>();
  for(const [i,s] of initial.laneScenes.entries()){
    const bytes=await readFile(i===0?"public/transitions/scene-a.jpg":"public/transitions/scene-b.jpg"),key=`snd01-fixture/${nonce}/image-${i}.jpg`;
    await scoped(()=>put(key,bytes));keys.push(key);
    const row=await db.mediaAsset.create({data:{organizationId:org.id,kind:"image",sourceKind:"stock",provider:"fixture",providerAssetId:nonce+"-"+i,sourcePageUrl:"https://example.test/repository-fixture",storageKey:key,contentHash:hash(bytes),bytes:bytes.length,width:640,height:360,licenseLabel:"Repository-owned fixture",licenseUrl:"https://example.test/repository-fixture",attributionRequired:false,rightsStatus:"approved",verificationStatus:"pass",requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center"})}});
    catalog.set(s.id,row.id);
    await db.assetRecord.create({data:{projectId:id,organizationId:org.id,assetId:`img-${s.id}`,kind:"image",sourceKind:"reused",provider:"fixture",storageKey:key,contentHash:hash(bytes),width:640,height:360,license:"Repository-owned fixture",sceneRef:s.id,bytes:bytes.length}});
  }
  const base=await scoped(()=>compilePlan(id));assert(base.plan.audioReceipt);
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,controls(base))),/current visual approval/);
  assert.equal(await db.mediaAsset.count({where:{organizationId:org.id,kind:"audio"}}),0);
  async function approveVisuals(r:typeof initial){
    for(const s of r.laneScenes)await db.studioEvent.create({data:{projectId:id,organizationId:org.id,stage:"story-asset-decision",sceneRef:s.id,level:"info",message:JSON.stringify({sceneId:s.id,status:"approved",assetId:catalog.get(s.id),planRevisionId:r.id,planFingerprint:r.fingerprint,contentPolicy:"standard"})}});
  }
  await approveVisuals(base);
  await assert.rejects(()=>withCtx({organizationId:org.id,userId:user.id,role:"viewer"},()=>approveStudioSound(id,controls(base))),/edit permission/);
  await assert.rejects(()=>withCtx({organizationId:foreign.id,userId:user.id,role:"owner"},()=>approveStudioSound(id,controls(base))),/not found/);
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,{...controls(base),cues:[{sceneRef:base.laneScenes[0].id,kind:"boom",gain:0.1}]})),/invalid Story ambience/);
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,{...controls(base),cues:[{sceneRef:base.laneScenes[0].id,kind:"wind",gain:0.13}]})),/invalid Story ambience/);
  // Exact predecessor snapshot calculation with the old object shape;
  // null sound fields must not alter any pre-SND queue identity.
  const p=await db.studioProject.findUniqueOrThrow({where:{id}});
  const revision=await db.planRevision.findFirstOrThrow({where:{id:base.id},select:{id:true,planJson:true,laneDocJson:true}});
  const r=await db.audioReceiptRecord.findFirstOrThrow({where:{projectId:id},select:{id:true,sourceHash:true,receiptJson:true,narrationAssetId:true,durationMs:true}});
  const assets=await db.assetRecord.findMany({where:{projectId:id},orderBy:{id:"asc"},select:{id:true,assetId:true,sceneRef:true,kind:true,sourceKind:true,provider:true,storageKey:true,contentHash:true,width:true,height:true,durationMs:true,license:true,bytes:true}});
  const visuals=await db.mediaAsset.findMany({where:{organizationId:org.id,kind:"image"},orderBy:{id:"asc"},select:{id:true,storageKey:true,kind:true,contentHash:true,rightsStatus:true,verificationStatus:true,verificationJson:true,requestJson:true,licenseLabel:true,licenseUrl:true,attributionRequired:true,attributionText:true,sourcePageUrl:true,bytes:true,width:true,height:true,durationMs:true}});
  const decisions=await db.studioEvent.findMany({where:{projectId:id,stage:"story-asset-decision"},orderBy:{id:"asc"},select:{id:true,sceneRef:true,message:true}});
  const priorSnapshot=sha256Hex(canonicalStringify({project:{id:p.id,organizationId:p.organizationId,lane:p.lane,briefHash:p.briefHash,briefJson:p.briefJson,voice:p.voice,fps:p.fps,aspect:p.aspect,music:p.musicSelectionJson},revision,receipt:r,assets,catalog:visuals,decisions,musicRights:[]}));
  assert.equal(await scoped(()=>storyRenderSnapshot(db,p)),priorSnapshot,"legacy sound-off queue hash unchanged");
  const offJob=await scoped(()=>startRender(id));assert.equal(offJob.soundMixFingerprint,null);
  const offRow=await db.renderJob.findUniqueOrThrow({where:{id:offJob.id}});await scoped(()=>cancelActiveRender(id));
  const state=await scoped(()=>approveStudioSound(id,controls(base)));assert.equal(state.selection.mode,"scenes");assert.equal(state.stale,false);assert(state.selection.fingerprint);
  const saved=await db.studioProject.findUniqueOrThrow({where:{id}}),approved=parseApprovedSound(saved.soundSelectionJson);assert(approved);
  assert.equal(approved.sources.length,2);assert.equal(approved.compiledCues[0].startSample,0);assert.equal(approved.compiledCues[0].endSample,approved.compiledCues[1].startSample);
  assert.equal(approved.compiledCues[1].endSample,5300*48);assert.equal(approved.compiledCues[0].sourceSamples,2880000);
  const input=await scoped(()=>validatedStudioSound(saved,approved));assert(input);assert.equal(input.totalMs,5300);assert.equal(input.ambienceCues.length,2);
  const catalogSources=await db.mediaAsset.findMany({where:{organizationId:org.id,kind:"audio"}});assert.equal(catalogSources.length,2);for(const a of catalogSources)if(a.storageKey)keys.push(a.storageKey);
  assert.equal((await scoped(()=>approveStudioSound(id,controls(base)))).selection.fingerprint,approved.fingerprint);
  assert.equal(await db.mediaAsset.count({where:{organizationId:org.id,kind:"audio"}}),2,"immutable verified source reuse");
  const oldStage=computeStageFingerprint("audio-mix","story",{audioReceiptHash:approved.receiptHash});
  assert.notEqual(computeStageFingerprint("audio-mix","story",{audioReceiptHash:approved.receiptHash,soundMixFingerprint:approved.fingerprint}).fingerprint,oldStage.fingerprint);
  const job=await scoped(()=>startRender(id));assert.equal(job.soundMixFingerprint,approved.fingerprint);
  const row=await db.renderJob.findUniqueOrThrow({where:{id:job.id}});assert.notEqual(row.idempotencyKey,offRow.idempotencyKey);assert.equal(row.soundMixJson,saved.soundSelectionJson);
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,{mode:"off"})),/render is active/);
  const generic=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:job.id}});assert(generic.payload);
  const payload=await scoped(async()=>parseStudioRenderPayload(JSON.parse(generic.payload??""),job.id));
  assert.equal(payload.snapshot,await scoped(()=>storyRenderSnapshot(db,saved)));
  const lease=await claimJob(generic.id,"fixture:original-sound");assert(lease.claimed);
  await db.job.updateMany({where:{id:generic.id,leaseToken:lease.leaseToken},data:{leaseExpiresAt:new Date(Date.now()-1000)}});
  assert(await reapExpiredLeases()>=1);
  const recovered=await db.job.findUniqueOrThrow({where:{id:generic.id}});assert.equal(recovered.status,"pending");assert(recovered.leaseToken>lease.leaseToken);assert.equal(recovered.payload,generic.payload);
  await scoped(()=>cancelActiveRender(id));const resumed=await scoped(()=>resumeRender(id));assert.equal(resumed.soundMixFingerprint,approved.fingerprint);await scoped(()=>cancelActiveRender(id));
  const source=catalogSources[0];assert(source.storageKey);const local=await materialize(source.storageKey),original=await readFile(local);
  await writeFile(local,Buffer.from("tampered"));
  await assert.rejects(()=>scoped(()=>startRender(id)),/bytes changed/);await writeFile(local,original);
  await db.mediaAsset.update({where:{id:source.id},data:{rightsStatus:"revoked"}});
  await assert.rejects(()=>scoped(()=>startRender(id)),/rights|verification/);assert.equal(await db.mediaAsset.count({where:{organizationId:org.id,kind:"audio"}}),2);
  assert.equal((await scoped(()=>getStudioStorySound(id))).stale,true);
  await db.mediaAsset.update({where:{id:source.id},data:{rightsStatus:"approved"}});
  const newPlan=await scoped(()=>compilePlan(id));
  await assert.rejects(()=>scoped(()=>startRender(id)),/stale/);
  await scoped(()=>approveStudioSound(id,{mode:"off"}));
  await assert.rejects(()=>scoped(()=>resumeRender(id)),/approval changed/);
  await approveVisuals(newPlan);
  const rowP=await db.studioProject.findUniqueOrThrow({where:{id}});const brief=JSON.parse(rowP.briefJson);brief.contentPolicy="islamic-history";
  await db.studioProject.update({where:{id},data:{briefJson:canonicalStringify(brief)}});
  await assert.rejects(()=>scoped(()=>approveStudioSound(id,controls(newPlan))),/content policy/);
  assert.equal(await db.mediaAsset.count({where:{organizationId:org.id,kind:"audio"}}),2);
  console.log("SND01 actual SQLite admission PASS: original wind/rain, verified source reuse, measured samples, legacy off hash unchanged, immutable queue/restart/resume, stale/tenant/policy/tamper/revoked refusal, zero provider/music/speech generation");
}finally{
  for(const key of keys)await scoped(()=>remove(key)).catch(()=>undefined);
  await db.organization.delete({where:{id:org.id}});await db.organization.delete({where:{id:foreign.id}});await db.user.delete({where:{id:user.id}});await db.$disconnect();
}
