/** SL02J3 server-private one-shot issuer. No route, environment default,
 * secret access, transport or production enrollment is wired. */
import {createHash,createHmac,createPublicKey,sign,verify,type KeyObject} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {rawDatabase as db} from '../raw-db/billing';
import {currentCtx,type TenantCtx} from '../tenant';
import {isLocalSqliteUrl,resolveDatabaseUrl} from '../datasource-url.mjs';
import {canonicalStringify} from '../canonical';
import {GROQ_OFFLINE_POLICY as policy,buildGroqOfflineFixture} from '../authored-slide-groq-offline';
import {retainedTenantRef,RetainedDispatchRefusedError} from './reviewed-spend-evidence';
const version='sl02j3-one-free-operation-v1',endpoint='https://api.groq.com/openai/v1/chat/completions';
const digest=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const amount=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=1_000_000_000;
const hash=(x:unknown)=>createHash('sha256').update(canonicalStringify(x)).digest('hex');
const refuse=(reason:string):never=>{throw new RetainedDispatchRefusedError('Groq operator authority: '+reason);};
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
interface GrantBody {version:string;id:string;review:Signed<GroqOperatorReview>;consent:Signed<Consent>;historyCount:number;historyEstimatedMicroUsd:number;historyAccountedActualMicroUsd:number;issuedAtMs:number}
export interface GroqBillingReview {operationId:string;grantDigest:string;accountRef:string;projectRef:string;receiptDigest:string;verifiedAtMs:number;actualRequests:1;actualMicroUsd:number}
const reviewKeys=['policy','accountRef','projectRef','actorRef','tenantRef','credentialRevisionRef','historyDigest','fixtureDigest','wireDigest','model','endpoint','plan','billingEnabled','paymentMethodPresent','overageEnabled','modelEnabled','providerQuota','reviewReceiptDigest','consoleEvidenceDigest','promptBoundEvidenceDigest','promptTokenCeiling','reviewedAtMs','expiresAtMs'].sort();
export function createGroqDirectorOperatorAuthority(keys:{reviewPublicKey:KeyObject;serverSigningKey:KeyObject;identityKey:Uint8Array},fixtureText:string){
 const {reviewPublicKey,serverSigningKey}=keys,key=Uint8Array.from(keys.identityKey);
 if(key.length<32||reviewPublicKey.type!=='public'||reviewPublicKey.asymmetricKeyType!=='ed25519'||serverSigningKey.type!=='private'||serverSigningKey.asymmetricKeyType!=='ed25519')refuse('private, distinct operator and server signing authority required');
 const serverPublicKey=createPublicKey(serverSigningKey);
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
 const identity=async(tx:Prisma.TransactionClient,a:TenantCtx)=>{
  // Deliberately do not select encrypted apiKey or call any decrypt resolver.
  const c=await tx.providerCredential.findUnique({where:{userId_capability_provider:{userId:a.userId,capability:'chat',provider:'groq'}},select:{id:true,userId:true,capability:true,provider:true,baseUrl:true,isActive:true,revisionToken:true}});
  if(!c||!c.isActive||!c.revisionToken||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(c.revisionToken))||c.provider!=='groq'||c.capability!=='chat'||!['','https://api.groq.com/openai/v1','https://api.groq.com/openai/v1/'].includes(c.baseUrl??''))throw new RetainedDispatchRefusedError('exact active saved credential revision required; legacy NULL needs deliberate re-save');
  return {actorRef:hmac(['groq-director-actor-v1',a.organizationId,a.userId]),tenantRef:retainedTenantRef(key,a),credentialRevisionRef:hmac([version,'credential-revision',c.userId,c.id,c.provider,c.capability,c.baseUrl,c.revisionToken])};
 };
 const history=async(tx:Prisma.TransactionClient,ownId?:string)=>{
  const retained=await tx.providerSpendRetention.findMany({take:2});
  if(ownId?(retained.length!==1||retained[0].id!==ownId):retained.length!==0)refuse('existing detached history needs separately reviewed authority');
  const rows=await tx.spendReservation.findMany({where:ownId?{id:{not:ownId}}:undefined,orderBy:{id:'asc'},take:10001});
  if(rows.length>10000||await tx.job.count({where:{status:{in:['pending','running','interrupted']}}})>0)refuse('bounded settled history / inactive queue required');
  let estimated=0,actual=0;
  for(const r of rows){
   if(r.id.startsWith('prov02:')||r.id.startsWith('prov02b:')||r.status!=='settled'||!amount(r.estimatedMicroUsd)||!amount(r.actualCostMicroUsd)||!r.settledAt||r.settledAt<r.admittedAt||r.settledAt.getTime()>Date.now()||!r.provider||!r.model)refuse('unsettled, malformed or unbound retained accounting');
   estimated+=r.estimatedMicroUsd;actual+=r.actualCostMicroUsd??0;
  }
  if(!Number.isSafeInteger(estimated)||!Number.isSafeInteger(actual))refuse('historical accounting overflow');
  // Full exact immutable snapshot; only digest/totals leave this function.
  const historyDigest=hash(rows.map(r=>[r.id,r.organizationId,r.userId,r.provider,r.model,r.status,r.estimatedMicroUsd,r.actualCostMicroUsd,r.usageRecordId,r.admittedAt.toISOString(),r.settledAt?.toISOString()]));
  return {historyDigest,historyCount:rows.length,historyEstimatedMicroUsd:estimated,historyAccountedActualMicroUsd:actual,providerInvoiceVerified:false as const};
 };
 const checkReview=(s:Signed<GroqOperatorReview>,now=Date.now())=>{
  const r=s?.body;
  if(!r||Object.keys(r).sort().join(',')!==reviewKeys.join(',')||!signatureValid(reviewPublicKey,'operator-console-review',s)||r.policy!==version||r.model!==policy.model||r.endpoint!==endpoint||r.fixtureDigest!==policy.fixtureSha256||r.wireDigest!==policy.canonicalSha256||
   r.plan!=='free'||r.billingEnabled!==false||r.paymentMethodPresent!==false||r.overageEnabled!==false||r.modelEnabled!==true||r.providerQuota!=='UNKNOWN_PROVIDER_ENFORCED'||![r.accountRef,r.projectRef,r.actorRef,r.tenantRef,r.credentialRevisionRef,r.historyDigest,r.reviewReceiptDigest,r.consoleEvidenceDigest,r.promptBoundEvidenceDigest].every(digest)||
   !amount(r.promptTokenCeiling)||r.promptTokenCeiling<1||r.promptTokenCeiling>6144||!Number.isSafeInteger(r.reviewedAtMs)||!Number.isSafeInteger(r.expiresAtMs)||r.reviewedAtMs>now||r.expiresAtMs<=now||r.expiresAtMs-r.reviewedAtMs>5*60000)refuse('invalid, expired or mismatched independent Free review');
  return r;
 };
 const binding=async(tx:Prisma.TransactionClient,a:TenantCtx,r:GroqOperatorReview,ownId?:string)=>{
  const i=await identity(tx,a),h=await history(tx,ownId);
  if(i.actorRef!==r.actorRef||i.tenantRef!==r.tenantRef||i.credentialRevisionRef!==r.credentialRevisionRef||h.historyDigest!==r.historyDigest)refuse('actor, credential revision or complete historical accounting changed');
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
  if(canonicalStringify(body)!==row.authorityJson||!signatureValid(serverPublicKey,'issued-grant',s)||body.version!==version||body.id!==id||hash(s)!==row.grantDigest)refuse('stored authority signature mismatch');
  const r=checkReview(body.review,allowExpired?body.issuedAtMs:Date.now());checkConsent(body.review,body.consent);
  if(opRef(r)!==id||row.accountRef!==r.accountRef||row.tenantRef!==r.tenantRef||row.actorRef!==r.actorRef||row.projectRef!==r.projectRef||row.credentialRevisionRef!==r.credentialRevisionRef||row.wireDigest!==r.wireDigest||row.reviewDigest!==hash(body.review)||row.consentDigest!==hash(body.consent)||row.expiresAt.getTime()!==r.expiresAtMs||row.tokenCeiling!==r.promptTokenCeiling+policy.maxCompletionTokens||row.quotaWindowsJson!==canonicalStringify({remaining:'UNKNOWN',providerEnforced:true}))refuse('stored grant metadata mismatch');
  return {row,r,body};
 };
 const exactHold=async(tx:Prisma.TransactionClient,a:TenantCtx,id:string,r:GroqOperatorReview,gd:string)=>{
  const retained=await tx.providerSpendRetention.findUnique({where:{id}}),mirror=await tx.spendReservation.findUnique({where:{id}});
  if(!retained||!mirror||retained.accountRef!==r.accountRef||retained.tenantRef!==r.tenantRef||retained.quotaWindowRef!==hash([version,'local-validity-not-provider-quota',id,r.reviewedAtMs,r.expiresAtMs])||retained.windowStartAt.getTime()!==r.reviewedAtMs||retained.windowEndAt.getTime()!==r.expiresAtMs||retained.quoteDigest!==gd||retained.entitlementDigest!==r.reviewReceiptDigest||retained.reservedUnits!==1||retained.reservedMicroUsd!==0||retained.accountCapMicroUsd!==0||retained.tenantCapMicroUsd!==0||retained.deploymentCapMicroUsd!==0||retained.windowUnitsCap!==1||retained.retainUntil.getTime()!==r.reviewedAtMs+365*86400000||mirror.organizationId!==a.organizationId||mirror.userId!==a.userId||mirror.provider!==policy.provider||mirror.model!==policy.model||mirror.estimatedMicroUsd!==0||mirror.usageRecordId!==null)throw new RetainedDispatchRefusedError('native grant retained/mirror mismatch');
  return {retained,mirror};
 };
 return {
  /** Trusted server metadata only, never a credential value or admission. */
  async reviewContext(){return txRun(async(tx,a)=>({...await identity(tx,a),...await history(tx),policy:version,fixtureDigest:policy.fixtureSha256,wireDigest:policy.canonicalSha256,model:policy.model,endpoint,requestBytesLimit:policy.requestBytesLimit,maxCompletionTokens:policy.maxCompletionTokens,quota:'UNKNOWN_PROVIDER_ENFORCED' as const}));},
  /** The future authenticated explicit action gate must call this internal
   * service after rendering the exact review and confirmation, never pass
   * arbitrary caller-created signatures. No route exists in this milestone. */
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
  async reserve(id:string){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id);if(row.phase!=='reviewed'||row.revokedAt||row.retainedId)refuse('operation unavailable');
    await binding(tx,a,r);checkReview(body.review);
    await tx.providerSpendRetention.create({data:{id,accountRef:r.accountRef,tenantRef:r.tenantRef,quotaWindowRef:hash([version,'local-validity-not-provider-quota',id,r.reviewedAtMs,r.expiresAtMs]),windowStartAt:new Date(r.reviewedAtMs),windowEndAt:new Date(r.expiresAtMs),quoteDigest:row.grantDigest,entitlementDigest:r.reviewReceiptDigest,accountCapMicroUsd:0,tenantCapMicroUsd:0,deploymentCapMicroUsd:0,windowUnitsCap:1,reservedUnits:1,reservedMicroUsd:0,retainUntil:new Date(r.reviewedAtMs+365*86400000),state:'pending'}});
    await tx.spendReservation.create({data:{id,organizationId:a.organizationId,userId:a.userId,provider:policy.provider,model:policy.model,estimatedMicroUsd:0,status:'pending'}});
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:'reviewed',revokedAt:null,retainedId:null,grantDigest:row.grantDigest},data:{phase:'reserved',retainedId:id}})).count!==1)refuse('reservation conflict');
    return {id,incrementalReservedMicroUsd:0,actualDispatch:false as const};
   });
  },
  async consume(id:string){
   return txRun(async(tx,a)=>{
    const {row,r,body}=await readGrant(tx,id);if(row.phase!=='reserved'||row.revokedAt||row.retainedId!==id||row.consumedAt)refuse('one attempt not available');
    await binding(tx,a,r,id);const {retained,mirror}=await exactHold(tx,a,id,r,row.grantDigest);if(retained.state!=='pending'||retained.actualUnits!==null||retained.actualMicroUsd!==null||mirror.status!=='pending'||mirror.actualCostMicroUsd!==null)refuse('pending hold mismatch');
    checkReview(body.review);
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:'reserved',revokedAt:null,consumedAt:null,grantDigest:row.grantDigest},data:{phase:'consumed',consumedAt:new Date()}})).count!==1)refuse('consume conflict');
    if((await tx.providerSpendRetention.updateMany({where:{id,state:'pending',actualUnits:null,actualMicroUsd:null},data:{state:'uncertain'}})).count!==1)refuse('retention conflict');
    // No secret read or IO; future transport must recheck this exact revision
    // and never retry, even if subsequent credential read/dispatch fails.
    return {id,credentialRevisionRef:r.credentialRevisionRef,consumed:true as const,charge:'uncertain' as const,actualDispatch:false as const};
   });
  },
  async revoke(id:string){
   return txRun(async(tx,a)=>{
    const {row,r}=await readGrant(tx,id,true);
    if(hmac(['groq-director-actor-v1',a.organizationId,a.userId])!==r.actorRef||retainedTenantRef(key,a)!==r.tenantRef)refuse('revocation actor mismatch');
    if((await tx.groqDirectorGrant.updateMany({where:{id,phase:{in:['reviewed','reserved']},revokedAt:null,grantDigest:row.grantDigest},data:{phase:'revoked',revokedAt:new Date()}})).count!==1)refuse('operation already consumed or revoked');
   });
  },
  async settle(id:string,evidence:Signed<GroqBillingReview>){
   return txRun(async(tx,a)=>{
    const {row,r}=await readGrant(tx,id,true),e=evidence?.body;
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
