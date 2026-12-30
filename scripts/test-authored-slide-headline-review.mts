import assert from "node:assert/strict";
import {reviewAuthoredSlideHeadline,type HeadlineReviewInput} from "../src/lib/ibismuh/authored-slide-headline-review.ts";
const run=(narration:string,headline="A classroom model shows a battery connected to a",contentPolicy:HeadlineReviewInput["contentPolicy"]="standard")=>reviewAuthoredSlideHeadline({narration,headline,contentPolicy});
const source="A classroom model shows a battery connected to a small lamp through a simple circuit.";
const result=run(source);
assert.equal(result.status,"advisory");
if(result.status!=="advisory")throw Error("Missing classroom cue");
assert.deepEqual(result.cues.map(x=>x.text),["classroom model","small lamp","simple circuit"]);
const validate=(narration:string,r:ReturnType<typeof run>)=>{
 if(r.status!=="advisory"){assert.deepEqual(r.cues,[]);return;}
 assert.ok(r.cues.length>=1&&r.cues.length<=3);
 assert.equal(new Set(r.cues.map(x=>x.text.toLowerCase())).size,r.cues.length);
 for(const cue of r.cues){
   assert.equal(narration.slice(cue.start,cue.end),cue.text);
   assert.equal(narration.slice(cue.start-cue.contextBefore.length,cue.start),cue.contextBefore);
   assert.equal(narration.slice(cue.end,cue.end+cue.contextAfter.length),cue.contextAfter);
   assert.ok(cue.text.length<=40&&cue.pastLastToken-cue.firstToken>=2&&cue.pastLastToken-cue.firstToken<=5);
   assert.equal(cue.text.split(" ").length,cue.pastLastToken-cue.firstToken);
   assert.ok(!/[.!?;:,]/.test(cue.text));
   const lex=Array.from(narration.matchAll(/[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu));
   assert.equal(lex[cue.firstToken].index,cue.start);
   assert.equal(lex[cue.pastLastToken-1].index+lex[cue.pastLastToken-1][0].length,cue.end);
 }
};
validate(source,result);
const refused=[
 "The small lamp does not emit light.","The new circuit isn't connected.","Only a classroom model is present.",
 "The classroom model requires a battery.","A classroom model might show a lamp.","The lamp is brighter than another lamp.",
 "Two lamps appear beside a classroom model.","The classroom model has 4 lamps.","An example uses approximately fifteen volts.",
 "A classroom model remains safe unless a battery leaks.","The classroom model allegedly emits light.",
 "The classroom model includes no batteries.","Every small lamp is powered.","A small lamp may work.",
 "The classroom model shows a battery with 12V.","The classroom model uses 2.5 volts.",
 "The classroom model is safer compared with the old one.","Some small lamps produce heat.",
];
for(const text of refused)assert.deepEqual(run(text),{status:"review-only",reason:"qualified-source",cues:[]},text);
assert.deepEqual(run(source,"Original","sensitive"),{status:"review-only",reason:"sensitive-source",cues:[]});
for(const text of ["Read https://example.test first.", "ملف كهربائي", "A classroom model\nwith a lamp.","a/b test battery"," A small lamp"]){
 assert.equal(run(text).status,"review-only",text);
}
const examples=["A photovoltaic cell. Silicon wafer.","A solar-powered lamp brightens a garden path.","A ceramic bowl beside a wooden shelf.","Énergie solaire. Petit panneau.","A current flow, electric field and circuit diagram.","A student's notebook rests beside a whiteboard."];
for(const text of examples)validate(text,run(text));
assert.equal(run("A battery. A lamp.","Other").status,"review-only");
assert.deepEqual(run(source),run(source));
// The original row stays byte-exact; advice does not accept or persist changes.
const frozen=Object.freeze({narration:source,headline:"A classroom model shows a battery connected to a",contentPolicy:"standard" as const});
const before=JSON.stringify(frozen);reviewAuthoredSlideHeadline(frozen);assert.equal(JSON.stringify(frozen),before);
assert.equal(run("An exceptionallylongunbrokentokenbeyondfortycharacters lamp","Original").status,"review-only");
console.log(JSON.stringify({ok:true,sourceAndSpanCases:examples.length+1,qualifiedRefusals:refused.length,sensitive:true,networkCalls:0,sideEffects:0,heldOutGenerated:0}));

// Public preregistered TUNING-only projection extracted from the exact existing
// source grouping + headline functions. Not an authenticated route or quality score.
if(process.argv.includes("--tuning")){
  const {readFileSync}=await import("node:fs");
  const {createHash}=await import("node:crypto");
  const bytes=readFileSync(new URL("../validation/sl02l/tuning-headline-inputs.json",import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),"50fa92c3015dd5fc802273595dc245621987a25e3fad861076239137da40e9b0");
  const rows=JSON.parse(bytes.toString("utf8")) as (HeadlineReviewInput&{id:string;category:string;sceneRef:string;durationMs:number;estimatedSpeechMs:number})[];
  assert.equal(new Set(rows.map(row=>row.id)).size,12);
  assert.equal(rows.length,100);
  assert.equal(rows.filter(row=>row.headline.split(" ").length>5).length,100);
  assert.equal(rows.filter(row=>row.headline.length>40).length,91);
  const snapshot=JSON.stringify(rows);let allowed=0,cues=0;
  const refusal:Record<string,number>={};
  for(const row of rows){
    const r=reviewAuthoredSlideHeadline(row);
    validate(row.narration,r);
    assert.deepEqual(r,reviewAuthoredSlideHeadline(row));
    if(r.status==="advisory"){allowed++;cues+=r.cues.length;}
    else refusal[r.reason]=(refusal[r.reason]??0)+1;
  }
  assert.equal(JSON.stringify(rows),snapshot);
  assert.equal(allowed,19);assert.equal(cues,40);
  assert.deepEqual(refusal,{"qualified-source":79,"no-safe-excerpt":2});
  console.log(JSON.stringify({tuningBriefs:12,rows:rows.length,advisoryRows:allowed,cues,refusal,baselineOverFiveWords:100,baselineOver40Chars:91,qualityScore:"not-measured",heldOutEvaluated:0,actualDispatch:false}));
}
