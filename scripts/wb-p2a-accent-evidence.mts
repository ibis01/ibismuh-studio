#!/usr/bin/env node
/**
 * WB-P2-A evidence — the scene-accent law rendered and PROBED.
 *
 *   node --import tsx scripts/wb-p2a-accent-evidence.mts
 *
 * The pin (test-unit) proves the compose string law. This script proves the
 * DELIVERED pixels: the same one-scene doc rendered twice (plain vs accent)
 * through the REAL renderWhiteboard pipeline, then ffmpeg decodes a
 * mid-drawing frame from each MP4 and the probe counts accent-hue vs
 * secondary-blue pixels. The receipt: the accent frame carries a real
 * accent population where the plain frame carries the pack's secondary
 * palette — the corpus's ONE-accent law on the actual delivered bytes.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";

const OUT_DIR = join(process.cwd(), "download", "wb-p2a");
mkdirSync(OUT_DIR, { recursive: true });

const ACCENT = "#ff8800"; // the corpus's Yum-Yum orange — deliberately OFF the pack palette
const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [ar, ag, ab] = hexToRgb(ACCENT);

const mkScene = (accent?: string) => ({
  id: "s1",
  narration: "The abacus counts what the hand places, and the rails carry the count across the frame.",
  background: "#ffffff" as const,
  ...(accent ? { accent } : {}),
  placements: [
    { assetId: "abacus", placement: { x: 500, y: 300, scale: 4, rotateDeg: 0 }, order: 0 },
    { assetId: "chart-line-up", placement: { x: 1100, y: 350, scale: 3.5, rotateDeg: 0 }, order: 1 },
  ],
  animations: [],
  camera: [],
});

const mkProject = (accent?: string) => ({
  title: accent ? "WB-P2-A accent evidence" : "WB-P2-A plain baseline",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker" as const, scale: 1 },
  scenes: [mkScene(accent)],
});

async function render(name: string, accent?: string): Promise<string> {
  const outDir = join(OUT_DIR, name.replace(/\.mp4$/, ""));
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name} (accent: ${accent ?? "none"})`);
  const result = await renderWhiteboard(mkProject(accent) as never, {
    outDir,
    onProgress: () => {},
  });
  const file = result.file;
  console.log(`  out=${file}`);
  return file;
}

// ffmpeg probe: count the pixels within a tolerance cube of a hue.
function probeFrame(mp4: string, atSec: number, label: string): { accentPx: number; bluePx: number; totalPx: number } {
  const raw = join(OUT_DIR, `probe-${label}.raw`);
  const r = spawnSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      "-ss", String(atSec),
      "-i", mp4,
      "-frames:v", "1",
      "-pix_fmt", "rgb24",
      "-f", "rawvideo",
      raw,
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );
  if (r.status !== 0 || !existsSync(raw)) {
    throw new Error(`ffmpeg frame extract failed: ${r.stderr?.toString().slice(0, 300)}`);
  }
  const buf = readFileSync(raw);
  let accentPx = 0;
  let bluePx = 0; // the pack's secondary BLUE #457b9d — what the accent replaces
  const [br, bg, bb] = hexToRgb("#457b9d");
  const near = (p: number, q: number, tol = 28) => Math.abs(p - q) <= tol;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    const R = buf[i];
    const G = buf[i + 1];
    const B = buf[i + 2];
    if (near(R, ar) && near(G, ag) && near(B, ab)) accentPx++;
    if (near(R, br) && near(G, bg) && near(B, bb)) bluePx++;
  }
  rmSync(raw);
  return { accentPx, bluePx, totalPx: Math.floor(buf.length / 3) };
}

const plainPath = await render("plain.mp4");
const accentedPath = await render("accent.mp4", ACCENT);

// Probe a frame mid-scene (all strokes landed — the full palette is visible).
const AT = 2.5;
const plainProbe = probeFrame(plainPath, AT, "plain");
const accentProbe = probeFrame(accentedPath, AT, "accent");

console.log("\n================ WB-P2-A pixel receipt ================");
console.log(`frame @ ${AT}s of the delivered MP4s (${plainProbe.totalPx} px sampled):`);
console.log(
  `  plain  : accent-hue px = ${plainProbe.accentPx}   secondary-blue px = ${plainProbe.bluePx}`
);
console.log(
  `  accent : accent-hue px = ${accentProbe.accentPx}   secondary-blue px = ${accentProbe.bluePx}`
);
const ok =
  accentProbe.accentPx > 1000 &&
  accentProbe.bluePx < plainProbe.bluePx &&
  plainProbe.bluePx > 1000;
console.log(
  ok
    ? "\nVERDICT: PASS — the delivered pixels carry the law (the accent population exists where the secondary palette was; the secondary collapsed)"
    : "\nVERDICT: FAIL — the delivered pixels do not carry the law"
);
console.log(`artifacts: ${plainPath}, ${accentedPath}`);
process.exit(ok ? 0 : 1);
