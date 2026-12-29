// PROV02B offline evidence contract. A correctly shaped record is NOT proof
// that an external account is entitled, affordable, or qualified. Production
// enrollment remains empty; this is a deterministic validator for a trusted
// FUTURE review registry and synthetic fixtures only.
import {createHash,createHmac} from "node:crypto";

export type ReviewCapability="chat"|"vision"|"tts"|"asr"|"image"|"video";
export type ReviewUnit="request"|"character"|"image"|"second"|"token";
export interface ReviewedAccountQuote {
  id:string;
  organizationId:string;
  userId:string;
  accountRef:string; // opaque, server-issued account HMAC; no raw provider ID
  credentialRevisionRef:string; // server-verified key revision HMAC, not key
  provider:string;
  model:string;
  capability:ReviewCapability;
  endpoint:string;
  unit:ReviewUnit;
  quoteKind:"paid-bounded"|"free-no-overage";
  priceNumeratorMicroUsd:number;
  priceDenominatorUnits:number;
  maxOperationUnits:number;
  accountWindowUnitsCap:number;
  accountCapMicroUsd:number;
  tenantCapMicroUsd:number;
  deploymentCapMicroUsd:number;
  overageProhibited:boolean;
  pricingEvidenceSha256:string;
  entitlementEvidenceSha256:string;
  reviewReceiptSha256:string;
  retentionPolicySha256:string; // approved future retention evidence
  pricingSourceUrl:string;
  entitlementSourceUrl:string;
  reviewedAtMs:number;
  validFromMs:number;
  expiresAtMs:number;
  windowStartMs:number;
  windowEndMs:number;
  retainUntilMs:number;
}
export interface RetainedDispatchRequest {
  grantId:string;
  credentialRevisionRef:string;
  provider:string;
  model:string;
  capability:ReviewCapability;
  endpoint:string;
  unit:ReviewUnit;
  units:number; // actual bounded operation units, never caller cost estimate
  operationId:string;
}
export interface ReviewActor {organizationId:string;userId:string}
export class RetainedDispatchRefusedError extends Error {
  constructor(reason:string){super("Retained dispatch refused: "+reason);this.name="RetainedDispatchRefusedError";}
}

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const digest=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const bounded=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000;
const instant=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0&&n<Date.UTC(2100,0,1);
function https(s:string):boolean{
  try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash&&u.href===s;}
  catch{return false;}
}
const refuse=()=>new RetainedDispatchRefusedError("missing, mismatched, expired or unsafe reviewed quote and entitlement evidence");
export function verifyReviewedAccountQuote(q:ReviewedAccountQuote|undefined,req:RetainedDispatchRequest,actor:ReviewActor|null,now=Date.now()){
  if(!q||!actor||q.id!==req.grantId||actor.organizationId!==q.organizationId||actor.userId!==q.userId||
    q.credentialRevisionRef!==req.credentialRevisionRef||q.provider!==req.provider||q.model!==req.model||q.capability!==req.capability||q.endpoint!==req.endpoint||q.unit!==req.unit||
    !q.provider||!q.model||!["chat","vision","tts","asr","image","video"].includes(q.capability)||
    !["request","character","image","second","token"].includes(q.unit)||
    !/^[a-zA-Z0-9:_-]{1,128}$/.test(req.operationId)||
    ![q.accountRef,q.credentialRevisionRef,q.pricingEvidenceSha256,q.entitlementEvidenceSha256,q.reviewReceiptSha256,q.retentionPolicySha256].every(digest)||
    !https(q.endpoint)||!https(q.pricingSourceUrl)||!https(q.entitlementSourceUrl)||
    ![q.priceNumeratorMicroUsd,q.priceDenominatorUnits,q.maxOperationUnits,q.accountWindowUnitsCap,q.accountCapMicroUsd,q.tenantCapMicroUsd,q.deploymentCapMicroUsd,req.units].every(bounded)||
    q.priceDenominatorUnits<=0||req.units<=0||req.units>q.maxOperationUnits||req.units>q.accountWindowUnitsCap||
    ![q.reviewedAtMs,q.validFromMs,q.expiresAtMs,q.windowStartMs,q.windowEndMs,q.retainUntilMs,now].every(instant)||
    q.reviewedAtMs>now||q.validFromMs>now||q.expiresAtMs<=now||q.windowStartMs>now||q.windowEndMs<=now||q.expiresAtMs>q.windowEndMs||
    q.retainUntilMs<q.windowEndMs||q.retainUntilMs<=now||q.retainUntilMs>q.reviewedAtMs+366*86400000||
    !((q.quoteKind==="paid-bounded"&&q.priceNumeratorMicroUsd>0)||(q.quoteKind==="free-no-overage"&&q.priceNumeratorMicroUsd===0&&q.overageProhibited===true)))
    throw refuse();
  const numerator=BigInt(req.units)*BigInt(q.priceNumeratorMicroUsd);
  const denominator=BigInt(q.priceDenominatorUnits);
  const microUsd=(numerator+denominator-1n)/denominator;
  if(microUsd>1_000_000_000n||microUsd>BigInt(q.accountCapMicroUsd)||microUsd>BigInt(q.tenantCapMicroUsd)||microUsd>BigInt(q.deploymentCapMicroUsd))throw refuse();
  // No actor or credential revision in retained quote digest. The source
  // receipt hashes, exact quoted contract, price and entitlement are bound.
  const quoteDigest=hash(JSON.stringify([
    "prov02b-quote-v1",q.provider,q.model,q.capability,q.endpoint,q.unit,q.quoteKind,q.priceNumeratorMicroUsd,q.priceDenominatorUnits,q.maxOperationUnits,
    q.accountRef,q.accountWindowUnitsCap,q.accountCapMicroUsd,q.tenantCapMicroUsd,q.deploymentCapMicroUsd,q.overageProhibited,
    q.pricingEvidenceSha256,q.entitlementEvidenceSha256,q.reviewReceiptSha256,q.retentionPolicySha256,
    q.pricingSourceUrl,q.entitlementSourceUrl,q.reviewedAtMs,q.validFromMs,q.expiresAtMs,q.windowStartMs,q.windowEndMs,q.retainUntilMs
  ]));
  // Price/credential rotation cannot reset an unchanged entitlement window.
  const quotaWindowRef=hash(JSON.stringify(["prov02b-window-v1",q.accountRef,q.unit,q.windowStartMs,q.windowEndMs]));
  const entitlementDigest=hash(JSON.stringify(["prov02b-entitlement-v1",quotaWindowRef,q.accountWindowUnitsCap,q.overageProhibited,q.entitlementEvidenceSha256,q.entitlementSourceUrl]));
  return {quote:q,quoteDigest,quotaWindowRef,entitlementDigest,reservedUnits:req.units,reservedMicroUsd:Number(microUsd)};
}

/** No raw user/org/operation identifiers in detached receipts. The stable
 * operator-held HMAC key must remain private; real key retention/rotation
 * and account closure reconciliation are not implemented in this preflight. */
export function retainedOperationRef(key:Uint8Array,actor:ReviewActor,operationId:string):string{
  if(key.length<32||!actor.organizationId||!actor.userId||!/^[a-zA-Z0-9:_-]{1,128}$/.test(operationId))
    throw new RetainedDispatchRefusedError("operation identity authority unavailable");
  return "prov02b:"+createHmac("sha256",key).update(JSON.stringify(["prov02b-operation-v1",actor.organizationId,actor.userId,operationId])).digest("hex");
}

export function retainedTenantRef(key:Uint8Array,actor:ReviewActor):string{
  if(key.length<32||!actor.organizationId)throw new RetainedDispatchRefusedError("tenant identity authority unavailable");
  return createHmac("sha256",key).update(JSON.stringify(["prov02b-tenant-v1",actor.organizationId])).digest("hex");
}
