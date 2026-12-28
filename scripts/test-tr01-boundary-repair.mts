// Synthetic SQLite metadata/admission test only; actual decoded editor film
// evidence is separate. No provider calls, worker or object-store writes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { TRANSITIONS, presetDurationSec, type TransitionStyle } from "../src/lib/ibismuh/transitions";
import { storyTransitionDefaultMs } from "../src/lib/ibismuh/story-transition-clock";
import { storyBoundaryClock, assertStoryBoundaryTimeline } from "../src/lib/ibismuh/story-boundary";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production")throw Error("disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,repairProject,startRender,cancelActiveRender,resumeRender}=await import("../src/lib/ibismuh/pipeline");
const {buildAudioReceipt,serializeAudioReceipt,audioReceiptHash}=await import("../src/lib/ibismuh/audio-receipt");
const {canonicalStringify,sha256Hex}=await import("../src/lib/ibismuh/canonical");
const {parseApprovedMusic,getStudioMusic}=await import("../src/lib/ibismuh/studio-music");
const nonce=randomUUID(), org=await db.organization.create({data:{name:"TR01 synthetic fixture",slug:"tr01-"+nonce}});
const other=await db.organization.create({data:{name:"TR01 foreign fixture",slug:"tr01-other-"+nonce}});
const user=await db.user.create({data:{email:`tr01-${nonce}@ibismuh.test`,passwordHash:"fixture-no-login",emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
try{
  const requested=[{narration:"Inspect the bridge deck and identify the main support.",visualIntent:"Inspect bridge deck supports"},{narration:"Record the inspection findings and compare the steel supports.",visualIntent:"Record inspection of steel supports"},{narration:"Review the route before returning to the office.",visualIntent:"Review bridge route map"}];
  const p=await scoped(()=>createProject({lane:"story",topic:"Bridge inspection",voice:"tongtong",script:requested.map(s=>s.narration).join("\n\n"),scenes:requested}));
  const id=p.project.id, initial=await scoped(()=>compilePlan(id));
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
    const contentHash=(i%2?"b":"c").repeat(64),storageKey=`tr01/${nonce}/img-${i}.png`;
    const lib=await db.mediaAsset.create({data:{organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fixture",providerAssetId:`tr01-${nonce}-${i}`,sourcePageUrl:"https://example.test/source",storageKey,contentHash,bytes:100,width:1920,height:1080,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionRequired:false,rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center"})}});
    catalog.set(scene.id,lib.id);
    await db.assetRecord.create({data:{projectId:id,organizationId:org.id,assetId:`img-${scene.id}`,kind:"image",sourceKind:"reused",provider:"fixture",storageKey,contentHash,width:1920,height:1080,license:"CC0-1.0",sceneRef:scene.id,bytes:100}});
  }
  const base=await scoped(()=>compilePlan(id));assert(base.plan.audioReceipt);
  async function approve(rev:typeof base){
    for(const s of rev.laneScenes){
      const asset=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:s.id}});
      await db.studioEvent.create({data:{projectId:id,organizationId:org.id,stage:"story-asset-decision",sceneRef:s.id,level:"info",message:JSON.stringify({sceneId:s.id,status:"approved",assetId:catalog.get(s.id),planRevisionId:rev.id,planFingerprint:rev.fingerprint,contentPolicy:"standard",...(asset.kind==="video"?{approvedContentHash:asset.contentHash,mediaKind:"video"}:{})})}});
    }
  }
  const dest=base.laneScenes[1].id;await approve(base);
  const originalAssets=await db.assetRecord.findMany({where:{projectId:id},orderBy:{id:"asc"}});
  const oldNarration=base.plan.timeline.ops.filter(o=>o.op==="caption");
  await assert.rejects(()=>scoped(()=>repairProject(id,body(base,base.laneScenes[0].id,"fade",500))),/first Story scene/);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(base,dest,"fade",199))),/fade must/);
  await assert.rejects(()=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},()=>repairProject(id,body(base,dest,"cut",0))),/not found/);
  const cut=(await scoped(()=>repairProject(id,body(base,dest,"cut",0)))).planRevision;
  assert.equal(cut.parentRevision,base.revision);assert.equal(cut.plan.timeline.ops.filter(o=>o.params?.contract==="story-boundary-v2").length,1);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(base,dest,"fade",500))),/revision changed/);
  await assert.rejects(()=>scoped(()=>startRender(id)),/approvals are stale/);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(cut,dest,"fade",500))),/approvals are stale/);
  await approve(cut);
  const endpoint=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:dest}});
  await db.assetRecord.update({where:{id:endpoint.id},data:{kind:"video",durationMs:3000}});
  await assert.rejects(()=>scoped(()=>repairProject(id,body(cut,dest,"fade",500))),/asset binding changed/);
  await db.assetRecord.update({where:{id:endpoint.id},data:{kind:"image",durationMs:null}});
  const fade=(await scoped(()=>repairProject(id,body(cut,dest,"fade",500)))).planRevision;
  assert.equal(fade.parentRevision,cut.revision);assert.equal(fade.laneScenes[1].storyBoundary?.requestedMs,500);
  assert.equal(fade.plan.audioReceipt?.sourceHash,hash);assert.deepEqual(fade.plan.timeline.ops.filter(o=>o.op==="caption"),oldNarration);
  const op=fade.plan.timeline.ops.find(o=>o.params?.contract==="story-boundary-v2");assert.equal(op?.params?.effectiveFrames,15);assert.equal(op?.startMs,2533.333333);assert.equal(op?.params?.startFrame,76);assert.equal(op?.params?.fromSceneRef,fade.laneScenes[0].id);
  assert.deepEqual((await db.assetRecord.findMany({where:{projectId:id},orderBy:{id:"asc"}})).map(a=>[a.id,a.contentHash,a.storageKey]),originalAssets.map(a=>[a.id,a.contentHash,a.storageKey]));
  await assert.rejects(()=>scoped(()=>startRender(id)),/approvals are stale/);
  await approve(fade);
  const active=await scoped(()=>startRender(id));assert.equal(active.state,"queued");
  await assert.rejects(()=>scoped(()=>repairProject(id,body(fade,dest,"cut",0))),/render is active/);
  await scoped(()=>cancelActiveRender(id));
  const repeated=await scoped(()=>compilePlan(id));assert.deepEqual(repeated.laneScenes[1].storyBoundary,fade.laneScenes[1].storyBoundary);
  assert.equal(repeated.parentRevision,fade.revision);
  await approve(repeated);
  // A syntactically signed V2 approval is a fixture metadata record only;
  // no music file/track is fabricated or rendered. The edit must preserve the
  // exact old binding (and hence force existing AU02 stale review).
  const controls={mode:"cues",trackId:null,cues:[{firstBeatId:repeated.laneScenes[0].id,trackId:"synthetic-a",volume:0.5,mood:"calm",energy:"low"},{firstBeatId:repeated.laneScenes[1].id,trackId:"synthetic-b",volume:0.5,mood:"calm",energy:"low"}],volume:1,fadeInSec:1,fadeOutSec:1,duckIntensity:"standard",version:2,projectId:id,organizationId:org.id,planRevisionId:repeated.id,planFingerprint:repeated.fingerprint,audioReceiptHash:audioReceiptHash(receipt),narrationHash:hash,durationMs,trackName:"fixture only",compiledCues:[],trackReceipts:[]};
  const approvedJson=canonicalStringify({...controls,fingerprint:sha256Hex(canonicalStringify(controls))});
  assert.equal(parseApprovedMusic(approvedJson)?.planRevisionId,repeated.id);
  await db.studioProject.update({where:{id},data:{musicSelectionJson:approvedJson}});
  const edits=await Promise.allSettled([scoped(()=>repairProject(id,body(repeated,dest,"cut",0))),scoped(()=>repairProject(id,body(repeated,dest,"fade",700)))]);
  const won=edits.filter(r=>r.status==="fulfilled");assert.equal(won.length,1,"one exact-revision CAS winner");
  assert.equal(await db.planRevision.count({where:{projectId:id,parentRevision:repeated.revision}}),1);
  const current=await db.studioProject.findUniqueOrThrow({where:{id}});assert.notEqual(current.currentPlanRevisionId,repeated.id);
  assert.equal(current.musicSelectionJson,approvedJson,"old AU02 bytes untouched; no automatic rebind");
  assert.equal((await scoped(()=>getStudioMusic(id))).stale,true);
  await db.studioProject.update({where:{id},data:{musicSelectionJson:null}});
  // All authored catalog ids remain distinct and persist on the same v2
  // contract. Whiteout's 1400ms default exceeds this short measured fixture's
  // cap; a creator may explicitly shorten it, never silently truncate.
  let styleRevision=await scoped(()=>compilePlan(id));await approve(styleRevision);
  const seen=new Set<string>();
  for(const {id:style} of TRANSITIONS){
    const defaultMs=style==="cut"?0:Math.round(presetDurationSec(style)*1000);
    assert.equal(storyTransitionDefaultMs(style),defaultMs);
    const requestedMs=Math.min(defaultMs,900);
    const next=(await scoped(()=>repairProject(id,body(styleRevision,dest,style,requestedMs)))).planRevision;
    const persisted=await db.planRevision.findUniqueOrThrow({where:{id:next.id}});
    assert.equal(JSON.parse(persisted.laneDocJson).scenes[1].storyBoundary.style,style);
    assert.equal(next.laneScenes[1].storyBoundary?.version,2);
    const transition=next.plan.timeline.ops.find(o=>o.params?.contract==="story-boundary-v2"&&o.sceneRef===dest);
    assert.equal(transition?.params?.style,style);assert.equal(transition?.params?.requestedMs,requestedMs);
    assert.equal(transition?.params?.startFrame,76);assert.equal(transition?.params?.effectiveFrames,Math.round(requestedMs*30/1000));
    assert.equal(transition?.params?.outgoingPostRollFrames,Math.round(requestedMs*30/1000));
    assert.deepEqual(next.plan.timeline.ops.filter(o=>o.op==="caption"),oldNarration);
    assert.equal(next.plan.audioReceipt?.sourceHash,hash);
    const clock=storyBoundaryClock(next.laneScenes,next.plan.beats,next.plan.audioReceipt?.durationMs??null,next.plan.fps);
    assert(clock);assertStoryBoundaryTimeline(next.laneScenes,next.plan.timeline.ops,clock);
    const wrong=next.plan.timeline.ops.map(o=>o===transition?{...o,params:{...o.params,style:style==="cut"?"fade":"cut"}}:o);
    assert.throws(()=>assertStoryBoundaryTimeline(next.laneScenes,wrong,clock),/binding differs/);
    await assert.rejects(()=>scoped(()=>startRender(id)),/approvals are stale/);
    await assert.rejects(()=>scoped(()=>resumeRender(id)),/approvals are stale/);
    await approve(next);
    const render=await scoped(()=>startRender(id));assert.equal(render.state,"queued");await scoped(()=>cancelActiveRender(id));
    styleRevision=next;seen.add(style);
  }
  assert.equal(seen.size,18);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(styleRevision,dest,"typo" as TransitionStyle,500))),/typed catalog transition/);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(styleRevision,dest,"whiteout",1400))),/40%/);
  await db.mediaAsset.update({where:{id:catalog.get(dest)},data:{rightsStatus:"revoked"}});
  await assert.rejects(()=>scoped(()=>repairProject(id,body(styleRevision,dest,"radial",500))),/verified rights-cleared/);
  await assert.rejects(()=>scoped(()=>resumeRender(id)),/verified rights-cleared/);
  await db.mediaAsset.update({where:{id:catalog.get(dest)},data:{rightsStatus:"approved",requestJson:JSON.stringify({safetyFlags:["unsafe"]})}});
  await assert.rejects(()=>scoped(()=>repairProject(id,body(styleRevision,dest,"wipeleft",500))),/verified rights-cleared/);
  await db.mediaAsset.update({where:{id:catalog.get(dest)},data:{requestJson:JSON.stringify({faceStatus:"none",focalRegion:"center"})}});
  console.log("TR02 catalog admission PASS: 18 distinct persisted styles, exact frame/post-roll, stale Start/Resume, unsupported id, capped requested duration, revoked rights and unsafe policy");
  const third=base.laneScenes[2].id;
  async function stock(sceneId:string,ms:number){
    const asset=await db.assetRecord.findFirstOrThrow({where:{projectId:id,sceneRef:sceneId}});
    const key=`tr01/${nonce}/stock-${sceneId}.mp4`;
    await db.assetRecord.update({where:{id:asset.id},data:{kind:"video",durationMs:ms,storageKey:key}});
    await db.mediaAsset.update({where:{id:catalog.get(sceneId)},data:{kind:"video",durationMs:ms,storageKey:key,verificationJson:JSON.stringify({audioStreams:0}),requestJson:JSON.stringify({storyMutedVideo:true,faceStatus:"none"})}});
  }
  // A short but valid stock segment can cover its own program as incoming,
  // never a 500ms post-roll handle into the following still.
  await stock(dest,2600);
  let mixed=await scoped(()=>compilePlan(id));await approve(mixed);
  mixed=(await scoped(()=>repairProject(id,body(mixed,dest,"fade",500)))).planRevision;
  await approve(mixed);
  const pre=await scoped(()=>startRender(id));await scoped(()=>cancelActiveRender(id));
  assert.equal(pre.state,"queued");
  await assert.rejects(()=>scoped(()=>repairProject(id,body(mixed,third,"hblur",500))),/too short.*post-roll/);
  await stock(dest,4000);
  mixed=await scoped(()=>compilePlan(id));await approve(mixed);
  const both=(await scoped(()=>repairProject(id,body(mixed,third,"fade",500)))).planRevision;
  const out=both.plan.timeline.ops.find(o=>o.sceneRef===third&&o.params?.contract==="story-boundary-v2");
  assert.equal(out?.params?.outgoingPostRollFrames,15);assert.equal(out?.params?.outgoingSourceFrames,90);
  assert.equal(out?.params?.incomingSourceFrames,76);assert.deepEqual(both.plan.timeline.ops.filter(o=>o.op==="caption"),oldNarration);
  await approve(both);
  await stock(third,4000);
  const stockPair=await scoped(()=>compilePlan(id));await approve(stockPair);
  await assert.rejects(()=>scoped(()=>startRender(id)),/stock-to-stock/);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(stockPair,third,"dissolve",500))),/stock-to-stock/);
  // Explicit reset: simulate a historical row with two obsolete choices.
  // No plan migration by default; a render or edit without confirmation refuses.
  const oldDoc=JSON.parse((await db.planRevision.findUniqueOrThrow({where:{id:stockPair.id}})).laneDocJson);
  for(const scene of oldDoc.scenes)if(scene.storyBoundary)scene.storyBoundary.version=1;
  await db.planRevision.update({where:{id:stockPair.id},data:{laneDocJson:canonicalStringify(oldDoc)}});
  await assert.rejects(()=>scoped(()=>startRender(id)),/Obsolete Story v1/);
  await assert.rejects(()=>scoped(()=>repairProject(id,body(stockPair,third,"cut",0))),/confirm reset/);
  const reset=(await scoped(()=>repairProject(id,{...body(stockPair,third,"cut",0),resetLegacyBoundaries:true}))).planRevision;
  assert.equal(reset.laneScenes.filter(s=>s.storyBoundary!==undefined).length,1);
  assert.equal(reset.laneScenes[2].storyBoundary?.version,2);
  await assert.rejects(()=>scoped(()=>repairProject(id,{...body(reset,third,"cut",0),resetLegacyBoundaries:true})),/requires existing v1/);
  console.log("TR01 v2 repair admission PASS: measured Cut/Fade, both mixed directions, exact post-roll, insufficient stock/stock-stock/obsolete v1/stale/foreign/active refused, explicit reset, one CAS race winner, preserved captions/assets and stale AU02");
}finally{await db.organization.delete({where:{id:org.id}});await db.organization.delete({where:{id:other.id}});await db.user.delete({where:{id:user.id}});await db.$disconnect();}
