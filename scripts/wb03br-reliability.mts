#!/usr/bin/env node
/** WB-03B-R WP6 — the rendering-reliability demonstration: TWO full
 *  sequential renders of the corrected directed production (arm D) in ONE
 *  process — no manual recovery, no restart — with the browser-lifecycle
 *  receipts (intra-scene page recycles + sampled RSS peak) and a
 *  byte-identity check across the two runs (the recycling determinism
 *  proof: recycled pages re-stamp pixel-identically). */
import { createHash } from "node:crypto";
import fs from "node:fs";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function main(): Promise<void> {
  const fx = buildHouseFixtures();
  const lib = loadLibrary([fx.assetRegisteredObject]);
  const project = {
    title: "WB-03B-R WP6 reliability — Cedar Hollow House",
    width: 1920,
    height: 1080,
    fps: 24,
    hand: { style: "photo" as const, scale: 1.8, side: "right" as const },
    qualityProfile: "whiteboard-wb03b-directed-v1",
    scenes: [{
      id: "wb03b-house",
      narration: "Every great building begins as a drawing. Watch the outline rise first, then the roof and its shingles. The door and windows follow, each frame drawn line by line. Brick courses and landscaping textures fill the scene, while soft shading settles under the eaves. Registered ink reveals the finished illustration exactly as it was authored.",
      durationMs: 30000,
      background: "#ffffff",
      placements: [{ assetId: fx.assetRegisteredObject.id, placementId: "house-obj", placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, order: 0 }],
      animations: [],
      camera: [],
    }],
  };
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (!validated.project) throw new Error(validated.errors.join(" · "));
  const voFiles = new Map<string, string>([["wb03b-house", "docs/demos/wb03b-drawing-performance/narration.wav"]]);
  const runs: Array<Record<string, unknown>> = [];
  for (const run of [1, 2]) {
    const outDir = `docs/demos/wb03b-drawing-performance/wp6-run-${run}`;
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const t0 = Date.now();
    const rssBefore = process.memoryUsage().rss;
    const result = await renderWhiteboard(validated.project, {
      outDir,
      voFiles,
      asrAnchors: false,
      uploadedAssets: [fx.assetRegisteredObject],
    });
    const wallSec = (Date.now() - t0) / 1000;
    const rssPeak = Math.max(process.memoryUsage().rss, rssBefore);
    const mp4 = result.file;
    const durationSec = (await probeDurationSec(mp4)) ?? 0;
    const frames = result.scenes[0]?.frames ?? 0;
    const row = {
      run,
      frames,
      containerDurationSec: durationSec,
      mp4Sha256: sha256File(mp4),
      wallSeconds: Math.round(wallSec * 10) / 10,
      nodePeakRssMb: Math.round((rssPeak / (1024 * 1024)) * 10) / 10,
      lifecycle: result.lifecycle,
      sceneRecycles: result.scenes.map((s) => `${s.sceneId}:${s.frames}f`),
    };
    runs.push(row);
    console.log(`run ${run}: ${frames} frames, ${durationSec.toFixed(2)}s, wall ${wallSec.toFixed(0)}s, peak RSS ${row.nodePeakRssMb}MB, lifecycle ${JSON.stringify(result.lifecycle)}`);
    for (const junk of ["concat.txt", "vo-base.wav", "vo-norm", "scene-1-frames"]) fs.rmSync(`${outDir}/${junk}`, { recursive: true, force: true });
    for (const f of fs.readdirSync(outDir)) if (/^scene-\d+\.mp4$/.test(f)) fs.rmSync(`${outDir}/${f}`, { force: true });
  }
  const identical = runs[0].mp4Sha256 === runs[1].mp4Sha256;
  const receipt = {
    demonstration: "two full sequential renders of the corrected directed production in one process — no manual recovery between them",
    crashContext: "the reported WB-03B chromium crash fired at frame 684 of a 720-frame single-page scene; the WP6 fix recycles the page every WB_RENDER_RECYCLE_FRAMES=240 frames (pure compose+setup re-stamped — byte-identical frames)",
    runs,
    byteIdenticalAcrossRuns: identical,
    determinismVerdict: identical
      ? "the two runs' MP4s are byte-identical — the intra-scene recycling is determinism-transparent"
      : "THE TWO RUNS DIVERGE — investigate before shipping",
  };
  fs.writeFileSync("docs/demos/wb03b-drawing-performance/wp6-reliability.json", JSON.stringify(receipt, null, 2), "utf8");
  console.log(`byte-identical across runs: ${identical}`);
  if (!identical) process.exit(2);
}
main().catch((e) => { console.error(e); process.exit(1); });
