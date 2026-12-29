import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewDraftSlides } from "../src/lib/ibismuh/authored-slide-draft-review";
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
