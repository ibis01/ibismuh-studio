import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewDraftSlides, reviewDraftEdits } from "../src/lib/ibismuh/authored-slide-draft-review";
import { duplicateSequenceRow, type AuthoredSequenceRow } from "../src/lib/ibismuh/authored-slide-sequence";

const asset = {assetId:"fixture",contentHash:"a".repeat(64),width:160,height:100,bytes:128,licenseLabel:"Creator owned",licenseUrl:null,sourcePageUrl:null,attributionText:"Fixture",previewUrl:"/api/media-assets/fixture?authored=1"};
const row = (key:number, patch:Partial<AuthoredSequenceRow>={}):AuthoredSequenceRow => ({
 key, layout:"statement", headline:`Title ${key}`, narration:"A single complete sentence.", durationMs:3000, source:"",
 steps:["One","Two"], bars:[{label:"A",value:"4"},{label:"B",value:"100"}], image:null,imageBusy:false,fit:"contain",...patch,
});
const fields=(r:ReturnType<typeof reviewDraftSlides>, index:number)=>r.rows[index].blockers.map(x=>x.field);

test("blank draft exposes title and exact actionable row fields; no false check for inactive fields",()=>{
 const rows=[row(1,{layout:"photo",headline:" "}),row(2,{layout:"steps",steps:["","Two"]}),row(3,{layout:"bars",bars:[{label:"",value:"0"},{label:"B",value:""}]})];
 const result=reviewDraftSlides("",rows,false);
 assert.equal(result.titleInvalid,true);assert.equal(result.blocked,true);assert.equal(result.clearRows,0);
 assert.deepEqual(fields(result,0),["headline","image"]);assert.deepEqual(fields(result,1),["step:0"]);assert.deepEqual(fields(result,2),["bar-label:0","bar-value:0","bar-value:1"]);
 const okay=reviewDraftSlides("Topic",[row(1,{narration:"",steps:[""],bars:[],source:"\n"}),row(2,{layout:"steps",image:null}),row(3,{layout:"photo",image:asset})],false);
 assert.equal(okay.blocked,false);assert.equal(okay.clearRows,3);
});
test("exact duration/count rules, integer slots and narration text control",()=>{
 const narrated=Array.from({length:8},(_,i)=>row(i+1,{durationMs:8000}));
 assert.equal(reviewDraftSlides("Topic",narrated,true).blocked,false);
 let result=reviewDraftSlides("Topic",narrated.slice(0,7),true);
 assert.equal(result.deckMessages.length,2);
 assert.match(result.deckMessages[0],/Add 1 slide/);assert.match(result.deckMessages[1],/Add 4s/);
 result=reviewDraftSlides("Topic",narrated.map((r,i)=>i===1?{...r,narration:"two\nlines",durationMs:8500}:r),true);
 assert.deepEqual(fields(result,1),["narration","duration"]);
 assert.equal(reviewDraftSlides("Topic",narrated.map(r=>({...r,durationMs:12000})),true).deckMessages.length,1);
 result=reviewDraftSlides("Topic",[row(1,{durationMs:8000}),row(2,{durationMs:8000}),row(3,{durationMs:8000}),row(4,{durationMs:8000})],false);
 assert.match(result.deckMessages[0],/Reduce the deck by 2s/);
});
test("server-shaped decimal, 4% boundary, opener and image-operation refusal",()=>{
 const good=[row(1,{layout:"photo",image:asset}),row(2,{layout:"bars"}),row(3,{layout:"steps"})];
 assert.equal(reviewDraftSlides("Topic",good,false).blocked,false);
 const bad=[row(1,{layout:"steps",imageBusy:true}),row(2,{layout:"bars",bars:[{label:"A",value:"3.99"},{label:"B",value:"100"}]}),row(3,{layout:"bars",bars:[{label:"A",value:"1e100"},{label:"B",value:"100"}]})];
 const result=reviewDraftSlides("Topic",bad,false);
 assert.deepEqual(fields(result,0),["layout",null]);assert.deepEqual(fields(result,1),["bar-value:0"]);assert.equal(result.rows[1].blockers[0].code,"bar-ratio");assert.deepEqual(fields(result,2),["bar-value:0"]);
 assert.equal(reviewDraftSlides("Topic",[row(1,{headline:"a".repeat(81)}),...good.slice(1)],false).blocked,true);
});
test("adjacent same design and normalized headline is reminder only; no scoring or approval claim",()=>{
 const source=[row(1,{headline:"Shared   headline"}),row(2,{headline:" shared headline "}),row(3,{headline:"Shared headline",layout:"steps"})];
 const before=JSON.stringify(source), result=reviewDraftSlides("Topic",source,false);
 assert.equal(result.blocked,false);assert.equal(result.reminderRows,1);assert.equal(result.rows[1].reminder?.code,"repeat");
 assert.equal(result.rows[2].reminder,null);assert.equal(JSON.stringify(source),before);
 assert.equal("approved" in result,false);
});
test("copy, reorder, correction and removal recompute by current stable key rather than persistent approval",()=>{
 const original=[row(1),row(2),row(3)],copy=duplicateSequenceRow(original,2,7,false);
 assert.ok(copy);assert.deepEqual(reviewDraftSlides("Topic",copy,false).rows.map(r=>[r.key,!!r.reminder]),[[1,false],[2,false],[7,true],[3,false]]);
 const invalid=copy.map(r=>r.key===7?{...r,headline:""}:r);
 const moved=[invalid[0],invalid[2],invalid[1],invalid[3]];
 assert.deepEqual(reviewDraftSlides("Topic",moved,false).rows.map(r=>[r.key,r.blockers.length]),[[1,0],[7,1],[2,0],[3,0]]);
 assert.equal(reviewDraftSlides("Topic",moved.filter(r=>r.key!==7),false).blocked,false);
 assert.equal(reviewDraftSlides("Topic",original,false).blocked,false);
});

