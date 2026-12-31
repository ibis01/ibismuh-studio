import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,readFile,appendFile} from "node:fs/promises";
import {join} from "node:path";
import {randomBytes,createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createServer} from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import {Client} from "pg";
import Database from "better-sqlite3";
import {restoreAuthMembershipPredecessor,restoreLntASchema,restoreLntB3aPredecessor} from "./lib/sl02e-frozen-schema-lineage";
const run=promisify(execFile),pg=process.argv.includes("pg"),dir=await mkdtemp("/tmp/lnt-a-");
const baseEnv={...process.env,CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none",LNT_A_FIXTURE_DIR:dir};
const cli=(args:string[],env:NodeJS.ProcessEnv)=>run(process.execPath,["node_modules/prisma/build/index.js",...args],{env,timeout:120000,maxBuffer:4*1024*1024});
const schema=pg?"prisma/schema.prisma":"prisma/schema.sqlite.prisma";
const current=await readFile(schema,"utf8"),lntSchema=restoreLntASchema(current,pg),draftSchema=restoreLntB3aPredecessor(current,pg),b3aSchema=restoreAuthMembershipPredecessor(current,pg);
assert.notEqual(current,draftSchema,"The B3a fixture must exercise the current schema");
assert.throws(()=>restoreLntASchema(current+"\n// unreviewed drift\n",pg),/Unreviewed schema after LNT-A/);
const previous=lntSchema
 .replace(/  \/\/ Legacy immutable narration take pointer;[^\n]*\n  currentLegacyNarrationTakeId String\?\n  currentLegacyNarrationTake LegacyNarrationTake\?[^\n]*\n  legacyNarrationTakes LegacyNarrationTake\[\][^\n]*\n/,"")
 .replace(/  @@unique\(\[currentLegacyNarrationTakeId, id, organizationId\], map: "Video_current_legacy_take_key"\)\n/,"")
 .replace(/\/\/ LNT-A: append-only metadata[\s\S]*?^\}\n\n/m,"");
