// INACTIVE read-only collection authority prototype. No public route,
// project mutation, provider calls, asset bytes, worker or render admission.
// Future application must revalidate under the existing lineage transaction.
import {createHmac,timingSafeEqual} from "node:crypto";
import type {NextRequest} from "next/server";
import {getAuthSecret} from "./auth-token";
import {authenticateDraftScope} from "./personal-creation-draft-http";
import {PERSONAL_CREATION_KIND} from "./personal-creation-draft-kinds";
import {readPersonalCreation} from "./personal-creation-draft";
import {matchesAuthoredSubmission} from "./personal-creation-draft-submission-contract";
import {assertCtx} from "./tenant";
import {db} from "./tenant-db";
import {canonicalStringify,sha256Hex} from "./canonical";
import {requireCurrentAuthoredSlide} from "./authored-slide-lineage";
import {getAuthoredSlideHistory} from "./authored-slides";
import {readAuthoredSlidesDeck,refuse} from "./authored-slides-source";
import {verifyAuthoredDeckImages} from "./authored-slide-assets";
import {verifyAuthoredDirectionDraft} from "./authored-slide-direction";
import {reviewAuthoredVisualTreatment} from "./authored-slide-visual-advice";
import {adviseCollection} from "./authored-slide-collection-advice";
import {adviceFingerprint,serializeReviewedCollectionV7} from "./authored-slide-collection-v7";

