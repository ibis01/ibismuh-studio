/** Discontinued production authority: disposable fixture only, no transport. */
import {readFile} from 'node:fs/promises';
import {buildGroqOfflineFixture} from '../../src/lib/ibismuh/authored-slide-groq-offline';
import type {Prisma} from '@prisma/client';
import {createPrisma} from '../../src/lib/ibismuh/prisma-factory.mjs';
import {RetainedDispatchRefusedError,type ReviewActor} from '../../src/lib/ibismuh/providers/reviewed-spend-evidence';
import {qualifyReviewedGroqGrant,type ReviewedGroqGrant} from './groq-director-grant-evidence';
const refuse=(why:string):never=>{throw new RetainedDispatchRefusedError('Groq fixture: '+why);};
type Binding={projectRef:string;credentialRevisionRef:string};
export interface FixtureBillingEvidence {kind:'independently-reviewed-billing';id:string;grantDigest:string;accountRef:string;projectRef:string;receiptDigest:string;verifiedAtMs:number;actualMicroUsd:number;actualRequests:1}
export async function requireGroqFixtureDatasource(url:string){
 if(process.env.DATABASE_URL!==url||process.env.NODE_ENV==='production'||process.env.FLY_APP_NAME||process.env.VERCEL)refuse('disposable fixture datasource required');
 if(/^file:\/tmp\/sl02j-fixture-[A-Za-z0-9]+\/db\.sqlite$/.test(url))return true;
 try {
  const u=new URL(url),dir=process.env.IBISMUH_STUDIO_SL02J_PG_DIR??'';
  if(/^\/tmp\/sl02j-pg-[A-Za-z0-9]+$/.test(dir)&&u.protocol==='postgres:'&&u.hostname==='127.0.0.1'&&Number(u.port)>=1024&&u.username==='sl02j_fixture'&&/^[a-f0-9]{32}$/.test(u.password)&&/^\/sl02j_fixture_[a-f0-9]{12}$/.test(u.pathname)&&!u.search&&!u.hash&&(await readFile(dir+'/fixture-db','utf8')).trim()===u.pathname.slice(1))return false;
 } catch{/* fail closed */}
 return refuse('disposable fixture datasource required');
}
export async function createGroqGrantFixture(grants:readonly ReviewedGroqGrant[],key:Uint8Array,billing:readonly FixtureBillingEvidence[]=[]){
 const dbUrl=process.env.DATABASE_URL??'',snapshots=structuredClone(grants),settlements=structuredClone(billing),secret=Uint8Array.from(key);
 const sqlite=await requireGroqFixtureDatasource(dbUrl);
 buildGroqOfflineFixture(await readFile(new URL('../../validation/sl02c/edu-03-fixture.json',import.meta.url),'utf8'));
 const db=createPrisma();
 const transact=async<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>)=>{
  await requireGroqFixtureDatasource(dbUrl);
  return db.$transaction(async tx=>{if(sqlite)await tx.$executeRaw`UPDATE "GroqDirectorGrant" SET id=id WHERE 1=0`;return fn(tx);},sqlite?undefined:{isolationLevel:'Serializable',timeout:60000,maxWait:15000});
 };
 const member=async(tx:Prisma.TransactionClient,actor:ReviewActor)=>{
  const m=await tx.membership.findUnique({where:{userId_organizationId:{userId:actor.userId,organizationId:actor.organizationId}}});
  if(m?.role!=='owner')refuse('owner membership required');
 };
 const qualified=(grantId:string,actor:ReviewActor,binding:Binding,settle=false)=>{
  const grant=snapshots.find(g=>g.quote.id===grantId);if(!grant)throw new RetainedDispatchRefusedError('no fixture review registry grant');
  return {grant,...qualifyReviewedGroqGrant(grant,actor,binding,secret,settle?grant.quote.validFromMs:Date.now())};
 };
 type Qualified=ReturnType<typeof qualified>;
 const exactRow=async(tx:Prisma.TransactionClient,c:Qualified)=>{
  const g=c.grant,r=await tx.groqDirectorGrant.findUnique({where:{id:c.id}});
  if(!r||r.grantDigest!==c.grantDigest||r.actorRef!==c.actorRef||r.tenantRef!==c.tenantRef||r.accountRef!==g.quote.accountRef||r.projectRef!==g.projectRef||r.credentialRevisionRef!==g.quote.credentialRevisionRef||r.wireDigest!==g.wireDigest||r.reviewDigest!==g.review.digest||r.consentDigest!==g.ownerConsentDigest||r.quotaWindowsJson!==JSON.stringify(c.windows)||r.tokenCeiling!==c.tokenCeiling||r.expiresAt.getTime()!==g.quote.expiresAtMs)throw new RetainedDispatchRefusedError('fixture review metadata mismatch');
  return r;
 };
 const exactAccounting=async(tx:Prisma.TransactionClient,c:Qualified,actor:ReviewActor)=>{
  const q=c.grant.quote,r=await tx.providerSpendRetention.findUnique({where:{id:c.id}}),m=await tx.spendReservation.findUnique({where:{id:c.id}});
  if(!r||!m||r.accountRef!==q.accountRef||r.tenantRef!==c.tenantRef||r.quotaWindowRef!==c.checked.quotaWindowRef||r.quoteDigest!==c.checked.quoteDigest||r.entitlementDigest!==c.checked.entitlementDigest||r.windowStartAt.getTime()!==q.windowStartMs||r.windowEndAt.getTime()!==q.windowEndMs||r.retainUntil.getTime()!==q.retainUntilMs||r.windowUnitsCap!==q.accountWindowUnitsCap||r.accountCapMicroUsd!==0||r.tenantCapMicroUsd!==0||r.deploymentCapMicroUsd!==0||r.reservedUnits!==1||r.reservedMicroUsd!==0||m.userId!==actor.userId||m.organizationId!==actor.organizationId||m.provider!==q.provider||m.model!==q.model||m.estimatedMicroUsd!==0||m.usageRecordId!==null)throw new RetainedDispatchRefusedError('retained/mirror integrity failure');
  return {r,m};
 };
 const requireCleanLedger=async(tx:Prisma.TransactionClient)=>{
  if(await tx.providerSpendRetention.count()!==0||await tx.spendReservation.count()!==0)refuse('preexisting accounting requires independent reconciliation');
 };
 return {
  close:()=>db.$disconnect(),
  async enroll(grantId:string,actor:ReviewActor,binding:Binding){
   return transact(async tx=>{
    await member(tx,actor);const c=qualified(grantId,actor,binding),g=c.grant;await requireCleanLedger(tx);
    await tx.groqDirectorGrant.create({data:{id:c.id,accountRef:g.quote.accountRef,tenantRef:c.tenantRef,actorRef:c.actorRef,projectRef:g.projectRef,credentialRevisionRef:g.quote.credentialRevisionRef,grantDigest:c.grantDigest,consentDigest:g.ownerConsentDigest,reviewDigest:g.review.digest,wireDigest:g.wireDigest,quotaWindowsJson:JSON.stringify(c.windows),tokenCeiling:c.tokenCeiling,phase:'reviewed',expiresAt:new Date(g.quote.expiresAtMs)}});
    return {id:c.id,grantDigest:c.grantDigest,actualDispatch:false as const};
   });
  },
  async reserve(grantId:string,actor:ReviewActor,binding:Binding){
   return transact(async tx=>{
    await member(tx,actor);const c=qualified(grantId,actor,binding),q=c.grant.quote,row=await exactRow(tx,c);
    if(row.phase!=='reviewed'||row.revokedAt||row.retainedId)refuse('operation not available');
    await requireCleanLedger(tx);qualified(grantId,actor,binding);
    await tx.providerSpendRetention.create({data:{id:c.id,accountRef:q.accountRef,tenantRef:c.tenantRef,quotaWindowRef:c.checked.quotaWindowRef,windowStartAt:new Date(q.windowStartMs),windowEndAt:new Date(q.windowEndMs),quoteDigest:c.checked.quoteDigest,entitlementDigest:c.checked.entitlementDigest,accountCapMicroUsd:0,tenantCapMicroUsd:0,deploymentCapMicroUsd:0,windowUnitsCap:q.accountWindowUnitsCap,reservedUnits:1,reservedMicroUsd:0,retainUntil:new Date(q.retainUntilMs),state:'pending'}});
    await tx.spendReservation.create({data:{id:c.id,organizationId:actor.organizationId,userId:actor.userId,provider:q.provider,model:q.model,estimatedMicroUsd:0,status:'pending'}});
    if((await tx.groqDirectorGrant.updateMany({where:{id:c.id,phase:'reviewed',revokedAt:null,retainedId:null,grantDigest:c.grantDigest},data:{phase:'reserved',retainedId:c.id}})).count!==1)refuse('reserve conflict');
    return {id:c.id,actualDispatch:false as const};
   });
  },
  async consume(grantId:string,actor:ReviewActor,binding:Binding){
   return transact(async tx=>{
    await member(tx,actor);const c=qualified(grantId,actor,binding),row=await exactRow(tx,c);
    if(row.phase!=='reserved'||row.revokedAt||row.retainedId!==c.id||row.consumedAt)refuse('operation not reserved');
    const {r,m}=await exactAccounting(tx,c,actor);
    if(r.state!=='pending'||r.actualUnits!==null||r.actualMicroUsd!==null||m.status!=='pending'||m.actualCostMicroUsd!==null)refuse('retained/mirror state failure');
    if(await tx.providerSpendRetention.count()!==1||await tx.spendReservation.count()!==1)refuse('accounting changed; independent reconciliation required');
    qualified(grantId,actor,binding);
    if((await tx.groqDirectorGrant.updateMany({where:{id:c.id,phase:'reserved',revokedAt:null,consumedAt:null,grantDigest:c.grantDigest},data:{phase:'consumed',consumedAt:new Date()}})).count!==1)refuse('consume conflict');
    if((await tx.providerSpendRetention.updateMany({where:{id:c.id,state:'pending',actualUnits:null,actualMicroUsd:null},data:{state:'uncertain'}})).count!==1)refuse('retention conflict');
    return {id:c.id,fixtureOneAttemptConsumed:true as const,actualDispatch:false as const,charge:'uncertain' as const};
   });
  },
  async revoke(grantId:string,actor:ReviewActor,binding:Binding){
   return transact(async tx=>{
    await member(tx,actor);const c=qualified(grantId,actor,binding);await exactRow(tx,c);
    if((await tx.groqDirectorGrant.updateMany({where:{id:c.id,phase:{in:['reviewed','reserved']},revokedAt:null},data:{phase:'revoked',revokedAt:new Date()}})).count!==1)refuse('cannot revoke consumed or already revoked operation');
   });
  },
  async settle(grantId:string,actor:ReviewActor,binding:Binding,receiptDigest:string){
   return transact(async tx=>{
    await member(tx,actor);const c=qualified(grantId,actor,binding,true),grant=c.grant,row=await exactRow(tx,c),e=settlements.find(s=>s.receiptDigest===receiptDigest);
    if(!e||e.kind!=='independently-reviewed-billing'||!(/^[a-f0-9]{64}$/.test(e.receiptDigest))||e.id!==c.id||e.grantDigest!==c.grantDigest||e.accountRef!==grant.quote.accountRef||e.projectRef!==grant.projectRef||e.actualRequests!==1||!Number.isSafeInteger(e.actualMicroUsd)||e.actualMicroUsd<0||e.actualMicroUsd>1000000000||!row.consumedAt||row.phase!=='consumed'||row.retainedId!==c.id||e.verifiedAtMs<row.consumedAt.getTime()||e.verifiedAtMs>Date.now()||!Number.isSafeInteger(e.verifiedAtMs))throw new RetainedDispatchRefusedError('independent billing evidence required');
    const {r,m}=await exactAccounting(tx,c,actor),state=e.actualMicroUsd===0?'settled':'overrun';
    if(row.billingEvidenceDigest===receiptDigest&&r.state===state&&r.actualUnits===1&&r.actualMicroUsd===e.actualMicroUsd&&m.status==='settled'&&m.actualCostMicroUsd===e.actualMicroUsd)return;
    if(row.billingEvidenceDigest||r.state!=='uncertain'||r.actualUnits!==null||r.actualMicroUsd!==null||m.status!=='pending'||m.actualCostMicroUsd!==null)refuse('settlement conflict');
    if((await tx.groqDirectorGrant.updateMany({where:{id:c.id,phase:'consumed',billingEvidenceDigest:null},data:{billingEvidenceDigest:receiptDigest}})).count!==1)refuse('billing conflict');
    if((await tx.providerSpendRetention.updateMany({where:{id:c.id,state:'uncertain',actualUnits:null,actualMicroUsd:null},data:{state,actualUnits:1,actualMicroUsd:e.actualMicroUsd,settledAt:new Date()}})).count!==1)refuse('retention conflict');
    if((await tx.spendReservation.updateMany({where:{id:c.id,status:'pending',actualCostMicroUsd:null},data:{status:'settled',actualCostMicroUsd:e.actualMicroUsd,settledAt:new Date()}})).count!==1)refuse('mirror conflict');
   });
  }
 };
}
