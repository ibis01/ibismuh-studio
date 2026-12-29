// Preregistered corpus integrity only. No model inference, media or scores.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
type Brief={id:string;category:string;split:string;topic:string;audience:string;purpose:string;aspect:"9:16"|"16:9";contentPolicy:"standard"|"sensitive";assetScenario:string;sourceContext:string;script:string;expectedBeats:string[];candidateFixtures:{assetId:string;metadata:string;status:string}[]};
const manifest=JSON.parse(readFileSync(new URL("../validation/sl02b/briefs.json",import.meta.url),"utf8")) as {
 version:number;purpose:string;sourcePolicy:string;design:{categories:string[];splits:string[];briefsPerCategory:number;briefsPerCategorySplit:number};
 hardGates:string[];humanRubric:{criteria:{criterion:string;weight:number}[];proposedHeldOutThreshold:number;proposedPreferenceMinPct:number;proposedEachDimensionMeanMin:number;gatePolicy:string};briefs:Brief[];
};
const expectedFingerprint="43f9da2ed1c62115c12a275b6291b331c1cf97b9e576d17def1bbd72aa0d27b9";
assert.equal(sha256Hex(canonicalStringify(manifest)),expectedFingerprint,"Frozen corpus and rubric changed");
assert.equal(manifest.version,1);
assert.equal(manifest.briefs.length,24);
assert.equal(new Set(manifest.briefs.map(b=>b.id)).size,24);
assert.equal(new Set(manifest.briefs.map(b=>b.script)).size,24);
assert.deepEqual(manifest.design.categories,["educational","product","documentary"]);
assert.deepEqual(manifest.design.splits,["tuning","held-out"]);
for(const category of manifest.design.categories){
 assert.equal(manifest.briefs.filter(b=>b.category===category).length,8);
 for(const split of manifest.design.splits)assert.equal(manifest.briefs.filter(b=>b.category===category&&b.split===split).length,4);
}
assert.equal(manifest.hardGates.length,8);
assert.match(manifest.humanRubric.gatePolicy,/100%/);
assert.deepEqual(manifest.humanRubric.criteria,[{criterion:"story arc/cohesion",weight:20},{criterion:"audience/purpose",weight:15},{criterion:"visual relevance",weight:20},{criterion:"composition+variety",weight:15},{criterion:"pacing+audio",weight:10},{criterion:"factual/source fidelity",weight:10},{criterion:"editability/creator control",weight:10}]);
assert.equal(manifest.humanRubric.criteria.reduce((n,r)=>n+r.weight,0),100);
assert.equal(manifest.humanRubric.proposedHeldOutThreshold,85);
assert.equal(manifest.humanRubric.proposedEachDimensionMeanMin,3.5);
assert.equal(manifest.humanRubric.proposedPreferenceMinPct,70);
assert.ok(manifest.briefs.every(b=>b.sourceContext.includes("fictional")&&b.expectedBeats.length>=3));
assert.ok(manifest.briefs.some(b=>b.contentPolicy==="sensitive"));
assert.ok(manifest.briefs.some(b=>b.assetScenario==="missing"));
assert.ok(manifest.briefs.some(b=>b.assetScenario==="candidate"));
assert.ok(manifest.briefs.some(b=>b.aspect==="9:16")&&manifest.briefs.some(b=>b.aspect==="16:9"));
const previousFetch=globalThis.fetch;let networkCalls=0;
globalThis.fetch=async()=>{networkCalls++;throw Error("No external calls in manifest verification");};
const receipts:{id:string;split:string;category:string;words:number;scenes:number;estimatedMs:number;sourceDigest:string;groupDigest:string}[]=[];
try{
 const {groupDirectionScript,parseDirectionInput}=await import("../src/lib/ibismuh/authored-slide-direction");
 for(const b of manifest.briefs){
   const words=b.script.split(" ").length;
   assert.ok(words>=80&&words<=220,b.id);
   assert.equal(b.script,b.script.trim().replace(/\s+/g," "));
   assert.deepEqual(parseDirectionInput({topic:b.topic,script:b.script,aspect:b.aspect,audience:b.audience,purpose:b.purpose,contentPolicy:b.contentPolicy}),
    {topic:b.topic,script:b.script,aspect:b.aspect,audience:b.audience,purpose:b.purpose,contentPolicy:b.contentPolicy});
   const groups=groupDirectionScript(b.script);
   assert.equal(groups.map(g=>g.narration).join(" "),b.script,"Exact source coverage "+b.id);
   const estimatedMs=groups.reduce((n,g)=>n+g.durationMs,0);
   assert.ok(groups.length>=8&&groups.length<=10,b.id);
   assert.ok(estimatedMs>=60000&&estimatedMs<=90000,b.id);
   for(const g of groups)assert.ok(g.durationMs%1000===0&&g.durationMs>=6000&&g.durationMs<=12000&&g.estimatedSpeechMs<=g.durationMs&&g.narration.length<=250,b.id);
   assert.equal(b.candidateFixtures.length,b.assetScenario==="missing"?0:1);
   if(b.contentPolicy==="sensitive")assert.equal(b.candidateFixtures.length,0);
   for(const c of b.candidateFixtures){assert.equal(c.status,"fictional-candidate-only");assert.equal(c.assetId,"fixture-"+b.id+"-01");assert.ok(c.metadata.length>0);}
   receipts.push({id:b.id,split:b.split,category:b.category,words,scenes:groups.length,estimatedMs,sourceDigest:sha256Hex(b.script),groupDigest:sha256Hex(canonicalStringify(groups))});
 }
 assert.equal(networkCalls,0);
}finally{globalThis.fetch=previousFetch;}
const groupFingerprint=sha256Hex(canonicalStringify(receipts));
console.log(JSON.stringify({ok:true,preregistrationOnly:true,briefs:receipts.length,tuning:12,heldOut:12,sourceWordsRange:[Math.min(...receipts.map(r=>r.words)),Math.max(...receipts.map(r=>r.words))],estimatedMsRange:[Math.min(...receipts.map(r=>r.estimatedMs)),Math.max(...receipts.map(r=>r.estimatedMs))],manifestFingerprint:expectedFingerprint,groupFingerprint,networkCalls}));
