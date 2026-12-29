import assert from "node:assert/strict";
import {test} from "node:test";
import {inspectEditorialPlan,type EditorialSourceContract} from "../src/lib/ibismuh/authored-slide-editorial-review";
import type {AuthoredSlideDirectionRow} from "../src/lib/ibismuh/authored-slide-direction-contract";

// Unit-only deterministic contracts: the separate real route benchmark binds
// the existing production estimator/atomizer, never these fixture functions.
const sentence=(index:number)=>`A supplied fictional example presents scene ${index} with clear context.`;
const script=Array.from({length:8},(_,i)=>sentence(i+1)).join(" ");
const source={script,contentPolicy:"standard" as const};
const fixtureEstimate=(text:string)=>text.split(" ").length*380+400;
const contract:EditorialSourceContract={estimateSpeechMs:fixtureEstimate,atomize:s=>s.split(/(?<=\.) /).map(text=>({text})),allowedCandidateIds:new Set(["fixture-approved"])};
function rows():AuthoredSlideDirectionRow[]{
 return Array.from({length:8},(_,i)=>{
  const narration=sentence(i+1);
  return {sceneRef:"s"+(i+1),role:i===0?"opening":i===7?"closing":"development",headline:"A supplied fictional",narration,layout:"statement",
   durationMs:8000,estimatedSpeechMs:fixtureEstimate(narration),objective:"Fictional fixture",visualBrief:"Literal text card",motionSuggestion:"Review",timing:"estimated",variant:0,candidates:[]};
 });
}
const codes=(r:ReturnType<typeof inspectEditorialPlan>)=>r.status==="refused"?r.violations.map(v=>v.code):[];
test("literal source, exact role/clock, layout and repeat metrics, no human score or mutation",()=>{
 const plan=rows(),before=JSON.stringify(plan);
 const report=inspectEditorialPlan(source,plan,contract);
 assert.equal(report.status,"evaluated");
 if(report.status!=="evaluated")throw Error("fixture refused");
 assert.equal(report.metrics.sourceWords,80);
 assert.equal(report.metrics.sceneCount,8);assert.equal(report.metrics.literalHeadlineRows,8);
 assert.equal(report.metrics.uniqueNormalizedHeadlines,1);assert.equal(report.metrics.repeatedHeadlineRows,7);
 assert.equal(report.metrics.statementRows,8);assert.equal(report.metrics.longestSameLayoutRun,8);assert.equal(report.metrics.layoutChanges,0);
 assert.equal(report.metrics.knownAtomSeams,true);assert.equal(report.metrics.cutsInsideSourceAtoms,0);
 assert.equal(report.metrics.totalSlotMs,64000);assert.equal(report.metrics.totalEstimatedSpeechMs,33600);
 assert.deepEqual(report.metrics.estimatedSlackRangeMs,[3800,3800]);
 assert.equal(report.advisory.filter(a=>a.code==="layout-run").length,1);
 assert.equal(report.advisory.filter(a=>a.code==="repeated-headline").length,7);
 assert.equal(report.scenes[7].boundaryAfter,"end");
 assert.equal("humanScore" in report,false);assert.equal("approved" in report,false);
 assert.equal(JSON.stringify(plan),before);assert.deepEqual(inspectEditorialPlan(source,plan,contract),report);
});
test("tampered exact source and headline token boundary are refused without metrics",()=>{
 const plan=rows();plan[1].narration=plan[1].narration.replace("scene 2","scene 99");
 plan[2].headline="supplied fict"; // substring is not a complete source token
 const report=inspectEditorialPlan(source,plan,contract);
 assert.ok(codes(report).includes("source-coverage"));assert.ok(codes(report).includes("headline-literal"));
 assert.equal("metrics" in report,false);
});
test("wrong scene identity/role, forged estimate, slot, and total clock are refused",()=>{
 const plan=rows();plan[1].sceneRef="s1";plan[1].role="closing";
 plan[2].estimatedSpeechMs-=1;plan[3].durationMs=8500;plan[4].timing="measured" as "estimated";
 plan[5].durationMs=5000;
 const c=codes(inspectEditorialPlan(source,plan,contract));
 assert.ok(c.includes("scene-identity"));assert.ok(c.includes("estimate-clock"));assert.ok(c.includes("slot-clock"));
 const tooLong=rows().map(r=>({...r,durationMs:12000}));
 assert.ok(codes(inspectEditorialPlan(source,tooLong,contract)).includes("program-clock"));
});
test("whole-token numeric headline cannot turn scene 1 into 11; unsupported layout and step invention refuse",()=>{
 const plan=rows();plan[0].headline="scene 11";
 plan[1].layout="steps";plan[1].steps=["First invented action","then invented action"];
 const c=codes(inspectEditorialPlan(source,plan,contract));
 assert.ok(c.includes("headline-literal"));assert.ok(c.includes("step-source"));
});
test("unknown or duplicate candidate IDs and sensitive policy refuse, no rights claim from metadata",()=>{
 const plan=rows();
 const asset={assetId:"fixture-approved",contentHash:"a".repeat(64),width:100,height:50,bytes:1,licenseLabel:"synthetic",licenseUrl:null,sourcePageUrl:null,attributionText:"fictional",previewUrl:"/not-a-real-photo"};
 plan[1].candidates=[{asset,matchReason:"Synthetic metadata only"}];
 const good=inspectEditorialPlan(source,plan,contract);
 assert.equal(good.status,"evaluated");
 if(good.status==="evaluated"){assert.equal(good.metrics.candidateBearingRows,1);assert.equal(good.metrics.uniqueCandidateIds,1);}
 assert.ok(codes(inspectEditorialPlan({...source,contentPolicy:"sensitive"},plan,contract)).includes("candidate-identity"));
 plan[1].candidates.push(plan[1].candidates[0]);assert.ok(codes(inspectEditorialPlan(source,plan,contract)).includes("candidate-identity"));
 plan[1].candidates=[{asset:{...asset,assetId:"foreign"},matchReason:"Unknown"}];assert.ok(codes(inspectEditorialPlan(source,plan,contract)).includes("candidate-identity"));
});
test("exact atom cut and unknown atom seams stay distinct; no fabricated seam score",()=>{
 const plan=rows();
 // Shift the first token of scene 2 into scene 1 while retaining exact order.
 const w=plan[1].narration.split(" ");plan[0].narration+=" "+w.shift();plan[1].narration=w.join(" ");plan[1].headline="supplied fictional example";
 for(const row of plan)row.estimatedSpeechMs=fixtureEstimate(row.narration);
 const known=inspectEditorialPlan(source,plan,contract);
 assert.equal(known.status,"evaluated");
 if(known.status==="evaluated"){assert.equal(known.metrics.cutsInsideSourceAtoms,1);assert.equal(known.scenes[0].boundaryAfter,"inside-atom");}
 const unknown=inspectEditorialPlan(source,plan,{...contract,atomize:()=>[{text:"different data"}]});
 assert.equal(unknown.status,"evaluated");
 if(unknown.status==="evaluated"){assert.equal(unknown.metrics.knownAtomSeams,false);assert.equal(unknown.metrics.cutsInsideSourceAtoms,null);assert.equal(unknown.scenes[0].boundaryAfter,"unknown");assert.ok(unknown.advisory.some(a=>a.code==="unknown-source-seams"));}
});
