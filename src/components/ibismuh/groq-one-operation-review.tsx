"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import type {AuthoredSlideDirectionDraft} from "@/lib/ibismuh/authored-slide-direction-contract";
const endpoint="/api/videos/authored-slides/direction/groq-qualification",phrase="AUTHORIZE_ONE_LIVE_GROQ_REQUEST";
type Context={available:boolean;mode?:"live"|"live-fixture";active?:{id:string;expiresAtMs:number;phase:string}|null;context?:Record<string,unknown>|null;operation?:{id:string;grantDigest:string;phase:string;expiresAtMs:number;billing:{state:string;actualMicroUsd:number|null;verified:boolean}}|null};
type Review={reviewDigest:string;model:string;wireDigest:string;credentialRevisionRef:string;accountRef:string;projectRef:string;promptTokenCeiling:number;expiresAtMs:number;plan:"free";providerQuota:"UNKNOWN_PROVIDER_ENFORCED";charge:"unverified"};
async function invoke<T>(payload?:unknown):Promise<T>{
 const response=await fetch(endpoint,{cache:"no-store",...(payload===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)})});const value=await response.json().catch(()=>({}));if(!response.ok)throw Error((typeof value.error==="string"?value.error:"Reviewed authority unavailable")+(value.code==="fixture-mismatch"&&Array.isArray(value.fields)?" Fields: "+value.fields.join(", "):""));return value as T;
}
export function GroqOneOperationReview({base,disabled,onAuthorized}:{base:AuthoredSlideDirectionDraft;disabled:boolean;onAuthorized:()=>Promise<void>}){
 const [context,setContext]=useState<Context|null>(null),[signed,setSigned]=useState(""),[review,setReview]=useState<Review|null>(null),[confirm,setConfirm]=useState(""),[billing,setBilling]=useState(""),[busy,setBusy]=useState(false),[preflightReady,setPreflightReady]=useState(false),[error,setError]=useState<string|null>(null);
 const mounted=useRef(false);useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let alive=true;void invoke<Context>().then(c=>{if(alive)setContext(c);}).catch(()=>{});return()=>{alive=false;};},[]);
 const changed=(v:string)=>{setSigned(v);setReview(null);setConfirm("");};
 async function preflight(){
  if(disabled||busy)return;setBusy(true);setError(null);setPreflightReady(false);setReview(null);setConfirm("");
  try{await invoke({action:"preflight",baseDraft:base,expectedFingerprint:base.draftFingerprint});if(mounted.current)setPreflightReady(true);}
  catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Qualification preflight refused");}finally{if(mounted.current)setBusy(false);}
 }
 async function submit(issue:boolean){
  if(disabled||busy||!signed||issue&&(!review||confirm!==phrase))return;
  setBusy(true);setError(null);
  try{
   const raw=JSON.parse(signed),baseFields={review:raw,baseDraft:base,expectedFingerprint:base.draftFingerprint};
   if(issue&&review){await invoke({action:"issue",...baseFields,confirmation:{action:phrase,reviewDigest:review.reviewDigest}});if(!mounted.current)return;setReview(null);setConfirm("");setSigned("");const next=await invoke<Context>();if(!mounted.current)return;setContext(next);await onAuthorized();}
   else{const next=await invoke<Review>({action:"inspect",...baseFields});if(!mounted.current)return;setReview(next);setConfirm("");}
  }catch(e){if(mounted.current){setReview(null);setConfirm("");setError(e instanceof Error?e.message:"Signed review refused");}}finally{if(mounted.current)setBusy(false);}
 }
 async function manage(settle:boolean){
  const operation=context?.operation;if(!operation||busy||settle&&!billing.trim())return;setBusy(true);setError(null);
  try{await invoke({action:settle?"settle":"revoke",operationId:operation.id,...(settle?{billingReview:JSON.parse(billing)}:{})});if(!mounted.current)return;setBilling("");const next=await invoke<Context>();if(!mounted.current)return;setContext(next);await onAuthorized();}catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Operation update refused");}finally{if(mounted.current)setBusy(false);}
 }
 if(!context?.available)return null;
 return <section aria-label="Reviewed one-shot Groq authorization" className="min-w-0 rounded-xl border border-primary/25 p-3 space-y-3">
  <div><h4 className="font-semibold text-sm">One reviewed Groq qualification</h4><p className="text-xs text-muted-foreground">Only the exact public EDU-03 synthetic brief, one request, no fallback or retries. Not general provider enable. {context.mode==="live-fixture"?"Fictional contract test, no external request.":"The operator must independently review the Free account, current key revision and entitlement. Charge remains unverified until independent billing evidence."}</p></div>
  {context.operation?<div className="space-y-2 rounded border p-2 text-xs" aria-label="One operation status"><p role="status">Operation {context.operation.phase} · {context.operation.billing.verified?`Independently verified charge: ${context.operation.billing.actualMicroUsd} micro-USD`:"Charge unverified"}</p><p className="break-all">Operation {context.operation.id}</p><p className="break-all">Grant {context.operation.grantDigest}</p>{context.active&&<p className="text-primary">Available until {new Date(context.active.expiresAtMs).toLocaleTimeString()}. Authorization itself does not send a request.</p>}{["reviewed","reserved"].includes(context.operation.phase)&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void manage(false)}>Revoke unused operation</Button>}{context.operation.phase==="consumed"&&!context.operation.billing.verified&&<><label className="grid gap-1">Independent signed billing review (never paste a provider key)<textarea aria-label="Independent billing review" value={billing} onChange={e=>setBilling(e.target.value)} rows={3} maxLength={12000} className="w-full min-w-0 rounded border bg-background p-2 font-mono"/></label><Button type="button" size="sm" variant="outline" disabled={busy||!billing.trim()} onClick={()=>void manage(true)}>Record independent billing review</Button></>}</div>:<>
   {context.context&&<details className="min-w-0 text-xs"><summary>Operator review context (metadata, not a credential)</summary><textarea aria-label="Operator review context" readOnly value={JSON.stringify(context.context,null,2)} rows={6} className="w-full min-w-0 rounded border bg-background p-2 font-mono"/></details>}
   <Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void preflight()}>Check exact qualification storyboard</Button>
   {preflightReady&&<p role="status" className="text-xs text-primary">Exact public fixture and current local eligibility checked. No grant or provider request. Independent signed review is still required.</p>}
   <label className="grid min-w-0 gap-1 text-xs">Operator-signed review JSON (never paste an API key)<textarea aria-label="Operator-signed review" value={signed} onChange={e=>changed(e.target.value)} rows={4} maxLength={12000} disabled={disabled||busy} className="w-full min-w-0 rounded border bg-background p-2 font-mono"/></label>
   <Button type="button" size="sm" variant="outline" disabled={disabled||busy||!signed.trim()} onClick={()=>void submit(false)}>Inspect signed operator review</Button>
   {review&&<div className="space-y-2 rounded border p-2 text-xs" aria-label="Verified one-operation review"><p>Verified operator signature and current source/credential/account binding.</p><p>Model {review.model} · reviewed Free · quota unknown, provider enforced · max prompt {review.promptTokenCeiling} tokens + 2048 reply.</p><p className="break-all">Wire {review.wireDigest}</p><p className="break-all">Review {review.reviewDigest}</p><p>Expires {new Date(review.expiresAtMs).toLocaleTimeString()}. This consent does not itself send the request.</p><label className="grid gap-1">Type {phrase}<input aria-label="One live request confirmation" value={confirm} onChange={e=>setConfirm(e.target.value)} disabled={disabled||busy} className="w-full min-w-0 rounded border bg-background p-2"/></label><Button type="button" size="sm" disabled={disabled||busy||confirm!==phrase} onClick={()=>void submit(true)}>Authorize one reviewed operation</Button></div>}
  </>}
  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>void invoke<Context>().then(next=>{if(mounted.current)setContext(next);}).catch(()=>{if(mounted.current)setError("Reviewed authority status unavailable");})}>Refresh operation status</Button>{error&&<p role="alert" className="break-words text-xs text-red-300">{error}</p>}
 </section>;
}
