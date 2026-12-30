import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
const dir=await mkdtemp(join(tmpdir(),"legacy-voice-db-"));
const env={...process.env,DATABASE_URL:"file:"+join(dir,"fixture.sqlite"),CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none"};
try{
 execFileSync(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env,stdio:"inherit",timeout:60000});
 execFileSync(process.execPath,["--import","tsx","scripts/test-legacy-local-voice.mts",...(process.argv.includes("browser")?["browser"]:[])],{env,stdio:"inherit",timeout:600000});
}finally{await rm(dir,{recursive:true,force:true});}
