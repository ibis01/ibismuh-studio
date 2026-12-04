#!/usr/bin/env node
/**
 * WB-P2-0 — the corpus-matched baseline: RENDER + blind package + receipt.
 *
 *   node --import tsx scripts/wb-p2-0-baseline.mts
 *
 * Renders the six corpus-class scenes (p2-benchmark-scenarios.ts) through
 * the REAL renderWhiteboard pipeline at 16:9 (the reference corpus's own
 * register), cuts one blind clip per scene on its delivered clock, writes
 * the blind judge package (opaque keys, scrambled order), and prints the
 * before-receipt: per-scene delivered clocks, frame counts, sha256, the
 * drawing-genuineness shares, and the honest gap annotation the unit
 * battery pins as data. Human votes are PENDING by definition — the
 * package exists so the gate can run; the receipt says so.
 *
 * Artifacts (validation/wb-p2/):
 *   16x9/final.mp4          — the delivered baseline video (silent, s64 law)
 *   receipt.json            — the machine-readable receipt (render + clips)
 *   blind-review/package.json — the judge sheet (opaque keys)
 *   blind-review/private.json — itemKey→sceneKey (OPERATOR ONLY)
 *   blind-review/clips/*.mp4  — one clip per scene
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import {
  P2_ASPECTS,
  P2_SCENE_CLASS,
  P2_SCENE_IDS,
  buildP2BenchmarkProject,
  p2TotalDurationMs,
} from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildBlindReviewPackage } from "../src/lib/ibismuh/whiteboard/blind-review";

const execFileAsync = promisify(execFile);
const OUT_DIR = join(process.cwd(), "validation", "wb-p2");
const RENDER_DIR = join(OUT_DIR, "16x9");
const BR_DIR = join(OUT_DIR, "blind-review");
const CLIPS_DIR = join(BR_DIR, "clips");
const RECEIPT_PATH = join(OUT_DIR, "receipt.json");

mkdirSync(RENDER_DIR, { recursive: true });
mkdirSync(CLIPS_DIR, { recursive: true });

if (existsSync(RECEIPT_PATH)) {
  throw new Error(
    `${RECEIPT_PATH} already exists — the baseline receipt is a RECORD (the before picture every slice is measured against). Delete it BY HAND if you truly intend to re-baseline.`
  );
}

const project = buildP2BenchmarkProject("16:9");
const { width, height } = P2_ASPECTS["16:9"];
console.log(`[p2-0] rendering ${project.scenes.length} corpus-class scenes at ${width}x${height}@${project.fps}`);
console.log(`[p2-0] expected total clock: ${(p2TotalDurationMs() / 1000).toFixed(1)}s (silent baseline, s64 law)`);

const t0 = Date.now();
const result = await renderWhiteboard(project as never, {
  outDir: RENDER_DIR,
  onProgress: () => {},
});
const wallMs = Date.now() - t0;
const finalFile = result.file;
if (!existsSync(finalFile)) throw new Error(`render completed but ${finalFile} is missing`);
const finalBytes = statSync(finalFile).size;
const sha256 = createHash("sha256").update(readFileSync(finalFile)).digest("hex");

// ffprobe the delivered file: real duration + real frame count.
const probe = await execFileAsync(
  "ffprobe",
  ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames,width,height,avg_frame_rate,duration", "-of", "json", finalFile],
  { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
);
const stream = JSON.parse(probe.stdout).streams[0];
const frames = Number(stream.nb_read_frames);
const measuredDurationSec = Number(stream.duration);
const measuredFps = stream.avg_frame_rate;

console.log(`\n[p2-0] delivered: ${finalFile}`);
console.log(`[p2-0] ${frames} frames @ ${measuredFps}, measured ${measuredDurationSec?.toFixed(3)}s, ${finalBytes} bytes`);
console.log(`[p2-0] sha256 ${sha256}`);
console.log(`[p2-0] render wall time ${(wallMs / 1000).toFixed(1)}s`);

// Cut one blind clip per scene on its delivered clock (the render's own
// numbers — the same law the wb-blind-review CLI rides).
const clips: { sceneKey: string; clipPath: string; durationSec: number }[] = [];
let t = 0;
for (const [i, s] of result.scenes.entries()) {
  const durSec = Math.max(0.5, s.durationMs / 1000);
  const clipPath = join(CLIPS_DIR, `scene-${i + 1}-src.mp4`);
  await execFileAsync(
    "ffmpeg",
    ["-y", "-v", "error", "-ss", t.toFixed(3), "-i", finalFile, "-t", durSec.toFixed(3), "-c", "copy", clipPath],
    { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
  );
  clips.push({ sceneKey: s.sceneId, clipPath: `clips/scene-${i + 1}-src.mp4`, durationSec: durSec });
  t += durSec;
}

const built = buildBlindReviewPackage({
  subjectIdentity: `WB-P2 corpus baseline 16x9|${sha256}`,
  scenes: clips,
  createdAt: new Date().toISOString(),
});
const pkgPath = join(BR_DIR, "package.json");
const privPath = join(BR_DIR, "private.json");
writeFileSync(pkgPath, JSON.stringify(built.pkg, null, 2));
writeFileSync(privPath, JSON.stringify(built.privateMap, null, 2));

// The receipt — the machine-readable before picture.
const receipt = {
  schema: 1,
  slice: "WB-P2-0",
  aspect: "16:9",
  project: { title: project.title, scenes: result.scenes.map((s) => s.sceneId) },
  render: {
    file: finalFile,
    sha256,
    bytes: finalBytes,
    frames,
    fps: measuredFps,
    durationSec: measuredDurationSec,
    wallMs,
    scenes: result.scenes.map((s) => ({ sceneId: s.sceneId, durationMs: s.durationMs, frames: s.frames })),
    audio: result.audio,
  },
  genuineness: result.scenes.map((s, i) => ({
    sceneId: s.sceneId,
    durationMs: s.durationMs,
    progressiveShare: result.genuineness[i]?.progressiveShare ?? null,
    progressiveStrokes: result.genuineness[i]?.progressiveStrokes ?? null,
    maskWipeTexts: result.genuineness[i]?.maskWipeTexts ?? null,
    fadedReveals: result.genuineness[i]?.fadedReveals ?? null,
  })),
  blind: {
    package: pkgPath,
    privateMap: privPath,
    clips: clips.length,
    votes: "PENDING — the gate exists; human judges have not voted (the honesty law)",
  },
  corpusClasses: P2_SCENE_IDS.map((id) => ({ sceneId: id, corpusClass: P2_SCENE_CLASS[id] })),
};
writeFileSync(RECEIPT_PATH, JSON.stringify(receipt, null, 2));

// The stdout before-receipt.
console.log("\n================ WB-P2-0 before-receipt ================");
for (const [i, s] of result.scenes.entries()) {
  const g = result.genuineness[i];
  console.log(
    `  ${s.sceneId}  clock ${(s.durationMs / 1000).toFixed(1)}s  frames ${s.frames}  progressiveShare ${g ? `${(g.progressiveShare * 100).toFixed(0)}%` : "n/a"}`
  );
}
console.log("\ncorpus class → composed with (today's library):");
for (const id of P2_SCENE_IDS) {
  console.log(`  ${P2_SCENE_CLASS[id].padEnd(24)} scene ${id}`);
}
console.log("\nBLIND PACKAGE: the judge kit is cut (opaque keys, scrambled order).");
console.log(`  package : ${pkgPath}`);
console.log(`  private : ${privPath}  (OPERATOR ONLY — never distribute)`);
console.log("  votes   : PENDING (human judges)");
console.log(`\nreceipt: ${RECEIPT_PATH}`);
console.log("This is the BEFORE picture. Every P2 slice re-renders THIS harness and re-runs THIS gate.");
