#!/usr/bin/env node
// Solar render through the production pen-only and narration paths.
// Run with --out pointing to a new or empty directory.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import type { WhiteboardProject, WhiteboardScene, CameraEvent } from "../src/lib/ibismuh/whiteboard/storyboard";
import { planHeroComposition } from "../src/lib/ibismuh/whiteboard/composition";
import { analyzeGrayFrames, runVisualGates, type FrameInkRow } from "./test-whiteboard-visual-gates.mts";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/demos/wb-r6/solar";
})();
const FPS = 24;
const HAND_SCALE = 1;

function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** The house synthetic-VO channel (espeak-ng; deterministic per run). */
function synthNarration(text: string, outPath: string): void {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", outPath, text]);
}

// ---- scene authoring -------------------------------------------------------

interface BeatSpec {
  id: string;
  narration: string;
  /** assetId → importance (1 = hero). The FIRST entry anchors the camera. */
  subjects: Array<{ assetId: string; importance: number; secondary?: boolean }>;
  caption: string;
  /** The camera choreography: [cx, cy, scale] keyed to beat fractions. */
  camera: Array<{ at: number; cx: number; cy: number; scale: number; travelMs: number }>;
}

/** The caption asset: a small viewBox whose ONLY content is the hand-written
 *  line (the composition planner places it beside the subject). */
function captionAsset(id: string, text: string): { id: string; svg: string; viewBox: { w: number; h: number }; tags: string[] } {
  const size = 44;
  return {
    id,
    svg: `<text id="cap" x="0" y="${size}" font-size="${size}" fill="#1d3557">${text}</text>`,
    viewBox: { w: text.length * size * 0.62, h: size * 1.5 },
    tags: ["caption"],
  };
}

const BEATS: BeatSpec[] = [
  {
    id: "s1-question",
    narration: "A solar panel on a roof captures sunlight. How does the energy in that light reach a lamp inside your home?",
    subjects: [{ assetId: "wb6-rooftop-install", importance: 1 }],
    caption: "How does sunlight power your home?",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.72, cx: 900, cy: 560, scale: 1.14, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1100 },
    ],
  },
  {
    id: "s2-panel",
    narration: "A panel contains connected solar cells. Glass protects them, a frame supports them, and a junction box connects the panel to the wiring.",
    subjects: [{ assetId: "wb6-panel", importance: 1 }],
    caption: "The panel",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.68, cx: 880, cy: 560, scale: 1.22, travelMs: 950 },
      { at: 0.88, cx: 960, cy: 540, scale: 1.0, travelMs: 1100 },
    ],
  },
  {
    id: "s3-cell",
    narration: "Inside each cell, sunlight knocks electrons loose. The field sweeps them one way, and the holes the other way.",
    subjects: [
      { assetId: "wb6-cell", importance: 1 },
      { assetId: "wb6-electron-flow", importance: 0.55, secondary: true },
    ],
    caption: "Inside the cell",
    camera: [
      { at: 0, cx: 960, cy: 520, scale: 1.02, travelMs: 0 },
      { at: 0.62, cx: 820, cy: 500, scale: 1.26, travelMs: 900 },
      { at: 0.86, cx: 960, cy: 540, scale: 1.0, travelMs: 1100 },
    ],
  },
  {
    id: "s4-dc",
    narration: "The panel supplies direct current. At twelve volts and two amps, its power is twelve times two, or twenty-four watts.",
    subjects: [{ assetId: "wb6-electron-flow", importance: 1 }],
    caption: "P = 12 V × 2 A = 24 W",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.7, cx: 900, cy: 540, scale: 1.18, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1100 },
    ],
  },
  {
    id: "s5-inverter",
    narration: "The cable feeds the inverter. It switches the steady direct current into alternating current for the house.",
    subjects: [
      { assetId: "wb6-inverter", importance: 1 },
      { assetId: "wb6-cable", importance: 0.5, secondary: true },
    ],
    caption: "DC to AC",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.66, cx: 1000, cy: 540, scale: 1.2, travelMs: 900 },
      { at: 0.88, cx: 960, cy: 540, scale: 1.0, travelMs: 1100 },
    ],
  },
  {
    id: "s6-loop",
    narration: "The meter records the flow, the board splits it, and the grid takes the surplus. Sunlight becomes clean power.",
    subjects: [
      { assetId: "wb6-home", importance: 0.9 },
      { assetId: "wb6-meter", importance: 0.6, secondary: true },
      { assetId: "wb6-pylon", importance: 0.6, secondary: true },
      { assetId: "wb6-bulb", importance: 0.5, secondary: true },
    ],
    caption: "The energy loop",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.5, cx: 960, cy: 520, scale: 1.08, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1200 },
    ],
  },
];

