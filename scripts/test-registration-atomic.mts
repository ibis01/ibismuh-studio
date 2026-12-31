// Actual registration handler, independent Prisma processes, synthetic DB only.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {execFileSync,spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const child=process.argv.includes("--registration-child"),pg=process.env.IBISMUH_STUDIO_REGISTRATION_PG_FIXTURE==="1";
const root=child?process.env.IBISMUH_STUDIO_REGISTRATION_FIXTURE_ROOT:fs.mkdtempSync(path.join(os.tmpdir(),"registration-atomic-"));
assert.ok(root&&/^\/tmp\/registration-atomic-[A-Za-z0-9_-]+$/.test(root));assert.equal(fs.realpathSync(root),root);assert.notEqual(process.env.NODE_ENV,"production");process.env.NODE_ENV="test";
if(pg){
 assert.equal(process.env.GITHUB_ACTIONS,"true","PG fixture is the disposable GitHub CI service only");
 const url=new URL(process.env.DATABASE_URL??"");assert.ok(["postgres:","postgresql:"].includes(url.protocol)&&["localhost","127.0.0.1"].includes(url.hostname)&&url.port==="5432"&&url.pathname==="/ibismuh"&&!url.search,"Refuse nonfixture PG datasource");
}else{const url="file:"+path.join(root,"fixture.db");if(child)assert.equal(process.env.DATABASE_URL,url);else process.env.DATABASE_URL=url;}
assert.match(fs.readFileSync("node_modules/.prisma/client/schema.prisma","utf8"),pg?/provider\s*=\s*"postgresql"/:/provider\s*=\s*"sqlite"/);
if(!child){process.env.IBISMUH_STUDIO_AUTH_SECRET=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_ENCRYPTION_KEY=randomBytes(32).toString("hex");}
process.env.IBISMUH_STUDIO_EMAIL_MODE="console";
if(!child&&!pg)execFileSync(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env:process.env,stdio:"ignore",timeout:120000});
const {db}=await import("../src/lib/db");
const {Prisma}=await import("@prisma/client");
const {hashPassword}=await import("../src/lib/ibismuh/tenant");
const {decryptSecret}=await import("../src/lib/ibismuh/crypto");
const {NextRequest}=await import("next/server");
const {POST:register}=await import("../src/app/api/auth/register/route");
const {GET:status}=await import("../src/app/api/auth/status/route");
const request=(body:string,header:string)=>new NextRequest("http://localhost/api/auth/register",{method:"POST",headers:{"content-type":"application/json","x-request-id":header},body});

