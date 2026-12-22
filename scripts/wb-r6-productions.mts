#!/usr/bin/env node
// WB-SPRINT-01B-R6 — the handwriting demonstration (the WB-04a centerline
// pen end to end) + the water-cycle and simple-circuit generalization
// productions. ONE harness, three render profiles:
//   --profile handwriting  (five scenes: upper/lower case, digits, math
//                           with × ÷ ± °, three sizes, underline)
//   --profile water        (the water cycle, four beats, wb6 pack)
//   --profile circuit      (the simple circuit, three beats, wb6 pack)
// All ride the SAME engine, hand compositor, illustration registry,
// handwriting system and camera keys as the solar benchmark — the
// generalization law: no production-specific corrections anywhere.
//
// node --import tsx scripts/wb-r6-productions.mts --profile branches --voice flite --out validation/branches
// Run: node --import tsx scripts/wb-r6-productions.mts --profile water
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import type { WhiteboardProject, WhiteboardScene, CameraEvent } from "../src/lib/ibismuh/whiteboard/storyboard";
import { planHeroComposition } from "../src/lib/ibismuh/whiteboard/composition";

import { windDiagram } from "../src/lib/ibismuh/whiteboard/wind-diagram";
import { branchDiagram } from "../src/lib/ibismuh/whiteboard/branch-diagram";

const args = process.argv.slice(2);
const get = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const PROFILE = get("--profile", "handwriting");
const orderedDiagram = PROFILE === "branches" || PROFILE === "wind";
const OUT_DIR = get("--out", PROFILE === "wind" ? "validation/wind" : PROFILE === "branches" ? "validation/branches" : PROFILE === "water" ? "docs/demos/wb-r6/water-cycle" : PROFILE === "circuit" ? "docs/demos/wb-r6/circuit" : "docs/demos/wb-r6/handwriting");
const FPS = 24;

function synthNarration(text: string, outPath: string): void {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (get("--voice", "espeak") === "flite") {
    fs.writeFileSync(outPath + ".txt",text);
    execFileSync("ffmpeg", ["-v","error","-f","lavfi","-i","flite=textfile=" + path.basename(outPath) + ".txt:voice=slt","-ar","48000",path.resolve(outPath)],{cwd:path.dirname(outPath)});
    return;
  }
  execFileSync("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", outPath, text]);
}

function captionAsset(id: string, text: string, size = 44): Record<string, unknown> {
  return {
    id,
    svg: `<text id="cap" x="0" y="${size}" font-size="${size}" fill="#1d3557">${text}</text>`,
    viewBox: { w: Math.max(80, text.length * size * 0.62), h: size * 1.6 },
    tags: ["caption"],
    textMode: "hand",
  };
}

interface Beat {
  id: string;
  narration: string;
  /** The direct SVG content of the beat's board asset (or a library id). */
  assetId?: string;
  customSvg?: string;
  customViewBox?: { w: number; h: number };
  caption?: string;
  captionScale?: number;
  /** Handwriting demo: the underline option rides the board asset. */
  underline?: boolean;
  camera: Array<{ at: number; cx: number; cy: number; scale: number; travelMs: number }>;
}

