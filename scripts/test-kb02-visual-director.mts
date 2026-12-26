import assert from "node:assert/strict";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";

const scenes = [
  { id: "s1", index: 1, narration: "The caravan crosses the desert road.", visualIntent: "caravan crossing desert" },
  { id: "s2", index: 2, narration: "Then the guide maps the valley from a quiet camp.", visualIntent: "guide maps valley" },
  { id: "s3", index: 3, narration: "The discovery gives the travelers hope for the future.", visualIntent: "discovery and hope" },
];

const result = directVisualStory(scenes, {
  topic: "trade routes",
  tone: "documentary",
  characterName: "Amina",
  style: "cinematic natural light",
  palette: ["ochre", "teal"],
});

assert.equal(result.mode, "deterministic-offline");
assert.equal(result.shots.length, 3);
assert.equal(result.sourceSceneCount, 3);
assert.equal(result.narrationCoveredExactly, true);
assert.equal(result.shots[0].narration, scenes[0].narration);
assert.match(result.shots[0].action, /moving/);
assert.match(result.shots[0].setting, /desert/);
assert.deepEqual(result.shots[0].continuity.characters, ["Amina"]);
assert.deepEqual(result.shots[0].continuity.colorPalette, ["ochre", "teal"]);
assert.equal(result.shots[0].assetNeeds.preferredType, "existing");
assert.equal(result.shots[0].assetNeeds.fallbackAllowed, true);
assert.ok(result.shots.every((shot) => shot.assetNeeds.searchTerms.length > 0));
assert.equal(result.shots[1].setting, "a valley");
assert.match(result.shots[2].mood, /hopeful/);

const repeat = directVisualStory(scenes, { topic: "trade routes", tone: "documentary", characterName: "Amina", style: "cinematic natural light", palette: ["ochre", "teal"] });
assert.deepEqual(result, repeat, "same scenes and context must produce the same briefs");
console.log("KB-02 Visual Director: 12 checks passed");
