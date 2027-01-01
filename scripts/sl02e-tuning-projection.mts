// Replay only the committed SL02D tuning projection, not the route/model.
// No held-out script partition, generation, scoring or provider execution.
// The new output is advisory and must not be read as changed actual layouts.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {canonicalStringify,sha256Hex,sha256HexBytes} from "../src/lib/ibismuh/canonical";
import {decideDirectionTreatment,directionMetadataTerms,type VisualMetadataEvidence,type VisualTreatmentDecision} from "./lib/sl02e-visual-treatment";
import {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage,verifySL02DV8SourceLineage,verifySL02DAuthFixtureLineage,verifySL02DHeadlineDirectionLineage} from "./lib/sl02e-frozen-schema-lineage";
import type {EditorialReview} from "../src/lib/ibismuh/authored-slide-editorial-review";
import type {AuthoredSlideDirectionInput} from "../src/lib/ibismuh/authored-slide-direction-contract";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const expectedManifest="43f9da2ed1c62115c12a275b6291b331c1cf97b9e576d17def1bbd72aa0d27b9";
const baselinePath="docs/quality/sl02d/tuning-baseline-receipt.json";
const baselineSha="6d8df67daae8cb3c7ab70e63224547bb18f65d026bc3f1933872b424cae1689a";
type Brief=AuthoredSlideDirectionInput&{id:string;category:string;split:string;assetScenario:string;candidateFixtures:{assetId:string;metadata:string;status:string}[]};
type Case={id:string;category:string;split:string;assetScenario:string;fixtureCandidateCount:number;sourceDigest:string;status:string;routeStatus:number;projectionDigest:string;review:EditorialReview};
type Baseline={version:number;kind:string;manifestFingerprint:string;receiptFingerprint:string;fixtureOnly:boolean;sourceFiles:{path:string;sha256:string}[];
 heldOut:{preregistered:number;generated:number;scored:number};networkAttempts:number;modelCalls:number;summary:Record<string,number>;cases:Case[]};
const baselineBytes=readFileSync(join(root,baselinePath));
assert.equal(sha256HexBytes(baselineBytes),baselineSha,"Accepted SL02D receipt bytes changed");
const baseline=JSON.parse(baselineBytes.toString("utf8")) as Baseline;
const {receiptFingerprint,...body}=baseline;
assert.equal(sha256Hex(canonicalStringify(body)),receiptFingerprint,"SL02D receipt fingerprint changed");
assert.equal(baseline.kind,"SL02D-tuning-only-rule-baseline");
assert.equal(baseline.fixtureOnly,true);
assert.deepEqual(baseline.heldOut,{preregistered:12,generated:0,scored:0});
assert.equal(baseline.networkAttempts,0);assert.equal(baseline.modelCalls,0);
assert.equal(baseline.manifestFingerprint,expectedManifest);
const expectedSchema=baseline.sourceFiles.find(s=>s.path==="prisma/schema.sqlite.prisma");
assert.ok(expectedSchema,"Frozen receipt must bind the SQLite schema");
const schemaLineage=verifySL02JSchemaLineage(readFileSync(join(root,expectedSchema.path),"utf8"),expectedSchema.sha256);
const projectionLineage=verifySL02EProjectionLineage(readFileSync(join(root,"scripts/sl02e-tuning-projection.mts"),"utf8"));
const expectedLock=baseline.sourceFiles.find(s=>s.path==="package-lock.json");
assert.ok(expectedLock,"Frozen receipt must bind dependency lock");
const lockLineage=verifySL02J5LockLineage(readFileSync(join(root,expectedLock.path),"utf8"),expectedLock.sha256);
const v8SourceLineage=[];
for(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path&&source.path!==expectedLock.path){
 if(source.path==="src/lib/ibismuh/authored-slides-source.ts"||source.path==="src/lib/ibismuh/authored-slide-assets.ts"){
  v8SourceLineage.push({path:source.path,...verifySL02DV8SourceLineage(source.path,readFileSync(join(root,source.path),"utf8"),source.sha256)});
 }else if(source.path==="scripts/sl02d-tuning-baseline.mts"){
  verifySL02DAuthFixtureLineage(readFileSync(join(root,source.path),"utf8"),source.sha256);
 }else if(source.path==="src/lib/ibismuh/authored-slide-direction.ts"){
  verifySL02DHeadlineDirectionLineage(readFileSync(join(root,source.path),"utf8"),readFileSync(join(root,"src/lib/ibismuh/authored-slide-direction-headline.ts"),"utf8"),source.sha256);
 }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,"SL02D frozen source changed: "+source.path);
}
assert.equal(v8SourceLineage.length,2,"Both frozen V8 source paths must be checked");
const manifest=JSON.parse(readFileSync(join(root,"validation/sl02b/briefs.json"),"utf8")) as {briefs:Brief[]};
assert.equal(sha256Hex(canonicalStringify(manifest)),expectedManifest,"Frozen manifest changed");
const tuning=manifest.briefs.filter(b=>b.split==="tuning");
assert.equal(tuning.length,12);
assert.equal(baseline.cases.length,12);
assert.deepEqual(baseline.cases.map(c=>c.id),tuning.map(b=>b.id));
assert.equal(baseline.summary.scenes,100);
assert.equal(baseline.summary.statementRows,99);assert.equal(baseline.summary.stepsRows,1);
assert.equal(baseline.summary.candidateBearingRows,53);

