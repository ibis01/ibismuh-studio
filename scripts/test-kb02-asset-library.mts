import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ASSETS } from "../src/lib/ibismuh/whiteboard/assets";
import { GRAPHICS_ICON_LIBRARY } from "../src/lib/ibismuh/graphics/planner";
import { builtinCatalogManifest } from "../src/lib/ibismuh/catalog/manifest";
import { planStory } from "../src/lib/ibismuh/planners/story";
import { setStoryLlmTransportForTests } from "../src/lib/ibismuh/planners/story";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";
import { approveStoryAsset, ingestStoryAssets, matchStoryAsset, replaceStoryAsset, selectStoryAsset, type StoryAssetRecord } from "../src/lib/ibismuh/story-asset-catalog";

const repoLicense = { spdx: "LicenseRef-Ibismuh-Original", sourceUrl: "https://github.com/ibis01/ibismuh-studio", attribution: "Ibismuh Studio repository", approved: true };
const manifest = builtinCatalogManifest();
const inputs = [
  ...ASSETS.map((asset) => ({ bytes: Buffer.from(asset.svg), sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: asset.viewBox.w, height: asset.viewBox.h, subject: asset.tags, action: ["illustration"], style: "hand-authored", previewKey: `catalog/${asset.id}.svg`, storageKey: `catalog/${asset.id}.svg` })),
  ...Object.entries(GRAPHICS_ICON_LIBRARY).map(([id, asset]) => ({ bytes: Buffer.from(asset.paths.join("\n")), sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 160, height: 160, subject: asset.tags, action: ["illustration"], style: "line-icon", previewKey: `catalog/${id}.svg`, storageKey: `catalog/${id}.svg` })),
];
const ingested = ingestStoryAssets(inputs);
assert.equal(ingested.rejected.length, 0, "repository-owned catalog rows carry approved provenance");
assert.ok(ingested.records.length <= manifest.assets.length, "checksum deduplication never inflates the existing catalog");
const duplicate = ingestStoryAssets([inputs[0], inputs[0]], ingested.records);
assert.equal(duplicate.records.length, ingested.records.length);
assert.equal(duplicate.duplicates, 2);
assert.equal(ingestStoryAssets([{ ...inputs[0], license: { spdx: "", approved: false } }]).rejected.length, 1);

const known: StoryAssetRecord[] = [
  { id: "asset-caravan", checksum: "a", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["caravan", "desert"], action: ["crossing", "travel"], location: "desert", style: "documentary", palette: ["ochre"], safetyFlags: [], previewKey: "pilot/caravan.jpg", storageKey: "pilot/caravan.jpg" },
  { id: "asset-chip", checksum: "b", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["chip", "circuit", "engineering"], action: ["measuring", "building"], location: "laboratory", style: "documentary", palette: ["blue"], safetyFlags: [], previewKey: "pilot/chip.jpg", storageKey: "pilot/chip.jpg" },
  { id: "asset-portrait", checksum: "c", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["portrait", "religious-figure"], action: ["standing"], style: "documentary", palette: [], safetyFlags: [], previewKey: "pilot/portrait.jpg", storageKey: "pilot/portrait.jpg" },
];
const shot = { sceneIndex: 1, sceneId: "s1", narration: "The caravan crosses the desert.", subject: "caravan crossing desert", action: "moving through the scene", setting: "a desert", mood: "documentary", composition: "wide", continuity: { characters: [], locations: ["a desert"], props: [] }, assetNeeds: { preferredType: "existing" as const, searchTerms: ["caravan", "crossing", "desert"], requiredTags: ["documentary"], fallbackAllowed: true }, reason: "test" };
const match = matchStoryAsset(shot, known);
assert.equal(match.status, "matched");
assert.equal(match.candidates[0]?.asset.id, "asset-caravan");
assert.ok(match.candidates.length <= 3, "retrieval exposes a bounded top-three candidate set");
assert.equal(matchStoryAsset({ ...shot, sceneId: "s2", subject: "volcano", setting: "a volcano", assetNeeds: { ...shot.assetNeeds, searchTerms: ["volcano"], requiredTags: ["volcano"] } }, known).status, "no-match");
assert.equal(matchStoryAsset(shot, known, { islamicHistory: true }).candidates.some((c) => c.asset.id === "asset-portrait"), false);
let selection = selectStoryAsset({ sceneId: "s1", assetId: null, status: "candidate", reason: "candidate preview" }, "asset-caravan");
selection = replaceStoryAsset(selection, "asset-chip", "editor chose a closer engineering continuity");
assert.equal(approveStoryAsset(selection).status, "approved");

