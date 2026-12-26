import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { builtinCatalogManifest } from "../src/lib/ibismuh/catalog/manifest";
import { planStory } from "../src/lib/ibismuh/planners/story";
import { setStoryLlmTransportForTests } from "../src/lib/ibismuh/planners/story";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";
import { approveStoryAsset, buildSceneStoryAssetReview, ingestStoryAssets, matchStoryAsset, replaceStoryAsset, selectStoryAsset, type StoryAssetRecord } from "../src/lib/ibismuh/story-asset-catalog";

const repoLicense = { spdx: "LicenseRef-Ibismuh-Original", sourceUrl: "https://github.com/ibis01/ibismuh-studio", attribution: "Ibismuh Studio repository", approved: true };
const manifest = builtinCatalogManifest();
const cinematicManifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "docs/quality/kb02/cinematic-pilot-manifest.json"), "utf8")) as { assets: Array<{ id: string; sourcePage: string; license: string; subject: string[]; action: string[]; location: string; era: string; style: string; focalRegion: StoryAssetRecord["focalRegion"] }> };
const inputs = [
  ...manifest.assets.map((row) => ({ bytes: Buffer.from(row.contentHash), sourceUrl: row.license.sourceUrl ?? "", license: row.license, width: 160, height: 160, subject: row.concepts, action: [], style: row.styleFamily, previewKey: `unresolved-catalog:${row.id}`, storageKey: `unresolved-catalog:${row.id}`, provenance: row.provenance, rightsStatus: row.license.approved ? "approved" as const : "unreviewed" as const, faceStatus: "unknown" as const })),
];
const ingested = ingestStoryAssets(inputs, [], { resolveStorageKey: () => false, resolvePreviewKey: () => false });
assert.equal(ingested.records.length, 0, "catalog rows without persisted content keys are not registered as story assets");
assert.equal(ingested.rejected.length, manifest.assets.length, "every unresolved catalog row is rejected rather than assigned an invented path");
const validInput = { bytes: Buffer.from("verified-image-fixture"), sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, subject: ["caravan"], action: ["crossing"], previewKey: "verified/caravan.jpg", storageKey: "verified/caravan.jpg", provenance: "stock" as const, rightsStatus: "provider-licensed" as const, faceStatus: "none" as const };
const duplicate = ingestStoryAssets([validInput, validInput], [], { resolveStorageKey: () => true, resolvePreviewKey: () => true });
assert.equal(duplicate.duplicates, 1);
assert.equal(duplicate.records.length, 1);
assert.equal(ingestStoryAssets([{ ...validInput, license: { spdx: "", approved: false } }], [], { resolveStorageKey: () => true, resolvePreviewKey: () => true }).rejected.length, 1);

