// G5 (whiteboard/2D breakthrough directive, 2026-11-30) — the PRODUCT-PATH
// benchmark. s64 and W1 measure hand-authored fixtures; this script measures
// what a user actually gets: the native planner's rich path (generated glyph
// title/close cards + keyword primary + support + the G4 accent) rendered
// through the real engine with the G1 hand art, the G2 camera plug, and the
// G3 single-beat adoption. Silent (2.6-wps estimate) + the house music bed,
// exactly the s64 harness shape, so its QC + manifest receipts ride along.
//
// Run: node --import tsx scripts/g-product-path-benchmark.mts
// Out:  validation/g-product/final.mp4 + project.json + manifest + frames.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

const execFileP = (cmd: string, args: string[]) =>
  new Promise<void>((resolve, reject) =>
    execFile(cmd, args, (err) => (err ? reject(err) : resolve()))
  );

const OUT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "validation", "g-product");

// The story: five scenes of a real explainer (the s64 narration, so the
// before/after comparison is like-for-like on content).
const SCENES = [
  { index: 1, title: "How Your Heart Works", narration: "How does your heart actually work? Sixty to a hundred beats every minute, every minute of your life." },
  { index: 2, title: "Four chambers", narration: "Picture a pump with four hollow chambers and a wall down the middle that keeps the two sides completely separate." },
  { index: 3, title: "The loop", narration: "The right side sends tired blood to the lungs, and the left side fires fresh oxygen-rich blood out to the entire body." },
  { index: 4, title: "The spark", narration: "A tiny cluster of cells fires the electrical spark that ripples through the muscle and sets the beat." },
  { index: 5, title: "All your life", narration: "All of that, sixty to a hundred times every minute. Your heart never takes a weekend." },
];
const TOPIC = "How Your Heart Works";

async function main(): Promise<void> {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const [{ loadLibrary }, { validateWhiteboardProject }, { scaffoldWhiteboardProject, buildGeneratedCards, buildKeywordChips },
         { renderWhiteboard, probeDurationSec }, { bedExpression, ORIGINAL_LIBRARY }, { runQcReport }] = await Promise.all([
    import("../src/lib/ibismuh/whiteboard/assets"),
    import("../src/lib/ibismuh/whiteboard/storyboard"),
    import("../src/lib/ibismuh/whiteboard/whiteboard-planner"),
    import("../src/lib/ibismuh/whiteboard/render"),
    import("../src/lib/ibismuh/music"),
    import("../src/lib/ibismuh/qc"),
  ]);

  // 1. The planner's RICH path — the product default (G16: the keyword
  // chips ride the same generated-assets merge the production route uses).
  const cards = buildGeneratedCards({ videoId: "gbench", topic: TOPIC, lastNarration: SCENES[SCENES.length - 1].narration });
  const chips = buildKeywordChips({ videoId: "gbench", scenes: SCENES });
  const genAssets = [...cards, ...chips];
  const scaffolded = scaffoldWhiteboardProject({
    scenes: SCENES,
    topic: TOPIC,
    generatedAssets: genAssets,
  });
  const lib = loadLibrary(genAssets);
  const { project, errors } = validateWhiteboardProject(scaffolded, lib.libraryIndex);
  if (!project) throw new Error(`planner project invalid: ${errors.join("; ")}`);
  await fs.writeFile(path.join(OUT_DIR, "project.json"), JSON.stringify(project, null, 2));
  for (const s of project.scenes) {
    console.log(`[plan] ${s.id}: ${s.placements.length} placements [${s.placements.map((p) => p.assetId).join(", ")}]`);
  }

  // 2. The music bed (the s64 harness shape).
  const bedPath = path.join(OUT_DIR, "bed.flac");
  const def = ORIGINAL_LIBRARY.find((t) => t.slug === "curiosity-spark");
  if (!def) throw new Error("curiosity-spark missing from ORIGINAL_LIBRARY");
  await execFileP("ffmpeg", [
    "-y", "-f", "lavfi", "-t", "70",
    "-i", `aevalsrc=${bedExpression(def)}:s=48000`,
    "-af", `lowpass=f=${def.lowpassHz},loudnorm=I=-16:TP=-1.5:LRA=11`,
    "-c:a", "flac", bedPath,
  ]);

  // 3. The real render. The generated cards ride `uploadedAssets` — the
  // SAME merge law the production job uses (the render's library must see
  // exactly what the planner placed, or the card placements reference
  // assets the engine never learned about).
  const t0 = Date.now();
  const { scenes, file } = await renderWhiteboard(project, {
    outDir: OUT_DIR,
    musicPath: bedPath,
    uploadedAssets: genAssets,
    onProgress: (label, frac) => {
      process.stdout.write(`\r[${Math.round(frac * 100)}%] ${label}                    `);
    },
  });
  console.log("\nrender complete in", Math.round((Date.now() - t0) / 1000), "s");

  // 4. QC the final.
  const dur = (await probeDurationSec(file)) ?? 0;
  const qc = await runQcReport({ mp4Path: file, videoDuration: dur, narrationSec: null, srtPath: null }).catch((e) => ({ error: String(e) }));
  const qcChecks = qc as { checks?: { id?: string; status?: string }[] };
  console.log("qc:", Array.isArray(qcChecks?.checks) ? qcChecks.checks.map((c) => `${c.id ?? "?"}:${c.status ?? "?"}`).join(" ") : "(unparsed)");

  // 5. Frames for the record.
  for (const t of [3, 9, 15, 21, 27, 33, 39, 45]) {
    await execFileP("ffmpeg", ["-y", "-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-q:v", "3", path.join(OUT_DIR, `final.t${t}.jpg`)]).catch(() => {});
  }

  await fs.writeFile(path.join(OUT_DIR, "manifest.json"), JSON.stringify({
    renderedAt: new Date().toISOString(),
    engine: "product-path (G5): scaffoldWhiteboardProject rich + renderWhiteboard",
    durationSec: Number(dur.toFixed(2)),
    scenes: scenes.map((s) => ({ id: s.sceneId, renderedMs: s.durationMs, frames: s.frames })),
    renderMs: Date.now() - t0,
    qc,
  }, null, 2));
  console.log("GATE:", file);
}

main().catch((e) => { console.error(e); process.exit(1); });
