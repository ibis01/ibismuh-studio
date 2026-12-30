// Run the inactive review-authority fixture against an isolated, new SQLite
// database. Do not expose any existing Studio database or provider credential.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {randomBytes} from "node:crypto";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI fixture only");
assert.match(readFileSync(join(root,"node_modules/.prisma/client/schema.prisma"),"utf8"),/datasource db \{\s*provider = "sqlite"/,"Generate the exact SQLite client first");
const scratch=mkdtempSync("/tmp/collection-review-");
const env={
 PATH:process.env.PATH??"",HOME:scratch,LANG:"C.UTF-8",NODE_ENV:"test",CI:"1",
 DATABASE_URL:"file:"+join(scratch,"fixture.sqlite"),
 COLLECTION_REVIEW_FIXTURE_DIR:scratch,
 IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),
 IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),
 IBISMUH_STUDIO_STORAGE_DRIVER:"local",
 IBISMUH_STUDIO_UPLOAD_ROOT:join(scratch,"uploads"),
 IBISMUH_STUDIO_ENQUEUE_ONLY:"1",
 NEXT_TELEMETRY_DISABLED:"1",CHECKPOINT_DISABLE:"1"
};
try{
 execFileSync(join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env,stdio:"inherit",timeout:120000});
 execFileSync(process.execPath,["--import","tsx","scripts/test-authored-collection-review-authority.mts"],{cwd:root,env,stdio:"inherit",timeout:120000});
}finally{rmSync(scratch,{recursive:true,force:true});}
