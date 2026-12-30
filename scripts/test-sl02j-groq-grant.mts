import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {GROQ_OFFLINE_POLICY as policy} from '../src/lib/ibismuh/authored-slide-groq-offline';
import {GROQ_GRANT_ENDPOINT,qualifyReviewedGroqGrant,type ReviewedGroqGrant} from './lib/groq-director-grant-evidence';
const invoke=promisify(execFile);
if(!process.argv[2]){
 const dir=await mkdtemp('/tmp/sl02j-fixture-');
 try{
  const env={...process.env,DATABASE_URL:'file:'+dir+'/db.sqlite'};
  await invoke(process.execPath,['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.sqlite.prisma'],{env,timeout:60000});
  const r=await invoke(process.execPath,['--import','tsx',process.argv[1],'fixture'],{env,timeout:180000});console.log(r.stdout);
 }finally{await rm(dir,{recursive:true,force:true});}process.exit(0);
}
const {createGroqGrantFixture,requireGroqFixtureDatasource}=await import('./lib/groq-director-grant-preflight');
const url=process.env.DATABASE_URL??'';await requireGroqFixtureDatasource(url);
const {createPrisma}=await import('../src/lib/ibismuh/prisma-factory.mjs');
const {db:tenantDb}=await import('../src/lib/ibismuh/tenant-db');
const {reserveRetainedExternalDispatch}=await import('../src/lib/ibismuh/spend');
const hash=(v:string)=>createHash('sha256').update(v).digest('hex'),key=randomBytes(32),accountRef=hash('fictional account'),projectRef=hash('fictional project'),credentialRevisionRef=hash('fictional revision'),binding={projectRef,credentialRevisionRef};
const db=createPrisma();
assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal(await db.groqDirectorGrant.count(),0);
const nonce=randomBytes(5).toString('hex');
const org=await db.organization.create({data:{name:'Synthetic',slug:'sl02j-'+nonce}});
const user=await db.user.create({data:{name:'Synthetic',email:nonce+'@fixture.test',passwordHash:'fixture'}});
const actor={organizationId:org.id,userId:user.id};await db.membership.create({data:{...actor,role:'owner'}});
const now=Date.now(),start=now-1000,expiresAtMs=now+45000,ref=hash('synthetic console review');
const grant:ReviewedGroqGrant={quote:{id:'fixture-grant',...actor,accountRef,credentialRevisionRef,provider:policy.provider,model:policy.model,capability:'chat',endpoint:GROQ_GRANT_ENDPOINT,unit:'request',quoteKind:'free-no-overage',priceNumeratorMicroUsd:0,priceDenominatorUnits:1,maxOperationUnits:1,accountWindowUnitsCap:100,accountCapMicroUsd:0,tenantCapMicroUsd:0,deploymentCapMicroUsd:0,overageProhibited:true,pricingEvidenceSha256:hash('pricing fixture'),entitlementEvidenceSha256:hash('entitlement fixture'),reviewReceiptSha256:ref,retentionPolicySha256:hash('retention fixture'),pricingSourceUrl:'https://fixture.invalid/pricing',entitlementSourceUrl:'https://fixture.invalid/limits',reviewedAtMs:start,validFromMs:start,expiresAtMs,windowStartMs:start-1000,windowEndMs:start+80000000,retainUntilMs:start+86400000},projectRef,fixtureDigest:policy.fixtureSha256,wireDigest:policy.canonicalSha256,ownerConsentDigest:hash('owner consent fixture'),review:{kind:'independently-reviewed-console',digest:ref,accountRef,projectRef,plan:'free',billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,observedAtMs:start},promptBound:{kind:'reviewed-conservative-bound',tokenCeiling:4096,evidenceDigest:hash('conservative synthetic token evidence')},windows:(['RPM','RPD','TPM','TPD'] as const).map(d=>({dimension:d,startMs:start-1000,endMs:start+(d.endsWith('M')?58000:80000000),observedAtMs:start,limit:d.startsWith('R')?100:10000,used:0,remaining:d.startsWith('R')?100:10000,evidenceDigest:hash(d)}))};
const c=qualifyReviewedGroqGrant(grant,actor,binding,key);assert.equal(c.tokenCeiling,6144);assert.equal(c.checked.reservedMicroUsd,0);
const mutants:Array<(g:ReviewedGroqGrant)=>void>=[
 g=>{(g.review as {kind:string}).kind='owner-attested';},g=>{(g.review as {billingEnabled:boolean}).billingEnabled=true;},g=>{(g.review as {paymentMethodPresent:boolean}).paymentMethodPresent=true;},g=>{(g.review as {overageEnabled:boolean}).overageEnabled=true;},g=>{g.ownerConsentDigest=g.review.digest;},g=>{g.wireDigest=hash('different');},g=>{g.projectRef=hash('other');},g=>{g.quote.credentialRevisionRef=hash('changed');},g=>{g.quote.model='other';},g=>{g.quote.endpoint='https://fixture.invalid/chat';},g=>{g.quote.accountCapMicroUsd=1;},g=>{g.promptBound.tokenCeiling=6145;},g=>{g.quote.expiresAtMs=now-1;},g=>{g.windows=[...g.windows.slice(0,3),g.windows[0]];},...grant.windows.map((_,i)=>(g:ReviewedGroqGrant)=>{const w=g.windows[i];w.used=w.limit;w.remaining=0;})];
