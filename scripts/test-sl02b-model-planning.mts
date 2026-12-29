// Hermetic model reply fixtures; no provider, media, DB or network.
import assert from "node:assert/strict";
import {buildModelPlanningRequest,validateModelPlanningResult} from "../src/lib/ibismuh/authored-slide-model-planning";
import type {AuthoredSlideDirectionDraft,AuthoredSlideDirectionRow} from "../src/lib/ibismuh/authored-slide-direction-contract";
import type {ModelPlanningReplyRow} from "../src/lib/ibismuh/authored-slide-model-contract";
const narratives=[
 "A fictional bridge design opens by explaining a steel structure and the route across it.",
 "The imagined model has 12 supports, with a 3.5 metre span marked on paper.",
 "First inspect the drawing; next mark the supports; finally review the route.",
 "The fictional lesson uses diagrams to compare different shapes of supports in a model.",
 "A viewer studies the marked path and notes how the drawn support aligns with it.",
 "The instructor discusses the role of an imaginary wooden model in the classroom explanation.",
 "A final illustration depicts a scale model next to a ruler with no measurements claimed.",
 "The supplied story concludes by encouraging the audience to check the original diagram."
];
const rows:AuthoredSlideDirectionRow[]=narratives.map((narration,i)=>({
 sceneRef:"s"+(i+1),role:i===0?"opening":i===7?"closing":"development",objective:"Explain the supplied source.",headline:narration.split(" ").slice(0,3).join(" "),
 layout:i===2?"steps":"statement",...(i===2?{steps:narration.split("; ")}:{}),durationMs:8000,narration,
 visualBrief:"Review the source.",candidates:[],timing:"estimated",estimatedSpeechMs:6500,motionSuggestion:"Restrained reveal.",variant:0
}));
const base:AuthoredSlideDirectionDraft={version:1,method:"rule-based",topic:"Fictional bridge",script:narratives.join(" "),aspect:"16:9",audience:"Students",purpose:"Explain the fictional model",contentPolicy:"standard",draftFingerprint:"a".repeat(64),catalogFingerprint:"b".repeat(64),rows,musicSuggestion:"off",warnings:[]};
const identity={provider:"ollama",model:"fixture-model",modelDigest:"f".repeat(64),execution:"hermetic-mock"} as const;
function reply(r:AuthoredSlideDirectionRow):ModelPlanningReplyRow{
 return {sceneRef:r.sceneRef,headline:r.headline,evidenceQuote:r.narration,arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",objective:"Help students follow the source.",visualBrief:"Show a restrained source text card.",motionSuggestion:"Use restrained text reveal.",pacingRationale:"Allow time for the supplied explanation.",musicRationale:"Keep music off during source review.",visualTreatment:r.layout==="steps"?"ordered-steps":"text",candidateAssetIds:[]};
}
const request=buildModelPlanningRequest(base),response={rows:rows.map(reply)};
assert.equal(request.input.rows.map(r=>r.narration).join(" "),base.script);
assert.equal(request.input.rows.reduce((n,r)=>n+r.durationMs,0),64000);
const draft=validateModelPlanningResult(base,request,JSON.stringify(response),identity);
assert.equal(draft.reviewStatus,"unreviewed");
assert.equal(draft.musicSuggestion,"off");
assert.equal(draft.rows.map(r=>r.narration).join(" "),base.script);
assert.deepEqual(draft.rows.map(r=>r.durationMs),rows.map(r=>r.durationMs));
assert.deepEqual(draft.rows.map(r=>r.steps),rows.map(r=>r.steps));
assert.equal(draft.provenance.provider,identity.provider);
assert.equal(draft.provenance.model,identity.model);
assert.equal(draft.provenance.execution,"hermetic-mock");
// Pure boundary is transport-neutral. No adapter call, endpoint or external dispatch.
const otherAdapter=validateModelPlanningResult(base,request,response,{...identity,provider:"future-qualified-fixture"});
assert.equal(otherAdapter.provenance.provider,"future-qualified-fixture");
assert.throws(()=>validateModelPlanningResult(base,request,response,{...identity,provider:"https://invalid.example"}),/provider identifier/);
assert.match(draft.provenance.resultFingerprint,/^[0-9a-f]{64}$/);
assert.deepEqual(validateModelPlanningResult(base,request,JSON.stringify(response),identity),draft);
const previous=structuredClone(draft),selected=buildModelPlanningRequest(base,{sceneRef:"s2",previous});
assert.equal(selected.input.rows.length,1);
assert.equal(selected.input.rows[0].previousDirection?.headline,previous.rows[1].headline);
assert.throws(()=>validateModelPlanningResult(base,selected,{rows:[reply(rows[1])]},identity,previous),/unchanged/);
const alternative=reply(rows[1]);alternative.headline="12 supports, with a 3.5 metre span";alternative.objective="Clarify the 12 supports.";alternative.arc="comparison";
const next=validateModelPlanningResult(base,selected,{rows:[alternative]},identity,previous);
assert.equal(next.rows[1].headline,alternative.headline);
assert.equal(next.rows[1].modelDirection.arc,"comparison");
assert.equal(next.rows[1].role,previous.rows[1].role);
assert.deepEqual(next.rows.filter((_,i)=>i!==1),previous.rows.filter((_,i)=>i!==1));
assert.equal(next.rows[1].provenance.requestFingerprint,selected.requestFingerprint);
assert.notEqual(next.draftFingerprint,previous.draftFingerprint);
assert.throws(()=>buildModelPlanningRequest(base,{sceneRef:"s2"}),/previous/);
const tampered=structuredClone(previous);tampered.rows[0].narration="Changed factual source.";
assert.throws(()=>buildModelPlanningRequest(base,{sceneRef:"s2",previous:tampered}),/immutable/);
let refused=0;
function bad(edit:(r:ModelPlanningReplyRow[])=>void,pattern:RegExp){
 const invalid=structuredClone(response);edit(invalid.rows);
 assert.throws(()=>validateModelPlanningResult(base,request,invalid,identity),pattern);refused++;
}
bad(r=>{r.reverse();},/identity/);
bad(r=>{r.pop();},/count/);
bad(r=>{r[1].headline="Invented fact";},/literal/);
bad(r=>{r[1].headline="2 supports,";},/literal/);
bad(r=>{r[1].evidenceQuote=rows[0].narration;},/literal/);
bad(r=>{r[1].objective="Claim 99 supports.";},/numerical/);
bad(r=>{r[1].visualBrief="Claim 3.50 metres.";},/numerical/);
bad(r=>{r[1].arc="orientation";},/arc/);
bad(r=>{r[1].visualTreatment="ordered-steps";},/ordered/);
bad(r=>{r[1].visualTreatment="review-photo";r[1].candidateAssetIds=["foreign-id"];},/unauthorized/);
bad(r=>{Object.assign(r[1],{narration:"new words"});},/keys/);
bad(r=>{Object.assign(r[1],{durationMs:9000});},/keys/);
bad(r=>{Object.assign(r[1],{steps:["invented steps"]});},/keys/);
bad(r=>{r[1].visualBrief="x".repeat(301);},/invalid/);
assert.throws(()=>validateModelPlanningResult(base,{...request,requestFingerprint:"0".repeat(64)},response,identity),/binding/);
assert.throws(()=>validateModelPlanningResult(base,request,"not JSON",identity),/JSON/);
assert.throws(()=>validateModelPlanningResult(base,selected,response,identity,previous),/count/);
const sensitive={...base,contentPolicy:"sensitive" as const};
const sr=buildModelPlanningRequest(sensitive);
assert.throws(()=>validateModelPlanningResult(sensitive,sr,response,identity),/sensitive content must keep music off/);
const sensitiveReply=structuredClone(response);
for(const row of sensitiveReply.rows)row.musicRationale="Keep music off for sensitive content.";
assert.equal(validateModelPlanningResult(sensitive,sr,sensitiveReply,identity).musicSuggestion,"off");
// Exact per-row catalog identity is advisory; do not return private URLs in
// model request and never attach the image to a scene.
const withCandidate=structuredClone(base);
withCandidate.rows[1].candidates=[{asset:{assetId:"fictional-approved",contentHash:"c".repeat(64),width:97,height:53,bytes:320,licenseLabel:"CC0-1.0",licenseUrl:null,sourcePageUrl:null,attributionText:"Fictional fixture",previewUrl:"/private/fictional"},matchReason:"Catalog metadata overlaps supports."}];
const cr=buildModelPlanningRequest(withCandidate),creative=structuredClone(response);
creative.rows[1].visualTreatment="review-photo";creative.rows[1].candidateAssetIds=["fictional-approved"];
assert.equal(JSON.stringify(cr).includes("/private/fictional"),false);
const candidateDraft=validateModelPlanningResult(withCandidate,cr,creative,identity);
assert.deepEqual(candidateDraft.rows[1].modelDirection.candidateAssetIds,["fictional-approved"]);
assert.equal("image" in candidateDraft.rows[1],false);
assert.deepEqual(candidateDraft.rows[1].candidates,withCandidate.rows[1].candidates);
creative.rows[1].candidateAssetIds=["fictional-approved","fictional-approved"];
assert.throws(()=>validateModelPlanningResult(withCandidate,cr,creative,identity),/duplicate/);
assert.throws(()=>buildModelPlanningRequest({...withCandidate,contentPolicy:"sensitive"}),/sensitive/);
assert.throws(()=>validateModelPlanningResult(base,request,response,{...identity,modelDigest:"not-a-digest"}),/digest/);
assert.throws(()=>validateModelPlanningResult(base,request," ".repeat(40001),identity),/large/);
const savedFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error("Network prohibited");};
try{validateModelPlanningResult(base,request,response,identity);assert.equal(calls,0);}finally{globalThis.fetch=savedFetch;}
console.log(JSON.stringify({ok:true,fixtureOnly:true,sourceWords:base.script.split(" ").length,scenes:rows.length,estimatedMs:64000,refused,peerRowsByteIdentical:7,networkCalls:calls,requestFingerprint:request.requestFingerprint}));

