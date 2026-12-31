// Real authenticated route, signed authority, normal durable worker and actual
// SDK with synthetic in-memory response. Requires a FRESH already-provisioned
// exact SQLite schema. No Prisma CLI execution in this test.
import assert from "node:assert/strict";
import {generateKeyPairSync,randomBytes,sign} from "node:crypto";
import {readFile} from "node:fs/promises";
import {NextRequest} from "next/server";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import type {GroqOperatorReview} from "../src/lib/ibismuh/providers/groq-director-operator-authority";
const mode=process.argv[2]??"success";assert.ok(["success","source","overrun","rotate","other-active","cancel","cancel-running","catalog","browser"].includes(mode));
Object.assign(process.env,{NODE_ENV:"test",IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_LEASE_TTL_MS:"15000"});
const {nativeGroqFixtureDatasourceAllowed}=await import("../src/lib/ibismuh/authored-slide-groq-native-fixture");assert.ok(nativeGroqFixtureDatasourceAllowed());
const secret=process.env.IBISMUH_STUDIO_AUTH_SECRET;
assert.ok(secret);
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {withCtx,createSessionRecord,createSessionToken}=await import("../src/lib/ibismuh/tenant"),{upsertProviderCredential}=await import("../src/lib/ibismuh/settings");
const {createGroqDirectorOperatorAuthority}=await import("../src/lib/ibismuh/providers/groq-director-operator-authority");
const {buildGroqOfflineFixture,GROQ_OFFLINE_POLICY:p}=await import("../src/lib/ibismuh/authored-slide-groq-offline");
const {nativeGroqJobId}=await import("../src/lib/ibismuh/authored-slide-groq-native-contract");
const {__installGroqNativeQualificationDriver}=await import("../src/lib/ibismuh/authored-slide-groq-native-jobs");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {signToken}=await import("../src/lib/ibismuh/auth-token"),{POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route"),{GET:get,POST:post}=await import("../src/app/api/videos/authored-slides/direction/model/route");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers"),{initQueue,setClaiming,kickQueue}=await import("../src/lib/ibismuh/queue");
// PostgreSQL real migration replay inserts only its fixed empty bootstrap org.
const existingOrganizations=await db.organization.findMany({select:{id:true}});
assert.deepEqual(existingOrganizations,process.env.DATABASE_URL?.startsWith("postgres:")?[{id:"default"}]:[]);
assert.equal(await db.user.count(),0);assert.equal(await db.membership.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.video.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal(await db.job.count(),0);
const hash=(x:unknown)=>sha256Hex(canonicalStringify(x)),fixture=await readFile("validation/sl02c/edu-03-fixture.json","utf8"),wire=buildGroqOfflineFixture(fixture);
const operator=generateKeyPairSync("ed25519"),server=generateKeyPairSync("ed25519"),version="sl02j3-one-free-operation-v1",service=createGroqDirectorOperatorAuthority({reviewPublicKey:operator.publicKey,serverSigningKey:server.privateKey,identityKey:randomBytes(32)},fixture);
const org=await db.organization.create({data:{name:"Fictional",slug:"sl02j5-native"}}),user=await db.user.create({data:{name:"Fictional",email:"owner@sl02j5.fixture.test",passwordHash:"fixture"}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const actor={organizationId:org.id,userId:user.id,role:"owner"},scope=<T,>(f:()=>Promise<T>)=>withCtx(actor,f);
await upsertProviderCredential(user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});
const tokenRow=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:"native-fixture",name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}}),token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:tokenRow.jti,uid:user.id},secret);
const req=(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const path="/api/videos/authored-slides/direction/model";
let ui: {base:string;chrome:string;sessionToken:string;stop:()=>void}|undefined;
if(mode==="browser"){
 // The browser uses the real revocable session for this exact fixture actor.
 // API/worker qualification calls retain their separate synthetic Bearer token.
 const session=await createSessionRecord({userId:user.id,organizationId:org.id,userAgent:"Fictional native qualification browser"});
 const sessionToken=await createSessionToken(user.id,session.id);assert.ok(sessionToken);
 const {SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
 const {spawn}=await import("node:child_process"),{createServer}=await import("node:net"),{request}=await import("node:http"),{chromium}=await import("playwright");
 const chrome=process.env.SL02J5_CHROMIUM??chromium.executablePath();assert.ok(chrome);
 const port=await new Promise<number>(resolve=>{const s=createServer();s.listen(0,"127.0.0.1",()=>{const a=s.address();assert.ok(typeof a==="object"&&a);s.close(()=>resolve(a.port));});});
 const base="http://127.0.0.1:"+port;
 // Use the same ordinary Next dev mode as the accepted E2E harness, not an
 // alternate renderer or test route. Prewarm before signing a short grant.
 const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_EMAIL_MODE:"console"},stdio:["ignore","pipe","pipe"]});
 const {createWriteStream}=await import("node:fs"),log=createWriteStream("/tmp/sl02j5-ui-"+port+".log",{flags:"wx",mode:0o600});
 server.stdout.pipe(log,{end:false});server.stderr.pipe(log,{end:false});server.once("exit",()=>log.end());
 const stop=()=>{server.kill("SIGTERM");};
 try{
  const until=Date.now()+240000;
  for(const target of ["/","/api/auth/status"]){
   let ready=false;while(Date.now()<until&&!ready){
    if(server.exitCode!==null)throw Error("Isolated UI server exited; see fixture log");
    ready=await new Promise<boolean>(resolve=>{const r=request(base+target,{headers:{cookie:SESSION_COOKIE+"="+sessionToken}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode===200));});r.on("error",()=>resolve(false));r.setTimeout(120000,()=>r.destroy());r.end();});
    if(!ready)await new Promise(r=>setTimeout(r,500));
   }assert.ok(ready,"Isolated UI server did not become ready: "+target+"; fixture log /tmp/sl02j5-ui-"+port+".log");
  }ui={base,chrome,sessionToken,stop};
 }catch(e){stop();throw e;}
}
const ctx=await scope(()=>service.reviewContext()),now=Date.now();
const review:GroqOperatorReview={policy:version,accountRef:hash("fictional account"),projectRef:hash("fictional project"),actorRef:ctx.actorRef,tenantRef:ctx.tenantRef,credentialRevisionRef:ctx.credentialRevisionRef,historyDigest:ctx.historyDigest,fixtureDigest:ctx.fixtureDigest,wireDigest:ctx.wireDigest,model:ctx.model,endpoint:ctx.endpoint,plan:"free",billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,modelEnabled:true,providerQuota:"UNKNOWN_PROVIDER_ENFORCED",reviewReceiptDigest:hash("fixture review"),consoleEvidenceDigest:hash("fixture console"),promptBoundEvidenceDigest:hash("fixture bound"),promptTokenCeiling:4096,reviewedAtMs:now,expiresAtMs:now+240000};
const signed={body:review,signature:sign(null,Buffer.from(canonicalStringify([version,"operator-console-review",review])),operator.privateKey).toString("hex")};
const consent=await scope(()=>service.captureOwnerConsent(signed,{reviewDigest:hash(signed),action:"ONE_FREE_REQUEST_QUOTA_UNKNOWN"})),grant=await scope(()=>service.issue(signed,consent));
const {rows,...source}=wire.request.input,reply={rows:rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),evidenceQuote:r.narration,arc:r.role==="opening"?"hook":r.role==="closing"?"reflection":"explanation",objective:"Present the supplied idea",visualBrief:"Use a simple factual composition",motionSuggestion:"Restrained motion",visualTreatment:r.steps?"ordered-steps":"text",pacingRationale:"Leave time for supplied narration",musicRationale:"Keep music off",candidateAssetIds:[]}))};
if(mode==="source")reply.rows[0].headline="Invented fact";
const prompt=mode==="overrun"?4097:1386;
const envelope={model:p.model,choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}],usage:{prompt_tokens:prompt,completion_tokens:1506,total_tokens:prompt+1506}};
const saved=globalThis.fetch;let calls=0,external=0,lateResponse:((r:Response)=>void)|undefined;globalThis.fetch=async()=>{external++;throw Error("No native external fetch");};
__installTestTransport(async(url,opts)=>{calls++;assert.equal(String(url),"https://api.groq.com/openai/v1/chat/completions");assert.equal(opts?.body,wire.canonical);const h=new Headers(opts?.headers as HeadersInit);assert.match(h.get("user-agent")??"",/Groq\/JS 1\.6\.0/);assert.equal(h.get("authorization"),"Bearer fictional-groq-sdk-fixture");assert.equal(h.get("x-stainless-retry-count"),"0");const g=await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grant.id}});assert.equal(g.phase,"consumed");assert.ok(g.consumedAt);assert.equal((await db.providerSpendRetention.findUniqueOrThrow({where:{id:grant.id}})).state,"uncertain");if(mode==="cancel-running")return new Promise<Response>(resolve=>{lateResponse=resolve;});return Response.json(envelope);});
try{
 const disabled=(await(await get(req(path))).json()).groq;assert.equal(disabled.available,false);assert.equal(disabled.nativeQualification,undefined);assert.equal((await(await get(req(path+"?qualification=1"))).json()).groq.nativeQualification,undefined);
 const draftRes=await direct(req(path.replace(/\/model$/,""),{action:"direct",...source,script:rows.map(r=>r.narration).join(" ")}));assert.equal(draftRes.status,200);
 const {draft}=await draftRes.json();
 const selection={provider:"groq",model:p.model,profile:"groq-native-sdk-qualification-v1",modelDigest:null,configurationFingerprint:hash({policy:"sl02j5-groq-native-qualification-v1",wire:p.canonicalSha256,deadline:60000,attempts:1})};
 const plan={action:"plan",baseDraft:draft,expectedFingerprint:draft.draftFingerprint,selection,revision:null,lockedSceneRefs:[]};
 assert.equal((await post(req(path,plan))).status,409);assert.equal(await db.job.count(),0);
 __installGroqNativeQualificationDriver({fixtureText:fixture,grantId:grant.id,organizationId:org.id,userId:user.id,authority:service});
 const ordinary=(await(await get(req(path))).json()).groq;assert.equal(ordinary.available,false);assert.equal(ordinary.operatorQualificationAvailable,true);assert.equal(ordinary.nativeQualification,undefined);const cap=(await(await get(req(path+"?qualification=1"))).json()).groq;assert.equal(cap.available,false);assert.deepEqual(cap.nativeQualification.selection,selection);
 if(mode==="browser"){
  assert.ok(ui);
  registerDefaultHandlers();initQueue("worker");setClaiming(true);const timer=setInterval(kickQueue,250);
  try{
   const {runNativeBrowserQualification}=await import("./sl02j5-native-browser-qualification.mts");
   const jobId=await runNativeBrowserQualification({base:ui.base,chrome:ui.chrome,sessionToken:ui.sessionToken,handle:async(url,method,body)=>{const r=new NextRequest("http://localhost"+url,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===null?{}:{body})});return url.startsWith(path)?method==="GET"?get(r):post(r):direct(r);}});
   const job=await db.job.findUniqueOrThrow({where:{id:jobId}});assert.equal(job.status,"done");assert.equal(job.attempts,1);assert.equal(calls,1);assert.equal(external,0);assert.equal(await db.video.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal((await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grant.id}})).phase,"consumed");
  }finally{clearInterval(timer);setClaiming(false);}
 }else{

 // A conflicting terminal fixture job forces create failure after hold writes;
 // the authority transaction must roll back all three grant/ledger changes.
 const conflict=await db.job.create({data:{id:nativeGroqJobId(grant.id,grant.grantDigest),organizationId:org.id,userId:user.id,kind:"fictional-conflict",entityId:"conflict",status:"done"}});
 assert.equal((await post(req(path,plan))).status,409);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal((await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grant.id}})).phase,"reviewed");
 await db.job.delete({where:{id:conflict.id}});
 const outsiderOrg=await db.organization.create({data:{name:"Fictional outsider",slug:"sl02j5-outsider"}});
 const outsider=await db.user.create({data:{name:"Fictional outsider",email:"outsider@sl02j5.fixture.test",passwordHash:"fixture"}});
 await db.membership.create({data:{organizationId:outsiderOrg.id,userId:outsider.id,role:"owner"}});
 const outTokenRow=await db.apiToken.create({data:{userId:outsider.id,organizationId:outsiderOrg.id,jti:"native-outsider",name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}});
 const outToken=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:outTokenRow.jti,uid:outsider.id},secret);
 const outReq=(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+outToken,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 assert.equal((await(await get(outReq(path))).json()).groq.nativeQualification,undefined);assert.equal((await(await get(outReq(path+"?qualification=1"))).json()).groq.nativeQualification,undefined);assert.equal((await post(outReq(path,plan))).status,409);
 registerDefaultHandlers();initQueue("worker");setClaiming(false);
 assert.equal((await post(req(path,{...plan,lockedSceneRefs:["s2"]}))).status,409);assert.equal(await db.job.count(),0);
 const accepted=await post(req(path,plan));assert.equal(accepted.status,202,await accepted.clone().text());const {jobId}=await accepted.json();assert.equal((await get(outReq(path+"?jobId="+jobId))).status,404);
 const standing=await post(req(path,plan));assert.equal(standing.status,202);assert.equal((await standing.json()).jobId,jobId);
 assert.equal(await db.job.count(),1);assert.equal(await db.providerSpendRetention.count(),1);assert.equal(await db.spendReservation.count(),1);
 const reserved=await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grant.id}});assert.equal(reserved.phase,"reserved");assert.equal(reserved.nativeJobId,jobId);assert.ok(reserved.nativeJobBindingSignature);assert.equal(calls,0);
 await scope(()=>assert.rejects(service.consume(grant.id),/one attempt/));await scope(()=>assert.rejects(service.readExactNativeCredential(grant.id,ctx.credentialRevisionRef,async()=>{}),/one committed/));
 if(mode==="rotate")await upsertProviderCredential(user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});
 if(mode==="other-active")await db.job.create({data:{organizationId:org.id,userId:user.id,kind:"fictional-no-handler",entityId:"other",status:"pending"}});
 if(mode==="catalog")await db.mediaAsset.create({data:{organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional",storageKey:"fictional-only.png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["sorting","materials"],faceStatus:"none",safetyFlags:[]})}});
 if(mode==="cancel")assert.equal((await post(req(path,{action:"cancel",jobId}))).status,200);
 const until=Date.now()+25000;setClaiming(true);
 if(mode==="cancel-running"){
  while(!lateResponse&&Date.now()<until){kickQueue();await new Promise(r=>setTimeout(r,50));}
  assert.ok(lateResponse);assert.equal(calls,1);assert.equal((await post(req(path,{action:"cancel",jobId}))).status,200);
 }
 let final=await db.job.findUniqueOrThrow({where:{id:jobId}});
 while(!["done","failed","cancelled"].includes(final.status)&&Date.now()<until){kickQueue();await new Promise(r=>setTimeout(r,100));final=await db.job.findUniqueOrThrow({where:{id:jobId}});}
 setClaiming(false);assert.ok(final.attempts<=1);
 const completed=await db.groqDirectorGrant.findUniqueOrThrow({where:{id:grant.id}}),retained=await db.providerSpendRetention.findUniqueOrThrow({where:{id:grant.id}});
 if(["success","source","overrun"].includes(mode)){
  assert.equal(calls,1);assert.equal(completed.phase,"consumed");assert.equal(retained.state,"uncertain");assert.equal(retained.actualMicroUsd,null);assert.equal(final.status,mode==="success"?"done":"failed");
  const state=await(await get(req(path+"?jobId="+jobId))).json();assert.equal(state.draft,null);assert.equal(state.nativeQualification.success,mode==="success");
  if(mode==="success"){assert.equal(state.nativeQualification.result.identity.execution,"official-sdk-hermetic-transport");assert.equal(state.nativeQualification.result.identity.actualDispatch,false);assert.equal(state.nativeQualification.result.rows.length,8);assert.equal(state.nativeQualification.result.rows.map((r:{narration:string})=>r.narration).join(" "),draft.script);}
  else assert.equal(state.nativeQualification.usage.promptTokens,prompt);
 }else if(mode==="cancel-running"){
  assert.equal(final.status,"cancelled");assert.equal(final.resultJson,null);assert.equal(completed.phase,"consumed");assert.equal(retained.state,"uncertain");assert.equal(calls,1);
  assert.ok(lateResponse);lateResponse(Response.json(envelope));await new Promise(r=>setTimeout(r,100));assert.equal((await db.job.findUniqueOrThrow({where:{id:jobId}})).resultJson,null);
 }else{assert.equal(calls,0);assert.equal(completed.phase,"reserved");assert.equal(retained.state,"pending");assert.equal(final.status,mode==="cancel"?"cancelled":"failed");}
 assert.equal(await db.video.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(external,0);
 assert.equal((await db.job.findUniqueOrThrow({where:{id:jobId}})).attempts,final.attempts);
 console.log(JSON.stringify({ok:true,mode,actualSdkHermeticCalls:calls,actualDispatches:0,jobStatus:final.status,grantPhase:completed.phase,retained:retained.state}));
 }
}finally{ui?.stop();setClaiming(false);__installGroqNativeQualificationDriver(null);__installTestTransport(null);globalThis.fetch=saved;await db.$disconnect();}