const CONTRACT="authored-collection-readonly-review-v1",TTL_MS=60_000;
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const id=(v:unknown):v is string=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function record(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join("|")!==keys.sort().join("|"))return refuse("Malformed collection review",400);
 return value as Record<string,unknown>;
}
function safeEqual(a:string,b:string){return hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));}
function parseRequest(raw:unknown){
 const r=record(raw,["videoId","sceneRef","expectedParentFingerprint","expectedDraftRevision","expectedDirectionFingerprint","scopeToken"]);
 if(!id(r.videoId)||typeof r.sceneRef!=="string"||!/^s(?:[1-9]|10)$/.test(r.sceneRef)||!hex(r.expectedParentFingerprint)||!hex(r.expectedDirectionFingerprint)||!hex(r.scopeToken)||typeof r.expectedDraftRevision!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(r.expectedDraftRevision))return refuse("Malformed collection review",400);
 return {videoId:r.videoId,sceneRef:r.sceneRef,expectedParentFingerprint:r.expectedParentFingerprint,expectedDraftRevision:r.expectedDraftRevision,expectedDirectionFingerprint:r.expectedDirectionFingerprint,scopeToken:r.scopeToken};
}
type RequestBody=ReturnType<typeof parseRequest>;
type Scope=Awaited<ReturnType<typeof authenticateDraftScope>>;
async function snapshot(r:RequestBody){
 const ctx=assertCtx("collection review");
 if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 const video=await db.video.findFirst({where:{id:r.videoId,organizationId:ctx.organizationId}});
 if(!video||!video.authoredSlideDeckJson)return refuse("Deck not found",404);
 const lineage=requireCurrentAuthoredSlide(video);
 const history=await getAuthoredSlideHistory(video); // actual requireDeck + complete lineage check
 if(history.currentId!==video.id)return refuse("Current authored revision changed",409);
 const parent=readAuthoredSlidesDeck(video.authoredSlideDeckJson);
 // Existing V4/V5 creation does not persist explicit policy; null is NOT
 // evidence of standard. A future explicit policy/review flow is required.
 if((parent.version!==4&&parent.version!==5)||video.contentPolicy!=="standard"||parent.fingerprint!==r.expectedParentFingerprint)return refuse("Verified current standard V4/V5 parent required",409);
 const saved=await readPersonalCreation();
 if(!saved.draft||saved.warning!==null||saved.revision!==r.expectedDraftRevision||!saved.draft.director.ruleDraft||saved.draft.director.policy!=="standard")return refuse("Current reviewed creation source required",409);
 const form=saved.draft.form,director=saved.draft.director;
 const signed=await verifyAuthoredDirectionDraft(director.ruleDraft,r.expectedDirectionFingerprint);
 if(signed.contentPolicy!=="standard"||director.lockedScenes.includes(r.sceneRef)||form.pendingMusic!==null)return refuse("Collection source locked or policy changed",409);
 // Compare all persisted form fields, media and exact source/clock; no
 // inference that this mutable private slot was the historic creator.
 const parentInput={topic:video.topic.trim(),voice:parent.voice,captions:parent.version===5,music:null,...(parent.aspect==="16:9"?{aspect:parent.aspect}:{}),rows:parent.rows.map((row,i)=>{
  const s=row.spec,f=form.rows[i];
  if(!f||!!row.image!==!!f.pendingImage||row.image&&f.pendingImage&&row.image.contentHash!==f.pendingImage.contentHash)return refuse("Saved media selection changed",409);
  return {layout:s.layout,headline:s.headline,durationMs:row.durationMs,narration:row.narration,
    ...(s.layout==="steps"?{steps:s.steps.map(x=>x.label)}:{}),
    ...(row.image?{image:{assetId:row.image.assetId,fit:row.image.fit}}:{}),
    ...(s.layout==="bars"?{bars:s.bars.map(x=>({label:x.label,value:Number(x.valueText)})),...(s.source?{source:s.source}:{})}:{})};
 })};
 if(!matchesAuthoredSubmission(parentInput,form)||signed.rows.length!==parent.rows.length||
    signed.rows.some((row,i)=>row.sceneRef!==parent.rows[i].sceneRef||row.narration!==parent.rows[i].narration||row.durationMs!==parent.rows[i].durationMs))return refuse("Saved review no longer matches the persisted source",409);
 const ix=parent.rows.findIndex(row=>row.sceneRef===r.sceneRef),row=parent.rows[ix],source=signed.rows[ix];
 // No claim about edit history: only exact current no-divergence and
 // authenticated current saved lock list can be established today.
 if(ix<=0||!row||!source||source.variant!==0||row.spec.layout!=="statement"||source.layout!=="statement"||row.spec.headline!==source.headline||row.image!==undefined)return refuse("Collection target is manually changed, ineligible or locked",409);
 await reviewAuthoredVisualTreatment({draft:signed,expectedFingerprint:signed.draftFingerprint}); // same catalog metadata safety perimeter
 await verifyAuthoredDeckImages(parent,false); // rights/hash metadata only; no storage read
 const advice=adviseCollection({narration:row.narration,sourceIndex:ix,totalRows:parent.rows.length,contentPolicy:"standard",actualLayout:"statement",variant:0,manualEdited:false,locked:false});
 if(!advice)return refuse("No literal collection review for this source",409);
 const adviceDigest=adviceFingerprint(advice,row.narration);
 const binding={contract:CONTRACT,videoId:video.id,parentFingerprint:parent.fingerprint,rootId:lineage.rootId,revision:lineage.revision,sceneRef:r.sceneRef,sourceSha256:sha256Hex(row.narration),policy:"standard",draftRevision:saved.revision,directionFingerprint:signed.draftFingerprint,catalogFingerprint:signed.catalogFingerprint,lockedDigest:sha256Hex(canonicalStringify(director.lockedScenes)),rightsDigest:sha256Hex(canonicalStringify(parent.rows.map(x=>x.image??null))),adviceDigest};
 return {binding,advice,rawParent:video.authoredSlideDeckJson,org:ctx.organizationId,user:ctx.userId,role:ctx.role};
}
type Snapshot=Awaited<ReturnType<typeof snapshot>>;
type Receipt={version:1;issuedAtMs:number;expiresAtMs:number;authorityFingerprint:string};
function seal(s:Snapshot,scope:Scope,issuedAtMs:number,expiresAtMs:number){
 const secret=getAuthSecret();if(!secret)return refuse("Collection review unavailable",503);
 return createHmac("sha256",secret).update(CONTRACT+"\0").update(canonicalStringify({org:s.org,user:s.user,role:s.role,sessionScope:scope.scopeToken,binding:s.binding,issuedAtMs,expiresAtMs})).digest("hex");
}
async function readTwice(r:RequestBody,scope:Scope){
 if(!safeEqual(r.scopeToken,scope.scopeToken))return refuse("Account/session changed; reload current review",409);
 const first=await scope.run(()=>snapshot(r)),second=await scope.run(()=>snapshot(r));
 if(canonicalStringify(first)!==canonicalStringify(second))return refuse("Collection review changed; reload",409);
 return second;
}
type ReturnAuthority={org:string;user:string;role:string;scopeToken:string};
/** Final read-only gate used by both return paths. Exported solely for the
 * inactive fixture to exercise the real re-authentication boundary after
 * changing a fictional session or membership. This grants no authority
 * independently of successful source derivation and review verification.
 * authenticateDraftScope recomputes the HMAC over kind/org/user/session jti,
 * and rechecks the actual membership; equality binds the same live session.
 */
