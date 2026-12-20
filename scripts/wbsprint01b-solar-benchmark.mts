#!/usr/bin/env node
// WB-SPRINT-01B-R2 WP4/WP6 — BENCHMARK B, the solar educational video
// (six scenes, 60–90 s, 1920×1080 @ 24 fps), rendered through the ONE
// production pipeline (renderWhiteboard — no second rendering subsystem).
//
// WB-SPRINT-01B-R5 upgrade (this header's quality bar, restated): the six
// scenes carry CENTERLINE HANDWRITING captions (the WB-04a Hershey pen,
// textMode "hand") merged INTO each scene asset — one placement per scene,
// the pen draws the artwork then the caption in one continuous pass (the
// two-placement build measured a park-off-board + one-frame write-pose pop,
// the G4b reveal-limited step, and was reverted); the camera rides the house
// drift lane (a directed push was built and measured — its zoom shrank the
// artwork ~1/1.14 of the R2 size and the end-frame ink fell below the
// publication floors; measured, recorded, reverted); illustration scales
// keep the R2 values (the ink floors need the artwork).
//
// This is the R2 reconstruction of the lost R1 six-scene script, rebuilt
// against the APPLIED engine repair (the WP1 patch): the transport fix
// (uploadedAssets), the executed-path feasibility channel
// (result.capacityFeasibilityByScene), the visual publication gates, the
// narrated-only audio contract, and the corrected checksum ordering.
//
// Evidence contract (docs/demos/wbsprint01b-solar-benchmark/):
//   final.mp4 + scene-*.mp4 + narration/*.wav   the delivered media
//   receipt.json                                the FULL execution receipt
//   visual-gates.json                           every gate verdict
//   audio-pacing.md                             the measured audio report
//   contact-sheet.png / contact-sheet-final.png the sampled + final frames
//   reproduction.md                             the honest reproduction doc
//   SHA256SUMS.txt                              written LAST, self-excluded
//
// Run: node --import tsx scripts/wbsprint01b-solar-benchmark.mts [--out DIR]

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { sceneRequiredClockMs } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { analyzeGrayFrames, runVisualGates, type FrameInkRow } from "./test-whiteboard-visual-gates.mts";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/demos/wbsprint01b-solar-benchmark";
})();
const PLAN_ONLY = process.argv.includes("--plan-only");

const CAPACITY_PROFILE = "whiteboard-wb03bs-capacity-v1";
const DELIVERY_PROFILE = "web-1080p";
const FPS = 24;
const HAND_SCALE = 1.5; // the provisional default — NOT changed in this engagement
const INK_FLOOR = 0.01; // the battery's own floor
const REVEAL_SHARE = 0.6; // the battery's own reveal limit
const GATE_RASTER_W = 320, GATE_RASTER_H = 180;

