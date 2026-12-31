// SL02D: actual production rule-based route on the 12 preregistered TUNING
// briefs only. A scratch SQLite database contains synthetic metadata only.
// No model inference, media bytes, external provider requests or human scores.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {canonicalStringify,sha256Hex,sha256HexBytes} from "../src/lib/ibismuh/canonical";
import {inspectEditorialPlan,type EditorialReview} from "../src/lib/ibismuh/authored-slide-editorial-review";
import type {AuthoredSlideDirectionDraft,AuthoredSlideDirectionInput} from "../src/lib/ibismuh/authored-slide-direction-contract";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const expectedManifest="43f9da2ed1c62115c12a275b6291b331c1cf97b9e576d17def1bbd72aa0d27b9";
type Brief=AuthoredSlideDirectionInput&{id:string;category:string;split:string;assetScenario:string;candidateFixtures:{assetId:string;metadata:string;status:string}[]};
const manifest=JSON.parse(readFileSync(join(root,"validation/sl02b/briefs.json"),"utf8")) as {version:number;briefs:Brief[]};
assert.equal(sha256Hex(canonicalStringify(manifest)),expectedManifest,"Frozen manifest/rubric changed");
assert.equal(manifest.briefs.length,24);
const tuning=manifest.briefs.filter(b=>b.split==="tuning");
assert.equal(tuning.length,12);
assert.equal(new Set(tuning.map(b=>b.id)).size,12);
for(const category of ["educational","product","documentary"])assert.equal(tuning.filter(b=>b.category===category).length,4);
assert.equal(manifest.briefs.filter(b=>b.split==="held-out").length,12);
for(const b of tuning){
 assert.match(b.id,/^(?:edu|prm|doc)-\d{2}$/);
 for(const c of b.candidateFixtures){
   assert.equal(c.status,"fictional-candidate-only");
   assert.equal(c.assetId,`fixture-${b.id}-01`);
 }
 assert.equal(b.candidateFixtures.length,b.assetScenario==="candidate"?1:0);
 if(b.contentPolicy==="sensitive")assert.equal(b.candidateFixtures.length,0);
}

