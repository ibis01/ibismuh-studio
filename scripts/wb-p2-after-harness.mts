#!/usr/bin/env node
/**
 * WB-P2 AFTER harness — the closing receipt of the competitive-standard
 * programme.
 *
 *   node --import tsx scripts/wb-p2-after-harness.mts
 *
 * Two renders, one receipt:
 *
 * 1. THE FROZEN BASELINE RE-RENDER — the P2-0 definition exactly as it
 *    shipped, re-rendered at 16:9. The receipt's law: the sha256 must be
 *    IDENTICAL to the committed baseline (19b3eb81…) — the library grew by
 *    three packs, but the frozen scenes reference the same ids, so any
 *    difference is a regression, loudly.
 *
 * 2. THE AFTER RENDER — the SAME six corpus classes re-authored WITH the
 *    new supply (the characters, the room kit, the diagram grammar, the
 *    diegetic counter, the attached emotion marks). Rendered, blind-clipped,
 *    packaged (opaque keys, operator-only private map). The human blind
 *    votes remain PENDING — the honesty law; the kit exists so the gate can
 *    run.
 *
 * Artifacts: validation/wb-p2/after/final.mp4 + receipt.json +
 * blind-review/{package,private,clips}. The BEFORE picture stays untouched.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildP2BenchmarkProject, P2_SCENE_CLASS, P2_SCENE_IDS } from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";
import { validateWhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildBlindReviewPackage } from "../src/lib/ibismuh/whiteboard/blind-review";

const execFileAsync = promisify(execFile);
const OUT_DIR = join(process.cwd(), "validation", "wb-p2");
const FROZEN_DIR = join(OUT_DIR, "16x9-frozen-check");
const AFTER_DIR = join(OUT_DIR, "after");
const BR_DIR = join(AFTER_DIR, "blind-review");
const CLIPS_DIR = join(BR_DIR, "clips");

// The committed P2-0 baseline sha (docs/baselines/wb-p2-0-baseline-2026-12-04.json).
const BASELINE_SHA = "19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b";

mkdirSync(FROZEN_DIR, { recursive: true });
mkdirSync(CLIPS_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. The frozen baseline re-render (the regression gate).
// ---------------------------------------------------------------------------
console.log("[after] 1/2 re-rendering the FROZEN P2-0 definition (the regression gate)");
const frozen = await renderWhiteboard(buildP2BenchmarkProject("16:9") as never, {
  outDir: FROZEN_DIR,
  onProgress: () => {},
});
const frozenSha = createHash("sha256").update(readFileSync(frozen.file)).digest("hex");
console.log(`  frozen sha256 = ${frozenSha}`);
const frozenOk = frozenSha === BASELINE_SHA;
console.log(`  baseline      = ${BASELINE_SHA}`);
console.log(frozenOk ? "  IDENTICAL — the frozen baseline survives the library growth (zero regression)"
  : "  DIVERGED — the frozen definition changed under the new library: A REGRESSION, FIX BEFORE PROCEEDING");

// ---------------------------------------------------------------------------
// 2. The AFTER render — the same six classes with the new supply.
// ---------------------------------------------------------------------------
console.log("\n[after] 2/2 rendering the AFTER harness (the six classes with the new supply)");

function afterScenes(): WhiteboardScene[] {
  const base = buildP2BenchmarkProject("16:9");
  const byId = (id: string): WhiteboardScene => {
    const s = base.scenes.find((x) => x.id === id);
    if (!s) throw new Error(`the frozen harness lost its ${id} scene`);
    return s;
  };
  return [
    // boardroom: the presenter AT a furnished board, the diegetic counter on it
    {
      ...byId("p2-boardroom"),
      placements: [
        { assetId: "ground-line", placement: { x: 100, y: 900, scale: 4.0, rotateDeg: 0 }, order: 1 },
        { assetId: "presentation-board", placement: { x: 640, y: 200, scale: 3.0, rotateDeg: 0 }, order: 2 },
        { assetId: "char-present", placement: { x: 380, y: 420, scale: 2.2, rotateDeg: 0 }, order: 3 },
        { assetId: "desk-side", placement: { x: 1350, y: 720, scale: 2.2, rotateDeg: 0 }, order: 4 },
        { assetId: "chair-side", placement: { x: 1180, y: 640, scale: 1.8, rotateDeg: 0 }, order: 5 },
        { assetId: "shelf-books", placement: { x: 100, y: 620, scale: 1.8, rotateDeg: 0 }, order: 6 },
        { assetId: "plant-pot", placement: { x: 1680, y: 700, scale: 1.6, rotateDeg: 0 }, order: 7 },
        { assetId: "counter-display", placement: { x: 700, y: 590, scale: 1.6, rotateDeg: 0 }, order: 8 },
      ],
    },
    // machine: the gears WITH the diegetic counter drawn as part of the machine
    {
      ...byId("p2-machine"),
      placements: [
        { assetId: "flow-steps", placement: { x: 144, y: 396, scale: 1.8, rotateDeg: 0 }, order: 1 },
        { assetId: "arrow-curve", placement: { x: 600, y: 456, scale: 1.0, rotateDeg: 0 }, order: 2 },
        { assetId: "gear", placement: { x: 840, y: 360, scale: 2.2, rotateDeg: 0 }, order: 3 },
        { assetId: "gear-cog", placement: { x: 1200, y: 264, scale: 1.6, rotateDeg: 0 }, order: 4 },
        { assetId: "computer-screen", placement: { x: 1680, y: 396, scale: 1.5, rotateDeg: 0 }, order: 5 },
        { assetId: "counter-display", placement: { x: 870, y: 620, scale: 1.7, rotateDeg: 0 }, order: 6 },
      ],
    },
    // network: nodes + medallions INSIDE a dashed cluster box, elbow connectors between
    {
      ...byId("p2-network"),
      placements: [
        { assetId: "dashed-box", placement: { x: 160, y: 220, scale: 2.2, rotateDeg: 0 }, order: 1 },
        { assetId: "cloud-server", placement: { x: 260, y: 320, scale: 1.8, rotateDeg: 0 }, order: 2 },
        { assetId: "medallion-avatar", placement: { x: 520, y: 440, scale: 1.0, rotateDeg: 0 }, order: 3 },
        { assetId: "computer-screen", placement: { x: 900, y: 300, scale: 1.8, rotateDeg: 0 }, order: 4 },
        { assetId: "smartphone-wb", placement: { x: 1350, y: 260, scale: 1.8, rotateDeg: 0 }, order: 5 },
        { assetId: "elbow-connector", placement: { x: 680, y: 340, scale: 1.6, rotateDeg: 0 }, order: 6 },
        { assetId: "elbow-connector", placementId: "after-elbow-2", placement: { x: 1160, y: 320, scale: 1.6, rotateDeg: 0 }, order: 7 },
        { assetId: "chat-bubbles", placement: { x: 980, y: 640, scale: 1.8, rotateDeg: 0 }, order: 8 },
      ],
    },
    // conversation: TWO FIGURES with the speech between them (the speech bubble
    // attached to the explainer — L12's attach law on the conversation class)
    {
      ...byId("p2-conversation"),
      placements: [
        { assetId: "char-explain", placement: { x: 500, y: 380, scale: 2.2, rotateDeg: 0 }, order: 1 },
        { assetId: "chat-bubbles", placement: { x: 880, y: 300, scale: 3.0, rotateDeg: 0 }, order: 2 },
        { assetId: "fx-speech-bubble", placementId: "conv-bubble", placement: { x: 0, y: 0, scale: 1.8, rotateDeg: 0 }, order: 3, attach: { to: "char-explain", dx: 40, dy: -120 } },
        { assetId: "char-listen", placement: { x: 1250, y: 380, scale: 2.2, rotateDeg: 0 }, order: 4 },
      ],
    },
    // family: the family IS there, on a ground line, under the sun
    {
      ...byId("p2-family"),
      placements: [
        { assetId: "ground-line", placement: { x: 160, y: 920, scale: 3.8, rotateDeg: 0 }, order: 1 },
        { assetId: "char-family-hands", placement: { x: 700, y: 420, scale: 2.6, rotateDeg: 0 }, order: 2 },
        { assetId: "home-house", placement: { x: 300, y: 380, scale: 2.4, rotateDeg: 0 }, order: 3 },
        { assetId: "sun-nature", placement: { x: 1450, y: 180, scale: 1.8, rotateDeg: 0 }, order: 4 },
        { assetId: "heart-main", placement: { x: 1320, y: 620, scale: 1.5, rotateDeg: 0 }, order: 5 },
      ],
    },
    // emotion: the marks hang AT the character (the attach law)
    {
      ...byId("p2-emotion"),
      placements: [
        { assetId: "char-wave", placement: { x: 900, y: 300, scale: 2.2, rotateDeg: 0 }, order: 1 },
        { assetId: "fx-sweat-drop", placementId: "emo-drop", placement: { x: 0, y: 0, scale: 1.3, rotateDeg: 0 }, order: 2, attach: { to: "char-wave", dx: -120, dy: -10 } },
        { assetId: "fx-tick", placementId: "emo-tick", placement: { x: 0, y: 0, scale: 1.3, rotateDeg: 0 }, order: 3, attach: { to: "char-wave", dx: 210, dy: -150 } },
        { assetId: "fx-speech-bubble", placementId: "emo-bubble", placement: { x: 0, y: 0, scale: 1.6, rotateDeg: 0 }, order: 4, attach: { to: "char-wave", dx: 40, dy: -120 } },
      ],
    },
  ];
}

const afterProject = {
  ...buildP2BenchmarkProject("16:9"),
  title: "WB-P2 AFTER harness — the six corpus classes with the new supply",
  scenes: afterScenes(),
};

const lib = loadLibrary();
const { errors } = validateWhiteboardProject(afterProject, lib.libraryIndex);
if (errors.length > 0) throw new Error(`the AFTER harness fails the engine gate: ${errors.join("; ")}`);
console.log("  engine gate: PASS");

if (existsSync(join(OUT_DIR, "after", "receipt.json"))) {
  throw new Error(`${join(OUT_DIR, "after", "receipt.json")} exists — the AFTER receipt is a RECORD. Delete it BY HAND to re-run.`);
}
const result = await renderWhiteboard(afterProject as never, { outDir: AFTER_DIR, onProgress: () => {} });
const finalFile = result.file;
const afterSha = createHash("sha256").update(readFileSync(finalFile)).digest("hex");
const bytes = statSync(finalFile).size;
const probe = await execFileAsync(
  "ffprobe",
  ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames,avg_frame_rate,duration", "-of", "json", finalFile],
  { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
);
const stream = JSON.parse(probe.stdout).streams[0];
console.log(`\n  delivered: ${finalFile}`);
console.log(`  ${stream.nb_read_frames} frames @ ${stream.avg_frame_rate}, ${Number(stream.duration).toFixed(3)}s, ${bytes} bytes`);
console.log(`  sha256 = ${afterSha}`);

// The blind kit on the delivered clock.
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
  subjectIdentity: `WB-P2 AFTER 16x9|${afterSha}`,
  scenes: clips,
  createdAt: new Date().toISOString(),
});
writeFileSync(join(BR_DIR, "package.json"), JSON.stringify(built.pkg, null, 2));
writeFileSync(join(BR_DIR, "private.json"), JSON.stringify(built.privateMap, null, 2));

const receipt = {
  schema: 1,
  slice: "WB-P2-AFTER",
  aspect: "16:9",
  frozenCheck: { sha256: frozenSha, baseline: BASELINE_SHA, identical: frozenOk },
  project: { title: afterProject.title, scenes: result.scenes.map((s) => s.sceneId) },
  render: {
    file: finalFile,
    sha256: afterSha,
    bytes,
    frames: Number(stream.nb_read_frames),
    fps: stream.avg_frame_rate,
    durationSec: Number(stream.duration),
    scenes: result.scenes.map((s) => ({ sceneId: s.sceneId, durationMs: s.durationMs, frames: s.frames })),
    genuineness: result.scenes.map((s, i) => ({
      sceneId: s.sceneId,
      progressiveShare: result.genuineness[i]?.progressiveShare ?? null,
    })),
  },
  blind: {
    package: join(BR_DIR, "package.json"),
    privateMap: join(BR_DIR, "private.json"),
    clips: clips.length,
    votes: "PENDING — the gate exists; human judges have not voted (the honesty law)",
  },
  corpusClasses: P2_SCENE_IDS.map((id) => ({ sceneId: id, corpusClass: P2_SCENE_CLASS[id] })),
};
writeFileSync(join(AFTER_DIR, "receipt.json"), JSON.stringify(receipt, null, 2));

console.log("\n================ WB-P2 AFTER receipt ================");
for (const [i, s] of result.scenes.entries()) {
  const g = result.genuineness[i];
  console.log(`  ${s.sceneId}  clock ${(s.durationMs / 1000).toFixed(1)}s  frames ${s.frames}  progressiveShare ${g ? `${(g.progressiveShare * 100).toFixed(0)}%` : "n/a"}`);
}
console.log("\nBLIND PACKAGE: the judge kit is cut on the AFTER clock.");
console.log(`  package : ${join(BR_DIR, "package.json")}`);
console.log(`  private : ${join(BR_DIR, "private.json")}  (OPERATOR ONLY)`);
console.log("  votes   : PENDING (human judges — the honesty law)");
console.log(`\nfrozen-check: ${frozenOk ? "PASS (byte-identical to the committed baseline)" : "FAIL (regression)"}`);
console.log(`receipt: ${join(AFTER_DIR, "receipt.json")}`);

if (!frozenOk) process.exit(1);