if(child){
 fs.writeSync(1,"REGISTRATION_FIXTURE_READY\n");
 try{
   const input=JSON.parse(fs.readFileSync(0,"utf8")) as {body:string;header:string;noSecret?:boolean;mailUnavailable?:boolean};
   if(input.noSecret)delete process.env.IBISMUH_STUDIO_AUTH_SECRET;
   if(input.mailUnavailable){process.env.IBISMUH_STUDIO_EMAIL_MODE="smtp";for(const key of ["IBISMUH_STUDIO_SMTP_HOST","IBISMUH_STUDIO_SMTP_FROM","IBISMUH_STUDIO_SMTP_USER","IBISMUH_STUDIO_SMTP_PASS"])delete process.env[key];}
   const response=await register(request(input.body,input.header)),data=await response.json();let authenticated=false;
   if(response.status===201){const cookie=response.headers.get("set-cookie")?.split(";")[0];assert.ok(cookie);const auth=await status(new NextRequest("http://localhost/api/auth/status",{headers:{cookie}}));assert.equal(auth.status,200);const identity=await auth.json();authenticated=identity.authenticated===true&&identity.user?.id===data.user?.id&&identity.organization?.id===data.organization?.id;}
   // Return only receipt metadata, never cookie, verification token, inputs,
   // raw Prisma logs, mail body or synthetic credentials.
   fs.writeSync(1,"REGISTRATION_FIXTURE_RESULT "+JSON.stringify({status:response.status,requestId:data.requestId??response.headers.get("x-request-id"),error:data.error,legacyClaimRequired:data.legacyClaimRequired,claim:data.claim??null,userId:data.user?.id,organizationId:data.organization?.id,authenticated,accountCreated:data.accountCreated,delivery:data.verification?.delivery,verificationLinkReturned:typeof data.verification?.url==="string"})+"\n");
 }finally{await db.$disconnect();}
 process.exit(0);
}
type Result={status:number;requestId:string;error?:string;legacyClaimRequired?:boolean;claim:{claimed:boolean;rowsMigrated:number;contentTransferred:number}|null;userId?:string;organizationId?:string;authenticated:boolean;delivery?:string;verificationLinkReturned?:boolean;structuredLog:string};
type Input={body:string;header:string;noSecret?:boolean;mailUnavailable?:boolean};
const idHeader="11111111-2222-4333-8444-555555555555",password="Fictional-fixture-"+randomBytes(18).toString("hex"),legacyPassword="Legacy-fixture-"+randomBytes(18).toString("hex"),mark="registration-"+randomBytes(5).toString("hex"),sentinel="FIXTURE_PRIVATE_SQL_FAILURE_NEVER_ECHO";
const body=(suffix:string,proof?:string):Input=>({header:idHeader,body:JSON.stringify({email:mark+"-"+suffix+"@fixture.test",name:"Fictional owner",password,...(proof===undefined?{}:{legacyPassword:proof})})});
async function simultaneous(inputs:Input[]):Promise<Result[]>{
 const workers=inputs.map(input=>{
   const p=spawn(process.execPath,["--import","tsx",fileURLToPath(import.meta.url),"--registration-child"],{env:{...process.env,IBISMUH_STUDIO_REGISTRATION_FIXTURE_ROOT:root},stdio:["pipe","pipe","pipe"]});
   let stdout="",stderr="",readyResolve:()=>void=()=>{},readyReject:(e:Error)=>void=()=>{};
   const ready=new Promise<void>((res,rej)=>{readyResolve=res;readyReject=rej;});
   const result=new Promise<Result>((res,rej)=>{
     const timer=setTimeout(()=>{p.kill("SIGKILL");const e=Error("Registration fixture child exceeded deadline");readyReject(e);rej(e);},90000);
     p.stdout.on("data",chunk=>{stdout+=chunk.toString();if(stdout.includes("REGISTRATION_FIXTURE_READY"))readyResolve();if(stdout.length>2_000_000)p.kill("SIGKILL");});
     p.stderr.on("data",chunk=>{stderr+=chunk.toString();if(stderr.length>2_000_000)p.kill("SIGKILL");});
     p.on("error",()=>{clearTimeout(timer);const e=Error("Registration fixture child failed to start");readyReject(e);rej(e);});
     p.on("close",code=>{clearTimeout(timer);const line=stdout.split("\n").find(x=>x.startsWith("REGISTRATION_FIXTURE_RESULT "));if(code!==0||!line){const e=Error("Registration fixture child failed; no result (sanitized)");readyReject(e);rej(e);return;}try{const data=JSON.parse(line.slice("REGISTRATION_FIXTURE_RESULT ".length)) as Result;res({...data,structuredLog:[...stderr.split("\n"),...stdout.split("\n")].filter(l=>l.includes('"mod":"auth:register"')).join("\n")});}catch{rej(Error("Invalid child receipt"));}});
   });
   void result.catch(()=>{});return{p,input,ready,result};
 });
 try{await Promise.all(workers.map(w=>w.ready));for(const w of workers)w.p.stdin.end(JSON.stringify(w.input));return await Promise.all(workers.map(w=>w.result));}
 finally{for(const w of workers)if(w.p.exitCode===null&&w.p.signalCode===null)w.p.kill("SIGKILL");}
}
const one=async(input:Input)=>(await simultaneous([input]))[0];
// Static SQL identifiers and bound synthetic fixture values only.
const table=async()=>pg?(await db.$queryRawUnsafe<{present:boolean}[]>("SELECT to_regclass('public.\"LegacySetting\"') IS NOT NULL AS present"))[0].present:(await db.$queryRawUnsafe<{name:string}[]>("SELECT name FROM sqlite_master WHERE type='table' AND name='LegacySetting'")).length===1;
const snapshot=()=>db.$queryRawUnsafe<{key:string;value:string}[]>('SELECT "key","value" FROM "LegacySetting" ORDER BY "key"');
const put=(key:string,value:string)=>db.$executeRawUnsafe('INSERT INTO "LegacySetting" ("key","value","updatedAt") VALUES ('+(pg?"$1,$2":"?,?")+',CURRENT_TIMESTAMP)',key,value);
const remove=(key:string)=>db.$executeRawUnsafe('DELETE FROM "LegacySetting" WHERE "key"='+(pg?"$1":"?"),key);
const ensureTable=async()=>{if(!await table())await db.$executeRawUnsafe('CREATE TABLE "LegacySetting" ("key" TEXT PRIMARY KEY,"value" TEXT NOT NULL,"updatedAt" '+(pg?"TIMESTAMP(3)":"DATETIME")+' NOT NULL)');};
let lockCompletion:()=>Promise<void>=async()=>{throw Error("Lock probe completion missing");};
try{
 assert.equal(await db.user.count(),0);assert.equal(await db.session.count(),0);assert.equal(await db.video.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.organization.count({where:{id:{not:"default"}}}),0);const legacyTableInitiallyPresent=await table();if(legacyTableInitiallyPresent)assert.deepEqual(await snapshot(),[]);
 const baselineOrg=await db.organization.findUnique({where:{id:"default"}});
 const malformed=await one({header:"fixture-untrusted-never-echo",body:"{"});assert.equal(malformed.status,400);assert.match(malformed.requestId,/^[0-9a-f-]{36}$/);assert.notEqual(malformed.requestId,"fixture-untrusted-never-echo");
 assert.equal((await one({header:idHeader,body:"{}"})).status,400);assert.equal((await one({...body("unconfigured"),noSecret:true})).status,503);
 // Independent same-database connection attempts the exact lock while held.
 const lockSql=pg?"SELECT 1::int AS held FROM pg_advisory_xact_lock(1229080915,1129070921)":"UPDATE \"User\" SET id=id WHERE 1=0";
 await db.$transaction(async tx=>{
   if(pg)await tx.$queryRawUnsafe(lockSql);else await tx.$executeRawUnsafe(lockSql);
   const code="import {writeSync} from 'node:fs';import {createPrisma} from './src/lib/ibismuh/prisma-factory.mjs';const db=createPrisma();try{await db.$transaction(async tx=>{writeSync(1,'LOCK_PROBE_ATTEMPT\\n');"+(pg?"await tx.$queryRawUnsafe("+JSON.stringify(lockSql)+")":"await tx.$executeRawUnsafe("+JSON.stringify(lockSql)+")")+";writeSync(1,'LOCK_PROBE_ACQUIRED\\n');});}finally{await db.$disconnect();}";
   const p=spawn(process.execPath,["--input-type=module","-e",code],{env:process.env,stdio:["ignore","pipe","ignore"]});let output="",complete=false;
   const finished=new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>{p.kill("SIGKILL");reject(Error("Lock probe timed out"));},20000);p.on("close",c=>{clearTimeout(timer);complete=true;if(c!==0)reject(Error("Lock probe failed"));else resolve();});});void finished.catch(()=>{});
   await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Lock probe never attempted")),10000);p.stdout.on("data",chunk=>{output+=chunk.toString();if(output.includes("LOCK_PROBE_ATTEMPT")){clearTimeout(timer);resolve();}});p.on("error",()=>reject(Error("Lock probe spawn failed")));});
   await new Promise(resolve=>setTimeout(resolve,250));assert.equal(complete,false);assert.ok(!output.includes("LOCK_PROBE_ACQUIRED"));lockCompletion=async()=>{await finished;assert.ok(output.includes("LOCK_PROBE_ACQUIRED"));};
 },{timeout:30000,maxWait:15000});
 await lockCompletion();
 if(!baselineOrg)await db.organization.create({data:{id:"default",name:"Fictional legacy bootstrap",slug:"fixture-default"}});
 const channel=await db.channel.create({data:{organizationId:"default",name:"Legacy channel",niche:"Fixture"}});
 const character=await db.character.create({data:{organizationId:"default",name:"Legacy character"}});
 const track=await db.musicTrack.create({data:{organizationId:"default",name:"Fixture metadata only",filePath:"fixture-never-played.wav"}});
 const video=await db.video.create({data:{organizationId:"default",topic:"Legacy fixture video",niche:"Fixture",channelId:channel.id,characterId:character.id,musicTrackId:track.id,script:"Retained original text"}});
 await ensureTable();const oldHash=await hashPassword(legacyPassword);
 const chatKey="fixture-chat-"+randomBytes(15).toString("hex"),ttsKey="fixture-tts-"+randomBytes(15).toString("hex"),refresh="fixture-youtube-"+randomBytes(15).toString("hex");
 for(const [k,v] of [["auth.password",oldHash],["music.volume","0.3"],["ai.chat",JSON.stringify({provider:"openai",model:"fixture-only",baseUrl:"https://example.test/v1",apiKey:chatKey})],["ttsProvider","openai"],["ttsBaseUrl","https://example.test/tts"],["ttsModel","legacy"],["ttsVoice","legacy"],["ttsApiKey",ttsKey],["ytRefreshToken",refresh]])await put(k,v);
 const original=await snapshot();
 async function unchanged(){
   assert.deepEqual(await snapshot(),original);assert.equal(await db.user.count(),0);assert.equal(await db.session.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.organization.count(),1);
   const v=await db.video.findUniqueOrThrow({where:{id:video.id}});assert.deepEqual([v.organizationId,v.channelId,v.characterId,v.musicTrackId,v.script],["default",channel.id,character.id,track.id,"Retained original text"]);
   for(const row of [await db.channel.findUniqueOrThrow({where:{id:channel.id}}),await db.character.findUniqueOrThrow({where:{id:character.id}}),await db.musicTrack.findUniqueOrThrow({where:{id:track.id}})])assert.equal(row.organizationId,"default");
 }
 for(const proof of [undefined,"wrong"]){const refused=await one(body("wrong"+String(proof),proof));assert.equal(refused.status,403);assert.equal(refused.legacyClaimRequired,true);await unchanged();}
 // Real DB fault after linked content transfer, followed by exact rollback.
 if(pg){await db.$executeRawUnsafe("CREATE FUNCTION registration_fixture_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '"+sentinel+"'; END; $$");await db.$executeRawUnsafe('CREATE TRIGGER registration_fixture_reject BEFORE INSERT ON "ProviderCredential" FOR EACH ROW EXECUTE FUNCTION registration_fixture_reject()');}
 else await db.$executeRawUnsafe("CREATE TRIGGER registration_fixture_reject BEFORE INSERT ON \"ProviderCredential\" BEGIN SELECT RAISE(ABORT,'"+sentinel+"'); END");
 const failed=await one(body("fault",legacyPassword));assert.equal(failed.status,500);assert.equal(failed.error,"Registration failed. Please try again later.");assert.equal(failed.requestId,idHeader);assert.ok(failed.structuredLog.includes('"req":"'+idHeader+'"')&&!failed.structuredLog.includes(sentinel)&&!failed.structuredLog.includes(chatKey));await unchanged();
 if(pg){await db.$executeRawUnsafe('DROP TRIGGER registration_fixture_reject ON "ProviderCredential"');await db.$executeRawUnsafe('DROP FUNCTION registration_fixture_reject()');}
 else await db.$executeRawUnsafe('DROP TRIGGER registration_fixture_reject');
 // Session creation is after the claim/DDL but still inside the same tx.
 // A session fault cannot silently strand the first account or consume rows.
 if(pg){await db.$executeRawUnsafe("CREATE FUNCTION registration_fixture_session_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '"+sentinel+"'; END; $$");await db.$executeRawUnsafe('CREATE TRIGGER registration_fixture_session_reject BEFORE INSERT ON "Session" FOR EACH ROW EXECUTE FUNCTION registration_fixture_session_reject()');}
 else await db.$executeRawUnsafe("CREATE TRIGGER registration_fixture_session_reject BEFORE INSERT ON \"Session\" BEGIN SELECT RAISE(ABORT,'"+sentinel+"'); END");
 assert.equal((await one(body("session-fault",legacyPassword))).status,500);await unchanged();
 if(pg){await db.$executeRawUnsafe('DROP TRIGGER registration_fixture_session_reject ON "Session"');await db.$executeRawUnsafe('DROP FUNCTION registration_fixture_session_reject()');}
 else await db.$executeRawUnsafe('DROP TRIGGER registration_fixture_session_reject');
 if(pg){await db.$executeRawUnsafe('CREATE VIEW "RegistrationFixtureDependency" AS SELECT "key" FROM "LegacySetting"');assert.equal((await one(body("ddl-fault",legacyPassword))).status,500);await unchanged();await db.$executeRawUnsafe('DROP VIEW "RegistrationFixtureDependency"');}
 await put("aiProvider","openai");await put("aiApiKey","fixture-conflicting-key");assert.equal((await one(body("conflict",legacyPassword))).status,503);assert.ok((await snapshot()).some(r=>r.value==="fixture-conflicting-key"));await remove("aiProvider");await remove("aiApiKey");await unchanged();
 await put("ai.video","{malformed");assert.equal((await one(body("malformed-legacy",legacyPassword))).status,503);assert.ok((await snapshot()).some(r=>r.value==="{malformed"));await remove("ai.video");await unchanged();
 await db.storageUsage.create({data:{organizationId:"default",bytes:123n}});assert.equal((await one(body("later-data",legacyPassword))).status,503);assert.equal((await db.storageUsage.findUniqueOrThrow({where:{organizationId:"default"}})).bytes,123n);await db.storageUsage.delete({where:{organizationId:"default"}});await unchanged();

 const inputs=[body("correct-a",legacyPassword),body("correct-b",legacyPassword),body("wrong-concurrent","wrong")],raced=await simultaneous(inputs);
 const claiming=raced.filter(r=>r.claim?.claimed);assert.equal(claiming.length,1);assert.ok(raced.slice(0,2).includes(claiming[0]));assert.ok([201,403].includes(raced[2].status));assert.ok(raced.slice(0,2).every(r=>r.status===201&&r.authenticated));assert.ok(raced.filter(r=>r.status===201).every(r=>r.authenticated));assert.equal(await db.user.count(),raced.filter(r=>r.status===201).length);assert.equal(await db.session.count(),await db.user.count());
 // The separately reviewed membership-binding schema is additive. On the
 // combined branch this assertion is mandatory, not silently skipped by type
 // erasure; on the original baseline the column does not exist yet.
 if(Prisma.dmmf.datamodel.models.find(m=>m.name==="Session")?.fields.some(f=>f.name==="membershipId")){
   const sessions=await db.$queryRawUnsafe<{userId:string;organizationId:string;membershipId:string|null}[]>('SELECT "userId","organizationId","membershipId" FROM "Session"');assert.equal(sessions.length,await db.user.count());
   for(const session of sessions){assert.ok(session.membershipId);const member=await db.membership.findUniqueOrThrow({where:{id:session.membershipId}});assert.equal(member.userId,session.userId);assert.equal(member.organizationId,session.organizationId);assert.equal(member.role,"owner");}
 }
 const winner=claiming[0];assert.ok(winner.userId&&winner.organizationId);assert.equal(winner.claim?.rowsMigrated,original.length);assert.equal(winner.claim?.contentTransferred,4);
 const moved=await db.video.findUniqueOrThrow({where:{id:video.id}});assert.deepEqual([moved.organizationId,moved.channelId,moved.characterId,moved.musicTrackId,moved.script],[winner.organizationId,channel.id,character.id,track.id,"Retained original text"]);
 for(const row of [await db.channel.findUniqueOrThrow({where:{id:channel.id}}),await db.character.findUniqueOrThrow({where:{id:character.id}}),await db.musicTrack.findUniqueOrThrow({where:{id:track.id}})])assert.equal(row.organizationId,winner.organizationId);
 const creds=await db.providerCredential.findMany({where:{userId:winner.userId}});assert.equal(creds.length,2);assert.equal(await db.providerCredential.count(),2);assert.equal(decryptSecret(creds.find(c=>c.capability==="chat")?.apiKey??""),chatKey);assert.equal(decryptSecret(creds.find(c=>c.capability==="tts")?.apiKey??""),ttsKey);assert.equal(decryptSecret((await db.youTubeAccount.findFirstOrThrow({where:{userId:winner.userId}})).refreshToken),refresh);
 const settings=await db.userSetting.findMany({where:{userId:winner.userId}});assert.ok(settings.some(s=>s.key==="music.volume"&&s.value==="0.3"));assert.ok(settings.every(s=>!["auth.password","ttsProvider","ttsBaseUrl","ttsModel","ttsVoice","ttsApiKey"].includes(s.key)&&!s.value.includes(chatKey)&&!s.value.includes(ttsKey)));
 assert.equal(await table(),false);assert.equal((await one(inputs[0])).status,409);
 const ordinary=await one(body("ordinary","not-the-old-password"));assert.equal(ordinary.status,201);assert.ok(ordinary.authenticated);assert.equal(ordinary.claim,null);
 const mailFailure=await one({...body("mail-unavailable"),mailUnavailable:true});assert.equal(mailFailure.status,201);assert.ok(mailFailure.authenticated);assert.equal(mailFailure.delivery,"unavailable");assert.equal(mailFailure.verificationLinkReturned,false);assert.equal((await one(body("mail-unavailable"))).status,409);
 const sameInput=body("duplicate-race"),duplicateRace=await simultaneous([sameInput,sameInput]);assert.deepEqual(duplicateRace.map(r=>r.status).sort(),[201,409]);assert.equal(await db.user.count({where:{email:mark+"-duplicate-race@fixture.test"}}),1);
 await ensureTable();await put("music.volume","0.8");const before=await db.user.count();assert.equal((await one(body("ambiguous",legacyPassword))).status,503);assert.equal(await db.user.count(),before);assert.deepEqual(await snapshot(),[{key:"music.volume",value:"0.8"}]);
 // Reset only the exact fictional rows created by this fixture, then
 // verify content-only legacy installs (no former Setting rows/table).
 const registered=[...raced,ordinary,mailFailure,...duplicateRace].filter(r=>r.status===201);
 await db.video.delete({where:{id:video.id}});await db.channel.delete({where:{id:channel.id}});await db.character.delete({where:{id:character.id}});await db.musicTrack.delete({where:{id:track.id}});
 for(const account of registered){assert.ok(account.userId&&account.organizationId);await db.user.delete({where:{id:account.userId}});await db.organization.delete({where:{id:account.organizationId}});}
 await remove("music.volume");assert.deepEqual(await snapshot(),[]);await db.$executeRawUnsafe('DROP TABLE "LegacySetting"');
 assert.equal(await db.user.count(),0);
 const parked=await db.video.create({data:{organizationId:"default",topic:"Content-only legacy fixture",niche:"Fixture"}});
 const contentOnly=await one(body("content-only"));assert.equal(contentOnly.status,201);assert.ok(contentOnly.authenticated&&contentOnly.userId&&contentOnly.organizationId);assert.deepEqual(contentOnly.claim,{claimed:true,rowsMigrated:0,contentTransferred:1});assert.equal((await db.video.findUniqueOrThrow({where:{id:parked.id}})).organizationId,contentOnly.organizationId);
 await db.video.delete({where:{id:parked.id}});await db.user.delete({where:{id:contentOnly.userId}});await db.organization.delete({where:{id:contentOnly.organizationId}});if(!baselineOrg)await db.organization.delete({where:{id:"default"}});
 // A malformed legacy relation is not equivalent to a missing table.
 await db.$executeRawUnsafe("CREATE VIEW \"LegacySetting\" AS SELECT 'auth.password' AS \"key\", 'fixture-corrupt-relation' AS \"value\"");assert.equal((await one(body("legacy-view"))).status,503);assert.equal(await db.user.count(),0);await db.$executeRawUnsafe('DROP VIEW "LegacySetting"');if(legacyTableInitiallyPresent)await ensureTable();
 // Explicit fixture cleanup, no production data or migration change.
 console.log(JSON.stringify({ok:true,provider:pg?"postgresql":"sqlite",independentProcesses:true,contendedLock:true,wrongLegacyRefused:true,singleClaim:true,linkedContentPreserved:true,rollbackAfterTransfer:true,sessionFailureRollback:true,postcommitMailHonesty:true,invalidLegacyRelationRefusal:true,postgresDdlRollback:pg,conflictingCredentialRefusal:true,unexpectedDefaultDataRefusal:true,registeredCookieVerified:true,malformed400:true,duplicate409:true,unconfigured503:true,internal500Redacted:true,ambiguousUpgradeRefusal:true,contentOnlyLegacyClaim:true,concurrentDuplicateRefusal:true,racedStatuses:raced.map(r=>r.status)}));
}finally{await db.$disconnect();if(!pg)fs.rmSync(root,{recursive:true,force:true});}
