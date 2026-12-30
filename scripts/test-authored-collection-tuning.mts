import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {adviseCollection,type CollectionAdviceInput} from "../src/lib/ibismuh/authored-slide-collection-advice.ts";
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const fixture=new URL("./fixtures/sl02m/tuning-headline-inputs.json",import.meta.url);
const input=readFileSync(fixture,"utf8");assert.equal(sha(input),"50fa92c3015dd5fc802273595dc245621987a25e3fad861076239137da40e9b0");
const projectionText=readFileSync(new URL("./fixtures/sl02m/frozen-baseline-projection.json",import.meta.url),"utf8");assert.equal(sha(projectionText),"310a8ba12ea46b057f5f55564a6ea7da74b8d4edbba1aa59ccad968e946c6bb8");
const rows=JSON.parse(input),baseline=JSON.parse(projectionText);
assert.equal(rows.length,100);assert.equal(baseline.cases.length,12);assert.deepEqual(baseline.heldOut,{preregistered:12,generated:0,scored:0});
const standard:CollectionAdviceInput={narration:"",sourceIndex:1,totalRows:8,contentPolicy:"standard",actualLayout:"statement",variant:0,manualEdited:false,locked:false};
const positives=[
 ["edu-01/s6","The source diagram labels",["the battery","the switch","the lamp"],"using arrows that point to each component"],
 ["edu-03/s2","The collection contains",["a paper card","a wooden block","a metal spoon","a plastic lid"],null],
 ["prm-04/s2","The supplied concept has",["a rounded body","one clearly marked switch","a small carrying loop"],null],
 ["doc-02/s6","The inventory sheet in the reconstruction has separate spaces for",["the box label","the description","the date of recording"],null],
] as const;
const found:string[]=[];let steps=0,sourceParity=0;
for(const c of baseline.cases){
 assert.equal(c.split,"tuning");const group=rows.filter((r:{id:string})=>r.id===c.id);
 assert.equal(group.length,c.rows.length);assert.equal(sha(group.map((r:{narration:string})=>r.narration).join(" ")),c.sourceDigest);
 for(let ix=0;ix<group.length;ix++){
  const r=group[ix],s=c.rows[ix];assert.equal(r.sceneRef,s.sceneRef);assert.equal(r.narration.trim().split(/\s+/).length,s.narrationWords);assert.equal(r.durationMs,s.slotMs);assert.equal(r.estimatedSpeechMs,s.estimatedSpeechMs);sourceParity++;
  const request={...standard,narration:r.narration,sourceIndex:ix,totalRows:group.length,contentPolicy:r.contentPolicy,actualLayout:s.layout};const before=JSON.stringify(request);
  const advice=adviseCollection(request);assert.equal(JSON.stringify(request),before);
  if(s.layout==="steps")steps++;
  if(!advice)continue;
  const key=c.id+"/"+r.sceneRef;found.push(key);const expected=positives.find(x=>x[0]===key);assert.ok(expected);
  assert.equal(advice.heading.text,expected[1]);assert.deepEqual(advice.items.map(x=>x.text),expected[2]);assert.equal(advice.qualifier?.text??null,expected[3]);
  for(const span of [advice.heading,...advice.items,...(advice.qualifier?[advice.qualifier]:[])])assert.equal(r.narration.slice(span.start,span.end),span.text);
  assert.equal(advice.renderable,false);
 }
}
assert.equal(sourceParity,100);assert.deepEqual(found,positives.map(x=>x[0]));assert.equal(steps,1);
const negative=[
 "The creator has not specified brightness, battery life, water resistance or a safety rating.",
 "The collection contains a pen, a pencil or a marker.",
 "The first box contains drawings, the second contains",
 "The collection contains a pen, a pencil and a marker without ink.",
 "The collection contains a pen, a pencil and a marker. Next add a book.",
 "The collection contains a pen, a pencil and "+"a ".repeat(25)+"marker.",
 "First inspect the circuit; then close the switch; finally observe the lamp.",
 "The collection contains a pen, pencil and marker.",
 "The collection contains a pen, a pencil and a marker on the table.",
 "The collection contains a pen and a pencil, a marker.",
 "The collection contains a pen, a pen and a marker.",
 "The collection contains a pen, a pencil and a marker with a broken tip.",
];
for(const narration of negative)assert.equal(adviseCollection({...standard,narration}),null,narration);
const valid={...standard,narration:"The collection contains a pen, a pencil and a marker."};
assert.ok(adviseCollection(valid));
for(const patch of [{sourceIndex:0},{sourceIndex:8},{contentPolicy:"sensitive" as const},{actualLayout:"steps" as const},{actualLayout:"photo" as const},{manualEdited:true},{locked:true},{variant:1 as const},{totalRows:11}])assert.equal(adviseCollection({...valid,...patch}),null);
assert.equal(adviseCollection({...valid,narration:"The "+"x".repeat(80)+" has a pen, a pencil and a marker."}),null);
assert.equal(adviseCollection({...valid,manualEdited:undefined} as unknown as CollectionAdviceInput),null);
assert.equal(adviseCollection({...valid,locked:undefined} as unknown as CollectionAdviceInput),null);
console.log(JSON.stringify({status:"advisory-only",tuningCases:12,sourceRows:100,sourceClockParity:sourceParity,existingStatements:99,existingOrderedSteps:steps,optionalCollectionReviews:found,advisoryStatementFallback:100-steps-found.length,negativeSourceControls:negative.length,extraPolicyControls:12,exactSourceDigestCases:12,heldOutGenerated:0,heldOutScored:0,actualDeckChanges:0,providerCalls:0,media:0}));