// Existing parser is exported by a server module. Import only inside an
// independently named disposable local context and prohibit any fetch; this
// invokes the pure parser only, no production route or customer data. A
// fresh fixture schema avoids the server module's empty-DB startup warning.
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI fixture only");
const scratch=mkdtempSync(join(tmpdir(),"sl02e-projection-"));
const oldDb=process.env.DATABASE_URL;
process.env.DATABASE_URL="file:"+join(scratch,"fixture.sqlite");
const oldFetch=globalThis.fetch;let networkAttempts=0;
globalThis.fetch=async()=>{networkAttempts++;throw Error("External network forbidden in SL02E offline projection");};
type AdviceRow=VisualTreatmentDecision&{sceneRef:string;narrationWords:number;narrationDigest:string;actualLayout:"statement"|"steps";slotMs:number;estimatedSpeechMs:number;candidateCount:number};
type AdviceCase={id:string;category:string;split:"tuning";sourceDigest:string;baselineProjectionDigest:string;actualStatementRows:number;actualStepsRows:number;photoReviewRows:number;rows:AdviceRow[]};
const cases:AdviceCase[]=[];
let fixtureAppRows={videos:0,jobs:0,usageRecords:0,spendReservations:0,mediaAssets:0};
let candidateRows=0,parityRows=0,statementRows=0,stepsRows=0,slotMs=0,estimateMs=0;
const reasons:Record<string,number>={};
const recommendations={statement:0,"ordered-steps":0,"review-photo":0};
try{
 const schema=readFileSync(join(root,"node_modules/.prisma/client/schema.prisma"),"utf8");
 assert.match(schema,/datasource db \{\s*provider = "sqlite"/,"Generate the existing local SQLite client first");
 execFileSync(join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env:{...process.env},stdio:"pipe",timeout:120000});
 // Prove the real fresh current DB and private generated client schema agree.
 execFileSync(join(root,"node_modules/.bin/prisma"),["migrate","diff","--from-schema","prisma/schema.sqlite.prisma","--to-schema","node_modules/.prisma/client/schema.prisma","--exit-code"],{cwd:root,env:{...process.env},stdio:"pipe",timeout:120000});
 const {explicitDirectionSteps}=await import("../src/lib/ibismuh/authored-slide-direction");
 for(const [i,b] of tuning.entries()){
   const original=baseline.cases[i];
   assert.equal(original.id,b.id);assert.equal(original.split,"tuning");assert.equal(original.category,b.category);
   assert.equal(original.status,"evaluated");assert.equal(original.routeStatus,200);
   assert.match(original.projectionDigest,/^[a-f0-9]{64}$/);
   assert.equal(original.sourceDigest,sha256Hex(b.script));assert.equal(original.assetScenario,b.assetScenario);
   assert.equal(original.fixtureCandidateCount,b.candidateFixtures.length);
   assert.equal(b.candidateFixtures.length,b.assetScenario==="candidate"?1:0);
   assert.equal(b.candidateFixtures.every(c=>c.assetId===`fixture-${b.id}-01`&&c.status==="fictional-candidate-only"),true);
   const review=original.review;assert.equal(review.status,"evaluated");
   if(review.status!=="evaluated")throw Error("Frozen tuning case refused");
   assert.equal(review.metrics.exactOrderedSource,true);
   const words=b.script.trim().replace(/\s+/g," ").split(" ");
   assert.equal(words.length,review.metrics.sourceWords);
   const scope="sl02d-"+b.id;
   // Reconstruct only the *synthetic* admitted raw metadata from the exact
   // fixture. These are not real images or proof of real rights.
   const catalog:VisualMetadataEvidence[]=b.candidateFixtures.map(c=>({scope,assetId:c.assetId,kind:"image",sourceKind:"stock",
     rightsStatus:"approved",verificationStatus:"pass",faceStatus:"none",safetyFlags:[],terms:directionMetadataTerms(c.metadata)}));
   if(b.contentPolicy==="sensitive")assert.equal(catalog.length,0);
   let offset=0;
   const rows=review.scenes.map((scene,index)=>{
     assert.equal(scene.sceneRef,"s"+(index+1));
     assert.ok(Number.isSafeInteger(scene.narrationWords)&&scene.narrationWords>0);
     const start=offset;offset+=scene.narrationWords;
     assert.ok(offset<=words.length);
     const narration=words.slice(start,offset).join(" ");
     // Original production admission is one literal intersecting term.
     // Compare count on ALL 100 rows before applying the stricter advice.
     const sceneTerms=new Set(directionMetadataTerms(narration));
     const candidates=catalog.filter(c=>c.terms.some(term=>sceneTerms.has(term)));
     assert.equal(candidates.length,scene.candidateCount,`Candidate parity drift ${b.id}/${scene.sceneRef}`);
     parityRows++;
     if(scene.candidateCount>0)candidateRows++;
     const parsed=explicitDirectionSteps(narration);
     const decision=decideDirectionTreatment({scope,sourceIndex:index,totalRows:review.scenes.length,sceneRef:scene.sceneRef,narration,
       policy:b.contentPolicy,variant:0,actualLayout:scene.layout,explicitSteps:parsed,
       actualSteps:scene.layout==="steps"?parsed:undefined,candidateIds:candidates.map(c=>c.assetId)},candidates);
     if(scene.layout==="steps")stepsRows++;else statementRows++;
     slotMs+=scene.slotMs;estimateMs+=scene.estimatedSpeechMs;
     reasons[decision.reason]=(reasons[decision.reason]??0)+1;recommendations[decision.recommendation]++;
     return {sceneRef:scene.sceneRef,narrationWords:scene.narrationWords,narrationDigest:sha256Hex(narration),actualLayout:scene.layout,
       slotMs:scene.slotMs,estimatedSpeechMs:scene.estimatedSpeechMs,candidateCount:scene.candidateCount,...decision};
   });
   assert.equal(offset,words.length);assert.equal(rows.length,review.metrics.sceneCount);
   cases.push({id:b.id,category:b.category,split:"tuning",sourceDigest:original.sourceDigest,baselineProjectionDigest:original.projectionDigest,
     actualStatementRows:rows.filter(r=>r.actualLayout==="statement").length,actualStepsRows:rows.filter(r=>r.actualLayout==="steps").length,
     photoReviewRows:rows.filter(r=>r.recommendation==="review-photo").length,rows});
 }
 const {db}=await import("../src/lib/db");
 assert.equal(await db.groqDirectorGrant.count(),0,"Fresh current grant table is present and empty");
 assert.equal(await db.providerSpendRetention.count(),0,"Fresh current retention table is present and empty");
 fixtureAppRows={videos:await db.video.count(),jobs:await db.job.count(),usageRecords:await db.usageRecord.count(),spendReservations:await db.spendReservation.count(),mediaAssets:await db.mediaAsset.count()};
 assert.deepEqual(fixtureAppRows,{videos:0,jobs:0,usageRecords:0,spendReservations:0,mediaAssets:0});
 assert.equal(networkAttempts,0);
}finally{
 try{const {db}=await import("../src/lib/db");await db.$disconnect();}finally{
  globalThis.fetch=oldFetch;if(oldDb===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldDb;
  rmSync(scratch,{recursive:true,force:true});
 }
}
assert.equal(parityRows,100);assert.equal(candidateRows,53);assert.equal(statementRows,99);assert.equal(stepsRows,1);
assert.equal(slotMs,baseline.summary.totalSlotMs);assert.equal(estimateMs,baseline.summary.totalEstimatedSpeechMs);
assert.deepEqual(recommendations,{statement:77,"ordered-steps":1,"review-photo":22});
assert.deepEqual(reasons,{"two-or-more-meaningful-terms":22,"weak-overlap":25,"existing-literal-steps":1,"no-candidate":47,"lexical-negation":5});
assert.deepEqual(cases.map(c=>[c.id,c.photoReviewRows]),[["edu-01",4],["edu-02",2],["edu-03",0],["edu-04",2],["prm-01",2],["prm-02",2],["prm-03",0],["prm-04",2],["doc-01",1],["doc-02",3],["doc-03",0],["doc-04",4]]);
const sourceFiles=["scripts/lib/sl02e-visual-treatment.ts","scripts/test-sl02e-visual-treatment.mts","scripts/sl02e-tuning-projection.mts"].map(path=>({path,sha256:sha256HexBytes(readFileSync(join(root,path)))}));
const report={version:1,kind:"SL02E-tuning-only-treatment-advice",fixtureOnly:true,
 baseline:{path:baselinePath,sha256:baselineSha,receiptFingerprint,manifestFingerprint:expectedManifest},sourceFiles,
 evaluation:"Frozen source partition and candidate-count parity projection only. No production route re-execution. No semantic relevance, factual, rights, human/model, rendered or speech-quality judgment.",
 policy:"Preserve explicit existing ordered steps; otherwise sensitive, no candidate, lexical negation or weak overlap stay text. At least two distinct meaningful literal terms in one admitted synthetic candidate permit optional photo review, never image assignment.",
 humanEvaluation:"not-performed",modelEvaluation:"not-performed",heldOut:{preregistered:12,generated:0,scored:0},networkAttempts,modelCalls:0,fixtureAppRows,
 actualLayouts:{statement:statementRows,steps:stepsRows},recommendations,reasons,summary:{tuningCases:cases.length,sourceRows:parityRows,candidateCountParityRows:parityRows,candidateBearingRows:candidateRows,
  totalSlotMs:slotMs,totalEstimatedSpeechMs:estimateMs,actualLayoutChanges:0,assetAssignments:0,sourceChanges:0,timingChanges:0},cases};
const receipt={...report,receiptFingerprint:sha256Hex(canonicalStringify(report))};
const receiptText=JSON.stringify(receipt,null,2)+"\n";
const args=process.argv.slice(2);assert.ok(args.length===0||args.length===2&&args[0]==="--output","Usage: [--output new-receipt.json]");
// Keep the original receipt immutable. Current projection reports its actual
// source provenance; compare every historical byte only after exact reviewed
// script/schema ancestry is independently restored and verified above.
const historicalReport={...report,sourceFiles:sourceFiles.map(s=>s.path==="scripts/sl02e-tuning-projection.mts"?{...s,sha256:projectionLineage.originalSha256}:s)};
const historicalReceipt={...historicalReport,receiptFingerprint:sha256Hex(canonicalStringify(historicalReport))};
const frozenReceiptBytes=readFileSync(join(root,"docs/quality/sl02e/tuning-advisor-receipt.json"));
assert.equal(sha256HexBytes(frozenReceiptBytes),"4916ac6eae042c5e3840efe5642101832071da39f4c85ba4b94fa496a70c23a5","Frozen SL02E receipt bytes changed");
assert.equal(frozenReceiptBytes.toString("utf8"),JSON.stringify(historicalReceipt,null,2)+"\n","Committed SL02E projection does not reproduce under reviewed schema lineage");
console.log(JSON.stringify({kind:"SL02J-SL02E-reviewed-schema-compatibility",schemaLineage,projectionLineage,lockLineage,v8SourceLineage,currentReceiptFingerprint:receipt.receiptFingerprint,historicalReceiptFingerprint:historicalReceipt.receiptFingerprint,generatedSchemaDrift:"none",frozenProjectionBytesReproduced:true,networkAttempts,heldOutGenerated:0,heldOutScored:0}));
if(args.length===2)writeFileSync(resolve(root,args[1]),receiptText,{flag:"wx",mode:0o600});
console.log(JSON.stringify({kind:receipt.kind,receiptFingerprint:receipt.receiptFingerprint,summary:receipt.summary,actualLayouts:receipt.actualLayouts,recommendations,reasons,heldOut:receipt.heldOut,networkAttempts}));
