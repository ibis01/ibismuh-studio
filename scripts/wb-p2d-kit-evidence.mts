#!/usr/bin/env node
/**
 * WB-P2-D evidence — the environment + diagram kits rendered and PROBED.
 *
 *   node --import tsx scripts/wb-p2d-kit-evidence.mts
 *
 * The P2-0 before-receipt's L3/L10 verdicts — ZERO furniture, ZERO diagram
 * primitives — are superseded by the S-PAK-4 kit. This script composes the
 * corpus's OWN scenes with the kit (an OFFICE scene: presenter, board,
 * desk, chair, shelf, plant, ground line, the diegetic counter; a
 * NETWORK-DIAGRAM scene: dashed group box around a node cluster, elbow
 * connectors between nodes, medallion avatars), gates them through the
 * engine, renders through the REAL pipeline TWICE (determinism: identical
 * sha256), and probes the delivered ink against the P2-0 baseline's same
 * corpus classes — the kit's strokes ARE the delta.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = join(process.cwd(), "download", "wb-p2d");
mkdirSync(OUT_DIR, { recursive: true });

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [ir, ig, ib] = hexToRgb("#1d3557"); // the house ink

function officeScene(): WhiteboardScene {
  return {
    id: "p2d-office",
    narration:
      "The presenter walks to the board: the desk, the chair, the shelf, the plant — and the counter on the board reads the number the whole meeting is about.",
    durationMs: 10000,
    background: "#ffffff",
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
    animations: [],
    camera: [],
  };
}

function networkScene(): WhiteboardScene {
  return {
    id: "p2d-network",
    narration:
      "One cluster holds the servers and the people; the connectors carry the promises between the nodes — the mesh the product rides on.",
    durationMs: 14000,
    background: "#ffffff",
    placements: [
      { assetId: "dashed-box", placement: { x: 160, y: 220, scale: 2.2, rotateDeg: 0 }, order: 1 },
      { assetId: "cloud-server", placement: { x: 260, y: 320, scale: 1.8, rotateDeg: 0 }, order: 2 },
      { assetId: "medallion-avatar", placement: { x: 520, y: 440, scale: 1.0, rotateDeg: 0 }, order: 3 },
      { assetId: "computer-screen", placement: { x: 900, y: 300, scale: 1.8, rotateDeg: 0 }, order: 4 },
      { assetId: "smartphone-wb", placement: { x: 1350, y: 260, scale: 1.8, rotateDeg: 0 }, order: 5 },
      { assetId: "elbow-connector", placement: { x: 680, y: 340, scale: 1.6, rotateDeg: 0 }, order: 6 },
      { assetId: "elbow-connector", placementId: "p2d-elbow-2", placement: { x: 1160, y: 320, scale: 1.6, rotateDeg: 0 }, order: 7 },
      { assetId: "chat-bubbles", placement: { x: 980, y: 640, scale: 1.8, rotateDeg: 0 }, order: 8 },
    ],
    animations: [],
    camera: [],
  };
}

const project = {
  title: "WB-P2-D kit evidence — office + network-diagram with the kits",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker" as const, scale: 1 },
  scenes: [officeScene(), networkScene()],
};

const lib = loadLibrary();
const { errors } = validateWhiteboardProject(project, lib.libraryIndex);
if (errors.length > 0) throw new Error(`the kit scenes fail the engine gate: ${errors.join("; ")}`);
console.log(`[p2-d] engine gate: PASS (office + network-diagram, ${lib.assets.size} registered assets)`);

async function render(name: string): Promise<{ file: string; sha256: string }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name}`);
  const result = await renderWhiteboard(project as never, { outDir, onProgress: () => {} });
  const file = result.file;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  console.log(`  out=${file}`);
  console.log(`  sha256=${sha256} (${statSync(file).size} bytes)`);
  return { file, sha256 };
}

function probeInkFrame(mp4: string, atSec: number, tag: string): number {
  const raw = join(OUT_DIR, `probe-${tag}.raw`);
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", raw],
    { timeout: 120_000 }
  );
  if (r.status !== 0) throw new Error(`ffmpeg probe failed: ${r.stderr?.toString().slice(0, 400)}`);
  const buf = readFileSync(raw);
  let ink = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    if (Math.abs(buf[i] - ir) <= 40 && Math.abs(buf[i + 1] - ig) <= 40 && Math.abs(buf[i + 2] - ib) <= 40) ink++;
  }
  rmSync(raw);
  return ink;
}

const runA = await render("run-a");
const runB = await render("run-b");

const BASELINE = join(process.cwd(), "validation", "wb-p2", "16x9", "final.mp4");
if (!existsSync(BASELINE)) {
  throw new Error(`missing the P2-0 baseline at ${BASELINE} — run scripts/wb-p2-0-baseline.mts first`);
}
// The office scene settles at 9.5s (10s clock, everything drawn); the
// corpus's boardroom (office class) settles at 7.5s in the baseline. The
// network scene rides a 14s clock (its 45+ kit strokes — 26 dashes alone —
// need the room), spanning 10–24s GLOBAL, and settles at 23.5s global
// (13.5s scene-local); the corpus's network-diagram scene at 24.0s in the
// baseline (8s boardroom + 8.5s machine precede it there).
const OFFICE_AT = 9.5;
const NET_AT = 23.5;
const officeP2D = probeInkFrame(runA.file, OFFICE_AT, "office-p2d");
const officeBase = probeInkFrame(BASELINE, 7.5, "office-base"); // the baseline boardroom's settled end
const netP2D = probeInkFrame(runA.file, NET_AT, "net-p2d");
const netBase = probeInkFrame(BASELINE, 24.0, "net-base");

console.log("\n================ WB-P2-D pixel receipt ================");
console.log(`  office @${OFFICE_AT}s:     P2-D ink=${officeP2D}  P2-0 baseline (boardroom) ink=${officeBase}  (delta ${officeP2D - officeBase})`);
console.log(`  network @${NET_AT}s:       P2-D ink=${netP2D}  P2-0 baseline (network) ink=${netBase}  (delta ${netP2D - netBase})`);
const ok =
  runA.sha256 === runB.sha256 &&
  officeP2D > 40_000 &&
  officeP2D - officeBase > 8_000 &&
  netP2D > 20_000 &&
  netP2D - netBase > 4_000;

console.log(
  `\ndeterminism: sha256 ${runA.sha256 === runB.sha256 ? "IDENTICAL (same bytes twice)" : "DIVERGED (FAIL)"}`
);
console.log(
  ok
    ? "\nVERDICT: PASS — the delivered pixels carry the kits (the office and the network-diagram ride real kit stroke mass; the determinism pin holds)"
    : "\nVERDICT: FAIL — the delivered pixels do not carry the law"
);
process.exit(ok ? 0 : 1);
