/** Server-private signed one-shot authority. J3 legacy and J5 fixtures
 * cannot be promoted; J6 live issuance uses a distinct signed owner action.
 * No configured trust keys alone create authorization. */
import {createHash,createHmac,createPublicKey,sign,verify,type KeyObject} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {rawDatabase as db} from '../raw-db/billing';
import {currentCtx,type TenantCtx} from '../tenant';
import {currentJobLease} from '../queue';
import {decryptSecret} from '../crypto';
import {isHermeticNetGuardTransport} from '../net-guard';
import {nativeGroqFixtureDatasourceAllowed} from '../authored-slide-groq-native-fixture';
import {GROQ_NATIVE_JOB_POLICY,nativeGroqJobId,nativeGroqPayloadDigest,parseNativeGroqBinding,type NativeGroqBinding} from '../authored-slide-groq-native-contract';
import {isLocalSqliteUrl,resolveDatabaseUrl} from '../datasource-url.mjs';
import {canonicalStringify} from '../canonical';
import {GROQ_OFFLINE_POLICY as policy,buildGroqOfflineFixture} from '../authored-slide-groq-offline';
import {retainedTenantRef,RetainedDispatchRefusedError} from './reviewed-spend-evidence';
const version='sl02j3-one-free-operation-v1',endpoint='https://api.groq.com/openai/v1/chat/completions';
const digest=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const amount=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=1_000_000_000;
const hash=(x:unknown)=>createHash('sha256').update(canonicalStringify(x)).digest('hex');
const refuse=(reason:string):never=>{throw new RetainedDispatchRefusedError('Groq operator authority: '+reason);};
export type GroqReviewDiagnosticCode="review-claims"|"review-signature"|"review-time"|"credential-binding"|"history-binding";
export class GroqReviewDiagnosticError extends RetainedDispatchRefusedError{
 constructor(readonly code:GroqReviewDiagnosticCode,reason:string){super(reason);}
}
const reviewRefuse=(code:GroqReviewDiagnosticCode,reason:string):never=>{throw new GroqReviewDiagnosticError(code,'Groq operator authority: '+reason);};

