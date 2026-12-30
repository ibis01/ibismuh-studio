// Native durable SDK qualification. Production remains closed; the installed
// fixture driver contains a real J3 signed test authority, never a real key.
import type {Job,Prisma} from "@prisma/client";
import {db} from "./tenant-db";
import {assertCtx} from "./tenant";
import {canonicalStringify,sha256Hex} from "./canonical";
import {exact,obj,refuse,readAuthoredSlidesDeck} from "./authored-slides-source";
import {requireCurrentAuthoredSlide} from "./authored-slide-lineage";
import {verifyAuthoredDirectionDraft} from "./authored-slide-direction";
import {lockStudioAdmission,type StudioRenderTx} from "./studio-render-queue";
import {currentJobLease,kickQueue,LeaseLostError} from "./queue";
import {JobCancelledError} from "./cancel";
import {PermanentJobError} from "./permanent-failure";
import {isHermeticNetGuardTransport} from "./net-guard";
import {nativeGroqFixtureDatasourceAllowed} from "./authored-slide-groq-native-fixture";
import {buildModelPlanningRequest,validateModelEditorialRows} from "./authored-slide-model-planning";
import {GROQ_OFFLINE_POLICY} from "./authored-slide-groq-offline";
import {qualifyGroqSyntheticBase} from "./authored-slide-groq-hermetic";
import {runGroqSdkHermeticQualification,runGroqSdkLiveQualification,GroqNativeFailure,type GroqSdkUsage} from "./authored-slide-groq-native-transport";
import {GROQ_NATIVE_JOB_POLICY,GROQ_NATIVE_PROFILE,GROQ_NATIVE_LIVE_PROFILE,parseNativeGroqBinding,type NativeGroqBinding,type NativeGroqEditorialRow,type NativeGroqValidatedResult} from "./authored-slide-groq-native-contract";
import {configuredGroqLiveRuntime} from "./providers/groq-director-live-runtime";
import type {createGroqDirectorOperatorAuthority} from "./providers/groq-director-operator-authority";
const KIND="studio-slide-direction" as const,MAX=192*1024,HASH=/^[a-f0-9]{64}$/;
const hash=(x:unknown)=>sha256Hex(canonicalStringify(x));
const selection=Object.freeze({provider:"groq",model:GROQ_OFFLINE_POLICY.model,profile:GROQ_NATIVE_PROFILE,modelDigest:null,configurationFingerprint:hash({policy:GROQ_NATIVE_JOB_POLICY,wire:GROQ_OFFLINE_POLICY.canonicalSha256,deadline:60000,attempts:1})});
const liveSelection=Object.freeze({...selection,profile:GROQ_NATIVE_LIVE_PROFILE,configurationFingerprint:hash({policy:GROQ_NATIVE_JOB_POLICY,wire:GROQ_OFFLINE_POLICY.canonicalSha256,deadline:60000,attempts:1,execution:"reviewed-live"})});
type Driver={mode?:"live"|"live-fixture";fixtureText:string;grantId:string;organizationId:string;userId:string;authority:ReturnType<typeof createGroqDirectorOperatorAuthority>};
const fixtureGlobal=globalThis as typeof globalThis&{__ibismuhNativeGroqQualificationFixture?:Driver|null};
const installed=()=>fixtureGlobal.__ibismuhNativeGroqQualificationFixture??null;
function isolated(){return nativeGroqFixtureDatasourceAllowed()&&isHermeticNetGuardTransport();}
export function __installGroqNativeQualificationDriver(d:Driver|null){
 if(d&&(!isolated()||sha256Hex(d.fixtureText)!==GROQ_OFFLINE_POLICY.fixtureSha256||!d.grantId.startsWith("prov02b:")||!d.organizationId||!d.userId||typeof d.authority.reserveNativeJob!=="function"))throw Error("Native Groq fixture disabled");
 fixtureGlobal.__ibismuhNativeGroqQualificationFixture=d?Object.freeze({...d}):null;
}
function owner(){const c=assertCtx("Groq native qualification");if(c.role!=="owner")return refuse("Owner permission required",403);return c;}
async function requireDriver(reader:Pick<StudioRenderTx,"user">=db,b?:NativeGroqBinding,live=false):Promise<Driver>{
 const c=owner();
 if(live||b?.version===2){
  const runtime=configuredGroqLiveRuntime();if(!runtime)return refuse("Native live qualification requires reviewed authority",409);
  const grantId=b?.grantId??(await runtime.authority.activeLiveGrant())?.id;
  if(!grantId)return refuse("No current explicitly approved live operation",409);
  return {mode:runtime.mode,authority:runtime.authority,fixtureText:runtime.fixtureText,grantId,organizationId:c.organizationId,userId:c.userId};
 }
 const driver=installed();if(!isolated()||!driver||driver.organizationId!==c.organizationId||driver.userId!==c.userId)return refuse("Native Groq qualification disabled pending reviewed authority and explicit approval",409);
 const found=await reader.user.findFirst({where:{id:c.userId,email:{endsWith:"@sl02j5.fixture.test"}},select:{id:true}});
 if(!found)return refuse("Native Groq qualification disabled",409);return driver;
}
export async function nativeGroqQualificationCapability(){
 try{const driver=await requireDriver(db,undefined,true);return {available:true as const,selection:liveSelection,execution:driver.mode==="live"?"configured-external-sdk" as const:"official-sdk-hermetic-transport" as const};}catch{}
 try{await requireDriver();return {available:true as const,selection,execution:"official-sdk-hermetic-transport" as const};}catch{return {available:false as const};}
}
export function isNativeGroqSelection(raw:unknown){return !!raw&&typeof raw==="object"&&(raw as {provider?:unknown;profile?:unknown}).provider==="groq"&&[GROQ_NATIVE_PROFILE,GROQ_NATIVE_LIVE_PROFILE].includes((raw as {profile?:unknown}).profile as typeof GROQ_NATIVE_PROFILE);}
export function isNativeGroqPayload(raw:unknown){try{return (typeof raw==="string"?JSON.parse(raw):raw)?.policy===GROQ_NATIVE_JOB_POLICY;}catch{return false;}}
function parseRevision(raw:unknown):NativeGroqBinding["revision"]{
 if(raw===null||raw===undefined)return null;const r=obj(raw);exact(r,["videoId","expectedFingerprint"]);
 if(typeof r.videoId!=="string"||!r.videoId||r.videoId.length>128||typeof r.expectedFingerprint!=="string"||!HASH.test(r.expectedFingerprint))return refuse("Invalid deck revision");return {videoId:r.videoId,expectedFingerprint:r.expectedFingerprint};
}
async function checkRevision(revision:NativeGroqBinding["revision"],reader:Pick<StudioRenderTx,"video">=db){
 if(!revision)return;const c=owner(),v=await reader.video.findFirst({where:{id:revision.videoId,organizationId:c.organizationId}});
 if(!v?.authoredSlideDeckJson)return refuse("Authored project not found",404);requireCurrentAuthoredSlide(v);if(readAuthoredSlidesDeck(v.authoredSlideDeckJson).fingerprint!==revision.expectedFingerprint)return refuse("Deck revision changed",409);
}
async function current(b:NativeGroqBinding,reader:Pick<StudioRenderTx,"video"|"mediaAsset"|"user"|"membership">=db,allowExpiredRead=false){
 const c=owner(),d=await requireDriver(reader,b);if(b.organizationId!==c.organizationId||b.userId!==c.userId||b.grantId!==d.grantId||!allowExpiredRead&&Date.now()>=b.expiresAt)return refuse("Native binding expired or changed",409);
 const m=await reader.membership.findFirst({where:{organizationId:c.organizationId,userId:c.userId},select:{role:true}});if(m?.role!=="owner")return refuse("Native owner membership changed",403);
 await checkRevision(b.revision,reader);const base=await verifyAuthoredDirectionDraft(b.base,b.base.draftFingerprint,reader);qualifyGroqSyntheticBase(d.fixtureText,base,b.request);return {base,d};
}
/** The raw billing transaction cannot borrow the tenant-client delegate.
 * This qualification is deliberately stricter than a generic creator draft:
 * its frozen wire has zero candidates, and any approved stock catalog row
 * in this organization refuses. Outside this transaction current() invokes
 * the existing complete HMAC/catalog validator unchanged. The authority
 * signs the exact payload and locks/rechecks its bound job. */