export async function verifyCollectionReturnAuthority(req:NextRequest,captured:ReturnAuthority){
 const live=await authenticateDraftScope(req,PERSONAL_CREATION_KIND);
 if(!safeEqual(captured.scopeToken,live.scopeToken))return refuse("Collection review account/session changed",409);
 await live.run(async()=>{
  const current=assertCtx("collection review final return");
  if(current.organizationId!==captured.org||current.userId!==captured.user||current.role!==captured.role)return refuse("Collection review actor or role changed",409);
 });
}
const capturedAuthority=(s:Snapshot,scope:Scope):ReturnAuthority=>({org:s.org,user:s.user,role:s.role,scopeToken:scope.scopeToken});
export async function issueCollectionReview(req:NextRequest,raw:unknown){
 const r=parseRequest(raw),scope=await authenticateDraftScope(req,PERSONAL_CREATION_KIND),s=await readTwice(r,scope);
 const issuedAtMs=Date.now(),expiresAtMs=issuedAtMs+TTL_MS;
 const receipt:Receipt={version:1,issuedAtMs,expiresAtMs,authorityFingerprint:seal(s,scope,issuedAtMs,expiresAtMs)};
 // Actual author/sanitizer must accept every literal field *before* an
 // eligible review is issued. This rejects a qualifier that would truncate.
 serializeCandidate(s,receipt.authorityFingerprint);
 await verifyCollectionReturnAuthority(req,capturedAuthority(s,scope));
 if(expiresAtMs<=Date.now())return refuse("Collection review expired",409);
 return {contract:CONTRACT,videoId:s.binding.videoId,parentFingerprint:s.binding.parentFingerprint,sceneRef:s.binding.sceneRef,advice:s.advice,adviceDigest:s.binding.adviceDigest,receipt,reviewOnly:true as const,renderApproved:false as const};
}
export async function verifyCollectionReviewCandidate(req:NextRequest,raw:unknown,rawReceipt:unknown){
 const r=parseRequest(raw),receipt=record(rawReceipt,["version","issuedAtMs","expiresAtMs","authorityFingerprint"]);
 if(receipt.version!==1||typeof receipt.issuedAtMs!=="number"||typeof receipt.expiresAtMs!=="number"||!Number.isSafeInteger(receipt.issuedAtMs)||receipt.expiresAtMs!==receipt.issuedAtMs+TTL_MS||receipt.issuedAtMs>Date.now()||receipt.expiresAtMs<=Date.now()||!hex(receipt.authorityFingerprint))return refuse("Collection review expired or malformed",409);
 const scope=await authenticateDraftScope(req,PERSONAL_CREATION_KIND),s=await readTwice(r,scope);
 if(receipt.expiresAtMs<=Date.now()||!safeEqual(receipt.authorityFingerprint,seal(s,scope,receipt.issuedAtMs,receipt.expiresAtMs)))return refuse("Collection review changed or expired",409);
 // Internal candidate only. Not approval to persist, enqueue or render.
 // Actual mutation must CAS all authority/lineage/rights inside the existing
 // admission lock, then separate preview/render approval; no token bypass.
 const rawCandidate=serializeCandidate(s,receipt.authorityFingerprint);
 await verifyCollectionReturnAuthority(req,capturedAuthority(s,scope));
 if(receipt.expiresAtMs<=Date.now())return refuse("Collection review expired",409);
 return {rawCandidate,reviewOnly:true as const,renderApproved:false as const};
}
function serializeCandidate(s:Snapshot,authorityFingerprint:string){
 return serializeReviewedCollectionV7(s.rawParent,{selection:"reviewed-collection-card-v7",expectedBaseFingerprint:s.binding.parentFingerprint,sceneRef:s.binding.sceneRef,expectedAdviceFingerprint:s.binding.adviceDigest,expectedReviewAuthorityFingerprint:authorityFingerprint},
  {contentPolicy:"standard",variant:0,manualEdited:false,locked:false,reviewAuthorityFingerprint:authorityFingerprint});
}
