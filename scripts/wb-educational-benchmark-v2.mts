#!/usr/bin/env node
/**
 * WB-INTEGRATION-02 Phase 4/5 — the corrected educational benchmark (LOCAL tooling).
 *
 * Phase 4 determination driver: replays the ORIGINAL WB-INTEGRATION-01
 * educational placement math (the defective fixture) and prints the exact
 * clamped boxes + the area arithmetic, then builds the CORRECTED layouts and
 * renders two videos through the ONE production pipeline
 * (src/lib/ibismuh/whiteboard/render.ts — Playwright Chromium + FFmpeg):
 *
 *   C. educational-illustration-v2 — the same five library assets in the same
 *      semantic order, at a size that fits the board (scale 2 = 400×400 px
 *      boxes), in a verified 3+2 grid with 140 px gutters, plus a journey
 *      connector pass tying the five regions together. Draw order = semantic
 *      order (book → lightbulb → gear → arrow-growth → graduation-cap →
 *      connectors).
 *   D. educational-diagram — a three-node labeled flow (open-book READ →
 *      gear PRACTICE → graduation-cap MASTER) with node-to-node connectors
 *      drawn BETWEEN the nodes in dependency order (sequential explanation:
 *      every draw step matches the narration beat that explains it).
 *
 * The fail-fast overlap guard is the defect's antidote: the original script
 * SILENTLY CLAMPED impossible placements into an overlapping band; this
 * script computes every box, asserts pairwise non-overlap with a minimum
 * gutter, and dies with the offending pair table if the layout cannot be
 * honored. No engine file is touched; nothing is committed.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/storyboard";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const OUT_DIR = path.join(root, "validation", "wb-educational-v2");
const sha256File = (f: string): string => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
function die(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}
function ffprobeJson(file: string): { format: { duration: string }; streams: Array<{ codec_type: string; codec_name: string; width: number; height: number; r_frame_rate: string; nb_frames?: string }> } {
  return JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8", timeout: 120000 }),
  );
}

interface Box { id: string; x: number; y: number; w: number; h: number }

// ---------------------------------------------------------------------------
// Phase 4 — replay the ORIGINAL (defective) placement math, byte-for-byte
// the numbers the WB-INTEGRATION-01 driver used (viewBoxes 200×200, scale 5,
// centers as authored, the same clamp). Print the boxes the engine received.
// ---------------------------------------------------------------------------
function replayOriginalEducationalLayout(): { boxes: Box[]; oversubscription: number } {
  const width = 1920;
  const height = 1080;
  const ids = ["open-book", "lightbulb", "gear", "arrow-growth", "graduation-cap"];
  const centers = [
    { x: 260, y: 640 },
    { x: 700, y: 470 },
    { x: 1140, y: 640 },
    { x: 1560, y: 470 },
    { x: 960, y: 880 },
  ];
  const scale = 5; // the original eduScale
  const vw = 200;
  const vh = 200; // every one of the five library assets is a 200×200 viewBox
  const boxes: Box[] = ids.map((id, i) => ({
    id,
    x: Math.max(20, Math.min(width - 20 - vw * scale, Math.round(centers[i].x - (vw * scale) / 2))),
    y: Math.max(20, Math.min(height - 20 - vh * scale, Math.round(centers[i].y - (vh * scale) / 2))),
    w: vw * scale,
    h: vh * scale,
  }));
  const boardArea = width * height;
  const inkArea = boxes.length * boxes[0].w * boxes[0].h;
  return { boxes, oversubscription: inkArea / boardArea };
}

// ---------------------------------------------------------------------------
// The fail-fast layout guard the original script lacked.
// ---------------------------------------------------------------------------
function assertNoOverlap(boxes: Box[], minGutter: number, label: string): void {
  const offenders: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a.x < 20 || a.y < 20 || a.x + a.w > 1900 || a.y + a.h > 1060) {
      offenders.push(`${a.id}: box [${a.x},${a.y} ${a.w}×${a.h}] leaves the 20 px safe area`);
    }
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const gx = Math.max(a.x, b.x) < Math.min(a.x + a.w, b.x + b.w) ? 0 : Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
      const gy = Math.max(a.y, b.y) < Math.min(a.y + a.h, b.y + b.h) ? 0 : Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
      const gap = Math.max(gx, gy); // separation along at least one axis = no overlap
      if (gap < minGutter) offenders.push(`${a.id} ↔ ${b.id}: separation ${gap} px < ${minGutter} px`);
    }
  }
  if (offenders.length > 0) die(`${label} layout violates the overlap guard:\n  ${offenders.join("\n  ")}`);
  console.log(`[${label}] overlap guard PASS — ${boxes.length} boxes, min separation ≥ ${minGutter} px`);
  for (const b of boxes) console.log(`  ${b.id.padEnd(22)} box x=${b.x} y=${b.y} ${b.w}×${b.h}`);
}

function box(placement: { x: number; y: number; scale: number }, v: { w: number; h: number }, id: string): Box {
  return { id, x: placement.x, y: placement.y, w: Math.round(v.w * placement.scale), h: Math.round(v.h * placement.scale) };
}

function uploadAsset(id: string, svg: string, w: number, h: number, tags: string[]): WhiteboardAsset {
  return { id, svg: sanitizeSvg(svg), viewBox: { w, h }, tags };
}

async function renderOne(name: string, project: WhiteboardProject, uploadedAssets: WhiteboardAsset[]) {
  const outDir = path.join(OUT_DIR, name);
  fs.mkdirSync(outDir, { recursive: true });
  const lib = loadLibrary(uploadedAssets);
  const validation = validateWhiteboardProject(project, {
    assetIds: new Set([...lib.assets.keys()]),
    pathIdsByAsset: new Map([...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.paths.map((p) => p.id))])),
    textIdsByAsset: new Map([...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.texts.map((t) => t.id))])),
  });
  if (validation.project === null) die(`${name}: project validation failed — ${JSON.stringify(validation.errors)}`);
  console.log(`[${name}] rendering through the production pipeline…`);
  const result = await renderWhiteboard(project, { outDir, uploadedAssets });
  const mp4 = path.join(outDir, "final.mp4");
  if (!fs.existsSync(mp4)) die(`${name}: renderer did not produce final.mp4`);
  const probe = ffprobeJson(mp4);
  const videoStream = probe.streams.find((s) => s.codec_type === "video");
  const record = {
    name,
    mp4,
    mp4Bytes: fs.statSync(mp4).size,
    mp4Sha256: sha256File(mp4),
    durationSec: Number(probe.format.duration).toFixed(2),
    width: videoStream?.width,
    height: videoStream?.height,
    fps: videoStream?.r_frame_rate,
    codec: videoStream?.codec_name,
    frames: videoStream?.nb_frames ? Number(videoStream.nb_frames) : undefined,
    rendererFile: result.file,
    productionReceipt: (result as { production?: unknown }).production ?? null,
    choreographyReceipts: (result as { choreography?: unknown }).choreography ?? null,
    completion: (result as { completion?: unknown }).completion ?? null,
  };
  fs.writeFileSync(path.join(outDir, "render-receipt.json"), JSON.stringify(record, null, 2) + "\n");
  console.log(`[${name}] ${record.durationSec}s ${record.width}×${record.height}@${record.fps} ${record.codec}, ${record.frames} frames, ${(record.mp4Bytes / 1024).toFixed(0)} KB, sha256 ${String(record.mp4Sha256).slice(0, 16)}…`);
  return record;
}

const width = 1920;
const height = 1080;
const lib = loadLibrary([]);
const viewBoxOf = (id: string): { w: number; h: number } => {
  const v = lib.libraryIndex.viewBoxByAsset.get(id);
  if (!v) die(`library asset missing: ${id}`);
  return v;
};

// ---------------------------------------------------------------------------
// Phase 4 receipt — the defective fixture replay (printed + stored)
// ---------------------------------------------------------------------------
const replay = replayOriginalEducationalLayout();
console.log(`[phase4] ORIGINAL fixture replay: five 200×200-viewBox assets at scale 5 → ${replay.boxes[0].w}×${replay.boxes[0].h} px each`);
console.log(`[phase4] ink area ${replay.boxes.length} × ${replay.boxes[0].w}×${replay.boxes[0].h} = ${(replay.boxes.length * replay.boxes[0].w * replay.boxes[0].h / 1e6).toFixed(2)} Mpx² vs board ${(width * height / 1e6).toFixed(2)} Mpx² → ${(replay.oversubscription * 100).toFixed(0)}% oversubscription — overlap is arithmetically unavoidable`);
for (const b of replay.boxes) console.log(`  clamped ${b.id.padEnd(15)} x=${b.x} y=${b.y} ${b.w}×${b.h}`);
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "phase4-defect-replay.json"), JSON.stringify({
  probe: "wb-educational-v2 phase4 defect replay",
  originalScript: "scripts/wb-integration-render-evidence.mts (WB-INTEGRATION-01)",
  rootCause: "fixture sizing (eduScale 5 on 200×200 viewBoxes → 1000×1000 px boxes, 242% of board area) + a silent min/max clamp that packed the impossible layout into the safe band instead of failing",
  engineVerdict: "wb-page.ts composeScene translate(x,y) rotate(r) scale(s) — honored the placements exactly; the defect is NOT in the production engine",
  oversubscription: replay.oversubscription,
  clampedBoxes: replay.boxes,
}, null, 2) + "\n");

// ---------------------------------------------------------------------------
// C. educational-illustration-v2 — five library assets, verified 3+2 grid
// ---------------------------------------------------------------------------
const EDU_IDS = ["open-book", "lightbulb", "gear", "arrow-growth", "graduation-cap"] as const;
const eduScale = 2; // 200×200 viewBox → 400×400 board px: five of these fit with 140 px gutters
const eduTopLeft = [
  { x: 220, y: 200 }, // open-book       row 1 left   center (420, 400)
  { x: 760, y: 200 }, // lightbulb       row 1 middle center (960, 400)
  { x: 1300, y: 200 }, // gear           row 1 right  center (1500, 400)
  { x: 490, y: 630 }, // arrow-growth    row 2 left   center (690, 830)
  { x: 1030, y: 630 }, // graduation-cap row 2 right  center (1230, 830)
];
const eduPlacements = EDU_IDS.map((id, i) => {
  const v = viewBoxOf(id);
  const placement = { x: eduTopLeft[i].x, y: eduTopLeft[i].y, scale: eduScale, rotateDeg: 0 };
  return { assetId: id, placement, order: i, box: box(placement, v, id) };
});
assertNoOverlap(eduPlacements.map((p) => p.box), 24, "C educational-illustration-v2");

// the journey connector pass — one full-board upload asset, drawn last
const journeySvg = [
  // row-1 gutter arrows (gutters x [620,760] and [1160,1300] at y 400)
  `<path id="jr-book-bulb" d="M 640 400 L 742 400" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-book-bulb-head-a" d="M 742 400 L 728 390" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-book-bulb-head-b" d="M 742 400 L 728 410" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-bulb-gear" d="M 1180 400 L 1282 400" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-bulb-gear-head-a" d="M 1282 400 L 1268 390" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-bulb-gear-head-b" d="M 1282 400 L 1268 410" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  // row-2 gutter arrow (gutter x [890,1030] at y 830)
  `<path id="jr-arrow-cap" d="M 910 830 L 1012 830" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-arrow-cap-head-a" d="M 1012 830 L 998 820" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-arrow-cap-head-b" d="M 1012 830 L 998 840" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  // the row gutter (y band [600,630]) carries gear → arrow-growth
  `<path id="jr-gear-arrow" d="M 1500 610 Q 1100 626 704 622" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-gear-arrow-head-a" d="M 704 622 L 718 612" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
  `<path id="jr-gear-arrow-head-b" d="M 704 622 L 720 630" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
].join("\n");
const journeyAsset = uploadAsset("journey-connectors", journeySvg, width, height, ["upload", "generated", "diagram"]);
const journeyBox: Box = { id: "journey-connectors", x: 0, y: 0, w: width, h: height };
const eduUploaded = [journeyAsset];

const eduProject: WhiteboardProject = {
  title: "wb-educational-v2 — corrected multi-object educational illustration",
  width,
  height,
  fps: 24,
  hand: { style: "photo", scale: 1 },
  qualityProfile: "whiteboard-premium-v1",
  productionIntent: "professional",
  scenes: [
    {
      id: "learning-path",
      narration: "you read the book the idea lights up the gears turn the arrow grows your skill and the graduation cap rewards the work",
      durationMs: 16000,
      strokeChoreography: true,
      placements: [
        ...eduPlacements.map((p) => ({ assetId: p.assetId, placement: p.placement, order: p.order })),
        { assetId: "journey-connectors", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, order: 5 },
      ],
      animations: [],
      camera: [],
    },
  ],
};

// ---------------------------------------------------------------------------
// D. educational-diagram — labeled three-node flow, connectors between nodes
// ---------------------------------------------------------------------------
const nodeScale = 2;
const NODE_IDS = ["open-book", "gear", "graduation-cap"] as const;
const nodeTopLeft = [
  { x: 220, y: 180 }, // open-book       center (420, 380)
  { x: 760, y: 180 }, // gear            center (960, 380)
  { x: 1300, y: 180 }, // graduation-cap center (1500, 380)
];
const nodePlacements = NODE_IDS.map((id, i) => {
  const v = viewBoxOf(id);
  const placement = { x: nodeTopLeft[i].x, y: nodeTopLeft[i].y, scale: nodeScale, rotateDeg: 0 };
  return { assetId: id, placement, order: i * 3, box: box(placement, v, id) };
});

function labelAsset(id: string, text: string, w: number): WhiteboardAsset {
  return uploadAsset(
    id,
    `<text id="${id}-t" x="${Math.round(w / 2)}" y="70" font-family="DejaVu Sans, sans-serif" font-size="64" font-weight="bold" fill="#1d3557" text-anchor="middle">${text}</text>`,
    w,
    100,
    ["upload", "generated", "label"],
  );
}
const labelRead = labelAsset("label-read", "READ", 320);
const labelPractice = labelAsset("label-practice", "PRACTICE", 480);
const labelMaster = labelAsset("label-master", "MASTER", 440);
const labelReadPlacement = { x: 260, y: 610, scale: 1, rotateDeg: 0 };
const labelPracticePlacement = { x: 720, y: 610, scale: 1, rotateDeg: 0 };
const labelMasterPlacement = { x: 1280, y: 610, scale: 1, rotateDeg: 0 };

function connectorAsset(id: string, dSeg: string, dHeadA: string, dHeadB: string): WhiteboardAsset {
  return uploadAsset(
    id,
    [
      `<path id="${id}-seg" d="${dSeg}" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
      `<path id="${id}-head-a" d="${dHeadA}" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
      `<path id="${id}-head-b" d="${dHeadB}" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>`,
    ].join("\n"),
    width,
    height,
    ["upload", "generated", "diagram"],
  );
}
const conn1 = connectorAsset("conn-read-practice", "M 640 380 L 742 380", "M 742 380 L 728 370", "M 742 380 L 728 390");
const conn2 = connectorAsset("conn-practice-master", "M 1180 380 L 1282 380", "M 1282 380 L 1268 370", "M 1282 380 L 1268 390");

const diagBoxes: Box[] = [
  ...nodePlacements.map((p) => p.box),
  box(labelReadPlacement, labelRead.viewBox, "label-read"),
  box(labelPracticePlacement, labelPractice.viewBox, "label-practice"),
  box(labelMasterPlacement, labelMaster.viewBox, "label-master"),
];
assertNoOverlap(diagBoxes, 24, "D educational-diagram");

const diagProject: WhiteboardProject = {
  title: "wb-educational-v2 — labeled three-node educational diagram (sequential explanation)",
  width,
  height,
  fps: 24,
  hand: { style: "photo", scale: 1 },
  qualityProfile: "whiteboard-premium-v1",
  productionIntent: "professional",
  scenes: [
    {
      id: "read-practice-master",
      narration: "first you read the lesson then you practice the skill until mastery rewards the work",
      durationMs: 12000,
      strokeChoreography: true,
      placements: [
        { assetId: "open-book", placement: nodePlacements[0].placement, order: 0 },
        { assetId: "label-read", placement: labelReadPlacement, order: 1 },
        { assetId: "conn-read-practice", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, order: 2 },
        { assetId: "gear", placement: nodePlacements[1].placement, order: 3 },
        { assetId: "label-practice", placement: labelPracticePlacement, order: 4 },
        { assetId: "conn-practice-master", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, order: 5 },
        { assetId: "graduation-cap", placement: nodePlacements[2].placement, order: 6 },
        { assetId: "label-master", placement: labelMasterPlacement, order: 7 },
      ],
      animations: [],
      camera: [],
    },
  ],
};

const diagUploaded = [labelRead, labelPractice, labelMaster, conn1, conn2];

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const which = process.argv[2] ?? "all";
  if (which === "c" || which === "all") await renderOne("educational-illustration-v2", eduProject, eduUploaded);
  if (which === "d" || which === "all") await renderOne("educational-diagram", diagProject, diagUploaded);
  const summary = {
    probe: "wb-educational-v2 corrected benchmark",
    tree: "integration/wb-unified-2026-12-15 @ 6b11e2dc (tree d2558f5b…, byte-verified) — no engine file touched",
    phase4: "defect replay + determination receipts in phase4-defect-replay.json (root cause: benchmark fixture sizing + silent clamp; engine honored placements)",
    layoutGuard: "fail-fast pairwise non-overlap assertion, min gutter 24 px — both layouts PASS",
    videos: [
      ...(fs.existsSync(path.join(OUT_DIR, "educational-illustration-v2", "render-receipt.json")) ? [JSON.parse(fs.readFileSync(path.join(OUT_DIR, "educational-illustration-v2", "render-receipt.json"), "utf8"))] : []),
      ...(fs.existsSync(path.join(OUT_DIR, "educational-diagram", "render-receipt.json")) ? [JSON.parse(fs.readFileSync(path.join(OUT_DIR, "educational-diagram", "render-receipt.json"), "utf8"))] : []),
    ],
  };
  fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`summary: ${path.join(OUT_DIR, "summary.json")}`);
}
main().catch((e) => die(e instanceof Error ? (e.stack ?? e.message) : String(e)));