/** The caption assets, built once (the uploadedAssets the render merges —
 *  they ride textMode "hand", the WB-04a centerline pen). */
const CAPTION_ASSETS: Map<string, Record<string, unknown>> = new Map(
  BEATS.map((b) => {
    const a = captionAsset(`${b.id}-cap`, b.caption) as unknown as Record<string, unknown>;
    a.textMode = "hand";
    return [a.id as string, a];
  })
);

function cameraKeysFor(beat: BeatSpec, durationMs: number): CameraEvent[] {
  return beat.camera.map((k) => ({
    startMs: Math.round(k.at * durationMs),
    durationMs: k.travelMs,
    cx: k.cx,
    cy: k.cy,
    scale: k.scale,
  }));
}

/** The placements: the hero rides the composition planner (55–75% width,
 *  ≥5% margins); secondaries sit in the right/bottom quadrant band. */
function placementsFor(beat: BeatSpec, lib: Map<string, { viewBox: { w: number; h: number } }>): Array<{ assetId: string; placementId: string; placement: { x: number; y: number; scale: number; rotateDeg: number }; order: number }> {
  const hero = beat.subjects[0];
  const a = lib.get(hero.assetId);
  if (!a) throw new Error(`missing hero asset ${hero.assetId}`);
  const cap = captionAsset(`${beat.id}-cap`, beat.caption);
  const plan = planHeroComposition({
    canvasW: 1920,
    canvasH: 1080,
    assetW: a.viewBox.w,
    assetH: a.viewBox.h,
    caption: { w: cap.viewBox.w, h: cap.viewBox.h },
    importance: hero.importance,
  });
  const out: Array<{ assetId: string; placementId: string; placement: { x: number; y: number; scale: number; rotateDeg: number }; order: number }> = [
    { assetId: hero.assetId, placementId: `${beat.id}-hero`, placement: plan.subject, order: 0 },
  ];
  if (plan.caption) {
    out.push({ assetId: cap.id, placementId: `${beat.id}-cap-p`, placement: { x: plan.caption.x, y: plan.caption.y, scale: plan.caption.scale, rotateDeg: 0 }, order: 1 });
  }
  // Secondaries: the right band, vertically stacked below the caption.
  const secondaries = beat.subjects.filter((s) => s.secondary);
  let sy = plan.bounds.y1 + 60;
  for (const s of secondaries) {
    const sa = lib.get(s.assetId);
    if (!sa) throw new Error(`missing secondary asset ${s.assetId}`);
    const scale = Math.min((1920 - plan.bounds.x1 - 80) / sa.viewBox.w, (1080 * 0.9 - sy) / sa.viewBox.h, 1.0);
    if (scale <= 0.2) break;
    out.push({
      assetId: s.assetId,
      placementId: `${beat.id}-sec-${s.assetId}`,
      placement: { x: plan.bounds.x1 + 60, y: sy, scale, rotateDeg: 0 },
      order: out.length,
    });
    sy += sa.viewBox.h * scale + 48;
  }
  return out;
}

// ---- main ------------------------------------------------------------------