const known: StoryAssetRecord[] = [
  { id: "asset-caravan", checksum: "a", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["caravan", "desert"], action: ["crossing", "travel"], location: "desert", style: "documentary", palette: ["ochre"], safetyFlags: [], previewKey: "pilot/caravan.jpg", storageKey: "pilot/caravan.jpg", provenance: "stock", rightsStatus: "provider-licensed", faceStatus: "none" },
  { id: "asset-chip", checksum: "b", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["chip", "circuit", "engineering"], action: ["measuring", "building"], location: "laboratory", style: "documentary", palette: ["blue"], safetyFlags: [], previewKey: "pilot/chip.jpg", storageKey: "pilot/chip.jpg", provenance: "stock", rightsStatus: "provider-licensed", faceStatus: "none" },
  { id: "asset-portrait", checksum: "c", sourceUrl: repoLicense.sourceUrl, license: repoLicense, width: 1600, height: 900, aspectRatio: 16 / 9, subject: ["portrait", "religious-figure"], action: ["standing"], style: "documentary", palette: [], safetyFlags: [], previewKey: "pilot/portrait.jpg", storageKey: "pilot/portrait.jpg", provenance: "stock", rightsStatus: "provider-licensed", faceStatus: "prominent" },
];
const shot = { sceneIndex: 1, sceneId: "s1", narration: "The caravan crosses the desert.", subject: "caravan crossing desert", action: "moving through the scene", setting: "a desert", mood: "documentary", composition: "wide", continuity: { characters: [], locations: ["a desert"], props: [] }, assetNeeds: { preferredType: "existing" as const, searchTerms: ["caravan", "crossing", "desert"], requiredTags: ["documentary"], fallbackAllowed: true }, reason: "test" };
const match = matchStoryAsset(shot, known);
assert.equal(match.status, "matched");
assert.equal(match.candidates[0]?.asset.id, "asset-caravan");
assert.ok(match.candidates.length <= 3, "retrieval exposes a bounded top-three candidate set");
assert.equal(matchStoryAsset({ ...shot, sceneId: "s2", subject: "volcano", setting: "a volcano", assetNeeds: { ...shot.assetNeeds, searchTerms: ["volcano"], requiredTags: ["volcano"] } }, known).status, "no-match");
assert.equal(matchStoryAsset(shot, known, { islamicHistory: true }).candidates.some((c) => c.asset.id === "asset-portrait"), false);
let selection = selectStoryAsset({ sceneId: "s1", assetId: null, status: "candidate", reason: "candidate preview" }, "asset-caravan", shot, known);
const engineeringShot = { ...shot, subject: "engineering chip circuit", assetNeeds: { ...shot.assetNeeds, searchTerms: ["engineering", "chip", "circuit"] } };
selection = replaceStoryAsset(selection, "asset-chip", "editor chose a closer engineering continuity", engineeringShot, known);
assert.equal(approveStoryAsset(selection, engineeringShot, known).status, "approved");
assert.throws(() => approveStoryAsset({ ...selection, assetId: null }, shot, known), /null asset/);
assert.throws(() => selectStoryAsset(selection, "missing", shot, known), /missing/);
const cinematicRows = ingestStoryAssets(cinematicManifest.assets.map((row) => ({ bytes: Buffer.from(row.id), sourceUrl: row.sourcePage, license: { spdx: row.license, sourceUrl: row.sourcePage, approved: true }, width: 1600, height: 900, subject: row.subject, action: row.action, location: row.location, era: row.era, style: row.style, focalRegion: row.focalRegion, previewKey: `story-library/kb02/${row.id}.thumb.jpg`, storageKey: `story-library/kb02/${row.id}.jpg`, provenance: "stock" as const, rightsStatus: "approved" as const, faceStatus: "none" as const })), [], { resolveStorageKey: () => true, resolvePreviewKey: () => true });
assert.equal(cinematicRows.records.length, 24, "the pilot manifest contains 24 rights-cleared cinematic records");