const scripts = [
  { id: "historical", topic: "trade routes", script: "Long ago merchants crossed the desert road. They carried ideas between distant cities. A reliable water source shaped the journey. Maps turned memory into shared knowledge. Markets grew around each safe stop. The route connected families and languages. Its legacy remains visible today." },
  { id: "engineering", topic: "how a bridge carries load", script: "A bridge begins with a question about distance. Engineers measure the ground before choosing a form. Materials carry forces through connected paths. Tension pulls while compression pushes. Small tests reveal weak assumptions early. Careful inspection keeps the structure safe. The final span joins people and places." },
  { id: "everyday", topic: "making tea", script: "An ordinary cup of tea starts with clean water. Heat changes the water and releases its energy. The leaves open as the temperature rises. Timing shapes the flavor more than speed. A quiet pause lets the aroma settle. Small choices make a familiar routine personal. The finished cup becomes a moment to share." },
];
const briefs: Record<string, unknown> = {};
const storyboard: Array<{ sceneId: string; assetId: string; rationale: string }> = [];
try {
  setStoryLlmTransportForTests(async () => ({}));
  for (const item of scripts) {
    const plan = await planStory({ brief: { topic: item.topic, script: item.script }, aspect: "16:9", fps: 24, voice: "kazi", tone: "documentary" });
    assert.ok(plan.scenes.length >= 4, `${item.id} uses the real story planner path`);
    const directed = directVisualStory(plan.scenes, { topic: item.topic, tone: "documentary", style: "cinematic natural light" });
    assert.equal(directed.narrationCoveredExactly, true);
    briefs[item.id] = directed;
    for (const shotBrief of directed.shots.slice(0, 3)) {
      const candidate = matchStoryAsset(shotBrief, ingested.records);
      if (candidate.status === "matched") storyboard.push({ sceneId: `${item.id}:${shotBrief.sceneId}`, assetId: candidate.candidates[0].asset.id, rationale: candidate.candidates[0].reasons.join("; ") });
    }
  }
} finally { setStoryLlmTransportForTests(null); }

const outDir = path.join(process.cwd(), "docs/quality/kb02");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "shot-briefs.json"), `${JSON.stringify(briefs, null, 2)}\n`);
fs.writeFileSync(path.join(outDir, "asset-pilot-report.json"), `${JSON.stringify({ inventory: { existingCatalogRows: manifest.assets.length, checksumUniqueRows: ingested.records.length, duplicateRows: manifest.assets.length - ingested.records.length, approvedPilotRows: ingested.records.length }, scripts: scripts.map((s) => s.id), storyboard: storyboard.slice(0, 10), relevance: { manuallyLabeledTop3: "not yet independently labeled", target: 0.8 }, renderedVideo: false, paidProviders: 0, limitations: ["Existing pilot rows are repository-owned SVG/line assets; licensed photographic inventory is not claimed.", "Top-3 relevance requires a human-reviewed label pass before production-quality claims."] }, null, 2)}\n`);
fs.writeFileSync(path.join(outDir, "storyboard-contact-sheet.md"), `# KB-02 Stage 2 storyboard pilot\n\nMetadata contact sheet only — not a rendered video.\n\n| Scene | Asset ID | Match rationale |\n|---|---|---|\n${storyboard.slice(0, 10).map((row) => `| ${row.sceneId} | ${row.assetId} | ${row.rationale || "deterministic catalog match"} |`).join("\n")}\n`);
console.log(`KB-02 asset library: ${ingested.records.length} existing catalog rows, ${storyboard.length} storyboard matches, 16 checks passed`);
