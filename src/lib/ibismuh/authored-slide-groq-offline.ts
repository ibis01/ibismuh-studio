// SL02C offline qualification only. No SDK, credentials, endpoint, network,
// production registration, external spend permit, provider selection or jobs.
// Only the already-approved public synthetic fixture is admitted; this module
// cannot accept a creator's actual project as an external request.
import {canonicalStringify,sha256Hex} from "./canonical";
import {MODEL_DIRECTION_ARCS_BY_ROLE} from "./authored-slide-model-contract";
import type {ModelPlanningRequest} from "./authored-slide-model-contract";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import {buildModelPlanningRequest,MODEL_DIRECTION_RESPONSE_SCHEMA,validateModelPlanningResult} from "./authored-slide-model-planning";

export const GROQ_OFFLINE_POLICY = Object.freeze({
  capability: "sl02c-groq-offline-fixture-v1", provider: "groq", model: "openai/gpt-oss-120b",
  externalDispatchEnabled: false, productionSelectionEnabled: false, verifiedSpendPermission: false,
  fixtureSha256: "c3ba0c8a2b3c5ec7f116a2933ba5bf874bb35d8c46a95aed4136e6431b250bf4",
  originalSchemaSha256: "b9d70023549ff94de9d39f6231d32a97928c797dd93fbb7f7b9b459a6e1788df",
  projectedSchemaSha256: "9e8758ccb6f5931e6b1d05525c32ce0745b62cf3226e5e0fc43af20687f49ec9",
  previousCanonicalSha256: "5d2d21971681e40e7c5aeed94de6aef00c4d20a22d21eecb99ab341f2d65bd60",
  promptSha256: "0b0ca7898755d7f1904736710d0d0d629ab47215954dfc1cdd5d13045dee45d7",
  canonicalSha256: "8249306c7ed4b2a41f2b86f7dc7395b3612b0e8bf1c6e1033129279331bda8f0",
  maxCompletionTokens: 2048, deadlineMs: 60000, requestBytesLimit: 6500, attempts: 1,
} as const);
const policy=GROQ_OFFLINE_POLICY;
const check=(value:unknown,message:string):void=>{if(!value)throw new Error("Groq offline fixture refused: "+message);};
const hash=(value:unknown)=>sha256Hex(canonicalStringify(value));

/** Exact, known provider limitation only. Never modify the shared local schema. */
export function projectGroqOfflineSchema(){
  check(hash(MODEL_DIRECTION_RESPONSE_SCHEMA)===policy.originalSchemaSha256,"local schema changed; re-qualify");
  const schema=JSON.parse(canonicalStringify(MODEL_DIRECTION_RESPONSE_SCHEMA));
  const node=schema.properties.rows.items.properties.candidateAssetIds;
  check(node.uniqueItems===true,"expected unsupported uniqueItems keyword");
  delete node.uniqueItems;
  check(hash(schema)===policy.projectedSchemaSha256,"projected schema changed");
  const reversal=structuredClone(schema);
  reversal.properties.rows.items.properties.candidateAssetIds.uniqueItems=true;
  check(canonicalStringify(reversal)===canonicalStringify(MODEL_DIRECTION_RESPONSE_SCHEMA),"more than one schema keyword changed");
  return schema;
}

type Fixture={briefId:string;request:ModelPlanningRequest;system:string;schema:unknown;schemaFingerprint:string;promptFingerprint:string;requestFingerprint:string};
function readFixture(fixtureText:string):Fixture{
  check(Buffer.byteLength(fixtureText)<=6500&&sha256Hex(fixtureText)===policy.fixtureSha256,"not exact frozen synthetic edu-03");
  const f=JSON.parse(fixtureText) as Fixture;
  const {requestFingerprint,...body}=f.request;
  check(f.briefId==="edu-03"&&f.request.scope==="full"&&requestFingerprint===f.requestFingerprint&&hash(body)===requestFingerprint,"synthetic request identity changed");
  check(hash(f.schema)===policy.originalSchemaSha256&&f.schemaFingerprint===policy.originalSchemaSha256&&sha256Hex(f.system)===f.promptFingerprint,"fixture source changed");
  const rows=f.request.input.rows;
  check(rows.length===8&&rows.every(row=>row.candidateOptions.length===0)&&rows.reduce((n,row)=>n+row.durationMs,0)===64000,"fixture bounds changed");
  return f;
}

