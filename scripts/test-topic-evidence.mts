// Actual authenticated local SQLite API. Hermetic source transport; no paid
// provider, external requests, render, fixture mutation beyond actor rows.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {NextRequest} from "next/server";
import {completedEvidenceSpans,claimSceneMap} from "../src/lib/ibismuh/topic-evidence-contract";
const mark="evidence-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {POST}=await import("../src/app/api/research/evidence/route");
const {POST:createVideo}=await import("../src/app/api/videos/route");
const {POST:workflow}=await import("../src/app/api/videos/[id]/whiteboard/workflow/route");
const {GET,PUT}=await import("../src/app/api/videos/authored-slides/creation-draft/route");
const {POST:renderWhiteboard}=await import("../src/app/api/videos/[id]/whiteboard/render/route");
const {POST:renderGeneric}=await import("../src/app/api/videos/[id]/render/route");
const {GET:readBoard,PUT:saveBoard}=await import("../src/app/api/videos/[id]/whiteboard/route");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {put,remove}=await import("../src/lib/ibismuh/storage");
const {pcmToWav}=await import("../src/lib/ibismuh/wav");
const {setClaiming,resolveNoClaim}=await import("../src/lib/ibismuh/queue");
const {measuredWhiteboardWavs,materializedWhiteboardWavs}=await import("../src/lib/ibismuh/whiteboard/audio-slot-media");
const {whiteboardSceneWavIndex}=await import("../src/lib/ibismuh/whiteboard/anchors-service");
const {tierRenderDayLimit}=await import("../src/lib/ibismuh/tier-limits");
const {resolveUserTier}=await import("../src/lib/ibismuh/billing");
const {blankPersonalCreation}=await import("../src/lib/ibismuh/personal-creation-draft-contract");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const orgs:string[]=[],users:string[]=[];
async function actor(suffix:string,role="owner",orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional actor",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const sess=await db.session.create({data:{userId:user.id,organizationId:org.id,expiresAt:new Date(Date.now()+3600000)}});
 return {org:org.id,userId:user.id,cookie:await createSignedToken("session",3600,secret,{uid:user.id,jti:sess.id})};
}
const owner=await actor("one"),foreign=await actor("two"),peer=await actor("peer","editor",owner.org),viewer=await actor("view","viewer",owner.org);
const req=(body:unknown,cookie=owner.cookie,path="/api/research/evidence",method="POST")=>new NextRequest("http://localhost"+path,{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body)})});
const data=async(r:Response,status=200)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
const fixtures=[
 {topic:"Fictional solar eclipse",excerpt:"In this fictional teaching example the smaller moon crosses the line between the luminous star and the planet. A shadow falls across the surface of the planet during this rare alignment. Observers in different locations may see different amounts of the bright disk covered.",claims:["For this imaginary lesson, picture a bright star lighting a distant world while a small moon follows its orbit.","When the moon lines up directly between the star and world, it can interrupt some of the light arriving there.","The interruption creates a dark patch on the world, so a viewer in that patch experiences a change overhead.","People standing in separate places can see different parts of the star disappearing, depending on where the shadow reaches.","This example uses an imagined alignment to illustrate how the relative positions of three bodies affect what observers see."]},
 {topic:"Fictional bridge",excerpt:"A model bridge in a fictional workshop rests on vertical supports, which transfer the weight of the deck to the floor. A wide deck allows two miniature carts to pass. A drawing of the crossing shows the supports and railing.",claims:["Imagine a little bridge model built at a demonstration bench, with the crossing surface raised above the ground below.","Upright pieces beneath the crossing carry its load down to the workshop floor rather than leaving the deck unsupported.","The model has enough width on its upper deck for two tiny carts to move past one another.","A sketch of the crossing can help the audience recognize each support and the barrier along the side.","Looking at the drawing and model together helps students identify the parts that keep this imaginary crossing stable."]},
 {topic:"Fictional plant growth",excerpt:"In an imaginary biology demonstration, a seed absorbs water before its root emerges. The young plant develops a stem and leaves as growth continues. Different light conditions can be compared by observing two seed trays.",claims:["The fictional plant lesson begins with a seed exposed to moisture so that water can enter the seed.","A root is among the first structures to appear as the imagined seed starts developing into a young plant.","Later, students can look for the stem and leaves as the emerging plant develops beyond its earliest stage.","Two separate trays provide an example of how students might compare young plants growing under different amounts of light.","This imaginary experiment encourages students to observe the changes in the plant over time rather than guess from one picture."]}
];
const whiteboardClaims=[
 ["Picture a bright star lighting a world in the distance.","A small moon moves around that world along its own orbit.","The moon can move between the bright star and the world.","This alignment can block light from reaching a small surface region.","A dark patch forms where the light is interrupted by the moon.","A viewer in that patch sees a change in the sky.","Viewers in separate places may see different parts of the star vanish.","The model helps explain how relative positions change what people see."],
 ["A small bridge model stands above the floor at a workshop bench.","Upright supports beneath the deck transfer its load down to the floor.","The deck provides a crossing surface that rests on its supports.","Two tiny carts can pass on the wide crossing at the top.","A drawing can show the supports beneath the crossing very clearly.","The side barrier can also appear in a sketch of the model.","Students can compare their drawing with the small bridge on the bench.","The different parts of this model show how a crossing stays stable."],
 ["The fictional plant lesson starts with a seed exposed to moisture.","Water can enter the seed at the start of this imaginary demonstration.","A root appears as the seed develops into a young plant.","Students can observe the stem and leaves as the plant grows.","Separate trays allow an observational comparison of young plants experiencing different light.","The trays offer a way to compare growth in two light conditions.","The students can observe changes as time passes in this lesson.","A series of observations helps students compare plants instead of guessing."]
];
let transport=0,network=0,mode="ok";const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error("No global network permitted");};
__installTestTransport(async(url,init)=>{
 transport++;const u=new URL(String(url));assert.equal(u.origin,"https://en.wikipedia.org");assert.equal(u.pathname,"/w/api.php");if(u.searchParams.has("pageids")){
  assert.equal(u.searchParams.has("generator"),false);assert.equal(u.searchParams.has("gsrsearch"),false);assert.equal(u.searchParams.get("exintro"),"1");assert.equal(u.searchParams.get("exlimit"),"2");
 }else assert.equal(u.searchParams.get("gsrlimit"),"2");assert.equal(u.searchParams.has("rvlimit"),false);assert.equal(u.searchParams.get("rvprop"),"ids|timestamp");assert.equal(u.searchParams.get("exchars"),"1200");assert.equal(init?.redirect,"manual");assert.equal(new Headers(init?.headers as HeadersInit).has("Authorization"),false);
 if(mode==="busy")return Response.json({error:{code:"cirrussearch-too-busy-error",info:"PRIVATE RAW ERROR"}});
 if(mode==="deadline")throw new DOMException("PRIVATE TIMEOUT DETAIL","TimeoutError");
 if(mode==="oversize")return new Response("x".repeat(40001));
 if(mode==="unavailable")return new Response(null,{status:503});if(mode==="redirect")return new Response(null,{status:302,headers:{Location:"https://example.test/unsafe"}});
 const exact=u.searchParams.has("pageids"),f=exact?fixtures[0]:fixtures.find(x=>x.topic===u.searchParams.get("gsrsearch"));assert.ok(f);
 const first={ns:0,pageid:12,title:f.topic,revisions:[{revid:65,timestamp:"2026-12-01T00:00:00Z"}],extract:f.excerpt};
 const second={ns:0,pageid:13,title:f.topic+" second lead",revisions:[{revid:66,timestamp:"2026-12-01T00:00:00Z"}],extract:f.excerpt};
 if(exact){
  const ids=u.searchParams.get("pageids");assert.ok(ids==="12|13"||ids==="12");
  const pages=ids==="12"?[first]:[first,second];
  if(mode==="partial")pages.pop();
  if(mode==="wrong")pages[0]={...first,pageid:99};
  if(mode==="duplicate")pages[1]=first;
  if(mode==="disambiguation")return Response.json({query:{pages:[{...first,pageprops:{disambiguation:""}},second]}});
  if(mode==="html")return Response.json({query:{pages:[{...first,extract:"<b>"+f.excerpt+"</b>"},second]}});
  if(mode==="continuation")return Response.json({continue:{continue:"||"},query:{pages}});
  if(mode==="page-redirect")return Response.json({query:{pages:[{...first,redirect:true},second]}});
  if(mode==="query-redirects")return Response.json({query:{redirects:[{from:"old",to:"new"}],pages}});
  if(mode==="bad-json")return new Response("{");
  if(mode==="changed-revision")pages[0]={...first,revisions:[{revid:67,timestamp:"2026-12-02T00:00:00Z"}]};
  if(mode==="ok"||mode==="partial"||mode==="wrong"||mode==="duplicate"||mode==="changed-revision"){
   return new Response(JSON.stringify({query:{pages}}),{headers:{"Content-Type":"application/json"}});
  }
 }
 if(mode==="too-many-pages")return Response.json({query:{pages:[first,second,{...second,pageid:14}]}});
 if(mode==="too-many-revisions")return Response.json({query:{pages:[{...first,revisions:[...first.revisions,...second.revisions]}]}});
 return Response.json({query:{pages:[first,second]}});
});
try{
 const initial=transport;await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:false})),422);await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},viewer.cookie)),403);assert.equal(transport,initial);
 for(const [i,f] of fixtures.entries()){
  const {snapshot}=await data(await POST(req({action:"retrieve",topic:f.topic,approved:true})));
  assert.equal(snapshot.kind,"retrieved-encyclopedia-excerpt");assert.deepEqual(snapshot.sources.map((x:{pageId:number;revisionId:number;permalink:string;id:string})=>[x.pageId,x.revisionId,x.permalink,x.id]),[[12,65,"https://en.wikipedia.org/w/index.php?oldid=65","wiki-12-65"],[13,66,"https://en.wikipedia.org/w/index.php?oldid=66","wiki-13-66"]]);
  const source=snapshot.sources[0],spans=completedEvidenceSpans(source.excerpt);
  const claims=f.claims.map((text,j)=>({sourceId:source.id,start:spans[j%spans.length].start,end:spans[j%spans.length].end,text}));
  const input={action:"review",topic:f.topic,snapshot,claims,reviewed:true};
  if(i===0){
   await data(await POST(req({...input,reviewed:false})),422);
   await data(await POST(req({...input,modelProposal:"Earth is between the Sun and Moon"})),400);
   await data(await POST(req({...input,topic:"Wrong topic"})),409);
   await data(await POST(req({...input,snapshot:{...snapshot,sources:[{...source,excerpt:"Invented facts with a false eclipse mechanism."}]}})),409);
   await data(await POST(req({...input,claims:claims.map(c=>({...c,sourceId:"unknown"}))})),409);
   await data(await POST(req({...input,claims:[{...claims[0],start:1},...claims.slice(1)]})),400);
   await data(await POST(req({...input,claims:[claims[0],claims[0],...claims.slice(2)]})),400);
   await data(await POST(req(input,foreign.cookie)),409);await data(await POST(req(input,peer.cookie)),409);
  }
  const {review}=await data(await POST(req(input)));assert.equal(review.kind,"creator-reviewed-claims-not-fact-verified");assert.equal(review.script,f.claims.join(" "));
  const direct={action:"direct",topic:f.topic,script:review.script,aspect:"16:9",audience:"New students",purpose:"Explain a concept",contentPolicy:"standard",review};
  const {draft,sceneClaims}=await data(await POST(req(direct)));assert.equal(draft.rows.map((r:{narration:string})=>r.narration).join(" "),review.script);assert.deepEqual(sceneClaims,claimSceneMap(review,draft.rows));assert.equal(new Set(sceneClaims.flatMap((s:{claimIds:string[]})=>s.claimIds)).size,claims.length);
  const wbClaims=whiteboardClaims[i].map((text,j)=>({sourceId:source.id,start:spans[j%spans.length].start,end:spans[j%spans.length].end,text}));
  const wbReview=(await data(await POST(req({...input,claims:wbClaims})))).review;
  const wbInput={topic:f.topic,niche:"Education",format:"story",renderMode:"whiteboard",lane:"whiteboard",reviewedEvidence:wbReview};
  const beforeWb=await db.video.count({where:{organizationId:owner.org}});
  if(i===0){
   for(const [bad,who,status] of [
     [{...wbInput,topic:"Changed topic"},owner.cookie,409],
     [{...wbInput,reviewedEvidence:{...wbReview,script:"tampered"}},owner.cookie,409],
     [wbInput,peer.cookie,409],[wbInput,foreign.cookie,409],[wbInput,viewer.cookie,403],
     [{...wbInput,lane:"slides"},owner.cookie,400],
   ] as const) await data(await createVideo(req(bad,who,"/api/videos")),status);
   assert.equal(await db.video.count({where:{organizationId:owner.org}}),beforeWb);
  }
  if(i===0){
    const rejected=await createVideo(req({...wbInput,reviewedEvidence:review},owner.cookie,"/api/videos"));
    assert.equal(rejected.status,422,"Long unsupported claim refuses before create without truncation");
    assert.equal(await db.video.count({where:{organizationId:owner.org}}),beforeWb);
  }
  const created=await data(await createVideo(req(wbInput,owner.cookie,"/api/videos")));
  assert.equal(created.reviewedDraft,true);
  const id=created.video.id;
  const stored=await db.video.findUniqueOrThrow({where:{id}}),sceneRows=JSON.parse(stored.scenes??"[]");
  assert.equal(stored.script,wbReview.script);assert.deepEqual(sceneRows.map((x:{narration:string})=>x.narration),whiteboardClaims[i]);
  const genesis=await db.sceneRevision.findMany({where:{videoId:id}});
  assert.equal(genesis.length,sceneRows.length);assert.ok(genesis.every(g=>g.version===1&&g.changeKind==="epoch"&&g.origin==="reviewed-whiteboard-create"));
  const wf=await db.whiteboardWorkflow.findUniqueOrThrow({where:{videoId:id},include:{stages:true}});
  const scriptStage=wf.stages.find(x=>x.stageId==="script");assert.ok(scriptStage);
  const staged=scriptStage.outputArtifacts as Record<string,string>;
  assert.deepEqual(JSON.parse(staged.reviewedReceipt),wbReview);
  assert.deepEqual(JSON.parse(staged.reviewedSceneClaims).map((x:{sceneId:string;claimId:string})=>[x.sceneId,x.claimId]),sceneRows.map((x:{id:string},index:number)=>[x.id,wbReview.claims[index].id]));
  const wfPath="/api/videos/"+id+"/whiteboard/workflow";
  const ctx={params:Promise.resolve({id})};
  if(i===0){
    await data(await workflow(req({action:"run-automatic"},peer.cookie,wfPath),ctx),409);
    await data(await workflow(req({action:"run-automatic"},foreign.cookie,wfPath),ctx),404);
    await db.video.update({where:{id},data:{script:"Changed source script."}});
    await data(await workflow(req({action:"run-automatic"},owner.cookie,wfPath),ctx),409);
    assert.equal((await db.video.findUniqueOrThrow({where:{id}})).whiteboardProject,null);
    await db.video.update({where:{id},data:{script:stored.script}});
  }
  const run=await data(await workflow(req({action:"run-automatic"},owner.cookie,wfPath),ctx));
  assert.ok(run.automaticRun.ran.some((x:{stage:string})=>x.stage==="visuals"),JSON.stringify(run.automaticRun));
  const boarded=await db.video.findUniqueOrThrow({where:{id}});
  assert.ok(boarded.whiteboardProject);
  const board=JSON.parse(boarded.whiteboardProject);
  assert.deepEqual(board.project.scenes.map((x:{narration:string})=>x.narration),whiteboardClaims[i]);
  const visualStage=await db.whiteboardStageState.findFirstOrThrow({where:{workflowId:wf.id,stageId:"visuals"}});
  const artifacts=visualStage.outputArtifacts as Record<string,string>;
  const treatments=JSON.parse(artifacts.reviewedVisualTreatments);
  assert.equal(treatments.length,wbReview.claims.length);
  const relations=JSON.parse(artifacts.reviewedRelations??"[]");
  if(i===1)assert.ok(relations.length>0,"a supported reviewed bridge relation must persist through the normal route");
  for(const relation of relations){
   const claim=wbReview.claims[relation.index-1],native=board.project.scenes[relation.index-1];
   assert.equal(relation.claimId,claim.id);assert.equal(native.narration,claim.text);
   assert.equal(native.placements[0].assetId,relation.assetId);
   assert.equal(native.durationMs+(native.pauseBeforeNextMs??0),relation.plannedMs);
   assert.ok(relation.plannedMs<=relation.budgetMs&&relation.visibleTailMs>=600);
   const spans=[...relation.labels,...(relation.arrowConnector?[relation.arrowConnector]:[])].sort((a,b)=>a.start-b.start);
   assert.equal(spans.map(s=>s.text).join(" ")+".",claim.text);
   for(const span of spans)assert.equal(claim.text.slice(span.start,span.end),span.text);
  }
  assert.equal(await db.job.count({where:{organizationId:owner.org}}),0);
  if(i===1){
   // Measured PCM fixture only, no provider/inference or render worker. Test
   // the real full-render admission and transactional source-clock authority.
   const relation=relations[0],index=relation.index,root="/api/videos/"+id;
   const key=(n:number)=>id+"/scene-"+String(n).padStart(2,"0")+".wav";
   const putWav=(n:number,ms:number)=>withCtx({userId:owner.userId,organizationId:owner.org,role:"owner"},()=>put(key(n),pcmToWav(Buffer.alloc(Math.ceil(ms*24)*2),24000,1,16)));
   const measuredMs=relation.plannedMs+1500;
   const keys=board.project.scenes.map((_s,j)=>key(j+1));
   setClaiming(false);
   try{
    for(let j=1;j<=keys.length;j++)await putWav(j,j===index?measuredMs:500);
    await db.video.update({where:{id},data:{hasVoiceover:true,voiceSource:"tts",audioDuration:(measuredMs+500*(keys.length-1))/1000}});
    await data(await workflow(req({action:"record-run",stage:"audio"},owner.cookie,wfPath),ctx));
    const readStage=()=>db.whiteboardStageState.findFirstOrThrow({where:{workflowId:wf.id,stageId:"audio"}});
    const initialAudio=await readStage(),initial=await db.video.findUniqueOrThrow({where:{id}});
    const render=()=>renderWhiteboard(req({},owner.cookie,root+"/whiteboard/render"),ctx);
    const renderShared=(body:Record<string,unknown>={})=>renderGeneric(req(body,owner.cookie,root+"/render"),ctx);
    // Both endpoints must honor the current guided approval wall.
    await data(await workflow(req({action:"set-mode",mode:"guided"},owner.cookie,wfPath),ctx));
    const guidedDedicated=await data(await render(),409);
    const guidedShared=await data(await renderShared({mode:"whiteboard"}),409);
    assert.equal(guidedShared.code,guidedDedicated.code);
    assert.equal(guidedShared.code,"stage_locked");
    assert.equal((await db.video.findUniqueOrThrow({where:{id}})).whiteboardProject,initial.whiteboardProject);
    assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"whiteboard"}}),0);
    await data(await workflow(req({action:"set-mode",mode:"automatic"},owner.cookie,wfPath),ctx));
    for(const key of ["sceneLimit","sceneIndex","boundaryAfter","sceneId"]){
      const refusal=await data(await renderShared({mode:"whiteboard",[key]:1}),400);
      assert.equal(refusal.code,"wb_full_render_scope");
    }
    assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"whiteboard"}}),0);
    const deny=async()=>{
      const snapshot=await db.video.findUniqueOrThrow({where:{id}});
      const v=await db.whiteboardStageState.findFirstOrThrow({where:{workflowId:wf.id,stageId:"visuals"}});
      const r=await data(await render(),409);assert.equal(r.code,"wb_scene_audio_exceeds_clock");
      const other=await data(await renderShared(),409);assert.equal(other.code,r.code);assert.equal(other.sceneId,r.sceneId);assert.equal(other.slotMs,r.slotMs);
      assert.equal((await db.video.findUniqueOrThrow({where:{id}})).whiteboardProject,snapshot.whiteboardProject);
      assert.equal((await db.whiteboardStageState.findFirstOrThrow({where:{workflowId:wf.id,stageId:"visuals"}})).revision,v.revision);
      assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"whiteboard"}}),0);
    };
    const preview=(sceneId:string)=>renderWhiteboard(req({sceneId},owner.cookie,root+"/whiteboard/render"),ctx);
    const actorCtx={userId:owner.userId,organizationId:owner.org,role:"owner"};
    // Known source slot with no WAV refuses before any job.
    await withCtx(actorCtx,()=>remove(key(index)));
    const missing=await data(await preview("scene-"+index),409);assert.equal(missing.code,"wb_scene_audio_unavailable");
    const missingFull=await data(await renderShared(),409);assert.equal(missingFull.code,"wb_scene_audio_unavailable");
    assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"whiteboard"}}),0);
    await putWav(index,measuredMs);
    assert.equal(whiteboardSceneWavIndex("scene-01"),1);assert.equal(whiteboardSceneWavIndex("scene-999"),999);
    for(const x of ["scene-0","scene-1000","manual-canvas","scene-1-extra"])assert.equal(whiteboardSceneWavIndex(x),null);
    // Numbered addition without a story row/WAV and manual noncanonical ID
    // remain silent. A real existing extra mapped WAV must not be skipped.
    const added={...board.project,scenes:[...board.project.scenes,...["scene-98","scene-99","manual-canvas"].map(id=>({...board.project.scenes[0],id,durationMs:2000,pauseBeforeNextMs:0,narration:"Manual drawing."}))]};
    const savedAdded=await data(await saveBoard(req({rev:board.rev,project:added},owner.cookie,root+"/whiteboard","PUT"),ctx));
    await putWav(98,3000);keys.push(key(98));
    const expected=new Set<number>(board.project.scenes.map((_s,j)=>j+1));
    const measured=await withCtx(actorCtx,()=>measuredWhiteboardWavs(id,savedAdded.project.scenes,expected));
    const paths=await withCtx(actorCtx,()=>materializedWhiteboardWavs(id,savedAdded.project.scenes,expected));
    assert.equal(measured.get("scene-98"),3000);assert.ok(paths.has("scene-98"));
    for(const silent of ["scene-99","manual-canvas"]){assert.equal(measured.has(silent),false);assert.equal(paths.has(silent),false);const p=await data(await preview(silent),202);assert.equal(p.scope,"preview");}
    const extra=await data(await preview("scene-98"),409);assert.equal(extra.code,"wb_scene_audio_exceeds_clock");
    await db.job.deleteMany({where:{organizationId:owner.org,kind:"whiteboard"}});
    await db.video.update({where:{id},data:{whiteboardProject:initial.whiteboardProject}});
    // At 2018ms the 30fps main slot is 2033.333ms, but the actual 24fps
    // preview slot is 2000ms. At 2022ms the preview slot is 2041.667ms.
    const atClock=(durationMs:number)=>({...board.project,fps:30,scenes:board.project.scenes.map((s,j)=>j===index-1?{...s,durationMs,pauseBeforeNextMs:0}:s)});
    const savedPreview=await data(await saveBoard(req({rev:board.rev,project:atClock(2018)},owner.cookie,root+"/whiteboard","PUT"),ctx));
    await putWav(index,2020);
    const shortPreview=await data(await preview("scene-"+index),409);assert.equal(shortPreview.code,"wb_scene_audio_exceeds_clock");assert.equal(shortPreview.slotMs,2000);
    await data(await saveBoard(req({rev:savedPreview.rev,project:atClock(2022)},owner.cookie,root+"/whiteboard","PUT"),ctx));
    await putWav(index,2038);assert.equal((await data(await preview("scene-"+index),202)).scope,"preview");
    await db.job.deleteMany({where:{organizationId:owner.org,kind:"whiteboard"}});
    await db.video.update({where:{id},data:{whiteboardProject:initial.whiteboardProject}});
    await putWav(index,measuredMs);
    await putWav(index,relation.drawClockMs+20000);await deny();await putWav(index,measuredMs);
    const manual={...board.project,scenes:board.project.scenes.map((s,j)=>j===index-1?{...s,background:"#f4efe7"}:s)};
    await data(await saveBoard(req({rev:board.rev,project:manual},owner.cookie,root+"/whiteboard","PUT"),ctx));await deny();
    // Restore only the isolated test's earlier exact doc for the success case.
    await db.video.update({where:{id},data:{whiteboardProject:initial.whiteboardProject,script:"Changed source."}});await deny();
    await db.video.update({where:{id},data:{script:initial.script}});
    // Same signed actor/tenant, but a metered fixture membership. An exhausted
    // daily budget must refuse before changing the board or the workflow.
    await db.membership.updateMany({where:{organizationId:owner.org,userId:owner.userId},data:{role:"editor"}});
    const day=new Date().toISOString().slice(0,10),limit=tierRenderDayLimit(await resolveUserTier(owner.userId));
    assert.ok(limit>0);
    const counter={organizationId:owner.org,day};
    await db.tierRenderCounter.upsert({where:{organizationId_day:counter},create:{...counter,count:limit},update:{count:limit}});
    const refusedQuota=await data(await render(),429);assert.equal(refusedQuota.code,"tier_render_quota");
    const refusedShared=await data(await renderShared(),429);assert.equal(refusedShared.code,"tier_render_quota");
    assert.equal((await db.video.findUniqueOrThrow({where:{id}})).whiteboardProject,initial.whiteboardProject);
    assert.equal((await db.whiteboardStageState.findFirstOrThrow({where:{workflowId:wf.id,stageId:"visuals"}})).revision,visualStage.revision);
    assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"whiteboard"}}),0);
    await db.tierRenderCounter.update({where:{organizationId_day:counter},data:{count:limit-1}});
    const simultaneous=await Promise.all([render(),renderShared()]);
    assert.equal(simultaneous.filter(r=>r.status===202).length,1);
    assert.ok(simultaneous.every(r=>[200,202,409,429].includes(r.status)));
    assert.equal((await db.tierRenderCounter.findUniqueOrThrow({where:{organizationId_day:counter}})).count,limit);
    await db.membership.updateMany({where:{organizationId:owner.org,userId:owner.userId},data:{role:"owner"}});
    const acceptedResponse=simultaneous.find(r=>r.status===202);assert.ok(acceptedResponse);
    const accepted=await data(acceptedResponse,202);assert.equal(accepted.timingReconciled.rev,board.rev+1);
    const revised=await data(await readBoard(req(null,owner.cookie,root+"/whiteboard","GET"),ctx));
    assert.equal(revised.rev,board.rev+1);assert.equal(revised.project.scenes[index-1].durationMs,board.project.scenes[index-1].durationMs);
    assert.deepEqual(revised.project.scenes[index-1].placements,board.project.scenes[index-1].placements);
    assert.deepEqual(revised.project.scenes[index-1].narration,board.project.scenes[index-1].narration);
    assert.ok(revised.project.scenes[index-1].durationMs+revised.project.scenes[index-1].pauseBeforeNextMs>=measuredMs);
    const finalAudio=await readStage();assert.equal(finalAudio.revision,initialAudio.revision);assert.deepEqual(finalAudio.outputArtifacts,initialAudio.outputArtifacts);
    const jobs=await db.job.findMany({where:{organizationId:owner.org,kind:"whiteboard"}});assert.equal(jobs.length,1);assert.equal(jobs[0].status,"pending");assert.equal(jobs[0].attempts,0);
    const bound=await db.whiteboardWorkflow.findUniqueOrThrow({where:{videoId:id}});const bindings=bound.jobBindings as Record<string,{stage:string}>;assert.equal(bindings[jobs[0].id]?.stage,"review");
    // A valid no-workflow native board may switch from a Story submode to
    // Whiteboard through generic full render. Missing board refusal never pins.
    const manualVideo=await db.video.create({data:{organizationId:owner.org,topic:"Legacy manual native board fixture",title:"Legacy Whiteboard",niche:"Education",format:"story",renderMode:"kenburns",scenes:stored.scenes}});
    try{
      const manualCtx={params:Promise.resolve({id:manualVideo.id})},manualPath="/api/videos/"+manualVideo.id+"/render";
      await data(await renderGeneric(req({mode:"whiteboard"},owner.cookie,manualPath),manualCtx),409);
      assert.equal((await db.video.findUniqueOrThrow({where:{id:manualVideo.id}})).renderMode,"kenburns");
      const manualProject={...board.project,scenes:[{id:"scene-1",narration:"A leaf.",durationMs:4000,background:"#ffffff",placements:[{assetId:"leaf-single",placement:{x:400,y:250,scale:2,rotateDeg:0}}],animations:[],camera:[]}]};
      await db.video.update({where:{id:manualVideo.id},data:{whiteboardProject:JSON.stringify({rev:1,project:manualProject})}});
      await db.membership.updateMany({where:{organizationId:owner.org,userId:owner.userId},data:{role:"editor"}});
      const noQuota=await data(await renderGeneric(req({mode:"whiteboard"},owner.cookie,manualPath),manualCtx),429);
      assert.equal(noQuota.code,"tier_render_quota");
      assert.equal((await db.video.findUniqueOrThrow({where:{id:manualVideo.id}})).renderMode,"kenburns");
      assert.equal(await db.job.count({where:{entityId:manualVideo.id,kind:"whiteboard"}}),0);
      assert.equal((await db.tierRenderCounter.findUniqueOrThrow({where:{organizationId_day:counter}})).count,limit);
      await db.membership.updateMany({where:{organizationId:owner.org,userId:owner.userId},data:{role:"owner"}});
      const pinned=await data(await renderGeneric(req({mode:"whiteboard"},owner.cookie,manualPath),manualCtx),202);
      assert.equal(pinned.mode,"whiteboard");assert.equal(pinned.scope,"full");
      assert.equal((await db.video.findUniqueOrThrow({where:{id:manualVideo.id}})).renderMode,"whiteboard");
      assert.equal(await db.job.count({where:{entityId:manualVideo.id,kind:"whiteboard"}}),1);
    }finally{await db.job.deleteMany({where:{entityId:manualVideo.id}});await db.video.delete({where:{id:manualVideo.id}});}
    console.log("Measured PCM slots: exact mapped/missing/unmapped WAV semantics, 24fps preview quantization, native automatic extension, manual/stale/over-budget refusals, CAS, paired metered quota and preserved audio passed; no actual renderer execution.");
   }finally{
    await db.membership.updateMany({where:{organizationId:owner.org,userId:owner.userId},data:{role:"owner"}});
    await db.tierRenderCounter.deleteMany({where:{organizationId:owner.org}});
    await db.job.deleteMany({where:{organizationId:owner.org,kind:"whiteboard"}});
    for(const wav of keys)await withCtx({userId:owner.userId,organizationId:owner.org,role:"owner"},()=>remove(wav));
    setClaiming(!resolveNoClaim());
   }
  }
  if(i===0){
    // A deliberate manual re-record must lose current reviewed authority;
    // downstream state is visibly invalidated, never silently reapproved.
    await db.video.update({where:{id},data:{script:"New manual source after creator review."}});
    await data(await workflow(req({action:"record-run",stage:"script"},owner.cookie,wfPath),ctx));
    const edited=await db.whiteboardWorkflow.findUniqueOrThrow({where:{videoId:id},include:{stages:true}});
    const editedScript=edited.stages.find(x=>x.stageId==="script");
    assert.ok(editedScript);
    assert.equal((editedScript.outputArtifacts as Record<string,string>).reviewedReceipt,undefined);
    assert.equal(edited.stages.find(x=>x.stageId==="storyboard")?.status,"REVISION_REQUIRED");
  }
  await db.whiteboardWorkflow.delete({where:{id:wf.id}});
  await db.video.delete({where:{id}});
  if(i===0){
   await data(await POST(req({...direct,script:"Unsupported model-generated claim."})),409);
   await data(await POST(req({...direct,review:{...review,script:"tampered"}})),409);
   const inputDraft=blankPersonalCreation();inputDraft.form.topic=f.topic;inputDraft.director.audience="New students";inputDraft.director.script=review.script;inputDraft.director.reviewedEvidence=review;inputDraft.director.ruleDraft=draft;inputDraft.form.aspect="16:9";
   const endpoint="/api/videos/authored-slides/creation-draft";const base=await data(await GET(req(null,owner.cookie,endpoint,"GET")));
   const saved=await data(await PUT(req({action:"save",expectedRevision:base.revision,scopeToken:base.scopeToken,draft:inputDraft},owner.cookie,endpoint,"PUT")));
   const read=await data(await GET(req(null,owner.cookie,endpoint,"GET")));assert.deepEqual(read.draft.director.reviewedEvidence,review);assert.equal(read.draft.director.ruleDraft.draftFingerprint,draft.draftFingerprint);
   const stale=await data(await PUT(req({action:"save",expectedRevision:saved.revision,scopeToken:saved.scopeToken,draft:{...inputDraft,director:{...inputDraft.director,script:"Revised unauthenticated script"}}},owner.cookie,endpoint,"PUT")));
   assert.ok(stale.warning);assert.equal((await data(await GET(req(null,owner.cookie,endpoint,"GET")))).draft.director.reviewedEvidence,null);
  }
 }
 const classicInput={topic:"Fictional manual classic",format:"script",renderMode:"kenburns",lane:"classic",script:"An ordinary manual narration remains unchanged.",approved:true};
 const classic=await data(await createVideo(req(classicInput,owner.cookie,"/api/videos")));
 assert.equal(classic.video.script,classicInput.script);assert.equal(classic.reviewedDraft,undefined);
 assert.equal(await db.whiteboardWorkflow.count({where:{videoId:classic.video.id}}),0);
 await db.video.delete({where:{id:classic.video.id}});
 assert.equal(transport,initial+3);mode="unavailable";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),503);mode="redirect";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),503);mode="too-many-pages";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),503);mode="too-many-revisions";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),422);assert.equal(transport,initial+7);assert.equal(network,0);
 // Same shared bucket for search and exact public pages. The direct path is
 // explicit, never a fallback, and signs the complete raw response only.
 const directOwner=await actor("direct"),dreq=(body:unknown)=>req(body,directOwner.cookie);
 const directInput={action:"retrieve-pages",topic:fixtures[0].topic,pageIds:[12,13],approved:true};
 const resetBucket=()=>db.rateLimitCounter.deleteMany({where:{key:"topic-evidence:"+directOwner.org}});
 let calls=transport;
 await data(await POST(dreq({...directInput,approved:false})),422);
 await data(await POST(req(directInput,viewer.cookie)),403);
 await data(await POST(dreq({...directInput,url:"https://example.test"})),400);
 for(const pageIds of [[],[12,12],[0],[12,13,14],["12"],[1.5],[9007199254740992]]){
  await resetBucket();await data(await POST(dreq({...directInput,pageIds})),400);
 }
 assert.equal(transport,calls);
 await resetBucket();mode="busy";
 const search=await data(await POST(dreq({action:"retrieve",topic:directInput.topic,approved:true})),503);
 assert.equal(search.sourceCategory,undefined);assert.equal(transport,++calls);
 mode="ok";const exactSnapshot=(await data(await POST(dreq(directInput)))).snapshot;assert.equal(transport,++calls);
 assert.deepEqual(exactSnapshot.sources.map((x:{pageId:number;revisionId:number})=>[x.pageId,x.revisionId]),[[12,65],[13,66]]);
 const source=exactSnapshot.sources[0],span=completedEvidenceSpans(source.excerpt)[0];
 const original={ns:0,pageid:12,title:fixtures[0].topic,revisions:[{revid:65,timestamp:"2026-12-01T00:00:00Z"}],extract:fixtures[0].excerpt};
 const second={ns:0,pageid:13,title:fixtures[0].topic+" second lead",revisions:[{revid:66,timestamp:"2026-12-01T00:00:00Z"}],extract:fixtures[0].excerpt};
 assert.equal(exactSnapshot.responseSha256,createHash("sha256").update(JSON.stringify({query:{pages:[original,second]}})).digest("hex"));
 const reviewInput={action:"review",topic:directInput.topic,snapshot:exactSnapshot,claims:fixtures[0].claims.map(text=>({sourceId:source.id,start:span.start,end:span.end,text})),reviewed:true};
 const directReview=(await data(await POST(dreq(reviewInput)))).review;assert.equal(directReview.script,fixtures[0].claims.join(" "));
 const directPlan={action:"direct",topic:directInput.topic,script:directReview.script,aspect:"16:9",audience:"New students",purpose:"Explain a concept",contentPolicy:"standard",review:directReview};
 const planned=await data(await POST(dreq(directPlan)));assert.deepEqual(planned.sceneClaims,claimSceneMap(directReview,planned.draft.rows));
 await data(await POST(req(reviewInput,foreign.cookie)),409);
 await data(await POST(dreq({...reviewInput,topic:"Changed topic"})),409);
 await data(await POST(dreq({...reviewInput,snapshot:{...exactSnapshot,sources:[{...source,revisionId:67},exactSnapshot.sources[1]]}})),409);
 await data(await POST(dreq({...reviewInput,snapshot:{...exactSnapshot,responseSha256:"0".repeat(64)}})),409);
 const one=(await data(await POST(dreq({...directInput,pageIds:[12]})))).snapshot;assert.equal(transport,++calls);assert.equal(one.sources.length,1);
 mode="changed-revision";const current=(await data(await POST(dreq(directInput)))).snapshot;assert.equal(transport,++calls);assert.equal(current.sources[0].revisionId,67);assert.notEqual(current.responseSha256,exactSnapshot.responseSha256);
 await data(await POST(dreq(directInput)),429);assert.equal(transport,calls);
 for(const [failure,category] of [["partial","invalid"],["wrong","invalid"],["duplicate","invalid"],["disambiguation","invalid"],["html","invalid"],["continuation","invalid"],["page-redirect","invalid"],["query-redirects","invalid"],["too-many-pages","invalid"],["too-many-revisions","invalid"],["bad-json","invalid"],["busy","busy"],["deadline","timeout"],["unavailable","http"],["redirect","transport"],["oversize","transport"]]){
  await resetBucket();mode=failure;const notice=await data(await POST(dreq(directInput)),503);
  assert.equal(notice.sourceCategory,category,failure);assert.doesNotMatch(JSON.stringify(notice),/PRIVATE|example.test/);assert.equal(transport,++calls);
 }
 await resetBucket();assert.equal(network,0);
 console.log("Exact public page retrieval: single bounded direct request, raw digest, complete ID set, current revision binding, signed claims/direct plan, shared bucket, no search fallback, 16 sanitized refusals passed.");
 const where={organizationId:{in:orgs}};assert.equal(await db.video.count({where}),0);assert.equal(await db.job.count({where}),0);assert.equal(await db.usageRecord.count({where}),0);assert.equal(await db.spendReservation.count({where}),0);
 console.log("Topic evidence: 3 unrelated authenticated fixture topics, exact reviewed scripts and claim-to-scene mappings; consent, source/scope/actor/span/script and duplicate tamper refused; verified private draft roundtrip; exact reviewed Whiteboard creation + native scene plan and refusal; no model/provider/job/render/spend.");
}finally{__installTestTransport(null);globalThis.fetch=oldFetch;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
