#!/usr/bin/env node
/**
 * WB-P2-B evidence — the paper registers rendered and PROBED.
 *
 *   node --import tsx scripts/wb-p2b-surface-evidence.mts
 *
 * The unit pins prove the compose string law. This script proves the
 * DELIVERED pixels: the P2-0 corpus baseline's boardroom scene rendered
 * once per paper register (plain control / cream / grey-grain / crumpled)
 * through the REAL renderWhiteboard pipeline, plus the determinism pin —
 * grey-grain rendered TWICE, sha256-identical. ffmpeg decodes a settled
 * frame from each MP4 and the probe counts the register's paper/tint
 * populations against the plain control. The corpus's L8 law on the
 * actual delivered bytes.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { WB_SURFACE_REGISTERS } from "../src/lib/ibismuh/whiteboard/wb-page";
import { buildP2BenchmarkProject } from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";
import { validateWhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = join(process.cwd(), "download", "wb-p2b");
mkdirSync(OUT_DIR, { recursive: true });

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const near = (p: number, q: number, tol = 2): boolean => Math.abs(p - q) <= tol;

// The P2-0 boardroom scene, re-papered per register (the surfaces ride the
// corpus baseline's own scenes — the same classes the gate judges).
function projectFor(surface?: string) {
  const base = buildP2BenchmarkProject("16:9");
  const scenes = base.scenes.map((s) =>
    s.id === "p2-boardroom"
      ? ({ ...s, ...(surface !== undefined ? { surface } : {}) } as WhiteboardScene)
      : s
  );
  return { ...base, scenes };
}

const lib = loadLibrary();
// Validate every papered variant through the engine gate before rendering.
for (const surface of ["plain", "cream", "grey-grain", "crumpled"]) {
  const { project, errors } = validateWhiteboardProject(projectFor(surface), lib.libraryIndex);
  if (project === null || errors.length > 0) {
    throw new Error(`the ${surface} variant fails the engine gate: ${errors.join("; ")}`);
  }
}

async function render(name: string, surface?: string): Promise<{ file: string; sha256: string; bytes: number }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name} (surface: ${surface ?? "absent"})`);
  const result = await renderWhiteboard(projectFor(surface) as never, {
    outDir,
    onProgress: () => {},
  });
  const file = result.file;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  const bytes = statSync(file).size;
  console.log(`  out=${file}`);
  console.log(`  sha256=${sha256}`);
  return { file, sha256, bytes };
}

// Probe a settled frame (strokes landed): count pixels within a tolerance
// cube of a hex color. Tolerance is TIGHT (±2): the crumple facet tints
// and the paper colors are neighbors by design (low-contrast craft), so a
// loose cube reclassifies facets as papers. Colors are classified in list
// order (tints first, papers last) with a first-match break.
function probe(mp4: string, atSec: number, colors: string[]): Record<string, number> {
  const raw = join(OUT_DIR, `probe-${atSec}.raw`);
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", raw],
    { timeout: 120_000 }
  );
  if (r.status !== 0) throw new Error(`ffmpeg probe failed: ${r.stderr?.toString().slice(0, 400)}`);
  const buf = readFileSync(raw);
  const counts: Record<string, number> = {};
  for (const c of colors) counts[c] = 0;
  const targets = colors.map((c) => hexToRgb(c));
  for (let i = 0; i + 2 < buf.length; i += 3) {
    for (const [k, [tr, tg, tb]] of targets.entries()) {
      if (near(buf[i], tr) && near(buf[i + 1], tg) && near(buf[i + 2], tb)) {
        counts[colors[k]]++;
        break;
      }
    }
  }
  rmSync(raw);
  return counts;
}

const PROBE_COLORS = [
  // tints FIRST (most specific — the facet/speck tints are neighbors of the
  // papers by design; a loose or paper-first classification would eat them)
  "#f2f1ed", "#fdfdfb", "#eeede9", "#fbfbf8", // crumple facet tints
  "#dcdbd7", "#e4e3df", "#d8d7d3", "#e1e0dc", // grain speck tints
  // papers LAST
  WB_SURFACE_REGISTERS.plain.bg,
  WB_SURFACE_REGISTERS.cream.bg,
  WB_SURFACE_REGISTERS["grey-grain"].bg,
  WB_SURFACE_REGISTERS.crumpled.bg,
];
const AT = 2.5; // settled boardroom frame

const runs: Record<string, { file: string; sha256: string; bytes: number }> = {};
for (const surface of ["plain", "cream", "grey-grain", "crumpled"] as const) {
  runs[surface] = await render(surface, surface);
}
// THE DETERMINISM PIN — same project, same bytes, twice.
runs["grey-grain-2"] = await render("grey-grain-2", "grey-grain");

console.log("\n================ WB-P2-B pixel receipt ================");
const probes: Record<string, Record<string, number>> = {};
for (const key of ["plain", "cream", "grey-grain", "crumpled"]) {
  probes[key] = probe(runs[key].file, AT, PROBE_COLORS);
  const c = probes[key];
  const facetSum = c["#f2f1ed"] + c["#fdfdfb"] + c["#eeede9"] + c["#fbfbf8"];
  const speckSum = c["#dcdbd7"] + c["#e4e3df"] + c["#d8d7d3"] + c["#e1e0dc"];
  console.log(
    `  ${key.padEnd(10)} white=${c[WB_SURFACE_REGISTERS.plain.bg]} cream=${c[WB_SURFACE_REGISTERS.cream.bg]} grey=${c[WB_SURFACE_REGISTERS["grey-grain"].bg]} crumpleBg=${c[WB_SURFACE_REGISTERS.crumpled.bg]} facetSum=${facetSum} speckSum=${speckSum}`
  );
}

const facetSumOf = (p: Record<string, number>): number => p["#f2f1ed"] + p["#fdfdfb"] + p["#eeede9"] + p["#fbfbf8"];
const speckSumOf = (p: Record<string, number>): number => p["#dcdbd7"] + p["#e4e3df"] + p["#d8d7d3"] + p["#e1e0dc"];

const ok =
  // the determinism pin: two grey-grain renders are THE SAME bytes
  runs["grey-grain"].sha256 === runs["grey-grain-2"].sha256 &&
  // the plain control is the legacy white paper and carries NO new papers
  probes["plain"][WB_SURFACE_REGISTERS.plain.bg] > 1_500_000 &&
  probes["plain"][WB_SURFACE_REGISTERS["grey-grain"].bg] < 10_000 &&
  probes["plain"][WB_SURFACE_REGISTERS.crumpled.bg] < 10_000 &&
  facetSumOf(probes["plain"]) < 100_000 &&
  // cream delivers the cream paper
  probes["cream"][WB_SURFACE_REGISTERS.cream.bg] > 1_500_000 &&
  // grey-grain delivers the grey paper (ink + dots + specks reduce the bare
  // population below a naive full-frame number — 70% is the honest share)
  probes["grey-grain"][WB_SURFACE_REGISTERS["grey-grain"].bg] > 1_000_000 &&
  speckSumOf(probes["grey-grain"]) > 2_000 &&
  // crumpled: the facet field IS the paper (the 320px tile covers the
  // canvas nearly completely — the bare bg residual is small by design);
  // the frame must be facet-dominated and NOT white
  facetSumOf(probes["crumpled"]) > 1_000_000 &&
  probes["crumpled"][WB_SURFACE_REGISTERS.plain.bg] < 100_000;

console.log(
  `\ndeterminism: grey-grain sha256 ${runs["grey-grain"].sha256 === runs["grey-grain-2"].sha256 ? "IDENTICAL (same bytes twice)" : "DIVERGED (FAIL)"}`
);
console.log(
  ok
    ? "\nVERDICT: PASS — the delivered pixels carry the corpus's papers (each register's population exists; the texture lanes deliver real tints; the determinism pin holds)"
    : "\nVERDICT: FAIL — the delivered pixels do not carry the law"
);
console.log(`artifacts: ${OUT_DIR}`);
process.exit(ok ? 0 : 1);
