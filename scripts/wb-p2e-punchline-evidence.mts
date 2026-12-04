#!/usr/bin/env node
/**
 * WB-P2-E evidence — the punchline ordering rendered and TIMELINE-PROBED.
 *
 *   node --import tsx scripts/wb-p2e-punchline-evidence.mts
 *
 * The unit pins prove the compiled-event order (the claim's ink, then the
 * accent that colors it, then the mark that punctuates it). This script
 * proves the DELIVERED TIMELINE: the accented scene rendered through the
 * REAL pipeline (twice — determinism: identical sha256), then ffmpeg
 * decodes frames across the emphasis beat's window and the probe finds the
 * FIRST frame where the accent hue population appears. The corpus's
 * punchline law on the actual delivered clock: the accent lands in the
 * beat's LATE half — it is the beat's final word, never a mid-sentence
 * color change.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { planBeats, compileBeats } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { ACCENT_CARRIER_IDS, loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = join(process.cwd(), "download", "wb-p2e");
mkdirSync(OUT_DIR, { recursive: true });

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [ar, ag, ab] = hexToRgb("#ff8800"); // the scene accent

const scene = {
  id: "s1",
  narration: "First, watch. Stand still and the counting frame is the whole point!",
  durationMs: 8000, // the explicit clock (the s64 law — no TTS dependency)
  accent: "#ff8800",
  background: "#ffffff" as const,
  placements: [
    { assetId: "abacus", placement: { x: 700, y: 500, scale: 1.4, rotateDeg: 0 }, order: 0 },
    { assetId: "char-stand", placement: { x: 1100, y: 400, scale: 1.4, rotateDeg: 0 }, order: 1 },
    { assetId: "fx-underline", placement: { x: 700, y: 700, scale: 1.2, rotateDeg: 0 }, order: 2 },
  ],
  animations: [],
  camera: [{ cx: 960, cy: 540, scale: 1, startMs: 0, durationMs: 0 }],
};
const project = {
  title: "WB-P2-E punchline evidence",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker" as const, scale: 1 },
  scenes: [scene],
};

// The compiled order (the same assertion the unit pins make, restated here
// against the production compile path).
const lib = loadLibrary();
const geo = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const meta = new Map(
  [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, accent: ACCENT_CARRIER_IDS.has(a.id) }])
);
const beats = planBeats(scene, { durationMs: 8000, geometry: geo, assetMeta: meta });
const emph = beats.find((b) => b.purpose === "emphasis");
if (!emph) throw new Error("the fixture lost its emphasis beat");
const events = compileBeats(beats, scene, 8000, geo, undefined, undefined, ACCENT_CARRIER_IDS);
const inkLast = Math.max(...events.filter((e) => e.type === "draw_path" && e.assetId === "char-stand").map((e) => e.startMs));
const accentFirst = Math.min(...events.filter((e) => e.type === "draw_path" && e.assetId === "abacus").map((e) => e.startMs));
const markFirst = Math.min(...events.filter((e) => e.type === "draw_path" && e.assetId === "fx-underline").map((e) => e.startMs));
console.log(`[p2-e] compiled order: ink last-start ${inkLast}ms < accent first ${accentFirst}ms < mark first ${markFirst}ms`);
if (!(inkLast < accentFirst && accentFirst <= markFirst)) {
  throw new Error("the compiled order does not carry the punchline law");
}

async function render(name: string): Promise<{ file: string; sha256: string }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name}`);
  const result = await renderWhiteboard(project as never, { outDir, onProgress: () => {} });
  const file = result.file;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  console.log(`  out=${file}`);
  console.log(`  sha256=${sha256}`);
  return { file, sha256 };
}

// Probe: the first timestamp (frame step 1/12s) where the accent hue
// population appears in the delivered MP4.
function firstAccentMs(mp4: string): number | null {
  const stepSec = 1 / 12;
  for (let t = 0; t < 8; t += stepSec) {
    const raw = join(OUT_DIR, "probe.raw");
    const r = spawnSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-ss", t.toFixed(3), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", raw],
      { timeout: 60_000 }
    );
    if (r.status !== 0) throw new Error(`ffmpeg probe failed at ${t}s: ${r.stderr?.toString().slice(0, 300)}`);
    const buf = readFileSync(raw);
    rmSync(raw);
    let accent = 0;
    for (let i = 0; i + 2 < buf.length; i += 3) {
      if (Math.abs(buf[i] - ar) <= 40 && Math.abs(buf[i + 1] - ag) <= 40 && Math.abs(buf[i + 2] - ab) <= 40) accent++;
    }
    if (accent > 500) return Math.round(t * 1000);
  }
  return null;
}

const runA = await render("run-a");
const runB = await render("run-b");
const firstAccent = firstAccentMs(runA.file);
const beatMid = Math.round((emph.startMs + emph.endMs) / 2);

console.log("\n================ WB-P2-E timeline receipt ================");
console.log(`  emphasis beat window: ${emph.startMs}–${emph.endMs}ms (mid ${beatMid}ms)`);
console.log(`  compiled order: ink last ${inkLast}ms → accent ${accentFirst}ms → mark ${markFirst}ms`);
console.log(`  DELIVERED: the accent hue first appears at ${firstAccent ?? "never (FAIL)"}ms`);
const ok =
  runA.sha256 === runB.sha256 &&
  firstAccent !== null &&
  firstAccent > beatMid &&
  firstAccent >= emph.startMs;

console.log(
  `\ndeterminism: sha256 ${runA.sha256 === runB.sha256 ? "IDENTICAL (same bytes twice)" : "DIVERGED (FAIL)"}`
);
console.log(
  ok
    ? "\nVERDICT: PASS — the accent lands in the beat's LATE half on the delivered clock (the punchline law on real pixels)"
    : "\nVERDICT: FAIL — the delivered timeline does not carry the law"
);
process.exit(ok ? 0 : 1);
