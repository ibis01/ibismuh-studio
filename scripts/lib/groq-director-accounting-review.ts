/** SL02J2 offline proposal. Trusted synthetic review bindings only.
 * This is not linked to fixture admission or production. */
import {createHash} from 'node:crypto';
import {RetainedDispatchRefusedError} from '../../src/lib/ibismuh/providers/reviewed-spend-evidence';
import type {QuotaWindow} from './groq-director-grant-evidence';
type Dimension=QuotaWindow['dimension'];
const axes=['RPM','RPD','TPM','TPD'] as const;
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const digest=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const amount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000;
const instant=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<Date.UTC(2100,0,1);
const refuse=(reason:string):never=>{throw new RetainedDispatchRefusedError('Groq accounting review: '+reason);};
export interface HistoricalRetained {
 id:string;accountRef:string;tenantRef:string;quotaWindowRef:string;quoteDigest:string;entitlementDigest:string;
 windowStartMs:number;windowEndMs:number;retainUntilMs:number;createdAtMs:number;settledAtMs:number|null;
 accountCapMicroUsd:number;tenantCapMicroUsd:number;deploymentCapMicroUsd:number;windowUnitsCap:number;
 reservedUnits:number;reservedMicroUsd:number;actualUnits:number|null;actualMicroUsd:number|null;
 state:'pending'|'uncertain'|'settled'|'overrun';
}
export interface HistoricalMirror {
 id:string;provider:string;model:string;tenantRef:string;actorRef:string;estimatedMicroUsd:number;
 actualCostMicroUsd:number|null;status:'pending'|'settled';admittedAtMs:number;settledAtMs:number|null;
}
export interface HistoricalOperation {retained:HistoricalRetained|null;mirror:HistoricalMirror|null}
export function historicalOperationDigest(op:HistoricalOperation){
 const r=op.retained,m=op.mirror;
 return hash(['sl02j2-history-v1',r&&[r.id,r.accountRef,r.tenantRef,r.quotaWindowRef,r.quoteDigest,r.entitlementDigest,r.windowStartMs,r.windowEndMs,r.retainUntilMs,r.createdAtMs,r.settledAtMs,r.accountCapMicroUsd,r.tenantCapMicroUsd,r.deploymentCapMicroUsd,r.windowUnitsCap,r.reservedUnits,r.reservedMicroUsd,r.actualUnits,r.actualMicroUsd,r.state],m&&[m.id,m.provider,m.model,m.tenantRef,m.actorRef,m.estimatedMicroUsd,m.actualCostMicroUsd,m.status,m.admittedAtMs,m.settledAtMs]]);
}
export interface HistoricalWindowBinding {
 dimension:Dimension;relation:'same-window'|'verified-disjoint'|'closed-before-window';startMs:number;endMs:number;reservedUnits:number;evidenceDigest:string;
 reflected?:{units:number;providerSnapshotDigest:string;providerOperationRef:string;evidenceDigest:string};
}
export interface ReviewedHistoricalBinding {
 kind:'independently-reviewed-history';id:string;rowDigest:string;reviewDigest:string;provider:string;accountRef:string;tenantRef:string;accountAuthorityDigest:string;zeroOverageEvidenceDigest:string;detachedDeletionEvidenceDigest?:string;wireDigest?:string;windows:readonly HistoricalWindowBinding[];
}
export interface CurrentReviewScope {accountRef:string;tenantRef:string;wireDigest:string;provider:'groq';nowMs:number;tokenCeiling:number;windows:readonly QuotaWindow[]}
export interface ReconciledAxis {dimension:Dimension;providerObservedUsed:number;historicalUpperBound:number;providerReflectedUnits:number;additionalHistoricalUpperBound:number;currentReservation:number;conservativeTotal:number;limit:number}
export function reconcileReviewedGroqAccounting(scope:CurrentReviewScope,operations:readonly HistoricalOperation[],bindings:readonly ReviewedHistoricalBinding[]):{axes:ReconciledAxis[];uniqueOperations:number;actualDispatch:false;productionAdmission:false}{
 if(scope.provider!=='groq'||![scope.accountRef,scope.tenantRef,scope.wireDigest].every(digest)||!instant(scope.nowMs)||!amount(scope.tokenCeiling)||scope.tokenCeiling<1||scope.tokenCeiling>8192||scope.windows.length!==4||operations.length>10000||bindings.length!==operations.length)refuse('invalid or incomplete accounting universe');
 const current=axes.map(d=>{
  const ws=scope.windows.filter(w=>w.dimension===d);if(ws.length!==1)refuse('quota dimensions missing or duplicate');
  const w=ws[0];if(![w.startMs,w.endMs,w.observedAtMs].every(instant)||w.startMs>w.observedAtMs||w.observedAtMs>scope.nowMs||scope.nowMs>=w.endMs||!amount(w.limit)||!amount(w.used)||!amount(w.remaining)||w.used+w.remaining!==w.limit||!digest(w.evidenceDigest))refuse('invalid current provider window');
  return {w,upper:0,reflected:0};
 });
 const seen=new Set<string>(),bindingsById=new Map(bindings.map(b=>[b.id,b])),reflectedClaims=new Set<string>();
 if(bindingsById.size!==bindings.length)refuse('duplicate history binding');
 for(const op of operations){
  const r=op.retained,m=op.mirror,id=r?.id??m?.id;
  if(!id||seen.has(id)||!/^[-a-zA-Z0-9:_]{1,128}$/.test(id))refuse('missing or duplicate monetary operation');
  seen.add(id);const b=bindingsById.get(id);if(!b)throw new RetainedDispatchRefusedError('Groq accounting review: history binding absent');
  if(b.kind!=='independently-reviewed-history'||b.rowDigest!==historicalOperationDigest(op)||![b.rowDigest,b.reviewDigest,b.accountAuthorityDigest,b.accountRef,b.tenantRef,b.zeroOverageEvidenceDigest].every(digest)||!b.provider||b.windows.length!==4)refuse('history binding not independently anchored');
  if(b.accountRef===scope.accountRef&&(b.provider!==scope.provider||!digest(b.wireDigest)||b.wireDigest===scope.wireDigest))refuse('account identity conflict or already bound one-shot operation');
  if(r){
   const known=r.state==='settled';
   if(!/^prov02b:[a-f0-9]{64}$/.test(r.id)||![r.accountRef,r.tenantRef,r.quotaWindowRef,r.quoteDigest,r.entitlementDigest].every(digest)||r.accountRef!==b.accountRef||r.tenantRef!==b.tenantRef||![r.windowStartMs,r.windowEndMs,r.retainUntilMs,r.createdAtMs].every(instant)||r.windowStartMs>=r.windowEndMs||r.retainUntilMs<=scope.nowMs||r.createdAtMs>scope.nowMs||!['pending','uncertain','settled'].includes(r.state)||![r.reservedUnits,r.reservedMicroUsd,r.windowUnitsCap,r.accountCapMicroUsd,r.tenantCapMicroUsd,r.deploymentCapMicroUsd].every(amount)||r.reservedUnits<1||r.reservedUnits>r.windowUnitsCap||(known?(!amount(r.actualUnits)||!amount(r.actualMicroUsd)||r.actualUnits>r.reservedUnits||r.actualMicroUsd>r.reservedMicroUsd||!instant(r.settledAtMs)||r.settledAtMs<r.createdAtMs||r.settledAtMs>scope.nowMs):(r.actualUnits!==null||r.actualMicroUsd!==null)))refuse('retention conflict, expiry or overrun');
   if(r.deploymentCapMicroUsd!==0||r.reservedMicroUsd!==0||(known&&r.actualMicroUsd!==0)||(r.tenantRef===scope.tenantRef&&r.tenantCapMicroUsd!==0)||(r.accountRef===scope.accountRef&&r.accountCapMicroUsd!==0))refuse('money cap revision or positive retained cost');
   if(!m&&!digest(b.detachedDeletionEvidenceDigest))refuse('detached mirror absence not reviewed');
   if(m&&(m.id!==r.id||m.provider!==b.provider||m.tenantRef!==r.tenantRef||m.estimatedMicroUsd!==r.reservedMicroUsd||(known?(m.status!=='settled'||m.actualCostMicroUsd!==r.actualMicroUsd):(m.status!=='pending'||m.actualCostMicroUsd!==null))))refuse('active mirror mismatch');
  }else if(!m||m.id.startsWith('prov02b:')||m.status!=='settled'||m.actualCostMicroUsd!==0||m.estimatedMicroUsd!==0||!instant(m.settledAtMs))refuse('unresolved or unbound legacy operation');
  if(m&&(!digest(m.tenantRef)||!digest(m.actorRef)||m.tenantRef!==b.tenantRef||m.provider!==b.provider||!m.model||!instant(m.admittedAtMs)||m.admittedAtMs>scope.nowMs||(m.status==='settled'&&(!instant(m.settledAtMs)||m.settledAtMs<m.admittedAtMs||m.settledAtMs>scope.nowMs))))refuse('invalid mirror provenance');
  for(const a of current){
   const matches=b.windows.filter(w=>w.dimension===a.w.dimension);if(matches.length!==1)refuse('history dimension missing or duplicate');
   const h=matches[0];if(!digest(h.evidenceDigest)||![h.startMs,h.endMs].every(instant)||h.startMs>=h.endMs||!amount(h.reservedUnits)||h.reservedUnits<1)refuse('invalid history window');
   if(h.relation==='verified-disjoint'){
    if(b.provider===scope.provider&&b.accountRef===scope.accountRef)refuse('same account cannot assume quota disjoint');
    if(h.reflected)refuse('disjoint quota cannot be reflected');continue;
   }
   if(b.accountRef!==scope.accountRef||b.provider!==scope.provider)refuse('same-account quota identity mismatch');
   if(h.relation==='closed-before-window'){
    const closed=r?.state==='settled'?r.settledAtMs:(!r&&m?.status==='settled'?m.settledAtMs:null);
    if(h.reflected||h.endMs>a.w.startMs||!instant(closed)||closed>a.w.startMs)refuse('old or unresolved window could overlap');continue;
   }
   if(h.relation!=='same-window'||h.startMs!==a.w.startMs||h.endMs!==a.w.endMs)refuse('overlapping or mismatched quota windows');
   if((h.dimension==='RPM'||h.dimension==='RPD')&&r&&h.reservedUnits<r.reservedUnits)refuse('request reservation understated');
   a.upper+=h.reservedUnits;
   if(h.reflected){
    const f=h.reflected;
    if((r?r.state!=='settled':m?.status!=='settled')||!amount(f.units)||f.units>h.reservedUnits||f.providerSnapshotDigest!==a.w.evidenceDigest||!digest(f.evidenceDigest)||!digest(f.providerOperationRef))refuse('provider inclusion not independently established');
    const claim=h.dimension+':'+f.providerOperationRef,proof=h.dimension+':'+f.evidenceDigest;
    if(reflectedClaims.has(claim)||reflectedClaims.has(proof)||claim===proof)refuse('duplicate provider inclusion claim');
    reflectedClaims.add(claim);reflectedClaims.add(proof);a.reflected+=f.units;
   }
  }
 }
 const result=current.map(a=>{
  if(!Number.isSafeInteger(a.upper)||!Number.isSafeInteger(a.reflected)||a.reflected>a.upper||a.reflected>a.w.used)refuse('provider usage reconciliation impossible');
  const currentReservation=a.w.dimension.startsWith('R')?1:scope.tokenCeiling;
  const additionalHistoricalUpperBound=a.upper-a.reflected,conservativeTotal=a.w.used+additionalHistoricalUpperBound+currentReservation;
  if(!Number.isSafeInteger(conservativeTotal)||conservativeTotal>a.w.limit)refuse('quota fully reserved: '+a.w.dimension);
  return {dimension:a.w.dimension,providerObservedUsed:a.w.used,historicalUpperBound:a.upper,providerReflectedUnits:a.reflected,additionalHistoricalUpperBound,currentReservation,conservativeTotal,limit:a.w.limit};
 });
 return {axes:result,uniqueOperations:seen.size,actualDispatch:false,productionAdmission:false};
}