async function currentRaw(b:NativeGroqBinding,tx:Prisma.TransactionClient){
 const c=owner(),driver=b.version===2?configuredGroqLiveRuntime():installed();if(!driver||b.organizationId!==c.organizationId||b.userId!==c.userId||Date.now()>=b.expiresAt)return refuse("Native qualification binding changed",409);
 if(b.version===1){const f=installed();if(!isolated()||!f||f.organizationId!==c.organizationId||f.userId!==c.userId||b.grantId!==f.grantId)return refuse("Native fixture binding changed",409);}
 const m=await tx.membership.findFirst({where:{organizationId:c.organizationId,userId:c.userId},select:{role:true}});
 if(m?.role!=="owner")return refuse("Native owner membership changed",403);
 const count=await tx.mediaAsset.count({where:{organizationId:c.organizationId,videoId:null,kind:"image",sourceKind:"stock",rightsStatus:"approved",verificationStatus:"pass"}});
 if(count!==0)return refuse("Fixed synthetic qualification requires an empty approved stock catalog",409);
 if(b.revision){
  const v=await tx.video.findFirst({where:{id:b.revision.videoId,organizationId:c.organizationId}});
  if(!v?.authoredSlideDeckJson)return refuse("Authored project not found",404);requireCurrentAuthoredSlide(v);if(readAuthoredSlidesDeck(v.authoredSlideDeckJson).fingerprint!==b.revision.expectedFingerprint)return refuse("Deck revision changed",409);
 }
 qualifyGroqSyntheticBase(driver.fixtureText,b.base,b.request);
}
async function owned(id:string,reader:Pick<StudioRenderTx,"job">=db){
 const c=owner(),j=await reader.job.findFirst({where:{id,organizationId:c.organizationId,userId:c.userId,kind:KIND}});
 if(!j||!j.payload)return refuse("Native qualification not found",404);
 const b=parseNativeGroqBinding(j.payload);if(b.jobId!==j.id||b.organizationId!==c.organizationId||b.userId!==c.userId||j.entityId!==j.id||j.maxAttempts!==1)return refuse("Native job binding changed",409);return {j,b};
}
type Outcome={success:true;result:NativeGroqValidatedResult;elapsedMs:number}|{success:false;code:string;status:number|null;usage:GroqSdkUsage|null};
type Receipt={version:1;policy:typeof GROQ_NATIVE_JOB_POLICY;jobId:string;leaseToken:number;grantDigest:string;wireDigest:string;outcome:Outcome;digest:string};
function decodeReceipt(j:Job,b:NativeGroqBinding):Receipt|null{
 if(!j.resultJson)return null;try{const r=JSON.parse(j.resultJson) as Receipt,{digest,...body}=r;if(r.version!==1||r.policy!==GROQ_NATIVE_JOB_POLICY||r.jobId!==j.id||r.leaseToken!==j.leaseToken||r.grantDigest!==b.grantDigest||r.wireDigest!==b.wireDigest||hash(body)!==digest||r.outcome.success&&(b.version===1||configuredGroqLiveRuntime()?.mode==="live-fixture"?(r.outcome.result.identity.execution!=="official-sdk-hermetic-transport"||r.outcome.result.identity.actualDispatch!==false||r.outcome.result.identity.charge!=="not-dispatched"):(r.outcome.result.identity.execution!=="configured-external-sdk"||r.outcome.result.identity.actualDispatch!==true||r.outcome.result.identity.charge!=="uncertain")))throw Error("receipt");if(!r.outcome.success&&!/^(disabled|authority|key-revision|wire|duplicate-hook|http-refusal|redirect|deadline|cancelled|transport|invalid-response|source-validation|stale-input)$/.test(r.outcome.code))throw Error("failure receipt");
 if(r.outcome.success){
 const result=r.outcome.result;
 if(result.reviewStatus!=="unreviewed"||result.identity.modelWeightsDigest!==null||result.wireDigest!==b.wireDigest||result.sdkVersion!=="1.6.0"||result.provider!=="groq"||result.model!==GROQ_OFFLINE_POLICY.model||!HASH.test(result.resultFingerprint))throw Error("result");
 const raw={rows:result.rows.map(x=>({sceneRef:x.sceneRef,headline:x.headline,objective:x.objective,visualBrief:x.visualBrief,motionSuggestion:x.motionSuggestion,...x.modelDirection}))};
 const checked=validateModelEditorialRows(b.base,b.request,raw);if(canonicalStringify(checked.checked)!==canonicalStringify(result.rows))throw Error("source");
 }return r;}catch{return refuse("Native qualification receipt invalid",409);}
}
function state(j:Job,b:NativeGroqBinding,cacheHit=false){
 const terminal=["done","failed"].includes(j.status),receipt=terminal?decodeReceipt(j,b):null;
 return {jobId:j.id,status:j.status,baseDraft:b.base,revision:b.revision,lockedSceneRefs:[],cacheHit,model:b.version===2?liveSelection:selection,...(b.version===2?{qualificationOperation:{id:b.grantId,grantDigest:b.grantDigest,charge:"unverified" as const}}:{}),draft:null,receipt:null,error:j.status==="failed"?(b.version===2?"Native qualification did not complete. Charge is unknown; no automatic retry or fallback.":"Native SDK qualification did not complete. No external request, fallback or automatic retry."):null,nativeQualification:receipt?.outcome??null};
}
export async function enqueueNativeGroqQualification(raw:unknown){
 const c=owner(),r=obj(raw),live=(r.selection as {profile?:unknown}|null)?.profile===GROQ_NATIVE_LIVE_PROFILE,d=await requireDriver(db,undefined,live);exact(r,["action","baseDraft","expectedFingerprint","selection","revision","lockedSceneRefs"]);
 if(r.action!=="plan"||!Array.isArray(r.lockedSceneRefs)||r.lockedSceneRefs.length!==0||canonicalStringify(r.selection)!==canonicalStringify(live?liveSelection:selection))return refuse("Native fixed qualification selection changed",409);
 const base=await verifyAuthoredDirectionDraft(r.baseDraft,r.expectedFingerprint),revision=parseRevision(r.revision),request=buildModelPlanningRequest(base);
 await checkRevision(revision);try{qualifyGroqSyntheticBase(d.fixtureText,base,request);}catch{return refuse("Only the exact public synthetic qualification source is allowed",409);}
 let result:Awaited<ReturnType<Driver["authority"]["reserveNativeJob"]>>;
 try{result=await d.authority.reserveNativeJob(d.grantId,async(meta,tx)=>{
  const b:NativeGroqBinding={version:meta.liveAuthorizationDigest?2:1,...(meta.liveAuthorizationDigest?{liveAuthorizationDigest:meta.liveAuthorizationDigest}:{}),policy:GROQ_NATIVE_JOB_POLICY,jobId:meta.jobId,grantId:meta.id,grantDigest:meta.grantDigest,credentialRevisionRef:meta.credentialRevisionRef,organizationId:c.organizationId,userId:c.userId,expiresAt:meta.expiresAt,promptTokenCeiling:meta.promptTokenCeiling,base,request,revision,wireDigest:GROQ_OFFLINE_POLICY.canonicalSha256};
  await currentRaw(b,tx);return b;
 });}catch{return refuse("Native signed operation unavailable",409);}
 const b=parseNativeGroqBinding(result.job.payload??"");if(!result.cacheHit)kickQueue();return state(result.job,b,result.cacheHit);
}
export async function readNativeGroqQualification(id:string){const {j,b}=await owned(id);const d=await requireDriver(db,b);await d.authority.verifyNativeJobRead(b.grantId,j.id);if(j.status==="done")await current(b,db,true);return state(j,b);}
export async function recentNativeGroqQualification(j:Job){
 try{const b=parseNativeGroqBinding(j.payload??"");const d=await requireDriver(db,b);await d.authority.verifyNativeJobRead(b.grantId,j.id);return {jobId:j.id,status:j.status,topic:b.base.topic,aspect:b.base.aspect,revision:b.revision,createdAt:j.createdAt.toISOString()};}catch{return null;}
}
export async function cancelNativeGroqQualification(id:string,tx:StudioRenderTx){
 const c=owner();const {j,b}=await owned(id,tx);await requireDriver(tx,b);
 if(j.status==="pending")await tx.job.updateMany({where:{id:j.id,organizationId:c.organizationId,userId:c.userId,kind:KIND,status:"pending",leaseToken:j.leaseToken},data:{status:"cancelled",cancelRequested:true,endedAt:new Date(),label:"Cancelled"}});
 else if(j.status==="running")await tx.job.updateMany({where:{id:j.id,status:"running",leaseToken:j.leaseToken,organizationId:c.organizationId,userId:c.userId},data:{cancelRequested:true}});
 return state((await owned(id,tx)).j,b);
}
async function checkLease(b:NativeGroqBinding,j:Job,reader:Pick<StudioRenderTx,"job">=db){
 const lease=currentJobLease();if(!lease||lease.jobId!==j.id||lease.leaseToken!==j.leaseToken)throw new LeaseLostError("Native Groq lease missing");
 const row=await reader.job.findFirst({where:{id:j.id,organizationId:b.organizationId,userId:b.userId,kind:KIND,status:"running",attempts:1,maxAttempts:1,leaseToken:j.leaseToken,payload:j.payload,leaseExpiresAt:{gt:new Date()}},select:{cancelRequested:true}});
 if(row?.cancelRequested)throw new JobCancelledError();if(!row)throw new LeaseLostError("Native Groq lease lost");
}
export async function runNativeGroqQualification(entityId:string,payload:unknown){
 const c=owner(),lease=currentJobLease();if(!lease)throw new PermanentJobError("Native qualification lease missing");
 const {j,b}=await owned(lease.jobId);if(entityId!==j.id||canonicalStringify(payload)!==canonicalStringify(b)||j.attempts!==1)throw new PermanentJobError("Native qualification binding invalid");
 await checkLease(b,j);const abort=new AbortController();let busy=false,watcherError:unknown;
 const timer=setInterval(()=>{if(busy||abort.signal.aborted)return;busy=true;void (async()=>{await checkLease(b,j);await current(b);})().catch(e=>{watcherError=e;abort.abort();}).finally(()=>{busy=false;});},750);
 let d:Driver|undefined,observedUsage:GroqSdkUsage|null=null;
 const publish=async(outcome:Outcome)=>{
  await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,c.organizationId);await checkLease(b,j,tx);
   if(outcome.success)await current(b,tx);else{
    const member=await tx.membership.findFirst({where:{organizationId:c.organizationId,userId:c.userId},select:{role:true}});
    if(member?.role!=="owner")return refuse("Native owner no longer authorized",403);
   }
   const body={version:1 as const,policy:GROQ_NATIVE_JOB_POLICY,jobId:j.id,leaseToken:j.leaseToken,grantDigest:b.grantDigest,wireDigest:b.wireDigest,outcome},receipt:Receipt={...body,digest:hash(body)},resultJson=canonicalStringify(receipt);
   if(Buffer.byteLength(resultJson)>MAX)throw new PermanentJobError("Native result exceeded bounds");
   const updated=await tx.job.updateMany({where:{id:j.id,organizationId:c.organizationId,userId:c.userId,status:"running",leaseToken:j.leaseToken,payload:j.payload,cancelRequested:false,leaseExpiresAt:{gt:new Date()},resultJson:null},data:{resultJson,label:outcome.success?(outcome.result.identity.actualDispatch?"Validated external SDK qualification":"Validated official SDK mock"):"Fixed SDK qualification refusal"}});
   if(updated.count!==1)throw new LeaseLostError("Native result lease lost");
  });
 };
 try{
  const verified=await current(b),activeDriver=verified.d;d=activeDriver;await checkLease(b,j);
  let rows:NativeGroqEditorialRow[]=[];
  const common={grantId:b.grantId,expectedCredentialRevision:b.credentialRevisionRef,maxPromptTokens:b.promptTokenCeiling,fixtureText:activeDriver.fixtureText,base:verified.base,request:b.request,signal:abort.signal,validateEditorial:(envelope:unknown,actual:typeof verified.base,request:typeof b.request)=>{
    const e=envelope as {choices:[{message:{content:string}}]};const checked=validateModelEditorialRows(actual,request,e.choices[0].message.content);rows=checked.checked;
    if(rows.map(x=>x.narration).join(" ")!==actual.script)throw Error("source coverage");return checked.resultFingerprint;
  }};
  const output=b.version===2?await runGroqSdkLiveQualification({...common,authorityInstance:activeDriver.authority,checkInputs:currentRaw}):await runGroqSdkHermeticQualification({...common,
   authority:{consume:id=>activeDriver.authority.consumeNativeJob(id,currentRaw),readExactCredential:async(id,revision)=>{await checkLease(b,j);await current(b);return activeDriver.authority.readExactNativeCredential(id,revision,currentRaw);},verifyBeforeSend:async()=>{await checkLease(b,j);await current(b);await activeDriver.authority.verifyNativeDispatch(b.grantId,b.credentialRevisionRef,currentRaw);}}});
  observedUsage=output.usage;if(watcherError)throw watcherError;await checkLease(b,j);await current(b);
  // A credential rotated after the send cannot retract that request. Refuse
  // stale success publication and retain observed usage for independent billing.
  if(b.version===2)await activeDriver.authority.verifyNativeDispatch(b.grantId,b.credentialRevisionRef,currentRaw);
  const result:NativeGroqValidatedResult={version:1,identity:output.execution==="configured-external-sdk"?{execution:"configured-external-sdk",actualDispatch:true,charge:"uncertain",modelWeightsDigest:null}:{execution:"official-sdk-hermetic-transport",actualDispatch:false,charge:"not-dispatched",modelWeightsDigest:null},provider:"groq",model:GROQ_OFFLINE_POLICY.model,sdkVersion:output.sdkVersion,wireDigest:b.wireDigest,usage:output.usage,resultFingerprint:output.resultFingerprint,rows,reviewStatus:"unreviewed"};
  await publish({success:true,result,elapsedMs:output.elapsedMs});
 }catch(e){
  if(watcherError instanceof JobCancelledError||watcherError instanceof LeaseLostError)throw watcherError;
  if(e instanceof JobCancelledError||e instanceof LeaseLostError)throw e;
  if(watcherError&&observedUsage){await publish({success:false,code:"stale-input",status:null,usage:observedUsage});throw new PermanentJobError("Native SDK qualification source changed");}
  if(watcherError)throw watcherError;
  if(e instanceof GroqNativeFailure){await publish({success:false,code:e.code,status:e.status,usage:e.usage});throw new PermanentJobError("Native SDK qualification refused");}
  if(observedUsage)await publish({success:false,code:"stale-input",status:null,usage:observedUsage});
  throw new PermanentJobError("Native SDK qualification unavailable");
 }finally{clearInterval(timer);abort.abort();d?.authority.discardNativeRead(b.grantId);}
}
