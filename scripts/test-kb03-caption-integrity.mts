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
