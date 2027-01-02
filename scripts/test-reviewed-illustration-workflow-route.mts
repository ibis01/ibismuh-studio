// Actual authenticated workflow API, isolated SQLite, signed hermetic source
// evidence replay; reuse existing original typed art fixture. No provider,
// storage writes, board persisted, or render enqueued.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {fixtures} from "./fixtures/authored-whiteboard-vector-fixtures.mts";
import {compactFixture} from "./fixtures/compact-whiteboard-fixtures.mts";
import {makeTopicSnapshot,compileTopicEvidence} from "../src/lib/ibismuh/topic-evidence";
import {completedEvidenceSpans} from "../src/lib/ibismuh/topic-evidence-contract";
import {sha256Hex} from "../src/lib/ibismuh/canonical";
const mark="art-route-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI only");
assert.ok(process.env.DATABASE_URL?.startsWith("file:")&&process.env.WB_REVIEWED_PREVIEW_OUTPUT,"Run through isolated gate wrapper");
Object.assign(process.env,{IBISMUH_STUDIO_AUTH_SECRET:secret,IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none"});

process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS="1";
process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST="127.0.0.1";

const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {POST:createVideo}=await import("../src/app/api/videos/route");
const {POST:workflow}=await import("../src/app/api/videos/[id]/whiteboard/workflow/route");
const {GET:readBoard}=await import("../src/app/api/videos/[id]/whiteboard/route");
const {POST:renderWhiteboard}=await import("../src/app/api/videos/[id]/whiteboard/render/route");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {setClaiming,resolveNoClaim}=await import("../src/lib/ibismuh/queue");
const orgs:string[]=[],users:string[]=[];
async function actor(suffix:string,role="owner",orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});
 if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fixture actor",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const session=await db.session.create({data:{userId:user.id,organizationId:org.id,expiresAt:new Date(Date.now()+3600000)}});
 return {organizationId:org.id,userId:user.id,cookie:await createSignedToken("session",3600,secret,{uid:user.id,jti:session.id})};
}
const owner=await actor("-owner"),foreign=await actor("-foreign"),peer=await actor("-peer","editor",owner.organizationId),viewer=await actor("-viewer","viewer",owner.organizationId);
const request=(body:unknown,cookie=owner.cookie,path="/api/videos",method="POST")=>new NextRequest("http://localhost"+path,{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body)})});
const data=async(r:Response,status=200)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error("No network transport permitted by fixture");};
setClaiming(false);
try {
 const f=fixtures[0],claims=[
  "Plants use sunlight for energy, absorb water through roots and take in carbon dioxide through leaves.",
  "A chloroplast converts light energy into carbohydrates, and oxygen is released during photosynthesis.",
  "Plant leaves contain cells where the process of photosynthesis can capture energy.",
  "Water and carbon dioxide are materials used in the oxygen producing process.",
  "Stored carbohydrates are a form of chemical energy that an organism can use.",
  "Plants use captured sunlight for energy rather than making energy from nothing.",
  "The process releases oxygen and produces small carbohydrate molecules.",
  "Other organisms can obtain chemical energy by consuming plants and their products."
 ];
 const snap=makeTopicSnapshot(f.topic,Buffer.from(JSON.stringify({query:{pages:[{ns:0,pageid:12,title:f.topic,revisions:[{revid:65,timestamp:"2027-01-02T00:00:00Z"}],extract:f.excerpt}]}})),owner,secret,new Date("2027-01-02T00:00:00Z"));
 const spans=completedEvidenceSpans(snap.sources[0].excerpt);
 const review=compileTopicEvidence({topic:f.topic,snapshot:snap,reviewed:true,claims:claims.map((text,i)=>({sourceId:snap.sources[0].id,start:spans[i%3].start,end:spans[i%3].end,text}))},owner,secret);
 const created=await data(await createVideo(request({topic:f.topic,niche:"Education",format:"story",renderMode:"whiteboard",lane:"whiteboard",reviewedEvidence:review})));
 const id=created.video.id,ctx={params:Promise.resolve({id})},base="/api/videos/"+id+"/whiteboard",wfPath=base+"/workflow";
 const wf=()=>db.whiteboardWorkflow.findUniqueOrThrow({where:{videoId:id},include:{stages:true}});
 const stored=await wf(),script=stored.stages.find(x=>x.stageId==="script");assert.ok(script);
 const source=script.outputArtifacts as Record<string,string>;
 const support=(i:number,text:string)=>{const c=review.claims[i],start=c.text.indexOf(text);assert.ok(start>=0,text);return {claimId:c.id,start,end:start+text.length,text};};
 const scope={kind:"preview" as const,startIndex:1,count:2};
 const raw={version:"reviewed-illustration-director/v1",sourceBindingHash:source.reviewedBindingHash,scope,groups:[{beats:f.parts.map((p,i)=>({claimId:review.claims[i].id,narrationHash:sha256Hex(review.claims[i].text),part:{partId:"part-"+(i+1),subject:p.subject,action:p.action,support:support(i,p.phrase),definition:p.definition},labels:p.labels.map(([text,x,y],j)=>({id:"label-"+j,support:support(i,text),x,y,size:38})),...(i?{relation:{fromAnchor:"leaf-detail",toAnchor:"inset-port",connectorNodeId:"magnify",meaning:"magnification",support:support(i,"chloroplast")}}:{})}))}]};
 const call=(proposal:unknown=raw,requestedScope:unknown=scope,cookie=owner.cookie)=>workflow(request({action:"preview-authored-illustration",proposal,scope:requestedScope},cookie,wfPath),ctx);
 await data(await call(),409); // automatic workflow cannot claim creator visual review
 await data(await workflow(request({action:"set-mode",mode:"guided"},owner.cookie,wfPath),ctx));
 await data(await call(),409); // upstream approvals missing
 for(const stage of ["brief","script","storyboard"])await data(await workflow(request({action:"approve",stage},owner.cookie,wfPath),ctx));
 const before=await wf(),videoBefore=await db.video.findUniqueOrThrow({where:{id}});
 const accepted=await data(await call());
 assert.equal(accepted.semanticPreview.approvalState,"unapproved-native-preview");assert.equal(accepted.semanticPreview.renderAuthority,false);assert.equal(accepted.semanticPreview.pacingBlocked,true);assert.ok(accepted.semanticPreview.estimates.some((e:{withinPacingBudget:boolean})=>!e.withinPacingBudget));
 assert.deepEqual(accepted.semanticPreview.project.scenes.map((s:{id:string;narration:string})=>[s.id,s.narration]),claims.slice(0,2).map((text,i)=>["scene-"+(i+1),text]));
 assert.equal(accepted.semanticPreview.assets.length,2);assert.ok(accepted.semanticPreview.assets.every((a:{svg:string})=>a.svg.includes("<path")));
 // Real selected Settings + budgeted adapter with existing process-only
 // transport seam. No external calls or injected provider argument.
 const local={provider:"ollama",model:"fixture-local-model",baseUrl:"http://127.0.0.1:11434/v1"};
 await db.userSetting.createMany({data:[{userId:owner.userId,key:"ai.chat",value:JSON.stringify(local)},{userId:owner.userId,key:"aiLlmPerMin",value:"600"}]});
 const compact=compactFixture(0,claims);
 let calls=0,mode="ok",single=false;
 __installTestTransport(async(url,init)=>{
   calls++;
   assert.equal(String(url),"http://127.0.0.1:11434/v1/chat/completions");
   assert.equal(new Headers(init?.headers as HeadersInit).has("authorization"),false);
   const body=JSON.parse(String(init?.body));assert.equal(body.model,local.model);assert.ok(body.messages[1].content.includes("<untrusted-data>"));assert.ok(body.messages[1].content.includes(review.claims[0].text));assert.ok(!body.messages[1].content.includes(review.claims[0].id));assert.equal(body.max_tokens,single?768:1536);assert.equal(body.response_format,undefined);if(single)assert.ok(!body.messages[1].content.includes(review.claims[1].text));
   if(mode==="redirect")return new Response(null,{status:307,headers:{location:"https://never.example.invalid/v1/chat/completions"}});
   const compactBody=JSON.stringify(single?{v:2,groups:[[compact.groups[0][0]]]}:compact);
   const content=mode==="ok"||mode==="length"||mode==="overbudget"?compactBody:mode==="partial"?compactBody.slice(0,-2):"{}";
   return new Response(JSON.stringify({choices:[{finish_reason:mode==="length"?"length":"stop",message:mode==="reasoning"?{reasoning_content:compactBody}:{content}}],...(mode==="overbudget"?{usage:{prompt_tokens:400,completion_tokens:1537}}:{})}),{headers:{"content-type":"application/json"}});
 });
 const generate=(cookie=owner.cookie)=>workflow(request({action:"generate-illustration-preview",scope},cookie,wfPath),ctx);
 const generated=await data(await generate());assert.equal(generated.semanticPreview.receipt.wireEncoding,"compact-illustration/v2");assert.equal(generated.semanticPreview.approvalState,"unapproved-native-preview");assert.equal(generated.semanticPreview.renderAuthority,false);assert.deepEqual(generated.semanticPreview.project.scenes.map((s:{narration:string})=>s.narration),claims.slice(0,2));assert.equal(calls,1);
 const validate=(cookie=owner.cookie,previewContext=generated.semanticPreview.previewContext)=>workflow(request({action:"validate-illustration-preview",scope,previewContext},cookie,wfPath),ctx);
 assert.equal((await data(await validate())).valid,true);
 await data(await validate(foreign.cookie),404);await data(await validate(peer.cookie),409);await data(await validate(viewer.cookie),403);
 await data(await validate(owner.cookie,"0".repeat(64)),409);
 const anotherSession=await db.session.create({data:{userId:owner.userId,organizationId:owner.organizationId,expiresAt:new Date(Date.now()+3600000)}});
 const anotherCookie=await createSignedToken("session",3600,secret,{uid:owner.userId,jti:anotherSession.id});
 await data(await validate(anotherCookie),409);
 assert.equal(calls,1);

 await data(await generate(foreign.cookie),404);await data(await generate(peer.cookie),409);await data(await generate(viewer.cookie),403);assert.equal(calls,1);
 single=true;const one=await data(await workflow(request({action:"generate-illustration-preview",scope:{kind:"preview",startIndex:1,count:1}},owner.cookie,wfPath),ctx));
 assert.equal(one.semanticPreview.project.scenes.length,1);assert.equal(one.semanticPreview.project.scenes[0].narration,claims[0]);assert.equal(calls,2);single=false;
 const {llmChat}=await import("../src/lib/ibismuh/llm");await assert.rejects(()=>llmChat({messages:[]},{localPreviewOutputTokens:768}),/Invalid local preview token budget/);assert.equal(calls,2);
 mode="bad";await data(await generate(),422);assert.equal(calls,3);
 mode="partial";await data(await generate(),422);assert.equal(calls,4);
 mode="length";await data(await generate(),422);assert.equal(calls,5);
 mode="reasoning";await data(await generate(),422);assert.equal(calls,6);
 mode="overbudget";await data(await generate(),422);assert.equal(calls,7);
 mode="redirect";await data(await generate(),422);assert.equal(calls,8);
 await db.userSetting.update({where:{userId_key:{userId:owner.userId,key:"ai.chat"}},data:{value:JSON.stringify({...local,baseUrl:"https://never.example.invalid/v1"})}});
 await data(await generate(),422);assert.equal(calls,8);
 await db.userSetting.update({where:{userId_key:{userId:owner.userId,key:"ai.chat"}},data:{value:JSON.stringify({...local,model:"qwen3:cloud"})}});
 await data(await generate(),422);assert.equal(calls,8);
 await db.userSetting.update({where:{userId_key:{userId:owner.userId,key:"ai.chat"}},data:{value:JSON.stringify({...local,provider:"openai"})}});
 await data(await generate(),422);assert.equal(calls,8);
 // Rotate actual persisted Settings after the second exact selection read
 // returns the old bytes but before gated dispatch. Local admitDispatch
 // itself returns immediately, so instrument the DB read only in this
 // isolated fixture to deterministically exercise the callback recheck.
 await db.userSetting.update({where:{userId_key:{userId:owner.userId,key:"ai.chat"}},data:{value:JSON.stringify(local)}});
 const {rawDatabase}=await import("../src/lib/ibismuh/raw-db/system");
 const delegate=rawDatabase.userSetting,originalFindMany=delegate.findMany;
 let localReads=0,rotated=false;
 Object.defineProperty(delegate,"findMany",{configurable:true,writable:true,value:async(...args:Parameters<typeof originalFindMany>)=>{
   const rows=await originalFindMany.apply(delegate,args);
   if(args[0]?.where?.userId===owner.userId&&JSON.stringify(args[0]?.where?.key).includes("ai.chat")){
     localReads++;
     if(localReads===2){
       await db.userSetting.update({where:{userId_key:{userId:owner.userId,key:"ai.chat"}},data:{value:JSON.stringify({...local,baseUrl:"http://127.0.0.1:11435/v1"})}});
       rotated=true;
     }
   }
   return rows;
 }});
 try{await data(await generate(),422);assert.ok(rotated&&localReads>=3);assert.equal(calls,8);}
 finally{Object.defineProperty(delegate,"findMany",{configurable:true,writable:true,value:originalFindMany});}
 __installTestTransport(null);
 const same=await data(await call());assert.equal(same.semanticPreview.previewFingerprint,accepted.semanticPreview.previewFingerprint);
 await data(await call(raw,scope,foreign.cookie),404);await data(await call(raw,scope,peer.cookie),409);await data(await call(raw,scope,viewer.cookie),403);
 const bad=structuredClone(raw);bad.groups[0].beats.reverse();await data(await call(bad),422);
 const forged=structuredClone(raw);forged.groups[0].beats[0].part.support.text="unreviewed";await data(await call(forged),422);
 const disconnected=structuredClone(raw);const relation=disconnected.groups[0].beats[1].relation;assert.ok(relation);relation.toAnchor="missing-port";await data(await call(disconnected),422);
 const foreignSource=structuredClone(raw);foreignSource.sourceBindingHash="0".repeat(64);await data(await call(foreignSource),422);
 await data(await call({...raw,scope:{kind:"full"}},{kind:"full"}),422);
 await data(await workflow(request({action:"preview-authored-illustration",proposal:raw,scope,extraArtifacts:{approval:"forged"}},owner.cookie,wfPath),ctx),400);
 await db.video.update({where:{id},data:{script:"Changed narration."}});await data(await call(),409);await data(await validate(),409);await db.video.update({where:{id},data:{script:videoBefore.script}});
 const after=await wf();assert.equal(after.stateVersion,before.stateVersion);assert.deepEqual(after.stages,before.stages);
 assert.equal((await db.video.findUniqueOrThrow({where:{id}})).whiteboardProject,null);
 assert.equal(await db.whiteboardAssetUpload.count({where:{videoId:id}}),0);assert.equal(await db.job.count({where:{organizationId:owner.organizationId}}),0);
 const ordinary=await data(await readBoard(request(null,owner.cookie,base,"GET"),ctx));assert.equal(ordinary.project,null);
 await data(await renderWhiteboard(request({},owner.cookie,base+"/render"),ctx),409);
 assert.equal(await db.job.count({where:{organizationId:owner.organizationId}}),0);
 // Expose only for local browser frame inspection of actual route output.
 const fs=await import("node:fs");if(process.env.WB_REVIEWED_PREVIEW_OUTPUT)fs.writeFileSync(process.env.WB_REVIEWED_PREVIEW_OUTPUT,JSON.stringify(accepted.semanticPreview));
 if(process.env.WB_REVIEWED_PREVIEW_OUTPUT)fs.writeFileSync(process.env.WB_REVIEWED_PREVIEW_OUTPUT+".api",JSON.stringify(generated));
 console.log("PASS actual authenticated V1/compact V2 preview route: exact source and deterministic native receipts; scoped 768/1536 local caps; partial, truncated, stale, forged, foreign, redirect and provider refusals; guided gate; no board/assets/job or render authority.");
} finally {__installTestTransport(null);globalThis.fetch=oldFetch;setClaiming(!resolveNoClaim());for(const org of orgs)await db.organization.delete({where:{id:org}}).catch(()=>null);for(const id of users)await db.user.delete({where:{id}}).catch(()=>null);await db.$disconnect();}
