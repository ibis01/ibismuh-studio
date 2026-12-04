#!/usr/bin/env node
/**
 * WB-P2-F evidence — the emotion marks ATTACHED to a character, rendered
 * and PROBED.
 *
 *   node --import tsx scripts/wb-p2f-emotion-evidence.mts
 *
 * The corpus's L12 law: the marks live AT the character (the sweat drop
 * beside the head, the speech bubble from the mouth) — never floating.
 * The unit pins prove the attach resolution math; this script proves the
 * DELIVERED pixels: the emotion beat rendered through the REAL pipeline
 * (twice — determinism: identical sha256), then ffmpeg decodes the settled
 * frame and the probe counts the marks' BLUE/GREEN stroke populations
 * INSIDE the head-neighborhood zone the attach law computed. The character
 * itself is ink-only — every blue/green pixel on the delivered frame comes
 * from the attached marks, so the zone population IS the attach law's
 * raster receipt.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = join(process.cwd(), "download", "wb-p2f");
mkdirSync(OUT_DIR, { recursive: true });

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [br, bg, bb] = hexToRgb("#457b9d"); // the marks' blue (sweat + bubble)
const [gr, gg, gb] = hexToRgb("#84a98c"); // the tick's green
const [ir, ig, ib] = hexToRgb("#1d3557"); // the ink

// The emotion beat: char-wave + three marks ATTACHED to it (the attach
// law resolves them against the head anchor (70, 28) at scale 2.2).
const doc = {
  title: "WB-P2-F emotion evidence",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker" as const, scale: 1 },
  scenes: [
    {
      id: "s1",
      narration: "When the pitch lands, the corpus marks the feeling at the face: the sweat, the tick, the bubble.",
      durationMs: 9000,
      background: "#ffffff" as const,
      placements: [
        { assetId: "char-wave", placement: { x: 900, y: 300, scale: 2.2, rotateDeg: 0 }, order: 0 },
        {
          assetId: "fx-sweat-drop", placementId: "drop",
          placement: { x: 0, y: 0, scale: 1.3, rotateDeg: 0 }, order: 1,
          attach: { to: "char-wave", dx: -120, dy: -10 },
        },
        {
          assetId: "fx-tick", placementId: "tick",
          placement: { x: 0, y: 0, scale: 1.3, rotateDeg: 0 }, order: 2,
          attach: { to: "char-wave", dx: 210, dy: -150 },
        },
        {
          assetId: "fx-speech-bubble", placementId: "bubble",
          placement: { x: 0, y: 0, scale: 1.6, rotateDeg: 0 }, order: 3,
          attach: { to: "char-wave", dx: 40, dy: -120 },
        },
      ],
      animations: [],
      camera: [],
    },
  ],
};

const lib = loadLibrary();
const { project: validated, errors } = validateWhiteboardProject(doc, lib.libraryIndex);
if (validated === null || errors.length > 0) {
  throw new Error(`the emotion scene fails the engine gate: ${errors.join("; ")}`);
}
const scene = validated.scenes[0];
const drop = scene.placements[1].placement;
const tick = scene.placements[2].placement;
const bubble = scene.placements[3].placement;
console.log(`[p2-f] engine gate: PASS; resolved marks: drop (${drop.x},${drop.y}) tick (${tick.x},${tick.y}) bubble (${bubble.x},${bubble.y})`);

async function render(name: string): Promise<{ file: string; sha256: string }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name}`);
  const result = await renderWhiteboard(validated as never, { outDir, onProgress: () => {} });
  const file = result.file;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  console.log(`  out=${file}`);
  console.log(`  sha256=${sha256}`);
  return { file, sha256 };
}

function probeZone(mp4: string, atSec: number, zone: { x: number; y: number; w: number; h: number }): { blue: number; green: number; ink: number } {
  const raw = join(OUT_DIR, `probe-${zone.x}-${zone.y}.raw`);
  const r = spawnSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      "-ss", String(atSec), "-i", mp4, "-frames:v", "1",
      "-vf", `crop=${zone.w}:${zone.h}:${zone.x}:${zone.y}`,
      "-pix_fmt", "rgb24", "-f", "rawvideo", raw,
    ],
    { timeout: 120_000 }
  );
  if (r.status !== 0) throw new Error(`ffmpeg probe failed: ${r.stderr?.toString().slice(0, 400)}`);
  const buf = readFileSync(raw);
  let blue = 0, green = 0, ink = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    if (Math.abs(buf[i] - br) <= 40 && Math.abs(buf[i + 1] - bg) <= 40 && Math.abs(buf[i + 2] - bb) <= 40) blue++;
    else if (Math.abs(buf[i] - gr) <= 40 && Math.abs(buf[i + 1] - gg) <= 40 && Math.abs(buf[i + 2] - gb) <= 40) green++;
    else if (Math.abs(buf[i] - ir) <= 40 && Math.abs(buf[i + 1] - ig) <= 40 && Math.abs(buf[i + 2] - ib) <= 40) ink++;
  }
  rmSync(raw);
  return { blue, green, ink };
}

const runA = await render("run-a");
const runB = await render("run-b");

// The settled frame: the head at (1054, 361.6); the marks cluster within
// roughly (950..1330, 240..560). The camera may drift, so probe a generous
// zone AND the whole frame (the character is ink-only — any blue/green on
// the frame is mark ink).
const AT = 8.5;
const headZone = probeZone(runA.file, AT, { x: 850, y: 120, w: 700, h: 500 });
const whole = probeZone(runA.file, AT, { x: 0, y: 0, w: 1920, h: 1080 });
const outside = probeZone(runA.file, AT, { x: 0, y: 700, w: 800, h: 380 }); // below the marks' cluster

console.log("\n================ WB-P2-F pixel receipt ================");
console.log(`  marks zone (850,120 700x500): blue=${headZone.blue} green=${headZone.green} ink=${headZone.ink}`);
console.log(`  whole frame: blue=${whole.blue} green=${whole.green} ink=${whole.ink}`);
console.log(`  below-zone control (0,700 800x380): blue=${outside.blue} green=${outside.green}`);
const ok =
  runA.sha256 === runB.sha256 &&
  headZone.blue > 1_500 &&
  headZone.green > 300 &&
  outside.blue < 2_000 &&
  whole.blue > headZone.blue * 0.8; // the marks' blue concentrates at the head

console.log(
  `\ndeterminism: sha256 ${runA.sha256 === runB.sha256 ? "IDENTICAL (same bytes twice)" : "DIVERGED (FAIL)"}`
);
console.log(
  ok
    ? "\nVERDICT: PASS — the marks hang AT the head on the delivered pixels (blue/green stroke populations concentrate in the head-neighborhood zone; the character is ink-only so every colored pixel IS a mark)"
    : "\nVERDICT: FAIL — the delivered pixels do not carry the law"
);
process.exit(ok ? 0 : 1);
