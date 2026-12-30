// Exact SDK transport: J5 fixture and J6 separately signed one-shot live mode.
// Production requires the server-owned configured authority and committed
// native lease/credential binding; a fixture or environment alone cannot send.
import Groq from "groq-sdk";
import type {ChatCompletionCreateParamsNonStreaming} from "groq-sdk/resources/chat/completions";
import {sha256Hex} from "./canonical";
import {GROQ_OFFLINE_POLICY} from "./authored-slide-groq-offline";
import {qualifyGroqSyntheticBase} from "./authored-slide-groq-hermetic";
import {runWithinModelDeadline} from "./authored-slide-model-diagnostics";
import {safeFetch,isHermeticNetGuardTransport,UrlGuardError} from "./net-guard";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import type {LiveGroqRuntime} from "./providers/groq-director-live-runtime";
import type {ModelPlanningRequest} from "./authored-slide-model-contract";

const endpoint="https://api.groq.com/openai/v1/chat/completions";
const bodyBytes=6127,replyBytes=65536,deadlineMs=60000;
export const GROQ_SDK_VERSION="1.6.0";
export type GroqSdkUsage={promptTokens:number;completionTokens:number;totalTokens:number};
export type GroqNativeFailureCode="disabled"|"authority"|"key-revision"|"wire"|"duplicate-hook"|"http-refusal"|"redirect"|"deadline"|"cancelled"|"transport"|"invalid-response"|"source-validation";
export class GroqNativeFailure extends Error {
 readonly status:number|null;
 constructor(readonly code:GroqNativeFailureCode,readonly usage:GroqSdkUsage|null=null,status?:number){
  const safe=code==="http-refusal"&&Number.isInteger(status)&&Number(status)>=300&&Number(status)<=599?Number(status):null;
  super("SL02J4_FAILURE:"+code+(safe===null?"":":"+safe));this.name="GroqNativeFailure";this.status=safe;
 }
}
const fail=(code:GroqNativeFailureCode,usage:GroqSdkUsage|null=null,status?:number):never=>{throw new GroqNativeFailure(code,usage,status);};
/** Future server-owned trusted boundary. These are not HTTP/client DTOs or
 * bearer permits. One service call consumes the durable authority exactly
 * once; readExactCredential must bind the same key revision atomically.
 * This isolated checkpoint tests only fictional callbacks. */
