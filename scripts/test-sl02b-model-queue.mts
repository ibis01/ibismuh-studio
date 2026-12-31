// Real isolated SQLite + actual durable handler + hermetic transport ONLY.
// No model, external provider, actual network, media, or spend.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import type { AuthoredSlideDirectionDraft } from "../src/lib/ibismuh/authored-slide-direction-contract";
import type { CompactPlanningRequest } from "../src/lib/ibismuh/authored-slide-compact-planning";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import type { ModelPlanningRequest } from "../src/lib/ibismuh/authored-slide-model-contract";
const marker="sl02b"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_LEASE_TTL_MS="15000";delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE;delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE;process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_ENABLE="0";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();const {signToken}=await import("../src/lib/ibismuh/auth-token");const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");const {POST,GET}=await import("../src/app/api/videos/authored-slides/direction/model/route");const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");const {initQueue,setClaiming,kickQueue,claimJob,reapExpiredLeases}=await import("../src/lib/ibismuh/queue");registerDefaultHandlers();initQueue("web");setClaiming(false);
const orgs:string[]=[],users:string[]=[];
async function user(role:string,suffix:string,orgId?:string){const org=orgId?{id:orgId}:await db.organization.create({data:{name:marker+suffix,slug:marker+suffix}});if(!orgId)orgs.push(org.id);const account=await db.user.create({data:{email:marker+suffix+"@ibismuh.test",name:"Fictional",passwordHash:"fixture"}});users.push(account.id);await db.membership.create({data:{organizationId:org.id,userId:account.id,role}});const t=await db.apiToken.create({data:{userId:account.id,organizationId:org.id,jti:marker+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});return{org:org.id,id:account.id,token:await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:t.jti,uid:account.id},secret)};}
const owner=await user("owner","owner"),peer=await user("editor","peer",owner.org),foreign=await user("owner","foreign"),viewer=await user("viewer","viewer",owner.org);
const url="http://localhost/api/videos/authored-slides/direction/model",req=(u:string,data:unknown,token=owner.token)=>new NextRequest(u,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(data)}),get=(query="",token=owner.token)=>GET(new NextRequest(url+query,{headers:{authorization:"Bearer "+token}})),post=(body:unknown,token=owner.token)=>POST(req(url,body,token));
const model="fixture-ollama:verified",digest="a".repeat(64),providerRow={provider:"ollama",model,baseUrl:"http://127.0.0.1:11434/v1"};
const input={action:"direct",topic:"Simple circuit editorial fixture",script:"Electricity needs a complete path to flow. A simple circuit links an energy source to a component using conducting wires. Think of a battery and small lamp connected in a loop. The battery provides a voltage, and the conducting path allows current to flow. First connect the battery; then close the switch; finally observe the lamp. Opening the switch breaks the path, so current stops flowing. A closed circuit lets the lamp convert electrical energy into light and heat. Remember that voltage can exist even when no current flows through an open path. Always use a low-voltage battery for a practice circuit, not a household socket.",aspect:"16:9",audience:"Beginner students",purpose:"Explain a concept",contentPolicy:"standard"};
async function base(audience=input.audience,token=owner.token):Promise<AuthoredSlideDirectionDraft>{const d=await direct(req(url.replace(/\/model$/,""),{...input,audience},token));assert.equal(d.status,200,await d.clone().text());return(await d.json()).draft;}
async function settle(id:string,status:string){const deadline=Date.now()+20000;while(Date.now()<deadline){kickQueue();const j=await db.job.findUniqueOrThrow({where:{id}});if(j.status===status)return j;if(["cancelled","failed","done"].includes(j.status)&&j.status!==status)throw Error(`Unexpected status ${j.status}: ${j.error}`);await new Promise(r=>setTimeout(r,100));}throw Error("Queue timeout "+status);}
const originalFetch=globalThis.fetch;let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw Error("Network forbidden in hermetic model fixture");};let calls=0,mode:"ok"|"bad"|"hold"|"http429"|"http500"|"length"|"overcap"|"redirect"|"pause"="ok",signalObserved=false,aborted=false;let resumePaused:(()=>void)|null=null;let lastCompactRaw:string|null=null,lastCompactWire:string|null=null;const fullWireBytes=new Map<string,number>();
function response(request:ModelPlanningRequest){return{rows:request.input.rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),evidenceQuote:r.narration,arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",objective:request.scope==="scene"?"Present a different editorial emphasis":"Orient the intended audience",visualBrief:"Use a clean explanatory composition",motionSuggestion:"Use restrained movement",visualTreatment:r.steps?"ordered-steps":"text",pacingRationale:"Leave room for the spoken source",musicRationale:"Keep the soundtrack off until reviewed",candidateAssetIds:[]}))};}
__installTestTransport(async(raw,init)=>{calls++;assert.equal(String(raw),"http://127.0.0.1:11434/api/chat");assert.equal(init?.redirect,"manual");assert.equal(init?.method,"POST");signalObserved=!!init?.signal;const body=JSON.parse(String(init?.body));assert.equal(body.model,model);assert.equal(body.stream,false);assert.equal(body.format.additionalProperties,false);const request=JSON.parse(body.messages[1].content) as ModelPlanningRequest|CompactPlanningRequest;assert.equal(body.options.num_predict,request.version===2?1024:3072);assert.equal(body.options.num_ctx,8192);assert.ok(!("Authorization" in (init?.headers??{})));if(mode==="hold")return await new Promise<Response>((_,reject)=>{init?.signal?.addEventListener("abort",()=>{aborted=true;reject(Error("Aborted fixture transport"));},{once:true});});if(mode==="redirect")return new Response(null,{status:302,headers:{Location:"https://example.test/never"}});if(mode==="http429")return new Response("fixture quota PRIVATE",{status:429});if(mode==="http500")return new Response("fixture error PRIVATE",{status:500});if(mode==="pause")await new Promise<void>(resolve=>{resumePaused=resolve;});const reply=request.version===2?{rows:request.input.rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",visualTreatment:r.steps?"ordered-steps":"text",editorialFocus:r.narration.split(" ").slice(0,4).join(" "),candidateAssetIds:[]}))}:response(request);if(mode==="bad")reply.rows[0].headline="Invented evidence 999";const rawReply=JSON.stringify(reply);if(request.version===2){assert.equal(request.profile,"compact-v2");assert.equal(request.scope,"full");assert.equal(body.format.properties.rows.items.required.length,6);lastCompactRaw=rawReply;lastCompactWire=String(init?.body);}else if(request.scope==="full"){fullWireBytes.set(request.baseDraftFingerprint,Buffer.byteLength(String(init?.body)));}return Response.json({model,done:true,done_reason:mode==="length"?"length":"stop",message:{role:"assistant",content:rawReply},prompt_eval_count:800,eval_count:mode==="overcap"?1025:900});});
try{
 const initial=await base();assert.equal((await get()).status,200);assert.equal((await(await get()).json()).available,false);assert.equal((await post({action:"plan",baseDraft:initial,expectedFingerprint:initial.draftFingerprint,selection:{},revision:null,lockedSceneRefs:[]})).status,503);assert.equal(calls,0);
 process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_ENABLE="1";process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_ENDPOINT="http://127.0.0.1:11434";process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_MODEL=model;process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_MODEL_DIGEST=digest;process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS="1";process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST="127.0.0.1";for(const u of [owner,peer,foreign])await db.userSetting.create({data:{userId:u.id,key:"ai.chat",value:JSON.stringify(providerRow)}});
 const cap=await(await get()).json();assert.equal(cap.available,true);assert.equal(cap.selection.model,model);assert.equal(cap.selection.deadlineMs,undefined,"default old selection shape unchanged");const plan=(d:AuthoredSlideDirectionDraft)=>({action:"plan",baseDraft:d,expectedFingerprint:d.draftFingerprint,selection:cap.selection,revision:null,lockedSceneRefs:[]});
 assert.equal((await post(plan(initial),foreign.token)).status,409);assert.equal((await post(plan(initial),peer.token)).status,409);assert.equal((await post(plan(initial),viewer.token)).status,403);assert.equal((await post({...plan(initial),selection:{...cap.selection,model:"changed"}})).status,409);
 const queued=await Promise.all(Array.from({length:4},()=>post(plan(initial))));for(const q of queued)assert.equal(q.status,202,await q.clone().text());const ids=await Promise.all(queued.map(q=>q.json()));assert.equal(new Set(ids.map(x=>x.jobId)).size,1);const id=ids[0].jobId;assert.equal(await db.job.count({where:{organizationId:owner.org,kind:"studio-slide-direction"}}),1);assert.equal((await post(plan(await base("Other audience")))).status,429);assert.equal((await get("?jobId="+id,foreign.token)).status,404);
 setClaiming(true);const done=await settle(id,"done");setClaiming(false);assert.equal(done.attempts,1);assert.ok(done.resultJson);assert.equal(calls,1);assert.ok(signalObserved);const state=await(await get("?jobId="+id)).json();assert.equal(state.draft.provenance.execution,"hermetic-mock");assert.equal(state.draft.provenance.usage.promptTokens,800);assert.equal(state.receipt.providerChargeMicroUsd,0);assert.equal(state.draft.rows.map((r:{narration:string})=>r.narration).join(" "),initial.script);assert.equal((await(await post(plan(initial))).json()).cacheHit,true);assert.equal(calls,1);
 const alt={...plan(initial),action:"alternate",previousJobId:id,previousDraftFingerprint:state.draft.draftFingerprint,sceneRef:"s2",lockedSceneRefs:["s1","s3"]};assert.equal((await post({...alt,lockedSceneRefs:["s2"]})).status,409);const nextRes=await post(alt);assert.equal(nextRes.status,202,await nextRes.clone().text());const nextId=(await nextRes.json()).jobId;setClaiming(true);await settle(nextId,"done");setClaiming(false);const next=await(await get("?jobId="+nextId)).json();assert.equal(calls,2);assert.notDeepEqual(next.draft.rows[1],state.draft.rows[1]);for(let i=0;i<state.draft.rows.length;i++)if(i!==1)assert.deepEqual(next.draft.rows[i],state.draft.rows[i]);
 const pending=await(await post(plan(await base("Pending cancellation")))).json();assert.equal((await post({action:"cancel",jobId:pending.jobId},foreign.token)).status,404);assert.equal((await(await post({action:"cancel",jobId:pending.jobId})).json()).status,"cancelled");assert.equal(calls,2);
 const cancellation=await(await post(plan(await base("Running cancellation")))).json();mode="hold";setClaiming(true);for(let i=0;i<100&&calls<3;i++){kickQueue();await new Promise(r=>setTimeout(r,100));}assert.equal(calls,3);await post({action:"cancel",jobId:cancellation.jobId});const stopped=await settle(cancellation.jobId,"cancelled");setClaiming(false);assert.ok(aborted);assert.equal(stopped.resultJson,null);assert.equal(stopped.attempts,1);
 mode="http429";const denied=await(await post(plan(await base("Quota failure")))).json();setClaiming(true);const failed=await settle(denied.jobId,"failed");setClaiming(false);assert.equal(calls,4);assert.equal(failed.attempts,1);assert.equal(failed.resultJson,null);const quotaState=await(await get("?jobId="+denied.jobId)).json();assert.equal(quotaState.failure.code,"http-refusal");assert.equal(quotaState.failure.httpStatus,429);assert.ok(!quotaState.error.includes("PRIVATE"));assert.equal(quotaState.timing.deadlineMs,120000);
 mode="bad";const invalid=await(await post(plan(await base("Invalid evidence")))).json();setClaiming(true);const bad=await settle(invalid.jobId,"failed");setClaiming(false);assert.equal(calls,5);assert.equal(bad.resultJson,null);const badState=await(await get("?jobId="+invalid.jobId)).json();assert.equal(badState.failure.code,"source-validation");assert.ok(!badState.error.includes("Invented evidence"));
 const stale=await(await post(plan(await base("Stale selection")))).json();await db.userSetting.update({where:{userId_key:{userId:owner.id,key:"ai.chat"}},data:{value:JSON.stringify({...providerRow,model:"stale"})}});mode="ok";setClaiming(true);await settle(stale.jobId,"failed");setClaiming(false);assert.equal(calls,5);assert.equal((await get("?jobId="+id)).status,409);await db.userSetting.update({where:{userId_key:{userId:owner.id,key:"ai.chat"}},data:{value:JSON.stringify(providerRow)}});
 const expired=await(await post(plan(await base("Expired lease")))).json(),claim=await claimJob(expired.jobId,"fixture-dead-worker");assert.equal(claim.claimed,true);await db.job.update({where:{id:expired.jobId},data:{leaseExpiresAt:new Date(Date.now()-1000)}});await reapExpiredLeases();const lost=await db.job.findUniqueOrThrow({where:{id:expired.jobId}});assert.equal(lost.status,"failed");assert.equal(lost.attempts,1);assert.equal(lost.resultJson,null);assert.equal(calls,5);
 // No deck was created by any model path. Explicit creator fixture below
 // independently proves a new revision invalidates a queued model request.
 assert.equal(await db.video.count({where:{organizationId:{in:orgs}}}),0);
 await db.rateLimitCounter.deleteMany({where:{key:"slide-model-direction:"+owner.org}});
 const asset=await db.mediaAsset.create({data:{organizationId:owner.org,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/circuit",storageKey:"fictional/"+marker+".png",contentHash:"b".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional metadata fixture",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["circuit","battery","lamp"],faceStatus:"none",safetyFlags:[]})}});
 const catalogBase=await base("Catalog rights fixture");assert.ok(catalogBase.rows.some(r=>r.candidates.some(c=>c.asset.assetId===asset.id)));const catalogPending=await(await post(plan(catalogBase))).json();await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});setClaiming(true);const catalogFailed=await settle(catalogPending.jobId,"failed");setClaiming(false);assert.equal(catalogFailed.resultJson,null);assert.equal(calls,5);
 const {withCtx}=await import("../src/lib/ibismuh/tenant"),{createAuthoredSlides,saveAuthoredSlideRevision}=await import("../src/lib/ibismuh/authored-slides");const revisionBase=await base("Revision authority fixture");const rows=revisionBase.rows.map(r=>({layout:r.layout,headline:r.headline,durationMs:r.durationMs,narration:r.narration,...(r.steps?{steps:r.steps}:{})}));const creator={topic:revisionBase.topic,aspect:revisionBase.aspect,voice:"piper:en_US-joe-medium",rows};const ctx={organizationId:owner.org,userId:owner.id,role:"owner"};const original=await withCtx(ctx,()=>createAuthoredSlides(creator)),fingerprint=JSON.parse(original.authoredSlideDeckJson??"{}").fingerprint;
 const revisionPending=await(await post({...plan(revisionBase),revision:{videoId:original.id,expectedFingerprint:fingerprint}})).json();await withCtx(ctx,()=>saveAuthoredSlideRevision(original,{...creator,topic:creator.topic+" revised",expectedFingerprint:fingerprint}));setClaiming(true);const revFailed=await settle(revisionPending.jobId,"failed");setClaiming(false);assert.equal(revFailed.resultJson,null);assert.equal(calls,5);assert.equal(await db.video.count({where:{organizationId:owner.org}}),2);
 mode="redirect";const redirectPending=await(await post(plan(await base("No redirect")))).json();setClaiming(true);const redirected=await settle(redirectPending.jobId,"failed");setClaiming(false);assert.equal(redirected.resultJson,null);assert.equal(calls,6);assert.equal(redirected.attempts,1);
 await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"approved"}});mode="pause";const during=await(await post(plan(await base("In-flight catalog revocation")))).json();setClaiming(true);for(let i=0;i<100&&!resumePaused;i++){kickQueue();await new Promise(r=>setTimeout(r,100));}assert.ok(resumePaused);assert.equal(calls,7);await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});(resumePaused as ()=>void)();const revokedDuring=await settle(during.jobId,"failed");setClaiming(false);assert.equal(revokedDuring.resultJson,null);assert.equal(revokedDuring.attempts,1);assert.equal((await post(plan(await base("Daily quota fixture")))).status,429);assert.equal(calls,7);
 // Fresh foreign tenant isolates the profile tests from the deliberately
 // exhausted owner daily quota. No real model call; exact same wire schema.
 const foreignBase=await base("CPU profile fixture",foreign.token),oldForeignCap=await(await get("",foreign.token)).json();
 const foreignPlan=(selection:unknown,d:AuthoredSlideDirectionDraft=foreignBase)=>({action:"plan",baseDraft:d,expectedFingerprint:d.draftFingerprint,selection,revision:null,lockedSceneRefs:[]});
 const oldJob=await(await post(foreignPlan(oldForeignCap.selection),foreign.token)).json();
 process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE="999999";
 assert.equal((await(await get("",foreign.token)).json()).available,false);
 process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE="cpu-extended";
 const extendedCap=await(await get("",foreign.token)).json();
 assert.equal(extendedCap.selection.deadlineMs,300000);
 assert.notEqual(extendedCap.selection.configurationFingerprint,oldForeignCap.selection.configurationFingerprint);
 assert.equal((await post(foreignPlan(oldForeignCap.selection),foreign.token)).status,409);
 setClaiming(true);await settle(oldJob.jobId,"failed");setClaiming(false);assert.equal(calls,7);
 assert.equal((await(await get("?jobId="+oldJob.jobId,foreign.token)).json()).failure.code,"stale-input");

 const extendedRequests=await Promise.all(Array.from({length:3},()=>post(foreignPlan(extendedCap.selection),foreign.token)));
 for(const q of extendedRequests)assert.equal(q.status,202);
 const extendedIds=await Promise.all(extendedRequests.map(q=>q.json()));
 assert.equal(new Set(extendedIds.map(x=>x.jobId)).size,1);
 const extended=extendedIds[0];mode="ok";setClaiming(true);await settle(extended.jobId,"done");setClaiming(false);
 const extendedState=await(await get("?jobId="+extended.jobId,foreign.token)).json();
 assert.equal(extendedState.timing.deadlineMs,300000);
 assert.equal(extendedState.draft.provenance.usage.deadlineMs,300000);
 assert.equal(calls,8);

 // Hold a non-cooperative transport across an actual renewable lease tick,
 // then cancel; late release must not publish a result or start another call.
 resumePaused=null;mode="pause";
 const heldBase=await base("CPU lease and cancellation fixture",foreign.token);
 const held=await(await post(foreignPlan(extendedCap.selection,heldBase),foreign.token)).json();
 setClaiming(true);
 for(let i=0;i<100&&!resumePaused;i++){kickQueue();await new Promise(r=>setTimeout(r,100));}
 assert.ok(resumePaused);assert.equal(calls,9);
 const firstLease=await db.job.findUniqueOrThrow({where:{id:held.jobId}});
 await new Promise(r=>setTimeout(r,5500));
 const renewed=await db.job.findUniqueOrThrow({where:{id:held.jobId}});
 assert.ok(renewed.leaseExpiresAt&&firstLease.leaseExpiresAt);
 assert.ok(renewed.leaseExpiresAt.getTime()>firstLease.leaseExpiresAt.getTime(),"actual queue heartbeat extended lease while provider pending");
 const heldState=await(await get("?jobId="+held.jobId,foreign.token)).json();assert.ok(heldState.timing.workerElapsedMs>=5000);
 await post({action:"cancel",jobId:held.jobId},foreign.token);
 const cancelledCpu=await settle(held.jobId,"cancelled");setClaiming(false);
 (resumePaused as ()=>void)();
 await new Promise(r=>setTimeout(r,100));
 const late=await db.job.findUniqueOrThrow({where:{id:held.jobId}});
 assert.equal(late.status,"cancelled");assert.equal(late.resultJson,null);assert.equal(cancelledCpu.attempts,1);assert.equal(calls,9);

 for(const [kind,code,status] of [["http500","http-refusal",500],["length","invalid-response",null]] as const){
   mode=kind;
   const failureBase=await base("CPU "+kind+" fixture",foreign.token),beforeCalls=calls;
   const request=await(await post(foreignPlan(extendedCap.selection,failureBase),foreign.token)).json();
   setClaiming(true);const row=await settle(request.jobId,"failed");setClaiming(false);
   const dto=await(await get("?jobId="+request.jobId,foreign.token)).json();
   assert.equal(dto.failure.code,code);assert.equal(dto.failure.httpStatus,status);
   assert.ok(!dto.error.includes("PRIVATE"));assert.equal(row.resultJson,null);assert.equal(calls,beforeCalls+1);
 }
 // SL02H is opt-in and does not alter the default V1 selection, durable
 // fingerprint, existing result, or exact one-attempt queue authority.
 const priorFull=await(await get("?jobId="+extended.jobId,foreign.token)).json();
 assert.equal((await(await get("",foreign.token)).json()).compactSelection,undefined);
 await db.rateLimitCounter.deleteMany({where:{key:"slide-model-direction:"+foreign.org}});
 process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE="1";
 const opt=await(await get("",foreign.token)).json();assert.deepEqual(opt.selection,extendedCap.selection);
 assert.equal(opt.compactSelection.profile,"compact-v2");assert.equal(opt.compactSelection.deadlineMs,300000);
 assert.notEqual(opt.compactSelection.configurationFingerprint,opt.selection.configurationFingerprint);
 assert.deepEqual((await(await get("?jobId="+extended.jobId,foreign.token)).json()).draft,priorFull.draft);
 assert.equal((await post(foreignPlan({...opt.compactSelection,profile:"unknown"}),foreign.token)).status,409);
 assert.equal((await post({...foreignPlan(opt.compactSelection),action:"alternate",previousJobId:extended.jobId,previousDraftFingerprint:priorFull.draft.draftFingerprint,sceneRef:"s1"},foreign.token)).status,409);
 const compactBefore=calls;
 const compactRequests=await Promise.all(Array.from({length:3},()=>post(foreignPlan(opt.compactSelection),foreign.token)));
 for(const p of compactRequests)assert.equal(p.status,202,await p.clone().text());
 const cr=await Promise.all(compactRequests.map(p=>p.json()));assert.equal(new Set(cr.map(v=>v.jobId)).size,1);
 assert.notEqual(cr[0].jobId,extended.jobId);assert.ok(cr[0].compactRequestFingerprint);
 mode="ok";setClaiming(true);const compactRow=await settle(cr[0].jobId,"done");setClaiming(false);assert.equal(compactRow.attempts,1);assert.equal(calls,compactBefore+1);
 const compactState=await(await get("?jobId="+cr[0].jobId,foreign.token)).json(),compactReceipt=compactState.receipt.compactEvidence;
 assert.equal(compactState.model.profile,"compact-v2");assert.equal(compactState.draft.provenance.execution,"hermetic-mock");assert.equal(compactState.draft.reviewStatus,"unreviewed");
 assert.equal(compactReceipt.rawResponseFingerprint,sha256Hex(lastCompactRaw??"missing"));
 assert.equal(compactState.receipt.wireRequestFingerprint,sha256Hex(lastCompactWire??"missing"));
 assert.equal(compactReceipt.expandedResponseFingerprint,compactState.draft.provenance.resultFingerprint);
 assert.equal(compactReceipt.compactRequestFingerprint,compactState.compactRequestFingerprint);
 assert.equal(compactReceipt.fullRequestFingerprint,compactState.requestFingerprint);
 assert.equal(compactReceipt.draftFingerprint,compactState.draft.draftFingerprint);
 const fullWire=fullWireBytes.get(foreignBase.draftFingerprint),compactWire=Buffer.byteLength(lastCompactWire??"");
 assert.ok(fullWire&&compactWire>0&&compactWire<fullWire,"compact exact wire payload is smaller for the same fixture base");
 console.log(JSON.stringify({scope:"Same verified fictional base, exact serialized HTTP request bodies (not latency/token evidence)",fullV1Bytes:fullWire,compactV2Bytes:compactWire}));
 const {receiptFingerprint,...compactBody}=compactReceipt;assert.equal(receiptFingerprint,sha256Hex(canonicalStringify(compactBody)));
 assert.deepEqual(compactState.draft.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]),foreignBase.rows.map(r=>[r.narration,r.durationMs]));
 const cached=await(await post(foreignPlan(opt.compactSelection),foreign.token)).json();assert.equal(cached.cacheHit,true);assert.equal(cached.jobId,cr[0].jobId);assert.equal(calls,compactBefore+1);
 assert.equal((await get("?jobId="+cr[0].jobId,owner.token)).status,404);
 // A truncation must not yield a result or retry/fallback.
 mode="length";const truncated=await(await post(foreignPlan(opt.compactSelection,await base("Compact truncated",foreign.token)),foreign.token)).json();
 setClaiming(true);const refusedCompact=await settle(truncated.jobId,"failed");setClaiming(false);assert.equal(refusedCompact.attempts,1);assert.equal(refusedCompact.resultJson,null);assert.equal(calls,compactBefore+2);
 assert.equal((await(await get("?jobId="+truncated.jobId,foreign.token)).json()).failure.code,"invalid-response");
 mode="overcap";const exceeded=await(await post(foreignPlan(opt.compactSelection,await base("Compact output cap",foreign.token)),foreign.token)).json();
 setClaiming(true);const rejectedCap=await settle(exceeded.jobId,"failed");setClaiming(false);assert.equal(rejectedCap.attempts,1);assert.equal(rejectedCap.resultJson,null);assert.equal(calls,compactBefore+3);
 assert.equal((await(await get("?jobId="+exceeded.jobId,foreign.token)).json()).failure.code,"invalid-response");
 delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE;
 assert.deepEqual((await(await get("",foreign.token)).json()).selection,extendedCap.selection);assert.equal((await post(foreignPlan(opt.compactSelection),foreign.token)).status,503);
 assert.deepEqual((await(await get("?jobId="+extended.jobId,foreign.token)).json()).draft,priorFull.draft);assert.equal(calls,compactBefore+3);
 delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE;
 assert.equal((await(await get("",foreign.token)).json()).selection.configurationFingerprint,oldForeignCap.selection.configurationFingerprint);
 assert.equal((await get("?jobId="+extended.jobId,foreign.token)).status,409);
 assert.equal(await db.usageRecord.count({where:{organizationId:{in:orgs}}}),0);assert.equal(networkCalls,0);console.log("SL02B REAL durable queue + HERMETIC transport PASS: exact model/owner/source/cache, duplicate admission, org backpressure, prior peers/locks, pending+running cancel abort, 429/no retry, forged output, stale selection, expired one-attempt lease, revoked catalog and historical revision pre-dispatch refusal, redirect refusal, in-flight catalog revocation blocks publication, daily cap, CPU profile fingerprint + duplicate admission + renewable lease/late cancellation + HTTP500/length refusal, 11 historical V1 + 3 compact-v2 stub invocations, opt-in/dedupe/receipt/truncation/overcap/no alternate, zero network/media/spend");
}finally{setClaiming(false);__installTestTransport(null);globalThis.fetch=originalFetch;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