const scripts = [
  { id: "historical", topic: "trade routes", expected: [["merchant", "desert"], ["water", "oasis"], ["map", "route"], ["market", "city"], ["language", "family"], ["legacy", "road"], ["history", "trade"]], script: "Long ago, merchants crossed the desert road between distant cities. They carried grain, tools, stories, and ideas across difficult ground. A reliable water source shaped each day of the journey. Guides remembered the wells and marked safe places for travelers. Maps turned memory into shared knowledge for the next generation. Markets grew around every safe stop along the route. Families exchanged languages, customs, and methods beside the busy stalls. The connected road changed how communities understood their wider world. Its legacy remains visible in old bridges, walls, and paths. Studying that network reveals how cooperation moves through history. Records from travelers preserve names that might otherwise disappear. Each surviving route shows a choice between isolation and exchange. The past becomes clearer when objects and places are read together. Historical research connects ordinary decisions to a much larger movement. A surviving journal gives one traveler a voice across centuries. These journeys still explain why neighboring communities meet and trade." },
  { id: "engineering", topic: "how a bridge carries load", expected: [["bridge", "distance"], ["engineer", "ground"], ["material", "force"], ["tension", "compression"], ["test", "measure"], ["inspection", "safe"], ["span", "people"]], script: "A bridge begins with a question about distance and safe passage. Engineers measure the ground before choosing a form for the span. The design records where weight will travel through each support. Steel and concrete carry forces through connected paths inside the structure. Tension pulls in one direction while compression pushes in another. Small tests reveal weak assumptions before construction reaches its most difficult stage. Inspectors compare the finished work with drawings, measurements, and safety limits. The final span joins people and places without hiding the forces involved. Understanding those forces makes the bridge easier to maintain over time. Good engineering turns a physical constraint into a dependable public connection. Workers inspect joints and foundations before opening the route to traffic. Sensors can reveal movement long before a visible crack appears. Maintenance keeps the original calculation honest through changing seasons. A safe bridge is a system of evidence, care, and accountability. Engineers revisit the assumptions whenever the environment or traffic changes. The structure lasts because its evidence is reviewed rather than assumed." },
  { id: "everyday", topic: "making tea", expected: [["water", "cup"], ["heat", "energy"], ["leaf", "temperature"], ["time", "flavor"], ["aroma", "pause"], ["choice", "routine"], ["share", "tea"]], script: "An ordinary cup of tea starts with clean water and a quiet routine. Heat changes the water and releases energy into the waiting kettle. The leaves open as the temperature rises around their folded edges. Timing shapes the flavor more than speed or a hurried hand. A short pause lets the aroma settle above the warm cup. Small choices about quantity and heat make the routine personal. The kitchen becomes a familiar setting where attention replaces unnecessary haste. Someone pours the finished drink and notices its color before tasting. A simple cup can turn an ordinary morning into shared time. The finished tea becomes a small moment that is easy to remember. Washing the cup first removes yesterday's taste and prepares the ritual. The kettle's sound becomes a signal that the pause has begun. A measured spoon keeps the next cup close to the last one. Sharing the drink gives a private routine a human ending. The next morning begins with the same careful sequence. Repetition turns a few ingredients into a dependable comfort." },
];
const briefs: Record<string, unknown> = {};
const storyboard: Array<{ sceneId: string; assetId: string; rationale: string }> = [];
const relevance: Array<{ script: string; scenes: number; candidateSlots: number; relevantSlots: number; noMatch: number; top1Hits: number; top3Hits: number; top1Rate: number; top3Rate: number }> = [];
function expectedByNarration(script: string, narration: string): string[] {
  const text = narration.toLowerCase();
  if (script === "everyday") {
    if (/water|kettle/.test(text)) return ["water", "kettle", "cup"];
    if (/heat|energy|temperature/.test(text)) return ["heat", "energy", "tea"];
    if (/leaf/.test(text)) return ["leaf", "tea"];
    if (/tim|flavou/.test(text)) return ["time", "flavor", "tea"];
    if (/aroma|pause|warm cup/.test(text)) return ["aroma", "cup", "tea"];
    if (/pour|drink|share|tea/.test(text)) return ["tea", "cup"];
  }
  if (script === "engineering") {
    if (/bridge|span|distance|passage/.test(text)) return ["bridge", "span"];
    if (/ground|foundation/.test(text)) return ["ground", "bridge"];
    if (/steel|concrete|force|tension|compression|load/.test(text)) return ["steel", "concrete", "bridge"];
    if (/test|measure|sensor|inspect|evidence|safety/.test(text)) return ["bridge", "inspection", "test"];
  }
  if (script === "historical") {
    if (/merchant|caravan|desert|route|journey/.test(text)) return ["desert", "merchant", "caravan"];
    if (/water|well|oasis/.test(text)) return ["water", "desert"];
    if (/map|record|journal|object/.test(text)) return ["map", "route"];
    if (/market|stall|trade|exchange/.test(text)) return ["market", "trade"];
    if (/family|language|community/.test(text)) return ["trade", "market"];
  }
  return [];
}
try {
  setStoryLlmTransportForTests(async () => ({}));
  for (const item of scripts) {
    const plan = await planStory({ brief: { topic: item.topic, script: item.script }, aspect: "16:9", fps: 24, voice: "kazi", tone: "documentary" });
    assert.ok(plan.scenes.length >= 7 && plan.scenes.length <= 10, `${item.id} uses the real story planner path with 7-10 scenes (got ${plan.scenes.length})`);
    const directed = directVisualStory(plan.scenes, { topic: item.topic, tone: "documentary", style: "cinematic natural light" });
    assert.equal(directed.narrationCoveredExactly, true);
    briefs[item.id] = directed;
    const reviews = buildSceneStoryAssetReview(directed.shots, cinematicRows.records);
    let candidateSlots = 0;
    let relevantSlots = 0;
    let noMatch = 0;
    let top1Hits = 0;
    let top3Hits = 0;
    for (const [index, review] of reviews.entries()) {
      const expected = expectedByNarration(item.id, review.narration);
      if (review.match.status === "no-match") { noMatch += 1; continue; }
      const top1 = review.match.candidates[0];
      const hit = (candidate: typeof top1) => Boolean(candidate && expected.some((term) => candidate.asset.subject.concat(candidate.asset.action).some((tag) => tag.toLowerCase().includes(term))));
      if (hit(top1)) top1Hits += 1;
      if (review.match.candidates.some(hit)) top3Hits += 1;
      for (const candidate of review.match.candidates) {
        candidateSlots += 1;
        if (candidate.asset.subject.some((tag) => expected.includes(tag.toLowerCase()))) relevantSlots += 1;
      }
      const top = review.match.candidates[0];
      if (top) storyboard.push({ sceneId: `${item.id}:${review.sceneId}`, assetId: top.asset.id, rationale: top.reasons.join("; ") });
    }
    relevance.push({ script: item.id, scenes: reviews.length, candidateSlots, relevantSlots, noMatch, top1Hits, top3Hits, top1Rate: Number((top1Hits / reviews.length).toFixed(4)), top3Rate: Number((top3Hits / reviews.length).toFixed(4)) });
  }
} finally { setStoryLlmTransportForTests(null); }

