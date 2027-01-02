// Registered hermetic geometry + actual authenticated route + native pixel gate.
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
const scratch=mkdtempSync(join(tmpdir(),"wb-illustration-gate-"));
try{
 const env={...process.env,DATABASE_URL:"file:"+join(scratch,"fixture.db"),CHECKPOINT_DISABLE:"1",PRISMA_TELEMETRY_INFORMATION:"none",WB_REVIEWED_PREVIEW_OUTPUT:join(scratch,"route-output.json")};
 execFileSync("node_modules/.bin/prisma",["db","push","--schema","prisma/schema.sqlite.prisma"],{env,stdio:"pipe",timeout:120000});
 for(const script of ["test-authored-whiteboard-vector-adapter.mts","test-compact-reviewed-illustration.mts","test-reviewed-illustration-workflow-route.mts","test-reviewed-illustration-preview-browser.mts","test-reviewed-illustration-panel-browser.mts"])
  execFileSync(process.execPath,["--import","tsx","scripts/"+script],{env,stdio:"inherit",timeout:180000});
}finally{rmSync(scratch,{recursive:true,force:true});}