// Never honor an existing production DB or provider setup for this harness.
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI fixture only");
const generated=readFileSync(join(root,"node_modules/.prisma/client/schema.prisma"),"utf8");
assert.match(generated,/datasource db \{\s*provider = "sqlite"/,"Generate the local SQLite client first");
const args=process.argv.slice(2);
assert.ok(args.length===0||args.length===2&&args[0]==="--output","Usage: [--output new-receipt.json]");
const output=args.length===2?resolve(root,args[1]):undefined;
const scratch=mkdtempSync(join(tmpdir(),"sl02d-tuning-"));
const overrides={DATABASE_URL:`file:${join(scratch,"fixture.db")}`,IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_ENQUEUE_ONLY:"1"};
const priorEnv=Object.fromEntries(Object.keys(overrides).map(key=>[key,process.env[key]]));
Object.assign(process.env,overrides);
const originalFetch=globalThis.fetch;let networkAttempts=0;
globalThis.fetch=async()=>{networkAttempts++;throw Error("External network forbidden in SL02D tuning fixture");};

type ReceiptRow={
 id:string;category:string;split:"tuning";assetScenario:string;fixtureCandidateCount:number;sourceDigest:string;
 status:"evaluated"|"refused";routeStatus:number|null;projectionDigest:string|null;review:EditorialReview|null;reason?:string;
};
const cases:ReceiptRow[]=[];
let db:ImportDb|undefined;
type ImportDb=(typeof import("../src/lib/db"))["db"];
let sideEffects={videos:0,jobs:0,usageRecords:0,spendReservations:0,syntheticAssetRows:0};

try{
 // Fresh exact schema, no user database access, no accept-data-loss/reset.
 execFileSync(join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env:{...process.env},stdio:"pipe",timeout:120000});
 const {NextRequest}=await import("next/server");
 const {db:rawDb}=await import("../src/lib/db");db=rawDb;
 const {signToken}=await import("../src/lib/ibismuh/auth-token");
 const {POST}=await import("../src/app/api/videos/authored-slides/direction/route");
 const {estimateNarrationMs}=await import("../src/lib/ibismuh/planners");
 const {atomizeNarration}=await import("../src/lib/ibismuh/planners/story");
 for(const b of tuning){
   // Each brief is a separate tenant so fixture metadata cannot leak between
   // scenarios. IDs are deterministic solely within the scratch database.
   const base={id:b.id,category:b.category,split:"tuning" as const,assetScenario:b.assetScenario,fixtureCandidateCount:b.candidateFixtures.length,sourceDigest:sha256Hex(b.script)};
   let routeStatus:number|null=null;
   try{
     const org=await db.organization.create({data:{id:"sl02d-"+b.id,name:"Fictional "+b.id,slug:"sl02d-"+b.id}});
     const user=await db.user.create({data:{id:"sl02d-user-"+b.id,name:"Fictional fixture",email:"sl02d-"+b.id+"@fixture.test",passwordHash:"fixture-only"}});
     await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
     const tokenRow=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:"sl02d-"+b.id,name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}});
     const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:tokenRow.jti,uid:user.id},overrides.IBISMUH_STUDIO_AUTH_SECRET);
     for(const c of b.candidateFixtures){
       // Synthetic metadata shape matches the existing SL02A regression. No
       // media bytes are stored or fetched, and this is NOT a rights receipt.
       await db.mediaAsset.create({data:{id:c.assetId,organizationId:org.id,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/"+c.assetId,storageKey:"synthetic-only/"+c.assetId+".png",contentHash:sha256Hex(c.assetId),bytes:320,width:97,height:53,
        licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Synthetic metadata fixture only",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:[c.metadata],faceStatus:"none",safetyFlags:[]})}});
     }
     const input:AuthoredSlideDirectionInput={topic:b.topic,script:b.script,aspect:b.aspect,audience:b.audience,purpose:b.purpose,contentPolicy:b.contentPolicy};
     const response=await POST(new NextRequest("http://localhost/api/videos/authored-slides/direction",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({action:"direct",...input})}));
     routeStatus=response.status;
     if(response.status!==200){
       // Preserve every refusal in the denominator. Error message is bounded;
       // the scratch data is fictional and no external provider is invoked.
       const body=await response.json().catch(()=>null) as {error?:unknown}|null;
       cases.push({...base,status:"refused",routeStatus,projectionDigest:null,review:null,reason:typeof body?.error==="string"?body.error.slice(0,200):"Route refused"});
       continue;
     }
     const draft=(await response.json()).draft as AuthoredSlideDirectionDraft;
     assert.equal(response.headers.get("Cache-Control"),"private, no-store");
     assert.equal(draft.version,1);assert.equal(draft.method,"rule-based");assert.equal(draft.musicSuggestion,"off");
     assert.match(draft.draftFingerprint,/^[a-f0-9]{64}$/);
     assert.deepEqual({topic:draft.topic,script:draft.script,aspect:draft.aspect,audience:draft.audience,purpose:draft.purpose,contentPolicy:draft.contentPolicy},input);
     const review=inspectEditorialPlan(input,draft.rows,{estimateSpeechMs:estimateNarrationMs,atomize:atomizeNarration,allowedCandidateIds:new Set(b.candidateFixtures.map(c=>c.assetId))});
     // Deterministic editorial projection, deliberately excluding actor HMAC,
     // timestamp-bound catalog signature, URLs and fake rights metadata.
     const projection=draft.rows.map(r=>({sceneRef:r.sceneRef,role:r.role,objective:r.objective,headline:r.headline,layout:r.layout,steps:r.steps??null,narration:r.narration,durationMs:r.durationMs,estimatedSpeechMs:r.estimatedSpeechMs,timing:r.timing,visualBrief:r.visualBrief,motionSuggestion:r.motionSuggestion,variant:r.variant,candidates:r.candidates.map(c=>({assetId:c.asset.assetId,matchReason:c.matchReason}))}));
     cases.push({...base,status:review.status,routeStatus,projectionDigest:sha256Hex(canonicalStringify(projection)),review});
   }catch(e){
     cases.push({...base,status:"refused",routeStatus,projectionDigest:null,review:null,reason:"Fixture or route contract exception: "+(e instanceof Error?(e.name+": "+e.message).slice(0,240):"Unknown")});
   }
 }
 sideEffects={videos:await db.video.count(),jobs:await db.job.count(),usageRecords:await db.usageRecord.count(),spendReservations:await db.spendReservation.count(),syntheticAssetRows:await db.mediaAsset.count()};
} finally {
 try{if(db)await db.$disconnect();}finally{
   globalThis.fetch=originalFetch;
   for(const [key,value] of Object.entries(priorEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
   rmSync(scratch,{recursive:true,force:true});
 }
}

const evaluated=cases.flatMap(c=>c.review?.status==="evaluated"?[c.review]:[]);
const sum=(field:keyof Pick<(typeof evaluated)[number]["metrics"],"sceneCount"|"statementRows"|"stepsRows"|"candidateBearingRows"|"repeatedHeadlineRows"|"totalSlotMs"|"totalEstimatedSpeechMs">)=>evaluated.reduce((n,r)=>n+r.metrics[field],0);
const sourceFiles=[
 "src/lib/ibismuh/authored-slide-direction.ts","src/lib/ibismuh/authored-slides-source.ts","src/lib/ibismuh/authored-slide-assets.ts","src/app/api/videos/authored-slides/direction/route.ts",
 "src/lib/ibismuh/planners/index.ts","src/lib/ibismuh/planners/story.ts","src/lib/ibismuh/authored-slide-editorial-review.ts",
 "scripts/sl02d-tuning-baseline.mts","validation/sl02b/briefs.json","prisma/schema.sqlite.prisma","package-lock.json",
].map(path=>({path,sha256:sha256HexBytes(readFileSync(join(root,path)))}));
const body={
 version:1,kind:"SL02D-tuning-only-rule-baseline",manifestFingerprint:expectedManifest,sourceFiles,fixtureOnly:true,
 evaluation:"Objective lexical/structural/estimated-clock observations and advisory reminders only; not semantic relevance, creative preference, factual verification, image rights, measured audio, or rendered quality.",
 candidateEvidence:"Synthetic catalog metadata only; no image bytes or rights verification performed. Suggestions are not assignments.",
 humanEvaluation:"not-performed",modelEvaluation:"not-performed",heldOut:{preregistered:12,generated:0,scored:0},networkAttempts,modelCalls:0,sideEffects,
 summary:{attempted:cases.length,evaluated:evaluated.length,refused:cases.length-evaluated.length,scenes:sum("sceneCount"),statementRows:sum("statementRows"),stepsRows:sum("stepsRows"),candidateBearingRows:sum("candidateBearingRows"),repeatedHeadlineRows:sum("repeatedHeadlineRows"),
  recognizedAtomPlans:evaluated.filter(r=>r.metrics.knownAtomSeams).length,recognizedAtomCuts:evaluated.reduce((n,r)=>n+(r.metrics.cutsInsideSourceAtoms??0),0),
  totalSlotMs:sum("totalSlotMs"),totalEstimatedSpeechMs:sum("totalEstimatedSpeechMs"),plansWithLayoutRunReminder:evaluated.filter(r=>r.advisory.some(a=>a.code==="layout-run")).length,plansWithEstimateSlackReminder:evaluated.filter(r=>r.advisory.some(a=>a.code==="estimate-slack")).length},
 cases,
};
const receipt={...body,receiptFingerprint:sha256Hex(canonicalStringify(body))};
if(output)writeFileSync(output,JSON.stringify(receipt,null,2)+"\n",{flag:"wx",mode:0o600});
console.log(JSON.stringify({kind:receipt.kind,manifestFingerprint:receipt.manifestFingerprint,receiptFingerprint:receipt.receiptFingerprint,summary:receipt.summary,networkAttempts,heldOut:receipt.heldOut,sideEffects,refused:cases.filter(c=>c.status==="refused").map(c=>({id:c.id,reason:c.reason??(c.review?.status==="refused"?c.review.violations:undefined)}))}));
assert.equal(cases.length,12);assert.deepEqual(cases.map(c=>c.id),tuning.map(b=>b.id));
assert.equal(networkAttempts,0);
assert.deepEqual(sideEffects,{videos:0,jobs:0,usageRecords:0,spendReservations:0,syntheticAssetRows:tuning.reduce((n,b)=>n+b.candidateFixtures.length,0)});
assert.equal(evaluated.length,12,"All tuning cases remain in the denominator; a refusal is not a pass");
