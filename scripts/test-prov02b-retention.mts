// PROV02B synthetic accounting preflight. No provider transport or account
// credentials; no existing database reset. Parent launcher creates its own DB.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {join} from "node:path";
import type {ReviewedAccountQuote,RetainedDispatchRequest} from "../src/lib/ibismuh/providers/reviewed-spend-evidence";
const invoke=promisify(execFile);
const pgMode=process.env.IBISMUH_STUDIO_PROV02B_PG_FIXTURE;
const postgresFixture=pgMode==="local"||pgMode==="1";
const mode=process.argv[2];
if(!mode&&!postgresFixture){
 const dir=await mkdtemp("/tmp/prov02b-fixture-");
 try{
  const env={...process.env,DATABASE_URL:"file:"+join(dir,"db.sqlite")};
  await invoke(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env,timeout:60000,maxBuffer:1024*1024});
  const r=await invoke(process.execPath,["--import","tsx",process.argv[1],"fixture"],{env,timeout:180000,maxBuffer:2*1024*1024});
  process.stdout.write(r.stdout);
 }finally{await rm(dir,{recursive:true,force:true});}
 process.exit(0);
}
const dbUrl=process.env.DATABASE_URL??"";
let exactLocalPg=false;
if(pgMode==="local"){
 const u=new URL(dbUrl);const dir=process.env.IBISMUH_STUDIO_PROV02B_PG_DIR??"";
 if(/^\/tmp\/prov02b-pg-[A-Za-z0-9]+$/.test(dir)&&u.protocol==="postgres:"&&u.hostname==="127.0.0.1"&&Number(u.port)>=1024&&u.username==="prov02b_fixture"&&/^[a-f0-9]{32}$/.test(u.password)&&/^\/prov02b_fixture_[a-f0-9]{12}$/.test(u.pathname)&&!u.search&&!u.hash)
  exactLocalPg=(await readFile(join(dir,"fixture-db"),"utf8")).trim()===u.pathname.slice(1);
}
assert.ok(postgresFixture?exactLocalPg||(pgMode==="1"&&process.env.CI==="true"&&process.env.GITHUB_ACTIONS==="true"&&dbUrl==="postgres://tf:tf@localhost:5432/ibismuh"):
 /^file:\/tmp\/prov02b-fixture-[A-Za-z0-9]+\/db\.sqlite$/.test(dbUrl),"Only fresh named PROV02B SQLite or dedicated PostgreSQL fixture");
const {createRetainedDispatchPreflight,reserveRetainedExternalDispatch}=await import("../src/lib/ibismuh/spend");
const {verifyReviewedAccountQuote}=await import("../src/lib/ibismuh/providers/reviewed-spend-evidence");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {db:tenantDb}=await import("../src/lib/ibismuh/tenant-db");
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const {BASELINE_SENTINELS,decideBaselinePrefix}=await import("../scripts/migrate-stage2.mjs");
const migration="20261229160000_prov02b_account_retention";
const parentPrefix=decideBaselinePrefix(BASELINE_SENTINELS,()=>false,(table:string,column:string)=>table==="Job"&&column==="resultJson");
assert.equal(parentPrefix.at(-1),"20261229150000_sl02b_slide_direction_job_result");
assert.deepEqual(BASELINE_SENTINELS.slice(parentPrefix.length).map((x:{migration:string})=>x.migration),[migration,"20261229170000_sl02j_groq_director_grant","20261229180000_sl02j3_groq_operator_authority","20261229190000_sl02j5_groq_native_job_binding","20261230100000_legacy_narration_take_a","20261230110000_personal_creation_drafts","20261230120000_legacy_narration_admission_b3a","20261231164000_auth_membership_binding"]);
const currentPrefix=decideBaselinePrefix(BASELINE_SENTINELS,(table:string)=>table==="ProviderSpendRetention",()=>false);
assert.equal(currentPrefix.at(-1),migration);
const sql=await readFile("prisma/migrations/"+migration+"/migration.sql","utf8");
assert.ok(!/\b(?:DROP|ALTER|DELETE|TRUNCATE|UPDATE)\s+(?:TABLE|FROM|COLUMN|CONSTRAINT)/i.test(sql),"No destructive migration");
for(const schemaName of ["prisma/schema.prisma","prisma/schema.sqlite.prisma"]){
 const schema=await readFile(schemaName,"utf8");
 const model=/^model ProviderSpendRetention \{[\s\S]*?^\}/m.exec(schema)?.[0]??"";
 assert.ok(model.length>0&&!/@relation|userId|organizationId|credential|projectId/.test(model),"Detached table has no raw actor or cascade FK");
}
const db=createPrisma();
assert.equal(await db.spendReservation.count(),0,"Refuse nonempty fixture spend table");
assert.equal(await db.providerSpendRetention.count(),0,"Refuse nonempty fixture retention table");

