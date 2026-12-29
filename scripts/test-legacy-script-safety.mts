// Actual isolated SQLite legacy script job + hermetic provider transport.
// Never use a real provider/model. No requests can leave the process.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
process.env.IBISMUH_STUDIO_AUTH_SECRET=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_ENCRYPTION_KEY=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS="1";
process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST="127.0.0.1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const db=createPrisma();
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {runScriptJob}=await import("../src/lib/ibismuh/script-job");
const {parseCompleteScriptJson,parseJsonLoose}=await import("../src/lib/ibismuh/ai");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {withRetry}=await import("../src/lib/ibismuh/budget");
const {ProviderHttpError}=await import("../src/lib/ibismuh/providers/http");
const {ScriptResponseError}=await import("../src/lib/ibismuh/script-response-safety");
const prefix="script-safety-"+randomBytes(6).toString("hex");
const org=await db.organization.create({data:{name:prefix,slug:prefix}});
const user=await db.user.create({data:{email:prefix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const ctx={organizationId:org.id,userId:user.id,role:"owner"};
await db.userSetting.createMany({data:[
 {userId:user.id,key:"ai.chat",value:JSON.stringify({provider:"ollama",model:"fixture-llm",baseUrl:"http://127.0.0.1:11434/v1"})},
 {userId:user.id,key:"aiBudgetEnabled",value:"false"},
]});
const before=globalThis.fetch;let actual=0,stub=0;
globalThis.fetch=async()=>{actual++;throw new Error("Unexpected real fetch refused")};
const scene=(i:number)=>({title:"Scene "+i,narration:"This fictional classroom example explains a specific object and why it is useful.",visual:"A pencil on a classroom desk",camera:"push-in",mood:"warm daylight",caption:"Classroom objects",focal:"center",hostInScene:false,rehook:false,sfx:"none"});
const packageFor=(count:number)=>({title:"Fictional lesson",description:"Invented test only",tags:["fictional"],scenes:Array.from({length:count},(_,i)=>scene(i+1))});
const full=JSON.stringify(packageFor(20));
const ok=(content:string,reason:string|null="stop")=>new Response(JSON.stringify({choices:[{message:{content},finish_reason:reason}]}),{headers:{"content-type":"application/json"}});
async function newVideo(format="story"){
 return db.video.create({data:{organizationId:org.id,topic:"Fictional classroom",niche:"education",format,length:"long",status:"draft",title:"Retained title",script:"Retained narration",scenes:JSON.stringify([scene(99)])}});
}
async function fails(label:string,make:()=>Response,pattern:RegExp,format="story"){
 const video=await newVideo(format),start=stub;
 __installTestTransport(async()=>{stub++;return make()});
 await withCtx(ctx,()=>assert.rejects(runScriptJob(video.id),pattern));
 const after=await db.video.findUniqueOrThrow({where:{id:video.id}});
 assert.equal(stub-start,1,label+" must not re-dispatch");
 assert.equal(after.status,"failed");
 assert.match(after.error??"",pattern);
 for(const k of ["script","scenes","title"] as const)assert.equal(after[k],video[k],label+" prior content unchanged");
 console.log("PASS "+label);
}
try{
 for(const status of [403,413]){
   let outer=0;
   await assert.rejects(withRetry("fixture",async()=>{outer++;throw new ProviderHttpError("fixture",status,"429 in non-rate-limited body")},3,0),e=>e instanceof ProviderHttpError&&e.status===status);
   assert.equal(outer,1);
   await fails("typed HTTP "+status,()=>new Response(JSON.stringify({error:{message:"429 in non-rate-limited body"}}),{status,headers:{"content-type":"application/json"}}),new RegExp("HTTP "+status));
 }
 assert.deepEqual(parseCompleteScriptJson(full),packageFor(20));
 assert.deepEqual(parseCompleteScriptJson("Here is the package:\n```json\n"+full+"\n```"),packageFor(20));
 // Every proper prefix of the exact JSON, including one containing 16+ full
 // scenes, is incomplete. The global parser's historical repair stays pinned.
 for(let i=1;i<full.length;i++)assert.throws(()=>parseCompleteScriptJson(full.slice(0,i)),ScriptResponseError);
 assert.equal(parseJsonLoose('{"title":"old","items":[{"n":1}').title,"old");
 await fails("length finish with otherwise valid 20-scene JSON",()=>ok(full,"length"),/output-token limit/);
 await fails("truncated after 18 complete scenes",()=>ok(JSON.stringify(packageFor(18)).slice(0,-2)),/complete script JSON/);
 await fails("truncated inside narration",()=>ok(full.slice(0,Math.floor(full.length/2))),/complete script JSON/);
 await fails("short 10 of 16",()=>ok(JSON.stringify(packageFor(10))),/10 scenes.*at least 16.*not saved/);
 const malformed=packageFor(20);(malformed.scenes[3] as {visual:unknown}).visual=null;
 await fails("19 valid and one malformed scene",()=>ok(JSON.stringify(malformed)),/incomplete scene fields/);
 await fails("classic malformed output",()=>ok('{"title":"T","script":"unfinished'),/complete script JSON/,"script");
 await fails("classic short output",()=>ok(JSON.stringify({title:"T",script:"Five short words here only.",description:"",tags:[]})),/short.*not saved/,"script");
 const valid=await newVideo(),start=stub;
 __installTestTransport(async()=>{stub++;return stub-start===1?ok(JSON.stringify(packageFor(16))):ok('{"ok":true,"scenes":[]}')});
 await withCtx(ctx,()=>runScriptJob(valid.id));
 const settled=await db.video.findUniqueOrThrow({where:{id:valid.id}});
 assert.equal(settled.status,"scripted");assert.equal(JSON.parse(settled.scenes??"[]").length,16);assert.equal(stub-start,2,"existing valid generation+audit path");
 assert.equal(actual,0);
 // Metering intentionally finishes asynchronously in the legacy path.
 // Wait for the exact synthetic requests' usage rows before tenant teardown.
 const deadline=Date.now()+5000;
 while(await db.usageRecord.count({where:{organizationId:org.id}})<stub&&Date.now()<deadline)
   await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(await db.usageRecord.count({where:{organizationId:org.id}}),stub);
 assert.equal(await db.usageRecord.count({where:{organizationId:org.id,costMicroUsd:{gt:0}}}),0);
 console.log("LEGACY SCRIPT SAFETY PASS: actual job+SQLite, one hermetic request per deterministic failure, prior content retained, complete 16-scene script with existing audit accepted, zero real network");
}finally{
 __installTestTransport(null);globalThis.fetch=before;
 // Let best-effort post-meter ledger operations settle before fixture-only deletion.
 await new Promise(resolve=>setTimeout(resolve,500));
 await db.organization.delete({where:{id:org.id}});
 await db.user.delete({where:{id:user.id}});
 await db.$disconnect();
}