const narratedRows = () => Array.from({length:8},(_,i)=>row(i+1,{durationMs:8000,narration:`Source sentence ${i+1}.`}));
test("post-edit critique preserves objective blockers, treats exact repeat as optional style, and never mutates",()=>{
 const base=narratedRows(), changed=base.map((r,i)=>i===1?{...r,headline:base[0].headline}:i===3?{...r,durationMs:5000}:r);
 const before=JSON.stringify({base,changed});
 const report=reviewDraftEdits("Topic",changed,true,"draft-2",{revision:"draft-1",rows:base});
 assert.equal(report.blocked,true);
 assert.ok(report.findings.some(f=>f.sceneKey===4&&f.field==="duration"&&f.severity==="BLOCK"));
 assert.ok(report.findings.some(f=>f.sceneKey===2&&f.evidence==="exact-repeat"&&f.severity==="STYLE"));
 assert.equal(report.findings.some(f=>f.severity==="WARNING"),false);
 assert.equal(JSON.stringify({base,changed}),before);
 assert.equal(report.revision,"draft-2");assert.equal(report.baselineRevision,"draft-1");
 assert.equal(report.measuredNarrationFit,"unverified");assert.equal(report.assetRights,"unverified");assert.equal(report.semanticAccuracy,"unverified");
});
test("post-edit critique identifies literal source changes without calling them factual errors or blocking deliberate edits",()=>{
 const base=narratedRows(), changed=base.map((r,i)=>i===2?{...r,narration:"Source sentence 3, corrected."}:r);
 const report=reviewDraftEdits("Topic",changed,true,"new",{revision:"old",rows:base});
 assert.equal(report.blocked,false);
 const warnings=report.findings.filter(f=>f.severity==="WARNING");
 assert.equal(warnings.length,1);assert.equal(warnings[0].sceneKey,3);
 assert.deepEqual(warnings[0].comparison,{before:base[2].narration,after:changed[2].narration});
 assert.equal(reviewDraftEdits("Topic",base,true,"newer",{revision:"old",rows:base}).findings.length,0);
});
test("post-edit critique recomputes order, removed content, and stable row keys without warning on exact redistribution",()=>{
 const base=narratedRows(), snapshot={revision:"old",rows:base};
 const reordered=[base[1],base[0],...base.slice(2)];
 const order=reviewDraftEdits("Topic",reordered,true,"moved",snapshot);
 assert.equal(order.blocked,false);assert.ok(order.findings.some(f=>f.code==="source-order-changed"&&f.severity==="WARNING"));
 const removed=reviewDraftEdits("Topic",base.slice(1),true,"removed",snapshot);
 assert.ok(removed.findings.some(f=>f.code==="source-slide-removed"&&f.sceneKey===null));
 const redistributed=[{...base[0],narration:"Source sentence"},{...base[1],narration:"1. "+base[1].narration},...base.slice(2)];
 assert.equal(reviewDraftEdits("Topic",redistributed,true,"redistributed",snapshot).findings.some(f=>f.severity==="WARNING"),false);
 assert.equal(reviewDraftEdits("Topic",[...base.slice(0,3),{...base[3],narration:"  Source  sentence 4. "},...base.slice(4)],true,"whitespace",snapshot).findings.some(f=>f.severity==="WARNING"),false);
});
test("post-edit critique does not infer rights, narration measurements, or source from silent/absent/ambiguous snapshots",()=>{
 const base=narratedRows();
 for(const snapshot of [undefined,{revision:"old",rows:[base[0],base[0]]},{revision:"",rows:base}]){
   const report=reviewDraftEdits("Topic",base,true,"current",snapshot);
   assert.equal(report.sourceCompared,false);assert.equal(report.baselineRevision,null);
   assert.equal(report.blocked,false);assert.equal(report.findings.length,0);
 }
 const silent=reviewDraftEdits("Topic",[row(1),row(2),row(3)],false,"silent",{revision:"old",rows:base});
 assert.equal(silent.sourceCompared,false);assert.equal(silent.blocked,false);
 assert.throws(()=>reviewDraftEdits("Topic",base,true,""));
 assert.throws(()=>reviewDraftEdits("Topic",[base[0],base[0]],true,"ambiguous"));
});