const signedBytes=(domain:string,body:unknown)=>Buffer.from(canonicalStringify([version,domain,body]),'utf8');
interface Signed<T>{body:T;signature:string}
const signatureValid=(key:KeyObject,domain:string,s:Signed<unknown>)=>typeof s?.signature==='string'&&Object.keys(s).sort().join(',')==='body,signature'&&/^[a-f0-9]{128}$/.test(s.signature)&&verify(null,signedBytes(domain,s.body),key,Buffer.from(s.signature,'hex'));
const signRecord=<T>(key:KeyObject,domain:string,body:T):Signed<T>=>({body,signature:sign(null,signedBytes(domain,body),key).toString('hex')});
export interface GroqOperatorReview {
 policy:string;accountRef:string;projectRef:string;actorRef:string;tenantRef:string;credentialRevisionRef:string;historyDigest:string;
 fixtureDigest:string;wireDigest:string;model:string;endpoint:string;plan:'free';billingEnabled:false;paymentMethodPresent:false;overageEnabled:false;modelEnabled:true;
 providerQuota:'UNKNOWN_PROVIDER_ENFORCED';reviewReceiptDigest:string;consoleEvidenceDigest:string;promptBoundEvidenceDigest:string;promptTokenCeiling:number;
 reviewedAtMs:number;expiresAtMs:number;
}
interface Consent {reviewDigest:string;actorRef:string;tenantRef:string;credentialRevisionRef:string;historyDigest:string;consentedAtMs:number;confirmation:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}
export const LIVE_GROQ_CONFIRMATION="AUTHORIZE_ONE_LIVE_GROQ_REQUEST" as const;
interface LiveConsent {reviewDigest:string;actorRef:string;tenantRef:string;credentialRevisionRef:string;wireDigest:string;confirmation:typeof LIVE_GROQ_CONFIRMATION;consentedAtMs:number}
interface GrantBody {version:string;id:string;review:Signed<GroqOperatorReview>;consent:Signed<Consent>;liveAuthorization?:Signed<LiveConsent>;historyCount:number;historyEstimatedMicroUsd:number;historyAccountedActualMicroUsd:number;issuedAtMs:number}
export interface GroqBillingReview {operationId:string;grantDigest:string;accountRef:string;projectRef:string;receiptDigest:string;verifiedAtMs:number;actualRequests:1;actualMicroUsd:number}
const reviewKeys=['policy','accountRef','projectRef','actorRef','tenantRef','credentialRevisionRef','historyDigest','fixtureDigest','wireDigest','model','endpoint','plan','billingEnabled','paymentMethodPresent','overageEnabled','modelEnabled','providerQuota','reviewReceiptDigest','consoleEvidenceDigest','promptBoundEvidenceDigest','promptTokenCeiling','reviewedAtMs','expiresAtMs'].sort();
export function createGroqDirectorOperatorAuthority(keys:{reviewPublicKey:KeyObject;serverSigningKey:KeyObject;identityKey:Uint8Array},fixtureText:string,nativeMode:'fixture'|'live'|'live-fixture'='fixture'){
 const {reviewPublicKey,serverSigningKey}=keys,key=Uint8Array.from(keys.identityKey);
 if(key.length<32||reviewPublicKey.type!=='public'||reviewPublicKey.asymmetricKeyType!=='ed25519'||serverSigningKey.type!=='private'||serverSigningKey.asymmetricKeyType!=='ed25519')refuse('private, distinct operator and server signing authority required');
 const serverPublicKey=createPublicKey(serverSigningKey);
 const liveMode=nativeMode!=='fixture',liveFixture=nativeMode==='live-fixture';
 if(nativeMode==='live'&&(process.env.NODE_ENV==='test'||isHermeticNetGuardTransport()))refuse('live authority cannot use a test transport');
 if(liveFixture&&!nativeGroqFixtureDatasourceAllowed())refuse('live contract test requires an isolated fictional datasource');
 if(serverPublicKey.export({type:'spki',format:'der'}).equals(reviewPublicKey.export({type:'spki',format:'der'})))refuse('operator and server authority must be distinct');
 // Exact already reviewed public synthetic request, not arbitrary project input.
 buildGroqOfflineFixture(fixtureText);
 const hmac=(x:unknown)=>createHmac('sha256',key).update(canonicalStringify(x)).digest('hex');
 const actor=()=>{const a=currentCtx();if(!a||a.role!=='owner')throw new RetainedDispatchRefusedError('authenticated owner context required');return a;};
 const sqlite=isLocalSqliteUrl(resolveDatabaseUrl());
 const txRun=async<T>(fn:(tx:Prisma.TransactionClient,a:TenantCtx)=>Promise<T>)=>{
  const a=actor();
  return db.$transaction(async tx=>{
   if(sqlite)await tx.$executeRaw`UPDATE "GroqDirectorGrant" SET id=id WHERE 1=0`;
   const m=await tx.membership.findUnique({where:{userId_organizationId:{userId:a.userId,organizationId:a.organizationId}}});
   if(m?.role!=='owner')refuse('active owner membership required');
   return fn(tx,a);
  },sqlite?undefined:{isolationLevel:'Serializable',timeout:60000,maxWait:15000});
 };
 const credentialMetadata=async(tx:Prisma.TransactionClient,a:TenantCtx)=>{
  // Deliberately do not select encrypted apiKey or call any decrypt resolver.
  const c=await tx.providerCredential.findUnique({where:{userId_capability_provider:{userId:a.userId,capability:'chat',provider:'groq'}},select:{id:true,userId:true,capability:true,provider:true,baseUrl:true,isActive:true,revisionToken:true}});
  if(!c||!c.isActive||!c.revisionToken||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(c.revisionToken))||c.provider!=='groq'||c.capability!=='chat'||!['','https://api.groq.com/openai/v1','https://api.groq.com/openai/v1/'].includes(c.baseUrl??''))throw new GroqReviewDiagnosticError('credential-binding','exact active saved credential revision required; legacy NULL needs deliberate re-save');
  return c;
 };
 const identityFromCredential=(a:TenantCtx,c:Awaited<ReturnType<typeof credentialMetadata>>)=>({actorRef:hmac(['groq-director-actor-v1',a.organizationId,a.userId]),tenantRef:retainedTenantRef(key,a),credentialRevisionRef:hmac([version,'credential-revision',c.userId,c.id,c.provider,c.capability,c.baseUrl,c.revisionToken])});
 const identity=async(tx:Prisma.TransactionClient,a:TenantCtx)=>identityFromCredential(a,await credentialMetadata(tx,a));
 const history=async(tx:Prisma.TransactionClient,ownId?:string,boundJobId?:string)=>{
  const retained=await tx.providerSpendRetention.findMany({take:2});
  if(ownId?(retained.length!==1||retained[0].id!==ownId):retained.length!==0)reviewRefuse('history-binding','existing detached history needs separately reviewed authority');
  const rows=await tx.spendReservation.findMany({where:ownId?{id:{not:ownId}}:undefined,orderBy:{id:'asc'},take:10001});
  if(rows.length>10000||await tx.job.count({where:{status:{in:['pending','running','interrupted']},...(boundJobId?{id:{not:boundJobId}}:{})}})>0)reviewRefuse('history-binding','bounded settled history / inactive queue required');
  let estimated=0,actual=0;
  for(const r of rows){
   if(r.id.startsWith('prov02:')||r.id.startsWith('prov02b:')||r.status!=='settled'||!amount(r.estimatedMicroUsd)||!amount(r.actualCostMicroUsd)||!r.settledAt||r.settledAt<r.admittedAt||r.settledAt.getTime()>Date.now()||!r.provider||!r.model)reviewRefuse('history-binding','unsettled, malformed or unbound retained accounting');
   estimated+=r.estimatedMicroUsd;actual+=r.actualCostMicroUsd??0;
  }
  if(!Number.isSafeInteger(estimated)||!Number.isSafeInteger(actual))reviewRefuse('history-binding','historical accounting overflow');
  // Full exact immutable snapshot; only digest/totals leave this function.
  const historyDigest=hash(rows.map(r=>[r.id,r.organizationId,r.userId,r.provider,r.model,r.status,r.estimatedMicroUsd,r.actualCostMicroUsd,r.usageRecordId,r.admittedAt.toISOString(),r.settledAt?.toISOString()]));
  return {historyDigest,historyCount:rows.length,historyEstimatedMicroUsd:estimated,historyAccountedActualMicroUsd:actual,providerInvoiceVerified:false as const};
 };
 const checkReview=(s:Signed<GroqOperatorReview>,now=Date.now())=>{
  const r=s?.body;
  const reason='invalid, expired or mismatched independent Free review';
  if(!r||Object.keys(r).sort().join(',')!==reviewKeys.join(',')||r.policy!==version||r.model!==policy.model||r.endpoint!==endpoint||r.fixtureDigest!==policy.fixtureSha256||r.wireDigest!==policy.canonicalSha256||
   r.plan!=='free'||r.billingEnabled!==false||r.paymentMethodPresent!==false||r.overageEnabled!==false||r.modelEnabled!==true||r.providerQuota!=='UNKNOWN_PROVIDER_ENFORCED'||![r.accountRef,r.projectRef,r.actorRef,r.tenantRef,r.credentialRevisionRef,r.historyDigest,r.reviewReceiptDigest,r.consoleEvidenceDigest,r.promptBoundEvidenceDigest].every(digest)||
   !amount(r.promptTokenCeiling)||r.promptTokenCeiling<1||r.promptTokenCeiling>6144)reviewRefuse('review-claims',reason);
  if(!signatureValid(reviewPublicKey,'operator-console-review',s))reviewRefuse('review-signature',reason);
  if(!Number.isSafeInteger(r.reviewedAtMs)||!Number.isSafeInteger(r.expiresAtMs)||r.reviewedAtMs>now||r.expiresAtMs<=now||r.expiresAtMs-r.reviewedAtMs>5*60000)reviewRefuse('review-time',reason);
  return r;
 };
 const binding=async(tx:Prisma.TransactionClient,a:TenantCtx,r:GroqOperatorReview,ownId?:string,boundJobId?:string)=>{
  const i=await identity(tx,a),h=await history(tx,ownId,boundJobId);
  if(i.actorRef!==r.actorRef||i.tenantRef!==r.tenantRef||i.credentialRevisionRef!==r.credentialRevisionRef)reviewRefuse('credential-binding','actor, credential revision or complete historical accounting changed');
  if(h.historyDigest!==r.historyDigest)reviewRefuse('history-binding','actor, credential revision or complete historical accounting changed');
  return h;
 };
 const opRef=(r:GroqOperatorReview)=>'prov02b:'+hmac(['groq-director-edu03-once-v1',r.accountRef,r.wireDigest]);
 const checkConsent=(review:Signed<GroqOperatorReview>,consent:Signed<Consent>)=>{
  const r=review.body,c=consent?.body;
  if(!c||!signatureValid(serverPublicKey,'authenticated-owner-consent',consent)||c.reviewDigest!==hash(review)||c.actorRef!==r.actorRef||c.tenantRef!==r.tenantRef||c.credentialRevisionRef!==r.credentialRevisionRef||c.historyDigest!==r.historyDigest||c.confirmation!=='ONE_FREE_REQUEST_QUOTA_UNKNOWN'||!Number.isSafeInteger(c.consentedAtMs)||c.consentedAtMs<r.reviewedAtMs||c.consentedAtMs>=r.expiresAtMs||c.consentedAtMs>Date.now())refuse('authenticated separate owner consent required');
 };
 const readGrant=async(tx:Prisma.TransactionClient,id:string,allowExpired=false)=>{
  const row=await tx.groqDirectorGrant.findUnique({where:{id}});
  if(!row||!row.authorityJson||!row.authoritySignature)throw new RetainedDispatchRefusedError('server-issued native grant required');
  let body:GrantBody;try{body=JSON.parse(row.authorityJson);}catch{return refuse('invalid stored authority');}
  const s={body,signature:row.authoritySignature};
  if(canonicalStringify(body)!==row.authorityJson||!signatureValid(serverPublicKey,body.liveAuthorization?'issued-live-grant':'issued-grant',s)||body.version!==version||body.id!==id||hash(s)!==row.grantDigest)refuse('stored authority signature mismatch');
  const r=checkReview(body.review,allowExpired?body.issuedAtMs:Date.now());checkConsent(body.review,body.consent);
  if(body.liveAuthorization){
   const l=body.liveAuthorization.body;
   if(!l||Object.keys(l).sort().join(',')!=='actorRef,confirmation,consentedAtMs,credentialRevisionRef,reviewDigest,tenantRef,wireDigest'||!signatureValid(serverPublicKey,'authenticated-owner-live-consent',body.liveAuthorization)||l.reviewDigest!==hash(body.review)||l.actorRef!==r.actorRef||l.tenantRef!==r.tenantRef||l.credentialRevisionRef!==r.credentialRevisionRef||l.wireDigest!==r.wireDigest||l.confirmation!==LIVE_GROQ_CONFIRMATION||!Number.isSafeInteger(l.consentedAtMs)||l.consentedAtMs!==body.consent.body.consentedAtMs||l.consentedAtMs<r.reviewedAtMs||l.consentedAtMs>=r.expiresAtMs||l.consentedAtMs>body.issuedAtMs)return refuse('invalid explicit live authorization');
  }
  if(opRef(r)!==id||row.accountRef!==r.accountRef||row.tenantRef!==r.tenantRef||row.actorRef!==r.actorRef||row.projectRef!==r.projectRef||row.credentialRevisionRef!==r.credentialRevisionRef||row.wireDigest!==r.wireDigest||row.reviewDigest!==hash(body.review)||row.consentDigest!==hash(body.consent)||row.expiresAt.getTime()!==r.expiresAtMs||row.tokenCeiling!==r.promptTokenCeiling+policy.maxCompletionTokens||row.quotaWindowsJson!==canonicalStringify({remaining:'UNKNOWN',providerEnforced:true}))refuse('stored grant metadata mismatch');
  return {row,r,body};
 };
 const exactHold=async(tx:Prisma.TransactionClient,a:TenantCtx,id:string,r:GroqOperatorReview,gd:string)=>{
  const retained=await tx.providerSpendRetention.findUnique({where:{id}}),mirror=await tx.spendReservation.findUnique({where:{id}});
  if(!retained||!mirror||retained.accountRef!==r.accountRef||retained.tenantRef!==r.tenantRef||retained.quotaWindowRef!==hash([version,'local-validity-not-provider-quota',id,r.reviewedAtMs,r.expiresAtMs])||retained.windowStartAt.getTime()!==r.reviewedAtMs||retained.windowEndAt.getTime()!==r.expiresAtMs||retained.quoteDigest!==gd||retained.entitlementDigest!==r.reviewReceiptDigest||retained.reservedUnits!==1||retained.reservedMicroUsd!==0||retained.accountCapMicroUsd!==0||retained.tenantCapMicroUsd!==0||retained.deploymentCapMicroUsd!==0||retained.windowUnitsCap!==1||retained.retainUntil.getTime()!==r.reviewedAtMs+365*86400000||mirror.organizationId!==a.organizationId||mirror.userId!==a.userId||mirror.provider!==policy.provider||mirror.model!==policy.model||mirror.estimatedMicroUsd!==0||mirror.usageRecordId!==null)throw new RetainedDispatchRefusedError('native grant retained/mirror mismatch');
  return {retained,mirror};
 };
 // Explicitly separate actual configured mode from the fictional test lane.
 // Native methods still verify the signed operation and bound job/lease.
 const fixtureActor=async(tx:Prisma.TransactionClient,a:TenantCtx)=>{
  if(nativeMode==='live'){if(process.env.NODE_ENV==='test'||isHermeticNetGuardTransport())return refuse("native live transport disabled in test runtime");return;}
  if(!nativeGroqFixtureDatasourceAllowed())refuse("native SDK qualification disabled");
  const u=await tx.user.findUnique({where:{id:a.userId},select:{email:true}});
  if(!u?.email.endsWith("@sl02j5.fixture.test"))refuse("native qualification requires a fictional actor");
 };
 type NativeStamp={nativeJobId:string;nativeJobPayloadDigest:string;nativeJobBindingSignature:string};
 const stampBody=(row:{id:string;grantDigest:string;actorRef:string;tenantRef:string;expiresAt:Date},jobId:string,payloadDigest:string)=>({version:1,policy:GROQ_NATIVE_JOB_POLICY,id:row.id,grantDigest:row.grantDigest,actorRef:row.actorRef,tenantRef:row.tenantRef,jobId,payloadDigest,expiresAtMs:row.expiresAt.getTime()});
 const lockNativeAdmission=async(tx:Prisma.TransactionClient,a:TenantCtx)=>{
  if(!sqlite){
   const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Organization" WHERE id=${a.organizationId} FOR UPDATE`;
   if(rows.length!==1)return refuse("native organization missing");
  }else{
   await tx.$executeRaw`UPDATE "Organization" SET id=id WHERE 1=0`;
   if(!await tx.organization.findUnique({where:{id:a.organizationId},select:{id:true}}))return refuse("native organization missing");
  }
 };
 const reserveHold=async(tx:Prisma.TransactionClient,a:TenantCtx,id:string,r:GroqOperatorReview,row:{grantDigest:string},native?:NativeStamp)=>{
    await tx.providerSpendRetention.create({data:{id,accountRef:r.accountRef,tenantRef:r.tenantRef,quotaWindowRef:hash([version,'local-validity-not-provider-quota',id,r.reviewedAtMs,r.expiresAtMs]),windowStartAt:new Date(r.reviewedAtMs),windowEndAt:new Date(r.expiresAtMs),quoteDigest:row.grantDigest,entitlementDigest:r.reviewReceiptDigest,accountCapMicroUsd:0,tenantCapMicroUsd:0,deploymentCapMicroUsd:0,windowUnitsCap:1,reservedUnits:1,reservedMicroUsd:0,retainUntil:new Date(r.reviewedAtMs+365*86400000),state:'pending'}});
    await tx.spendReservation.create({data:{id,organizationId:a.organizationId,userId:a.userId,provider:policy.provider,model:policy.model,estimatedMicroUsd:0,status:'pending'}});
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:'reviewed',revokedAt:null,retainedId:null,nativeJobId:null,nativeJobPayloadDigest:null,nativeJobBindingSignature:null,grantDigest:row.grantDigest},data:{phase:'reserved',retainedId:id,...(native??{})}})).count!==1)refuse('reservation conflict');

 };
 const checkNativeJob=async(tx:Prisma.TransactionClient,a:TenantCtx,row:{id:string;grantDigest:string;actorRef:string;tenantRef:string;expiresAt:Date;credentialRevisionRef:string;tokenCeiling:number;nativeJobId:string|null;nativeJobPayloadDigest:string|null;nativeJobBindingSignature:string|null},requireLease:boolean)=>{
  const {nativeJobId:id,nativeJobPayloadDigest:pd,nativeJobBindingSignature:sig}=row;
  if(!id||!pd||!sig||!signatureValid(serverPublicKey,"native-job-binding",{body:stampBody(row,id,pd),signature:sig}))return refuse("native job binding signature mismatch");
  const j=await tx.job.findUnique({where:{id}});
  if(!j||j.id!==nativeGroqJobId(row.id,row.grantDigest)||j.organizationId!==a.organizationId||j.userId!==a.userId||j.kind!=="studio-slide-direction"||j.entityId!==j.id||j.maxAttempts!==1||j.idempotencyKey!=="studio-slide-direction:"+j.id||!j.payload||nativeGroqPayloadDigest(j.payload)!==pd)return refuse("native job binding mismatch");
  const b=parseNativeGroqBinding(j.payload);
  const {body}=await readGrant(tx,row.id,true);
  if(liveMode!==!!body.liveAuthorization||b.version!==(liveMode?2:1)||b.liveAuthorizationDigest!==(body.liveAuthorization?hash(body.liveAuthorization):undefined))return refuse("native execution authorization mismatch");
  if(b.grantId!==row.id||b.grantDigest!==row.grantDigest||b.credentialRevisionRef!==row.credentialRevisionRef||b.promptTokenCeiling+policy.maxCompletionTokens!==row.tokenCeiling||b.jobId!==j.id||b.organizationId!==a.organizationId||b.userId!==a.userId||b.expiresAt!==row.expiresAt.getTime())return refuse("native job payload mismatch");
  if(requireLease){const lease=currentJobLease();if(!lease||lease.jobId!==j.id||lease.leaseToken!==j.leaseToken||j.status!=="running"||j.attempts!==1||j.cancelRequested||!j.leaseExpiresAt||j.leaseExpiresAt.getTime()<=Date.now())return refuse("native job lease unavailable");}
  return {job:j,binding:b};
 };
 // This token is never serialized or accepted from a caller. The service
 // authorizes one secret read only after its own successful consume commit.
 const committedReads=new Map<string,{jobId:string;leaseToken:number;revision:string}>();
 return {
  /** Trusted server metadata only, never a credential value or admission. */
  async reviewContext(){return txRun(async(tx,a)=>({...await identity(tx,a),...await history(tx),policy:version,fixtureDigest:policy.fixtureSha256,wireDigest:policy.canonicalSha256,model:policy.model,endpoint,requestBytesLimit:policy.requestBytesLimit,maxCompletionTokens:policy.maxCompletionTokens,quota:'UNKNOWN_PROVIDER_ENFORCED' as const}));},
  /** The future authenticated explicit action gate must call this internal
   * service after rendering the exact review and confirmation, never pass
   * arbitrary caller-created signatures. This is historical J3 consent only;
   * J6 explicit live issuance requires its separate owner action. */
  async captureOwnerConsent(review:Signed<GroqOperatorReview>,confirmation:{reviewDigest:string;action:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}){
   return txRun(async(tx,a)=>{
    const r=checkReview(review);await binding(tx,a,r);checkReview(review);
    if(confirmation.action!=='ONE_FREE_REQUEST_QUOTA_UNKNOWN'||confirmation.reviewDigest!==hash(review))refuse('exact explicit confirmation required');
    return signRecord(serverSigningKey,'authenticated-owner-consent',{reviewDigest:hash(review),actorRef:r.actorRef,tenantRef:r.tenantRef,credentialRevisionRef:r.credentialRevisionRef,historyDigest:r.historyDigest,consentedAtMs:Date.now(),confirmation:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'} as Consent);
   });
  },
  async issue(review:Signed<GroqOperatorReview>,consent:Signed<Consent>){
   return txRun(async(tx,a)=>{
    const r=checkReview(review);checkConsent(review,consent);const h=await binding(tx,a,r);checkReview(review);
    const id=opRef(r),body:GrantBody={version,id,review,consent,historyCount:h.historyCount,historyEstimatedMicroUsd:h.historyEstimatedMicroUsd,historyAccountedActualMicroUsd:h.historyAccountedActualMicroUsd,issuedAtMs:Date.now()},g=signRecord(serverSigningKey,'issued-grant',body);
    await tx.groqDirectorGrant.create({data:{id,accountRef:r.accountRef,tenantRef:r.tenantRef,actorRef:r.actorRef,projectRef:r.projectRef,credentialRevisionRef:r.credentialRevisionRef,grantDigest:hash(g),consentDigest:hash(consent),reviewDigest:hash(review),wireDigest:r.wireDigest,quotaWindowsJson:canonicalStringify({remaining:'UNKNOWN',providerEnforced:true}),tokenCeiling:r.promptTokenCeiling+policy.maxCompletionTokens,phase:'reviewed',expiresAt:new Date(r.expiresAtMs),authorityJson:canonicalStringify(body),authoritySignature:g.signature}});
    return {id,grantDigest:hash(g),quota:'UNKNOWN_PROVIDER_ENFORCED' as const,actualDispatch:false as const};
   });
  },
  async inspectLiveReview(review:Signed<GroqOperatorReview>){
   if(!liveMode)return refuse('live authority is not configured');
   return txRun(async(tx,a)=>{await fixtureActor(tx,a);const r=checkReview(review);await binding(tx,a,r);checkReview(review);return {reviewDigest:hash(review),model:r.model,wireDigest:r.wireDigest,credentialRevisionRef:r.credentialRevisionRef,accountRef:r.accountRef,projectRef:r.projectRef,promptTokenCeiling:r.promptTokenCeiling,expiresAtMs:r.expiresAtMs,plan:r.plan,providerQuota:r.providerQuota,charge:'unverified' as const};});
  },
  async issueLive(review:Signed<GroqOperatorReview>,confirmation:{reviewDigest:string;action:typeof LIVE_GROQ_CONFIRMATION}){
   if(!liveMode)return refuse('live issuance is not configured');
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);const r=checkReview(review),h=await binding(tx,a,r);checkReview(review);
    if(confirmation.action!==LIVE_GROQ_CONFIRMATION||confirmation.reviewDigest!==hash(review))return refuse('exact explicit live confirmation required');
    const consentedAtMs=Date.now(),identity={reviewDigest:hash(review),actorRef:r.actorRef,tenantRef:r.tenantRef,credentialRevisionRef:r.credentialRevisionRef,consentedAtMs};
    const consent=signRecord(serverSigningKey,'authenticated-owner-consent',{...identity,historyDigest:r.historyDigest,confirmation:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'} as Consent);
    const liveAuthorization=signRecord(serverSigningKey,'authenticated-owner-live-consent',{...identity,wireDigest:r.wireDigest,confirmation:LIVE_GROQ_CONFIRMATION} as LiveConsent);
    const id=opRef(r),body:GrantBody={version,id,review,consent,liveAuthorization,historyCount:h.historyCount,historyEstimatedMicroUsd:h.historyEstimatedMicroUsd,historyAccountedActualMicroUsd:h.historyAccountedActualMicroUsd,issuedAtMs:Date.now()},g=signRecord(serverSigningKey,'issued-live-grant',body);
    checkReview(review);
    await tx.groqDirectorGrant.create({data:{id,accountRef:r.accountRef,tenantRef:r.tenantRef,actorRef:r.actorRef,projectRef:r.projectRef,credentialRevisionRef:r.credentialRevisionRef,grantDigest:hash(g),consentDigest:hash(consent),reviewDigest:hash(review),wireDigest:r.wireDigest,quotaWindowsJson:canonicalStringify({remaining:'UNKNOWN',providerEnforced:true}),tokenCeiling:r.promptTokenCeiling+policy.maxCompletionTokens,phase:'reviewed',expiresAt:new Date(r.expiresAtMs),authorityJson:canonicalStringify(body),authoritySignature:g.signature}});
    return {id,grantDigest:hash(g),quota:'UNKNOWN_PROVIDER_ENFORCED' as const,actualDispatch:false as const,expiresAtMs:r.expiresAtMs};
   });
  },
  async liveOperationStatus(){
   if(!liveMode)return refuse("live authority is not configured");
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);
    const rows=await tx.groqDirectorGrant.findMany({where:{actorRef:hmac(['groq-director-actor-v1',a.organizationId,a.userId]),tenantRef:retainedTenantRef(key,a),wireDigest:policy.canonicalSha256},take:2,select:{id:true}});
    if(rows.length!==1)return null;
    const {row,r,body}=await readGrant(tx,rows[0].id,true);if(!body.liveAuthorization)return null;
    let billing:{state:string;actualMicroUsd:number|null;verified:boolean}={state:'unreserved',actualMicroUsd:null,verified:false};
    if(row.retainedId){const {retained,mirror}=await exactHold(tx,a,row.id,r,row.grantDigest);const verified=!!row.billingEvidenceDigest&&['settled','overrun'].includes(retained.state)&&retained.actualUnits===1&&amount(retained.actualMicroUsd)&&mirror.status==='settled'&&mirror.actualCostMicroUsd===retained.actualMicroUsd;
     billing={state:retained.state,actualMicroUsd:verified?retained.actualMicroUsd:null,verified};}
    return {id:row.id,grantDigest:row.grantDigest,phase:row.phase,expiresAtMs:row.expiresAt.getTime(),billing};
   });
  },
  async activeLiveGrant(){
   if(!liveMode)return refuse('live authority is not configured');
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);const i=await identity(tx,a);
    const matches=await tx.groqDirectorGrant.findMany({where:{actorRef:i.actorRef,tenantRef:i.tenantRef,credentialRevisionRef:i.credentialRevisionRef,wireDigest:policy.canonicalSha256,phase:{in:['reviewed','reserved']},revokedAt:null,expiresAt:{gt:new Date()}},take:2,select:{id:true}});
    if(matches.length!==1)return null;
    const {row,r,body}=await readGrant(tx,matches[0].id);
    if(!body.liveAuthorization)return null;
    if(row.phase==='reviewed')await binding(tx,a,r);else{const {job}=await checkNativeJob(tx,a,row,false);await binding(tx,a,r,row.id,job.id);}
    return {id:row.id,expiresAtMs:row.expiresAt.getTime(),phase:row.phase};
   });
  },
  async reserve(id:string){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id);if(body.liveAuthorization||row.phase!=='reviewed'||row.revokedAt||row.retainedId||row.nativeJobId||row.nativeJobPayloadDigest||row.nativeJobBindingSignature)refuse('operation unavailable');
    await binding(tx,a,r);checkReview(body.review);
    await reserveHold(tx,a,id,r,row);
    return {id,incrementalReservedMicroUsd:0,actualDispatch:false as const};
   });
  },
  async consume(id:string){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id);if(body.liveAuthorization||row.phase!=='reserved'||row.revokedAt||row.retainedId!==id||row.consumedAt||row.nativeJobId||row.nativeJobPayloadDigest||row.nativeJobBindingSignature)refuse('one attempt not available');
    await binding(tx,a,r,id);const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest);if(retained.state!=='pending'||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=='pending'||mirror.actualCostMicroUsd!==null)refuse('pending hold mismatch');
    checkReview(body.review);
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:'reserved',revokedAt:null,consumedAt:null,grantDigest:row.grantDigest},data:{phase:'consumed',consumedAt:new Date()}})).count!==1)refuse('consume conflict');
    if((await tx.providerSpendRetention.updateMany({where:{id,state:'pending',actualUnits:null,actualMicroUsd:null},data:{state:'uncertain'}})).count!==1)refuse('retention conflict');
    // No secret read or IO; future transport must recheck this exact revision
    // and never retry, even if subsequent credential read/dispatch fails.
    return {id,credentialRevisionRef:r.credentialRevisionRef,consumed:true as const,charge:'uncertain' as const,actualDispatch:false as const};
   });
  },
  /** Atomic hold + exactly one signed job binding. Caller callback is a
   * trusted server service, not a request callback or body. */
  async reserveNativeJob(id:string,makeBinding:(meta:{id:string;grantDigest:string;credentialRevisionRef:string;expiresAt:number;promptTokenCeiling:number;jobId:string;liveAuthorizationDigest?:string},tx:Prisma.TransactionClient)=>Promise<NativeGroqBinding>){
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);await lockNativeAdmission(tx,a);
    const {row,r,body}=await readGrant(tx,id);
    if(liveMode!==!!body.liveAuthorization)return refuse("native execution authorization mismatch");
    const liveAuthorizationDigest=body.liveAuthorization?hash(body.liveAuthorization):undefined;
    const jobId=nativeGroqJobId(id,row.grantDigest),b=await makeBinding({id,grantDigest:row.grantDigest,credentialRevisionRef:r.credentialRevisionRef,expiresAt:r.expiresAtMs,promptTokenCeiling:r.promptTokenCeiling,jobId,...(liveAuthorizationDigest?{liveAuthorizationDigest}:{})},tx),payload=canonicalStringify(b),pd=nativeGroqPayloadDigest(payload);
    const parsed=parseNativeGroqBinding(payload);
    if(parsed.version!==(liveMode?2:1)||parsed.liveAuthorizationDigest!==liveAuthorizationDigest||parsed.jobId!==jobId||parsed.grantId!==id||parsed.grantDigest!==row.grantDigest||parsed.credentialRevisionRef!==r.credentialRevisionRef||parsed.organizationId!==a.organizationId||parsed.userId!==a.userId||parsed.expiresAt!==r.expiresAtMs||parsed.promptTokenCeiling!==r.promptTokenCeiling)return refuse("native job input mismatch");
    if(row.nativeJobId){
     const current=await checkNativeJob(tx,a,row,false);
     if(row.nativeJobPayloadDigest!==pd||current.job.payload!==payload)return refuse("native standing job differs");
     const i=await identity(tx,a);if(i.credentialRevisionRef!==r.credentialRevisionRef||i.actorRef!==r.actorRef||i.tenantRef!==r.tenantRef)return refuse("native standing job identity changed");
     return {job:current.job,cacheHit:true};
    }
    if(row.phase!=="reviewed"||row.revokedAt||row.retainedId||row.nativeJobPayloadDigest||row.nativeJobBindingSignature)return refuse("native operation unavailable");
    await binding(tx,a,r);checkReview(body.review);
    const signature=signRecord(serverSigningKey,"native-job-binding",stampBody(row,jobId,pd)).signature;
    await reserveHold(tx,a,id,r,row,{nativeJobId:jobId,nativeJobPayloadDigest:pd,nativeJobBindingSignature:signature});
    const job=await tx.job.create({data:{id:jobId,organizationId:a.organizationId,userId:a.userId,kind:"studio-slide-direction",entityId:jobId,status:"pending",maxAttempts:1,idempotencyKey:"studio-slide-direction:"+jobId,payload,label:"Groq SDK qualification queued"}});
    return {job,cacheHit:false};
   });
  },
  async consumeNativeJob(id:string,checkInputs:(b:NativeGroqBinding,tx:Prisma.TransactionClient)=>Promise<void>){
   const committed=await txRun(async(tx,a)=>{
    await fixtureActor(tx,a);await lockNativeAdmission(tx,a);
    const {row,r,body}=await readGrant(tx,id);
    if(row.phase!=="reserved"||row.revokedAt||row.retainedId!==id||row.consumedAt)return refuse("native attempt unavailable");
    const {job,binding:b}=await checkNativeJob(tx,a,row,true);
    await checkInputs(b,tx);await binding(tx,a,r,id,job.id);
    const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest);
    if(retained.state!=="pending"||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=="pending"||mirror.actualCostMicroUsd!==null)return refuse("native pending hold mismatch");
    checkReview(body.review);await checkNativeJob(tx,a,row,true);
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:"reserved",revokedAt:null,consumedAt:null,grantDigest:row.grantDigest,nativeJobId:job.id,nativeJobPayloadDigest:row.nativeJobPayloadDigest,nativeJobBindingSignature:row.nativeJobBindingSignature},data:{phase:"consumed",consumedAt:new Date()}})).count!==1)return refuse("native consume conflict");
    if((await tx.providerSpendRetention.updateMany({where:{id,state:"pending",actualUnits:null,actualMicroUsd:null},data:{state:"uncertain"}})).count!==1)return refuse("native retention conflict");
    return {id,credentialRevisionRef:r.credentialRevisionRef,consumed:true as const,charge:"uncertain" as const,actualDispatch:false as const,jobId:job.id,leaseToken:job.leaseToken};
   });
   committedReads.set(id,{jobId:committed.jobId,leaseToken:committed.leaseToken,revision:committed.credentialRevisionRef});
   const {jobId:_,leaseToken:__,...proof}=committed;return proof;
  },
  async readExactNativeCredential(id:string,revision:string,checkInputs:(b:NativeGroqBinding,tx:Prisma.TransactionClient)=>Promise<void>){
   const permit=committedReads.get(id);committedReads.delete(id);
   if(!permit||permit.revision!==revision)return refuse("one committed native secret read required");
   const encrypted=await txRun(async(tx,a)=>{
    await fixtureActor(tx,a);await lockNativeAdmission(tx,a);
    const {row,r}=await readGrant(tx,id);
    const {job,binding:b}=await checkNativeJob(tx,a,row,true);
    if(row.phase!=="consumed"||!row.consumedAt||row.revokedAt||row.billingEvidenceDigest||r.credentialRevisionRef!==revision||job.id!==permit.jobId||job.leaseToken!==permit.leaseToken)return refuse("native consumed grant mismatch");
    const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest);
    if(retained.state!=="uncertain"||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=="pending"||mirror.actualCostMicroUsd!==null)return refuse("native consumed hold mismatch");
    await checkInputs(b,tx);await binding(tx,a,r,id,job.id);
    const meta=await credentialMetadata(tx,a),i=identityFromCredential(a,meta);
    if(i.credentialRevisionRef!==revision||i.actorRef!==r.actorRef||i.tenantRef!==r.tenantRef)return refuse("native credential revision changed");
    const exact=await tx.providerCredential.findFirst({where:{id:meta.id,userId:a.userId,provider:"groq",capability:"chat",baseUrl:meta.baseUrl,isActive:true,revisionToken:meta.revisionToken},select:{apiKey:true}});
    if(!exact)return refuse("native credential unavailable");
    return exact.apiKey;
   });
   const key=decryptSecret(encrypted);if(nativeMode!=="live"&&key!=="fictional-groq-sdk-fixture")return refuse("native transport test key must be fictional");if(nativeMode==="live"&&(!key||key==="fictional-groq-sdk-fixture"||key.length>4096||/[\r\n\s]/.test(key)))return refuse("native live credential invalid");
   return {revision,key};
  },
  async verifyNativeJobRead(id:string,jobId:string){
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);const {row,r}=await readGrant(tx,id,true),{job}=await checkNativeJob(tx,a,row,false);
    if(job.id!==jobId||hmac(['groq-director-actor-v1',a.organizationId,a.userId])!==r.actorRef||retainedTenantRef(key,a)!==r.tenantRef)return refuse("native job read actor mismatch");
    return {jobId:job.id};
   });
  },
  async verifyNativeDispatch(id:string,revision:string,checkInputs:(b:NativeGroqBinding,tx:Prisma.TransactionClient)=>Promise<void>){
   return txRun(async(tx,a)=>{
    await fixtureActor(tx,a);await lockNativeAdmission(tx,a);const {row,r}=await readGrant(tx,id),{job,binding:b}=await checkNativeJob(tx,a,row,true);
    if(row.phase!=="consumed"||!row.consumedAt||row.revokedAt||row.billingEvidenceDigest||r.credentialRevisionRef!==revision)return refuse("native dispatch proof changed");
    const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest);
    if(retained.state!=="uncertain"||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=="pending"||mirror.actualCostMicroUsd!==null)return refuse("native dispatch hold changed");
    await checkInputs(b,tx);await binding(tx,a,r,id,job.id);
   });
  },
  discardNativeRead(id:string){committedReads.delete(id);},
  async revoke(id:string){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id,true);
    if(liveMode!==!!body.liveAuthorization)return refuse("native authority mode mismatch");
    if(hmac(['groq-director-actor-v1',a.organizationId,a.userId])!==r.actorRef||retainedTenantRef(key,a)!==r.tenantRef)refuse('revocation actor mismatch');
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:{in:['reviewed','reserved']},revokedAt:null,grantDigest:row.grantDigest},data:{phase:'revoked',revokedAt:new Date()}})).count!==1)refuse('operation already consumed or revoked');
   });
  },
  async settle(id:string,evidence:Signed<GroqBillingReview>){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id,true),e=evidence?.body;
    if(liveMode!==!!body.liveAuthorization)return refuse("native authority mode mismatch");
    if(!e||!signatureValid(reviewPublicKey,'independent-billing-review',evidence)||e.operationId!==id||e.grantDigest!==row.grantDigest||e.accountRef!==r.accountRef||e.projectRef!==r.projectRef||!digest(e.receiptDigest)||e.actualRequests!==1||!amount(e.actualMicroUsd)||!row.consumedAt||row.phase!=='consumed'||row.retainedId!==id||!Number.isSafeInteger(e.verifiedAtMs)||e.verifiedAtMs<row.consumedAt.getTime()||e.verifiedAtMs>Date.now())refuse('independent exact billing review required');
    if(hmac(['groq-director-actor-v1',a.organizationId,a.userId])!==r.actorRef||retainedTenantRef(key,a)!==r.tenantRef)refuse('billing actor mismatch');
    const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest),state=e.actualMicroUsd===0?'settled':'overrun',ed=hash(evidence);
    if(row.billingEvidenceDigest===ed&&retained.state===state&&retained.actualUnits===1&&retained.actualMicroUsd===e.actualMicroUsd&&mirror.status==='settled'&&mirror.actualCostMicroUsd===e.actualMicroUsd)return;
    if(row.billingEvidenceDigest||retained.state!=='uncertain'||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=='pending'||mirror.actualCostMicroUsd!==null)refuse('billing conflict');
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:'consumed',billingEvidenceDigest:null},data:{billingEvidenceDigest:ed}})).count!==1)refuse('billing CAS conflict');
    if((await tx.providerSpendRetention.updateMany({where:{id,state:'uncertain',actualUnits:null,actualMicroUsd:null},data:{state,actualUnits:1,actualMicroUsd:e.actualMicroUsd,settledAt:new Date()}})).count!==1)refuse('retention CAS conflict');
    if((await tx.spendReservation.updateMany({where:{id,status:'pending',actualCostMicroUsd:null},data:{status:'settled',actualCostMicroUsd:e.actualMicroUsd,settledAt:new Date()}})).count!==1)refuse('mirror CAS conflict');
   });
  }
 };
}
