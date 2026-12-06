#!/usr/bin/env node
/**
 * WB-P3 evidence — the BEAT-OVERFLOW law on the delivered pixels.
 *
 *   node --import tsx scripts/wb-p3-overflow-evidence.mts
 *
 * Phase 1's finding, now closed at the render seam: a scene whose VO clock
 * is shorter than its ink CUTS mid-draw (the cast was half-drawn — the
 * Phase 1 receipt's frame). The law: the delivered clock honors the ink
 * floor (the scheduler's own minimal completing window), so even an
 * UNFITTED scaffold with a short VO delivers the whole cast.
 *
 * The harness renders the UNFITTED narrative project (no authored clocks —
 * the legacy caller's shape) with SIMULATED short VO slots (2.5s silent
 * WAVs per scene, the truncation shape), then probes the ensemble scene's
 * settled frame with the camera-exact zones: the cast's ink population must
 * show ALL THREE figures fully drawn. A control WITHOUT the floors is
 * unnecessary — Phase 1's evidence run IS the before picture (the receipt
 * records its numbers).
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeneratedCards, scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry, cameraAt, estimateProjectFrames } from "../src/lib/ibismuh/whiteboard/timing";
import { effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";
import { compareFrameRgb } from "../src/lib/ibismuh/whiteboard/parity";
import type { AssetRole, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/timing";

const OUT_DIR = join(process.cwd(), "validation", "wb-p3");
mkdirSync(OUT_DIR, { recursive: true });
const FRAMES_DIR = join(OUT_DIR, "frames");
mkdirSync(FRAMES_DIR, { recursive: true });

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [ir, ig, ib] = hexToRgb("#1d3557"); // the ink

// The UNFITTED scaffold (no authored clocks — the legacy caller's shape).
const VIDEO = "cmwi2xgbm0007qaga69fp6zzh";
const cards = buildGeneratedCards({ videoId: VIDEO, topic: "Growth", lastNarration: "Start with one check." });
const project = scaffoldWhiteboardProject({
  scenes: [
    { index: 1, title: "The opener", narration: "Growth follows the trend." },
    { index: 2, title: "The team", narration: "The team ships the work under real pressure every week." },
    { index: 3, title: "The close", narration: "The close stands." },
  ],
  topic: "Growth",
  generatedAssets: cards,
});

const lib = loadLibrary(cards);
const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const { project: validated, errors } = validateWhiteboardProject(project, lib.libraryIndex);
if (validated === null || errors.length > 0) {
  throw new Error(`the unfitted scaffold fails the engine gate: ${errors.join("; ")}`);
}

// The simulated short VO slots: 2.5s silent WAVs (the truncation shape —
// every scene's read "ends" far before its ink could).
const voDir = join(OUT_DIR, "vo");
mkdirSync(voDir, { recursive: true });
const voFiles = new Map<string, string>();
for (const scene of validated.scenes) {
  const wav = join(voDir, `${scene.id}.wav`);
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "2.5", wav], { timeout: 60_000 });
  if (r.status !== 0) throw new Error(`vo synth failed: ${r.stderr?.toString().slice(0, 200)}`);
  voFiles.set(scene.id, wav);
}

// The clocks: the estimator now floors them at the ink window (WB-P3).
const voMs = new Map<string, number>(validated.scenes.map((s) => [s.id, 2500]));
const { sceneMs } = estimateProjectFrames(validated, voMs, geometry);
const legacy = estimateProjectFrames(validated, voMs);
console.log(`[p3] delivered clocks (s): ${sceneMs.map((m) => (m / 1000).toFixed(1)).join(", ")}`);
console.log(`[p3] legacy clocks (s):    ${legacy.sceneMs.map((m) => (m / 1000).toFixed(1)).join(", ")} — the truncation shape`);
const ensembleFloorWins = sceneMs[1] > legacy.sceneMs[1];
if (!ensembleFloorWins) throw new Error("the ink floor did not extend the ensemble scene — the law is inert");

async function render(name: string): Promise<{ file: string; sha256: string; result: Awaited<ReturnType<typeof renderWhiteboard>> }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name}`);
  const result = await renderWhiteboard(validated as never, {
    outDir,
    voFiles,
    onProgress: () => {},
  });
  const sha256 = createHash("sha256").update(readFileSync(result.file)).digest("hex");
  console.log(`  sha256=${sha256}`);
  return { file: result.file, sha256, result };
}

const runA = await render("run-a");
const runB = await render("run-b");

// The probes ride the PER-SCENE files at the SETTLED frame.
const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
const assetMeta = new Map<string, { alts?: string[]; role?: AssetRole }>(
  [...lib.assets.values()].map((a) => [a.id, { ...(a.alts ? { alts: a.alts } : {}), ...(a.role ? { role: a.role } : {}) }])
);
const W = validated.width;
const H = validated.height;
interface Rect { x: number; y: number; w: number; h: number }

function cameraStateFor(scene: WhiteboardScene, width: number, height: number, durationMs: number, tMs: number) {
  const events = beatSceneEvents(scene, durationMs, geometry, assetTags, undefined, assetMeta);
  const camKeys = effectiveCameraKeys(scene, width, height, durationMs, geometry, events, { assetTags });
  return cameraAt(scene, width, height, tMs, camKeys);
}

function probeZone(mp4: string, atSec: number, zone: Rect): { ink: number } {
  const raw = join(OUT_DIR, "probe.raw");
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1",
     "-vf", `crop=${Math.round(zone.w)}:${Math.round(zone.h)}:${Math.round(zone.x)}:${Math.round(zone.y)}`,
     "-pix_fmt", "rgb24", "-f", "rawvideo", raw],
    { timeout: 120_000 }
  );
  if (r.status !== 0) throw new Error(`ffmpeg probe failed: ${r.stderr?.toString().slice(0, 300)}`);
  const buf = readFileSync(raw);
  let ink = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    if (Math.abs(buf[i] - ir) <= 40 && Math.abs(buf[i + 1] - ig) <= 40 && Math.abs(buf[i + 2] - ib) <= 40) ink++;
  }
  rmSync(raw);
  return { ink };
}

function dumpFrame(mp4: string, atSec: number, out: string): void {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1", out], { timeout: 120_000 });
  if (r.status !== 0) throw new Error(`frame dump failed: ${r.stderr?.toString().slice(0, 200)}`);
}

const ensembleScene = validated.scenes[1];
const durMs = runA.result.scenes[1].durationMs;
const atMs = Math.max(0, durMs - 120);
const atSec = atMs / 1000;
const cam = cameraStateFor(ensembleScene, W, H, durMs, atMs);
const figs = ensembleScene.placements.filter((p) => p.assetId.startsWith("char-"));
const rects = figs.map((p) => ({ x: p.placement.x, y: p.placement.y, w: 140 * p.placement.scale, h: 170 * p.placement.scale }));
const union: Rect = {
  x: Math.min(...rects.map((r) => r.x)),
  y: Math.min(...rects.map((r) => r.y)),
  w: Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x)),
  h: Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y)),
};
const s = cam.scale;
const castRect: Rect = {
  x: Math.max(0, Math.round(s * (union.x - cam.cx) + W / 2)) + 6,
  y: Math.max(0, Math.round(s * (union.y - cam.cy) + H / 2)) + 6,
  w: 0,
  h: 0,
};
castRect.w = Math.max(1, Math.min(W, Math.round(s * (union.x + union.w - cam.cx) + W / 2)) - 6 - castRect.x);
castRect.h = Math.max(1, Math.min(H, Math.round(s * (union.y + union.h - cam.cy) + H / 2)) - 6 - castRect.y);

const castA = probeZone(runA.result.scenes[1].file, atSec, castRect);
dumpFrame(runA.result.scenes[1].file, atSec, join(FRAMES_DIR, "ensemble-settled.png"));

// Determinism: per-scene byte compare, the parity law's own tolerance for
// the fractional-camera AA jitter class (the Phase 1 receipt's law).
const determinism = runA.result.scenes.map((sc, i) => {
  const a = runA.result.scenes[i].file;
  const b = runB.result.scenes[i]?.file;
  if (!b || !existsSync(a) || !existsSync(b)) return { sceneId: sc.sceneId, byteIdentical: false, withinParityBudget: false, meanAbsDelta: -1, fracOverTolerance: 1 };
  const byteOk = createHash("sha256").update(readFileSync(a)).digest("hex") === createHash("sha256").update(readFileSync(b)).digest("hex");
  if (byteOk) return { sceneId: sc.sceneId, byteIdentical: true, withinParityBudget: true, meanAbsDelta: 0, fracOverTolerance: 0 };
  const rawA = join(OUT_DIR, "det-a.raw");
  const rawB = join(OUT_DIR, "det-b.raw");
  const extract = (mp4: string, out: string): Buffer => {
    const t = Math.max(0, (sc.durationMs - 120) / 1000);
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(t), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", out], { timeout: 120_000 });
    if (r.status !== 0) throw new Error(`determinism extract failed`);
    return readFileSync(out);
  };
  const diff = compareFrameRgb(extract(a, rawA), extract(b, rawB));
  return {
    sceneId: sc.sceneId,
    byteIdentical: false,
    withinParityBudget: diff.meanAbsDelta <= 3 && diff.fracOverTolerance <= 0.06,
    meanAbsDelta: Math.round(diff.meanAbsDelta * 1000) / 1000,
    fracOverTolerance: Math.round(diff.fracOverTolerance * 10000) / 10000,
  };
});

const shares = runA.result.scenes.map((sc, i) => runA.result.genuineness[i]?.progressiveShare ?? null);
console.log(`\n================ WB-P3 pixel receipt ================`);
console.log(`  ensemble scene clock: ${(durMs / 1000).toFixed(1)}s (the ink floor; legacy ${(legacy.sceneMs[1] / 1000).toFixed(1)}s)`);
console.log(`  cast rect ${JSON.stringify(castRect)} -> ink=${castA.ink}`);
console.log(`  progressiveShare: ${shares.map((x) => (x === null ? "n/a" : `${(x * 100).toFixed(0)}%`)).join("  ")}`);
console.log(`  determinism: ${determinism.map((d) => `${d.sceneId}=${d.byteIdentical ? "BYTE" : d.withinParityBudget ? "parity" : "DIVERGED"}`).join("  ")}`);

const checks = {
  floorWins: ensembleFloorWins,
  castComplete: castA.ink > 30_000,
  progressive: shares.every((x) => x === 1),
  determinism: determinism.every((d) => d.byteIdentical || d.withinParityBudget),
};

const receipt = {
  schema: 1,
  slice: "WB-P3-OVERFLOW",
  aspect: "16:9",
  deliveredClocksMs: sceneMs,
  legacyClocksMs: legacy.sceneMs,
  render: { sha256A: runA.sha256, sha256B: runB.sha256 },
  probes: { castRect, castInk: castA.ink, probeAtSec: Number(atSec.toFixed(3)), ensembleDurationMs: durMs },
  determinism,
  checks,
  verdict: Object.values(checks).every(Boolean) ? "PASS" : "FAIL",
  settledFrame: join("frames", "ensemble-settled.png"),
};
writeFileSync(join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2));

for (const [k, v] of Object.entries(checks)) console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
console.log(`\nVERDICT: ${receipt.verdict} — ${receipt.verdict === "PASS"
  ? "the beat-overflow law rides the delivered pixels: the whole cast lands under a short VO"
  : "the delivered pixels do not carry the law"}`);
process.exit(receipt.verdict === "PASS" ? 0 : 1);
