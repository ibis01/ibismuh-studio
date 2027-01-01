import assert from "node:assert/strict";
import sharp from "sharp";
import {suggestProcessIllustration,suggestSourceTopologyIllustration,processIllustrationSignal,PROCESS_ILLUSTRATION_SIZE} from "../src/lib/ibismuh/authored-process-illustration";
import {inspectPhotoSignalSource} from "../src/lib/ibismuh/authored-photo-signal";
const cooling="First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.";
const growth="First, a seed absorbs water. Next, a sprout emerges. Finally, the plant grows.";
for(const [source,expected] of [[cooling,["chip","plate","fan"]],[growth,["seed","sprout","plant"]]] as const){
 const diagram=suggestProcessIllustration(source,8000);assert.ok(diagram);
 assert.deepEqual(diagram.steps.map(x=>x.symbol),expected);
 const raster=await sharp(Buffer.from(diagram.svg)).png().toBuffer(),meta=await sharp(raster).metadata();
 assert.deepEqual({width:meta.width,height:meta.height},PROCESS_ILLUSTRATION_SIZE);
 for(const i of [0,1,2]){
  const signal=processIllustrationSignal(diagram,"a".repeat(64),i);assert.ok(signal);
  assert.equal(signal.sentenceIndex,i);assert.ok(inspectPhotoSignalSource(signal,"a".repeat(64),source).ok);
  assert.equal(inspectPhotoSignalSource(signal,"b".repeat(64),source).ok,false);
  assert.equal(inspectPhotoSignalSource(signal,"a".repeat(64),"First, something else happens. Next, something changes. Finally, it ends.").ok,false);
 }
 assert.equal(processIllustrationSignal(diagram,"a".repeat(64),3),null);
 assert.equal(processIllustrationSignal(diagram,"invalid",0),null);
 assert.equal(suggestProcessIllustration(source,5000),null);
 assert.equal(suggestProcessIllustration(source.replace("Next,","Also,"),8000),null);
}
for(const source of [
 "First, a chip is not hot. Next, the plate carries heat. Finally, the fan moves air.",
 "First, the chip and fan move. Next, the plate carries heat. Finally, the fan moves air.",
 "First, the unknown thing gets hot. Next, the plate carries heat. Finally, the fan moves air.",
 "First, the chip gets hot. Next, the chip cools. Finally, the fan moves air.",
 "First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air?",
])assert.equal(suggestProcessIllustration(source,8000),null);
const escaped=suggestProcessIllustration('First, the chip & heat. Next, the plate < hot. Finally, the fan moves air.',8000);assert.ok(escaped);assert.ok(escaped.svg.includes("&amp;")&&escaped.svg.includes("&lt;"));assert.ok(!escaped.svg.includes("< hot"));
console.log("PASS original three-step illustrations across cooling and plant growth; exact literal source, bounded geometry, safe escaped SVG, fail-closed ambiguity and focus binding.");

const cycle="First, ocean water evaporates. Next, vapor condenses into clouds. Then, rain falls on land. Finally, runoff reaches the ocean. The cycle repeats.";
const repair="First, open the repair ticket. Next, inspect the device. Finally, record the result.";
const publishing="First, write the brief. Next, draft the script. Then, review the source. Finally, approve the storyboard.";
const examples=[[cycle,"cycle",4],[repair,"sequence",3],[publishing,"sequence",4],["First, collect the evidence. Finally, verify the result.","sequence",2]] as const;
for(const [source,topology,count] of examples){
 const diagram=suggestSourceTopologyIllustration(source,10000);assert.ok(diagram);
 assert.equal(diagram.topology,topology);assert.equal(diagram.steps.length,count);
 assert.equal(diagram.svg.match(/data-relationship="explicit-order"/g)?.length,count-1);
 assert.equal(diagram.svg.match(/data-relationship="explicit-repeat"/g)?.length??0,topology==="cycle"?1:0);
 assert.deepEqual(suggestSourceTopologyIllustration(source,10000),diagram);
 const raster=await sharp(Buffer.from(diagram.svg)).png().toBuffer(),meta=await sharp(raster).metadata();assert.deepEqual([meta.width,meta.height],[1600,1000]);
 for(let i=0;i<diagram.steps.length;i++){
  const signal=processIllustrationSignal(diagram,"a".repeat(64),i);assert.ok(signal);assert.equal(signal.sentenceIndex,i);assert.ok(Array.from(signal.label).length<=10);
  assert.ok(inspectPhotoSignalSource(signal,"a".repeat(64),source).ok);assert.equal(inspectPhotoSignalSource(signal,"b".repeat(64),source).ok,false);
  const box=signal.region;assert.ok(box.x>=30&&box.y>=30&&box.x+box.width<=970&&box.y+box.height<=970);
  for(let j=0;j<i;j++){const other=diagram.steps[j].region;assert.ok(box.x+box.width<=other.x||other.x+other.width<=box.x||box.y+box.height<=other.y||other.y+other.height<=box.y);}
 }
 assert.equal(processIllustrationSignal(diagram,"a".repeat(64),count),null);
}
const water=suggestSourceTopologyIllustration(cycle,10000);assert.ok(water);assert.deepEqual(water.steps.map(x=>x.label),["ocean water evaporates","vapor condenses into clouds","rain falls on land","runoff reaches the ocean"]);
assert.equal(water.steps[1].focusLabel,"condenses");
assert.deepEqual(water.steps.map(s=>s.region.y),[120,120,584,584]);
assert.equal(water.svg.match(/data-route="right-gutter"/g)?.length,1);assert.equal(water.svg.match(/data-route="left-gutter"/g)?.length,1);
assert.equal(water.svg.match(/data-route="horizontal"/g)?.length,2);
assert.equal(suggestSourceTopologyIllustration(cycle.replace(" The cycle repeats.",""),10000)?.topology,"sequence");
for(const s of [cycle.replace("The cycle repeats.","The cycle might repeat."),cycle.replace("Next,","Also,"),cycle.replace("rain falls","rain does not fall"),"Ocean water evaporates. Vapor condenses into clouds.","First, water evaporates. Finally, water evaporates.","First, water evaporates. Finally, water condenses. The cycle repeats."])assert.equal(suggestSourceTopologyIllustration(s,10000),null);
assert.equal(suggestSourceTopologyIllustration(cycle,5000),null);
const genericEscaped=suggestSourceTopologyIllustration("First, read A & B. Next, compare X < Y. Finally, review the result.",8000);assert.ok(genericEscaped);assert.ok(genericEscaped.svg.includes("&amp;")&&genericEscaped.svg.includes("&lt;"));assert.ok(!genericEscaped.svg.includes("< Y"));
console.log("PASS reusable source-literal topology across water cycle, repair and publishing; explicit closure only, safe exact labels, non-overlapping regions and immutable source focus.");
