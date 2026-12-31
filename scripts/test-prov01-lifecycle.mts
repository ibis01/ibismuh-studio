// Actual isolated SQLite + actual Settings routes + hermetic provider transport.
// No external generation, source/customer keys, or paid requests.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
const mark="prov01"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_ENCRYPTION_KEY=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS="1";process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST="127.0.0.1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {upsertProviderCredential}=await import("../src/lib/ibismuh/settings");
const {POST,GET,PUT}=await import("../src/app/api/settings/ai/route");
const {POST:oldPost}=await import("../src/app/api/settings/route");
const {selectedCapability,getCapability}=await import("../src/lib/ibismuh/providers/settings");
const {assertSelectionLifecycle,selectionLifecycle}=await import("../src/lib/ibismuh/providers/lifecycle");
const {PROVIDERS_BY_CAPABILITY}=await import("../src/lib/ibismuh/providers/registry");
const {computeCapabilityReadiness}=await import("../src/lib/ibismuh/providers/status");
const {llmChat,llmVision,testLLM}=await import("../src/lib/ibismuh/llm");
const {visionComplete}=await import("../src/lib/ibismuh/providers/vision");
const {imageGenerate,togetherImage}=await import("../src/lib/ibismuh/providers/image");
const {ttsSynthesize,voicestudioTts}=await import("../src/lib/ibismuh/providers/tts");
const {imageToVideo}=await import("../src/lib/ibismuh/providers/video");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const orgs:string[]=[],users:string[]=[];
async function actor(suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});users.push(user.id);
 await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret);
 return {ctx:{organizationId:org.id,userId:user.id,role:"owner"},token};
}
const owner=await actor("owner"),foreign=await actor("foreign");
const req=(method:string,data?:unknown,token=owner.token)=>new NextRequest("http://localhost/api/settings/ai",{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(data===undefined?{}:{body:JSON.stringify(data)})});
const before=globalThis.fetch;let actual=0,stub=0;globalThis.fetch=async()=>{actual++;throw Error("External fetch prohibited");};
const image={prompt:"Fictional shape",size:"1024x1024"},voice={input:"Fictional test.",voice:"alloy",speed:1},i2v={prompt:"Fictional motion",imagePngBase64:"fixture"};
const refusedTransport=()=>{stub++;throw Error("Unwanted outbound adapter call")};
__installTestTransport(refusedTransport);
try{
 assert.deepEqual(Object.values(PROVIDERS_BY_CAPABILITY).map(rows=>rows.length),[12,18,5,12,11]);
 for(const [cap,providers] of Object.entries(PROVIDERS_BY_CAPABILITY)){
   for(const p of providers){
     const model=p.models.find(m=>m.lifecycle?.state==="wired-unverified")?.id??p.models[0]?.id??"";
     const choice={provider:p.id,model};
     const task=cap as keyof typeof PROVIDERS_BY_CAPABILITY;
     const verdict=selectionLifecycle(task,choice);
     if(verdict.state==="unavailable")await withCtx(owner.ctx,()=>assert.rejects(selectedCapability(task,choice)));
     else assert.equal((await withCtx(owner.ctx,()=>selectedCapability(task,choice))).provider,p.id);
     assert.equal(p.qualityStatus,"unverified");
   }
 }
 const former={provider:"openai",model:"dall-e-3",baseUrl:"https://api.openai.com/v1"};
 await db.userSetting.create({data:{userId:owner.ctx.userId,key:"ai.image",value:JSON.stringify(former)}});
 await withCtx(owner.ctx,()=>upsertProviderCredential(owner.ctx.userId,"image","openai",{baseUrl:former.baseUrl,apiKey:"fictional-not-a-provider-key"}));
 const saved=await db.providerCredential.findMany({where:{userId:owner.ctx.userId}});
 const historical=(await (await GET(req("GET"))).json()).capabilities.image;
 assert.equal(historical.model,"dall-e-3");assert.equal(historical.hasKey,true);assert.ok(!JSON.stringify(historical).includes("fictional-not-a-provider-key"));
 assert.equal((await (await GET(req("GET",undefined,foreign.token))).json()).capabilities.image.provider,"");
 assert.equal((await PUT(req("PUT",{capability:"image",provider:"openai",model:"DALL-E-2"}))).status,400);
 assert.equal((await PUT(req("PUT",{capability:"image",provider:"together",model:"BLACK-FOREST-LABS/FLUX.1-SCHNELL-FREE"}))).status,400);
 assert.equal((await withCtx(owner.ctx,()=>getCapability("image"))).model,"dall-e-3");
 assert.deepEqual(await db.providerCredential.findMany({where:{userId:owner.ctx.userId}}),saved);
 const r=computeCapabilityReadiness("image",{...former,hasKey:true});assert.equal(r.configurationReady,true);assert.equal(r.ready,false);assert.equal(r.verification,"not-tested");
 for(const [provider,model] of [["openai","DALL-E-3"],["openai",""],["together","black-forest-labs/FLUX.1-schnell-Free"],["together",""],["pollinations","flux"]]){
   await withCtx(owner.ctx,()=>assert.rejects(imageGenerate(image,{provider,model}),/retired|removed|explicit|replacement/i));
 }
 await assert.rejects(togetherImage(image,{provider:"together",model:""}),/retired/i);
 for(const p of ["groq","deepseek","mistral","xai","openrouter","ollama","lmstudio"]){
   await withCtx(owner.ctx,()=>assert.rejects(visionComplete({system:"fixture",user:"fixture",imagePngBase64:"fixture"},{provider:p,model:"fixture"}),/vision adapter/i));
 }
 for(const model of ["qwen/qwen3-32b","meta-llama/llama-4-scout-17b-16e-instruct","meta-llama/llama-4-maverick-17b-128e-instruct","deepseek-r1-distill-llama-70b"]){
   await withCtx(owner.ctx,()=>assert.rejects(selectedCapability("chat",{provider:"groq",model:model.toUpperCase()}),/retired/i));
 }
 // The legacy director/script wire must share the same lifecycle gate,
 // not bypass it via getCapability() and a raw compatible transport.
 const legacyChat={messages:[{role:"user",content:"Fictional source"}]};
 await db.userSetting.create({data:{userId:owner.ctx.userId,key:"ai.chat",value:JSON.stringify({provider:"groq",model:"qwen/qwen3-32b"})}});
 await withCtx(owner.ctx,()=>assert.rejects(llmChat(legacyChat),/retired/i));
 await withCtx(owner.ctx,()=>upsertProviderCredential(owner.ctx.userId,"chat","groq",{baseUrl:"https://api.groq.com/openai/v1",apiKey:["fixture","groq"].join("-")}));
 await db.userSetting.update({where:{userId_key:{userId:owner.ctx.userId,key:"ai.chat"}},data:{value:JSON.stringify({provider:"groq",model:"openai/gpt-oss-120b"})}});
 await withCtx(owner.ctx,()=>assert.rejects(llmVision(legacyChat),/vision adapter/i));
 await withCtx(owner.ctx,()=>assert.rejects(testLLM({provider:"openai",baseUrl:"https://api.openai.com/v1",model:"gpt-6-luna",apiKey:"fixture"}),/pricing/i));
 for(const model of ["","wan-ai/wan2.2-animate-2-14b","invented"]){
   await withCtx(owner.ctx,()=>assert.rejects(imageToVideo(i2v,{provider:"nvidia",model}),/supported self-hosted/i));
 }
 for(const model of ["tts-1","tts-1-hd","gpt-4o-mini-tts"]){
   assert.equal(selectionLifecycle("tts",{provider:"openai",model},Date.UTC(2027,0,5)).state,"retiring");
   assert.throws(()=>assertSelectionLifecycle("tts",{provider:"openai",model},Date.UTC(2027,0,6)),/retired/i);
 }
 assert.throws(()=>assertSelectionLifecycle("tts",{provider:"openai",model:"gpt-realtime"}),/Realtime is not implemented/);
 await assert.rejects(voicestudioTts(voice,{provider:"voicestudio",model:" OmniVoice "}),/non-commercial/i);
 await withCtx(owner.ctx,()=>assert.rejects(ttsSynthesize(voice,{provider:"voicestudio",model:"unknown-license"}),/unreviewed/i));
 const cloneId="voice_clone_"+mark;
 await db.voiceProfile.create({data:{organizationId:owner.ctx.organizationId,name:"Fictional clone",provider:"zhipu",providerVoiceId:cloneId}});
 await withCtx(owner.ctx,()=>assert.rejects(ttsSynthesize({...voice,voice:cloneId},{provider:"kokoro",model:"kokoro"}),/owning provider/i));
 await withCtx(foreign.ctx,()=>assert.rejects(ttsSynthesize({...voice,voice:cloneId},{provider:"kokoro",model:"kokoro"}),/ownership/i));
 for(const body of [
   {capability:"chat",provider:"openai",model:"gpt-6-luna",confirmCost:true},
   {capability:"chat",provider:"zai",model:"glm-4",apiKey:"fixture",confirmCost:true},
   {capability:"tts",provider:"heygen",model:"heygen-voice-1-turbo-free",confirmCost:true},
   {capability:"image",provider:"huggingface",model:"black-forest-labs/FLUX.1-schnell",confirmCost:true},
   {capability:"video",provider:"agnes",model:"agnes-video-2.5",confirmCost:true},
   {capability:"vision",provider:"groq",model:"openai/gpt-oss-120b",confirmCost:true},
   {capability:"image",provider:"together",model:"black-forest-labs/FLUX.1-schnell-Free",confirmCost:true}
 ]){
   for(const handler of [POST,oldPost]){
     const result=await (await handler(req("POST",body))).json();assert.equal(result.ok,false);assert.match(result.error,/pricing|retired|vision adapter/i);
   }
 }
 assert.equal(stub,0,"All retired, unsupported, unverified test and clone requests refused before wire");
 assert.equal(actual,0);
 // Preserve supported adapter wire contract without invoking a paid request.
 const synthetic=Buffer.alloc(1500,1);const seen:{url:string;payload:Record<string,unknown>}[]=[];
 __installTestTransport(async(url,init)=>{
   seen.push({url:String(url),payload:JSON.parse(String(init?.body))});
   return new Response(JSON.stringify({data:[{b64_json:synthetic.toString("base64")}]}),{headers:{"content-type":"application/json"}});
 });
 const got=await withCtx(owner.ctx,()=>imageGenerate(image,{provider:"openai",model:"gpt-image-1",apiKey:"fixture"}));
 assert.equal(got.length,1500);assert.equal(seen[0].payload.model,"gpt-image-1");assert.match(seen[0].url,/images\/generations$/);
 assert.equal((await db.userSetting.findUniqueOrThrow({where:{userId_key:{userId:owner.ctx.userId,key:"ai.image"}}})).value,JSON.stringify(former));
 assert.equal(actual,0);
 console.log("PROV01 actual SQLite/API + hermetic wire PASS: 58 capability entries, retirement and blank/typed bypass, vision no SDK fallthrough, clone tenant/owner and license refusal, unchanged historical keys, canonical/legacy cost gate, supported image wire preserved, zero external requests");
}finally{
 __installTestTransport(null);globalThis.fetch=before;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();
}
