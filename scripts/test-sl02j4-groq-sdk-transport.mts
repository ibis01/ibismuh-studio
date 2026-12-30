import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sha256Hex} from "../src/lib/ibismuh/canonical";
import {buildGroqOfflineFixture,checkGroqOfflineMock,GROQ_OFFLINE_POLICY} from "../src/lib/ibismuh/authored-slide-groq-offline";
import {buildModelPlanningRequest,validateModelPlanningResult} from "../src/lib/ibismuh/authored-slide-model-planning";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import {__installTestTransport} from "../src/lib/ibismuh/net-guard";
import {runGroqSdkHermeticQualification,__groqSdkOneCallFixture,GroqNativeFailure,type GroqNativeAuthorityPort} from "../src/lib/ibismuh/authored-slide-groq-native-transport";
const raw=readFileSync(new URL("../validation/sl02c/edu-03-fixture.json",import.meta.url),"utf8");
const frozen=buildGroqOfflineFixture(raw),{rows,...input}=frozen.request.input;
const base:AuthoredSlideDirectionDraft={...input,script:rows.map(r=>r.narration).join(" "),version:1,method:"rule-based",draftFingerprint:frozen.request.baseDraftFingerprint,catalogFingerprint:"a".repeat(64),musicSuggestion:"off",warnings:[],rows:rows.map(({candidateOptions:_,...r})=>({...r,layout:r.steps?"steps":"statement",objective:"Explain the source.",visualBrief:"Review source.",candidates:[],timing:"estimated",motionSuggestion:"Restrained reveal.",variant:0}))};
const request=buildModelPlanningRequest(base);
const reply={rows:rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),evidenceQuote:r.narration,arc:r.role==="opening"?"hook":r.role==="closing"?"reflection":"explanation",objective:"Present the supplied idea",visualBrief:"Use a simple factual composition",motionSuggestion:"Restrained motion",visualTreatment:r.steps?"ordered-steps":"text",pacingRationale:"Leave time for the supplied narration",musicRationale:"Keep music off until review",candidateAssetIds:[]}))};
const envelope={model:GROQ_OFFLINE_POLICY.model,choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}],usage:{prompt_tokens:1386,completion_tokens:1506,total_tokens:2892}};
const revision="a".repeat(64),key="fictional-groq-sdk-fixture";
const old=globalThis.fetch,prior=process.env.NODE_ENV;
let actualSdkHeaders:Headers|null=null;
let external=0,calls=0,reads=0,consumes=0,semantic=0,uaObserved=false;
globalThis.fetch=async()=>{external++;throw Error("Global live network prohibited");};
Object.assign(process.env,{NODE_ENV:"test"});
function makeAuthority(mode:"ok"|"wrong-revision"|"bad-proof"|"consume-refused"="ok"):GroqNativeAuthorityPort{
 let consumed=false;return {
  async consume(id){consumes++;if(consumed||mode==="consume-refused")throw Error("already consumed");consumed=true;return{id:mode==="bad-proof"?"wrong":id,credentialRevisionRef:revision,consumed:true,charge:"uncertain",actualDispatch:false};},
  async readExactCredential(id,ref){reads++;assert.ok(consumed);assert.equal(id,"fictional-id");assert.equal(ref,revision);return{revision:mode==="wrong-revision"?"b".repeat(64):revision,key};},
 };
}
function args(authority=makeAuthority(),signal=new AbortController().signal){
 return{grantId:"fictional-id",expectedCredentialRevision:revision,fixtureText:raw,base,request,authority,signal,
 validateEditorial(value:unknown,actual:AuthoredSlideDirectionDraft,exact:typeof request){semantic++;checkGroqOfflineMock(raw,actual,value);const e=value as typeof envelope;return validateModelPlanningResult(actual,exact,e.choices[0].message.content,{provider:"groq",model:GROQ_OFFLINE_POLICY.model,modelDigest:GROQ_OFFLINE_POLICY.fixtureSha256,execution:"hermetic-mock"}).provenance.resultFingerprint;}
 };
}
function install(response:()=>Response|Promise<Response>){
 __installTestTransport(async(url,opts)=>{
  calls++;assert.equal(String(url),"https://api.groq.com/openai/v1/chat/completions");assert.equal(opts?.method,"POST");
  const headers=new Headers(opts?.headers as HeadersInit);assert.equal(headers.get("authorization"),`Bearer ${key}`);
  assert.equal(headers.get("x-stainless-retry-count"),"0");assert.match(headers.get("user-agent")??"",/Groq\/JS 1\.6\.0/);uaObserved=true;actualSdkHeaders=new Headers(headers);
  assert.equal(opts?.body,frozen.canonical);assert.equal(Buffer.byteLength(String(opts?.body)),6127);assert.equal(sha256Hex(String(opts?.body)),GROQ_OFFLINE_POLICY.canonicalSha256);
  assert.equal(opts?.redirect,"manual");return response();
 });
}
const json=(v:unknown)=>new Response(JSON.stringify(v),{headers:{"content-type":"application/json"}});
const rejects=async(p:Promise<unknown>,code:string,usage=false,status?:number)=>{
 await assert.rejects(p,e=>{assert.ok(e instanceof GroqNativeFailure);assert.equal(e.code,code);assert.equal(!!e.usage,usage);if(status!==undefined)assert.equal(e.status,status);assert.ok(!e.message.includes(key)&&!e.message.includes("private-secret-error"));return true;});
};
try{
 install(()=>json(envelope));const a=args();const receipt=await runGroqSdkHermeticQualification(a);
 assert.equal(receipt.execution,"official-sdk-hermetic-transport");assert.equal(receipt.actualDispatch,false);assert.equal(receipt.charge,"not-dispatched");assert.deepEqual(receipt.usage,{promptTokens:1386,completionTokens:1506,totalTokens:2892});assert.ok(uaObserved);assert.equal(calls,1);assert.equal(semantic,1);
 // Same durable service instance refuses duplicate consumption before secret/hook.
 await rejects(runGroqSdkHermeticQualification(a),"authority");
 assert.equal(reads,1);assert.equal(calls,1);
 for(const [mode,code] of [["wrong-revision","key-revision"],["bad-proof","authority"],["consume-refused","authority"]] as const){
  const c=calls;await rejects(runGroqSdkHermeticQualification(args(makeAuthority(mode))),code);assert.equal(calls,c);
 }
 for(const status of [400,403,429]){
  install(()=>new Response("private-secret-error",{status}));const c=calls;
  await rejects(runGroqSdkHermeticQualification(args()),"http-refusal",false,status);assert.equal(calls,c+1);
 }
 install(()=>new Response("ignored",{status:302,headers:{location:"https://example.test/"}}));let c=calls;
 await rejects(runGroqSdkHermeticQualification(args()),"redirect");assert.equal(calls,c+1);
 for(const response of [()=>new Response("{malformed",{headers:{"content-type":"application/json"}}),()=>new Response("x".repeat(65537),{headers:{"content-type":"application/json"}}),()=>new Response("x",{headers:{"content-type":"application/json","content-length":"65537"}})]){
  install(response);c=calls;await rejects(runGroqSdkHermeticQualification(args()),"invalid-response");assert.equal(calls,c+1);
 }
 for(const value of [{...envelope,usage:{prompt_tokens:2,completion_tokens:2049,total_tokens:2051}},{...envelope,model:"wrong"},{...envelope,choices:[{...envelope.choices[0],finish_reason:"length"}]}]){
  install(()=>json(value));await rejects(runGroqSdkHermeticQualification(args()),"invalid-response",true);
 }
 const bad=structuredClone(reply);bad.rows[0].headline="invented fact";
 install(()=>json({...envelope,choices:[{...envelope.choices[0],message:{role:"assistant",content:JSON.stringify(bad)}}]}));
 await rejects(runGroqSdkHermeticQualification(args()),"source-validation",true);
 // Second hook refused synchronously, no second transport even if first running.
 install(()=>json(envelope));const h=__groqSdkOneCallFixture(frozen.canonical,key,new AbortController().signal);
 assert.ok(actualSdkHeaders);const opts={method:"POST",body:frozen.canonical,headers:actualSdkHeaders};
 c=calls;const response=h("https://api.groq.com/openai/v1/chat/completions",opts);assert.throws(()=>h("https://api.groq.com/openai/v1/chat/completions",opts),/duplicate-hook/);await response;assert.equal(calls,c+1);
 // Parent abort during a non-cooperative local synthetic transport. No result.
 install(()=>new Promise(()=>{}));const ac=new AbortController();const pending=runGroqSdkHermeticQualification(args(makeAuthority(),ac.signal));setTimeout(()=>ac.abort(),25);
 await rejects(pending,"cancelled");
 let settleLate:((r:Response)=>void)|undefined;
 install(()=>new Promise(resolve=>{settleLate=resolve;}));const late=new AbortController();const beforeSemantic=semantic;
 const lateResult=runGroqSdkHermeticQualification(args(makeAuthority(),late.signal));
 const until=Date.now()+2000;while(!settleLate&&Date.now()<until)await new Promise(r=>setTimeout(r,1));assert.ok(settleLate);
 late.abort();await rejects(lateResult,"cancelled");settleLate(json(envelope));await new Promise(r=>setTimeout(r,10));assert.equal(semantic,beforeSemantic);
 // One real hard deadline on never-resolving hermetic transport, no retries.
 if(process.argv.includes("--deadline")){install(()=>new Promise(()=>{}));c=calls;const began=performance.now();await rejects(runGroqSdkHermeticQualification(args()),"deadline");assert.equal(calls,c+1);assert.ok(performance.now()-began>=59000);}
 // Actual usage remains observed when exceeding a smaller signed ceiling.
 install(()=>json(envelope));await rejects(runGroqSdkHermeticQualification({...args(),maxPromptTokens:1000}),"invalid-response",true);
 const beforeGate=calls;
 await rejects(runGroqSdkHermeticQualification(args({...makeAuthority(),verifyBeforeSend:async()=>{throw Error("rotated");}})),"authority");
 assert.equal(calls,beforeGate);
 const c0=calls,r0=reads,k0=consumes;
 process.env.GROQ_CUSTOM_HEADERS="X-Untrusted: private-secret-error";await rejects(runGroqSdkHermeticQualification(args()),"disabled");delete process.env.GROQ_CUSTOM_HEADERS;
 Object.assign(process.env,{NODE_ENV:"production"});await rejects(runGroqSdkHermeticQualification(args()),"disabled");Object.assign(process.env,{NODE_ENV:"test"});
 __installTestTransport(null);await rejects(runGroqSdkHermeticQualification(args()),"disabled");
 assert.equal(calls,c0);assert.equal(reads,r0);assert.equal(consumes,k0);assert.equal(external,0);
 console.log(JSON.stringify({ok:true,actualSdk:"1.6.0",officialUaObserved:uaObserved,wireBytes:6127,wireSha256:sha256Hex(frozen.canonical),hermeticHookCalls:calls,semanticChecks:semantic,authorityConsumes:consumes,fictionalCredentialReads:reads,actualProviderDispatches:0,externalGlobalFetches:external,hardDeadlineTested:process.argv.includes("--deadline")}));
}finally{__installTestTransport(null);globalThis.fetch=old;if(prior===undefined)Reflect.deleteProperty(process.env,"NODE_ENV");else Object.assign(process.env,{NODE_ENV:prior});delete process.env.GROQ_CUSTOM_HEADERS;}
