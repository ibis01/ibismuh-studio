// Authenticated one-operation review/consent only. Never sends a request,
// accepts a key, or signs an unreviewed operator statement.
import {NextRequest,NextResponse} from "next/server";
import {requireUser} from "@/lib/ibismuh/tenant";
import {exact,obj,refuse,AuthoredSlidesError} from "@/lib/ibismuh/authored-slides-source";
import {hitSharedBucket} from "@/lib/ibismuh/shared-rate-limit";
import {configuredGroqLiveRuntime} from "@/lib/ibismuh/providers/groq-director-live-runtime";
import {LIVE_GROQ_CONFIRMATION,GroqReviewDiagnosticError,type GroqOperatorReview,type GroqBillingReview} from "@/lib/ibismuh/providers/groq-director-operator-authority";
import {verifyAuthoredDirectionDraft} from "@/lib/ibismuh/authored-slide-direction";
import {checkGroqFixtureWithDiagnostics,GroqPublicFixtureMismatch} from "@/lib/ibismuh/groq-qualification-diagnostics";
import {buildModelPlanningRequest} from "@/lib/ibismuh/authored-slide-model-planning";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"},limit=192*1024;
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers});
const diagnosticMessages={
 "review-claims":"The signed review does not match the exact Free qualification contract. Ask the independent reviewer to check the contract.",
 "review-signature":"The review signature is not valid for this Studio review public key.",
 "review-time":"The signed review is expired, not yet valid, or exceeds five minutes. Check both clocks and request a freshly reviewed signature.",
 "credential-binding":"The authenticated owner, saved credential revision, or workspace binding no longer matches the signed review.",
 "history-binding":"The settled accounting snapshot or inactive queue requirement no longer matches. Review current status before any authorization.",
} as const;
const denied=(e:unknown)=>{
 if(e instanceof GroqPublicFixtureMismatch)return json({error:"The current storyboard does not match the exact public EDU-03 fixture. Correct the listed fields and draft again.",code:"fixture-mismatch",fields:e.fields},409);
 if(e instanceof GroqReviewDiagnosticError)return json({error:diagnosticMessages[e.code],code:e.code},409);
 return json({error:e instanceof AuthoredSlidesError?e.message:"Groq one-operation reviewed authority unavailable"},e instanceof AuthoredSlidesError?e.status:409);
};
async function bounded(req:NextRequest){const n=req.headers.get("content-length");if(n!==null&&(!/^\d+$/.test(n)||Number(n)>limit))return refuse("Review body too large",413);
 if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return refuse("Expected JSON review body",415);
 const reader=req.body.getReader(),parts:Uint8Array[]=[];let bytes=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(value){bytes+=value.byteLength;if(bytes>limit){await reader.cancel().catch(()=>undefined);return refuse("Review body too large",413);}parts.push(value);}}}finally{reader.releaseLock();}
 try{return obj(JSON.parse(Buffer.concat(parts).toString("utf8")));}catch{return refuse("Invalid signed review JSON");}
}
export async function GET(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return json({error:auth.error},auth.status);auth.enter();
 if(auth.ctx.role!=="owner")return json({available:false},403);
 const runtime=configuredGroqLiveRuntime();if(!runtime)return json({available:false});
 try{const operation=await runtime.authority.liveOperationStatus();if(operation){const active=await runtime.authority.activeLiveGrant().catch(()=>null);return json({available:true,active,operation,mode:runtime.mode,context:null});}return json({available:true,active:null,operation:null,mode:runtime.mode,context:await runtime.authority.reviewContext()});}catch(e){return denied(e);}
}
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return json({error:auth.error},auth.status);auth.enter();
 if(auth.ctx.role!=="owner")return json({error:"Owner permission required"},403);
 const runtime=configuredGroqLiveRuntime();if(!runtime)return json({error:"Groq one-operation authority disabled"},409);
 try{
  const rate=await hitSharedBucket("groq-live-review:"+auth.ctx.organizationId,10);if(!rate.ok)return json({error:"Review rate limit reached"},429);
  const raw=await bounded(req);
  if(raw.action==="revoke"||raw.action==="settle"){
   exact(raw,["action","operationId",...(raw.action==="settle"?["billingReview"]:[])]);
   if(typeof raw.operationId!=="string"||!/^prov02b:[a-f0-9]{64}$/.test(raw.operationId))return refuse("Invalid operation");
   if(raw.action==="revoke"){await runtime.authority.revoke(raw.operationId);return json({revoked:true});}
   const billing=obj(raw.billingReview);exact(billing,["body","signature"]);if(typeof billing.signature!=="string")return refuse("Invalid operator signature");
   await runtime.authority.settle(raw.operationId,{body:obj(billing.body) as unknown as GroqBillingReview,signature:billing.signature});
   return json(await runtime.authority.liveOperationStatus());
  }
  if(raw.action==="preflight"){
   exact(raw,["action","baseDraft","expectedFingerprint"]);
   const base=await verifyAuthoredDirectionDraft(raw.baseDraft,raw.expectedFingerprint);
   checkGroqFixtureWithDiagnostics(runtime.fixtureText,base,buildModelPlanningRequest(base));
   await runtime.authority.reviewContext();
   return json({ok:true,code:"preflight-ready",actualDispatch:false,grantIssued:false});
  }
  if(raw.action!=="inspect"&&raw.action!=="issue")return refuse("Unsupported review action");
  exact(raw,["action","review","baseDraft","expectedFingerprint",...(raw.action==="issue"?["confirmation"]:[])]);
  // Authenticate exact authored source, never embed any private user/project
  // fields in the fixed SDK wire.
  const base=await verifyAuthoredDirectionDraft(raw.baseDraft,raw.expectedFingerprint);
  checkGroqFixtureWithDiagnostics(runtime.fixtureText,base,buildModelPlanningRequest(base));
  const review=obj(raw.review);exact(review,["body","signature"]);
  if(typeof review.signature!=="string")return refuse("Invalid operator signature");
  const signed={body:obj(review.body) as unknown as GroqOperatorReview,signature:review.signature};
  if(raw.action==="inspect")return json(await runtime.authority.inspectLiveReview(signed));
  const confirmation=obj(raw.confirmation);exact(confirmation,["reviewDigest","action"]);
  if(confirmation.action!==LIVE_GROQ_CONFIRMATION||typeof confirmation.reviewDigest!=="string")return refuse("Explicit one-operation owner confirmation required");
  return json(await runtime.authority.issueLive(signed,{action:LIVE_GROQ_CONFIRMATION,reviewDigest:confirmation.reviewDigest}),201);
 }catch(e){return denied(e);}
}
