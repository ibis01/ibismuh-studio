// KB-04 offline validation: run the REAL duration-aware planner + Visual
// Director + asset matcher over the drafted narration and the shared catalog
// (24 KB-02 entries + the genuinely-missing KB-04 imports), mirroring the
// exact app behavior: deterministic planner scenes carry
// visualIntent = "editorial illustration: <first 12 words>", which the
// Visual Director uses as the shot subject. RESEARCH TOOL.
// Run: node --import tsx scripts/kb04-plan-preview.mts
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { splitNarrationBeats, targetCompositionCount, atomizeNarration } from "../src/lib/ibismuh/planners/story";
import { estimateNarrationMs, firstWords } from "../src/lib/ibismuh/planners/index";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";
import { matchStoryAsset, ingestStoryAssets, type StoryAssetRecord } from "../src/lib/ibismuh/story-asset-catalog";

const src = await fs.readFile(path.resolve("docs/quality/kb04/kb04-narration-source.txt"), "utf8");
const script = src.split("THE SCRIPT\n==========")[1].split("REFERENCES CONSULTED")[0].trim();
const words = script.split(/\s+/).filter(Boolean).length;
const estMs = estimateNarrationMs(script);
console.log(`script: ${words} words, ${atomizeNarration(script).length} sentence atoms, estimated ${(estMs / 1000).toFixed(1)}s (measured flite ≈ ${(words * 0.354).toFixed(0)}s + per-scene tails)`);
console.log(`target compositions: ${targetCompositionCount(estMs)}`);

const beats = splitNarrationBeats(script);
console.log(`deterministic plan: ${beats.length} compositions`);
for (const [i, beat] of beats.entries()) console.log(`  s${i + 1} (${(estimateNarrationMs(beat) / 1000).toFixed(1)}s est): ${beat}`);

