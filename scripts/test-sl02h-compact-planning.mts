// 12 frozen TUNING briefs, actual authenticated rule-base route in fresh
// scratch SQLite, compact reply fixtures only. No model, network, or media.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import {buildModelPlanningRequest,validateModelPlanningResult} from "../src/lib/ibismuh/authored-slide-model-planning";
import {buildCompactPlanningRequest,decodeCompactPlanningResult,COMPACT_MAX_OUTPUT_TOKENS,COMPACT_CONTEXT_TOKENS,COMPACT_MAX_DEADLINE_MS,type CompactPlanningReplyRow} from "../src/lib/ibismuh/authored-slide-compact-planning";
import type {AuthoredSlideDirectionInput,AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const manifest=JSON.parse(readFileSync(join(root,"validation/sl02b/briefs.json"),"utf8")) as {briefs:(AuthoredSlideDirectionInput&{id:string;split:string;candidateFixtures:{assetId:string;metadata:string;status:string}[]})[]};
assert.equal(sha256Hex(canonicalStringify(manifest)),"43f9da2ed1c62115c12a275b6291b331c1cf97b9e576d17def1bbd72aa0d27b9");
const tuning=manifest.briefs.filter(b=>b.split==="tuning");assert.equal(tuning.length,12);assert.equal(new Set(tuning.map(b=>b.id)).size,12);assert.equal(manifest.briefs.length,24);
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID);
assert.match(readFileSync(join(root,"node_modules/.prisma/client/schema.prisma"),"utf8"),/datasource db \{\s*provider = "sqlite"/);
const scratch=mkdtempSync(join(tmpdir(),"sl02h-compact-")),secret=randomBytes(32).toString("hex");
Object.assign(process.env,{DATABASE_URL:"file:"+join(scratch,"fixture.db"),IBISMUH_STUDIO_AUTH_SECRET:secret,IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_ENQUEUE_ONLY:"1"});
let network=0;const priorFetch=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error("No external network in compact fixture");};
const hash=(v:unknown)=>sha256Hex(canonicalStringify(v));
const identity={provider:"ollama",model:"mock-compact",modelDigest:"f".repeat(64),execution:"hermetic-mock" as const};
function fixtureReply(base:AuthoredSlideDirectionDraft):{rows:CompactPlanningReplyRow[]} {
 return {rows:base.rows.map(r=>{
   const words=r.narration.split(" ");let headline="";
   for(let i=0;i+2<=words.length&&!headline;i++){const s=words.slice(i,i+Math.min(4,words.length-i)).join(" ");if(s.length<=40)headline=s;else {const two=words.slice(i,i+2).join(" ");if(two.length<=40)headline=two;}}
   assert.ok(headline, "fixture source does not support a short literal headline");
   const focus=words.slice(0,Math.min(5,words.length)).join(" ");
   const photo=base.contentPolicy==="standard"&&r.layout!=="steps"&&r.candidates.length>0;
   return {sceneRef:r.sceneRef,headline,arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",
     visualTreatment:r.layout==="steps"?"ordered-steps":photo?"review-photo":"text",editorialFocus:focus.length<=80?focus:headline,
     candidateAssetIds:photo?[r.candidates[0].asset.assetId]:[]};
 })};
}
let db:typeof import("../src/lib/db")["db"]|undefined;
const report:{id:string;scenes:number;fullInputBytes:number;compactInputBytes:number;fullResponseBytes:number;compactResponseBytes:number;policy:string}[]=[];
let rejectionChecks=0;
try{
 execFileSync(join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env:{...process.env},stdio:"pipe",timeout:120000});
 const {db:fixtureDb}=await import("../src/lib/db");db=fixtureDb;
 const {NextRequest}=await import("next/server"),{signToken}=await import("../src/lib/ibismuh/auth-token"),{POST}=await import("../src/app/api/videos/authored-slides/direction/route");
 for(const b of tuning){
   const org=await db.organization.create({data:{id:"sl02h-"+b.id,name:"Fictional "+b.id,slug:"sl02h-"+b.id}});
   const user=await db.user.create({data:{id:"sl02h-user-"+b.id,name:"Fictional",email:"sl02h-"+b.id+"@fixture.test",passwordHash:"fixture"}});
   await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
   const t=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:"sl02h-"+b.id,name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}});
   const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:t.jti,uid:user.id},secret);
   for(const c of b.candidateFixtures){
     assert.equal(c.status,"fictional-candidate-only");
     await db.mediaAsset.create({data:{id:c.assetId,organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/"+c.assetId,storageKey:"synthetic-only/"+c.assetId+".png",contentHash:sha256Hex(c.assetId),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Synthetic fixture only",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:[c.metadata],faceStatus:"none",safetyFlags:[]})}});
   }
   const {topic,script,aspect,audience,purpose,contentPolicy}=b;
   const resp=await POST(new NextRequest("http://localhost/api/videos/authored-slides/direction",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({action:"direct",topic,script,aspect,audience,purpose,contentPolicy})}));
   assert.equal(resp.status,200,await resp.clone().text());
   const base=(await resp.json()).draft as AuthoredSlideDirectionDraft,original=JSON.stringify(base);
   const full=buildModelPlanningRequest(base),compact=buildCompactPlanningRequest(base,full),answer=fixtureReply(base),raw=JSON.stringify(answer);
   const result=decodeCompactPlanningResult(base,compact,raw,identity);
   assert.equal(result.draft.script,script);assert.equal(result.draft.reviewStatus,"unreviewed");assert.equal(result.draft.musicSuggestion,"off");
   assert.deepEqual(result.draft.rows.map(r=>[r.sceneRef,r.narration,r.role,r.durationMs,r.estimatedSpeechMs,r.layout,r.steps,r.candidates,r.timing,r.variant]),base.rows.map(r=>[r.sceneRef,r.narration,r.role,r.durationMs,r.estimatedSpeechMs,r.layout,r.steps,r.candidates,r.timing,r.variant]));
   assert.equal(result.draft.rows[0].objective,answer.rows[0].editorialFocus);assert.equal(result.draft.rows[0].visualBrief,base.rows[0].visualBrief);assert.equal(result.draft.rows[0].motionSuggestion,base.rows[0].motionSuggestion);
   assert.deepEqual(result.draft,validateModelPlanningResult(base,full,canonicalStringify(result.expanded),identity),"unchanged full validator produces exactly the same draft");
   assert.equal(result.receipt.rawResponseFingerprint,sha256Hex(raw));assert.equal(result.receipt.expandedResponseFingerprint,result.draft.provenance.resultFingerprint);
   assert.equal(result.receipt.draftFingerprint,result.draft.draftFingerprint);
   const {receiptFingerprint,...receipt}=result.receipt;assert.equal(receiptFingerprint,hash(receipt));
   assert.equal(JSON.stringify(base),original);assert.deepEqual(decodeCompactPlanningResult(base,compact,raw,identity),result);
   assert.notEqual(decodeCompactPlanningResult(base,compact," "+raw,identity).receipt.rawResponseFingerprint,result.receipt.rawResponseFingerprint);
   assert.equal(decodeCompactPlanningResult(base,compact," "+raw,identity).receipt.expandedResponseFingerprint,result.receipt.expandedResponseFingerprint);
   assert.ok(!JSON.stringify(compact).includes("/api/")&&!JSON.stringify(compact).includes("storageKey"),"only model-facing projection, no asset bytes or storage URLs");
   const reject=(fn:()=>unknown)=>{assert.throws(fn);rejectionChecks++;};
   function bad(change:(rows:CompactPlanningReplyRow[])=>void){const x=structuredClone(answer);change(x.rows);reject(()=>decodeCompactPlanningResult(base,compact,JSON.stringify(x),identity));}
   bad(r=>{r.pop();});bad(r=>r.reverse());bad(r=>{r[1].sceneRef=r[0].sceneRef;});bad(r=>{r[0].headline="Invented unsourced headline";});
   bad(r=>{r[0].editorialFocus="Invented unsupported claim";});bad(r=>{r[0].headline=r[0].headline.split(" ")[0];});bad(r=>{r[0].headline="a".repeat(41);});
   bad(r=>{r[0].arc="turning-point";});bad(r=>{r[0].visualTreatment="ordered-steps";});bad(r=>{r[0].visualTreatment="review-photo";r[0].candidateAssetIds=["foreign-id"];});
   bad(r=>{r[0].candidateAssetIds=["duplicate","duplicate"];});bad(r=>{Object.assign(r[0],{durationMs:9999});});bad(r=>{Object.assign(r[0],{evidenceQuote:r[0].headline});});
   bad(r=>{Object.assign(r[0],{musicRationale:"invented"});});
   reject(()=>decodeCompactPlanningResult(base,compact,raw.slice(0,-2),identity));reject(()=>decodeCompactPlanningResult(base,compact,raw.replace('"rows":','"rows":[],"rows":'),identity));
   reject(()=>decodeCompactPlanningResult(base,compact,raw.replace('"headline":','"headline":"another","headline":'),identity));
   reject(()=>decodeCompactPlanningResult(base,{...compact,requestFingerprint:"0".repeat(64)},raw,identity));
   const changed=structuredClone(base);changed.rows[0].visualBrief+=" tamper";
   reject(()=>decodeCompactPlanningResult(changed,compact,raw,identity));
   reject(()=>decodeCompactPlanningResult(base,compact,raw,{...identity,usage:{promptTokens:600,resultTokens:1025,deadlineMs:300000}}));
   reject(()=>decodeCompactPlanningResult(base,compact,raw,{...identity,usage:{promptTokens:8192,resultTokens:1,deadlineMs:300000}}));
   reject(()=>decodeCompactPlanningResult(base,compact,raw,{...identity,usage:{promptTokens:600,resultTokens:1,deadlineMs:300001}}));
   if(contentPolicy==="sensitive"){assert.ok(result.draft.rows.every(r=>r.modelDirection.musicRationale==="Keep music off for sensitive content."&&r.modelDirection.candidateAssetIds.length===0));bad(r=>{r[0].visualTreatment="review-photo";});}
   const withPhoto=base.rows.findIndex(r=>r.candidates.length>0);if(withPhoto>=0){bad(r=>{r[withPhoto].visualTreatment="review-photo";r[withPhoto].candidateAssetIds=[base.rows[withPhoto].candidates[0].asset.assetId,base.rows[withPhoto].candidates[0].asset.assetId]});}
   if(report.length===0){
     // Additional synthetic sensitive contract variation of this tuning source,
     // not a new benchmark brief or held-out generation. Pure test only.
     const sensitive:AuthoredSlideDirectionDraft={...base,contentPolicy:"sensitive",rows:base.rows.map(r=>({...r,candidates:[],visualBrief:"Text-only source review."}))};
     const sr=buildCompactPlanningRequest(sensitive),sraw=fixtureReply(sensitive);
     const sd=decodeCompactPlanningResult(sensitive,sr,JSON.stringify(sraw),identity);
     assert.ok(sd.draft.rows.every(r=>r.modelDirection.musicRationale==="Keep music off for sensitive content."&&r.modelDirection.candidateAssetIds.length===0));
     sraw.rows[0].visualTreatment="review-photo";reject(()=>decodeCompactPlanningResult(sensitive,sr,JSON.stringify(sraw),identity));
     sraw.rows[0].candidateAssetIds=["foreign"];reject(()=>decodeCompactPlanningResult(sensitive,sr,JSON.stringify(sraw),identity));
   }
   report.push({id:b.id,scenes:base.rows.length,fullInputBytes:Buffer.byteLength(canonicalStringify(full)),compactInputBytes:Buffer.byteLength(canonicalStringify(compact)),fullResponseBytes:Buffer.byteLength(canonicalStringify(result.expanded)),compactResponseBytes:Buffer.byteLength(raw),policy:contentPolicy});
 }
 assert.equal(await db.video.count(),0);assert.equal(await db.job.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(await db.spendReservation.count(),0);
 assert.equal(network,0);
}finally{try{await db?.$disconnect();}finally{globalThis.fetch=priorFetch;rmSync(scratch,{recursive:true,force:true});}}
assert.equal(report.length,12);
assert.deepEqual(report.map(r=>r.id),tuning.map(b=>b.id));const sum=(key:"scenes"|"fullInputBytes"|"compactInputBytes"|"fullResponseBytes"|"compactResponseBytes")=>report.reduce((n,r)=>n+r[key],0);
console.log(JSON.stringify({kind:"SL02H compact hermetic fixture",tuning:12,heldOutGenerated:0,scenes:sum("scenes"),rejectionChecks,network,modelCalls:0,fullInputBytes:sum("fullInputBytes"),compactInputBytes:sum("compactInputBytes"),expandedResponseBytes:sum("fullResponseBytes"),compactResponseBytes:sum("compactResponseBytes"),limits:[COMPACT_MAX_OUTPUT_TOKENS,COMPACT_CONTEXT_TOKENS,COMPACT_MAX_DEADLINE_MS],cases:report}));