/** Returns the fixed synthetic request's canonical bytes for offline comparison.
 * No code here can send those bytes or authorize a provider call. */
export function buildGroqOfflineFixture(fixtureText:string){
  const f=readFixture(fixtureText);
  const roleMap=Object.entries(MODEL_DIRECTION_ARCS_BY_ROLE).map(([role,arcs])=>
    f.request.input.rows.filter(r=>r.role===role).map(r=>r.sceneRef).join(",")+": "+[...arcs].sort().join("/")).join("; ");
  const prompt=f.system+`\nHEADLINES: 2–5 contiguous words copied exactly from the row evidence and source; target ≤40 characters, never the whole narration. Example: headline "a paper card,"; evidence "The collection contains a paper card, a wooden block, a metal spoon and a plastic lid.". Verify every headline fits 80 characters and the exact source. ARCS: choose one from the exact scene-specific choices: ${roleMap}. All eight rows in source order, no extra fields or invented claims.`;
  check(sha256Hex(prompt)===policy.promptSha256,"prompt changed; re-qualify");
  const payload={model:policy.model,stream:false,temperature:.2,reasoning_effort:"low",max_completion_tokens:policy.maxCompletionTokens,
    messages:[{role:"system",content:prompt},{role:"user",content:canonicalStringify(f.request)}],
    response_format:{type:"json_schema",json_schema:{name:"ibismuh_director_probe",strict:true,schema:projectGroqOfflineSchema()}}};
  const canonical=canonicalStringify(payload);
  check(Buffer.byteLength(canonical)<=policy.requestBytesLimit&&sha256Hex(canonical)===policy.canonicalSha256,"wire contract changed; re-qualify");
  const prior=structuredClone(payload);prior.messages[0].content=f.system;
  check(hash(prior)===policy.previousCanonicalSha256,"more than system prompt changed");
  return {canonical,request:f.request,mode:"offline-only" as const};
}

/** Evaluate only a synthetic/mock reply already held in memory. No actual
 * provider execution identity or production draft is minted. */
export function checkGroqOfflineMock(fixtureText:string,base:AuthoredSlideDirectionDraft,envelope:unknown){
  const {request}=buildGroqOfflineFixture(fixtureText);
  check(canonicalStringify(buildModelPlanningRequest(base))===canonicalStringify(request),"base does not reconstruct exact frozen synthetic request");
  check(envelope!==null&&typeof envelope==="object"&&!Array.isArray(envelope),"invalid response envelope");
  const e=envelope as {model?:unknown;choices?:{finish_reason?:unknown;message?:{role?:unknown;content?:unknown;tool_calls?:unknown;function_call?:unknown}}[];usage?:{prompt_tokens?:unknown;completion_tokens?:unknown;total_tokens?:unknown}};
  check(e.model===policy.model&&Array.isArray(e.choices)&&e.choices.length===1&&e.choices[0]?.finish_reason==="stop","wrong model or incomplete response");
  const message=e.choices?.[0]?.message;
  if(message?.role!=="assistant"||message.tool_calls!==undefined||message.function_call!==undefined||typeof message.content!=="string")throw new Error("Groq offline fixture refused: unexpected tool action or malformed content");
  const prompt=e.usage?.prompt_tokens,completion=e.usage?.completion_tokens,total=e.usage?.total_tokens;
  check(typeof prompt==="number"&&typeof completion==="number"&&typeof total==="number"&&Number.isSafeInteger(prompt)&&Number.isSafeInteger(completion)&&Number.isSafeInteger(total)&&prompt>0&&completion>0&&completion<=policy.maxCompletionTokens&&total===prompt+completion,"invalid token receipt");
  // The digest below identifies this mock fixture contract, not the actual
  // hosted model's unavailable weights. Do not publish a model draft.
  const result=validateModelPlanningResult(base,request,message.content,{provider:policy.provider,model:policy.model,modelDigest:policy.fixtureSha256,execution:"hermetic-mock"});
  return {execution:"hermetic-mock" as const,requestFingerprint:request.requestFingerprint,resultFingerprint:result.provenance.resultFingerprint,sceneCount:result.rows.length,reviewStatus:result.reviewStatus};
}