async function main(): Promise<void> {
  const lib = await loadLibrary([...CAPTION_ASSETS.values()] as never);
  const viewOf = (id: string) => {
    const a = lib.assets.get(id);
    if (a) return a;
    const cap = CAPTION_ASSETS.get(id);
    if (cap) return cap as never;
    throw new Error(`missing asset ${id}`);
  };

  if (fs.existsSync(OUT_DIR) && fs.readdirSync(OUT_DIR).length) throw new Error("Choose an empty --out directory");
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const narrationDir = path.join(OUT_DIR, "narration");
  const voFiles = new Map<string, string>();
  const scenes: WhiteboardScene[] = [];
  const compositionRows: Array<Record<string, unknown>> = [];

  for (const beat of BEATS) {
    const wav = path.join(narrationDir, `${beat.id}.wav`);
    synthNarration(beat.narration, wav);
    voFiles.set(beat.id, wav);
    // Duration: the narration's measured length + the comprehension hold —
    // the draw window must fit inside it; the estimator guards that.
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", wav], { encoding: "utf8" });
    const voSec = Number(JSON.parse(probe.stdout).format.duration);
    const durationMs = Math.round((voSec + 4.2) * 1000);
    const lookup = new Map([...beat.subjects.map((s) => [s.assetId, viewOf(s.assetId)] as const), [`${beat.id}-cap`, viewOf(`${beat.id}-cap`)] as const]);
    const pls = placementsFor(beat, lookup);
    for (const p of pls) {
      const a = viewOf(p.assetId);
      compositionRows.push({
        scene: beat.id,
        assetId: p.assetId,
        placement: p.placement,
        boundsShare: ((a.viewBox.w * p.placement.scale) / 1920).toFixed(3),
      });
    }
    scenes.push({
      id: beat.id,
      narration: beat.narration,
      background: "#ffffff",
      placements: pls,
      animations: [],
      camera: cameraKeysFor(beat, durationMs).map(k => ({ ...k, cx: 960, cy: 540, scale: Math.min(k.scale, 1.035) })),
      strokeChoreography: true,
      holdMs: 1200,
    });
  }

  const project: WhiteboardProject = {
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "pen-only", scale: HAND_SCALE, side: "right" },
    scenes,
  } as WhiteboardProject;

  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (!validated.project) {
    console.error("VALIDATION FAILED:", validated.errors);
    process.exit(1);
  }
  // The caption assets ride textMode "hand" — the SAME loaded library rows
  // go to the render (uploadedAssets merges them; one source).
  const uploadedAssets = [...CAPTION_ASSETS.values()] as never;

  console.log("rendering R7 solar benchmark…");
  const result = await renderWhiteboard(validated.project, {
    outDir: OUT_DIR, voFiles,
    deliveryProfile: "web-1080p",
    uploadedAssets,
  });
  console.log("render complete:", result.file);

  // ---- the evidence bundle -------------------------------------------------
  fs.writeFileSync(path.join(OUT_DIR, "composition-report.json"), JSON.stringify({ beats: compositionRows, plannerLaw: "hero 55–75% width, ≥5% margins, caption beside subject" }, null, 2));

  // The visual gates over the DELIVERED pixels (the same analysis path the
  // battery uses) + the R6 composition lens over the final frame.
  const grayPath = path.join(OUT_DIR, "_gray.raw");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", result.file, "-vf", "scale=320:180", "-pix_fmt", "gray", "-fps_mode", "passthrough", "-f", "rawvideo", grayPath]);
  const gray = fs.readFileSync(grayPath);
  fs.rmSync(grayPath, { force: true });
  const rows: FrameInkRow[] = analyzeGrayFrames(gray, 320, 180);
  const sceneMeta = (result.scenes ?? []).map((s: { frames: number }, i: number) => ({
    sceneId: BEATS[i]?.id ?? `scene-${i + 1}`,
    frames: s.frames,
    drawEventCount: 1,
    placementCount: BEATS[i]?.subjects.length ?? 1,
  }));
  const expectedFrames = sceneMeta.reduce((n, scene) => n + scene.frames, 0);
  if (rows.length !== expectedFrames) throw new Error(`Decoded ${rows.length} frames, expected ${expectedFrames}`);
  const verdicts = runVisualGates({
    rows,
    scenes: sceneMeta,
    inkFloor: 0.01,
    revealShare: 0.6,
  });
  fs.writeFileSync(path.join(OUT_DIR, "visual-gates.json"), JSON.stringify(verdicts, null, 2));

  // The composition lens: the final frame's ink bounding box (the R5
  // small-subject defect class, measured on the real render).
  const finalInk = rows[rows.length - 1];
  const lastQuartile = rows.slice(-Math.floor(rows.length / 4));
  const peakInk = Math.max(...lastQuartile.map((r) => r.inkFraction));
  const measurement = {
    finalInkFraction: finalInk.inkFraction,
    latePeakInkFraction: Number(peakInk.toFixed(4)),
    gateVerdicts: verdicts.map((v) => ({ gate: v.gate, pass: v.pass })),
  };
  fs.writeFileSync(path.join(OUT_DIR, "measurements.json"), JSON.stringify(measurement, null, 2));

  // SHA256SUMS LAST, self-excluded.
  const sumsDir = OUT_DIR;
  const files = fs.readdirSync(sumsDir).filter((f) => f !== "SHA256SUMS.txt" && f !== "_gray.raw");
  const sums = files
    .flatMap((f) => {
      const p = path.join(sumsDir, f);
      if (fs.statSync(p).isDirectory()) {
        return fs.readdirSync(p).map((g) => `${sha256(path.join(p, g))}  ${f}/${g}`);
      }
      return [`${sha256(p)}  ${f}`];
    })
    .sort()
    .join("\n");
  fs.writeFileSync(path.join(sumsDir, "SHA256SUMS.txt"), sums + "\n");
  console.log("evidence written to", OUT_DIR);
  if (verdicts.some(v => !v.pass)) throw new Error("Failed visual gates. Inspect visual-gates.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
