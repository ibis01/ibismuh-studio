// SL02I Phase A: mock-only qualification adapter. Deliberately no fetch,
// SDK, credential reader, provider registry, settings write or live toggle.
// The caller must inject an in-memory fictional transport in a test harness.
import {canonicalStringify,sha256Hex} from "./canonical";
import {buildGroqOfflineFixture,checkGroqOfflineMock,GROQ_OFFLINE_POLICY} from "./authored-slide-groq-offline";
import {buildModelPlanningRequest,validateModelPlanningResult} from "./authored-slide-model-planning";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import type {ModelPlanningRequest,ModelDirectionIdentity,ModelDirectionDraft} from "./authored-slide-model-contract";
import {runWithinModelDeadline} from "./authored-slide-model-diagnostics";

export const GROQ_NATIVE_FIXTURE_CAPABILITY = Object.freeze({
  provider:"groq",model:GROQ_OFFLINE_POLICY.model,profile:"groq-hermetic-v1",available:false,
  reason:"Groq requires a verified free-account dispatch grant before it can be selected. No external model dispatch is enabled.",
  verifiedSpendPermission:false,externalDispatchEnabled:false,
} as const);
const endpoint="https://api.groq.com/openai/v1/chat/completions";
const replyLimit=65536;
export type GroqHermeticFailureCode="fixture-mismatch"|"http-refusal"|"transport"|"deadline"|"invalid-response"|"source-validation";
export class GroqHermeticFailure extends Error {
  readonly status:number|null;
  constructor(readonly code:GroqHermeticFailureCode,status?:number){const safe=code==="http-refusal"&&typeof status==="number"&&Number.isInteger(status)&&status>=300&&status<=599?status:null;super("SL02I_MOCK_FAILURE:"+code+(safe===null?"":":"+safe));this.status=safe;this.name="GroqHermeticFailure";}
}
export type GroqMockRequest=Readonly<{endpoint:string;method:"POST";body:string;redirect:"error";attempt:1;deadlineMs:60000;maxResponseBytes:65536;credential:"fictional-fixture-only";signal:AbortSignal}>;
export type GroqMockTransport=(request:GroqMockRequest)=>Promise<Response>;
export function qualifyGroqSyntheticBase(fixtureText:string,base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest){
  // The signed actor draft stays local. The frozen synthetic baseline
  // used five-word headlines; current rule-based A may choose a longer
  // literal prefix. Allow ONLY those fixed complete-token prefixes for
  // the wire fixture, preserving the real base and every other field.
  const fixture=buildGroqOfflineFixture(fixtureText);
  if(base.rows.length!==fixture.request.input.rows.length||base.rows.some((r,i)=>r.variant!==0||r.candidates.length!==0||r.sceneRef!==fixture.request.input.rows[i].sceneRef||!(r.headline===fixture.request.input.rows[i].headline||r.headline.startsWith(fixture.request.input.rows[i].headline+" "))))throw new GroqHermeticFailure("fixture-mismatch");
  const projected={...base,draftFingerprint:fixture.request.baseDraftFingerprint,rows:base.rows.map((r,i)=>({...r,headline:fixture.request.input.rows[i].headline}))};
  if(request.scope!=="full"||canonicalStringify(buildModelPlanningRequest(base))!==canonicalStringify(request)||canonicalStringify(buildModelPlanningRequest(projected))!==canonicalStringify(fixture.request)||base.script!==fixture.request.input.rows.map(r=>r.narration).join(" "))throw new GroqHermeticFailure("fixture-mismatch");
  return{fixture,projected};
}
async function boundedResponse(response:Response,signal:AbortSignal):Promise<unknown>{
  if(!response.body||!response.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw new GroqHermeticFailure("invalid-response");
  const announced=response.headers.get("content-length");if(announced!==null&&(!/^\d+$/.test(announced)||Number(announced)>replyLimit))throw new GroqHermeticFailure("invalid-response");
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(!value)continue;size+=value.byteLength;if(size>replyLimit){void reader.cancel().catch(()=>undefined);throw new GroqHermeticFailure("invalid-response");}chunks.push(value);}}
  finally{reader.releaseLock();}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new GroqHermeticFailure("invalid-response");}
}
/** No actual network path. This returns a mock-labeled editorial draft bound
 * to the real signed local base; never claims actual hosted model weights. */
