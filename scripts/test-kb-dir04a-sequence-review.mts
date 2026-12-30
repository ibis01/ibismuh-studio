import assert from "node:assert/strict";
import { storyCaptionWindows } from "../src/lib/ibismuh/kenburns-quality";
import { inspectStorySequence, type SequenceScene } from "../src/lib/ibismuh/kb-story-sequence-review";
const hash="a".repeat(64),different="b".repeat(64);
const scenes:SequenceScene[]=Array.from({length:8},(_,i)=>({
  sceneRef:"s"+i,narration:"A clear short caption.",startMs:i*4000,endMs:(i+1)*4000,
  cues:[{text:"A clear short caption.",startMs:i*4000,endMs:(i+1)*4000,timingSource:"sentence-timestamps/proportional-words"}],
  selectedChecksum:i===1||i===2?hash:different
}));
// Dense cue is still two <=42-character lines. The short cue is independent.
scenes[1].narration="These synthetic words make a dense cue. Another line follows in the same cue.";
const legacy=storyCaptionWindows(scenes[1].narration,4000,5000);
assert.equal(legacy.length,1);
assert(legacy[0].text.split("\n").every(line=>line.length<=42));
scenes[1].cues=legacy.map(c=>({...c,timingSource:"sentence-timestamps/proportional-words"}));
console.log("Existing two-line caption rule admits 77 characters in a one-second window; new advisory reports density.");
scenes[3].narration="Short.";
scenes[3].cues=[{text:"Short.",startMs:12000,endMs:12500,timingSource:"sentence-timestamps/proportional-words"}];
scenes[0].selectedChecksum=null;scenes[3].selectedChecksum=null;scenes[4].selectedChecksum=null;scenes[5].selectedChecksum=null;scenes[6].selectedChecksum=null;scenes[7].selectedChecksum=null;
const snapshot=JSON.stringify(scenes);
const review=inspectStorySequence(scenes,true);
assert.equal(review.captionScenesChecked,8);
assert.equal(review.selectedScenesChecked,2);
assert.equal(review.captionCuesChecked,8);
assert.deepEqual(review.flags.map(f=>[f.kind,f.sceneRef]),[["dense-caption","s1"],["adjacent-source-reuse","s2"],["short-caption","s3"]]);
assert.equal(review.flags[0].kind==="dense-caption"&&review.flags[0].charactersPerSecond,77);
assert.equal(JSON.stringify(scenes),snapshot);
const estimated=inspectStorySequence(scenes,false);
assert.equal(estimated.captionScenesChecked,0);
assert.deepEqual(estimated.flags.map(f=>f.kind),["adjacent-source-reuse"]);
const corrupt=structuredClone(scenes);corrupt[0].cues[0].text="wrong";
assert.equal(inspectStorySequence(corrupt,true).captionScenesChecked,7);
const bad=structuredClone(scenes);bad[0].cues[0].endMs=0;
assert.equal(inspectStorySequence(bad,true).captionScenesChecked,7);
const overlap=structuredClone(scenes);overlap[0].cues=[{text:"A clear",startMs:0,endMs:2000,timingSource:"word-timestamps"},{text:"short caption.",startMs:1000,endMs:4000,timingSource:"word-timestamps"}];
assert.equal(inspectStorySequence(overlap,true).captionScenesChecked,7);
const noMatch=structuredClone(scenes);noMatch[2].selectedChecksum="not-a-hash";
assert.equal(inspectStorySequence(noMatch,true).flags.filter(f=>f.kind==="adjacent-source-reuse").length,0);
const duplicated=structuredClone(scenes);duplicated[1].sceneRef=duplicated[0].sceneRef;
assert.throws(()=>inspectStorySequence(duplicated,true),/unique/);
const long=Array.from({length:65},(_,i)=>({...scenes[0],sceneRef:"x"+i}));
assert.throws(()=>inspectStorySequence(long,true),/bounded/);
console.log("KB-DIR04A read-only sequence checks, exact text, timing provenance, refusal and immutable input PASS");
