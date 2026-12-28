// MUS04B isolated SQLite authority + non-musical PCM/FLAC fixture.
// No actual voice, music generation, video render, paid provider or network.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject,updateProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateAssetsForPlan,startRender,cancelActiveRender,resumeRender,retryRender}=await import("../src/lib/ibismuh/pipeline");
const {storyRenderSnapshot,parseStudioRenderPayload,validateStudioRenderBinding}=await import("../src/lib/ibismuh/studio-render-queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {canonicalStringify,sha256HexBytes}=await import("../src/lib/ibismuh/canonical");
const {safeAssetPath}=await import("../src/lib/ibismuh/dto-mappers");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts");
const {put,remove,materialize}=await import("../src/lib/ibismuh/storage");
const {usesDurableStudioRender,supportsStudioMusicControls}=await import("../src/lib/ibismuh/studio-catalogs");
const nonce=randomUUID(),org=await db.organization.create({data:{name:"MUS04B fixture",slug:"mus04b-"+nonce}});
const other=await db.organization.create({data:{name:"MUS04B foreign fixture",slug:"mus04b-other-"+nonce}});
const user=await db.user.create({data:{email:"mus04b-"+nonce+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
const foreign=<T>(f:()=>Promise<T>)=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},f);
const voice="piper:en_US-joe-medium",narration="A bridge connects two river banks. Inspect the deck for cracks. Record each inspection finding.";
const scratch=await mkdtemp(path.join(os.tmpdir(),"mus04b-fixture-"));
const storageKeys:string[]=[];let projectId="";
try {
  registerDefaultHandlers();
  assert(usesDurableStudioRender("classic",voice));assert(!usesDurableStudioRender("classic","tongtong"));assert(!usesDurableStudioRender("slides",voice));
  await assert.rejects(()=>scoped(()=>createProject({lane:"slides",topic:"Fixture",voice})),/only in Story and Classic/);
  const state=await scoped(()=>createProject({lane:"classic",topic:"Synthetic inspection",script:narration,voice}));projectId=state.project.id;
  const first=await scoped(()=>compilePlan(projectId));
  assert.equal(first.laneScenes.length,3);
  assert.equal(first.laneScenes.map(s=>s.narration).join(" "),narration);
  let measured:Awaited<ReturnType<typeof compilePlan>>;
  {
    // Existing AU01-style non-musical 880Hz 3s bounded test tone, not real speech or a provider output.
    // Inject it only to test the persisted authority/queue without a model in CI.
    const samples=22050*3,pcm=Buffer.alloc(44+samples*2);
    pcm.write("RIFF",0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write("WAVEfmt ",8);
    pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);
    pcm.writeUInt32LE(22050,24);pcm.writeUInt32LE(44100,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);
    pcm.write("data",36);pcm.writeUInt32LE(samples*2,40);for(let i=0;i<samples;i++)pcm.writeInt16LE(Math.round(8500*Math.sin(2*Math.PI*880*i/22050)),44+i*2);
    const hash=sha256HexBytes(pcm),storageKey=projectId+"/narration-"+hash+".wav",file=safeAssetPath(storageKey);
    await mkdir(path.dirname(file),{recursive:true});await writeFile(file,pcm);
    const asset=await db.assetRecord.create({data:{projectId,organizationId:org.id,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:"piper-local",storageKey,contentHash:hash,durationMs:3000,license:"Fictional non-speech authority fixture",bytes:pcm.length}});
    const receipt=buildAudioReceipt({sourceHash:hash,narrationTextHash:localNarrationTextHash(narration),durationMs:3000,sampleRate:22050,channels:1,sentenceSpans:first.laneScenes.map((_,i)=>({id:"sent-"+(i+1),startMs:i*1000,endMs:(i+1)*1000})),normalization:{applied:false},provider:"piper-local",model:"Piper/en_US-joe-medium@6992629"});
    await db.audioReceiptRecord.create({data:{projectId,organizationId:org.id,sourceHash:hash,durationMs:3000,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:asset.id}});
    measured=await scoped(()=>compilePlan(projectId));
    console.log("MUS04B CI: fictional measured PCM/identity fixture (not actual synthesis)");
  }
  assert(measured.plan.audioReceipt&&measured.plan.narration.source==="sentence-timestamps");
  assert.equal(measured.plan.beats.at(-1)?.narrationWindow.endMs,measured.plan.audioReceipt.durationMs);
  await assert.rejects(()=>scoped(()=>startRender(projectId)),/Approve the current Classic still/);
  assert.equal(await db.renderJob.count({where:{projectId}}),0);
  const images=new Map<string,string>();
  for(const [i,s] of measured.laneScenes.entries()){
    const bytes=await sharp({create:{width:128,height:96,channels:3,background:{r:40+i*30,g:60,b:90}}}).png().toBuffer();
    const key="mus04b/"+nonce+"/"+s.id+".png";storageKeys.push(key);await scoped(()=>put(key,bytes));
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
  const {getStudioMusic,approveStudioMusic,parseApprovedMusic,validatedStudioMusic}=await import("../src/lib/ibismuh/studio-music");
  const {requestOriginalMusic,approveOriginalMusic}=await import("../src/lib/ibismuh/studio-original-music");
  const {ORIGINAL_MUSIC_PROVIDER_V3,ORIGINAL_MUSIC_VERSION_V3,ORIGINAL_MUSIC_VERSION_V2,originalMusicProviderFor}=await import("../src/lib/ibismuh/original-music-recipe");
  const {renderStudioMusicMix}=await import("../src/lib/ibismuh/studio-audio-mix");
  const {runProcess}=await import("../src/lib/ibismuh/proc");
  const project=()=>db.studioProject.findUniqueOrThrow({where:{id:projectId}});
  const offSnapshot=await scoped(async()=>storyRenderSnapshot(db,await project()));
  assert(supportsStudioMusicControls("story","tongtong"));
  assert(supportsStudioMusicControls("classic",voice));
  assert(!supportsStudioMusicControls("classic","tongtong"));
  assert(!supportsStudioMusicControls("slides",voice));
  const initial=await scoped(()=>getStudioMusic(projectId));assert.equal(initial.selection.mode,"off");assert(initial.narrationReady);assert.deepEqual(initial.regions,[]);
  // The existing AU01 battery uses non-musical sine tones to test the actual
  // mix. Here copy that kind of fixture into a fictional workshop receipt:
  // it is NOT proof of original score generation or speech quality.
  const fixtureFile=path.join(scratch,"bed-test-tone.flac");
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-f","lavfi","-i","aevalsrc=0.2*sin(2*PI*220*t):s=48000:d=15","-ac","2","-c:a","flac",fixtureFile],{timeoutMs:30000,label:"MUS04B existing non-musical test tone"});
  const fixture=await readFile(fixtureFile),sha=sha256HexBytes(fixture);
  const {measureLoudness}=await import("../src/lib/ibismuh/audiomix");
  const fixtureLoudness=await measureLoudness(fixtureFile);assert(fixtureLoudness);assert(Math.abs(fixtureLoudness.integratedLUFS+16)<=2);assert(fixtureLoudness.truePeakDBTP<=-1);
  async function seedWorkshop(version:typeof ORIGINAL_MUSIC_VERSION_V3|typeof ORIGINAL_MUSIC_VERSION_V2,owner:typeof org,scope:typeof scoped,seed:number,durationSec=15){
    const request=await scope(()=>requestOriginalMusic({version,mood:"documentary",energy:"low",durationSec,seed}));
    const job=await db.job.findUniqueOrThrow({where:{id:request.jobId}});assert(job.payload);
    const binding=JSON.parse(job.payload),key="original-music/"+owner.id+"/"+binding.trackId+"/attempt-1-"+sha+".flac";
    storageKeys.push(key);await scope(()=>put(key,fixture));
    await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date(),progress:1,attempts:1}});
    const prov={version:1,jobId:job.id,recipeFingerprint:binding.recipeFingerprint,controls:binding.controls,recipe:binding.recipe,sha256:sha,bytes:fixture.length,durationSec,sampleCount:durationSec*48000,integratedLufs:fixtureLoudness.integratedLUFS,truePeakDbtp:fixtureLoudness.truePeakDBTP};
    const track=await db.musicTrack.create({data:{id:binding.trackId,organizationId:owner.id,name:"Fictional non-musical test fixture",moods:binding.recipe.engine.moods.join(","),genre:binding.recipe.engine.genre,filePath:key,fileSizeBytes:fixture.length,durationSec,isOriginal:true,isActive:false,licenseType:"Ibismuh Studio Original",licenseCategory:"platform_owned",commercialUse:true,attributionRequired:false,licenseEvidence:"Isolated synthetic authority fixture; not a generated V3 composition",sourceProvider:originalMusicProviderFor(version),territory:"*",fingerprint:sha,storageFingerprint:sha,rightsVerifiedAt:new Date(),provenanceJson:canonicalStringify(prov)}});
    return {track,job};
  }
  await db.membership.create({data:{organizationId:other.id,userId:user.id,role:"owner"}});
  const v3=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V3,org,scoped,5412);
  const controls={mode:"track",trackId:v3.track.id,volume:.45,fadeInSec:.25,fadeOutSec:.25,duckIntensity:"standard"};
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,controls)),/unavailable|rights/);
  await scoped(()=>approveOriginalMusic(v3.job.id));
  const v2=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V2,org,scoped,5413);
  await scoped(()=>approveOriginalMusic(v2.job.id));
  const f=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V3,other,foreign,5414);
  await foreign(()=>approveOriginalMusic(f.job.id));
  const fakeClock=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V3,org,scoped,5415,30);
  await scoped(()=>approveOriginalMusic(fakeClock.job.id)); // synthetic wrong duration receipt, real bytes 15s
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,{...controls,trackId:fakeClock.track.id})),/source sample clock/);
  await db.musicTrack.update({where:{id:fakeClock.track.id},data:{isActive:false}});
  const list=await scoped(()=>getStudioMusic(projectId));assert.deepEqual(list.tracks.map(t=>t.id),[v3.track.id]);assert.deepEqual(list.regions,[]);
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,{...controls,trackId:v2.track.id})),/only explicitly approved V3/);
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,{...controls,trackId:f.track.id})),/unavailable|rights/);
  await assert.rejects(()=>foreign(()=>approveStudioMusic(projectId,controls)),/not found/);
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,{mode:"cues",cues:[{firstBeatId:"s1",trackId:v3.track.id,volume:.5,mood:"calm",energy:"low"},{firstBeatId:"s2",trackId:v3.track.id,volume:.5,mood:"calm",energy:"low"}],fadeInSec:0,fadeOutSec:0,duckIntensity:"standard"})),/not music cues/);
  const viewer=()=>withCtx({organizationId:org.id,userId:user.id,role:"viewer"},()=>approveStudioMusic(projectId,controls));
  await assert.rejects(viewer,/Editor permission/);
  const stateOn=await scoped(()=>approveStudioMusic(projectId,controls));assert.equal(stateOn.selection.mode,"track");assert.equal(stateOn.stale,false);
  const approved=await project(),pick=parseApprovedMusic(approved.musicSelectionJson);assert(pick?.mode==="track");assert.equal(pick.fingerprint,stateOn.selection.fingerprint);assert.equal(pick.originalVersion,ORIGINAL_MUSIC_VERSION_V3);
  let currentPick=pick;
  assert.notEqual(await scoped(()=>storyRenderSnapshot(db,approved)),offSnapshot);
  await assert.rejects(()=>scoped(()=>updateProject(projectId,{voice:"tongtong"})),/Turn Classic music Off/);
  await assert.rejects(()=>scoped(()=>updateProject(projectId,{contentPolicy:"islamic-history"})),/Turn Classic music Off/);
  // Genuine mixer, same approved input/clock and immutable copied narration/music.
  const aDir=path.join(scratch,"a"),bDir=path.join(scratch,"b");await mkdir(aDir);await mkdir(bDir);
  const a=await scoped(()=>validatedStudioMusic(approved,pick,aDir)),b=await scoped(()=>validatedStudioMusic(approved,pick,bDir));assert(a&&b);assert.equal(a.totalMs,3000);assert.equal(b.totalMs,a.totalMs);
  const m1=await renderStudioMusicMix({...a,scratch:aDir}),m2=await renderStudioMusicMix({...b,scratch:bDir});
  assert(Math.abs(m1.measurement.integratedLUFS+16)<=2);assert(m1.measurement.truePeakDBTP<=-1);
  const decode=async(file:string)=>(await runProcess("ffmpeg",["-v","error","-i",file,"-f","f32le","-ac","1","-ar","48000","-"],{timeoutMs:30000})).stdoutBuf;
  const x=await decode(m1.audioPath),y=await decode(m2.audioPath);assert.equal(x.length,y.length);let xy=0,xx=0,yy=0;
  for(let i=0;i<x.length;i+=4){const p=x.readFloatLE(i),q=y.readFloatLE(i);xy+=p*q;xx+=p*p;yy+=q*q;}
  const correlation=xy/Math.sqrt(xx*yy);assert(correlation>0.999);
  const {stdout}=await runProcess("ffprobe",["-v","error","-show_entries","stream=duration_ts","-of","json",m1.audioPath],{timeoutMs:30000});
  assert.equal(Number(JSON.parse(stdout).streams[0].duration_ts),3000*48);
  const originalTrack=await db.musicTrack.findUniqueOrThrow({where:{id:v3.track.id}}),bed=await scoped(()=>materialize(originalTrack.filePath));
  await writeFile(bed,Buffer.from("tampered"));await assert.rejects(()=>scoped(()=>startRender(projectId)),/bytes changed|missing/);await writeFile(bed,fixture);
  await db.musicTrack.update({where:{id:v3.track.id},data:{isActive:false}});assert.equal((await scoped(()=>getStudioMusic(projectId))).stale,true);await assert.rejects(()=>scoped(()=>startRender(projectId)),/rights|not approved/);
  await db.musicTrack.update({where:{id:v3.track.id},data:{isActive:true}});
  await db.job.update({where:{id:v3.job.id},data:{status:"failed"}});await assert.rejects(()=>scoped(()=>startRender(projectId)),/not ready/);
  await db.job.update({where:{id:v3.job.id},data:{status:"done"}});
  // Off is exact old snapshot and queued render carries no new score key.
  await scoped(()=>approveStudioMusic(projectId,{mode:"off"}));assert.equal(await scoped(async()=>storyRenderSnapshot(db,await project())),offSnapshot);
  const clean=await scoped(()=>startRender(projectId));assert.equal(clean.musicMixFingerprint,null);await scoped(()=>cancelActiveRender(projectId));
  const on=await scoped(()=>approveStudioMusic(projectId,controls));assert.equal(on.selection.mode,"track");
  const scored=await scoped(()=>startRender(projectId));assert.equal(scored.musicMixFingerprint,on.selection.fingerprint);assert.notEqual(scored.id,clean.id);
  // Pure projection of the exact queued receipt as a fictional delivery
  // manifest row, NOT a claim that a video was rendered in this battery.
  const {buildDeliveredMusicManifest}=await import("../src/lib/ibismuh/studio-music-export");
  const scoredRow=await db.renderJob.findUniqueOrThrow({where:{id:scored.id}}),cleanRow=await db.renderJob.findUniqueOrThrow({where:{id:clean.id}});
  const historical={...scoredRow,outputSha256:sha};
  const historicCredits=buildDeliveredMusicManifest("classic","tongtong",historical).deliveredMusic;
  assert.equal(historicCredits?.mixFingerprint,on.selection.fingerprint);assert.equal(historicCredits?.composerVersion,ORIGINAL_MUSIC_VERSION_V3);
  assert.deepEqual(buildDeliveredMusicManifest("classic","tongtong",cleanRow),{});
  assert.equal(buildDeliveredMusicManifest("classic",voice,cleanRow).deliveredMusic?.mode,"off");
  assert.throws(()=>buildDeliveredMusicManifest("classic","tongtong",{...historical,musicMixFingerprint:null}),/music receipt is invalid/);
  const q=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:scored.id}});assert(q.payload);
  const payload=await scoped(async()=>parseStudioRenderPayload(JSON.parse(q.payload as string),scored.id));await scoped(()=>validateStudioRenderBinding(payload));
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,{mode:"off"})),/render is active/);
  await assert.rejects(()=>scoped(()=>updateProject(projectId,{voice:"tongtong"})),/render job is active/);
  await scoped(()=>cancelActiveRender(projectId));
  const resumed=await scoped(()=>resumeRender(projectId));assert.equal(resumed.musicMixFingerprint,on.selection.fingerprint);
  // Model the genuine durable retry terminal state in this no-render fixture.
  const rq=await db.job.findFirstOrThrow({where:{kind:"studio-render",entityId:resumed.id}});
  await db.job.update({where:{id:rq.id},data:{status:"failed",endedAt:new Date()}});
  await db.renderJob.update({where:{id:resumed.id},data:{state:"retryable-failure",failureClass:"provider-timeout",endedAt:new Date(),retryCount:1}});
  const retried=await scoped(()=>retryRender(projectId));assert.equal(retried.id,resumed.id);assert.equal(retried.musicMixFingerprint,on.selection.fingerprint);
  await scoped(()=>cancelActiveRender(projectId));
  await scoped(()=>approveStudioMusic(projectId,{mode:"off"}));await assert.rejects(()=>scoped(()=>resumeRender(projectId)),/inputs changed|sound approval changed/);
  // Stale plan and policy do not silently rebind a score.
  await scoped(()=>approveStudioMusic(projectId,controls));currentPick=parseApprovedMusic((await project()).musicSelectionJson) as typeof currentPick;
  await scoped(()=>compilePlan(projectId));
  assert.equal((await scoped(()=>getStudioMusic(projectId))).stale,true);
  await assert.rejects(()=>scoped(async()=>validatedStudioMusic(await project(),currentPick)),/stale/);
  await scoped(()=>approveStudioMusic(projectId,{mode:"off"}));
  const originalNarration=await db.assetRecord.findFirstOrThrow({where:{projectId,assetId:"narration-audio"}});
  const oldPcm=await readFile(safeAssetPath(originalNarration.storageKey));
  const pcm=Buffer.concat([oldPcm.subarray(0,44),...Array.from({length:6},()=>oldPcm.subarray(44))]);
  pcm.writeUInt32LE(pcm.length-8,4);pcm.writeUInt32LE(pcm.length-44,40);
  const longHash=sha256HexBytes(pcm),longKey=projectId+"/narration-"+longHash+".wav";
  await writeFile(safeAssetPath(longKey),pcm);
  await db.assetRecord.update({where:{id:originalNarration.id},data:{contentHash:longHash,storageKey:longKey,durationMs:18000,bytes:pcm.length}});
  const longReceipt=buildAudioReceipt({sourceHash:longHash,narrationTextHash:localNarrationTextHash(narration),durationMs:18000,sampleRate:22050,channels:1,sentenceSpans:first.laneScenes.map((_,i)=>({id:"sent-"+(i+1),startMs:i*6000,endMs:(i+1)*6000})),normalization:{applied:false},provider:"piper-local",model:"Piper/en_US-joe-medium@6992629"});
  await db.audioReceiptRecord.create({data:{projectId,organizationId:org.id,sourceHash:longHash,durationMs:18000,sampleRate:22050,channels:1,receiptJson:serializeAudioReceipt(longReceipt),narrationAssetId:originalNarration.id}});
  await scoped(()=>compilePlan(projectId));
  const longState=await scoped(()=>getStudioMusic(projectId));assert(longState.narrationReady);assert.deepEqual(longState.tracks,[]);
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,controls)),/at least as long/);
  await scoped(()=>updateProject(projectId,{contentPolicy:"islamic-history"}));
  const restricted=await scoped(()=>getStudioMusic(projectId));assert.equal(restricted.policyAllowsMusic,false);assert.deepEqual(restricted.tracks,[]);
  await assert.rejects(()=>scoped(()=>approveStudioMusic(projectId,controls)),/content policy/);
  await scoped(()=>updateProject(projectId,{voice:"tongtong"}));
  await assert.rejects(()=>scoped(()=>getStudioMusic(projectId)),/opted local Classic only/);
  assert.equal(await db.usageRecord.count({where:{organizationId:org.id}}),0);
  assert.equal(await db.musicTrack.count({where:{organizationId:org.id,sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3,isActive:true}}),1);
  console.log("MUS04B Classic original V3 selection, exact Off snapshot, tenant/rights/active/stale/policy refusal, durable scored start/resume/retry, and native non-musical audio-only parity PASS "+JSON.stringify({correlation,measurement:m1.measurement,samples:144000}));
}finally{
  for(const key of storageKeys)await scoped(()=>remove(key)).catch(()=>undefined);
  if(projectId)await rm(safeAssetPath(projectId),{recursive:true,force:true});
  await rm(scratch,{recursive:true,force:true});
  await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});
  await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
}
