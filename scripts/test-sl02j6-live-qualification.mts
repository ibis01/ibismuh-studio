// Real authenticated route, signed explicit live-contract consent, durable
// worker and official SDK intercepted with fictional transport ONLY.
import assert from "node:assert/strict";
import {generateKeyPairSync,randomBytes,sign} from "node:crypto";
import {readFile} from "node:fs/promises";
import {NextRequest} from "next/server";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import type {GroqOperatorReview} from "../src/lib/ibismuh/providers/groq-director-operator-authority";
const mode=process.argv[2]??"success";assert.ok(["success","rotate","revoked","other-active","429","cancel-running","source","old-grant","browser","lost-consume-proof","inflight-rotate"].includes(mode));
Object.assign(process.env,{NODE_ENV:"test",IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_LEASE_TTL_MS:"15000"});
const {nativeGroqFixtureDatasourceAllowed}=await import("../src/lib/ibismuh/authored-slide-groq-native-fixture");assert.ok(nativeGroqFixtureDatasourceAllowed());
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma(),{withCtx,createSessionRecord,createSessionToken}=await import("../src/lib/ibismuh/tenant"),{upsertProviderCredential}=await import("../src/lib/ibismuh/settings");
const {createGroqDirectorOperatorAuthority,LIVE_GROQ_CONFIRMATION}=await import("../src/lib/ibismuh/providers/groq-director-operator-authority");
const {configuredGroqLiveRuntime,__installGroqLiveContractFixture}=await import("../src/lib/ibismuh/providers/groq-director-live-runtime");
const {buildGroqOfflineFixture,GROQ_OFFLINE_POLICY:p}=await import("../src/lib/ibismuh/authored-slide-groq-offline"),{__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {signToken}=await import("../src/lib/ibismuh/auth-token"),{POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route"),{GET:get,POST:post}=await import("../src/app/api/videos/authored-slides/direction/model/route"),{GET:reviewGet,POST:reviewPost}=await import("../src/app/api/videos/authored-slides/direction/groq-qualification/route");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers"),{initQueue,setClaiming,kickQueue}=await import("../src/lib/ibismuh/queue");
assert.equal(await db.user.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.job.count(),0);
const fixture=await readFile("validation/sl02c/edu-03-fixture.json","utf8"),wire=buildGroqOfflineFixture(fixture),hash=(x:unknown)=>sha256Hex(canonicalStringify(x)),operator=generateKeyPairSync("ed25519"),server=generateKeyPairSync("ed25519"),version="sl02j3-one-free-operation-v1",keys={reviewPublicKey:operator.publicKey,serverSigningKey:server.privateKey,identityKey:randomBytes(32)};
const service=createGroqDirectorOperatorAuthority(keys,fixture,"live-fixture"),old=createGroqDirectorOperatorAuthority(keys,fixture);
assert.equal(configuredGroqLiveRuntime(),null);assert.throws(()=>createGroqDirectorOperatorAuthority(keys,fixture,"live"),/cannot use a test transport/);
// Explicitly model a production process without trust config. Never read
// deployment values or any real credential. Environment is this test only.
delete process.env.IBISMUH_STUDIO_GROQ_REVIEW_PUBLIC_KEY_B64;delete process.env.IBISMUH_STUDIO_GROQ_SERVER_SIGNING_KEY_B64;delete process.env.IBISMUH_STUDIO_GROQ_IDENTITY_KEY_HEX;
process.env.NODE_ENV="production";try{assert.equal(configuredGroqLiveRuntime(),null);assert.throws(()=>__installGroqLiveContractFixture({mode:"live-fixture",authority:service,fixtureText:fixture}),/Isolated/);}finally{process.env.NODE_ENV="test";}
const org=await db.organization.create({data:{name:"Fictional",slug:"sl02j6-live-contract"}});
async function actor(name:string,organizationId:string,role:string){
 const user=await db.user.create({data:{name:"Fictional",email:name+"@sl02j5.fixture.test",passwordHash:"fixture"}});await db.membership.create({data:{organizationId,userId:user.id,role}});
 const row=await db.apiToken.create({data:{userId:user.id,organizationId,jti:"fixture-"+name,name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}}),secret=process.env.IBISMUH_STUDIO_AUTH_SECRET;assert.ok(secret);const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:row.jti,uid:user.id},secret);
 return {user,token,req:(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})})};
}
const owner=await actor("owner",org.id,"owner"),editor=await actor("editor",org.id,"editor"),admin=await actor("admin",org.id,"admin"),foreignOrg=await db.organization.create({data:{name:"Fictional other",slug:"sl02j6-other"}}),foreign=await actor("foreign",foreignOrg.id,"owner");
const scope=<T,>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:owner.user.id,role:"owner"},f);
await upsertProviderCredential(owner.user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});
const path="/api/videos/authored-slides/direction/model",reviewPath="/api/videos/authored-slides/direction/groq-qualification";
let ui: {base:string;chrome:string;sessionToken:string;stop:()=>void}|undefined;
if(mode==="browser"){
 // The browser uses the real revocable session for this exact fixture actor.
 // API/worker qualification calls retain their separate synthetic Bearer token.
 const session=await createSessionRecord({userId:owner.user.id,organizationId:org.id,userAgent:"Fictional native qualification browser"});
 const sessionToken=await createSessionToken(owner.user.id,session.id);assert.ok(sessionToken);
 const {SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
 const {spawn}=await import("node:child_process"),{createServer}=await import("node:net"),{request}=await import("node:http"),{chromium}=await import("playwright");
 const chrome=process.env.SL02J5_CHROMIUM??chromium.executablePath();assert.ok(chrome);
 const port=await new Promise<number>(resolve=>{const s=createServer();s.listen(0,"127.0.0.1",()=>{const a=s.address();assert.ok(typeof a==="object"&&a);s.close(()=>resolve(a.port));});});
 const base="http://127.0.0.1:"+port;
 // Use the same ordinary Next dev mode as the accepted E2E harness, not an
 // alternate renderer or test route. Prewarm before signing a short grant.
 const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_EMAIL_MODE:"console"},stdio:["ignore","pipe","pipe"]});
 const {createWriteStream}=await import("node:fs"),log=createWriteStream("/tmp/sl02j6-ui-"+port+".log",{flags:"wx",mode:0o600});
 server.stdout.pipe(log,{end:false});server.stderr.pipe(log,{end:false});server.once("exit",()=>log.end());
 const stop=()=>{server.kill("SIGTERM");};
 try{
  const until=Date.now()+240000;
  for(const target of ["/","/api/auth/status"]){
   let ready=false;while(Date.now()<until&&!ready){
    if(server.exitCode!==null)throw Error("Isolated UI server exited; see fixture log");
    ready=await new Promise<boolean>(resolve=>{const r=request(base+target,{headers:{cookie:SESSION_COOKIE+"="+sessionToken}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode===200));});r.on("error",()=>resolve(false));r.setTimeout(120000,()=>r.destroy());r.end();});
    if(!ready)await new Promise(r=>setTimeout(r,500));
   }assert.ok(ready,"Isolated UI server did not become ready: "+target+"; fixture log /tmp/sl02j6-ui-"+port+".log");
  }ui={base,chrome,sessionToken,stop};
 }catch(e){stop();throw e;}
}