for(const mutate of mutants){const g=structuredClone(grant);mutate(g);assert.throws(()=>qualifyReviewedGroqGrant(g,actor,binding,key),/refused/i);}
const f=await createGroqGrantFixture([grant],key),f2=await createGroqGrantFixture([grant],key);
let other:Awaited<ReturnType<typeof createGroqGrantFixture>>|undefined;
try{
 await assert.rejects(tenantDb.groqDirectorGrant.findMany(),/operator-only/);
 await assert.rejects(reserveRetainedExternalDispatch({grantId:'fixture-grant',credentialRevisionRef,provider:policy.provider,model:policy.model,capability:'chat',endpoint:GROQ_GRANT_ENDPOINT,unit:'request',units:1,operationId:'closed'}),/no production/);
 const revokeGrant=structuredClone(grant);revokeGrant.quote.id='revoke-only';revokeGrant.quote.accountRef=hash('distinct revoke account');revokeGrant.review.accountRef=revokeGrant.quote.accountRef;
 const revoked=await createGroqGrantFixture([revokeGrant],key);
 try{await revoked.enroll(revokeGrant.quote.id,actor,binding);await revoked.revoke(revokeGrant.quote.id,actor,binding);await assert.rejects(revoked.reserve(revokeGrant.quote.id,actor,binding));await assert.rejects(revoked.consume(revokeGrant.quote.id,actor,binding));}finally{await revoked.close();}
 await f.enroll(grant.quote.id,actor,binding);await assert.rejects(f.enroll(grant.quote.id,actor,binding));await assert.rejects(f.reserve(grant.quote.id,actor,{...binding,projectRef:hash('other')}));
 const changed=structuredClone(grant);changed.quote.id='rotated';changed.quote.credentialRevisionRef=hash('rotated key');assert.equal(qualifyReviewedGroqGrant(changed,actor,{...binding,credentialRevisionRef:changed.quote.credentialRevisionRef},key).id,c.id);
 const rotated=await createGroqGrantFixture([changed],key);try{await assert.rejects(rotated.enroll(changed.quote.id,actor,{...binding,credentialRevisionRef:changed.quote.credentialRevisionRef}));}finally{await rotated.close();}
 await db.spendReservation.create({data:{id:'legacy-fixture',...actor,provider:'groq',model:policy.model,estimatedMicroUsd:0,status:'pending'}});
 await assert.rejects(f.reserve(grant.quote.id,actor,binding),/reconciliation/);assert.equal(await db.providerSpendRetention.count(),0);await db.spendReservation.delete({where:{id:'legacy-fixture'}});
 if(url.startsWith('file:'))await db.$executeRawUnsafe("CREATE TRIGGER sl02j_refuse_mirror BEFORE INSERT ON SpendReservation BEGIN SELECT RAISE(ABORT, 'synthetic mirror failure'); END");
 else {await db.$executeRawUnsafe("CREATE FUNCTION sl02j_refuse_mirror() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic mirror failure'; END; $$");await db.$executeRawUnsafe('CREATE TRIGGER sl02j_refuse_mirror BEFORE INSERT ON "SpendReservation" FOR EACH ROW EXECUTE FUNCTION sl02j_refuse_mirror()');}
 try{await assert.rejects(f.reserve(grant.quote.id,actor,binding));assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal((await db.groqDirectorGrant.findUniqueOrThrow({where:{id:c.id}})).phase,'reviewed');}
 finally{if(url.startsWith('file:'))await db.$executeRawUnsafe('DROP TRIGGER sl02j_refuse_mirror');else {await db.$executeRawUnsafe('DROP TRIGGER sl02j_refuse_mirror ON "SpendReservation"');await db.$executeRawUnsafe('DROP FUNCTION sl02j_refuse_mirror()');}}
 const concurrent=await Promise.allSettled([f.reserve(grant.quote.id,actor,binding),f2.reserve(grant.quote.id,actor,binding)]);assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
 await db.providerSpendRetention.update({where:{id:c.id},data:{windowUnitsCap:101}});await assert.rejects(f.consume(grant.quote.id,actor,binding),/integrity/);assert.equal((await db.groqDirectorGrant.findUniqueOrThrow({where:{id:c.id}})).phase,'reserved');await db.providerSpendRetention.update({where:{id:c.id},data:{windowUnitsCap:100}});
 const attempts=await Promise.allSettled([f.consume(grant.quote.id,actor,binding),f2.consume(grant.quote.id,actor,binding)]);assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(f.consume(grant.quote.id,actor,binding));await assert.rejects(f.revoke(grant.quote.id,actor,binding));
 const retained=await db.providerSpendRetention.findUniqueOrThrow({where:{id:c.id}});assert.equal(retained.state,'uncertain');assert.equal(retained.actualMicroUsd,null);assert.equal(retained.actualUnits,null);
 await assert.rejects(f.settle(grant.quote.id,actor,binding,hash('model completion alone')));
 const receiptDigest=hash('independent fictional billing review');
 other=await createGroqGrantFixture([grant],key,[{kind:'independently-reviewed-billing',id:c.id,grantDigest:c.grantDigest,accountRef,projectRef,receiptDigest,verifiedAtMs:Date.now(),actualMicroUsd:0,actualRequests:1}]);
 await other.settle(grant.quote.id,actor,binding,receiptDigest);await other.settle(grant.quote.id,actor,binding,receiptDigest);
 assert.equal((await db.providerSpendRetention.findUniqueOrThrow({where:{id:c.id}})).actualMicroUsd,0);
 await db.organization.delete({where:{id:org.id}});assert.equal(await db.spendReservation.count(),0);assert.equal(await db.providerSpendRetention.count(),1);assert.equal(await db.groqDirectorGrant.count(),2);
 await assert.rejects(other.consume(grant.quote.id,actor,binding));await assert.rejects(other.settle(grant.quote.id,actor,binding,receiptDigest));
 console.log('SL02J fixture: 18 malformed evidence refusals; atomic rollback; independent-client concurrent reserve/consume; independent billing, retained deletion, no dispatch PASS');
}finally{await f.close();await f2.close();await other?.close();await db.$disconnect();}