export interface GroqNativeAuthorityPort {
 consume(id:string):Promise<{id:string;credentialRevisionRef:string;consumed:true;charge:"uncertain";actualDispatch:false}>;
 readExactCredential(id:string,revision:string):Promise<{revision:string;key:string}>;
 verifyBeforeSend?:()=>Promise<void>;
}
export type GroqExternalProvenance={execution:"configured-external-sdk";provider:"groq";model:typeof GROQ_OFFLINE_POLICY.model;sdkVersion:typeof GROQ_SDK_VERSION;modelWeightsDigest:null;actualDispatch:true;charge:"uncertain";wireRequestFingerprint:string;usage:GroqSdkUsage|null};
// Future external provenance is deliberately NOT a ModelDirectionIdentity.
// The hermetic receipt cannot be converted into a real dispatch or model weight digest.
export type GroqSdkFixtureReceipt=Readonly<{execution:"official-sdk-hermetic-transport";provider:"groq";model:typeof GROQ_OFFLINE_POLICY.model;sdkVersion:typeof GROQ_SDK_VERSION;actualDispatch:false;charge:"not-dispatched";wireRequestFingerprint:string;usage:GroqSdkUsage;resultFingerprint:string;semanticValidated:true;elapsedMs:number}>;
function enabledOnlyInHermeticFixture(){
 if(process.env.NODE_ENV!=="test"||!isHermeticNetGuardTransport())fail("disabled");
 // SDK independently reads GROQ_CUSTOM_HEADERS; explicitly refuse all
 // external config overrides, never read or print their values.
 if(process.env.GROQ_CUSTOM_HEADERS!==undefined||process.env.GROQ_BASE_URL!==undefined||process.env.GROQ_LOG!==undefined)fail("disabled");
}
function assertLiveTransport(){
 if(process.env.NODE_ENV==="test"||isHermeticNetGuardTransport()||process.env.GROQ_CUSTOM_HEADERS!==undefined||process.env.GROQ_BASE_URL!==undefined||process.env.GROQ_LOG!==undefined)fail("disabled");
}
function usageOf(value:unknown):GroqSdkUsage|null{
 if(!value||typeof value!=="object")return null;
 const u=value as Record<string,unknown>,p=u.prompt_tokens,c=u.completion_tokens,t=u.total_tokens;
 if(typeof p!=="number"||typeof c!=="number"||typeof t!=="number"||![p,c,t].every(Number.isSafeInteger)||p<1||c<1||t!==p+c)return null;
 return{promptTokens:p,completionTokens:c,totalTokens:t};
}
async function boundedJson(response:Response,signal:AbortSignal):Promise<{bytes:Uint8Array;envelope:unknown}>{
 if(!response.body||!response.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail("invalid-response");
 const declared=response.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>replyBytes))fail("invalid-response");
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let count=0;
 try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(!value)continue;count+=value.byteLength;if(count>replyBytes){void reader.cancel().catch(()=>undefined);fail("invalid-response");}chunks.push(value);}}
 catch{signal.throwIfAborted();fail("invalid-response");}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks);
 try{return{bytes,envelope:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))};}catch{return fail("invalid-response");}
}
async function abortable<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{
 let abort=()=>{};
 try{
  const ended=new Promise<never>((_,reject)=>{abort=()=>reject(new GroqNativeFailure("cancelled"));signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();});
  return await Promise.race([work,ended]);
 }finally{signal.removeEventListener("abort",abort);}
}
type HookCapture={called:boolean;failure:GroqNativeFailure|null;usage:GroqSdkUsage|null;envelope:unknown};
function oneCallSdkFetch(canonical:string,key:string,signal:AbortSignal,capture:HookCapture,verifyBeforeSend?:()=>Promise<void>,live=false):typeof fetch{
 return(input,init)=>{
  // Synchronous gate; even a concurrent second callback cannot dispatch.
  if(capture.called){capture.failure=new GroqNativeFailure("duplicate-hook",capture.usage);throw capture.failure;}
  capture.called=true;
  const refuse=(code:GroqNativeFailureCode,status?:number):never=>{capture.failure=new GroqNativeFailure(code,capture.usage,status);throw capture.failure;};
  if(live)assertLiveTransport();else enabledOnlyInHermeticFixture();
  if(!(typeof input==="string"||input instanceof URL)||String(input)!==endpoint||init?.method!=="POST"||typeof init.body!=="string"||Buffer.byteLength(init.body)!==bodyBytes||init.body!==canonical||sha256Hex(init.body)!==GROQ_OFFLINE_POLICY.canonicalSha256)refuse("wire");
  const headers=new Headers(init.headers);
  if(headers.get("authorization")!==`Bearer ${key}`||!headers.get("content-type")?.toLowerCase().startsWith("application/json")||headers.get("x-stainless-retry-count")!=="0"||!headers.get("user-agent")||headers.has("cookie")||headers.has("proxy-authorization"))refuse("wire");
  // No synthetic UA or custom headers, only the actual official SDK.
  const forwarded=Object.fromEntries(headers.entries());
  return (async()=>{
   const combined=init.signal?AbortSignal.any([signal,init.signal]):signal;
   try{
    combined.throwIfAborted();
    if(verifyBeforeSend){try{await abortable(verifyBeforeSend(),combined);}catch{combined.throwIfAborted();return refuse("authority");}}
    combined.throwIfAborted();if(live)assertLiveTransport();
    const flight=safeFetch(endpoint,{method:"POST",body:canonical,headers:forwarded,timeoutMs:deadlineMs,maxBytes:replyBytes,maxRedirects:0,allowPrivateHosts:false,signal:combined});
    // If a non-cooperative transport returns after cancellation, discard
    // its body and never leave the SDK waiting on the late result.
    void flight.then(r=>{if(combined.aborted)void r.body?.cancel().catch(()=>undefined);},()=>undefined);
    const response=await abortable(flight,combined);if(live)assertLiveTransport();
    if(response.status>=300&&response.status<400||response.redirected)refuse("redirect");
    if(!response.ok){void response.body?.cancel().catch(()=>undefined);refuse("http-refusal",response.status);}
    const decoded=await abortable(boundedJson(response,combined),combined);
    // Observe even a semantically invalid response's legitimate usage first.
    capture.envelope=decoded.envelope;
    capture.usage=usageOf((decoded.envelope as {usage?:unknown}|null)?.usage);
    combined.throwIfAborted();
    return new Response(decoded.bytes as BodyInit,{status:200,headers:{"content-type":"application/json"}});
   }catch(e){
    if(capture.failure)throw capture.failure;
    if(combined.aborted)refuse(signal.aborted?"cancelled":"deadline");
    if(e instanceof GroqNativeFailure){capture.failure=e;throw e;}
    if(e instanceof UrlGuardError){
      if(e.message.startsWith("Too many redirects"))refuse("redirect");
      if(/limit|exceeded/i.test(e.message))refuse("invalid-response");
    }
    return refuse("transport");
   }
  })();
 };
}
/** Explicitly test-only inspection of synchronous second-hook gate; the
 * closure itself additionally requires a currently installed hermetic seam. */