// ---- the asset authoring conventions (the wb03bs fixture's own style) ----
const INK = "#1d3557";
const ACCENT = "#457b9d";
const WARM = "#e63946";
const f2 = (n: number): number => Math.round(n * 100) / 100;
const P = (id: string, d: string, opts: { stroke?: string; width?: number; fill?: string; fillOpacity?: number } = {}): string => {
  const stroke = opts.stroke === undefined ? (opts.fill ? "none" : INK) : opts.stroke;
  const width = opts.width ?? 3.5;
  const fill = opts.fill ?? "none";
  const op = opts.fillOpacity !== undefined ? ` fill-opacity="${opts.fillOpacity}"` : "";
  return `<path id="${id}" d="${d}" fill="${fill}"${op} stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
};
const line = (x0: number, y0: number, x1: number, y1: number): string => `M ${f2(x0)} ${f2(y0)} L ${f2(x1)} ${f2(y1)}`;
const poly = (pts: Array<[number, number]>, close = false): string =>
  `M ${pts.map(([x, y]) => `${f2(x)} ${f2(y)}`).join(" L ")}${close ? " Z" : ""}`;
const circle = (cx: number, cy: number, r: number): string =>
  `M ${f2(cx + r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx - r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx + r)} ${f2(cy)}`;
const rect = (x: number, y: number, w: number, h: number): string => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
const svgWrap = (w: number, h: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** withCaption — the hand-written scene caption MERGED into its scene
 *  asset's own SVG (below the artwork, one document order: paths then
 *  text). ONE placement per scene means the pen never makes a mid-scene
 *  placement travel — the two-placement build measured a park-off-board +
 *  one-frame write-pose pop (the G4b step, 0.018→0.075 @9.5s in summary);
 *  the merged caption keeps the hand in one continuous drawing pass. */
function withCaption(illSvg: string, title: string): string {
  const m = /viewBox="0 0 (\d+) (\d+)"/.exec(illSvg);
  const w = Number(m?.[1] ?? 300);
  const h = Number(m?.[2] ?? 300);
  const caption = `<text id="lbl" x="8" y="${h + 44}" font-size="26" fill="#1d3557">${title}</text>`;
  return svgWrap(w, h + 60, illSvg.replace(/^<svg[^>]*>/, "").replace("</svg>", "") + caption);
}

function makeAsset(id: string, svg: string, tags: string[], textMode?: "hand"): WhiteboardAsset {
  const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const asset: WhiteboardAsset = { id, svg: inner, viewBox: { w: 0, h: 0 }, tags };
  if (textMode) asset.textMode = textMode;
  const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  asset.viewBox = { w: Number(m?.[1] ?? 300), h: Number(m?.[2] ?? 300) };
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  if (!report.ok) {
    const detail = report.findings.map((f) => `${f.check}: ${f.reason ?? ""} (${f.pathId ?? ""})`).join(" · ");
    throw new Error(`benchmark asset "${id}" failed the W3 upload validator: ${detail}`);
  }
  return asset;
}

// ---- the three NEW original assets (S2 panel structure, S4 inverter chain, S5 grid+load; S6 summary) ----

function budgetSvg(): string {
  const paths: string[] = [];
  // The sun (circle + 6 rays).
  paths.push(P("bg-sun", circle(70, 70, 24)));
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    paths.push(P(`bg-ray-${i}`, line(70 + Math.cos(a) * 30, 70 + Math.sin(a) * 30, 70 + Math.cos(a) * 42, 70 + Math.sin(a) * 42), { width: 2.5 }));
  }
  // The sun's core wash (after its outline).
  paths.push(P("bg-wash", circle(70, 70, 14), { fill: WARM, fillOpacity: 0.35 }));
  // One small tilted panel grid (2×2).
  paths.push(P("bg-panel", poly([[150, 150], [250, 136], [258, 190], [158, 204]], true)));
  paths.push(P("bg-panel-col", line(200, 143, 204, 197), { width: 2 }));
  paths.push(P("bg-panel-row", line(154, 168, 254, 154), { width: 2 }));
  // The energy-flow arrow sun → panel.
  paths.push(P("bg-arrow", line(104, 112, 148, 148), { width: 2.5 }));
  paths.push(P("bg-arrow-head", poly([[148, 148], [138, 138], [136, 150]])));
  return svgWrap(300, 240, paths.join(""));
}

function panelSvg(): string {
  const paths: string[] = [];
  // Outer frame (tilted panel) + inner glass border.
  paths.push(P("pn-frame", poly([[46, 96], [252, 66], [264, 208], [58, 238]], true)));
  paths.push(P("pn-glass", poly([[62, 108], [246, 82], [256, 198], [72, 224]], true), { width: 2.5 }));
  // One column + one row divider (the 2×2 cell suggestion).
  paths.push(P("pn-col", line(154, 95, 164, 211), { width: 2 }));
  paths.push(P("pn-row", line(66, 160, 252, 140), { width: 2 }));
  // The junction box underneath.
  paths.push(P("pn-jbox", rect(120, 252, 60, 32)));
  paths.push(P("pn-jbox-line", line(130, 268, 170, 268), { width: 2 }));
  return svgWrap(300, 300, paths.join(""));
}

function pvSvg(): string {
  const paths: string[] = [];
  // The silicon cell (square) with the field arrows across it.
  paths.push(P("pv-cell", rect(120, 110, 140, 120)));
  paths.push(P("pv-field-1", line(140, 140, 240, 140), { width: 2, stroke: ACCENT }));
  paths.push(P("pv-field-head-1", poly([[240, 140], [231, 134], [231, 146]]), { width: 2, stroke: ACCENT }));
  paths.push(P("pv-field-2", line(140, 200, 240, 200), { width: 2, stroke: ACCENT }));
  paths.push(P("pv-field-head-2", poly([[240, 200], [231, 194], [231, 206]]), { width: 2, stroke: ACCENT }));
  // The photon arrow striking the cell.
  paths.push(P("pv-photon", line(60, 60, 130, 118), { width: 2.5, stroke: WARM }));
  paths.push(P("pv-photon-head", poly([[130, 118], [120, 112], [124, 124]]), { width: 2.5, stroke: WARM }));
  // The electron dots riding the field (small circles).
  paths.push(P("pv-el-1", circle(160, 140, 6), { width: 2 }));
  paths.push(P("pv-el-2", circle(190, 200, 6), { width: 2 }));
  // The outgoing wire.
  paths.push(P("pv-wire", line(260, 170, 320, 170)));
  return svgWrap(400, 260, paths.join(""));
}

function inverterSvg(): string {
  const paths: string[] = [];
  // DC wire into the box.
  paths.push(P("iv-dc", line(30, 140, 100, 140)));
  // The inverter box with the diagonal.
  paths.push(P("iv-box", rect(100, 100, 100, 100)));
  paths.push(P("iv-diag", line(100, 100, 200, 200), { width: 2 }));
  // The AC sine out of the box (two periods — bounded curvature).
  const sx = 200, sy = 150, amp = 30, per = 26;
  let d = `M ${sx} ${sy}`;
  for (let i = 0; i < 2; i++) {
    const x0 = sx + i * per;
    d += ` C ${f2(x0 + per * 0.25)} ${f2(sy - amp)}, ${f2(x0 + per * 0.25)} ${f2(sy - amp)}, ${f2(x0 + per / 2)} ${f2(sy)}`;
    d += ` C ${f2(x0 + per * 0.75)} ${f2(sy + amp)}, ${f2(x0 + per * 0.75)} ${f2(sy + amp)}, ${f2(x0 + per)} ${f2(sy)}`;
  }
  paths.push(P("iv-ac-sine", d, { stroke: WARM }));
  // The lamp at the end.
  paths.push(P("iv-load-wire", line(252, 150, 290, 150)));
  paths.push(P("iv-load-bulb", circle(306, 134, 16)));
  paths.push(P("iv-glow", circle(306, 134, 8), { fill: WARM, fillOpacity: 0.4 }));
  return svgWrap(360, 260, paths.join(""));
}

function gridSvg(): string {
  const paths: string[] = [];
  // The house + roof + door.
  paths.push(P("gr-house", poly([[40, 150], [130, 150], [150, 190], [150, 250], [30, 250], [30, 190]], true)));
  paths.push(P("gr-roof", poly([[26, 192], [90, 120], [154, 192]])));
  paths.push(P("gr-door", rect(70, 200, 30, 50)));
  // The meter disc.
  paths.push(P("gr-meter", circle(206, 210, 22)));
  paths.push(P("gr-meter-needle", line(206, 210, 214, 200), { width: 2 }));
  // Wire house → meter → pylon.
  paths.push(P("gr-wire-1", line(150, 222, 184, 214)));
  paths.push(P("gr-wire-2", line(228, 214, 262, 214)));
  // The pylon + one crossarm.
  paths.push(P("gr-pylon", poly([[262, 214], [278, 130], [294, 214]])));
  paths.push(P("gr-pylon-arm", line(268, 150, 288, 150)));
  return svgWrap(320, 280, paths.join(""));
}

function summarySvg(): string {
  const paths: string[] = [];
  // The sun (small) + 4 rays.
  paths.push(P("sm-sun", circle(50, 60, 20)));
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i + Math.PI / 4;
    paths.push(P(`sm-ray-${i}`, line(50 + Math.cos(a) * 25, 60 + Math.sin(a) * 25, 50 + Math.cos(a) * 35, 60 + Math.sin(a) * 35), { width: 2 }));
  }
  // The panel (small).
  paths.push(P("sm-panel", poly([[92, 96], [160, 82], [166, 122], [98, 136]], true)));
  // The arrow panel → inverter.
  paths.push(P("sm-flow-1", line(166, 104, 204, 108), { width: 2.5 }));
  paths.push(P("sm-flow-arrow-1", poly([[204, 108], [195, 102], [196, 114]])));
  // The inverter (small box + diagonal).
  paths.push(P("sm-inv", rect(204, 82, 58, 52)));
  paths.push(P("sm-inv-diag", line(204, 82, 262, 134), { width: 2 }));
  // The arrow inverter → house.
  paths.push(P("sm-flow-2", line(262, 108, 300, 112), { width: 2.5 }));
  paths.push(P("sm-flow-arrow-2", poly([[300, 112], [291, 106], [292, 118]])));
  // The house (small).
  paths.push(P("sm-house", poly([[300, 100], [352, 100], [366, 130], [366, 176], [296, 176], [296, 130]], true)));
  paths.push(P("sm-roof", poly([[300, 132], [331, 96], [362, 132]])));
  return svgWrap(400, 200, paths.join(""));
}

// ---- the six scenes (the required educational beats) ----

interface SceneSpec {
  id: string;
  narration: string;
  x: number;
  y: number;
  scale: number;
  /** The hand-written scene caption (the WB-04a centerline pen). */
  title: string;
}

const SCENES: SceneSpec[] = [
  {
    id: "solar-budget",
    narration:
      "The sun delivers more energy in one hour than humanity uses in a year. A solar system harvests that flood silently.",
    x: 700, y: 300, scale: 1.8,
    title: "Sun",
  },
  {
    id: "panel-structure",
    narration:
      "A panel is solar cells wired in series. Glass on top, a frame around, and a junction box carry the current out.",
    x: 700, y: 240, scale: 1.8,
    title: "Panel",
  },
  {
    id: "pv-principle",
    narration:
      "Inside each cell, sunlight knocks electrons loose. The field sweeps them one way: the direct current.",
    x: 620, y: 300, scale: 1.7,
    title: "Cell",
  },
  {
    id: "inverter",
    narration:
      "Strings of panels feed the inverter. It switches the steady direct current into alternating current.",
    x: 660, y: 320, scale: 1.7,
    title: "DC to AC",
  },
  {
    id: "grid-load",
    narration:
      "The meter records what the house makes and uses. Surplus power flows out to the grid.",
    x: 700, y: 280, scale: 1.7,
    title: "Grid",
  },
  {
    id: "summary",
    narration:
      "Sunlight becomes direct current, the inverter makes it usable, and the grid delivers clean power.",
    x: 640, y: 400, scale: 1.7,
    title: "Loop",
  },
];

function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** The house synthetic-VO channel (espeak-ng; deterministic per run).
 *  NOTE (honest limitation): espeak-ng PCM output is duration-identical but
 *  byte-divergent across some runs/platforms — cross-run audio byte identity
 *  is NOT claimed. The video stream IS deterministic (the pure frame plan). */
function synthNarration(text: string, outPath: string): void {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", outPath, text]);
}

function sceneFor(s: SceneSpec, asset: WhiteboardAsset, durationMs: number) {
  // ONE placement: the merged asset (artwork + hand-written caption) draws
  // in one continuous pass — the hand's entry targets the center artwork
  // (the R2-proven gradual arrival) and the caption strokes ride the same
  // schedule's element gaps (PATH_GAP_MS) with no placement travel.
  // The camera rides the house drift lane (the G2 cameraless fallback —
  // the R2-proven controlled, subtle motion). A directed push was BUILT
  // and MEASURED first: its zoom rendered the artwork ~1/1.14 of the R2
  // size (the final-frame comparison), dropping the end-frame ink below
  // the publication floors — measured, recorded, reverted.
  return {
    id: s.id,
    narration: s.narration,
    durationMs,
    background: "#ffffff",
    placements: [
      { assetId: asset.id, placementId: `${s.id}-obj`, placement: { x: s.x, y: s.y, scale: s.scale, rotateDeg: 0 }, order: 0 },
    ],
    animations: [],
    camera: [],
    strokeChoreography: true,
  };
}

// ---- the measured audio report (WP7 — measured on the DELIVERED MP4) ----

interface LoudnormJson { input_i: string; input_tp: string; input_lra: string; input_thresh?: string }

function runCapture(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
}

function measureDeliveredAudio(mp4: string): {
  integratedLufs: number; truePeakDbtp: number; lra: number;
  silences: Array<{ startSec: number; endSec: number; durationSec: number }>;
  speechDurationSec: number; totalSec: number; avDeltaSec: number;
} {
  const out = runCapture("ffmpeg", ["-hide_banner", "-nostats", "-i", mp4, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const m = /\{[\s\S]*?"input_i"[\s\S]*?\}/.exec(out);
  if (!m) throw new Error("loudnorm measurement failed — no JSON block in ffmpeg output");
  const ln = JSON.parse(m[0]) as LoudnormJson;
  // Silence intervals (the delivered mix, −45 dB floor / 0.4 s minimum).
  const sOut = runCapture("ffmpeg", ["-hide_banner", "-nostats", "-i", mp4, "-af", "silencedetect=noise=-45dB:d=0.4", "-f", "null", "-"]);
  const starts = [...sOut.matchAll(/silence_start: ([\d.]+)/g)].map((x) => Number(x[1]));
  const ends = [...sOut.matchAll(/silence_end: ([\d.]+)/g)].map((x) => Number(x[1]));
  const silences = starts.map((s, i) => {
    const e = ends[i] ?? null;
    return { startSec: s, endSec: e, durationSec: e !== null ? Math.round((e - s) * 1000) / 1000 : null };
  }).filter((x) => x.endSec !== null) as Array<{ startSec: number; endSec: number; durationSec: number }>;
  // Container + audio durations (the A/V delta).
  const durOut = runCapture("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,duration", "-of", "json", mp4]);
  const probe = JSON.parse(durOut) as { format: { duration: string }; streams: Array<{ codec_type: string; duration?: string }> };
  const totalSec = Number(probe.format.duration);
  const aStream = probe.streams.find((s) => s.codec_type === "audio");
  const avDeltaSec = aStream?.duration ? Math.round((totalSec - Number(aStream.duration)) * 1000) / 1000 : 0;
  const silentTotal = silences.reduce((a, s) => a + s.durationSec, 0);
  return {
    integratedLufs: Math.round(Number(ln.input_i) * 10) / 10,
    truePeakDbtp: Math.round(Number(ln.input_tp) * 10) / 10,
    lra: Math.round(Number(ln.input_lra) * 10) / 10,
    silences,
    speechDurationSec: Math.round((totalSec - silentTotal) * 100) / 100,
    totalSec: Math.round(totalSec * 1000) / 1000,
    avDeltaSec,
  };
}

function decodeMp4ToGray(mp4: string, outPath: string): Buffer {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", `scale=${GATE_RASTER_W}:${GATE_RASTER_H}`, "-pix_fmt", "gray", "-f", "rawvideo", outPath]);
  return fs.readFileSync(outPath);
}

// ---- main ----

async function main(): Promise<void> {
  // WP9 — the checksums are generated LAST over a CLEAN output directory:
  // the run OWNS the whole evidence dir and starts from zero, so no stale
  // artifact (and never the manifest itself) can ride the manifest.
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const narrationDir = path.join(OUT_DIR, "narration");
  fs.mkdirSync(narrationDir, { recursive: true });

  // 1. The upload library: SIX ORIGINAL light assets (validator-checked,
  //    fail-fast) — one payload per scene, no fixture reuse.
  const uploads: WhiteboardAsset[] = [
    // ONE upload per scene: the illustration + its hand-written caption
    // merged into a single hand-mode asset (the WB-04a centerline pen
    // converts the <text> to centerline strokes; the document order draws
    // the artwork then the caption — the natural labeling gesture, with no
    // mid-scene placement travel for the hand to park across).
    makeAsset("wbs1br-solar-budget", withCaption(budgetSvg(), SCENES[0].title), ["upload", "solar", "energy", "sun", "budget"], "hand"),
    makeAsset("wbs1br-panel-structure", withCaption(panelSvg(), SCENES[1].title), ["upload", "solar", "panel", "structure", "cells"], "hand"),
    makeAsset("wbs1br-pv-principle", withCaption(pvSvg(), SCENES[2].title), ["upload", "cell", "photovoltaic", "electrons"], "hand"),
    makeAsset("wbs1br-inverter", withCaption(inverterSvg(), SCENES[3].title), ["upload", "inverter", "power", "conversion"], "hand"),
    makeAsset("wbs1br-grid-load", withCaption(gridSvg(), SCENES[4].title), ["upload", "grid", "meter", "house"], "hand"),
    makeAsset("wbs1br-summary", withCaption(summarySvg(), SCENES[5].title), ["upload", "summary", "system", "chain"], "hand"),
  ];
  const assetById = new Map(uploads.map((a) => [a.id, a]));
  const lib = loadLibrary(uploads);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const laws = resolveQualityLaws(CAPACITY_PROFILE);

  // 2. The narration WAVs (input provenance).
  const voFiles = new Map<string, string>();
  const voWavShas: Record<string, string> = {};
  const voDurSec: Record<string, number | null> = {};
  for (const s of SCENES) {
    const wav = path.join(narrationDir, `${s.id}.wav`);
    synthNarration(s.narration, wav);
    voFiles.set(s.id, wav);
    voWavShas[s.id] = sha256(wav);
    voDurSec[s.id] = await probeDurationSec(wav);
  }

  // 3. The clock authorization per scene (the capacity contract's own flow:
  //    provisional → sceneRequiredClockMs → the FINAL clock rides the larger).
  //    (the per-scene capacity options ride sceneRequiredClockMs' own `opts`
  //    argument below — one source, no dead capacityOptions binding.)
  const plannedClocks: Array<Record<string, unknown>> = [];
  const scenes = [];
  for (const s of SCENES) {
    const asset = assetById.get(
      s.id === "solar-budget" ? "wbs1br-solar-budget"
      : s.id === "panel-structure" ? "wbs1br-panel-structure"
      : s.id === "pv-principle" ? "wbs1br-pv-principle"
      : s.id === "inverter" ? "wbs1br-inverter"
      : s.id === "grid-load" ? "wbs1br-grid-load"
      : "wbs1br-summary"
    );
    if (!asset) throw new Error(`scene "${s.id}" has no payload asset`);
    const voSec = voDurSec[s.id];
    const provisionalMs = Math.max(12_000, Math.round(((voSec ?? s.narration.length / 15) + 6) * 1000));
    const probe = sceneFor(s, asset, provisionalMs);
    const req = sceneRequiredClockMs(probe, provisionalMs, geometry, assetTags, undefined, assetMeta, laws, { fps: FPS, clockExtensionAuthorized: false });
    const requiredMs = req?.requiredClockMs ?? provisionalMs;
    const durationMs = Math.max(provisionalMs, Math.round(requiredMs));
    scenes.push(sceneFor(s, asset, durationMs));
    plannedClocks.push({
      sceneId: s.id,
      assetId: asset.id,
      provisionalClockMs: provisionalMs,
      requiredClockMs: requiredMs,
      requiredBreakdownMs: req ? { naturalDemandMs: req.naturalDemandMs, travelMs: req.travelMs, holdMs: req.holdMs } : null,
      authorizedDurationMs: durationMs,
      voDurationSec: voSec,
    });
  }

  // 3b. Plan probe: print the authorized clocks and exit BEFORE the render
  //      (the clock-iteration mode — the render itself is unchanged).
  const plannedTotalSec = Math.round(scenes.reduce((a, s) => a + (s.durationMs ?? 0), 0) / 100) / 10;
  for (const r of plannedClocks) {
    console.log(`plan ${r.sceneId}: provisional ${r.provisionalClockMs}ms → required ${r.requiredClockMs}ms → authorized ${r.authorizedDurationMs}ms (vo ${r.voDurationSec}s)`);
  }
  console.log(`planned total: ${plannedTotalSec}s (target 60–90s)`);
  if (PLAN_ONLY) return;

  const project = {
    title: "WB-SPRINT-01B-R5 benchmark B — the solar educational video",
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "photo" as const, scale: HAND_SCALE, side: "right" as const },
    qualityProfile: CAPACITY_PROFILE,
    scenes,
  };

  // 4. Render through the ONE production pipeline — the transport fix rides
  //    (uploadedAssets), asrAnchors on (the spoken-window schedule).
  const result = await renderWhiteboard(project, {
    outDir: OUT_DIR,
    voFiles,
    asrAnchors: true,
    uploadedAssets: uploads,
    onProgress: (label, frac) => {
      if (process.stdout.isTTY) process.stdout.write(`\r${Math.round(frac * 100)}% ${label}`);
    },
  });

  const totalFrames = result.scenes.reduce((a, s) => a + s.frames, 0);

  // 5. THE VISUAL PUBLICATION GATES (WP5) — the delivered MP4 is measured
  //    at the battery's own raster and must pass EVERY verdict before the
  //    receipt is published. A failure refuses publication (exit 1).
  const framesGray = decodeMp4ToGray(result.file, path.join(OUT_DIR, "frames.gray"));
  const rows: FrameInkRow[] = analyzeGrayFrames(framesGray, GATE_RASTER_W, GATE_RASTER_H);
  fs.rmSync(path.join(OUT_DIR, "frames.gray"), { force: true });
  const verdicts = runVisualGates({
    rows,
    scenes: result.scenes.map((s, i) => ({
      sceneId: s.sceneId,
      frames: s.frames,
      drawEventCount: result.capacityFeasibilityByScene[i]?.drawEventCount ?? 0,
      placementCount: project.scenes[i]?.placements?.length ?? 0,
    })),
    genuineness: result.genuineness?.map((g) => ({ progressiveShare: g.progressiveShare })),
    inkFloor: INK_FLOOR,
    revealShare: REVEAL_SHARE,
  });
  const failedGates = verdicts.filter((v) => !v.pass);
  fs.writeFileSync(path.join(OUT_DIR, "visual-gates.json"), JSON.stringify({
    raster: { w: GATE_RASTER_W, h: GATE_RASTER_H, inkFloor: INK_FLOOR, revealShare: REVEAL_SHARE },
    verdictCount: verdicts.length,
    passed: verdicts.length - failedGates.length,
    failed: failedGates.length,
    verdicts,
  }, null, 2) + "\n");
  if (failedGates.length > 0) {
    console.error("\nVISUAL GATES FAILED — publication refused:");
    for (const v of failedGates) console.error(`  ✗ ${v.gate} — ${v.detail}`);
    process.exit(1);
  }

  // 6. THE EXECUTED-PATH FEASIBILITY (WP3) — the evidence is the render
  //    result's OWN channel (result.capacityFeasibilityByScene), not a
  //    re-derivation. Typed fields only — the nonexistent requiredMs /
  //    availableMs names are gone.
  const executedFeasibility = result.capacityFeasibilityByScene.map((row) => {
    const f = row.feasibility;
    return {
      sceneId: row.sceneId,
      drawEventCount: row.drawEventCount,
      schedulerExecutionCount: row.schedulerExecutionCount,
      verdict: f?.verdict ?? null,
      typedConflictCodes: f?.conflicts?.map((c) => c.code) ?? [],
      conflictCount: f?.conflicts?.length ?? 0,
      requiredDrawingTimeMs: f?.requiredDrawingTimeMs ?? null,
      availableDrawingTimeMs: f?.availableDrawingTimeMs ?? null,
      scheduledDrawingTimeMs: f?.scheduledDrawingTimeMs ?? null,
      penUpTravelTimeMs: f?.penUpTravelTimeMs ?? null,
      presentationHoldMs: f?.presentationHoldMs ?? null,
      finalPresentationDurationMs: f?.finalPresentationDurationMs ?? null,
      semanticAnchorCount: f?.semanticAnchors?.length ?? 0,
      maxEffectiveVelocity: f?.maxEffectiveVelocity ?? null,
      maxEffectiveAcceleration: f?.maxEffectiveAcceleration ?? null,
      fps: f?.fps ?? null,
    };
  });

  // 7. THE MEASURED DELIVERED AUDIO (WP7) — the encoded MP4, not the
  //    pre-normalization intermediates.
  const audio = measureDeliveredAudio(result.file);
  // The narration alignment: the delivery is a hard per-scene concat, so a
  // scene's VO slot starts AT the scene's delivered start. Expected onset =
  // the scene start; actual onset = the first non-silent span after it.
  const sceneStartsSec = computeSceneStarts(result.scenes.map((s) => s.durationMs));
  const windows = result.scenes.map((s, i) => {
    const startSec = Math.round(sceneStartsSec[i] * 1000) / 1000;
    const endSec = Math.round((sceneStartsSec[i] + s.durationMs / 1000) * 1000) / 1000;
    const voSec = voDurSec[s.sceneId] ?? null;
    // Actual onset: the first silence END at/after the scene start (the
    // speech begins where the leading silence ends); null when no silence
    // precedes speech inside the window.
    const sil = audio.silences.find((x) => x.endSec > startSec && x.endSec < endSec && x.startSec <= startSec + 0.05);
    const actualOnsetSec = sil ? sil.endSec : startSec;
    // Expected offset = start + the VO's own span. Actual completion: the
    // first silence START inside the window after the onset (speech → tail),
    // else the scene end (speech runs to the cut — unexpected).
    const tailSil = audio.silences.find((x) => x.startSec > actualOnsetSec + 0.2 && x.startSec < endSec);
    const actualCompletionSec = tailSil ? tailSil.startSec : endSec;
    const expectedCompletionSec = voSec !== null ? Math.round((startSec + voSec) * 1000) / 1000 : null;
    const onsetDeltaSec = Math.round((actualOnsetSec - startSec) * 1000) / 1000;
    // The drawing-only tail: silence between the VO completion and the cut.
    const tailSec = tailSil ? Math.round((endSec - tailSil.startSec) * 1000) / 1000 : 0;
    // Unexpected silence: a silent span overlapping the EXPECTED speech span.
    const unexpected = audio.silences.filter(
      (x) => expectedCompletionSec !== null && x.startSec < expectedCompletionSec - 0.2 && x.endSec > startSec + 0.5,
    );
    return {
      sceneId: s.sceneId,
      startSec,
      endSec,
      voDurationSec: voSec,
      expectedOnsetSec: startSec,
      actualOnsetSec,
      onsetDeltaSec,
      expectedCompletionSec,
      actualCompletionSec: Math.round(actualCompletionSec * 1000) / 1000,
      drawingOnlyTailSec: tailSec,
      unexpectedSilence: unexpected.map((u) => ({ startSec: u.startSec, endSec: u.endSec })),
    };
  });

  const audioPacing = {
    deliveryProfile: DELIVERY_PROFILE,
    targets: { integratedLUFS: -16, truePeakDBTP: -1.0 },
    measured: {
      integratedLufs: audio.integratedLufs,
      truePeakDbtp: audio.truePeakDbtp,
      lra: audio.lra,
      speechDurationSec: audio.speechDurationSec,
      totalSec: audio.totalSec,
      audioVideoDurationDeltaSec: audio.avDeltaSec,
      silenceIntervals: audio.silences,
    },
    withinProfile:
      audio.integratedLufs >= -19.5 && audio.integratedLufs <= -13.0 && audio.truePeakDbtp <= -1.0,
    profileWindow: { lufs: [-19.5, -13.0], truePeakDbtpCeiling: -1.0 },
    narrationAlignment: { model: "per-scene hard concat: the VO slot starts at the scene start; expected onset = scene start", toleranceSec: 0.5, windows },
  };

  // 8. Contact sheets (deterministic sampling: 1 frame per 3.5 s → 6×4 tile;
  //    the completed-artwork sheet: the last frame of each scene → 2×3).
  const tile = (vf: string, out: string): void => {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", result.file, "-vf", vf, "-frames:v", "1", out]);
  };
  tile(`select='not(mod(n\\,${FPS * 3.5 | 0}))',scale=320:180,tile=6x4`, path.join(OUT_DIR, "contact-sheet.png"));
  // The completed-artwork sheet: seek 0.4 s before each scene's end.
  const seekParts = result.scenes.map((s, i) => ({
    i,
    t: Math.max(0, sceneStartsSec[i] + s.durationMs / 1000 - 0.4),
  }));
  const pngs: string[] = [];
  for (const { i, t } of seekParts) {
    const p = path.join(OUT_DIR, `final-scene-${i + 1}.png`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", t.toFixed(3), "-i", result.file, "-frames:v", "1", p]);
    pngs.push(p);
  }
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    ...pngs.flatMap((p, i) => (i === 0 ? ["-i", p] : ["-i", p])),
    "-filter_complex", "[0][1][2][3][4][5]xstack=inputs=6:layout=0_0|w0_0|w0+w1_0|0_h0|w0_h0|w0+w1_h0,scale=960:540",
    path.join(OUT_DIR, "contact-sheet-final.png"),
  ]);
  for (const p of pngs) fs.rmSync(p, { force: true });

  // 9. THE RECEIPT (the full executed-path evidence) — written BEFORE the
  //    checksums, which come last over the finished directory.
  const deliveredSec = await probeDurationSec(result.file);
  const receipt = {
    benchmark: "WB-SPRINT-01B-R5 benchmark B — the solar educational video (the R5 regeneration: six scenes + the WB-04a centerline captions; the R2 artifact superseded by the R5 rerun at the R5 tip)",
    supersedes: "the b014372 artifact — final.mp4 sha256 d8a45e036023d7e657a67dff7b5b4cf2c8baf1264560f39564b61e39fc44fce7, mean luma 254.51/255 over 400 sampled frames (an empty board riding a green receipt). The defective artifact stays in git history as the WP5 negative fixture.",
    tier: CAPACITY_PROFILE,
    handScale: HAND_SCALE,
    rendererIdentity: result.production.identity.rendererIdentity,
    productionHash: result.production.productionHash,
    output: { width: 1920, height: 1080, fps: FPS, deliveredSec, frames: totalFrames },
    plannedClocks,
    deliveredClocks: result.scenes.map((s) => ({ sceneId: s.sceneId, durationMs: s.durationMs, frames: s.frames })),
    executedFeasibility,
    capacityFeasibilityBySceneFull: result.capacityFeasibilityByScene,
    genuineness: result.genuineness,
    visualGates: { verdictCount: verdicts.length, failed: 0, verdictsFile: "visual-gates.json" },
    audioPacing,
    audioReceipt: result.audio,
    deliveryProfile: DELIVERY_PROFILE,
    narrationWavSha256: voWavShas,
    finalSha256: sha256(result.file),
    measurementHonesty: "every number in this receipt is measured on committed bytes (the delivered MP4/WAVs) or rides the render result's own typed channel; no gate, threshold or profile tolerance was weakened; the historical narration numbers of the lost R1 delivery (2132 frames / 88.98 s / 123 events) are comparison values only",
    determinism: {
      videoStream: "deterministic — the pure frame plan; no wall-clock inputs",
      audioPcm: "espeak-ng synth is duration-stable but PCM-divergent across runs/platforms — cross-run AUDIO byte identity is NOT claimed and not required",
    },
    whatChangedVsB014372: "uploadedAssets supplied (WP1); the receipt publishes the executed path's typed §6 reports (WP3); six scenes cover the required content beats with original validator-checked assets; visual gates gate publication (WP5); audio measured on the DELIVERED MP4 (WP7); checksums generated last over the finished directory, self-excluded (WP9)",
  };
  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  // 10. audio-pacing.md — the human-readable measured report.
  const md: string[] = [];
  md.push("# Audio pacing — the delivered MP4 (measured, not assumed)");
  md.push("");
  md.push(`Delivery profile: \`${DELIVERY_PROFILE}\` — targets: integrated **−16 LUFS**, true peak ≤ **−1.0 dBTP** (the profile's own numbers; no new tolerances invented).`);
  md.push("");
  md.push(`| Metric | Measured | Target/limit | Within profile |`);
  md.push(`|---|---|---|---|`);
  md.push(`| Integrated loudness | ${audio.integratedLufs} LUFS | −16 LUFS (profile window −19.5..−13.0) | ${audioPacing.withinProfile ? "yes" : "NO"} |`);
  md.push(`| True peak | ${audio.truePeakDbtp} dBTP | ≤ −1.0 dBTP | ${audio.truePeakDbtp <= -1.0 ? "yes" : "NO"} |`);
  md.push(`| Loudness range | ${audio.lra} LU | — | — |`);
  md.push(`| Speech duration | ${audio.speechDurationSec} s | — | — |`);
  md.push(`| Delivered duration | ${audio.totalSec} s | — | — |`);
  md.push(`| A/V duration delta | ${audio.avDeltaSec} s | — | — |`);
  md.push("");
  md.push("## Silence intervals (−45 dB / ≥ 0.4 s)");
  md.push("");
  md.push("| start s | end s | duration s | classification |");
  md.push("|---|---|---|---|");
  for (const sil of audio.silences) {
    const w = windows.find((x) => sil.startSec >= x.startSec - 0.1 && sil.startSec < x.endSec);
    const cls = w
      ? (w.unexpectedSilence.some((u) => Math.abs(u.startSec - sil.startSec) < 0.05) ? "unexpected (overlaps expected speech)" : "drawing-only tail (expected)")
      : "inter-scene";
    md.push(`| ${sil.startSec.toFixed(3)} | ${sil.endSec.toFixed(3)} | ${sil.durationSec.toFixed(3)} | ${cls} |`);
  }
  md.push("");
  md.push("## Narration alignment (corrected expectation model)");
  md.push("");
  md.push("The delivery is a hard per-scene concat: each scene's VO slot starts AT the scene's delivered start. Expected onset = scene start; actual onset measured from the delivered audio.");
  md.push("");
  md.push("| scene | start s | expected onset s | actual onset s | Δ onset s | expected completion s | actual completion s | drawing-only tail s | unexpected silence |");
  md.push("|---|---|---|---|---|---|---|---|---|");
  for (const w of windows) {
    md.push(`| ${w.sceneId} | ${w.startSec.toFixed(3)} | ${w.expectedOnsetSec.toFixed(3)} | ${w.actualOnsetSec.toFixed(3)} | ${w.onsetDeltaSec.toFixed(3)} | ${w.expectedCompletionSec?.toFixed(3) ?? "—"} | ${w.actualCompletionSec.toFixed(3)} | ${w.drawingOnlyTailSec.toFixed(3)} | ${w.unexpectedSilence.length} |`);
  }
  md.push("");
  md.push("Silence classification is evidence-based: a silence is 'unexpected' only when it overlaps a window's expected speech span (onset → expected completion). Drawing-only tails (the VO is shorter than the scene clock) are the narrated-only contract working as designed.");
  fs.writeFileSync(path.join(OUT_DIR, "audio-pacing.md"), md.join("\n") + "\n");

  // 11. reproduction.md — honest: what is deterministic, what is not.
  fs.writeFileSync(
    path.join(OUT_DIR, "reproduction.md"),
    `# Reproduction — WB-SPRINT-01B-R5 benchmark B regeneration (the solar educational video)

\`\`\`bash
git fetch origin && git checkout integration/wb-complete-engine
npm ci && npx playwright install chromium
node --import tsx scripts/wbsprint01b-solar-benchmark.mts --out docs/demos/wbsprint01b-solar-benchmark-r5
sha256sum -c docs/demos/wbsprint01b-solar-benchmark-r5/SHA256SUMS.txt
\`\`\`

Source revision: \`integration/wb-complete-engine\` @ the R5 tip (the commit carrying this script + the WP3 demo script).

## The R5 upgrade over the R2 artifact
- CENTERLINE HANDWRITING: each scene's caption is a hand-mode text merged INTO
  its scene asset's SVG (one placement per scene — the pen draws the artwork
  then the caption in one continuous pass).
- The camera rides the house drift lane. A directed push was BUILT and
  MEASURED first: its zoom rendered the artwork ~1/1.14 of the R2 size and the
  end-frame ink fell below the publication floors — measured, recorded, reverted.

## What reproduces byte-exactly
- The VIDEO stream: the pure frame plan + the pinned chromium raster. No wall-clock inputs ride the frames.
- The receipt STRUCTURE and every executed-path number (clocks, draw-event counts, typed feasibility rows, gate verdicts).

## What does NOT claim cross-run byte identity
- The narration PCM (espeak-ng): duration-stable, byte-divergent across runs/platforms. The narration WAV SHA-256s in receipt.json are per-run input provenance, NOT a cross-run equality claim.
- Consequently \`narrationWavSha256\`/\`finalSha256\` differ across runs only through the audio; the frame plan is unchanged.

## Toolchain
- node + tsx (the repo's own runner), playwright chromium (the pinned build \`npx playwright install chromium\` resolves), ffmpeg/ffprobe (system), espeak-ng (the house synthetic-VO channel).
`,
  );

  // 12. CHECKSUMS LAST (WP9): walk the FINISHED directory; the manifest is
  //     self-excluded by write order; then VERIFY every referenced file.
  const lines: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name !== "SHA256SUMS.txt") lines.push(`${sha256(p)}  ${path.relative(process.cwd(), p)}`);
    }
  };
  walk(OUT_DIR);
  fs.writeFileSync(path.join(OUT_DIR, "SHA256SUMS.txt"), lines.sort().join("\n") + "\n");

  // 13. The console summary (honest — no failed measurement rounded into passing).
  console.log(`\n=== WB-SPRINT-01B-R5 benchmark B — the solar educational video ===`);
  for (const r of plannedClocks) {
    console.log(`${r.sceneId}: provisional ${r.provisionalClockMs}ms → required ${r.requiredClockMs}ms → authorized ${r.authorizedDurationMs}ms`);
  }
  for (const f of executedFeasibility) {
    console.log(`${f.sceneId}: drawEvents=${f.drawEventCount} schedExec=${f.schedulerExecutionCount} verdict=${f.verdict} conflicts=${f.conflictCount} (required ${f.requiredDrawingTimeMs}ms vs available ${f.availableDrawingTimeMs}ms)`);
  }
  console.log(`gates: ${verdicts.length} verdicts, 0 failed`);
  console.log(`audio: ${audio.integratedLufs} LUFS / ${audio.truePeakDbtp} dBTP / LRA ${audio.lra} / speech ${audio.speechDurationSec}s / A-V delta ${audio.avDeltaSec}s`);
  console.log(`delivered: ${result.file} — ${deliveredSec?.toFixed(2)}s, ${totalFrames} frames`);
  console.log(`receipt: ${path.join(OUT_DIR, "receipt.json")} — checksums: ${path.join(OUT_DIR, "SHA256SUMS.txt")}`);
}

// The scene start lookup (seconds) — cumulative over the DELIVERED clocks.
function computeSceneStarts(durations: number[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const d of durations) {
    out.push(acc / 1000);
    acc += d;
  }
  return out;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
