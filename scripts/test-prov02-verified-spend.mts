// PROV02 accounting primitive only. Fresh SQLite or exact disposable PG CI
// service. No provider transport, no real account grant or payment.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import type {VerifiedDispatchGrant,VerifiedDispatchRequest,VerifiedSpendReservation} from "../src/lib/ibismuh/spend";
import {readFile} from "node:fs/promises";
const invoke=promisify(execFile);
const pgMode=process.env.IBISMUH_STUDIO_PROV02_PG_FIXTURE;
const postgresFixture=pgMode==="1"||pgMode==="local";
const mode=process.argv[2];
if(!mode&&!postgresFixture){
 // Always initialize an empty isolated DB, regardless of the caller's normal
 // datasource. Never reset, migrate or delete the caller's configured DB.
 const dir=await mkdtemp("/tmp/prov02-fixture-");
 const env={...process.env,DATABASE_URL:"file:"+join(dir,"db.sqlite")};
 try{
  await invoke(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env,timeout:60000,maxBuffer:1024*1024});
  const result=await invoke(process.execPath,["--import","tsx",process.argv[1],"fixture"],{env,timeout:180000,maxBuffer:2*1024*1024});
  process.stdout.write(result.stdout);
 }finally{await rm(dir,{recursive:true,force:true});}
 process.exit(0);
}
const databaseUrl=process.env.DATABASE_URL??"";
let exactLocalPostgres=false;
if(pgMode==="local"){
 const url=new URL(databaseUrl);
 const dir=process.env.IBISMUH_STUDIO_PROV02_PG_DIR??"";
 if(/^\/tmp\/prov02-pg-[A-Za-z0-9]+$/.test(dir)&&url.protocol==="postgres:"&&url.hostname==="127.0.0.1"&&Number(url.port)>=1024&&url.username==="prov02_fixture"&&/^[a-f0-9]{32}$/.test(url.password)&&/^\/prov02_fixture_[a-f0-9]{12}$/.test(url.pathname)&&!url.search&&!url.hash){
  exactLocalPostgres=(await readFile(join(dir,"fixture-db"),"utf8")).trim()===url.pathname.slice(1);
 }
}
assert.ok(postgresFixture
 ? exactLocalPostgres||(pgMode==="1"&&process.env.CI==="true"&&process.env.GITHUB_ACTIONS==="true"&&databaseUrl==="postgres://tf:tf@localhost:5432/ibismuh")
 : /^file:\/tmp\/prov02-fixture-[A-Za-z0-9]+\/db\.sqlite$/.test(databaseUrl),
 "Disposable PROV02 SQLite or exact dedicated PostgreSQL fixture required");
