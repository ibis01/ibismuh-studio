// Actual authenticated upper/lower handlers against a new isolated SQLite DB.
// All provider transport is the existing hermetic safeFetch seam. No live
// audio, external credentials, installed speech, user database, or rendering.
import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {KOKORO_HTTP_STOCK_IDS} from "../src/lib/ibismuh/providers/http-stock-voice-preview";
import {pcmToWav} from "../src/lib/ibismuh/wav";

assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI only");
assert.match(readFileSync("node_modules/.prisma/client/schema.prisma","utf8"),/datasource db \{\s*provider = "sqlite"/,"Exact generated SQLite client required");
const scratch=mkdtempSync(join(tmpdir(),"v-http1-route-")),secret=randomBytes(32).toString("hex");
Object.assign(process.env,{DATABASE_URL:"file:"+join(scratch,"fixture.db"),IBISMUH_STUDIO_AUTH_SECRET:secret,IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS:"1",IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST:"127.0.0.1",CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none"});
const originalFetch=globalThis.fetch;let stray=0;globalThis.fetch=async()=>{stray++;throw Error("Non-fixture transport forbidden");};
let close:(()=>Promise<void>)|undefined,clear:(()=>void)|undefined,queued:Promise<Response>|undefined;
const latch:{release?:()=>void}={};
try{
 execFileSync("node_modules/.bin/prisma",["db","push","--schema","prisma/schema.sqlite.prisma"],{env:process.env,stdio:"pipe",timeout:120000});
 const {NextRequest}=await import("next/server"),{createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
 close=()=>db.$disconnect();
 assert.equal(await db.user.count(),0);assert.equal(await db.providerCredential.count(),0);
 const {signToken}=await import("../src/lib/ibismuh/auth-token"),{__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
 const {POST:upper}=await import("../src/app/api/voices/library/audition/route"),{POST:lower}=await import("../src/app/api/settings/voices/preview/route");
 const initial={provider:"kokoro",model:"kokoro",baseUrl:"http://127.0.0.1:8880/v1"};
 async function actor(){
  const id=randomUUID(),org=await db.organization.create({data:{name:"Fictional V-HTTP1",slug:"v-http1-"+id}});
  const user=await db.user.create({data:{name:"Fictional",email:id+"@fixture.test",passwordHash:"fixture-only",emailVerifiedAt:new Date()}});
  await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
  await db.userSetting.createMany({data:[{userId:user.id,key:"ai.tts",value:JSON.stringify(initial)},{userId:user.id,key:"aiTtsPerMin",value:"600"}]});
  const key=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:id,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
  return {id:user.id,org:org.id,token:await signToken({s:"api",uid:user.id,jti:key.jti,exp:Math.floor(Date.now()/1000)+3600},secret)};
 }
 const a=await actor(),b=await actor(),c=await actor();
 const config=(actorId:string,value:unknown)=>db.userSetting.update({where:{userId_key:{userId:actorId,key:"ai.tts"}},data:{value:JSON.stringify(value)}});
 const req=(path:string,body:unknown,token?:string)=>new NextRequest("http://localhost"+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
 const up=(token:string,voiceId:string,provider="kokoro")=>upper(req("/api/voices/library/audition",{provider,voiceId,transport:"http",text:"Fictional preview",speed:1},token));
 const down=(token:string,voice:string)=>lower(req("/api/settings/voices/preview",{voice,text:"Fictional preview",speed:1},token));
 const pcm=pcmToWav(Buffer.from([0,0,16,0,32,0,0,0]),24000,1,16);
 const captures:{url:string;voice:string}[]=[];let mode="ok";
 __installTestTransport(async(raw,init)=>{
   assert.ok(init?.signal);assert.equal(init?.method,"POST");assert.equal(init?.redirect,"manual");
   assert.equal(String(raw),"http://127.0.0.1:8880/v1/audio/speech");assert.equal(new Headers(init?.headers as HeadersInit).has("authorization"),false);
   const body=JSON.parse(String(init?.body));assert.equal(body.model,"kokoro");assert.equal(body.input,"Fictional preview");assert.equal(body.response_format,"wav");captures.push({url:String(raw),voice:body.voice});
   if(mode==="429")return new Response(null,{status:429});
   if(mode==="307")return new Response(null,{status:307,headers:{location:"https://example.test/never-follow"}});
   if(mode==="bad")return new Response("not audio",{headers:{"content-type":"audio/wav"}});
   return new Response(new Uint8Array(pcm),{headers:{"content-type":"audio/wav"}});
 });clear=()=>__installTestTransport(null);
 const expectWav=async(response:Response)=>{assert.equal(response.status,200,await response.clone().text());assert.equal(response.headers.get("cache-control"),"no-store");assert.equal(response.headers.get("x-studio-voice-transport"),"http");assert.deepEqual(Buffer.from(await response.arrayBuffer()),pcm);};
 for(const voice of KOKORO_HTTP_STOCK_IDS)await expectWav(await up(a.token,voice));
 for(const voice of KOKORO_HTTP_STOCK_IDS)await expectWav(await down(b.token,voice));
 assert.deepEqual(captures.map(r=>r.voice),[...KOKORO_HTTP_STOCK_IDS,...KOKORO_HTTP_STOCK_IDS]);
 const untouched=captures.length;
 assert.equal((await up(c.token,"alloy")).status,400);
 assert.equal((await up(c.token," af_heart ")).status,400);
 assert.equal((await up(c.token,"KOKORO:af_heart")).status,400);
 assert.equal((await down(c.token,"unknown")).status,400);
 assert.equal((await up(c.token,"en_US-joe-medium","piper")).status,409); // requested not active
 await config(c.id,{provider:"piper",model:"piper",baseUrl:initial.baseUrl});
 assert.equal((await up(c.token,"en_US-joe-medium","piper")).status,409);
 assert.equal((await down(c.token,"en_US-joe-medium")).status,409);
 await config(c.id,{...initial,baseUrl:"https://example.test/v1"});
 assert.equal((await down(c.token,"af_heart")).status,409);
 assert.equal((await up(c.token,"af_heart")).status,409);
 await config(c.id,initial);
 assert.equal((await upper(req("/api/voices/library/audition",{provider:"kokoro",voiceId:"af_heart"}))).status,401);
 assert.equal(captures.length,untouched);

 // Deterministic actual queue delay: only this isolated test process's
 // EXISTING budget FIFO is held before admission. Never disable or bypass
 // pacing, credit reservation, auth or the transport guard. Seeing the real
 // queue promise replaced proves aiCall entered after binding old config.
 type ServiceQueue={queue:Promise<void>};
 const tts=(globalThis as typeof globalThis&{__ibismuhBudget?:{services:{tts:ServiceQueue}}}).__ibismuhBudget?.services.tts;
 assert.ok(tts);await tts.queue;
 const hold=new Promise<void>(resolve=>{latch.release=resolve;});
 const blocker=tts.queue.then(()=>hold);tts.queue=blocker;
 queued=up(c.token,"af_heart");
 const deadline=Date.now()+5000;
 while(tts.queue===blocker&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));
 assert.notEqual(tts.queue,blocker,"Actual route must have entered real budget FIFO");
 await config(c.id,{...initial,baseUrl:"http://127.0.0.1:8881/v1"});
 latch.release?.();latch.release=undefined;
 const rotated=await queued;queued=undefined;assert.equal(rotated.status,409,await rotated.clone().text());assert.match(await rotated.text(),/settings changed/);assert.equal(captures.length,untouched);
 await config(c.id,initial);
 // Same per-user limits and one-attempt budget retained. Each failure
 // sends exactly one hermetic POST, even redirects/429. No shared cache.
 for(const [failure,status] of [["307",502],["bad",502]] as const){mode=failure;const before=captures.length;assert.equal((await up(c.token,"af_bella")).status,status);assert.equal(captures.length,before+1);}
 mode="ok";await expectWav(await down(c.token,"af_heart"));await expectWav(await down(c.token,"af_heart"));mode="429";assert.equal((await up(c.token,"af_bella")).status,429);assert.equal(captures.length,untouched+5);
 // Production synthesis shares the OpenAI-compatible transport, but the
 // selected Kokoro stock voice must not be rewritten to the OpenAI catalog.
 // Real saved tenant config + production adapter, hermetic transport only.
 const {withCtx}=await import("../src/lib/ibismuh/tenant");
 const {ttsSynthesize}=await import("../src/lib/ibismuh/providers/tts");
 const {OPENAI_VOICES}=await import("../src/lib/ibismuh/providers/registry");
 const ctx={userId:a.id,organizationId:a.org,role:"owner" as const};
 const productionWire:{model:string;voice:string}[]=[];
 __installTestTransport(async(raw,init)=>{
   assert.equal(String(raw),"http://127.0.0.1:8880/v1/audio/speech");
   assert.equal(init?.method,"POST");
   assert.equal(new Headers(init?.headers as HeadersInit).has("authorization"),false);
   const body=JSON.parse(String(init?.body));
   assert.equal(body.input,"Fictional production narration");assert.equal(body.response_format,"wav");
   productionWire.push({model:body.model,voice:body.voice});
   return new Response(new Uint8Array(pcm),{headers:{"content-type":"audio/wav"}});
 });
 const spoken="Fictional production narration";
 for(const voice of KOKORO_HTTP_STOCK_IDS){
   const wav=await withCtx(ctx,()=>ttsSynthesize({input:spoken,voice,speed:1}));
   assert.deepEqual(wav,pcm);
 }
 assert.deepEqual(productionWire,KOKORO_HTTP_STOCK_IDS.map(voice=>({model:"kokoro",voice})));
 const beforeRejected=productionWire.length;
 for(const voice of ["alloy","unknown"," am_michael ","AM_MICHAEL","kokoro:am_michael"]){
   await assert.rejects(withCtx(ctx,()=>ttsSynthesize({input:spoken,voice,speed:1})),/Kokoro|Installed local voice/);
 }
 assert.equal(productionWire.length,beforeRejected,"Unknown or direct-local voices must not dispatch");
 // Preserve historical OpenAI stock sanitization and transport exactly.
 const openAiFixture={provider:"openai" as const,model:"gpt-4o-mini-tts",baseUrl:initial.baseUrl};
 for(const voice of [OPENAI_VOICES[0].id,"unknown"]){
   await withCtx(ctx,()=>ttsSynthesize({input:spoken,voice,speed:1},openAiFixture));
 }
 assert.deepEqual(productionWire.slice(beforeRejected),[
   {model:"gpt-4o-mini-tts",voice:OPENAI_VOICES[0].id},
   {model:"gpt-4o-mini-tts",voice:OPENAI_VOICES[0].id},
 ]);
 assert.equal(stray,0);assert.equal(await db.job.count(),0);assert.equal(await db.video.count(),0);assert.equal(await db.spendReservation.count(),0);
 // The existing starter meter records synthetic attempts asynchronously;
 // they are NOT real provider charges or verified concurrent attribution.
 console.log(JSON.stringify({actualAuthenticatedRoutes:true,upperVoices:13,lowerVoices:13,productionKokoroVoices:13,productionUnknownRefusals:5,openAiWirePreserved:true,wireAttempts:captures.length,productionWireAttempts:productionWire.length,queuedRotationRefusedBeforeSend:true,actualDispatch:false,providerCharge:"not-measured",jobs:0,videoRows:0,spendReservations:0}));
 // Let ordinary fixture-only fire-and-forget usage bookkeeping finish.
 await new Promise(r=>setTimeout(r,500));
}finally{latch.release?.();if(queued)await queued.catch(()=>undefined);clear?.();globalThis.fetch=originalFetch;if(close)await close();rmSync(scratch,{recursive:true,force:true});}