const suffix=randomBytes(5).toString("hex"),key=randomBytes(32);
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const ids:string[]=[],users:string[]=[];
const createOrg=async(label:string)=>{
 const row=await db.organization.create({data:{name:"Synthetic "+label,slug:"prov02b-"+suffix+"-"+label}});
 ids.push(row.id);return row.id;
};
const actor=async(label:string,organizationId:string,role:"owner"|"editor"="owner")=>{
 const row=await db.user.create({data:{name:"Synthetic "+label,email:suffix+"-"+label+"@fixture.test",passwordHash:"fixture"}});
 users.push(row.id);
 const membership=await db.membership.create({data:{organizationId,userId:row.id,role}});
 return {ctx:{organizationId,userId:row.id,role},membership};
};
const orgA=await createOrg("a"),orgB=await createOrg("b"),orgC=await createOrg("c");
const a=await actor("a",orgA),a2=await actor("a2",orgA,"editor"),b=await actor("b",orgB),c=await actor("c",orgC);
const now=Date.now(),accountRef=hash("synthetic-reviewed-account-"+suffix);
const grant=(who:typeof a,name:string,account=accountRef):ReviewedAccountQuote=>({
 id:name,organizationId:who.ctx.organizationId,userId:who.ctx.userId,accountRef:account,
 credentialRevisionRef:hash("synthetic-key-revision"),provider:"fixture-provider",model:"fixture-v1",capability:"tts",endpoint:"https://fixture.invalid/tts",unit:"character",
 quoteKind:"paid-bounded",priceNumeratorMicroUsd:5,priceDenominatorUnits:2,maxOperationUnits:3,accountWindowUnitsCap:9,
 accountCapMicroUsd:24,tenantCapMicroUsd:16,deploymentCapMicroUsd:24,overageProhibited:true,
 pricingEvidenceSha256:hash("fictional pricing"),entitlementEvidenceSha256:hash("fictional entitlement"),reviewReceiptSha256:hash("fictional review"),retentionPolicySha256:hash("fictional retention"),
 pricingSourceUrl:"https://fixture.invalid/pricing",entitlementSourceUrl:"https://fixture.invalid/quota",
 reviewedAtMs:now-1000,validFromMs:now-1000,expiresAtMs:now+180000,windowStartMs:now-10000,windowEndMs:now+360000,retainUntilMs:now+86400000
});
const ga=grant(a,"a"),ga2=grant(a2,"a2"),gb=grant(b,"b"),gc=grant(c,"c");
const request=(g:ReviewedAccountQuote,operationId:string,units=3):RetainedDispatchRequest=>({
 grantId:g.id,credentialRevisionRef:g.credentialRevisionRef,provider:g.provider,model:g.model,capability:g.capability,endpoint:g.endpoint,unit:g.unit,operationId,units
});
const admit=createRetainedDispatchPreflight([ga,ga2,gb,gc],key);
try{
 await withCtx(a.ctx,()=>assert.rejects(reserveRetainedExternalDispatch(request(ga,"closed")),/no production/));
 // Guard must refuse before any DB access even if a future caller invokes
 // the synthetic factory with a non-fixture datasource.
 process.env.DATABASE_URL="file:/tmp/not-a-retention-fixture.sqlite";
 try{
  await withCtx(a.ctx,()=>assert.rejects(admit(request(ga,"datasource-switch")),/fixture datasource changed/));
  await withCtx(a.ctx,()=>assert.rejects(createRetainedDispatchPreflight([ga],key)(request(ga,"wrong-db")),/disposable fixture datasource required/));
 }finally{process.env.DATABASE_URL=dbUrl;}
 await assert.rejects(tenantDb.providerSpendRetention.findMany(),/operator-only/);
 await withCtx(a.ctx,()=>assert.rejects(tenantDb.providerSpendRetention.findMany(),/operator-only/));
 assert.equal(verifyReviewedAccountQuote(ga,request(ga,"fraction"),a.ctx).reservedMicroUsd,8);
 for(const q of [{...ga,expiresAtMs:now-1},{...ga,pricingEvidenceSha256:"unknown"},{...ga,entitlementEvidenceSha256:""},{...ga,retentionPolicySha256:""},{...ga,quoteKind:"free-no-overage" as const,priceNumeratorMicroUsd:0,overageProhibited:false},{...ga,retainUntilMs:now+400*86400000}]){
  assert.throws(()=>verifyReviewedAccountQuote(q,request(q,"bad"),a.ctx),/reviewed quote/);
 }
 await withCtx(b.ctx,()=>assert.rejects(admit(request(ga,"foreign")),/reviewed quote/));
 await withCtx(a.ctx,()=>assert.rejects(admit({...request(ga,"wrong-model"),model:"unknown"}),/reviewed quote/));
 await withCtx(a.ctx,()=>assert.rejects(admit(request(ga,"over-units",4)),/reviewed quote/));
 const hold=await withCtx(a.ctx,()=>admit(request(ga,"known")));
 assert.equal(hold.reservedMicroUsd,8);assert.equal(hold.reservedUnits,3);
 assert.equal(await db.spendReservation.count(),1);assert.equal(await db.providerSpendRetention.count(),1);
 await withCtx(a.ctx,()=>hold.settle({units:3,microUsd:8}));
 await withCtx(a.ctx,()=>hold.settle({units:3,microUsd:8}));
 await withCtx(a.ctx,()=>assert.rejects(hold.settle({units:2,microUsd:5}),/settlement conflict/));
 const rotated={...ga,id:"rotated",accountRef:hash("rotated fixture account"),credentialRevisionRef:hash("new credential revision")};
 await withCtx(a.ctx,()=>assert.rejects(createRetainedDispatchPreflight([rotated],key)(request(rotated,"known")),/already reserved/));
 const raised={...ga,id:"raised",accountCapMicroUsd:25};
 await withCtx(a.ctx,()=>assert.rejects(createRetainedDispatchPreflight([raised],key)(request(raised,"raised-cap")),/cap revision requires review/));
 const biggerQuota={...ga,id:"bigger-quota",accountWindowUnitsCap:100};
 await withCtx(a.ctx,()=>assert.rejects(createRetainedDispatchPreflight([biggerQuota],key)(request(biggerQuota,"raised-quota")),/entitlement revision requires review/));
 const overlap={...ga,id:"overlap",windowStartMs:now-5000};
 await withCtx(a.ctx,()=>assert.rejects(createRetainedDispatchPreflight([overlap],key)(request(overlap,"overlap")),/overlapping entitlement/));
 const unknown=await withCtx(a.ctx,()=>admit(request(ga,"uncertain")));
 await withCtx(a.ctx,()=>unknown.settle(null));
 await withCtx(a.ctx,()=>unknown.settle(null));
 const unknownRow=await db.providerSpendRetention.findUniqueOrThrow({where:{id:unknown.id}});
 assert.equal(unknownRow.state,"uncertain");assert.equal(unknownRow.actualMicroUsd,null);assert.equal(unknownRow.actualUnits,null);
 const unknownMirror=await db.spendReservation.findUniqueOrThrow({where:{id:unknown.id}});
 assert.equal(unknownMirror.status,"pending");assert.equal(unknownMirror.actualCostMicroUsd,null);
 await withCtx(a.ctx,()=>assert.rejects(unknown.settle({units:3,microUsd:8}),/settlement conflict/));
 await withCtx(a2.ctx,()=>assert.rejects(admit(request(ga2,"tenant-cap")),/quota exhausted/));
 const beforeDelete=await db.providerSpendRetention.findMany({orderBy:{id:"asc"}});
 // Existing actor/user deletion cascades the scoped SpendReservation only.
 // A second actor of SAME org still sees pseudonymous retained tenant cap.
 await db.user.delete({where:{id:a.ctx.userId}});
 assert.equal(await db.spendReservation.count({where:{userId:a.ctx.userId}}),0);
 assert.deepEqual(await db.providerSpendRetention.findMany({orderBy:{id:"asc"}}),beforeDelete);
 await withCtx(a2.ctx,()=>assert.rejects(admit(request(ga2,"after-user-delete")),/quota exhausted/));
 await withCtx(a.ctx,()=>assert.rejects(unknown.settle(null),/membership unavailable/));
 // Account still has 8 units of fictional money headroom (exactly one
 // operation). Race many attempts: exactly one slot can be committed.
 const rivals=await Promise.allSettled(Array.from({length:4},(_,i)=>withCtx(b.ctx,()=>admit(request(gb,"b-"+i)))));
 assert.equal(rivals.filter(x=>x.status==="fulfilled").length,1);
 const bhold=rivals.find(x=>x.status==="fulfilled");
 assert.ok(bhold?.status==="fulfilled");
 await withCtx(b.ctx,()=>bhold.value.settle({units:3,microUsd:8}));
 assert.equal(await db.providerSpendRetention.count(),3);
 await db.organization.delete({where:{id:orgB}});
 assert.equal(await db.spendReservation.count({where:{organizationId:orgB}}),0);
 assert.equal(await db.providerSpendRetention.count(),3);
 await withCtx(c.ctx,()=>assert.rejects(admit(request(gc,"after-org-delete")),/quota exhausted/));
 // Free grant has explicit no-overage evidence and positive finite unit
 // allowance; zero dollars alone is never treated as unlimited quota.
 const free={...gc,id:"free",accountRef:hash("free-account"),quoteKind:"free-no-overage" as const,
  priceNumeratorMicroUsd:0,priceDenominatorUnits:1,maxOperationUnits:1,accountWindowUnitsCap:2,accountCapMicroUsd:0};
 const freeAdmit=createRetainedDispatchPreflight([free],key);
 for(let i=0;i<2;i++){
  const f=await withCtx(c.ctx,()=>freeAdmit(request(free,"free-"+i,1)));assert.equal(f.reservedMicroUsd,0);
  await withCtx(c.ctx,()=>f.settle({units:1,microUsd:0}));
 }
 await withCtx(c.ctx,()=>assert.rejects(freeAdmit(request(free,"free-exhausted",1)),/quota exhausted/));
 const rows=await db.providerSpendRetention.findMany();
 assert.equal(rows.reduce((n,r)=>n+(r.actualMicroUsd??r.reservedMicroUsd),0),24);
 const serialized=JSON.stringify(rows);
 for(const raw of [a.ctx.userId,a.ctx.organizationId,b.ctx.userId,orgB,ga.credentialRevisionRef,"known","fixture-provider","https://fixture.invalid/tts"])
  assert.ok(!serialized.includes('"'+raw+'"'),"detached receipt stores no raw identity or credentials/source strings");
 const allowedKeys=["id","accountRef","tenantRef","quotaWindowRef","windowStartAt","windowEndAt","quoteDigest","entitlementDigest","accountCapMicroUsd","tenantCapMicroUsd","deploymentCapMicroUsd","windowUnitsCap","reservedUnits","reservedMicroUsd","actualUnits","actualMicroUsd","state","retainUntil","createdAt","settledAt"].sort();
 for(const r of rows)assert.deepEqual(Object.keys(r).sort(),allowedKeys);
 // Synthesize a corrupted/expired retained row in the disposable database:
 // admission must NOT treat policy expiry as released budget.
 await db.providerSpendRetention.update({where:{id:hold.id},data:{retainUntil:new Date(now-1)}});
 await withCtx(c.ctx,()=>assert.rejects(freeAdmit(request(free,"expired-retention",1)),/retention ledger requires reconciliation/));
 // Restore only the deliberately corrupted synthetic row, then exercise
 // contradictory vendor-receipt arithmetic without any actual vendor.
 await db.providerSpendRetention.update({where:{id:hold.id},data:{retainUntil:new Date(ga.retainUntilMs)}});
 const extra={...free,id:"free-overrun-fixture",accountRef:hash("free-overrun-account")};
 const unexpected=await withCtx(c.ctx,()=>createRetainedDispatchPreflight([extra],key)(request(extra,"overrun-fixture",1)));
 await withCtx(c.ctx,()=>unexpected.settle({units:2,microUsd:1}));
 const overrun=await db.providerSpendRetention.findUniqueOrThrow({where:{id:unexpected.id}});
 assert.equal(overrun.state,"overrun");assert.equal(overrun.actualUnits,2);assert.equal(overrun.actualMicroUsd,1);
 const mirror=await db.spendReservation.findUniqueOrThrow({where:{id:unexpected.id}});
 assert.equal(mirror.status,"settled");assert.equal(mirror.actualCostMicroUsd,1);
 await withCtx(c.ctx,()=>assert.rejects(freeAdmit(request(free,"blocked-after-overrun",1)),/retention ledger requires reconciliation/));
 console.log("PASS PROV02B "+(postgresFixture?"PostgreSQL":"SQLite")+": paired exact rational quote, pseudonymous retention across user/org cascade, conserved tenant/account/units, unknown and replay refusal, no-overage free quota, operator-only reads, no provider calls.");
}finally{
 // Only known synthetic fixture records; retained rows intentionally survive
 // actor deletion above, then are erased from this disposable test database.
 await db.providerSpendRetention.deleteMany({where:{accountRef:{in:[accountRef,hash("free-account"),hash("free-overrun-account"),hash("rotated fixture account")]}}});
 await db.organization.deleteMany({where:{id:{in:ids}}});
 await db.user.deleteMany({where:{id:{in:users}}});
 await db.$disconnect();
}
