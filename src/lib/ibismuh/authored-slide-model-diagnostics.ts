// SL02B local-only execution diagnostics. Never serialize raw provider/model
// errors, source text, headers, URLs, or stack traces into the user DTO.
export const MODEL_DEADLINE_MS=120_000;
export const MODEL_CPU_DEADLINE_MS=300_000;
export function modelDeadlineProfile(value:string|undefined):120000|300000|null{
  if(value===undefined||value===""||value==="standard")return MODEL_DEADLINE_MS;
  return value==="cpu-extended"?MODEL_CPU_DEADLINE_MS:null;
}
const FAILURE_MESSAGES={
  deadline:"The local model exceeded its configured inference deadline.",
  "http-refusal":"The local Ollama server returned an HTTP refusal.",
  transport:"The local model connection failed.",
  "invalid-response":"The local model did not return a complete, valid response.",
  "source-validation":"The model proposals did not pass the source and storyboard validation rules.",
  "stale-input":"The pinned configuration, draft, project revision, or eligible assets changed.",
  unknown:"Model direction did not complete.",
} as const;
export type ModelFailureCode=keyof typeof FAILURE_MESSAGES;
const known=(v:string):v is ModelFailureCode=>Object.prototype.hasOwnProperty.call(FAILURE_MESSAGES,v);
export class ModelDirectionFailure extends Error{
  readonly code:ModelFailureCode;readonly httpStatus?:number;
  constructor(code:ModelFailureCode,httpStatus?:number){
    // Fixed grammar only. A caller cannot smuggle arbitrary message content.
    const safeCode=known(code)?code:"unknown",status=safeCode==="http-refusal"&&Number.isInteger(httpStatus)&&typeof httpStatus==='number'&&httpStatus>=300&&httpStatus<=599?httpStatus:undefined;
    super("SL02B_FAILURE:"+safeCode+(status===undefined?"":":"+status));this.name="ModelDirectionFailure";this.code=safeCode;this.httpStatus=status;
  }
}
export function safeModelFailure(stored:string|null|undefined){
  const match=/^SL02B_FAILURE:([a-z-]+)(?::([345][0-9]{2}))?$/.exec(stored??"");
  const code=match&&known(match[1])?match[1]:"unknown";
  const httpStatus=code==="http-refusal"&&match?.[2]?Number(match[2]):null;
  return{code,httpStatus,message:FAILURE_MESSAGES[code]+(httpStatus===null?"":" HTTP "+httpStatus+".")+" No fallback or automatic retry occurred."};
}
/** Bound the entire operation, not just socket connection. A late result from
 * even a non-cooperative transport cannot resolve this promise or publish.
 * Parent cancellation is preserved so the existing lease/cancel fence wins.
 * Only production caller supplies a configured fixed profile; small durations
 * are usable by isolated tests without waiting minutes. */
export async function runWithinModelDeadline<T>(deadlineMs:number,parent:AbortSignal,operation:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  if(!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>MODEL_CPU_DEADLINE_MS)throw new ModelDirectionFailure("unknown");
  if(parent.aborted)throw parent.reason;
  const started=performance.now(),controller=new AbortController();
  const onParent=()=>controller.abort(parent.reason);
  parent.addEventListener("abort",onParent,{once:true});
  const timer=setTimeout(()=>controller.abort(new ModelDirectionFailure("deadline")),deadlineMs);
  let onAbort:()=>void=()=>{};
  try{
    const aborted=new Promise<never>((_,reject)=>{onAbort=()=>reject(controller.signal.reason);controller.signal.addEventListener("abort",onAbort,{once:true});if(controller.signal.aborted)onAbort();});
    const result=await Promise.race([aborted,Promise.resolve().then(()=>{controller.signal.throwIfAborted();return operation(controller.signal);})]);
    controller.signal.throwIfAborted();
    if(performance.now()-started>=deadlineMs)throw new ModelDirectionFailure("deadline");
    return result;
  }finally{
    clearTimeout(timer);parent.removeEventListener("abort",onParent);controller.signal.removeEventListener("abort",onAbort);
  }
}
