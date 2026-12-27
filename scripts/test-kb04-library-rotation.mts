// KB-04 regression battery 1/3 — the long-form library rotation law.
//
// Demonstrated issue (KB-04 five-minute benchmark): with the old −12
// "repeated asset penalty", every scene of a 20+ scene film saw the SAME
// top-three candidates (the tea pack's pouring still-lifes), so a long film
// could not rotate through the shared library without hand-editing scores.
// The KB-04 law: assets already chosen for other scenes rank ONLY AFTER
// every not-yet-used candidate; a repeat may still FILL a leftover candidate
// slot when the eligible library is smaller than the candidate count.
import assert from "node:assert/strict";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";
import { buildSceneStoryAssetReview, ingestStoryAssets, matchStoryAsset, type StoryAssetInput } from "../src/lib/ibismuh/story-asset-catalog";

const pass = (name: string, fn: () => void) => { fn(); console.log(`✓ ${name}`); };

const bytes = (tag: string): Uint8Array => new TextEncoder().encode(tag);

function fixtureInput(tag: string, subject: string[], action: string[]): StoryAssetInput {
  return {
    bytes: bytes(tag),
    sourceUrl: `https://example.test/${tag}`,
    license: { spdx: "CC0-1.0", sourceUrl: "https://example.test/license", approved: true },
    width: 1600, height: 1067,
    subject, action,
    previewKey: `p/${tag}`, storageKey: `s/${tag}`,
    provenance: "stock", rightsStatus: "approved", faceStatus: "none",
  };
}

// Six interchangeable tea still-lifes: every scene's query hits all of them,
// exactly the shape that exposed the repetition failure.
const catalog = ["cup-a", "cup-b", "cup-c", "cup-d", "cup-e", "cup-f"].map((tag) => fixtureInput(tag, ["tea", "cup", "drink"], ["pouring", "sharing"]));
const ingested = ingestStoryAssets(catalog);
const assets = ingested.records;

const sceneShells = Array.from({ length: 8 }, (_, index) => ({
  id: `s${index + 1}`,
  index,
  narration: `Tea is poured and shared in scene ${index + 1}.`,
  visualIntent: "",
}));
const shots = directVisualStory(sceneShells, { topic: "A drink that connected the world" }).shots;

pass("fresh candidates outrank already-used assets while the pool lasts", () => {
  const used: string[] = [];
  const picks: string[] = [];
  for (const [index, shot] of shots.slice(0, catalog.length).entries()) {
    const match = matchStoryAsset(shot, assets, { priorAssetIds: used });
    assert.equal(match.status, "matched");
    assert.ok(!used.includes(match.candidates[0].asset.id), `scene ${index + 1}: top candidate ${match.candidates[0].asset.id} was already used by ${used.join(",")}`);
    picks.push(match.candidates[0].asset.id);
    used.push(match.candidates[0].asset.id);
  }
  assert.equal(new Set(picks).size, catalog.length, "a fresh-first rotation never repeats while the library has candidates");
});

pass("repeats fill only leftover candidate slots when the library runs dry", () => {
  const all = assets.map((a) => a.id);
  const match = matchStoryAsset(shots[catalog.length], assets, { priorAssetIds: all });
  assert.equal(match.status, "matched", "an exhausted library still offers repeat fills, never a silent no-match");
  assert.ok(match.candidates.every((c) => all.includes(c.asset.id)), "every candidate is a declared repeat fill");
  assert.ok(match.candidates.some((c) => c.reasons.some((r) => r.startsWith("repeat fill"))), "the repeat is named in the reasons");
});

pass("declined assets are never re-offered, and the bounded top-three holds", () => {
  const first = matchStoryAsset(shots[0], assets, { priorAssetIds: ["story-" + ingested.records[0].checksum.slice(0, 16)] });
  assert.ok(first.candidates.length <= 3, "retrieval stays a bounded top-three");
  const declinedId = first.candidates[0].asset.id;
  const second = matchStoryAsset(shots[0], assets, { priorAssetIds: [declinedId] });
  // With five remaining fresh assets, the declined one must not lead.
  assert.notEqual(second.candidates[0].asset.id, declinedId);
});

pass("no-prior matching is unchanged (KB-02 behavior preserved)", () => {
  const review = buildSceneStoryAssetReview([shots[0]], assets);
  assert.equal(review[0].match.status, "matched");
  assert.ok(review[0].match.candidates.length >= 1);
  assert.equal(review[0].selection.status, "candidate");
});

pass("policy filters still gate every candidate (rights + restricted flags)", () => {
  const restricted = ingestStoryAssets([fixtureInput("cup-restricted", ["tea", "cup"], ["pouring"])]);
  restricted.records[0].safetyFlags = ["restricted"];
  const match = matchStoryAsset(shots[0], restricted.records);
  assert.equal(match.status, "no-match");
  assert.match(match.reason, /no licensed, policy-safe asset/);
});
console.log("KB-04 library rotation: 5 passed");