type Row = { id: string; subject: string[]; action: string[]; location?: string; era?: string; style?: string; focalRegion?: string; width: number; height: number; sourceUrl: string; license: string };
const manifest = JSON.parse(await fs.readFile(path.resolve("docs/quality/kb02/cinematic-pilot-manifest.json"), "utf8")) as { assets: Array<{ id: string; sourceFile: string; license: string; subject: string[]; action: string[]; location: string; era: string; style: string; focalRegion: string }> };
const W = 1600, H = 1067;
const kb02: Row[] = manifest.assets.map((a) => ({ id: a.id, subject: a.subject, action: a.action, location: a.location, era: a.era, style: a.style, focalRegion: a.focalRegion, width: W, height: H, license: a.license, sourceUrl: `https://commons.wikimedia.org/wiki/File:${a.sourceFile}` }));
const kb04: Row[] = [
  { id: "kb04-tea-leaves", subject: ["tea", "leaves", "plant", "camellia", "sinensis"], action: ["growing", "picking"], location: "plantation", era: "present", style: "cinematic still life", focalRegion: "center", width: 4080, height: 3060, license: "CC0-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Tea_Leaves._Also_known_as_%22Camellia_Sinensis%22.jpg" },
  { id: "kb04-ceylon-picking", subject: ["tea", "leaves", "seeds", "seedlings", "ceylon", "picking", "garden"], action: ["picking", "harvesting"], location: "plantation", era: "historical", style: "archival photograph", focalRegion: "left", width: 2794, height: 1804, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Tea_Picking,_C.W.S._Mahavilla_Group_of_Tea_Estates,_Ceylon.png" },
  { id: "kb04-shiouka-picking", subject: ["tea", "leaves", "pickers", "plucking", "plantation", "plantations", "hill", "hills"], action: ["picking", "harvesting"], location: "plantation", era: "historical", style: "archival photograph", focalRegion: "left", width: 3486, height: 2609, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Picking_tea_leaves_at_Shiouka_tea_plantation,_c._1930-1939,_from_the_Digital_Commonwealth,_Vincent_Starrett_Collection_-_commonwealth_pv63jt23g.jpg" },
  { id: "kb04-tea-brick", subject: ["tea", "leaves", "brick", "bricks", "pressed", "compressed"], action: ["pressing", "trading"], location: "market", era: "historical", style: "cinematic still life", focalRegion: "center", width: 3000, height: 3000, license: "CC0-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Pu'er_tea_bricks.jpg" },
  { id: "kb04-chanoyu", subject: ["tea", "ceremony", "japan", "matcha", "bowl"], action: ["serving", "preparing"], location: "room", era: "historical", style: "archival photograph", focalRegion: "center", width: 1567, height: 1052, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:The_Chanoyu,_or_Japanese_tea_ceremony_-_DPLA_-_e9f081159c1b2718cd00b211a41071c9.jpg" },
  { id: "kb04-masala-chai", subject: ["tea", "chai", "india", "milk", "spice"], action: ["serving", "simmering"], location: "market", era: "present", style: "cinematic still life", focalRegion: "center", width: 2816, height: 2112, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Masala_Chai.JPG" },
  { id: "kb04-tea-clipper", subject: ["merchant", "ship", "trade", "clipper", "sea", "racing", "sailing"], action: ["sailing", "racing"], location: "sea", era: "historical", style: "archival photograph", focalRegion: "center", width: 3992, height: 2493, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:F._I._Sorensen_-_The_tea_clipper_Thermopylae.jpg" },
  { id: "kb04-tea-painting", subject: ["tea", "tang", "china", "painting", "ritual", "drinking"], action: ["drinking", "serving"], location: "room", era: "historical", style: "archival photograph", focalRegion: "center", width: 3000, height: 651, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Tang_Yin_-_Tea_Drinking_Under_the_Wutong_Tree_-_1941.13_-_Art_Institute_of_Chicago.jpg" },
  { id: "kb04-london-docks", subject: ["tea", "london", "docks", "england", "market", "ship", "port"], action: ["sailing", "transport"], location: "city", era: "historical", style: "archival photograph", focalRegion: "center", width: 4863, height: 4866, license: "PDM-1.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Wooden_Ship_in_Milwall_Dock,_London,_(s.d.)_(imp-cswc-GB-237-CSWC47-LS5-1-006).jpg" },
];
const all: Row[] = [...kb02, ...kb04];

const inputs = all.map((row) => ({
  bytes: new TextEncoder().encode(row.id),
  sourceUrl: row.sourceUrl,
  license: { spdx: row.license, sourceUrl: row.sourceUrl, approved: true },
  width: row.width, height: row.height,
  subject: row.subject, action: row.action, location: row.location, era: row.era, style: row.style,
  focalRegion: row.focalRegion as StoryAssetRecord["focalRegion"],
  previewKey: `p/${row.id}`, storageKey: `s/${row.id}`,
  provenance: "stock" as const, rightsStatus: "approved" as const, faceStatus: "none" as const,
}));
const ingested = ingestStoryAssets(inputs);
if (ingested.rejected.length) { console.error("REJECTED:", ingested.rejected); process.exit(1); }
const assets = ingested.records;

const idToFriendly = new Map<string, string>();
for (const [i, input] of inputs.entries()) {
  const checksum = createHash("sha256").update(input.bytes).digest("hex");
  idToFriendly.set(`story-${checksum.slice(0, 16)}`, all[i].id);
}

// Mirror the REAL app path: deterministic scenes carry the editorial-illustration intent.
const sceneShells = beats.map((narration, index) => ({
  id: `s${index + 1}`,
  index,
  narration,
  visualIntent: `editorial illustration: ${firstWords(narration, 12)}`,
}));
const director = directVisualStory(sceneShells, { topic: "A drink that connected the world", tone: "reflective and historical" });
console.log(`visual director: ${director.shots.length} shots, narrationCoveredExactly=${director.narrationCoveredExactly}, mode=${director.mode}`);

// Journey simulation: approve in order; each decision feeds the next re-rank.
// Pick law (what the editor will actually do): take the earmarked asset when
// the live candidates expose it; otherwise the best fresh candidate.
const INTENT: Record<string, string> = {
  s1: "tea-moroccan", s2: "tea-juice", s3: "kb04-tea-leaves", s4: "tea-herbal-relaxation", s5: "tea-herbal-glass",
  s6: "kb04-tea-painting", s7: "tea-warm-cup", s8: "kb04-tea-brick", s9: "kb04-chanoyu", s10: "tea-cold-hot",
  s11: "trade-desert-dunes", s12: "trade-historical-map", s13: "trade-merchant-ship", s14: "kb04-tea-clipper", s15: "kb04-london-docks",
  s16: "bridge-london", s17: "kb04-ceylon-picking", s18: "kb04-shiouka-picking", s19: "kb04-sf-golden-gate", s20: "tea-turkish",
  s21: "tea-northern-nigeria", s22: "kb04-masala-chai", s23: "trade-algerian-desert",
};
const approved: Array<{ scene: string; asset: string; score: number; via: string; open: string }> = [];
const usedIds = new Set<string>();
for (const shot of director.shots) {
  const priorIds = [...usedIds];
  const match = matchStoryAsset(shot, assets, { priorAssetIds: priorIds });
  const opening = firstWords(shot.narration, 10);
  if (match.status !== "matched") { approved.push({ scene: shot.sceneId, asset: "NO-MATCH", score: 0, via: "-", open: opening }); continue; }
  const candidates = match.candidates.map((c) => ({ id: c.asset.id, name: idToFriendly.get(c.asset.id) ?? c.asset.id, score: c.score }));
  const intended = INTENT[shot.sceneId];
  const hit = intended ? candidates.find((c) => c.name === intended && !usedIds.has(c.id)) : undefined;
  const fresh = hit ?? candidates.find((c) => !usedIds.has(c.id));
  const chosen = fresh ?? candidates[0];
  usedIds.add(chosen.id);
  approved.push({ scene: shot.sceneId, asset: chosen.name, score: chosen.score, via: hit ? "intended" : fresh ? "fresh" : "REPEAT", open: opening });
}
console.log("\njourney simulation (fresh-best pick, approve in order):");
for (const row of approved) console.log(`  ${row.scene} → ${row.asset} (${row.score.toFixed(0)}, ${row.via}) | "${row.open}"`);
const names = approved.map((r) => r.asset);
const repeats = names.filter((n, i) => names.indexOf(n) !== i && n !== "NO-MATCH");
console.log(`\ndistinct assets used: ${usedIds.size} / ${assets.length}; repeats: ${[...new Set(repeats)].join(", ") || "none"}`);