// Only import the DB-backed tenant modules AFTER validating the fixture
// datasource; parent launcher must not even initialize a caller's DB.
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {reserveVerifiedExternalDispatch,verifiedDispatchAdmission}=await import("../src/lib/ibismuh/spend");
const {isOperatorLocalTarget}=await import("../src/lib/ibismuh/providers/spend-admission");
if(mode==="replay"||mode==="admit"){
 const {grant,request,ctx}=JSON.parse(process.argv[3]) as {grant:VerifiedDispatchGrant;request:VerifiedDispatchRequest;ctx:{organizationId:string,userId:string,role:string}};
 if(mode==="replay"){
  await withCtx(ctx,()=>assert.rejects(verifiedDispatchAdmission([grant])(request),/already reserved/));
  console.log("PASS separate process replay refused");
 }else{
  try{
   const hold=await withCtx(ctx,()=>verifiedDispatchAdmission([grant])(request));
   console.log("PROV02_ADMITTED "+hold.id);
  }catch(err){
   // PostgreSQL's Serializable conflict is a real safe refusal. No retries.
   const code=(err as {code?:string})?.code;
   if(!/already reserved|budget exhausted/.test(String(err))&&code!=="P2034"&&code!=="P2002")throw err;
   console.log("PROV02_REFUSED");
  }
 }
 process.exit(0);
}
const db=createPrisma();
assert.equal(await db.spendReservation.count(),0,"Refuse nonempty fixture ledger");
const suffix=randomBytes(5).toString("hex");
const owned:string[]=[];
const users:string[]=[];
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const account=sha("fictional-provider-account");
const credentialSha256=sha("fictional-rev");
const createActor=async(label:string)=>{
 const org=await db.organization.create({data:{name:"Fixture "+label,slug:"prov02-"+suffix+"-"+label}});owned.push(org.id);
 const user=await db.user.create({data:{name:"Fixture",email:suffix+"-"+label+"@fixture.test",passwordHash:"fixture"}});users.push(user.id);
 const membership=await db.membership.create({data:{userId:user.id,organizationId:org.id,role:"owner"}});
 return {ctx:{organizationId:org.id,userId:user.id,role:"owner"},membership};
};
const a=await createActor("a"),b=await createActor("b");
const now=Date.now();
const grant=(actor:typeof a,grantId:string,acct=account):VerifiedDispatchGrant=>({
 grantId,organizationId:actor.ctx.organizationId,userId:actor.ctx.userId,accountId:acct,credentialSha256,
 provider:"fictional-provider",model:"fixture-v1",capability:"tts",endpoint:"https://fixture.invalid/tts",evidenceUrl:"https://fixture.invalid/quote",
 validFromMs:now-1000,expiresAtMs:now+180000,maxOperationMicroUsd:25,accountCapMicroUsd:100,tenantCapMicroUsd:75,deploymentCapMicroUsd:125
});
const ga=grant(a,"a"),gb=grant(b,"b"),gc=grant(b,"c",sha("fictional-account-two"));
const request=(g:VerifiedDispatchGrant,operationId:string):VerifiedDispatchRequest=>({
 grantId:g.grantId,credentialSha256:g.credentialSha256,provider:g.provider,model:g.model,capability:g.capability,endpoint:g.endpoint,operationId,estimatedMicroUsd:25
});
const dispatch=verifiedDispatchAdmission([ga,gb,gc]);
const count=()=>db.spendReservation.count();
try{
 await withCtx(a.ctx,()=>assert.rejects(reserveVerifiedExternalDispatch(request(ga,"closed")),/no exact/));
 for(const input of [{...request(ga,"mismatch"),model:"other"},{...request(ga,"wrong-endpoint"),endpoint:"https://fixture.invalid/else"},{...request(ga,"underclaim"),estimatedMicroUsd:0},{...request(ga,"wrong-cap"),capability:"image" as const},{...request(ga,"key"),credentialSha256:sha("wrong")}]){
   await withCtx(a.ctx,()=>assert.rejects(dispatch(input),/no exact/));
 }
 await assert.rejects(dispatch(request(ga,"no-context")),/no exact/);
 await withCtx(b.ctx,()=>assert.rejects(dispatch(request(ga,"foreign")),/no exact/));
 await withCtx(a.ctx,()=>assert.rejects(verifiedDispatchAdmission([{...ga,expiresAtMs:now-1}])(request(ga,"expired")),/no exact/));
 assert.equal(await count(),0);
 // Same actor parallel duplicate: at most one transaction commits. Untouched
 // pending row represents a crash or lost response, and survives recreation
 // of the admission function (new process has no local in-memory allowance).
 const childAdmit=(g:VerifiedDispatchGrant,actor:typeof a,operationId:string)=>invoke(process.execPath,["--import","tsx",process.argv[1],"admit",JSON.stringify({grant:g,request:request(g,operationId),ctx:actor.ctx})],{timeout:60000,maxBuffer:512*1024});
 const duplicates=await Promise.all(Array.from({length:4},()=>childAdmit(ga,a,"duplicate")));
 assert.equal(duplicates.filter(r=>r.stdout.includes("PROV02_ADMITTED")).length,1);
 assert.equal(duplicates.filter(r=>r.stdout.includes("PROV02_REFUSED")).length,3);
 assert.equal(await count(),1);
 await withCtx(a.ctx,()=>assert.rejects(verifiedDispatchAdmission([ga])(request(ga,"duplicate")),/already reserved/));
 const replay=await promisify(execFile)(process.execPath,["--import","tsx",process.argv[1],"replay",JSON.stringify({grant:ga,request:request(ga,"duplicate"),ctx:a.ctx})],{timeout:30000,maxBuffer:512*1024});
 assert.match(replay.stdout,/PASS separate process replay refused/);
 const alternate={...ga,grantId:"a-other-account",accountId:sha("another-account")};
 await withCtx(a.ctx,()=>assert.rejects(verifiedDispatchAdmission([alternate])(request(alternate,"duplicate")),/already reserved/));
 // Concurrent distinct operation admissions, bound by tenant cap. SQLite
 // writer conflicts are safe refusals, not repeated charge dispatches.
 const distinct=await Promise.allSettled(Array.from({length:5},(_,i)=>withCtx(a.ctx,()=>dispatch(request(ga,"a-"+i)))));
 assert.ok(distinct.filter(r=>r.status==="fulfilled").length<=2);
 // Fill any slots that were safely refused by serialization conflict with
 // NEW fixture operations, not retries of a lost provider acknowledgement.
 const aCount=await db.spendReservation.count({where:{organizationId:a.ctx.organizationId}});
 for(let i=aCount;i<3;i++)await withCtx(a.ctx,()=>dispatch(request(ga,"a-fill-"+i)));
 await withCtx(a.ctx,()=>assert.rejects(dispatch(request(ga,"cap-tenant")),/budget exhausted/));
 // Account cap across tenant and conservative pending budget.
 const aRows=await db.spendReservation.findMany({where:{organizationId:a.ctx.organizationId}});
 const aTotal=aRows.reduce((n,r)=>n+r.estimatedMicroUsd,0);
 assert.equal(aTotal,75);
 const bs:VerifiedSpendReservation[]=[];
 for(let i=0;i<5;i++){
   try{bs.push(await withCtx(b.ctx,()=>dispatch(request(gb,"b-"+i))));}catch(e){assert.match(String(e),/budget exhausted/);}
 }
 assert.equal(aTotal+bs.length*25,100);assert.equal(bs.length,1);
 const first=bs[0];
 await withCtx(a.ctx,()=>assert.rejects(first.settle(10),/actor mismatch/));
 await withCtx(b.ctx,()=>first.settle(null)); // full estimate, unknown charge
 await withCtx(b.ctx,()=>first.settle(25)); // exactly idempotent
 await withCtx(b.ctx,()=>assert.rejects(first.settle(10),/settlement conflict/));
 const settled=await db.spendReservation.findUniqueOrThrow({where:{id:first.id}});
 assert.equal(settled.actualCostMicroUsd,25);assert.equal(settled.status,"settled");
 // A genuinely separate synthetic account still obeys shared deployment and
 // tenant ceilings; no grants or charges from old pricing overrides.
 for(let i=0;i<4;i++)try{await withCtx(b.ctx,()=>dispatch(request(gc,"c-"+i)));}catch(e){assert.match(String(e),/budget exhausted/);}
 const rows=await db.spendReservation.findMany();
 assert.equal(rows.reduce((n,r)=>n+(r.actualCostMicroUsd??r.estimatedMicroUsd),0),125);
 assert.ok(rows.filter(r=>r.organizationId===b.ctx.organizationId).reduce((n,r)=>n+(r.actualCostMicroUsd??r.estimatedMicroUsd),0)<=75);
 // Conservative historical ledger baseline: a legacy unscoped row must
 // still count against a different account, with no price-related rewrite.
 const legacy=await db.spendReservation.create({data:{id:"legacy-"+suffix,organizationId:a.ctx.organizationId,userId:a.ctx.userId,provider:"fictional-legacy",model:"legacy",estimatedMicroUsd:20,status:"settled",actualCostMicroUsd:20,settledAt:new Date()}});
 const gLegacy={...gc,accountId:sha("fresh-unallocated-account"),grantId:"legacy-check",accountCapMicroUsd:25,tenantCapMicroUsd:1000,deploymentCapMicroUsd:1000};
 await withCtx(b.ctx,()=>assert.rejects(verifiedDispatchAdmission([gLegacy])(request(gLegacy,"legacy-account")),/budget exhausted/));
 assert.deepEqual(await db.spendReservation.findUniqueOrThrow({where:{id:legacy.id}}),legacy);
 // Unreconciled/malformed historical row refuses new reservations.
 const malformed=await db.spendReservation.create({data:{id:"malformed-"+suffix,organizationId:a.ctx.organizationId,userId:a.ctx.userId,provider:"fictional-legacy",model:"legacy",estimatedMicroUsd:1,status:"settled"}});
 const gMalformed={...gLegacy,accountCapMicroUsd:1000};
 await withCtx(b.ctx,()=>assert.rejects(verifiedDispatchAdmission([gMalformed])(request(gMalformed,"unreconciled")),/unreconciled ledger/));
 assert.deepEqual(await db.spendReservation.findUniqueOrThrow({where:{id:malformed.id}}),malformed);
 process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS="1";process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST="127.0.0.1";
 assert.equal(isOperatorLocalTarget("http://127.0.0.1:11434/api/chat"),true);
 for(const url of ["https://provider.example/api","http://localhost:11434","http://127.1","http://0x7f000001","http://2130706433","http://0177.0.0.1","http://10.0.0.1","http://user:pass@127.0.0.1","http://127.0.0.1.example.org","file:///tmp/foo","http://[::1]:11434"])assert.equal(isOperatorLocalTarget(url),false,url);
 delete process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST;assert.equal(isOperatorLocalTarget("http://127.0.0.1:11434"),false);
 console.log("PASS PROV02 "+(postgresFixture?"PostgreSQL":"SQLite")+" additive isolated accounting: 4 independent duplicate workers (1 admitted, 3 refused), exact tenant/account/deployment limits 75/100/125, restart replay refused, stale/foreign/underquote, unknown settlement/CAS, legacy/unreconciled refusal, literal allowlisted local; no external calls. capRows="+rows.length);
}finally{
 await db.organization.deleteMany({where:{id:{in:owned}}});
 await db.user.deleteMany({where:{id:{in:users}}});
 await db.$disconnect();
}