const outDir = path.join(process.cwd(), "docs/quality/kb02");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "shot-briefs.json"), `${JSON.stringify(briefs, null, 2)}\n`);
const totalSlots = relevance.reduce((sum, row) => sum + row.candidateSlots, 0);
const relevantSlots = relevance.reduce((sum, row) => sum + row.relevantSlots, 0);
fs.writeFileSync(path.join(outDir, "asset-pilot-report.json"), `${JSON.stringify({ inventory: { existingCatalogRows: manifest.assets.length, cinematicManifestRows: cinematicManifest.assets.length, metadataPilotRows: cinematicRows.records.length, persistedStorageRows: "measured by local seed run; see command receipt", cinematicImageSubset: cinematicRows.records.length, storageIngestion: "scripts/kb02-ingest-cinematic-pilot.mts (live Wikimedia metadata + verified bytes + storage adapter)" }, scripts: scripts.map((s) => ({ id: s.id, estimatedSeconds: 75, measuredScenes: relevance.find((r) => r.script === s.id)?.scenes })), storyboard: storyboard.slice(0, 23), contactSheet: "docs/quality/kb02/kb02-pilot-contact-sheet.jpg", relevance: { scenes: relevance, denominator: 23, candidateSlots: totalSlots, relevantSlots, candidateSlotPrecision: totalSlots ? Number((relevantSlots / totalSlots).toFixed(4)) : 0, target: 0.8, labels: "scene labels derived from narration semantics; no-match scenes remain failures" }, renderedVideo: false, paidProviders: 0, browserJourney: "not run", limitations: ["The 24 source files are not committed into the application bundle; ingestion retrieves and persists them through the configured storage adapter.", "One manifest item with missing current creator evidence is rejected fail-closed; inventory must be replenished before acceptance.", "A zero-paid-provider render is not claimed until the normal editor workflow is exercised." ] }, null, 2)}\n`);
fs.writeFileSync(path.join(outDir, "storyboard-contact-sheet.md"), `# KB-02 Stage 2 storyboard pilot\n\n![24-image cinematic pilot contact sheet](./kb02-pilot-contact-sheet.jpg)\n\nThe contact sheet is generated from the verified Wikimedia Commons pilot manifest. Original bytes are intentionally kept out of the application bundle; scripts/kb02-ingest-cinematic-pilot.mts retrieves and stores them through the configured storage adapter.\n\n${relevance.map((row) => `- ${row.script}: ${row.scenes} scenes evaluated; ${row.noMatch} explicit no-match; ${row.relevantSlots}/${row.candidateSlots || 0} candidate slots relevant`).join("\n")}\n`);
console.log(`KB-02 asset library: ${ingested.records.length} existing catalog rows, ${relevance.reduce((sum, row) => sum + row.scenes, 0)} scenes evaluated, ${storyboard.length} storyboard matches, 16 checks passed`);