export function __groqSdkOneCallFixture(canonical:string,key:string,signal:AbortSignal){
 enabledOnlyInHermeticFixture();const capture:HookCapture={called:false,failure:null,usage:null,envelope:null};
 return oneCallSdkFetch(canonical,key,signal,capture);
}
/** Shared exact official SDK implementation. It calls durable consume
 * itself; the separate live wrapper supplies only the configured server
 * authority. The hermetic wrapper can never label a fixture actual dispatch. */
type SdkArgs={
 grantId:string;expectedCredentialRevision:string;maxPromptTokens?:number;fixtureText:string;base:AuthoredSlideDirectionDraft;request:ModelPlanningRequest;authority:GroqNativeAuthorityPort;signal:AbortSignal;
 validateEditorial:(envelope:unknown,base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest)=>string;
};
export type GroqSdkLiveReceipt=Readonly<Omit<GroqSdkFixtureReceipt,"execution"|"actualDispatch"|"charge">&{execution:"configured-external-sdk";actualDispatch:true;charge:"uncertain";modelWeightsDigest:null}>;
async function runSdkQualification(args:SdkArgs,live:boolean):Promise<GroqSdkFixtureReceipt|GroqSdkLiveReceipt>{
 if(live)assertLiveTransport();else enabledOnlyInHermeticFixture();
 if(args.signal.aborted)fail("cancelled");
 let fixture:ReturnType<typeof qualifyGroqSyntheticBase>["fixture"];try{fixture=qualifyGroqSyntheticBase(args.fixtureText,args.base,args.request).fixture;}catch{return fail("wire");}
 const promptCeiling=args.maxPromptTokens??6144;
 if(!Number.isSafeInteger(promptCeiling)||promptCeiling<1||promptCeiling>6144||!/^[a-f0-9]{64}$/.test(args.expectedCredentialRevision)||!args.grantId)fail("authority");
 const started=performance.now(),capture:HookCapture={called:false,failure:null,usage:null,envelope:null};
 try{
  return await runWithinModelDeadline(deadlineMs,args.signal,async signal=>{
   let proof:Awaited<ReturnType<GroqNativeAuthorityPort["consume"]>>;
   try{proof=await args.authority.consume(args.grantId);}catch{return fail("authority");}
   if(proof.id!==args.grantId||proof.consumed!==true||proof.actualDispatch!==false||proof.charge!=="uncertain"||proof.credentialRevisionRef!==args.expectedCredentialRevision)fail("authority");
   signal.throwIfAborted();
   let exact:Awaited<ReturnType<GroqNativeAuthorityPort["readExactCredential"]>>;
   try{exact=await args.authority.readExactCredential(proof.id,proof.credentialRevisionRef);}catch{return fail("key-revision");}
   // The fixture may never carry a real credential.
   if(exact.revision!==proof.credentialRevisionRef||(live?(!exact.key||exact.key==="fictional-groq-sdk-fixture"):exact.key!=="fictional-groq-sdk-fixture"))fail("key-revision");
   signal.throwIfAborted();if(live)assertLiveTransport();else enabledOnlyInHermeticFixture();
   const client=new Groq({apiKey:exact.key,baseURL:"https://api.groq.com",maxRetries:0,timeout:deadlineMs,logLevel:"off",fetch:oneCallSdkFetch(fixture.canonical,exact.key,signal,capture,args.authority.verifyBeforeSend,live)});
   await client.chat.completions.create(JSON.parse(fixture.canonical) as ChatCompletionCreateParamsNonStreaming,{signal});
   if(capture.failure)throw capture.failure;
   signal.throwIfAborted();
   const e=capture.envelope as {model?:unknown;choices?:{finish_reason?:unknown;message?:{role?:unknown;content?:unknown;tool_calls?:unknown;function_call?:unknown}}[]}|null;
   const entry=e?.choices?.[0],m=entry?.message;
   const usage=capture.usage;
   if(!capture.called||!usage||usage.promptTokens>promptCeiling||usage.completionTokens>2048||usage.totalTokens>8192||e?.model!==GROQ_OFFLINE_POLICY.model||!Array.isArray(e.choices)||e.choices.length!==1||entry?.finish_reason!=="stop"||m?.role!=="assistant"||typeof m.content!=="string"||m.tool_calls!==undefined||m.function_call!==undefined)return fail("invalid-response",usage);
   let result:string;try{result=args.validateEditorial(capture.envelope,args.base,args.request);}catch{return fail("source-validation",capture.usage);}
   if(!/^[a-f0-9]{64}$/.test(result))fail("source-validation",capture.usage);
   signal.throwIfAborted();
   const common={provider:"groq" as const,model:GROQ_OFFLINE_POLICY.model,sdkVersion:GROQ_SDK_VERSION as typeof GROQ_SDK_VERSION,wireRequestFingerprint:GROQ_OFFLINE_POLICY.canonicalSha256,usage,resultFingerprint:result,semanticValidated:true as const,elapsedMs:Math.round(performance.now()-started)};
   return live?{...common,execution:"configured-external-sdk",actualDispatch:true,charge:"uncertain",modelWeightsDigest:null}:{...common,execution:"official-sdk-hermetic-transport",actualDispatch:false,charge:"not-dispatched"};
  });
 }catch(e){
  if(args.signal.aborted)throw new GroqNativeFailure("cancelled",capture.usage);
  if(e instanceof Error&&e.message==="SL02B_FAILURE:deadline")throw new GroqNativeFailure("deadline",capture.usage);
  if(capture.failure)throw capture.failure;
  if(e instanceof GroqNativeFailure)throw e;
  // SDK errors can include response/body/headers. Never return or log them.
  throw new GroqNativeFailure("transport",capture.usage);
 }
}

