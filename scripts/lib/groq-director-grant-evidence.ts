/** SL02J fixture-only review contract. Shape validation is not independent
 * proof of an account's entitlement. No production registry or dispatch. */
import {createHash,createHmac} from 'node:crypto';
import {GROQ_OFFLINE_POLICY as policy} from '../../src/lib/ibismuh/authored-slide-groq-offline';
import {verifyReviewedAccountQuote,retainedTenantRef,RetainedDispatchRefusedError,type ReviewedAccountQuote,type ReviewActor} from '../../src/lib/ibismuh/providers/reviewed-spend-evidence';
const dimensions=['RPM','RPD','TPM','TPD'] as const;
type Dimension=typeof dimensions[number];
export interface QuotaWindow {dimension:Dimension; startMs:number; endMs:number; observedAtMs:number; limit:number; used:number; remaining:number;evidenceDigest:string}
export interface ReviewedGroqGrant {
  quote:ReviewedAccountQuote;
  projectRef:string;
  fixtureDigest:string;
  wireDigest:string;
  ownerConsentDigest:string;
  review:{kind:'independently-reviewed-console';digest:string;accountRef:string;projectRef:string;plan:'free';billingEnabled:false;paymentMethodPresent:false;overageEnabled:false;observedAtMs:number};
  promptBound:{kind:'reviewed-conservative-bound';tokenCeiling:number;evidenceDigest:string};
  windows:readonly QuotaWindow[];
}
export const GROQ_GRANT_ENDPOINT='https://api.groq.com/openai/v1/chat/completions';
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validDigest=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const bounded=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=1_000_000_000;
const refuse=(why:string):never=>{throw new RetainedDispatchRefusedError('Groq fixture: '+why);};
export function qualifyReviewedGroqGrant(g:ReviewedGroqGrant, actor:ReviewActor, current:{projectRef:string;credentialRevisionRef:string},key:Uint8Array,now=Date.now()){
  const q=g.quote,r=g.review,p=g.promptBound;
  if(key.length<32||!actor.organizationId||!actor.userId||!r||!p||!Array.isArray(g.windows)||g.windows.length!==4||
    ![g.projectRef,g.ownerConsentDigest,r.digest,p.evidenceDigest].every(validDigest)||g.ownerConsentDigest===r.digest||
    g.fixtureDigest!==policy.fixtureSha256||g.wireDigest!==policy.canonicalSha256||g.projectRef!==current.projectRef||q.credentialRevisionRef!==current.credentialRevisionRef||
    r.kind!=='independently-reviewed-console'||r.accountRef!==q.accountRef||r.projectRef!==g.projectRef||r.plan!=='free'||r.billingEnabled!==false||r.paymentMethodPresent!==false||r.overageEnabled!==false||
    r.digest!==q.reviewReceiptSha256||r.observedAtMs!==q.reviewedAtMs||q.validFromMs<q.reviewedAtMs||q.provider!==policy.provider||q.model!==policy.model||q.endpoint!==GROQ_GRANT_ENDPOINT||q.capability!=='chat'||q.unit!=='request'||q.quoteKind!=='free-no-overage'||q.maxOperationUnits!==1||q.priceNumeratorMicroUsd!==0||q.accountCapMicroUsd!==0||q.tenantCapMicroUsd!==0||q.deploymentCapMicroUsd!==0||
    p.kind!=='reviewed-conservative-bound'||!bounded(p.tokenCeiling)||p.tokenCeiling<1||p.tokenCeiling>6144)refuse('incomplete independent entitlement, consent, exact scope or token bound');
  const tokenCeiling=p.tokenCeiling+policy.maxCompletionTokens;
  const windows=dimensions.map(d=>{
    const matches=g.windows.filter(w=>w.dimension===d);if(matches.length!==1)refuse('independent quota dimension missing or duplicated');const w=matches[0];
    if(![w.startMs,w.endMs,w.observedAtMs].every(x=>Number.isSafeInteger(x)&&x>0)||w.startMs>w.observedAtMs||w.observedAtMs!==r.observedAtMs||w.observedAtMs>now||now>=w.endMs||q.expiresAtMs>w.endMs||
      ![w.limit,w.used,w.remaining].every(bounded)||w.used+w.remaining!==w.limit||!validDigest(w.evidenceDigest)||w.remaining<(d==='RPM'||d==='RPD'?1:tokenCeiling))refuse('quota headroom or window invalid: '+d);
    if(w.endMs-w.startMs>(d==='RPM'||d==='TPM'?60000:86400000))refuse('quota window exceeds reviewed dimension: '+d);
    return Object.freeze({dimension:d,startMs:w.startMs,endMs:w.endMs,observedAtMs:w.observedAtMs,limit:w.limit,used:w.used,remaining:w.remaining,evidenceDigest:w.evidenceDigest});
  });
  const rpd=windows[1];
  if(q.windowStartMs!==rpd.startMs||q.windowEndMs!==rpd.endMs||q.accountWindowUnitsCap!==rpd.limit||q.retainUntilMs<Math.max(...windows.map(w=>w.endMs)))refuse('quote and quota policy mismatch');
  const hmac=(v:unknown)=>createHmac('sha256',key).update(JSON.stringify(v)).digest('hex');
  const id='prov02b:'+hmac(['groq-director-edu03-once-v1',q.accountRef,g.wireDigest]);
  const checked=verifyReviewedAccountQuote(q,{grantId:q.id,credentialRevisionRef:current.credentialRevisionRef,provider:policy.provider,model:policy.model,capability:'chat',endpoint:GROQ_GRANT_ENDPOINT,unit:'request',units:1,operationId:id},actor,now);
  const tenantRef=retainedTenantRef(key,actor),actorRef=hmac(['groq-director-actor-v1',actor.organizationId,actor.userId]);
  const grantDigest=hash(['sl02j-fixture-v1',id,tenantRef,actorRef,g.projectRef,q.credentialRevisionRef,g.fixtureDigest,g.wireDigest,g.ownerConsentDigest,r.digest,r.observedAtMs,p.tokenCeiling,p.evidenceDigest,windows.map(w=>[w.dimension,w.startMs,w.endMs,w.observedAtMs,w.limit,w.used,w.remaining,w.evidenceDigest]),checked.quoteDigest,q.id,q.validFromMs,q.expiresAtMs]);
  return {id,tenantRef,actorRef,grantDigest,tokenCeiling,windows,checked};
}