// The HANDWRITING demo beats — every WB-04a surface the R5 receipt called
// out, plus the symbols the R5 receipt recorded as refused.
const HANDWRITING_BEATS: Beat[] = [
  {
    id: "hw-upper-lower",
    narration: "The centerline pen writes upper case and lower case letters with natural rhythm.",
    customSvg: `<text id="t1" x="0" y="60" font-size="56" fill="#1d3557">ABCDEFGHIJKLM</text><text id="t2" x="0" y="140" font-size="56" fill="#457b9d">NOPQRSTUVWXYZ</text><text id="t3" x="0" y="230" font-size="56" fill="#1d3557">abcdefghijklmnopqrstuvwxyz</text>`,
    customViewBox: { w: 910, h: 260 },
    caption: "Upper and lower case",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "hw-digits",
    narration: "Digits and punctuation carry the same pen rhythm.",
    customSvg: `<text id="t1" x="0" y="70" font-size="60" fill="#1d3557">0123456789</text><text id="t2" x="0" y="160" font-size="60" fill="#457b9d">.,;:!?()[]{}&amp;%#@</text><text id="t3" x="0" y="250" font-size="60" fill="#1d3557">+ - = / * &lt; &gt;</text>`,
    customViewBox: { w: 660, h: 280 },
    caption: "Digits and punctuation",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "hw-math",
    narration: "The educational symbols are authored: multiplication, division, plus minus, and the degree sign.",
    customSvg: `<text id="t1" x="0" y="80" font-size="64" fill="#1d3557">12 × 4 = 48</text><text id="t2" x="0" y="180" font-size="64" fill="#457b9d">48 ÷ 6 = 8</text><text id="t3" x="0" y="280" font-size="64" fill="#1d3557">25 °C ± 2</text>`,
    customViewBox: { w: 500, h: 310 },
    caption: "The math symbols ride the pen",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "hw-sizes",
    narration: "Three font sizes stay readable at the output resolution.",
    customSvg: `<text id="t1" x="0" y="70" font-size="76" fill="#1d3557">Large title line</text><text id="t2" x="0" y="180" font-size="52" fill="#457b9d">Medium supporting line</text><text id="t3" x="0" y="270" font-size="36" fill="#1d3557">Small caption line for detail notes</text>`,
    customViewBox: { w: 800, h: 300 },
    caption: "Three sizes",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "hw-underline",
    narration: "Underlines and word spacing ride the same law.",
    customSvg: `<text id="t1" x="0" y="90" font-size="60" fill="#1d3557">Handwriting is the message</text><text id="t2" x="0" y="210" font-size="52" fill="#457b9d">the pen keeps the truth</text>`,
    customViewBox: { w: 990, h: 250 },
    caption: "Underline and rhythm",
    underline: true,
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
];

// The WATER CYCLE beats (the generalization production A2).
const WATER_BEATS: Beat[] = [
  {
    id: "wc-sun",
    narration: "The sun drives the water cycle. Its heat lifts water from every surface.",
    assetId: "wb6-evaporation",
    caption: "Evaporation",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.7, cx: 940, cy: 520, scale: 1.15, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1000 },
    ],
  },
  {
    id: "wc-cloud",
    narration: "Rising vapor cools into clouds, carried across the sky.",
    assetId: "wb6-cloud",
    caption: "Condensation",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "wc-rain",
    narration: "The clouds release the water as rain, back to the ground.",
    assetId: "wb6-rain",
    caption: "Precipitation",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
  {
    id: "wc-loop",
    narration: "Sunlight, vapor, cloud, rain — the cycle repeats, powered by the sun.",
    assetId: "wb6-sun",
    caption: "The cycle repeats",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.8, cx: 960, cy: 540, scale: 1.12, travelMs: 1000 },
    ],
  },
];

// The SIMPLE CIRCUIT beats (the generalization production A3).
const CIRCUIT_BEATS: Beat[] = [
  {
    id: "cc-battery",
    narration: "The cell supplies voltage. With the switch open, there is no complete path for current. The lamp stays off.",
    assetId: "wb6-circuit-open",
    caption: "Open switch: lamp off",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.0, travelMs: 0 },
      { at: 0.7, cx: 880, cy: 560, scale: 1.18, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1000 },
    ],
  },
  {
    id: "cc-switch",
    narration: "Close the switch. Current can now flow through the lamp and back to the cell. The lamp lights up.",
    assetId: "wb6-circuit",
    caption: "Closed switch: lamp on",
    camera: [
      { at: 0, cx: 960, cy: 540, scale: 1.02, travelMs: 0 },
      { at: 0.6, cx: 1040, cy: 520, scale: 1.2, travelMs: 900 },
      { at: 0.9, cx: 960, cy: 540, scale: 1.0, travelMs: 1000 },
    ],
  },
  {
    id: "cc-bulb",
    narration: "The filament heats up and glows. It converts electrical energy into light and heat.",
    assetId: "wb6-bulb",
    caption: "Light and heat",
    camera: [{ at: 0, cx: 960, cy: 540, scale: 1.05, travelMs: 0 }],
  },
];

const comparison: Beat[] = [
  {id:"one-loop", caption:"Series - one path", narration:"Start at the cell on the left. Follow the wire through the closed switch, then through both lamps, and back to the cell. This single path makes a series circuit.", ...branchDiagram("series",false)},
  {id:"break", caption:"Open switch - both off", narration:"Now open the switch. Notice the small gap at the top. There is no longer a complete path back to the cell. Current stops everywhere in the loop, so both lamps go out.", ...branchDiagram("series",true)},
  {id:"two-paths", caption:"Parallel - two paths", narration:"Now give the lamps separate branches. The open switch breaks the upper path, but trace the lower wire. It still connects both ends of the cell through a lamp. That lamp stays on.", ...branchDiagram("parallel",true)},
].map(b => ({...b, camera:[{at:0,cx:960,cy:540,scale:1,travelMs:0}]}));
const wind: Beat[] = [
  { id:"rotor", caption:"Wind turns the blades", narration:"Wind carries energy. As air passes over each curved blade, it creates a lifting force. Part of that force turns the rotor.", ...windDiagram("wind") },
  { id:"generator", caption:"Motion becomes electricity", narration:"The spinning rotor drives a generator. It converts motion into electrical energy. Power lines carry that energy to homes, where a lamp turns some of it into light.", ...windDiagram("delivery") },
].map(b => ({...b,camera:[{at:0,cx:960,cy:540,scale:1,travelMs:0}]}));
const BEATS = PROFILE === "wind" ? wind : PROFILE === "branches" ? comparison : PROFILE === "water" ? WATER_BEATS : PROFILE === "circuit" ? CIRCUIT_BEATS : HANDWRITING_BEATS;