// Deadline/diagnostic seam: short virtual workload, no provider dispatch.
// The production caller can only select the two fixed operator profiles.
const {modelDeadlineProfile,ModelDirectionFailure,safeModelFailure,runWithinModelDeadline}=await import("../src/lib/ibismuh/authored-slide-model-diagnostics");
assert.equal(modelDeadlineProfile(undefined),120000);assert.equal(modelDeadlineProfile("standard"),120000);
assert.equal(modelDeadlineProfile("cpu-extended"),300000);
for(const value of ["301000","unbounded","300","CPU-extended"])assert.equal(modelDeadlineProfile(value),null);
assert.equal(safeModelFailure(new ModelDirectionFailure("http-refusal",500).message).httpStatus,500);
assert.equal(safeModelFailure("SL02B_FAILURE:http-refusal:500 SECRET").code,"unknown");
assert.ok(!safeModelFailure("private source or credential").message.includes("private"));
let late=false,signalAborted=false,started=0;
await assert.rejects(runWithinModelDeadline(20,new AbortController().signal,async signal=>{
 started++;signal.addEventListener("abort",()=>{signalAborted=true;},{once:true});
 await new Promise(resolve=>setTimeout(resolve,80));late=true;return "late";
}),e=>e instanceof ModelDirectionFailure&&e.code==="deadline");
assert.equal(started,1);assert.equal(signalAborted,true);
await new Promise(resolve=>setTimeout(resolve,90));assert.equal(late,true);
const parent=new AbortController(),reason=Error("fixture cancellation");
const cancelled=runWithinModelDeadline(1000,parent.signal,async()=>new Promise<string>(()=>{}));parent.abort(reason);
await assert.rejects(cancelled,e=>e===reason);
assert.equal(await runWithinModelDeadline(100,new AbortController().signal,async()=>42),42);
await assert.rejects(runWithinModelDeadline(300001,new AbortController().signal,async()=>42),ModelDirectionFailure);
console.log("SL02B local deadline and redacted diagnostics PASS — fixed profiles, deadline abort, non-cooperative late result refused, parent cancellation preserved; zero network.");
