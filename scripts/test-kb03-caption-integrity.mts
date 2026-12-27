import assert from "node:assert/strict";
import { formatSrtCues } from "../src/lib/ibismuh/captions";
import { splitReadableCaptions } from "../src/lib/ibismuh/kenburns-quality";

const long = "Measured narration must preserve every word exactly once while captions remain readable and synchronized across adjacent scene windows.";
const chunks = splitReadableCaptions(long, 32);
assert.ok(chunks.length > 2);
assert.equal(chunks.map((c) => c.text.replace(/\n/g, " ")).join(" "), long);
for (const chunk of chunks) assert.ok(chunk.text.split("\n").length <= 2);

const longWord = "A supercalifragilisticexpialidocious word remains intact without truncation.";
const longWordSrt = formatSrtCues([{ start: 0, end: 4, text: longWord }]);
assert.ok(longWordSrt.includes("supercalifragilisticexpialidocious"));
assert.equal((longWordSrt.match(/supercalifragilisticexpialidocious/g) ?? []).length, 1);

const adjacent = formatSrtCues([
  { start: 0, end: 4, text: long },
  { start: 4, end: 7, text: "The next measured cue follows without overlap." },
]);
const windows = [...adjacent.matchAll(/\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/g)].map((m) => m[0]);
assert.ok(windows.length > 2);
const ms = (value: string) => { const [h, m, s] = value.split(":"); const [sec, milli] = s.split(","); return ((Number(h) * 3600 + Number(m) * 60 + Number(sec)) * 1000) + Number(milli); };
for (let i = 0; i + 1 < windows.length; i++) {
  const [, end] = windows[i].split(/ --> /);
  const next = windows[i + 1].split(/ --> /)[0];
  assert.ok(ms(end) <= ms(next), `caption overlap at ${i}`);
}
console.log("KB-03 caption integrity: long cues, long words and adjacent windows passed");

// KB-04: actual Studio plan exported caption ops, not the unrelated classic
// renderer path. The first scene carries TWO measured sentence spans; no
// proportional count redistribution may move that visual cut or its words.
const { planStory } = await import("../src/lib/ibismuh/planners/story");
const { assembleLane } = await import("../src/lib/ibismuh/assemble");
const { buildAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const sceneA = "A river divides the two banks. The crossing joins them together without losing the words in either sentence.";
const sceneB = "Engineers inspect the bridge carefully and record deterioration to inform future decisions.";
const storyPlan = await planStory({ brief: { topic: "Bridges", scenes: [{ narration: sceneA, visualIntent: "river crossing" }, { narration: sceneB, visualIntent: "bridge inspection" }] }, aspect: "16:9", fps: 30, voice: "tongtong" });
const measured = buildAudioReceipt({sourceHash:"0".repeat(64),durationMs:17000,sampleRate:22050,channels:1,sentenceSpans:[{id:"sent-1",startMs:0,endMs:3000},{id:"sent-2",startMs:3000,endMs:11000},{id:"sent-3",startMs:11000,endMs:17000}]});
const assembled = assembleLane({lane:"story",plannerOutput:storyPlan,audioReceipt:measured,width:1920,height:1080,fps:30});
assert.deepEqual(assembled.beats.map((b)=>b.narrationWindow),[{startMs:0,endMs:11000},{startMs:11000,endMs:17000}]);
const storyCues = assembled.timeline.filter((o)=>o.op==="caption");
assert.equal(storyCues.map((o)=>String(o.params?.text ?? "").replace(/\n/g," ")).join(" "),`${sceneA} ${sceneB}`);
assert.ok(storyCues.every((o)=>String(o.params?.text ?? "").split("\n").length<=2));
for(let i=1;i<storyCues.length;i++)assert.equal(storyCues[i-1].endMs,storyCues[i].startMs);
assert.equal(storyCues.at(-1)?.endMs,17000);
console.log("KB-04 Story measured sentence windows and exact readable caption ops passed");

const {studioGeometryForLane,studioGeometrySupported}=await import("../src/lib/ibismuh/studio-catalogs");
assert.deepEqual(studioGeometryForLane("story","16:9"),{width:1920,height:1080});
assert.equal(studioGeometrySupported("story","16:9",1920,1080),true);
assert.equal(studioGeometrySupported("story","16:9",1280,720),true); // historical envelopes
assert.equal(studioGeometrySupported("story","16:9",1920,720),false);
assert.deepEqual(studioGeometryForLane("classic","16:9"),{width:1280,height:720});
assert.equal(studioGeometrySupported("whiteboard","16:9",1920,1080),false);
console.log("KB-04 shared Story geometry and legacy QC compatibility passed");
