// LM Studio compatibility is intentionally hermetic-only until separately
// qualified. Loopback is not proof of offline execution (LM Link can proxy).
import { canonicalStringify,sha256Hex } from "./canonical";
import { safeFetch,isHermeticNetGuardTransport } from "./net-guard";
import { ModelDirectionFailure,runWithinModelDeadline } from "./authored-slide-model-diagnostics";
import { COMPACT_SYSTEM_PROMPT,COMPACT_RESPONSE_SCHEMA,COMPACT_MAX_OUTPUT_TOKENS,COMPACT_MAX_RAW_BYTES,type CompactPlanningRequest } from "./authored-slide-compact-planning";
export const LMSTUDIO_DIRECTION_POLICY="sl02k-lmstudio-compact-hermetic-v1";
export const LMSTUDIO_ATTESTATION="offline-no-link-no-mcp-no-jit-preloaded";
export type LmStudioPin={modelKey:string;attestation:typeof LMSTUDIO_ATTESTATION};
const invalid=()=>{throw new ModelDirectionFailure("invalid-response");};
const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=="object"||Array.isArray(v))return invalid();return v as Record<string,unknown>;};
const id=(v:unknown):v is string=>typeof v==="string"&&/^[-\w.:/@]+$/.test(v)&&v.length<=160;
export function readLmStudioPin(model:string,rawKey:string|undefined,attestation:string|undefined):LmStudioPin|null{
  if(!id(model)||!id(rawKey)||attestation!==LMSTUDIO_ATTESTATION)return null;
  return {modelKey:rawKey,attestation};
}
export function verifyLmStudioLoadedModel(raw:unknown,model:string,pin:LmStudioPin):string{
  const models=obj(raw).models;if(!Array.isArray(models)||models.length>128)return invalid();
  const selected=models.map(obj).filter(m=>m.key===pin.modelKey);
  if(selected.length!==1)return invalid();
  const m=selected[0],instances=m.loaded_instances;
  if(m.type!=="llm"||m.format!=="gguf"||!Array.isArray(instances)||instances.length!==1)return invalid();
  const instance=obj(instances[0]),config=obj(instance.config);
  if(instance.id!==model||config.context_length!==8192)return invalid();
  // Optional remote indicators are not a reliable negative attestation; fail
  // closed on any supplied nonlocal/remote marker and never enable live here.
  for(const item of [m,instance,config])for(const key of ["remote","is_remote","lm_link","is_linked","remote_device","remoteDevice","source_device"]){if(item[key]!==undefined&&item[key]!==false&&item[key]!==null)return invalid();}
  // Identity only describes declared metadata, NOT measured weight bytes.
  return sha256Hex(canonicalStringify({modelKey:pin.modelKey,instanceId:model,contextLength:8192,format:m.format}));
}
export function buildLmStudioCompactBody(model:string,request:CompactPlanningRequest){
  return {model,messages:[{role:"system",content:COMPACT_SYSTEM_PROMPT},{role:"user",content:canonicalStringify(request)}],response_format:{type:"json_schema",json_schema:{name:"studio_compact_direction",strict:true,schema:COMPACT_RESPONSE_SCHEMA}},temperature:.2,max_tokens:COMPACT_MAX_OUTPUT_TOKENS,stream:false};
}
export function parseLmStudioCompactReply(response:unknown,model:string){
  const r=obj(response),usage=obj(r.usage);if(!Array.isArray(r.choices)||r.choices.length!==1)return invalid();
  const c=obj(r.choices[0]),message=obj(c.message),a=usage.prompt_tokens,b=usage.completion_tokens,t=usage.total_tokens,raw=message.content;
  if(r.model!==model||c.index!==0||c.finish_reason!=="stop"||message.role!=="assistant"||message.tool_calls!==undefined&&message.tool_calls!==null||message.function_call!==undefined&&message.function_call!==null||typeof raw!=="string"||Buffer.byteLength(raw)>COMPACT_MAX_RAW_BYTES||typeof a!=="number"||typeof b!=="number"||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<1||b>COMPACT_MAX_OUTPUT_TOKENS||a+b>8192||t!==a+b)return invalid();
  return {raw,promptTokens:a,resultTokens:b};
}
export async function invokeLmStudioCompact(origin:string,model:string,pin:LmStudioPin,request:CompactPlanningRequest,deadlineMs:number,parent:AbortSignal){
  // Never allow an environment switch, mock flag, or attestation alone to
  // dispatch. The installed test seam is process-private and production denied.
  if(process.env.NODE_ENV==="production"||!isHermeticNetGuardTransport())throw new ModelDirectionFailure("stale-input");
  const u=new URL(origin);if(u.origin!==origin||u.protocol!=="http:"||u.hostname!=="127.0.0.1"||!u.port||u.username||u.password)return invalid();
  const body=buildLmStudioCompactBody(model,request),wire=JSON.stringify(body);if(Buffer.byteLength(wire)>48000)return invalid();
  return runWithinModelDeadline(deadlineMs,parent,async signal=>{
    async function read(path:string,method:"GET"|"POST",data?:string){
      signal.throwIfAborted();
      if(!isHermeticNetGuardTransport())throw new ModelDirectionFailure("stale-input");
      let r:Response;
      try{r=await safeFetch(origin+path,{method,...(data===undefined?{}:{headers:{"Content-Type":"application/json"},body:data}),requireHermeticTransport:true,privateDestinations:["127.0.0.1"],maxRedirects:0,maxBytes:65536,timeoutMs:deadlineMs,signal});}
      catch(e){if(signal.aborted)throw signal.reason;if(e instanceof Error&&e.name==="TimeoutError")throw new ModelDirectionFailure("deadline");throw new ModelDirectionFailure("transport");}
      if(!r.ok)throw new ModelDirectionFailure("http-refusal",r.status);
      try{return await r.json();}catch{return invalid();}
    }
    const metadata=verifyLmStudioLoadedModel(await read("/api/v1/models","GET"),model,pin);
    const result=parseLmStudioCompactReply(await read("/v1/chat/completions","POST",wire),model);
    signal.throwIfAborted();
    return {...result,metadataFingerprint:metadata,wireRequestFingerprint:sha256Hex(wire)};
  });
}
