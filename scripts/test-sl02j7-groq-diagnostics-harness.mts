// Exact isolated SQLite fixture, using the accepted SL02J test datasource guard.
// No actual provider interaction or credential access.
import {randomBytes} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {rm} from "node:fs/promises";
const run=promisify(execFile),file="/tmp/sl02j5-"+randomBytes(10).toString("hex")+"-j7.sqlite",env={...process.env,DATABASE_URL:"file:"+file,CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none",NODE_ENV:"test"};
try{
 await run(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env,timeout:120000,maxBuffer:8*1024*1024});
 const r=await run(process.execPath,["--import","tsx","scripts/test-sl02j7-groq-diagnostics.mts"],{env,timeout:120000,maxBuffer:8*1024*1024});console.log(r.stdout);
}finally{for(const suffix of ["","-wal","-shm"])await rm(file+suffix,{force:true});}