assert.equal(createHash("sha256").update(previous).digest("hex"),pg?"35079dfae598657569b6c61ae74cfac60d88e91407c2fdf91beeb1995ddb1dc1":"054487c9771ee0b51e72af684761a1c25f9ae8c446a16ac950824c0c45cbf268","Exact accepted predecessor schema SHA");
const predecessor=join(dir,"predecessor.prisma");await writeFile(predecessor,previous,{mode:0o600});
const lntEra=join(dir,"lnt-era.prisma");await writeFile(lntEra,lntSchema,{mode:0o600});
const draftEra=join(dir,"draft-era.prisma");await writeFile(draftEra,draftSchema,{mode:0o600});
const b3aEra=join(dir,"b3a-era.prisma");await writeFile(b3aEra,b3aSchema,{mode:0o600});
let instance:EmbeddedPostgres|undefined,started=false,client:Client|undefined;
let env:NodeJS.ProcessEnv={...baseEnv,DATABASE_URL:"file:"+join(dir,"fixture.sqlite")};
try{
 if(pg){
  const port=await new Promise<number>(resolve=>{const s=createServer();s.listen(0,"127.0.0.1",()=>{const a=s.address();assert.ok(typeof a==="object"&&a);s.close(()=>resolve(a.port));});});
  const database="lnt_fixture_"+randomBytes(6).toString("hex"),password=randomBytes(16).toString("hex");
  instance=new EmbeddedPostgres({databaseDir:dir+"/data",port,user:"lnt_fixture",password,authMethod:"scram-sha-256",persistent:true,autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
  await instance.initialise();await appendFile(dir+"/data/postgresql.conf","\nunix_socket_directories = ''\nlisten_addresses = '127.0.0.1'\n");await instance.start();started=true;await instance.createDatabase(database);await writeFile(dir+"/fixture-db",database,{mode:0o600});
  env={...baseEnv,DATABASE_URL:"postgres://lnt_fixture:"+password+"@127.0.0.1:"+port+"/"+database};
 }
 await cli(["db","push","--schema",predecessor],env);
 const seedOrg='INSERT INTO "Organization" ("id","name","slug","createdAt","updatedAt") VALUES (\'lnt_org_a\',\'A\',\'lnt_org_a\',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)';
 const seedVideo='INSERT INTO "Video" ("id","organizationId","topic","niche","voice","audioDuration","hasVoiceover","hasVideo","createdAt","updatedAt") VALUES (\'lnt_old_video\',\'lnt_org_a\',\'Old project\',\'education\',\'jam\',42,true,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)';
 const seedAuth=[
  'INSERT INTO "User" ("id","email","passwordHash","createdAt","updatedAt") VALUES (\'auth_old_user\',\'auth-old@fixture.test\',\'fictional\',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)',
  'INSERT INTO "Membership" ("id","userId","organizationId","role") VALUES (\'auth_old_member\',\'auth_old_user\',\'lnt_org_a\',\'viewer\')',
  'INSERT INTO "Session" ("id","userId","organizationId","expiresAt") VALUES (\'auth_old_session\',\'auth_old_user\',\'lnt_org_a\',CURRENT_TIMESTAMP)',
  'INSERT INTO "ApiToken" ("id","userId","jti","expiresAt") VALUES (\'auth_old_token\',\'auth_old_user\',\'auth_old_jti\',CURRENT_TIMESTAMP)'
 ];
 if(pg){
  client=new Client({connectionString:env.DATABASE_URL});await client.connect();await client.query(seedOrg);await client.query(seedVideo);
  await client.query(await readFile("prisma/migrations/20261230100000_legacy_narration_take_a/migration.sql","utf8"));
  // PostgreSQL replays the historical LNT migration first, then the exact
  // reviewed additive successor before the unchanged full-schema drift check.
  if(draftSchema!==lntSchema)await client.query(await readFile("prisma/migrations/20261230110000_personal_creation_drafts/migration.sql","utf8"));
  await client.query(await readFile("prisma/migrations/20261230120000_legacy_narration_admission_b3a/migration.sql","utf8"));
  for(const sql of seedAuth)await client.query(sql);
  await client.query(await readFile("prisma/migrations/20261231164000_auth_membership_binding/migration.sql","utf8"));
  await client.end();client=undefined;
 }else{
  const db=new Database(join(dir,"fixture.sqlite"));db.exec(seedOrg);db.exec(seedVideo);db.close();
  // Preserve the original populated SQLite predecessor → LNT-A transition.
  await cli(["db","push","--schema",lntEra],env);
  if(draftSchema!==lntSchema)await cli(["db","push","--schema",draftEra],env);
  await cli(["db","push","--schema",b3aEra],env);
  const authDb=new Database(join(dir,"fixture.sqlite"));for(const sql of seedAuth)authDb.exec(sql);authDb.close();
  await cli(["db","push","--schema",schema],env);
 }
 const observed=await cli(["db","pull","--print","--schema",schema],env);const introspected=join(dir,"introspected.prisma");await writeFile(introspected,observed.stdout,{mode:0o600});
 const drift=await cli(["migrate","diff","--from-schema",introspected,"--to-schema",schema,"--exit-code"],env);console.log(drift.stdout.trim());
 await cli(["generate","--schema",schema],env);
 const result=await run(process.execPath,["--import","tsx","scripts/test-legacy-narration-take-a.mts"],{env,timeout:120000,maxBuffer:4*1024*1024});
 const receipt=result.stdout.split("\n").find(l=>l.startsWith('{"ok":true'));
 assert.ok(receipt,"Missing LNT-A evidence receipt");console.log(receipt);
 const authResult=await run(process.execPath,["--import","tsx","scripts/test-auth-membership-binding.mts"],{env,timeout:120000,maxBuffer:4*1024*1024});
 const authReceipt=authResult.stdout.split("\n").find(l=>l.startsWith('{"ok":true')&&l.includes("auth-membership-binding"));
 assert.ok(authReceipt,"Missing auth membership binding evidence receipt");console.log(authReceipt);
}finally{
 await client?.end();
 if(started)await instance?.stop();
 await rm(dir,{recursive:true,force:true});
 if(pg)await cli(["generate","--schema","prisma/schema.sqlite.prisma"],{...baseEnv,DATABASE_URL:"file:/tmp/lnt-a-restore-client.sqlite"});
}
