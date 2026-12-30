import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,createHash,sign} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {canonicalStringify} from '../src/lib/ibismuh/canonical';
import type {GroqOperatorReview,GroqBillingReview} from '../src/lib/ibismuh/providers/groq-director-operator-authority';
const run=promisify(execFile);
if(!process.argv[2]){
 for(const mode of ['zero','overrun']){
  const dir=await mkdtemp('/tmp/sl02j-fixture-');
  try{
   const env={...process.env,DATABASE_URL:'file:'+dir+'/db.sqlite',IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString('hex')};
   await run(process.execPath,['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.sqlite.prisma'],{env,timeout:60000});
   const r=await run(process.execPath,['--import','tsx',process.argv[1],mode],{env,timeout:180000});console.log(r.stdout.split('\n').filter(l=>l.includes('SL02J3')).join('\n'));
  }finally{await rm(dir,{recursive:true,force:true});}
 }process.exit(0);
}
const {requireGroqFixtureDatasource}=await import('./lib/groq-director-grant-preflight');
await requireGroqFixtureDatasource(process.env.DATABASE_URL??'');
process.env.IBISMUH_STUDIO_ENCRYPTION_KEY=randomBytes(32).toString('hex');
const {createPrisma}=await import('../src/lib/ibismuh/prisma-factory.mjs');
const {withCtx}=await import('../src/lib/ibismuh/tenant');
const {upsertProviderCredential,deleteProviderCredential}=await import('../src/lib/ibismuh/settings');
const {createGroqDirectorOperatorAuthority}=await import('../src/lib/ibismuh/providers/groq-director-operator-authority');
const {GROQ_OFFLINE_POLICY:p}=await import('../src/lib/ibismuh/authored-slide-groq-offline');
const {reserveRetainedExternalDispatch}=await import('../src/lib/ibismuh/spend');
const hash=(x:unknown)=>createHash('sha256').update(canonicalStringify(x)).digest('hex');
const operator=generateKeyPairSync('ed25519'),server=generateKeyPairSync('ed25519'),identityKey=randomBytes(32),version='sl02j3-one-free-operation-v1';
const signed=<T,>(domain:string,body:T)=>({body,signature:sign(null,Buffer.from(canonicalStringify([version,domain,body])),operator.privateKey).toString('hex')});
const fixture=await readFile('validation/sl02c/edu-03-fixture.json','utf8');
const keys={reviewPublicKey:operator.publicKey,serverSigningKey:server.privateKey,identityKey};
const service=createGroqDirectorOperatorAuthority(keys,fixture),service2=createGroqDirectorOperatorAuthority(keys,fixture);
assert.throws(()=>createGroqDirectorOperatorAuthority({...keys,serverSigningKey:operator.privateKey},fixture),/distinct/);
const db=createPrisma(),n=randomBytes(5).toString('hex');
assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal(await db.groqDirectorGrant.count(),0);
const org=await db.organization.create({data:{name:'Synthetic',slug:'sl02j3-'+n}}),user=await db.user.create({data:{name:'Synthetic',email:n+'@fixture.test',passwordHash:'fixture'}});
const actor={organizationId:org.id,userId:user.id,role:'owner'},scope=<T,>(f:()=>Promise<T>)=>withCtx(actor,f);
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:'owner'}});
const where={userId_capability_provider:{userId:user.id,capability:'chat',provider:'groq'}};
try{
 await assert.rejects(service.reviewContext(),/authenticated owner/);
 // Existing saved legacy row, not an actual credential; no decrypt access.
 await db.providerCredential.create({data:{userId:user.id,capability:'chat',provider:'groq',apiKey:'synthetic-not-decryptable',baseUrl:'https://api.groq.com/openai/v1'}});
 await scope(()=>assert.rejects(service.reviewContext(),/legacy NULL/));
 await upsertProviderCredential(user.id,'chat','groq',{apiKey:'fictional-not-a-key',baseUrl:'https://api.groq.com/openai/v1'});
 const first=await db.providerCredential.findUniqueOrThrow({where,select:{revisionToken:true,updatedAt:true}});
 await upsertProviderCredential(user.id,'chat','groq',{apiKey:'fictional-not-a-key',baseUrl:'https://api.groq.com/openai/v1'});
 const second=await db.providerCredential.findUniqueOrThrow({where,select:{revisionToken:true}});
 assert.notEqual(first.revisionToken,second.revisionToken);
 await db.providerCredential.update({where,data:{updatedAt:first.updatedAt,apiKey:'synthetic-not-decryptable'}});
 // Actual fixture has 254 settled positive historical accounting rows with
 // the observed provider counts, not real financial figures or invoices.
 const time=new Date(Date.now()-1000),providers=[...Array(89).fill('gemini'),...Array(156).fill('groq'),...Array(9).fill('nvidia')];
 await db.spendReservation.createMany({data:providers.map((provider,i)=>({id:'legacy-synthetic-'+i,organizationId:org.id,userId:user.id,provider,model:'historical-fixture',estimatedMicroUsd:i+1,actualCostMicroUsd:i+2,status:'settled',admittedAt:time,settledAt:time}))});
 const initial=await scope(()=>service.reviewContext());assert.equal(initial.historyCount,254);assert.equal(initial.providerInvoiceVerified,false);assert.ok(initial.historyAccountedActualMicroUsd>0);assert.equal(initial.quota,'UNKNOWN_PROVIDER_ENFORCED');
 const makeReview=async(account:string)=>{
  const c=await scope(()=>service.reviewContext()),now=Date.now();
  const review:GroqOperatorReview={policy:version,accountRef:hash(account),projectRef:hash('project'),actorRef:c.actorRef,tenantRef:c.tenantRef,credentialRevisionRef:c.credentialRevisionRef,historyDigest:c.historyDigest,fixtureDigest:c.fixtureDigest,wireDigest:c.wireDigest,model:c.model,endpoint:c.endpoint,plan:'free',billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,modelEnabled:true,providerQuota:'UNKNOWN_PROVIDER_ENFORCED',reviewReceiptDigest:hash('synthetic review '+account),consoleEvidenceDigest:hash('synthetic console '+account),promptBoundEvidenceDigest:hash('synthetic reviewed prompt bound'),promptTokenCeiling:4096,reviewedAtMs:now,expiresAtMs:now+240000};
  return signed('operator-console-review',review);
 };
 const consentFor=(review:Awaited<ReturnType<typeof makeReview>>)=>scope(()=>service.captureOwnerConsent(review,{reviewDigest:hash(review),action:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}));
 const r=await makeReview('primary fictional account');
 await scope(()=>assert.rejects(service.captureOwnerConsent({...r,signature:'0'.repeat(128)},{reviewDigest:hash(r),action:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}),/review/));
 await scope(()=>assert.rejects(service.captureOwnerConsent(r,{reviewDigest:hash('wrong'),action:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}),/confirmation/));
 await withCtx({...actor,role:'editor'},()=>assert.rejects(service.reviewContext(),/owner/));
 const bad=structuredClone(r.body);(bad as {overageEnabled:boolean}).overageEnabled=true;const badSigned=signed('operator-console-review',bad);
 await scope(()=>assert.rejects(service.captureOwnerConsent(badSigned,{reviewDigest:hash(badSigned),action:'ONE_FREE_REQUEST_QUOTA_UNKNOWN'}),/review/));
 const stale=await makeReview('revocation account'),staleConsent=await consentFor(stale),staleGrant=await scope(()=>service.issue(stale,staleConsent));await scope(()=>service.revoke(staleGrant.id));await scope(()=>assert.rejects(service.reserve(staleGrant.id),/unavailable/));
 const rot=await makeReview('rotation account'),rotConsent=await consentFor(rot),rotGrant=await scope(()=>service.issue(rot,rotConsent));
 await upsertProviderCredential(user.id,'chat','groq',{apiKey:'fictional-rotation',baseUrl:'https://api.groq.com/openai/v1'});
 await scope(()=>assert.rejects(service.reserve(rotGrant.id),/revision/));
 const rot2=await makeReview('rotation account'),rot2Consent=await consentFor(rot2);await scope(()=>assert.rejects(service.issue(rot2,rot2Consent)));
 const priorRevision=await scope(()=>service.reviewContext());
 await deleteProviderCredential(user.id,'chat','groq');await scope(()=>assert.rejects(service.reviewContext(),/credential/));
 await upsertProviderCredential(user.id,'chat','groq',{apiKey:'fictional-rotation',baseUrl:'https://api.groq.com/openai/v1'});
 assert.notEqual((await scope(()=>service.reviewContext())).credentialRevisionRef,priorRevision.credentialRevisionRef);
 const review=await makeReview('primary fictional account'),consent=await consentFor(review);
 const forged=structuredClone(consent);forged.signature='1'.repeat(128);await scope(()=>assert.rejects(service.issue(review,forged),/consent/));
 const grant=await scope(()=>service.issue(review,consent));assert.equal(grant.actualDispatch,false);await scope(()=>assert.rejects(service.issue(review,consent)));
 // Complete ledger changes refuse both before reserve and consume.
 const change={id:'extra-synthetic',organizationId:org.id,userId:user.id,provider:'gemini',model:'legacy',estimatedMicroUsd:1,actualCostMicroUsd:1,status:'settled',admittedAt:time,settledAt:time};
 await db.spendReservation.create({data:change});await scope(()=>assert.rejects(service.reserve(grant.id),/history|accounting/));await db.spendReservation.delete({where:{id:change.id}});
 const before=await db.spendReservation.findMany({orderBy:{id:'asc'}});
 const res=await scope(()=>Promise.allSettled([service.reserve(grant.id),service2.reserve(grant.id)]));assert.equal(res.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(await db.providerSpendRetention.count(),1);assert.equal(await db.spendReservation.count(),255);
 await db.spendReservation.create({data:change});await scope(()=>assert.rejects(service.consume(grant.id),/history|accounting/));await db.spendReservation.delete({where:{id:change.id}});
 const consumed=await scope(()=>Promise.allSettled([service.consume(grant.id),service2.consume(grant.id)]));assert.equal(consumed.filter(x=>x.status==='fulfilled').length,1);await scope(()=>assert.rejects(service.consume(grant.id)));
 const retain=await db.providerSpendRetention.findUniqueOrThrow({where:{id:grant.id}});assert.equal(retain.actualMicroUsd,null);assert.equal(retain.state,'uncertain');
 assert.deepEqual(await db.spendReservation.findMany({where:{id:{not:grant.id}},orderBy:{id:'asc'}}),before);
 await scope(()=>assert.rejects(reserveRetainedExternalDispatch({grantId:'none',credentialRevisionRef:hash('abc'),provider:p.provider,model:p.model,capability:'chat',endpoint:review.body.endpoint,unit:'request',units:1,operationId:'closed'}),/no production/));
 const actualMicroUsd=process.argv[2]==='overrun'?1:0;
 const billing:GroqBillingReview={operationId:grant.id,grantDigest:grant.grantDigest,accountRef:review.body.accountRef,projectRef:review.body.projectRef,receiptDigest:hash('synthetic independent billing'),verifiedAtMs:Date.now(),actualRequests:1,actualMicroUsd};
 const receipt=signed('independent-billing-review',billing);await scope(()=>assert.rejects(service.settle(grant.id,{...receipt,signature:'0'.repeat(128)}),/billing/));
 await scope(()=>service.settle(grant.id,receipt));await scope(()=>service.settle(grant.id,receipt));
 const settled=await db.providerSpendRetention.findUniqueOrThrow({where:{id:grant.id}});assert.equal(settled.state,actualMicroUsd?'overrun':'settled');assert.equal(settled.actualMicroUsd,actualMicroUsd);assert.deepEqual(await db.spendReservation.findMany({where:{id:{not:grant.id}},orderBy:{id:'asc'}}),before);
 await db.organization.delete({where:{id:org.id}});assert.equal(await db.providerSpendRetention.count(),1);assert.equal(await db.groqDirectorGrant.count(),3);await scope(()=>assert.rejects(service.consume(grant.id)));await scope(()=>assert.rejects(service.settle(grant.id,receipt)));
 console.log('SL02J3 signed authority PASS: 254 immutable synthetic legacy rows; distinct independent review/owner consent; revision rotation, revocation, ledger change refusal; one reserve/consume; unknown charge then '+settled.state+'; no provider dispatch');
}finally{await db.$disconnect();}
