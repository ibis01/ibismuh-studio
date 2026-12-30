// Run against a fresh disposable exact-schema SQLite database only.
import {randomBytes} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {rm} from "node:fs/promises";
const run=promisify(execFile),db="/tmp/sl02k-"+randomBytes(10).toString("hex")+".sqlite",env={...process.env,DATABASE_URL:"file:"+db,CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none",NODE_ENV:"test"};
const browser=process.argv[2]==="browser";
try{
 await run(process.execPath,["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"],{env,timeout:120000,maxBuffer:8*1024*1024});
 const r=await run(process.execPath,["--import","tsx","scripts/test-sl02k-lmstudio-queue.mts",...(browser?["browser"]:[])],{env,timeout:browser?600000:120000,maxBuffer:8*1024*1024});console.log(r.stdout);
}finally{for(const suffix of ["","-wal","-shm"])await rm(db+suffix,{force:true});}
