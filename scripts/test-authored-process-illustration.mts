import assert from "node:assert/strict";
import sharp from "sharp";
import {suggestProcessIllustration,processIllustrationSignal,PROCESS_ILLUSTRATION_SIZE} from "../src/lib/ibismuh/authored-process-illustration";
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