const saved=globalThis.fetch;let calls=0,external=0,grantId="",late:((r:Response)=>void)|undefined;globalThis.fetch=async()=>{external++;throw Error("Forbidden actual external fetch");};
const {rows,...source}=wire.request.input,reply={rows:rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),evidenceQuote:r.narration,arc:r.role==="opening"?"hook":r.role==="closing"?"reflection":"explanation",objective:"Present the supplied idea",visualBrief:"Use a simple factual composition",motionSuggestion:"Restrained motion",visualTreatment:r.steps?"ordered-steps":"text",pacingRationale:"Leave time for supplied narration",musicRationale:"Keep music off",candidateAssetIds:[]}))};if(mode==="source")reply.rows[0].headline="Invented fact";
const envelope={model:p.model,choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}],usage:{prompt_tokens:1386,completion_tokens:1506,total_tokens:2892}};
__installTestTransport(async(url,opts)=>{calls++;assert.equal(String(url),"https://api.groq.com/openai/v1/chat/completions");assert.equal(opts?.body,wire.canonical);assert.equal(new Headers(opts?.headers as HeadersInit).get("authorization"),"Bearer fictional-groq-sdk-fixture");assert.equal(new Headers(opts?.headers as HeadersInit).get("x-stainless-retry-count"),"0");assert.equal((await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grantId}})).phase,"consumed");assert.equal((await db.providerSpendRetention.findUniqueOrThrow({where:{id:grantId}})).state,"uncertain");if(mode==="429")return new Response(null,{status:429});if(mode==="cancel-running"||mode==="inflight-rotate")return new Promise<Response>(resolve=>{late=resolve;});return Response.json(envelope);});
try{
 assert.equal((await(await reviewGet(owner.req(reviewPath))).json()).available,false);assert.equal((await reviewPost(owner.req(reviewPath,{}))).status,409);
 const drafted=await direct(owner.req(path.replace(/\/model$/,""),{action:"direct",...source,script:rows.map(r=>r.narration).join(" ")}));assert.equal(drafted.status,200);const {draft}=await drafted.json();
 const driver=mode==="lost-consume-proof"?{...service,consumeNativeJob:async(...args:Parameters<typeof service.consumeNativeJob>)=>{await service.consumeNativeJob(...args);service.discardNativeRead(args[0]);throw Error("Synthetic lost process-local proof after durable commit");}}:service;
 __installGroqLiveContractFixture({mode:"live-fixture",authority:driver,fixtureText:fixture});
 for(const actor of [editor,admin]){
  assert.equal((await reviewGet(actor.req(reviewPath))).status,403);assert.equal((await reviewPost(actor.req(reviewPath,{}))).status,403);
  const ordinary=(await(await get(actor.req(path))).json()).groq;assert.equal(ordinary.available,false);assert.equal(ordinary.operatorQualificationAvailable,false);assert.equal(ordinary.nativeQualification,undefined);assert.equal((await get(actor.req(path+"?qualification=1"))).status,403);assert.equal((await get(actor.req(path+"?recent=1&qualification=1"))).status,403);
 }
 const normalOwner=(await(await get(owner.req(path))).json()).groq;assert.equal(normalOwner.available,false);assert.equal(normalOwner.operatorQualificationAvailable,true);assert.equal(normalOwner.nativeQualification,undefined);assert.equal((await reviewGet(foreign.req(reviewPath))).status,409);
 if(mode==="browser"){
  assert.ok(ui);const {runJ6NonOwnerBrowser}=await import("./sl02j6-native-browser-qualification.mts");
  for(const actor of [editor,admin]){
   const session=await createSessionRecord({userId:actor.user.id,organizationId:org.id,userAgent:"Fictional non-owner ordinary Director"}),sessionToken=await createSessionToken(actor.user.id,session.id);assert.ok(sessionToken);
   await runJ6NonOwnerBrowser({base:ui.base,chrome:ui.chrome,sessionToken,request:wire.request,handle:async(url,method,body)=>{
    const r=new NextRequest("http://localhost"+url,{method,headers:{authorization:"Bearer "+actor.token,"content-type":"application/json"},...(body===null?{}:{body})});
    if(url.startsWith(reviewPath))return method==="GET"?reviewGet(r):reviewPost(r);if(url.startsWith(path))return method==="GET"?get(r):post(r);return direct(r);
   }});
  }
  assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.job.count(),0);assert.equal(calls,0);
 }
 const ctx=await scope(()=>service.reviewContext()),now=Date.now(),body:GroqOperatorReview={policy:version,accountRef:hash("fictional account"),projectRef:hash("fictional project"),actorRef:ctx.actorRef,tenantRef:ctx.tenantRef,credentialRevisionRef:ctx.credentialRevisionRef,historyDigest:ctx.historyDigest,fixtureDigest:ctx.fixtureDigest,wireDigest:ctx.wireDigest,model:ctx.model,endpoint:ctx.endpoint,plan:"free",billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,modelEnabled:true,providerQuota:"UNKNOWN_PROVIDER_ENFORCED",reviewReceiptDigest:hash("fixture review"),consoleEvidenceDigest:hash("fixture console"),promptBoundEvidenceDigest:hash("fixture bound"),promptTokenCeiling:4096,reviewedAtMs:now,expiresAtMs:now+240000};
 const signed={body,signature:sign(null,Buffer.from(canonicalStringify([version,"operator-console-review",body])),operator.privateKey).toString("hex")};
 const input={review:signed,baseDraft:draft,expectedFingerprint:draft.draftFingerprint};
 for(const bad of [{...body,plan:"paid"},{...body,credentialRevisionRef:"0".repeat(64)},{...body,expiresAtMs:now-1}]){
  const badSigned={body:bad,signature:sign(null,Buffer.from(canonicalStringify([version,"operator-console-review",bad])),operator.privateKey).toString("hex")};
  assert.equal((await reviewPost(owner.req(reviewPath,{action:"inspect",...input,review:badSigned}))).status,409);
 }

 assert.equal((await reviewPost(owner.req(reviewPath,{action:"inspect",...input,review:{...signed,signature:"0".repeat(128)}}))).status,409);
 assert.equal((await reviewPost(owner.req(reviewPath,{action:"inspect",...input}))).status,200);
 assert.equal((await reviewPost(owner.req(reviewPath,{action:"issue",...input,confirmation:{reviewDigest:hash(signed),action:"ONE_FREE_REQUEST_QUOTA_UNKNOWN"}}))).status,400);
 assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.job.count(),0);
 if(mode==="browser"){
  assert.ok(ui);registerDefaultHandlers();initQueue("worker");setClaiming(true);const timer=setInterval(kickQueue,250);
  try{
   const {runJ6NativeBrowser}=await import("./sl02j6-native-browser-qualification.mts");
   const jobId=await runJ6NativeBrowser({base:ui.base,chrome:ui.chrome,sessionToken:ui.sessionToken,request:wire.request,signedReview:signed,handle:async(url,method,body)=>{
    const r=new NextRequest("http://localhost"+url,{method,headers:{authorization:"Bearer "+owner.token,"content-type":"application/json"},...(body===null?{}:{body})});
    if(url.startsWith(reviewPath))return method==="GET"?reviewGet(r):reviewPost(r);
    if(url.startsWith(path))return method==="GET"?get(r):post(r);
    return direct(r);
   },onConsent:async()=>{const grant=await db.groqDirectorGrant.findFirstOrThrow();grantId=grant.id;assert.equal(grant.phase,"reviewed");assert.equal(await db.job.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(calls,0);}});
   const job=await db.job.findUniqueOrThrow({where:{id:jobId}});assert.equal(job.attempts,1);assert.equal(job.status,"done");assert.equal(calls,1);assert.equal((await db.providerSpendRetention.findUniqueOrThrow({where:{id:grantId}})).state,"uncertain");
  }finally{clearInterval(timer);setClaiming(false);}
 }else if(mode==="old-grant"){
  const c=await scope(()=>old.captureOwnerConsent(signed,{reviewDigest:hash(signed),action:"ONE_FREE_REQUEST_QUOTA_UNKNOWN"}));await scope(()=>old.issue(signed,c));assert.equal((await(await get(owner.req(path+"?qualification=1"))).json()).groq.nativeQualification,undefined);assert.equal(calls,0);
 }else{
  const issued=await reviewPost(owner.req(reviewPath,{action:"issue",...input,confirmation:{reviewDigest:hash(signed),action:LIVE_GROQ_CONFIRMATION}}));assert.equal(issued.status,201,await issued.clone().text());grantId=(await issued.json()).id;
  assert.equal(await db.job.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(calls,0);
  assert.equal((await(await get(owner.req(path))).json()).groq.nativeQualification,undefined);const selection=(await(await get(owner.req(path+"?qualification=1"))).json()).groq.nativeQualification.selection;assert.equal(selection.profile,"groq-native-live-qualification-v1");
  registerDefaultHandlers();initQueue("worker");setClaiming(false);
  const admitted=await post(owner.req(path,{action:"plan",baseDraft:draft,expectedFingerprint:draft.draftFingerprint,selection,revision:null,lockedSceneRefs:[]}));assert.equal(admitted.status,202,await admitted.clone().text());const {jobId}=await admitted.json();
  const stored=await db.job.findUniqueOrThrow({where:{id:jobId}});assert.ok(stored.payload);const b=JSON.parse(stored.payload);assert.equal(b.version,2);assert.match(b.liveAuthorizationDigest,/^[0-9a-f]{64}$/);assert.equal(calls,0);
  if(mode==="rotate")await upsertProviderCredential(owner.user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});
  if(mode==="revoked")assert.equal((await reviewPost(owner.req(reviewPath,{action:"revoke",operationId:grantId}))).status,200);
  if(mode==="other-active")await db.job.create({data:{organizationId:org.id,userId:owner.user.id,kind:"fictional-no-handler",entityId:"other",status:"pending"}});
  const until=Date.now()+25000;setClaiming(true);if(mode==="cancel-running"||mode==="inflight-rotate"){while(!late&&Date.now()<until){kickQueue();await new Promise(r=>setTimeout(r,50));}assert.ok(late);if(mode==="inflight-rotate"){await upsertProviderCredential(owner.user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});late(Response.json(envelope));late=undefined;}else assert.equal((await post(owner.req(path,{action:"cancel",jobId}))).status,200);}
  let j=await db.job.findUniqueOrThrow({where:{id:jobId}});while(!["done","failed","cancelled"].includes(j.status)&&Date.now()<until){kickQueue();await new Promise(r=>setTimeout(r,100));j=await db.job.findUniqueOrThrow({where:{id:jobId}});}setClaiming(false);
  assert.ok(j.attempts<=1);const g=await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grantId}}),retained=await db.providerSpendRetention.findUniqueOrThrow({where:{id:grantId}});
  if(["success","429","source","cancel-running","inflight-rotate"].includes(mode)){assert.equal(calls,1);assert.equal(g.phase,"consumed");assert.equal(retained.state,"uncertain");assert.equal(retained.actualMicroUsd,null);assert.equal(j.status,mode==="success"?"done":mode==="cancel-running"?"cancelled":"failed");if(mode==="inflight-rotate"){const state=await(await get(owner.req(path+"?jobId="+jobId))).json();assert.equal(state.nativeQualification.success,false);assert.equal(state.nativeQualification.usage.promptTokens,1386);assert.equal(state.nativeQualification.code,"stale-input");}if(mode==="success"){const state=await(await get(owner.req(path+"?jobId="+jobId))).json();assert.equal(state.nativeQualification.result.identity.actualDispatch,false);assert.equal(state.nativeQualification.result.identity.execution,"official-sdk-hermetic-transport");assert.equal(state.draft,null);const binding=await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grantId}}),billingBody={operationId:grantId,grantDigest:binding.grantDigest,accountRef:body.accountRef,projectRef:body.projectRef,receiptDigest:hash("fictional independent bill"),verifiedAtMs:Date.now(),actualRequests:1,actualMicroUsd:0},billingReview={body:billingBody,signature:sign(null,Buffer.from(canonicalStringify([version,"independent-billing-review",billingBody])),operator.privateKey).toString("hex")};assert.equal((await reviewPost(owner.req(reviewPath,{action:"settle",operationId:grantId,billingReview:{...billingReview,signature:"0".repeat(128)}}))).status,409);const settled=await reviewPost(owner.req(reviewPath,{action:"settle",operationId:grantId,billingReview}));assert.equal(settled.status,200,await settled.clone().text());assert.equal((await settled.json()).billing.verified,true);assert.equal((await db.providerSpendRetention.findUniqueOrThrow({where:{id:grantId}})).actualMicroUsd,0);}if(late){late(Response.json(envelope));await new Promise(r=>setTimeout(r,100));assert.equal((await db.job.findUniqueOrThrow({where:{id:jobId}})).resultJson,null);}}
  else if(mode==="lost-consume-proof"){assert.equal(calls,0);assert.equal(j.status,"failed");assert.equal(g.phase,"consumed");assert.equal(retained.state,"uncertain");const restarted=createGroqDirectorOperatorAuthority(keys,fixture,"live-fixture");await scope(()=>assert.rejects(restarted.readExactNativeCredential(grantId,ctx.credentialRevisionRef,async()=>{}),/one committed/));}
  else{assert.equal(calls,0);assert.equal(j.status,"failed");assert.equal(retained.state,"pending");}
 }
 assert.equal(external,0);assert.equal(await db.usageRecord.count(),0);assert.equal(await db.video.count(),0);
 console.log(JSON.stringify({ok:true,mode,hermeticSdkCalls:calls,actualDispatches:0}));
}finally{ui?.stop();setClaiming(false);__installGroqLiveContractFixture(null);__installTestTransport(null);globalThis.fetch=saved;await db.$disconnect();}