export async function invokeGroqHermeticFixture(fixtureText:string,base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest,signal:AbortSignal,send:GroqMockTransport){
  if(process.env.NODE_ENV==="production"||typeof send!=="function")throw new GroqHermeticFailure("fixture-mismatch");
  const {fixture,projected}=qualifyGroqSyntheticBase(fixtureText,base,request),started=performance.now();
  try{return await runWithinModelDeadline(GROQ_OFFLINE_POLICY.deadlineMs,signal,async child=>{
    const fixed:GroqMockRequest={endpoint,method:"POST",body:fixture.canonical,redirect:"error",attempt:1,deadlineMs:60000,maxResponseBytes:replyLimit,credential:"fictional-fixture-only",signal:child};
    let response:Response;try{response=await send(Object.freeze(fixed));}catch{if(child.aborted)throw child.reason;throw new GroqHermeticFailure("transport");}
    child.throwIfAborted();if(response.redirected||response.status>=300&&response.status<=399)throw new GroqHermeticFailure("http-refusal",response.status);
    if(!response.ok)throw new GroqHermeticFailure("http-refusal",response.status);
    const envelope=await boundedResponse(response,child);
    const e=envelope as {model?:unknown;choices?:{finish_reason?:unknown;message?:{role?:unknown;content?:unknown;tool_calls?:unknown;function_call?:unknown}}[];usage?:{prompt_tokens?:unknown;completion_tokens?:unknown;total_tokens?:unknown}}|null;
    const entry=e?.choices?.[0],message=entry?.message,prompt=e?.usage?.prompt_tokens,completion=e?.usage?.completion_tokens,total=e?.usage?.total_tokens;
    if(!e||e.model!==GROQ_OFFLINE_POLICY.model||!Array.isArray(e.choices)||e.choices.length!==1||entry?.finish_reason!=="stop"||message?.role!=="assistant"||typeof message.content!=="string"||message.tool_calls!==undefined||message.function_call!==undefined||typeof prompt!=="number"||typeof completion!=="number"||typeof total!=="number"||!Number.isSafeInteger(prompt)||!Number.isSafeInteger(completion)||!Number.isSafeInteger(total)||prompt<1||prompt>6144||completion<1||completion>2048||total!==prompt+completion||total>8192)throw new GroqHermeticFailure("invalid-response");
    try{checkGroqOfflineMock(fixtureText,projected,envelope);}catch{throw new GroqHermeticFailure("source-validation");}
    const parsed={choices:[{message:{content:message.content}}],usage:{prompt_tokens:prompt,completion_tokens:completion,total_tokens:total}};
    // Exact offline validator already checked envelope + shared semantic rules;
    // re-anchor result to actual local actor-bound source, never wire fixture ID.
    const identity:ModelDirectionIdentity={provider:"groq",model:GROQ_OFFLINE_POLICY.model,modelDigest:GROQ_OFFLINE_POLICY.fixtureSha256,execution:"hermetic-mock",usage:{promptTokens:parsed.usage.prompt_tokens,resultTokens:parsed.usage.completion_tokens,deadlineMs:60000}};
    let draft:ModelDirectionDraft;try{draft=validateModelPlanningResult(base,request,parsed.choices[0].message.content,identity);}catch{throw new GroqHermeticFailure("source-validation");}
    child.throwIfAborted();return{draft,execution:"hermetic-mock" as const,actualDispatch:false as const,verifiedSpendPermission:false as const,elapsedMs:Math.round(performance.now()-started),fixtureRequestFingerprint:fixture.request.requestFingerprint,wireRequestFingerprint:sha256Hex(fixture.canonical),promptFingerprint:GROQ_OFFLINE_POLICY.promptSha256,schemaFingerprint:GROQ_OFFLINE_POLICY.projectedSchemaSha256,usage:{promptTokens:parsed.usage.prompt_tokens,resultTokens:parsed.usage.completion_tokens,totalTokens:parsed.usage.total_tokens}};
  });}catch(e){if(signal.aborted)throw signal.reason;if(e instanceof GroqHermeticFailure)throw e;if(e instanceof Error&&e.message==="SL02B_FAILURE:deadline")throw new GroqHermeticFailure("deadline");throw new GroqHermeticFailure("transport");}
}
