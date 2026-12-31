// Real isolated SQLite + actual durable handler + hermetic transport ONLY.
// No model, external provider, actual network, media, or spend.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import type { AuthoredSlideDirectionDraft } from "../src/lib/ibismuh/authored-slide-direction-contract";
import type { CompactPlanningRequest } from "../src/lib/ibismuh/authored-slide-compact-planning";
import {sha256Hex} from "../src/lib/ibismuh/canonical";
import { LMSTUDIO_ATTESTATION } from "../src/lib/ibismuh/authored-slide-lmstudio-transport";
assert.ok(process.env.DATABASE_URL?.startsWith("file:/tmp/sl02k-")&&process.env.NODE_ENV!=="production","explicit isolated SQLite fixture required");
const marker="sl02k"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_ENCRYPTION_KEY=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_LEASE_TTL_MS="15000";delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE;delete process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE;process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_ENABLE="0";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();const {signToken}=await import("../src/lib/ibismuh/auth-token");const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");const {POST,GET}=await import("../src/app/api/videos/authored-slides/direction/model/route");const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");const {initQueue,setClaiming,kickQueue}=await import("../src/lib/ibismuh/queue");registerDefaultHandlers();initQueue("web");setClaiming(false);
assert.equal(await db.user.count(),0);assert.equal(await db.job.count(),0);assert.equal(await db.providerCredential.count(),0);
const orgs:string[]=[],users:string[]=[];
async function user(role:string,suffix:string,orgId?:string){const org=orgId?{id:orgId}:await db.organization.create({data:{name:marker+suffix,slug:marker+suffix}});if(!orgId)orgs.push(org.id);const account=await db.user.create({data:{email:marker+suffix+"@ibismuh.test",name:"Fictional",passwordHash:"fixture"}});users.push(account.id);await db.membership.create({data:{organizationId:org.id,userId:account.id,role}});const t=await db.apiToken.create({data:{userId:account.id,organizationId:org.id,jti:marker+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});return{org:org.id,id:account.id,token:await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:t.jti,uid:account.id},secret)};}
const owner=await user("owner","owner"),peer=await user("editor","peer",owner.org),foreign=await user("owner","foreign"),viewer=await user("viewer","viewer",owner.org);
const url="http://localhost/api/videos/authored-slides/direction/model",req=(u:string,data:unknown,token=owner.token)=>new NextRequest(u,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(data)}),get=(query="",token=owner.token)=>GET(new NextRequest(url+query,{headers:{authorization:"Bearer "+token}})),post=(body:unknown,token=owner.token)=>POST(req(url,body,token));
const model="fixture-lmstudio:verified",digest="a".repeat(64),providerRow={provider:"lmstudio",model,baseUrl:"http://127.0.0.1:1234/v1"};
const input={action:"direct",topic:"Simple circuit editorial fixture",script:"Electricity needs a complete path to flow. A simple circuit links an energy source to a component using conducting wires. Think of a battery and small lamp connected in a loop. The battery provides a voltage, and the conducting path allows current to flow. First connect the battery; then close the switch; finally observe the lamp. Opening the switch breaks the path, so current stops flowing. A closed circuit lets the lamp convert electrical energy into light and heat. Remember that voltage can exist even when no current flows through an open path. Always use a low-voltage battery for a practice circuit, not a household socket.",aspect:"16:9",audience:"Beginner students",purpose:"Explain a concept",contentPolicy:"standard"};
async function base(audience=input.audience,token=owner.token):Promise<AuthoredSlideDirectionDraft>{const d=await direct(req(url.replace(/\/model$/,""),{...input,audience},token));assert.equal(d.status,200,await d.clone().text());return(await d.json()).draft;}
async function settle(id:string,status:string){const deadline=Date.now()+20000;while(Date.now()<deadline){kickQueue();const j=await db.job.findUniqueOrThrow({where:{id}});if(j.status===status)return j;if(["cancelled","failed","done"].includes(j.status)&&j.status!==status)throw Error(`Unexpected status ${j.status}: ${j.error}`);await new Promise(r=>setTimeout(r,100));}throw Error("Queue timeout "+status);}
let ui:{base:string;chrome:string;sessionToken:string;stop:()=>void}|undefined;
if(process.argv[2]==="browser"){
 const {createSessionRecord,createSessionToken}=await import("../src/lib/ibismuh/tenant"),{SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
 const session=await createSessionRecord({userId:owner.id,organizationId:owner.org,userAgent:"Fictional LM Studio native qualification browser"});const sessionToken=await createSessionToken(owner.id,session.id);assert.ok(sessionToken);
 const {spawn}=await import("node:child_process"),{createServer}=await import("node:net"),{request}=await import("node:http"),{chromium}=await import("playwright");
 const chrome=process.env.SL02K_BROWSER_CHROME??chromium.executablePath();assert.ok(chrome);
 const port=await new Promise<number>(resolve=>{const server=createServer();server.listen(0,"127.0.0.1",()=>{const a=server.address();assert.ok(typeof a==="object"&&a);server.close(()=>resolve(a.port));});});
 const base="http://127.0.0.1:"+port;
 const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_EMAIL_MODE:"console"},stdio:["ignore","pipe","pipe"]});
 const {createWriteStream}=await import("node:fs"),log=createWriteStream("/tmp/sl02k-ui-"+port+".log",{flags:"wx",mode:0o600});
 server.stdout.pipe(log,{end:false});server.stderr.pipe(log,{end:false});server.once("exit",()=>log.end());const stop=()=>{server.kill("SIGTERM");};
 try{const until=Date.now()+240000;
  for(const target of ["/","/api/auth/status"]){let ready=false;while(Date.now()<until&&!ready){if(server.exitCode!==null)throw Error("Isolated UI server exited");ready=await new Promise<boolean>(resolve=>{const r=request(base+target,{headers:{cookie:SESSION_COOKIE+"="+sessionToken}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode===200));});r.on("error",()=>resolve(false));r.setTimeout(120000,()=>r.destroy());r.end();});if(!ready)await new Promise(r=>setTimeout(r,500));}assert.ok(ready,"Isolated UI server not ready: "+target);}
  ui={base,chrome,sessionToken,stop};
 }catch(e){stop();throw e;}
}
const key="fixture/model";let metadataCalls=0,calls=0,network=0,mode="ok",lastWire="";
const original=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error("real network forbidden");};
Object.assign(process.env,{IBISMUH_STUDIO_SLIDE_DIRECTOR_ENABLE:"1",IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE:"1",IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_PROVIDER:"lmstudio",IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_ENDPOINT:"http://127.0.0.1:1234",IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_MODEL:model,IBISMUH_STUDIO_SLIDE_DIRECTOR_MODEL_DIGEST:digest,IBISMUH_STUDIO_SLIDE_DIRECTOR_LMSTUDIO_MODEL_KEY:key,IBISMUH_STUDIO_SLIDE_DIRECTOR_LMSTUDIO_ATTESTATION:LMSTUDIO_ATTESTATION,IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS:"1",IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST:"127.0.0.1"});
for(const u of [owner,peer,foreign])await db.userSetting.create({data:{userId:u.id,key:"ai.chat",value:JSON.stringify(providerRow)}});
const install=()=>__installTestTransport(async(raw,init)=>{
 assert.equal(init?.redirect,"manual");assert.ok(init?.signal);
 if(String(raw)==="http://127.0.0.1:1234/api/v1/models"){metadataCalls++;assert.equal(init?.method,"GET");return Response.json({models:[{key,type:"llm",format:"gguf",loaded_instances:[{id:model,config:{context_length:mode==="context"?4096:8192}}],...(mode==="remote"?{remote:true}:{})}]});}
 calls++;assert.equal(String(raw),"http://127.0.0.1:1234/v1/chat/completions");assert.equal(init?.method,"POST");lastWire=String(init?.body);const b=JSON.parse(lastWire);assert.equal(b.model,model);assert.equal(b.max_tokens,1024);assert.equal(b.response_format.json_schema.strict,true);assert.equal(b.stream,false);assert.equal(b.tools,undefined);
 if(mode==="429")return new Response("fictional denial",{status:429});
 if(mode==="cancel")return new Promise<Response>((_,reject)=>init?.signal?.addEventListener("abort",()=>reject(Error("aborted")),{once:true}));
 const request=JSON.parse(b.messages[1].content) as CompactPlanningRequest,rawReply=JSON.stringify({rows:request.input.rows.map(r=>({sceneRef:r.sceneRef,headline:mode==="bad"?"invented fact 999":r.narration.split(" ").slice(0,3).join(" "),arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",visualTreatment:r.steps?"ordered-steps":"text",editorialFocus:r.narration.split(" ").slice(0,4).join(" "),candidateAssetIds:[]}))});
 return Response.json({model,choices:[{index:0,finish_reason:"stop",message:{role:"assistant",content:rawReply}}],usage:{prompt_tokens:900,completion_tokens:600,total_tokens:1500}});
});
try{
 const draft=await base();assert.equal((await(await get()).json()).available,false,"production-style unseamed path closed");
 assert.equal(await db.job.count({where:{organizationId:owner.org}}),0);
 install();const cap=await(await get()).json();assert.equal(cap.available,true);assert.equal(cap.selection.profile,"compact-v2");assert.equal(cap.selection.provider,"lmstudio");assert.equal(cap.compactSelection,undefined);
 if(ui){
  const {base,chrome,sessionToken}=ui;
  const {runLmStudioBrowser}=await import("./sl02k-native-browser-proof.mts");setClaiming(true);
  const timer=setInterval(kickQueue,200);
  try{const id=await runLmStudioBrowser({base,chrome,sessionToken,input,handle:async(path,method,body)=>{
    const r=new NextRequest("http://localhost"+path,{method,headers:{authorization:"Bearer "+owner.token,"content-type":"application/json"},...(body===null?{}:{body})});
    return path===url.replace("http://localhost","").replace(/\/model$/,"")?direct(r):method==="POST"?POST(r):GET(r);
  }});assert.equal((await db.job.findUniqueOrThrow({where:{id}})).attempts,1);assert.equal(calls,1);assert.equal(metadataCalls,1);assert.equal(network,0);assert.equal(await db.video.count({where:{organizationId:{in:orgs}}}),0);}finally{clearInterval(timer);}
 }else{
 const plan=(d:AuthoredSlideDirectionDraft)=>({action:"plan",baseDraft:d,expectedFingerprint:d.draftFingerprint,selection:cap.selection,revision:null,lockedSceneRefs:[]});
 assert.equal((await post(plan(draft),peer.token)).status,409);assert.equal((await post(plan(draft),foreign.token)).status,409);assert.equal((await post(plan(draft),viewer.token)).status,403);
 const run=async(d:AuthoredSlideDirectionDraft,status:string)=>{const r=await post(plan(d));assert.equal(r.status,202,await r.clone().text());const j=await r.json();setClaiming(true);const row=await settle(j.jobId,status);setClaiming(false);assert.equal(row.attempts,1);assert.equal(row.maxAttempts,1);return await(await get("?jobId="+j.jobId)).json();};
 const done=await run(draft,"done");assert.equal(calls,1);assert.equal(metadataCalls,1);assert.equal(done.draft.provenance.provider,"lmstudio");assert.equal(done.draft.provenance.execution,"hermetic-mock");assert.equal(done.receipt.wireRequestFingerprint,sha256Hex(lastWire));assert.deepEqual(done.draft.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]),draft.rows.map(r=>[r.narration,r.durationMs]));
 assert.equal((await(await post(plan(draft))).json()).cacheHit,true);assert.equal(calls,1);
 assert.equal((await post({...plan(draft),action:"alternate",sceneRef:"s1",previousJobId:done.jobId,previousDraftFingerprint:done.draft.draftFingerprint})).status,409);
 mode="context";await run(await base("Wrong context"),"failed");assert.equal(calls,1);
 mode="remote";await run(await base("Remote refused"),"failed");assert.equal(calls,1);
 mode="bad";assert.equal((await run(await base("Bad source"),"failed")).failure.code,"source-validation");assert.equal(calls,2);
 mode="429";assert.equal((await run(await base("HTTP refusal"),"failed")).failure.httpStatus,429);assert.equal(calls,3);
 mode="cancel";const pending=await(await post(plan(await base("Cancel fixture")))).json();setClaiming(true);for(let i=0;i<100&&calls<4;i++){kickQueue();await new Promise(r=>setTimeout(r,100));}assert.equal(calls,4);await post({action:"cancel",jobId:pending.jobId});const stopped=await settle(pending.jobId,"cancelled");setClaiming(false);assert.equal(stopped.resultJson,null);
 mode="ok";const changed=await(await post(plan(await base("Stale model")))).json();process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_LMSTUDIO_MODEL_KEY="different/key";setClaiming(true);await settle(changed.jobId,"failed");setClaiming(false);assert.equal(calls,4);assert.equal((await get("?jobId="+done.jobId)).status,409);
 assert.equal(network,0);assert.equal(await db.video.count({where:{organizationId:{in:orgs}}}),0);assert.equal(await db.usageRecord.count({where:{organizationId:{in:orgs}}}),0);
 console.log("SL02K authenticated durable LM Studio hermetic route PASS; compact source and clock, tenant, metadata refusal, no retry, cancellation, stale model, zero actual network");
 }
}finally{ui?.stop();setClaiming(false);__installTestTransport(null);globalThis.fetch=original;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
