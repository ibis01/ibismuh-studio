import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateSequenceReason, duplicateSequenceRow, sequenceLimits, sequenceTiming, type AuthoredSequenceRow } from "../src/lib/ibismuh/authored-slide-sequence";
function must<T>(value:T|null):T { assert.ok(value);return value; }
const image = { assetId:"synthetic-image", contentHash:"a".repeat(64), width:600,height:400,bytes:128,licenseLabel:"Creator owned",licenseUrl:null,sourcePageUrl:null,attributionText:"Synthetic author",previewUrl:"/api/media-assets/synthetic-image?authored=1" };
const row = (key:number, durationMs=3000, layout:AuthoredSequenceRow["layout"]="statement"):AuthoredSequenceRow => ({key,durationMs,layout,headline:`Title ${key}`,narration:`Script ${key}`,source:"Creator values",steps:["One","Two"],bars:[{label:"A",value:"3"},{label:"B",value:"5"}],image:layout==="photo"||layout==="steps"?{...image}:null,imageBusy:false,fit:"cover"});
test("exact cumulative timeline and reorder projection",()=>{
 const a=[row(1,2000),row(7,4000),row(4,3000)];
 assert.deepEqual(sequenceTiming(a).entries.map(e=>[e.row.key,e.startMs,e.endMs]),[[1,0,2000],[7,2000,6000],[4,6000,9000]]);
 assert.deepEqual(sequenceTiming([a[0],a[2],a[1]]).entries.map(e=>[e.row.key,e.startMs,e.endMs]),[[1,0,2000],[4,2000,5000],[7,5000,9000]]);
});
test("duplicate inserts after original with distinct key and exact author content/asset reference",()=>{
 const a=[row(1),row(2,4000,"photo"),row(3,2000,"bars")],before=JSON.stringify(a);
 const b=must(duplicateSequenceRow(a,2,4,false));
 assert.deepEqual(b.map(r=>r.key),[1,2,4,3]);assert.equal(sequenceTiming(b).totalMs,13000);
 assert.deepEqual(b[2],{...a[1],key:4});
 assert.notEqual(b[2].image,a[1].image);assert.notEqual(b[2].steps,a[1].steps);assert.notEqual(b[2].bars,a[1].bars);assert.notEqual(b[2].bars[0],a[1].bars[0]);
 b[2].headline="Changed";b[2].steps[0]="Changed";b[2].bars[0].label="Changed";must(b[2].image).attributionText="Changed";
 assert.equal(JSON.stringify(a),before);
});
test("copy does not propagate arbitrary artifact/approval fields even from an unexpected object",()=>{
 const source={...row(1,8000,"photo"),generatedNarration:"private",approvedMix:true,renderArtifact:"private",image:{...image,approved:true,rightsFingerprint:"private"}};
 const b=must(duplicateSequenceRow([source,...Array.from({length:7},(_,i)=>row(i+2,8000))],1,9,true));
 assert.equal(b[1].narration,source.narration);
 assert.equal("generatedNarration" in b[1],false);assert.equal("approvedMix" in b[1],false);assert.equal("renderArtifact" in b[1],false);
 assert.equal("approved" in must(b[1].image),false);assert.equal("rightsFingerprint" in must(b[1].image),false);
});
test("silent caps: seven rows and 30s maximum inclusive",()=>{
 const ceiling=[row(1,8000),row(2,8000),row(3,6000)];
 assert.equal(sequenceTiming(must(duplicateSequenceRow(ceiling,1,4,false))).totalMs,30000);
 assert.match(must(duplicateSequenceReason([...ceiling,row(4,2000)],1,false)),/30s maximum/);
 assert.match(must(duplicateSequenceReason(Array.from({length:7},(_,i)=>row(i+1,2000)),1,false)),/Maximum 7/);
});
test("narrated caps: eight to ten rows, 60–90s budget; no accidental silent copy cap",()=>{
 assert.deepEqual(sequenceLimits(true),{minRows:8,maxRows:10,minMs:60000,maxMs:90000,minSlideMs:6000,maxSlideMs:12000});
 const a=Array.from({length:9},(_,i)=>row(i+1,9000));
 assert.equal(sequenceTiming(must(duplicateSequenceRow(a,1,10,true))).totalMs,90000);
 assert.match(must(duplicateSequenceReason([...a,row(10,6000)],1,true)),/Maximum 10/);
 assert.match(must(duplicateSequenceReason(a.map((r,i)=>i===0?{...r,durationMs:10000}:r),1,true)),/90s maximum/);
});
test("refuses busy operations, stale/missing keys, duplicate new key, invalid duration and photo without verified reference",()=>{
 const a=[row(1),row(2),row(3)];
 assert.equal(duplicateSequenceRow(a,4,5,false),null);
 assert.equal(duplicateSequenceRow(a,2,3,false),null);
 assert.equal(duplicateSequenceRow(a,2,4,false,true),null);
 assert.equal(duplicateSequenceRow([{...a[0],imageBusy:true},a[1],a[2]],2,4,false),null);
 assert.equal(duplicateSequenceRow([{...a[0],durationMs:3500},a[1],a[2]],2,4,false),null);
 assert.equal(duplicateSequenceRow([{...a[0],layout:"photo"},a[1],a[2]],1,4,false),null);
});
