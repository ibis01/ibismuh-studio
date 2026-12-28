// CAP local Classic: real disposable SQLite authority + fictional measured
// PCM/image fixture only. No speech synthesis, video render, paid/network calls.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,rm,writeFile} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {NextRequest} from "next/server";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Disposable local SQLite required");
process.env.DATABASE_URL=url;
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
process.env.IBISMUH_STUDIO_AUTH_SECRET=randomUUID()+randomUUID();
const {db}=await import("../src/lib/db"),{withCtx,createSessionRecord,createSessionToken}=await import("../src/lib/ibismuh/tenant");
const {SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {createProject,getProjectState}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateAssetsForPlan,startRender,cancelActiveRender,resumeRender,retryRender}=await import("../src/lib/ibismuh/pipeline");
const {storyRenderSnapshot,parseStudioRenderPayload,validateStudioRenderBinding}=await import("../src/lib/ibismuh/studio-render-queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {sha256HexBytes}=await import("../src/lib/ibismuh/canonical");
const {safeAssetPath,parseLaneDoc}=await import("../src/lib/ibismuh/dto-mappers");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {computePlanFingerprint,serializePlanEnvelope}=await import("../src/lib/ibismuh/plan-envelope");
const {compileTimeline}=await import("../src/lib/ibismuh/timeline-ops");
const {assembleLane}=await import("../src/lib/ibismuh/assemble");
const {localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts");
const {put,remove}=await import("../src/lib/ibismuh/storage");
const cap=await import("../src/lib/ibismuh/classic-measured-captions");
const {GET:exportRoute}=await import("../src/app/api/projects/[id]/export/route");
const nonce=randomUUID(),org=await db.organization.create({data:{name:"Caption fixture",slug:"classic-cap-"+nonce}});
const other=await db.organization.create({data:{name:"Foreign caption fixture",slug:"classic-cap-other-"+nonce}});
const user=await db.user.create({data:{email:"classic-cap-"+nonce+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
await db.membership.create({data:{organizationId:other.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
const foreign=<T>(f:()=>Promise<T>)=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},f);
const voice="piper:en_US-joe-medium";
const scenes=[
  {narration:"A bridge inspection records the condition of the deck, the supporting members, and other visible parts before comparing the findings with previous reports. A measurement of 3.5 millimeters is preserved without splitting its decimal.",visualIntent:"inspection and measurements"},
  {narration:"Inspectors compare a new observation with its history and document the exact location so that a later visit can distinguish a changing defect from an older one. This deliberatelylongunbrokenwordremainspreservedwithouttruncationinthecaption.",visualIntent:"inspection reports and comparisons"},
  {narration:"Planned maintenance relies on reliable evidence, careful observations and accurate records rather than unsupported assumptions about the structure. Each complete finding remains available for future review.",visualIntent:"maintenance records"}
],narration=scenes.map(s=>s.narration).join("\n\n");
const storageKeys:string[]=[];let projectId="";
const normalize=(s:string)=>s.trim().split(/\s+/).join(" ");
async function srtRequest(owner:typeof org,kind:"srt"|"manifest"="srt"){
  const session=await createSessionRecord({userId:user.id,organizationId:owner.id});
  const token=await createSessionToken(user.id,session.id);assert(token);
  return exportRoute(new NextRequest("http://localhost/api/projects/"+projectId+"/export"+(kind==="srt"?"?part=srt":""),{headers:{Cookie:SESSION_COOKIE+"="+token}}),{params:Promise.resolve({id:projectId})});
}
try{
  registerDefaultHandlers();
  assert.equal(cap.classicCaptionQcMustRecheck("clean","clean"),false);
  assert.equal(cap.classicCaptionQcMustRecheck("clean",undefined),false);
  assert(cap.classicCaptionQcMustRecheck("burned","clean"));assert(cap.classicCaptionQcMustRecheck("clean","burned"));assert(cap.classicCaptionQcMustRecheck("burned","burned"));
  const project=await scoped(()=>createProject({lane:"classic",topic:"Fictional inspection",script:narration,scenes,voice}));
  projectId=project.project.id;
  const first=await scoped(()=>compilePlan(projectId));assert.equal(first.laneScenes.length,3);
  assert(!cap.hasClassicMeasuredCaptionContract(first.plan.timeline.ops));
  // Exact 12.051s fictional PCM; measured scene duration 4017ms each,
  // deliberately creates a non-integral 30fps independent-rounding seam.
  const durationMs=12051,samples=Math.round(22050*durationMs/1000),pcm=Buffer.alloc(44+samples*2);
  pcm.write("RIFF",0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write("WAVEfmt ",8);
  pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(22050,24);pcm.writeUInt32LE(44100,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);
  pcm.write("data",36);pcm.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)pcm.writeInt16LE(i%2?100:-100,44+i*2);
  const hash=sha256HexBytes(pcm),storageKey=projectId+"/narration-"+hash+".wav",file=safeAssetPath(storageKey);
  await mkdir(path.dirname(file),{recursive:true});await writeFile(file,pcm);
  const audio=await db.assetRecord.create({data:{projectId,organizationId:org.id,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:"piper-local",storageKey,contentHash:hash,durationMs,license:"Fictional PCM caption authority fixture only",bytes:pcm.length}});
  const spans=Array.from({length:6},(_,i)=>({id:"sent-"+(i+1),startMs:Math.floor(i/2)*4017+(i%2?2008:0),endMs:Math.floor(i/2)*4017+(i%2?4017:2008)}));
  const receipt=buildAudioReceipt({sourceHash:hash,narrationTextHash:localNarrationTextHash(narration),durationMs,sampleRate:22050,channels:1,sentenceSpans:spans,normalization:{applied:false},provider:"piper-local",model:"Piper/en_US-joe-medium@6992629"});
  await db.audioReceiptRecord.create({data:{projectId,organizationId:org.id,sourceHash:hash,durationMs,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:audio.id}});
  const measured=await scoped(()=>compilePlan(projectId));
  const cues=cap.validateClassicMeasuredCaptionCues(measured.plan.timeline.ops,measured.laneScenes,measured.plan.beats,receipt,measured.plan.fps);
  assert(cues.length>scenes.length);
  assert.equal(normalize(cues.map(c=>c.text).join(" ")),normalize(narration));
  assert(cues.every(c=>c.text.split("\n").length<=2&&c.timingSource===cap.CLASSIC_MEASURED_CAPTION_TIMING));
  assert(cues.some(c=>c.text.includes("3.5")));assert(cues.some(c=>c.text.includes("deliberatelylongunbrokenwordremainspreservedwithouttruncationinthecaption")));
  assert.equal(cues[0].startMs,0);assert.equal(cues.at(-1)?.endMs,durationMs);
  const total=cap.classicCaptionProgramFrames(measured.plan.beats,measured.plan.fps);
  const roundedGlobal=Math.round(durationMs*measured.plan.fps/1000);assert.notEqual(total,roundedGlobal);
  const copied=structuredClone(measured.plan.timeline.ops);
  const marked=copied.find(o=>o.op==="caption");assert(marked?.params);
  marked.params.text="wrong words";assert.throws(()=>cap.validateClassicMeasuredCaptionCues(copied,measured.laneScenes,measured.plan.beats,receipt,measured.plan.fps),/exact narration/);
  marked.params.text=cues[0].text;marked.startMs++;
  assert.throws(()=>cap.validateClassicMeasuredCaptionCues(copied,measured.laneScenes,measured.plan.beats,receipt,measured.plan.fps),/exact narration/);
  const missingMarker=measured.plan.timeline.ops.map(o=>o.op==="caption"?{...o,params:{text:o.params?.text??""}}:o);
  assert.equal(cap.classicMeasuredCaptionReady(missingMarker,measured.laneScenes,measured.plan.beats,receipt,30),false);
  assert.equal(cap.classicMeasuredCaptionReady(measured.plan.timeline.ops,measured.laneScenes,measured.plan.beats,null,30),false);
  assert.throws(()=>cap.validateClassicMeasuredCaptionCues(measured.plan.timeline.ops,measured.laneScenes.map(s=>({...s,camera:null})),measured.plan.beats,receipt,30),/valid still camera/);
  for(const c of cues){
    const w=cap.classicCaptionFrameInterval(c,measured.plan.fps,total);assert(w.endFrame>w.startFrame);
    assert.equal(cap.classicCaptionFrameAt(cues,(w.startFrame+.5)*1000/measured.plan.fps,measured.plan.fps,total)?.text,c.text);
  }
  const denseScenes=[{id:"s1",narration:"One. Two.",camera:{start:{x:0,y:0,w:1,h:1},end:{x:0,y:0,w:1,h:1},easing:"linear" as const}}],denseBeats=[{id:"s1",sceneRef:"s1",narrationWindow:{startMs:0,endMs:300}}];
  const denseReceipt=buildAudioReceipt({...receipt,durationMs:300,sentenceSpans:[{id:"a",startMs:0,endMs:1},{id:"b",startMs:1,endMs:300}]});
  const dense=cap.compileClassicMeasuredCaptions(denseScenes,denseBeats,denseReceipt).map(c=>({op:"caption",startMs:c.startMs,endMs:c.endMs,sceneRef:c.sceneRef,beatId:c.sceneRef,role:"caption",params:{text:c.text,timingSource:c.timingSource,contract:c.contract}}));
  assert.throws(()=>cap.validateClassicMeasuredCaptionCues(dense,denseScenes,denseBeats,denseReceipt,30),/visible program frame/);
  const doc=parseLaneDoc((await db.planRevision.findUniqueOrThrow({where:{id:measured.id}})).laneDocJson);
  const legacyCloud=assembleLane({lane:"classic",plannerOutput:doc,audioReceipt:{...receipt,provider:"fixture-cloud"},width:measured.plan.width,height:measured.plan.height,fps:measured.plan.fps});
  assert(!cap.hasClassicMeasuredCaptionContract(legacyCloud.timeline));assert.equal(legacyCloud.timeline.filter(o=>o.op==="caption").length,3);
  const story=assembleLane({lane:"story",plannerOutput:{...doc,lane:"story"},audioReceipt:receipt,width:1920,height:1080,fps:30});
  assert(!cap.hasClassicMeasuredCaptionContract(story.timeline));assert(story.timeline.filter(o=>o.op==="caption").every(o=>typeof o.params?.timingSource==="string"));
  // Verified fictional stills; this DB test exercises normal durable admission,
  // not the production visual renderer or model.
  const images=new Map<string,string>();
  for(const [i,s] of measured.laneScenes.entries()){
    const bytes=await sharp({create:{width:128,height:96,channels:3,background:{r:40+i*30,g:60,b:90}}}).png().toBuffer();
    const key="classic-caption/"+nonce+"/"+s.id+".png";storageKeys.push(key);await scoped(()=>put(key,bytes));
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
  const current=(await scoped(()=>getProjectState(projectId))).planRevision;assert(current);
  // Explicit synthetic pre-upgrade historical envelope, preserving real
  // fingerprint authority. Never mutate real owner projects.
  const old=structuredClone(current.plan);
  old.timeline=compileTimeline(old.timeline.planRef,[...old.timeline.ops.filter(o=>o.op!=="caption"),...current.laneScenes.map((s,i)=>({id:"caption:"+s.id+":0",op:"caption" as const,sceneRef:s.id,beatId:s.id,role:"caption",startMs:old.beats[i].narrationWindow.startMs,endMs:old.beats[i].narrationWindow.endMs,params:{text:s.caption??s.narration.slice(0,60)}}))].sort((a,b)=>a.startMs-b.startMs));
  old.fingerprint=computePlanFingerprint(old);
  await db.planRevision.update({where:{id:current.id},data:{planJson:serializePlanEnvelope(old),fingerprint:old.fingerprint}});
  await approve({...current,plan:old,fingerprint:old.fingerprint});
  const oldSrt=await srtRequest(org);assert.equal(oldSrt.status,200);assert.equal((await oldSrt.text()).split("-->").length-1,3);
  await assert.rejects(()=>scoped(()=>startRender(projectId,"burned")),/Compile the Classic plan/);
  assert.equal(await db.renderJob.count({where:{projectId}}),0);
  const oldClean=await scoped(()=>startRender(projectId,"clean"));assert.equal(oldClean.captionMode,"clean");await scoped(()=>cancelActiveRender(projectId));
  const upgraded=await scoped(()=>compilePlan(projectId));assert.notEqual(upgraded.fingerprint,old.fingerprint);
  assert.equal(upgraded.plan.audioReceipt?.sourceHash,hash);
  await assert.rejects(()=>scoped(()=>startRender(projectId,"burned")),/stale or missing approval/);
  await approve(upgraded);
  const upgradedCues=cap.validateClassicMeasuredCaptionCues(upgraded.plan.timeline.ops,upgraded.laneScenes,upgraded.plan.beats,receipt,upgraded.plan.fps);
  const srt=await srtRequest(org);assert.equal(srt.status,200);
  const srtText=await srt.text();assert.equal(srtText.split("-->").length-1,upgradedCues.length);
  assert.equal(normalize(srtText.split("\n").filter(l=>l.trim()&&!/^\d+$/.test(l)&&!l.includes("-->")).join(" ")),normalize(narration));
  for(const c of upgradedCues)assert(srtText.includes(c.text));
  const manifest=await srtRequest(org,"manifest");assert.equal(manifest.status,200);const manifestBody=await manifest.json();
  assert.equal(manifestBody.manifest.measuredCaptions.scope,"current-plan");assert.equal(manifestBody.manifest.measuredCaptions.cueCount,upgradedCues.length);assert.equal(manifestBody.manifest.measuredCaptions.narrationHash,hash);
  const unauthorized=await srtRequest(other);assert.equal(unauthorized.status,404);
  await assert.rejects(()=>foreign(()=>startRender(projectId,"burned")),/not found/);
  const clean=await scoped(()=>startRender(projectId,"clean"));assert.equal(clean.captionMode,"clean");await scoped(()=>cancelActiveRender(projectId));
  const burn=await scoped(()=>startRender(projectId,"burned"));assert.equal(burn.captionMode,"burned");assert.notEqual(burn.id,clean.id);
  const q=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:burn.id}});assert(q.payload);
  const payload=await scoped(async()=>parseStudioRenderPayload(JSON.parse(q.payload as string),burn.id));
  await scoped(()=>validateStudioRenderBinding(payload));await scoped(()=>cancelActiveRender(projectId));
  const resumed=await scoped(()=>resumeRender(projectId));assert.equal(resumed.captionMode,"burned");
  const rq=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:resumed.id}});
  await db.job.update({where:{id:rq.id},data:{status:"failed",endedAt:new Date()}});
  await db.renderJob.update({where:{id:resumed.id},data:{state:"retryable-failure",failureClass:"provider-timeout",endedAt:new Date(),retryCount:1}});
  const retried=await scoped(()=>retryRender(projectId));assert.equal(retried.id,resumed.id);assert.equal(retried.captionMode,"burned");await scoped(()=>cancelActiveRender(projectId));
  const projectRow=await db.studioProject.findUniqueOrThrow({where:{id:projectId}});assert.equal(await scoped(()=>storyRenderSnapshot(db,projectRow)),payload.snapshot);
  // Latest receipt mismatch must fail export, not serve stale plan cues.
  const stale=buildAudioReceipt({...receipt,sourceHash:"a".repeat(64)});
  await db.audioReceiptRecord.create({data:{projectId,organizationId:org.id,sourceHash:stale.sourceHash,durationMs,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(stale),narrationAssetId:audio.id,createdAt:new Date(Date.now()+1000)}});
  const staleSrt=await srtRequest(org);assert.equal(staleSrt.status,409);
  await assert.rejects(()=>scoped(()=>startRender(projectId,"burned")),/stale/);
  assert.equal(await db.usageRecord.count({where:{organizationId:org.id}}),0);
  console.log("Classic measured captions pure + actual tenant DB/route/old-clean/recompile/reapproval/burned-mode/resume/retry/stale receipt PASS "+JSON.stringify({cues:upgradedCues.length,sourceTokens:normalize(narration).split(" ").length,frames:total,roundedGlobal,durationMs}));
}finally{
  for(const key of storageKeys)await scoped(()=>remove(key)).catch(()=>undefined);
  if(projectId)await rm(safeAssetPath(projectId),{recursive:true,force:true});
  await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});
  await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
}