function cameraKeysFor(beat: Beat, durationMs: number): CameraEvent[] {
  return beat.camera.map((k) => ({ startMs: Math.round(k.at * durationMs), durationMs: k.travelMs, cx: k.cx, cy: k.cy, scale: k.scale }));
}

async function main(): Promise<void> {
  const custom = BEATS.filter((b) => b.customSvg).map((b) => {
    const svg = b.customSvg;
    const box = b.customViewBox;
    if (!svg || !box) throw new Error(`beat ${b.id} carries customSvg without its viewBox`);
    return {
      id: `${b.id}-board`,
      svg,
      viewBox: box,
      tags: ["board"],
      textMode: "hand" as const,
      ...(b.underline ? { underline: true } : {}),
    };
  });
  const caps = BEATS.filter((b) => b.caption).map((b) => {
    const text = b.caption;
    if (!text) throw new Error(`beat ${b.id} carries the caption flag without text`);
    return captionAsset(`${b.id}-cap`, text, b.captionScale);
  });
  const lib = await loadLibrary([...custom, ...caps] as never);
  if (lib.warnings.length) throw new Error(JSON.stringify(lib.warnings));

  if (fs.existsSync(OUT_DIR) && fs.readdirSync(OUT_DIR).length) throw new Error("Choose an empty --out directory");
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const voFiles = new Map<string, string>();
  const scenes: WhiteboardScene[] = [];
  for (const beat of BEATS) {
    const wav = path.join(OUT_DIR, "narration", `${beat.id}.wav`);
    synthNarration(beat.narration, wav);
    voFiles.set(beat.id, wav);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", wav], { encoding: "utf8" });
    const voSec = Number(JSON.parse(probe.stdout).format.duration);
    const durationMs = Math.round((voSec + 4.2) * 1000);
    const boardId = beat.customSvg ? `${beat.id}-board` : beat.assetId;
    if (!boardId) throw new Error(`beat ${beat.id} carries neither customSvg nor assetId`);
    const board = lib.assets.get(boardId);
    if (!board) throw new Error(`missing board asset ${boardId}`);
    const isWide = board.viewBox.w > 600;
    const plan = planHeroComposition({
      canvasW: 1920,
      canvasH: 1080,
      assetW: board.viewBox.w,
      assetH: board.viewBox.h,
      caption: beat.caption ? (lib.assets.get(`${beat.id}-cap`)?.viewBox ?? { w: 300, h: 70 }) : undefined,
      importance: isWide ? 0.9 : 0.62,
    });
    const placements: Array<{ assetId: string; placementId: string; placement: { x: number; y: number; scale: number; rotateDeg: number }; order: number }> = [
      { assetId: boardId, placementId: `${beat.id}-hero`, placement: plan.subject, order: 0 },
    ];
    if (beat.caption && plan.caption) {
      placements.push({ assetId: `${beat.id}-cap`, placementId: `${beat.id}-cap-p`, placement: { x: plan.caption.x, y: plan.caption.y, scale: plan.caption.scale, rotateDeg: 0 }, order: 1 });
    }
    scenes.push({
      id: beat.id,
      narration: beat.narration,
      background: "#ffffff",
      placements,
      animations: [],
      camera: cameraKeysFor(beat, durationMs).map(k => ({ ...k, cx: 960, cy: 540, scale: Math.min(k.scale, 1.035) })),
      // The branch diagram supplies its own electrically meaningful pen order.
      strokeChoreography: !orderedDiagram,
      holdMs: 1200,
    });
  }

  const project = { ...(orderedDiagram ? {qualityProfile: "whiteboard-wb03b-directed-v1"} : {}), width: 1920, height: 1080, fps: FPS, hand: { style: PROFILE === "handwriting" ? "pen" : "pen-only", scale: 1, side: "right" }, scenes } as WhiteboardProject;
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (!validated.project) {
    console.error("VALIDATION FAILED:", validated.errors);
    process.exit(1);
  }
  console.log(`rendering ${PROFILE} (${scenes.length} scenes)…`);
  const result = await renderWhiteboard(validated.project, { outDir: OUT_DIR, voFiles, deliveryProfile: "web-1080p", uploadedAssets: [...custom, ...caps] as never });
  console.log("render complete:", result.file);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