export async function runGroqSdkHermeticQualification(args:SdkArgs):Promise<GroqSdkFixtureReceipt>{
 const result=await runSdkQualification(args,false);if(result.execution!=="official-sdk-hermetic-transport")return fail("disabled");return result;
}
// Server-owned runtime identity is checked before consume, never accepts
// an independently forged port as production authority.
export async function runGroqSdkLiveQualification(args:Omit<SdkArgs,"authority">&{authorityInstance:LiveGroqRuntime["authority"];checkInputs:Parameters<LiveGroqRuntime["authority"]["consumeNativeJob"]>[1]}):Promise<GroqSdkFixtureReceipt|GroqSdkLiveReceipt>{
 const {configuredGroqLiveRuntime}=await import("./providers/groq-director-live-runtime");const runtime=configuredGroqLiveRuntime();if(!runtime||runtime.authority!==args.authorityInstance)return fail("disabled");
 const authority:GroqNativeAuthorityPort={consume:id=>runtime.authority.consumeNativeJob(id,args.checkInputs),readExactCredential:(id,revision)=>runtime.authority.readExactNativeCredential(id,revision,args.checkInputs),verifyBeforeSend:()=>runtime.authority.verifyNativeDispatch(args.grantId,args.expectedCredentialRevision,args.checkInputs)};
 return runSdkQualification({...args,authority},runtime.mode==="live");
}
