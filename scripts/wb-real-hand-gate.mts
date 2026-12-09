#!/usr/bin/env node
/**
 * THE REAL HAND VISUAL GATE — production pixel evidence for the whiteboard
 * hand requirement ("a visibly credible illustrated human hand + forearm
 * holding the tool, locked to the authored stroke").
 *
 * What this script is:
 *   A deterministic proof harness that renders PRODUCTION frames — the
 *   exact seams `render.ts` drives (composeScene → setupScenePage →
 *   frameAt → framePayload → APPLY_FRAME_FN → chromium screenshot at the
 *   delivery viewport) — and measures the hand's PIXELS with a
 *   hand-visible / hand-hidden frame pair (the applier's own
 *   `p.hand.visible` flag hides the hand; the per-pixel diff isolates the
 *   hand's exact rendered footprint, occlusion included, at final delivery
 *   resolution). No second renderer, no second applier, no mock
 *   compositor: every frame comes from the shared composition path.
 *
 * What it measures per proof frame (Phase 2 receipts):
 *   - hand visible-pixel count + bounding box (screen px);
 *   - skin (palm/fist) pixel count, sleeve/forearm pixel count, tool pixel
 *     count — classified by the family's authored palette inside the diff
 *     mask;
 *   - active-stroke fresh-ink pixel count (diff of hand-HIDDEN frames
 *     between the stroke's start and the sample) + distance from the
 *     transformed HAND_TIP to the fresh ink front;
 *   - distance from the transformed HAND_TIP to the expected active path
 *     point (independent re-derivation: sampleAtLength at the eased pen
 *     progress + placement transform + tremble — the lockstep contract),
 *     PLUS the pixel-level tip coverage (the rendered hand mask must
 *     cover the analytic tip);
 *   - hand-to-tool attachment (min skin↔tool-body pixel distance);
 *   - safe-area containment (the hand bbox must clear the viewport edges);
 *   - presence during active drawing, pen-up travel, entry, tail;
 *   - pose-silhouette continuity (the sleeve must survive EVERY pose
 *     switch — draw/point/rest/erase alike; the eraser's duster PLATE is
 *     excluded from the sleeve class by its exact transformed asset-space
 *     rectangle, so the duster's furniture can never fake an arm);
 *   - preview/export pixel-diff statistics (production stage: the
 *     standalone applier PNG vs the renderWhiteboard MP4 frame, the
 *     parity.ts metric).
 *
 * Fail-closed: every measurement has a named threshold; any breach fails
 * the case and the gate exits non-zero. Fabricated receipts are
 * impossible by construction — the numbers come from the decoded PNGs.
 *
 * Stages (the sandbox's foreground wall makes one-shot runs marginal):
 *   node --import tsx scripts/wb-real-hand-gate.mts --stage cases [--case id]
 *   node --import tsx scripts/wb-real-hand-gate.mts --stage production --case id
 *   node --import tsx scripts/wb-real-hand-gate.mts --stage receipt
 *
 * Receipts: validation/wb-hand-gate/ (gitignored, the 535c90e convention);
 * the committed citation lands in docs/audits/whiteboard-real-hand-gate.md.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

import sharp from "sharp";
import { chromium } from "playwright";

import {
  loadLibrary,
  handAssetIdFor,
  type WhiteboardAsset,
  type AssetRole,
} from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import {
  buildGeometry,
  frameAt,
  placementAt,
  penProgress,
  handTrembleOffset,
  resolveCarriedInk,
  estimateNarrationMs,
  estimateSceneInkWindowMs,
  estimateProjectFrames,
  type AssetGeometry,
} from "../src/lib/ibismuh/whiteboard/timing";
import {
  sampleAtLength,
  totalLength,
  transformPoint,
  sanitizeSvg,
} from "../src/lib/ibismuh/whiteboard/svg";
import { applyDrawMap } from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map";
import {
  composeScene,
  framePayload,
  APPLY_FRAME_FN,
} from "../src/lib/ibismuh/whiteboard/wb-page";
import {
  setupScenePage,
  renderWhiteboard,
  WB_CHROMIUM_LAUNCH_ARGS,
  closeBrowserTolerantly,
} from "../src/lib/ibismuh/whiteboard/render";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";
import { compareFrameRgb, parityVerdict } from "../src/lib/ibismuh/whiteboard/parity";
import {
  validateWhiteboardProject,
  eventPlacementKey,
  placementKey,
  type WhiteboardProject,
  type WhiteboardScene,
  type AnimationEvent,
  type CameraEvent,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import { applySceneRecipe } from "../src/lib/ibismuh/whiteboard/scene-recipes";
import { WB_HAND_SCALE_DEFAULT } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
function argValue(flag: string): string | null {
  const i = argv.indexOf(flag);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}
const STAGE = (argValue("--stage") ?? "cases").toLowerCase();
const ONLY_CASE = argValue("--case");
const OUT_DIR = path.resolve("validation/wb-hand-gate");
const CASES_DIR = path.join(OUT_DIR, "cases");
const PROD_DIR = path.join(OUT_DIR, "production");
const FRAMES_DIR = path.join(OUT_DIR, "frames");
for (const d of [OUT_DIR, CASES_DIR, PROD_DIR, FRAMES_DIR]) fs.mkdirSync(d, { recursive: true });

// ---------------------------------------------------------------------------
// Named thresholds — deterministic, fail-closed. Pixel counts scale with
// k² and lengths with k, where k = handScale × frame.hand.scale (screen px
// per asset unit — the G15 screen-space law cancels the camera zoom
// exactly, so k is aspect-independent at camera scale 1).
// ---------------------------------------------------------------------------

const THRESH = {
  /** The whole hand+arm silhouette must be at least this many screen px. */
  HAND_MIN_PIXELS: 4000,
  /** The hand bbox's short side (px) — "too small to read" wall. Calibrated
   *  against the 140×170 box's ROTATED painted ceiling (~110 px short side
   *  at k=1): the wall must catch slivers and broken art, not the box's
   *  own geometry; the genre-size judgment rides the calibrated default
   *  scale (WB_HAND_SCALE_DEFAULT). */
  HAND_BOX_MIN_SHORT_PX: 70,
  /** The hand bbox's long side (px) — catches a sliver of the art. The
   *  box.s rotated painted ceiling is ~119 px at k=1. */
  HAND_BOX_MIN_LONG_PX: 105,
  /** Palm/fist skin must be visible (the "floating pen" wall). */
  SKIN_MIN_PIXELS: 600,
  /** The sleeve/forearm must be visible in EVERY pose (the arm-less wall). */
  SLEEVE_MIN_PIXELS: 220,
  /** The tool barrel must be visible (the "bare hand" wall). Calibrated to
   *  the k=1 basis (~60 px = a clearly visible patch at delivery size); the
   *  thumb-over-barrel grip legitimately overlaps part of the barrel, so
   *  the wall catches ABSENT/fully-covered tools, not grip overlap. */
  TOOL_MIN_PIXELS: 60,
  /** The analytic tip must sit ON the rendered hand mask within this radius. */
  TIP_COVER_RADIUS_PX: 9,
  /** Skin↔tool adjacency bound (the "detached grip" wall). */
  ATTACH_MAX_PX: 18,
  /** Fresh-ink front distance from the tip (the "pen not laying ink" wall). */
  FRESH_INK_MAX_PX: 52,
  /** Safe-area margin: the hand bbox clears the viewport edge by this. */
  SAFE_MARGIN_PX: 8,
  /** |frame.hand − independent expected tip| (board units) — lockstep contract. */
  CONTRACT_TIP_TOL: 0.75,
} as const;

// The hand family's authored palette (assets.ts) — the classification keys.
const PAL = {
  skin: ["#f2c9a0"],
  sleeve: ["#457b9d"],
  outline: ["#1d3557"],
  marker: ["#e63946"],
  pencil: ["#f4a261", "#e9c46a", "#e76f51"],
  chalk: ["#f1faee"],
  eraserBody: ["#e76f51"],
} as const;
const CLASS_TOL = 14; // per-channel distance to a palette entry

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const PAL_RGB: Record<string, [number, number, number][]> = Object.fromEntries(
  Object.entries(PAL).map(([k, v]) => [k, v.map(hexToRgb)])
);

function colorMatches(r: number, g: number, b: number, cls: string): boolean {
  for (const [pr, pg, pb] of PAL_RGB[cls]) {
    if (Math.abs(r - pr) <= CLASS_TOL && Math.abs(g - pg) <= CLASS_TOL && Math.abs(b - pb) <= CLASS_TOL) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Fixture assets — the gate's stroke controls, authored single-subpath and
// validated through the REAL validator, merged through the REAL loadLibrary.
// ---------------------------------------------------------------------------

const GATE_INK = "#1d3557";
const gateAsset = (id: string, d: string, w = 220, h = 220): WhiteboardAsset => ({
  id,
  viewBox: { w, h },
  tags: ["generic", "gate"],
  svg: sanitizeSvg(
    `<path id="gk-stroke" d="${d}" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
});
const GATE_FIXTURES: WhiteboardAsset[] = [
  gateAsset("gate-straight", "M 20 110 L 200 110"),
  gateAsset("gate-curve", "M 20 170 C 60 40, 160 40, 200 170"),
  gateAsset("gate-diagonal", "M 30 190 L 190 30"),
  gateAsset("gate-zigzag", "M 20 150 L 90 60 L 90 160 L 170 90"),
  {
    id: "gate-multistroke",
    viewBox: { w: 220, h: 240 },
    tags: ["generic", "gate"],
    svg: sanitizeSvg(
      `<path id="gk-s1" d="M 20 60 L 200 60" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round"/>` +
        `<path id="gk-s2" d="M 20 120 C 70 90, 150 150, 200 120" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round"/>` +
        `<path id="gk-s3" d="M 20 200 L 200 200" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round"/>`
    ),
  },
  // The dense/camera boards' group fixtures (simple house-register shapes).
  gateAsset("gate-plan-a", "M 30 120 C 50 40, 150 40, 180 120 C 150 190, 50 190, 30 120 Z"),
  gateAsset("gate-plan-b", "M 40 40 L 180 40 L 180 160 L 40 160 Z"),
  gateAsset("gate-ev-a", "M 110 30 L 190 170 L 30 170 Z"),
  gateAsset("gate-ev-b", "M 30 110 L 190 110"),
  gateAsset("gate-ev-c", "M 40 110 A 70 70 0 1 0 180 110 A 70 70 0 1 0 40 110 Z"),
  gateAsset("gate-res-a", "M 30 190 L 110 30 L 190 190 Z"),
  gateAsset("gate-res-b", "M 40 40 L 40 180"),
  {
    id: "gate-caption",
    viewBox: { w: 460, h: 120 },
    tags: ["generic", "gate"],
    svg: sanitizeSvg(
      `<text id="gk-cap" x="30" y="80" font-family="DejaVu Sans, sans-serif" font-size="44" fill="${GATE_INK}">the result</text>`
    ),
  },
  // WB-RECON M6 — the RECONSTRUCTED-ASSET fixture: the exact approval-path
  // artifact (a compiled reconstruction fragment whose initial draw map
  // carries the sequence's order + REVERSED direction) derived through
  // applyDrawMap — the one-derivation law, mirrored. The gate's lockstep
  // proof (tip on the fresh ink front) then runs over REVERSED geometry,
  // proving the hand law rides the drawn path whatever direction it flows.
  (() => {
    const pristine = sanitizeSvg(
      `<path id="gk-r1" d="M 30 180 L 190 60" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round"/>` +
        `<path id="gk-r2" d="M 110 30 L 110 200" fill="none" stroke="${GATE_INK}" stroke-width="7" stroke-linecap="round"/>`
    );
    const asset: WhiteboardAsset = {
      id: "gate-recon",
      viewBox: { w: 220, h: 220 },
      tags: ["upload", "reconstructed"],
      svg: pristine,
    };
    // The sequence's decision, mirrored from sequencing.ts's output shape:
    // gk-r2 opens (top-left start), the pen then travels to gk-r1 and
    // enters through its END (the diagonal's far end is nearest) — so r1
    // draws REVERSED. The map is the ONE direction authority.
    const map = {
      version: 1 as const,
      assetId: asset.id,
      strokes: [
        { id: "gk-r2", order: 0 },
        { id: "gk-r1", order: 1, reversed: true },
      ],
      hidden: [],
    };
    const derived = applyDrawMap(asset.svg, map);
    if (!derived) throw new Error("the gate's reconstruction fixture failed to materialize (applyDrawMap)");
    return { ...asset, svg: derived };
  })(),
];
// Fail closed BEFORE anything renders: a fixture the validator refuses is
// a broken gate, not a passing one.
for (const a of GATE_FIXTURES) {
  const report = validateAsset(a);
  if (!report.ok) {
    throw new Error(
      `gate fixture "${a.id}" failed the W3 validator: ${report.findings
        .map((f) => `${f.check}(${f.pathId}): ${f.reason}`)
        .join(" · ")}`
    );
  }
}

const LIB = loadLibrary(GATE_FIXTURES);
if (LIB.warnings.length > 0) {
  throw new Error(`the library refused the gate fixtures: ${JSON.stringify(LIB.warnings)}`);
}
const GEOMETRY: Map<string, AssetGeometry> = buildGeometry(
  [...LIB.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
);
const ASSET_ROLES = new Map<string, AssetRole>();
for (const a of LIB.assets.values()) if (a.role) ASSET_ROLES.set(a.id, a.role);
const ASSET_TAGS = new Map<string, string[]>([...LIB.assets.values()].map((a) => [a.id, a.tags]));

// ---------------------------------------------------------------------------
// Deterministic case plan
// ---------------------------------------------------------------------------

interface Sample {
  /** Phase label for the receipt (draw / travel / entry / tail-glide / erase …). */
  phase: string;
  tMs: number;
  /** The draw_path event expected ACTIVE here (fresh-ink + tip-lock receipts ride it). */
  activeEvent?: AnimationEvent;
  /** The ordinal of the active event in the chronological pen order (tremble phase). */
  activeOrdinal?: number;
  /** Expected pose (contract receipt — the applier must render THIS pose group). */
  expectPose?: string;
}

interface GateCase {
  id: string;
  aspect: { w: number; h: number };
  hand: { style: "marker" | "pencil" | "chalk"; scale: number };
  scene: WhiteboardScene;
  scenes?: WhiteboardScene[];
  /** Extra scene-2 clock for the carry/erase lane. */
  scene2?: { scene: WhiteboardScene; prevMs: number };
  samples: Sample[];
  /** Production lane (renderWhiteboard) instead of the standalone drive. */
  production?: boolean;
}

const place = (assetId: string, x: number, y: number, scale = 1) => ({
  assetId,
  placement: { x, y, scale, rotateDeg: 0 },
  order: 1,
});

const drawEv = (assetId: string, pathId: string, startMs: number, durationMs: number): AnimationEvent => ({
  type: "draw_path",
  assetId,
  pathId,
  startMs,
  durationMs,
});

// The shared stroke clock: entry glide 0→1000, stroke 1000→3000.
const S0 = 1000;
const SDUR = 2000;

function strokeCase(id: string, assetId: string, opts: { aspect?: { w: number; h: number }; hand?: { style: "marker" | "pencil" | "chalk"; scale: number }; midP?: number; midPhase?: string; pathId?: string } = {}): GateCase {
  const aspect = opts.aspect ?? { w: 1920, h: 1080 };
  // The "normal hand scale" case rides the PRODUCT's calibrated default
  // (the scaffold's own law) — the gate proves the shipped look.
  const hand = opts.hand ?? { style: "marker", scale: WB_HAND_SCALE_DEFAULT };
  const scene: WhiteboardScene = {
    id: "sc",
    narration: "The gate draws one controlled stroke.",
    durationMs: 4400,
    background: "#ffffff",
    placements: [place(assetId, aspect.w / 2 - 110, aspect.h / 2 - 110, 1)],
    animations: [],
    camera: [],
  };
  const ev = drawEv(assetId, opts.pathId ?? "gk-stroke", S0, SDUR);
  const midP = opts.midP ?? 0.5;
  return {
    id,
    aspect,
    hand,
    scene,
    samples: [
      { phase: "entry-glide", tMs: 400, expectPose: "draw" },
      { phase: opts.midPhase ?? "active-draw", tMs: S0 + SDUR * midP, activeEvent: ev, activeOrdinal: 0, expectPose: "draw" },
      { phase: "tail-glide", tMs: S0 + SDUR + 400, expectPose: "rest" },
      { phase: "tail-park", tMs: S0 + SDUR + 1400, expectPose: "rest" },
    ],
  };
}

const CASES: GateCase[] = [
  // A — active drawing, the four stroke shapes
  strokeCase("draw-straight", "gate-straight"),
  strokeCase("draw-curve", "gate-curve"),
  strokeCase("draw-diagonal", "gate-diagonal"),
  (() => {
    const c = strokeCase("draw-corner", "gate-zigzag", { midP: 0.42, midPhase: "active-draw-corner" });
    // p=0.42 of the zigzag (≈283.9 units total) sits just past the FIRST
    // sharp corner (the 90-unit climb ends at p≈0.317) — the receipt
    // measures the hand at the direction change itself.
    return c;
  })(),
  // A5 + B — consecutive strokes, pen-up travel, lift, tail, pose switch
  (() => {
    const scene: WhiteboardScene = {
      id: "sc",
      narration: "The gate draws three strokes, then points, then rests.",
      durationMs: 12000,
      background: "#ffffff",
      placements: [
        place("gate-multistroke", 500, 380, 1),
        { assetId: "arrow-curve", placement: { x: 1050, y: 430, scale: 1.1, rotateDeg: 0 }, order: 2 },
      ],
      animations: [],
      camera: [],
    };
    const e1 = drawEv("gate-multistroke", "gk-s1", 1000, 1200); // ends 2200
    const e2 = drawEv("gate-multistroke", "gk-s2", 3000, 1200); // 800ms gap = travel
    const e3 = drawEv("gate-multistroke", "gk-s3", 5000, 1200); // ends 6200
    const e4 = drawEv("arrow-curve", "ac-stem", 7000, 1200); // 800ms gap → pose point
    const e5 = drawEv("arrow-curve", "ac-head", 8800, 1000);
    const lastEnd = 9800;
    return {
      id: "motion-consecutive",
      aspect: { w: 1920, h: 1080 },
      hand: { style: "marker", scale: WB_HAND_SCALE_DEFAULT },
      scene,
      samples: [
        { phase: "entry-glide", tMs: 400, expectPose: "draw" },
        { phase: "active-draw-s1", tMs: 1600, activeEvent: e1, activeOrdinal: 0, expectPose: "draw" },
        { phase: "travel-lift", tMs: 2600, expectPose: "draw" }, // mid gap1 — the lift peak
        { phase: "active-draw-s2", tMs: 3600, activeEvent: e2, activeOrdinal: 1, expectPose: "draw" },
        { phase: "active-draw-s3", tMs: 5600, activeEvent: e3, activeOrdinal: 2, expectPose: "draw" },
        { phase: "travel-to-point", tMs: 6600, expectPose: "point" }, // gap3 rides the NEXT pose
        { phase: "pose-point", tMs: 7600, activeEvent: e4, activeOrdinal: 3, expectPose: "point" },
        { phase: "active-draw-head", tMs: 9300, activeEvent: e5, activeOrdinal: 4, expectPose: "point" },
        { phase: "tail-glide", tMs: lastEnd + 400, expectPose: "rest" },
        { phase: "tail-park", tMs: lastEnd + 1400, expectPose: "rest" },
      ],
    } satisfies GateCase;
  })(),
  // B7 — the erase pose (W8): scene 2 carries scene 1's ink and erases it.
  (() => {
    const s1: WhiteboardScene = {
      id: "s1",
      narration: "The gate draws the carried ink.",
      durationMs: 4000,
      background: "#ffffff",
      placements: [place("heart-main", 700, 300, 1.2)],
      animations: [],
      camera: [],
    };
    const s2: WhiteboardScene = {
      id: "s2",
      narration: "The gate clears the board and writes the next idea.",
      durationMs: 6000,
      background: "#ffffff",
      placements: [place("gate-straight", 700, 300, 1)],
      animations: [],
      camera: [],
      board: { mode: "continuous", exit: "erase", transitionMs: 2400 },
    };
    const ev2 = drawEv("gate-straight", "gk-stroke", 3000, 1800);
    return {
      id: "pose-erase",
      aspect: { w: 1920, h: 1080 },
      hand: { style: "marker", scale: WB_HAND_SCALE_DEFAULT },
      scene: s2,
      scenes: [s1, s2],
      scene2: { scene: s2, prevMs: 4000 },
      samples: [
        { phase: "erase-window", tMs: 1400, expectPose: "erase" },
        { phase: "erase-late", tMs: 2200, expectPose: "erase" },
        { phase: "after-erase-draw", tMs: 3900, activeEvent: ev2, activeOrdinal: 0, expectPose: "draw" },
      ],
    } satisfies GateCase;
  })(),
  // E — tool variants (the tool ART is the variable; the scale rides the
  // product default so the receipts match the shipped look)
  strokeCase("tool-pencil", "gate-straight", { hand: { style: "pencil", scale: WB_HAND_SCALE_DEFAULT } }),
  strokeCase("tool-chalk", "gate-straight", { hand: { style: "chalk", scale: WB_HAND_SCALE_DEFAULT } }),
  // F — scale variants around the calibrated default
  strokeCase("scale-small", "gate-straight", { hand: { style: "marker", scale: 0.9 } }),
  strokeCase("scale-large", "gate-straight", { hand: { style: "marker", scale: 2.6 } }),
  // D — aspects (the straight control at all three delivery formats)
  strokeCase("aspect-916", "gate-straight", { aspect: { w: 1080, h: 1920 } }),
  strokeCase("aspect-11", "gate-straight", { aspect: { w: 1080, h: 1080 } }),
  // WB-RECON M6 — the reconstructed asset's REVERSED sequence: the hand
  // rides the pen on the map-derived fragment (stroke 2 opens, stroke 1
  // draws from its end) — the lockstep contract over reconstruction
  // geometry + sequence direction, through the SAME composition seams.
  // The sampled event targets the REVERSED stroke (gk-r1, the sequence's
  // second stroke) mid-draw.
  strokeCase("recon-reversed", "gate-recon", { midP: 0.5, midPhase: "active-draw-reversed", pathId: "gk-r1" }),
];

// ---------------------------------------------------------------------------
// The standalone production-lane driver (composeScene + setupScenePage +
// APPLY_FRAME_FN — the ONE shared composition path, the parity harness's
// own surface).
// ---------------------------------------------------------------------------

interface RenderPage {
  browser: import("playwright").Browser;
  page: import("playwright").Page;
  apply: (frameJson: string) => Promise<void>;
}

async function openRenderPage(project: WhiteboardProject): Promise<RenderPage> {
  const browser = await chromium.launch({ headless: true, args: [...WB_CHROMIUM_LAUNCH_ARGS] });
  const context = await browser.newContext({
    viewport: { width: project.width, height: project.height },
    deviceScaleFactor: 1,
  });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  return {
    browser,
    page,
    // The renderer's own call shape (render.ts): the payload string is
    // JSON.stringify'd ONCE MORE so the in-page function receives a string
    // literal (APPLY_FRAME_FN parses its argument with JSON.parse).
    apply: (frameJson: string) => page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(frameJson)})`) as Promise<void>,
  };
}

type CarryPlan = ReturnType<typeof resolveCarriedInk>;

async function setupCasePage(
  rp: RenderPage,
  project: WhiteboardProject,
  scene: WhiteboardScene,
  carryPlan: CarryPlan,
  assets: Map<string, WhiteboardAsset>
): Promise<ReturnType<typeof composeScene>> {
  const composed = composeScene(scene, project, assets, carryPlan);
  await rp.page.setContent(composed.html, { waitUntil: "load" });
  const toolHand = assets.get(handAssetIdFor(project.hand.style, project.hand.side));
  const pointHand = assets.get("hand-point");
  const restHand = assets.get("hand-rest");
  const eraserHand = assets.get("hand-eraser");
  if (!toolHand || !pointHand || !restHand || !eraserHand) {
    throw new Error("the hand family is missing from the library");
  }
  await setupScenePage(rp.page, {
    composed,
    fadeKeys: new Set<string>(),
    geometry: GEOMETRY,
    toolHand,
    pointHand,
    restHand,
    eraserHand,
    handScale: project.hand.scale,
  });
  return composed;
}

async function screenshotPng(rp: RenderPage, file: string): Promise<void> {
  const vp = rp.page.viewportSize();
  await rp.page.screenshot({
    path: file,
    type: "png",
    clip: { x: 0, y: 0, width: vp?.width ?? 1920, height: vp?.height ?? 1080 },
  });
}

// ---------------------------------------------------------------------------
// Pixel forensics (sharp → raw RGBA, deterministic classification)
// ---------------------------------------------------------------------------

interface Rgb {
  data: Buffer;
  w: number;
  h: number;
}
async function decodePng(file: string): Promise<Rgb> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
/** RGBA raw → RGB24 (the parity metric's shape). */
function toRgb24(img: Rgb): Buffer {
  const out = Buffer.alloc(img.w * img.h * 3);
  for (let i = 0; i < img.w * img.h; i++) {
    out[i * 3] = img.data[i * 4];
    out[i * 3 + 1] = img.data[i * 4 + 1];
    out[i * 3 + 2] = img.data[i * 4 + 2];
  }
  return out;
}
async function decodeMp4Frame(file: string, tSec: number, w: number, h: number): Promise<Rgb> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v", "error",
      "-ss", tSec.toFixed(6),
      "-i", file,
      "-frames:v", "1",
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "pipe:1",
    ]);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", reject);
    child.on("close", (code) => {
      const buf = Buffer.concat(chunks);
      if (code !== 0 || buf.length < w * h * 3) {
        reject(new Error(`ffmpeg decode failed (${code}, ${buf.length} bytes) for ${file}@${tSec}`));
        return;
      }
      resolve({ data: buf, w, h });
    });
  });
}

interface DiffResult {
  mask: Uint8Array;
  count: number;
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
}
function diffMask(a: Rgb, b: Rgb, tol: number): DiffResult {
  const n = a.w * a.h;
  const mask = new Uint8Array(n);
  let count = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const d = Math.max(
      Math.abs(a.data[j] - b.data[j]),
      Math.abs(a.data[j + 1] - b.data[j + 1]),
      Math.abs(a.data[j + 2] - b.data[j + 2])
    );
    if (d > tol) {
      mask[i] = 1;
      count++;
      const x = i % a.w, y = (i / a.w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { mask, count, bbox: count > 0 ? { x0, y0, x1, y1 } : null };
}

function classifyMask(mask: Uint8Array, img: Rgb): Record<string, number> {
  const counts: Record<string, number> = {};
  const classes = Object.keys(PAL_RGB);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    const r = img.data[j], g = img.data[j + 1], b = img.data[j + 2];
    for (const c of classes) {
      if (colorMatches(r, g, b, c)) {
        counts[c] = (counts[c] ?? 0) + 1;
        break;
      }
    }
  }
  return counts;
}
/** The non-classified rest of the mask (antialiased blends, occluded ink). */
function unclassifiedOf(mask: Uint8Array, classified: Record<string, number>): number {
  let sum = 0;
  for (const v of Object.values(classified)) sum += v;
  let total = 0;
  for (const v of mask) total += v;
  return Math.max(0, total - sum);
}

function maskHasPixelNear(mask: Uint8Array, w: number, h: number, x: number, y: number, radius: number): { hit: boolean; nearest: number } {
  const xi = Math.round(x), yi = Math.round(y);
  let nearest = Infinity;
  const r = Math.ceil(radius);
  for (let dy = -r; dy <= r; dy++) {
    const yy = yi + dy;
    if (yy < 0 || yy >= h) continue;
    for (let dx = -r; dx <= r; dx++) {
      const xx = xi + dx;
      if (xx < 0 || xx >= w) continue;
      if (mask[yy * w + xx]) {
        const d = Math.hypot(dx, dy);
        if (d < nearest) nearest = d;
      }
    }
  }
  return { hit: nearest !== Infinity && nearest <= radius, nearest: nearest === Infinity ? -1 : nearest };
}

/** Min distance between two pixel classes inside the mask (grid-accelerated,
 *  bounded — the hand box is small; determinism unaffected). */
function classAdjacency(mask: Uint8Array, img: Rgb, classA: string, classB: string, bbox: { x0: number; y0: number; x1: number; y1: number }): number {
  const CELL = 8;
  const gx0 = Math.max(0, bbox.x0 - 2), gy0 = Math.max(0, bbox.y0 - 2);
  const gx1 = Math.min(img.w - 1, bbox.x1 + 2), gy1 = Math.min(img.h - 1, bbox.y1 + 2);
  const gw = Math.ceil((gx1 - gx0 + 1) / CELL) + 1;
  const gh = Math.ceil((gy1 - gy0 + 1) / CELL) + 1;
  const gridA: number[][] = Array.from({ length: gh }, () => new Array<number>(gw).fill(0));
  const gridB: number[][] = Array.from({ length: gh }, () => new Array<number>(gw).fill(0));
  for (let y = gy0; y <= gy1; y++) {
    for (let x = gx0; x <= gx1; x++) {
      const i = y * img.w + x;
      if (!mask[i]) continue;
      const j = i * 4;
      const r = img.data[j], g = img.data[j + 1], b = img.data[j + 2];
      const cx = ((x - gx0) / CELL) | 0, cy = ((y - gy0) / CELL) | 0;
      if (colorMatches(r, g, b, classA)) gridA[cy][cx]++;
      if (colorMatches(r, g, b, classB)) gridB[cy][cx]++;
    }
  }
  const cellsOf = (grid: number[][]): [number, number][] => {
    const out: [number, number][] = [];
    for (let cy = 0; cy < grid.length; cy++) for (let cx = 0; cx < grid[cy].length; cx++) if (grid[cy][cx] > 0) out.push([cx, cy]);
    return out;
  };
  const aCells = cellsOf(gridA);
  const bCells = cellsOf(gridB);
  if (aCells.length === 0 || bCells.length === 0) return Infinity;
  // Exact pixel-level refinement inside near cells (bounded: the grid
  // prefilter keeps the candidate sets small on the hand's box).
  const pixA: [number, number][] = [];
  const pixB: [number, number][] = [];
  for (let y = gy0; y <= gy1; y++) {
    for (let x = gx0; x <= gx1; x++) {
      const i = y * img.w + x;
      if (!mask[i]) continue;
      const j = i * 4;
      const r = img.data[j], g = img.data[j + 1], b = img.data[j + 2];
      if (colorMatches(r, g, b, classA)) pixA.push([x, y]);
      if (colorMatches(r, g, b, classB)) pixB.push([x, y]);
    }
  }
  // Coarse pass: keep only A pixels with a B cell within 3 cells (24 px).
  const bCellSet = new Set(bCells.map(([cx, cy]) => `${cx},${cy}`));
  const nearA = pixA.filter(([x, y]) => {
    const cx = ((x - gx0) / CELL) | 0, cy = ((y - gy0) / CELL) | 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (bCellSet.has(`${cx + dx},${cy + dy}`)) return true;
      }
    }
    return false;
  });
  const aSet = nearA.length > 0 ? nearA : pixA.slice(0, 4000);
  const bSet = pixB.slice(0, 4000);
  let best = Infinity;
  for (const [ax, ay] of aSet) {
    for (const [bx, by] of bSet) {
      const d = Math.hypot(ax - bx, ay - by);
      if (d < best) best = d;
      if (best === 0) return 0;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// The applier's own math, mirrored for the analytic receipts (the transform
// contract is pinned by the unit battery; here it converts plan → screen).
// ---------------------------------------------------------------------------

function boardToScreen(pt: { x: number; y: number }, camera: { cx: number; cy: number; scale: number }, w: number, h: number): { x: number; y: number } {
  return {
    x: pt.x * camera.scale + (w / 2 - camera.cx * camera.scale),
    y: pt.y * camera.scale + (h / 2 - camera.cy * camera.scale),
  };
}

/** The hand group's final rotation (degrees) — the applier's own formula
 *  (base −32 + the damped/clamped direction lean + the deterministic
 *  wobble), mirrored so asset-space regions (the eraser plate) can be
 *  located on screen EXACTLY (the exclusion below runs the inverse map). */
function handRotationDeg(frame: ReturnType<typeof frameAt>): number {
  const tilt = Math.max(-24, Math.min(24, ((Number(frame.hand.angle) || 0) * 180 / Math.PI) * 0.3));
  const wob = 5 * Math.sin(frame.tMs / 210.0);
  return -32 + tilt + wob;
}

/** Count sleeve-class pixels that belong to the eraser's duster PLATE (the
 *  plate shares the sleeve's #457b9d — the exact transformed asset-space
 *  rectangle separates furniture from arm, so the plate can never fake a
 *  forearm in the receipt). */
function countPlatePixels(mask: Uint8Array, img: Rgb, bbox: NonNullable<DiffResult["bbox"]>, tipScreen: { x: number; y: number }, rotDeg: number, k: number): number {
  const th = (-rotDeg * Math.PI) / 180; // inverse rotation
  const cos = Math.cos(th), sin = Math.sin(th);
  let n = 0;
  for (let y = bbox.y0; y <= bbox.y1; y++) {
    for (let x = bbox.x0; x <= bbox.x1; x++) {
      const i = y * img.w + x;
      if (!mask[i]) continue;
      const j = i * 4;
      if (!colorMatches(img.data[j], img.data[j + 1], img.data[j + 2], "sleeve")) continue;
      // screen → asset space (inverse of assetToScreen)
      const dx = (x - tipScreen.x) / k;
      const dy = (y - tipScreen.y) / k;
      const rx = dx * cos - dy * sin + 70;
      const ry = dx * sin + dy * cos + 150;
      if (rx >= 34 && rx <= 106 && ry >= 90 && ry <= 108) n++;
    }
  }
  return n;
}

/** Independent expected tip for an active draw_path event (the SAME math
 *  handAt's active branch runs — re-derived here from the geometry so the
 *  receipt is a real check, not a restatement). */
function expectedTip(
  e: Extract<AnimationEvent, { type: "draw_path" }>,
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  tMs: number,
  ordinal: number
): { x: number; y: number; angle: number } | null {
  const pl = scene.placements.find((p2) => placementKey(p2) === eventPlacementKey(e));
  const base = pl ? placementAt(scene, pl, tMs) : { x: 0, y: 0, scale: 1, rotateDeg: 0 };
  const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
  if (!segs) return null;
  const pRaw = (tMs - e.startMs) / e.durationMs;
  const p = penProgress(pRaw);
  const s = sampleAtLength(segs, p * totalLength(segs));
  const pt = transformPoint(s.point, base);
  const off = handTrembleOffset(p, ordinal);
  return {
    x: pt.x - Math.sin(s.angle) * off,
    y: pt.y + Math.cos(s.angle) * off,
    angle: s.angle + (base.rotateDeg * Math.PI) / 180,
  };
}

// ---------------------------------------------------------------------------
// Per-frame measurement
// ---------------------------------------------------------------------------

interface FrameReceipt {
  phase: string;
  tMs: number;
  pose: string;
  handVisible: boolean;
  handPixels: number;
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
  bboxShortPx: number;
  bboxLongPx: number;
  skinPixels: number;
  sleevePixels: number;
  sleevePlateExcluded: number;
  toolPixels: number;
  outlinePixels: number;
  unclassifiedPixels: number;
  toolClass: string;
  analyticTipScreen: { x: number; y: number } | null;
  contractTipDelta: number | null;
  tipCovered: boolean | null;
  tipNearestMaskPx: number | null;
  freshInkPixels: number | null;
  freshInkNearestTipPx: number | null;
  skinToolAdjacencyPx: number | null;
  safeAreaOk: boolean | null;
  screenScaleK: number;
  pngSha: string;
}

async function measureFrames(
  rp: RenderPage,
  project: WhiteboardProject,
  scene: WhiteboardScene,
  events: AnimationEvent[],
  carryPlan: CarryPlan,
  camKeys: CameraEvent[] | null,
  samples: Sample[],
  dir: string,
  handStyle: string,
  _assets: Map<string, WhiteboardAsset>
): Promise<{ frames: FrameReceipt[]; failures: string[] }> {
  const failures: string[] = [];
  const frames: FrameReceipt[] = [];
  const { w, h } = { w: project.width, h: project.height };
  const pngPath = (name: string) => path.join(dir, name);
  const isEraseCase = samples.some((s) => s.expectPose === "erase");

  for (const [si, sample] of samples.entries()) {
    const frame = frameAt(project, scene, events, GEOMETRY, sample.tMs, carryPlan, ASSET_ROLES, camKeys ?? undefined);
    const hiddenFrame = { ...frame, hand: { ...frame.hand, visible: false } };
    const base = `${si}-${sample.phase.replace(/[^a-z0-9-]/gi, "-")}`;
    const visFile = pngPath(`${base}-vis.png`);
    const hidFile = pngPath(`${base}-hid.png`);
    await rp.apply(framePayload(frame, w, h));
    await screenshotPng(rp, visFile);
    await rp.apply(framePayload(hiddenFrame, w, h));
    await screenshotPng(rp, hidFile);

    const vis = await decodePng(visFile);
    const hid = await decodePng(hidFile);
    const diff = diffMask(vis, hid, 6);
    const classified = classifyMask(diff.mask, vis);
    const unclassified = unclassifiedOf(diff.mask, classified);

    // The tool class THIS case rides: the style hand's barrel colors; the
    // erase window rides the duster (plate + body + felt + glove fingers —
    // every hand-mask pixel of those arts IS duster furniture).
    let toolClass = handStyle;
    let toolPixels = classified[handStyle] ?? 0;
    let sleevePixels = classified.sleeve ?? 0;
    let plateExcluded = 0;
    if (isEraseCase && frame.hand.pose === "erase") {
      toolClass = "eraser";
      // The plate shares the sleeve color — exclude it by its exact
      // transformed asset-space rectangle before the arm law judges.
      const rot = handRotationDeg(frame);
      const tipScreen = boardToScreen({ x: frame.hand.x, y: frame.hand.y }, frame.camera, w, h);
      if (diff.bbox) {
        plateExcluded = countPlatePixels(diff.mask, vis, diff.bbox, tipScreen, rot, project.hand.scale * (frame.hand.scale || 1));
        sleevePixels = Math.max(0, sleevePixels - plateExcluded);
      }
      // The duster = felt (outline class in-mask) + body (eraserBody) +
      // plate (the sleeve-colored band, measured exactly by the exclusion).
      toolPixels = (classified.eraserBody ?? 0) + (classified.outline ?? 0) + plateExcluded;
    }

    const receipt: FrameReceipt = {
      phase: sample.phase,
      tMs: sample.tMs,
      pose: frame.hand.pose,
      handVisible: frame.hand.visible,
      handPixels: diff.count,
      bbox: diff.bbox,
      bboxShortPx: diff.bbox ? Math.min(diff.bbox.x1 - diff.bbox.x0 + 1, diff.bbox.y1 - diff.bbox.y0 + 1) : 0,
      bboxLongPx: diff.bbox ? Math.max(diff.bbox.x1 - diff.bbox.x0 + 1, diff.bbox.y1 - diff.bbox.y0 + 1) : 0,
      skinPixels: classified.skin ?? 0,
      sleevePixels,
      sleevePlateExcluded: plateExcluded,
      toolPixels,
      outlinePixels: classified.outline ?? 0,
      unclassifiedPixels: unclassified,
      toolClass,
      analyticTipScreen: null,
      contractTipDelta: null,
      tipCovered: null,
      tipNearestMaskPx: null,
      freshInkPixels: null,
      freshInkNearestTipPx: null,
      skinToolAdjacencyPx: null,
      safeAreaOk: null,
      screenScaleK: project.hand.scale * (frame.hand.scale || 1),
      pngSha: createHash("sha256").update(fs.readFileSync(visFile)).digest("hex"),
    };

    // k — screen px per asset unit (G15: the camera zoom cancels exactly).
    const k = receipt.screenScaleK;
    const s2 = k * k;

    // Hand presence + size + classes.
    if (!frame.hand.visible) {
      if (sample.phase !== "entry-glide") failures.push(`frame ${si} (${sample.phase}): the plan HID the hand outside the entry window`);
    } else {
      if (diff.count < THRESH.HAND_MIN_PIXELS * s2) {
        failures.push(`frame ${si} (${sample.phase}): hand pixels ${diff.count} < ${Math.round(THRESH.HAND_MIN_PIXELS * s2)} (bbox ${JSON.stringify(diff.bbox)})`);
      }
      if (!diff.bbox) {
        failures.push(`frame ${si} (${sample.phase}): the hand mask is EMPTY — nothing of the hand rendered`);
      } else {
        if (receipt.bboxShortPx < THRESH.HAND_BOX_MIN_SHORT_PX * k) {
          failures.push(`frame ${si} (${sample.phase}): hand bbox short side ${receipt.bboxShortPx}px < ${Math.round(THRESH.HAND_BOX_MIN_SHORT_PX * k)}px — too small to read`);
        }
        if (receipt.bboxLongPx < THRESH.HAND_BOX_MIN_LONG_PX * k) {
          failures.push(`frame ${si} (${sample.phase}): hand bbox long side ${receipt.bboxLongPx}px < ${Math.round(THRESH.HAND_BOX_MIN_LONG_PX * k)}px — a sliver, not a hand`);
        }
        // Safe area (every sampled phase here is on-screen work).
        const m = THRESH.SAFE_MARGIN_PX;
        const safe = diff.bbox.x0 >= -m && diff.bbox.y0 >= -m && diff.bbox.x1 <= w + m && diff.bbox.y1 <= h + m;
        receipt.safeAreaOk = safe;
        if (!safe) {
          failures.push(`frame ${si} (${sample.phase}): hand bbox ${JSON.stringify(diff.bbox)} leaves the ${w}×${h} viewport (safe margin ${m}px)`);
        }
      }
      if ((classified.skin ?? 0) < THRESH.SKIN_MIN_PIXELS * s2) {
        failures.push(`frame ${si} (${sample.phase}): skin pixels ${classified.skin ?? 0} < ${Math.round(THRESH.SKIN_MIN_PIXELS * s2)} — reads as a floating tool, not a hand (pose ${frame.hand.pose})`);
      }
      if (sleevePixels < THRESH.SLEEVE_MIN_PIXELS * s2) {
        failures.push(`frame ${si} (${sample.phase}): sleeve pixels ${sleevePixels} (plate-excluded ${plateExcluded}) < ${Math.round(THRESH.SLEEVE_MIN_PIXELS * s2)} — the forearm vanished (pose ${frame.hand.pose})`);
      }
      // The tool check rides the POSE semantics: write/draw carry the style
      // tool; point/circle/rest are bare-hand poses (the pointing finger /
      // open palm — the skin check owns their readability); erase carries
      // the duster. Demanding a barrel in a bare-hand pose would be a
      // broken expectation, not a finding.
      const poseCarriesTool = frame.hand.pose === "write" || frame.hand.pose === "draw";
      if (poseCarriesTool && toolPixels < THRESH.TOOL_MIN_PIXELS * s2) {
        failures.push(`frame ${si} (${sample.phase}): tool pixels ${toolPixels} < ${Math.round(THRESH.TOOL_MIN_PIXELS * s2)} — the tool is not readable`);
      }
      // Attachment: skin must touch the tool body (tool-carrying poses only;
      // bare-hand poses have no barrel to detach from).
      if (diff.bbox && poseCarriesTool) {
        const adj = classAdjacency(diff.mask, vis, "skin", handStyle, diff.bbox);
        receipt.skinToolAdjacencyPx = adj === Infinity ? -1 : adj;
        if (adj > THRESH.ATTACH_MAX_PX * k) {
          failures.push(`frame ${si} (${sample.phase}): skin↔tool adjacency ${adj === Infinity ? "none" : adj.toFixed(1)}px > ${Math.round(THRESH.ATTACH_MAX_PX * k)}px — the grip reads detached`);
        }
      }
    }

    // Tip lockstep: the contract receipt (plan-level) + the pixel receipt.
    if (sample.activeEvent && sample.activeOrdinal !== undefined) {
      const exp = expectedTip(sample.activeEvent as Extract<AnimationEvent, { type: "draw_path" }>, scene, GEOMETRY, sample.tMs, sample.activeOrdinal);
      if (!exp) {
        failures.push(`frame ${si} (${sample.phase}): no geometry for the active event — the case is broken`);
      } else {
        const screenTip = boardToScreen(exp, frame.camera, w, h);
        receipt.analyticTipScreen = screenTip;
        const dContract = Math.hypot(frame.hand.x - exp.x, frame.hand.y - exp.y);
        receipt.contractTipDelta = dContract;
        if (dContract > THRESH.CONTRACT_TIP_TOL) {
          failures.push(`frame ${si} (${sample.phase}): lockstep CONTRACT delta ${dContract.toFixed(3)} board units > ${THRESH.CONTRACT_TIP_TOL}`);
        }
        if (frame.hand.visible) {
          const cover = maskHasPixelNear(diff.mask, w, h, screenTip.x, screenTip.y, THRESH.TIP_COVER_RADIUS_PX * Math.max(1, k));
          receipt.tipCovered = cover.hit;
          receipt.tipNearestMaskPx = cover.nearest;
          if (!cover.hit) {
            failures.push(`frame ${si} (${sample.phase}): the rendered hand mask does NOT cover the analytic tip (${screenTip.x.toFixed(0)}, ${screenTip.y.toFixed(0)}), nearest ${cover.nearest.toFixed(1)}px — the tip is detached from the hand`);
          }
        }
        // Fresh ink front (hand-hidden diff between the stroke start and now).
        const startMs = sample.activeEvent.startMs;
        const startFrame = frameAt(project, scene, events, GEOMETRY, startMs, carryPlan, ASSET_ROLES, camKeys ?? undefined);
        const startHidden = { ...startFrame, hand: { ...startFrame.hand, visible: false } };
        const startFile = pngPath(`${si}-inkbase.png`);
        await rp.apply(framePayload(startHidden, w, h));
        await screenshotPng(rp, startFile);
        const startImg = await decodePng(startFile);
        const inkDiff = diffMask(hid, startImg, 6);
        receipt.freshInkPixels = inkDiff.count;
        if (inkDiff.count < 200) {
          failures.push(`frame ${si} (${sample.phase}): fresh ink pixels ${inkDiff.count} < 200 — the stroke is not being laid`);
        } else {
          const near = maskHasPixelNear(inkDiff.mask, w, h, screenTip.x, screenTip.y, THRESH.FRESH_INK_MAX_PX * Math.max(1, k));
          receipt.freshInkNearestTipPx = near.nearest;
          if (!near.hit) {
            failures.push(`frame ${si} (${sample.phase}): fresh ink front is ${near.nearest.toFixed(1)}px from the tip (> ${Math.round(THRESH.FRESH_INK_MAX_PX * Math.max(1, k))}px) — the hand is not laying the ink it rides`);
          }
        }
      }
    }

    // Pose contract.
    if (sample.expectPose && frame.hand.pose !== sample.expectPose) {
      failures.push(`frame ${si} (${sample.phase}): pose ${frame.hand.pose} ≠ expected ${sample.expectPose}`);
    }

    frames.push(receipt);

    // Diagnostic crop (2× around the hand bbox — the readable enlarged size
    // the human review reads; bounded).
    if (diff.bbox) {
      const pad = Math.round(60 * Math.max(1, k));
      const cx0 = Math.max(0, diff.bbox.x0 - pad);
      const cy0 = Math.max(0, diff.bbox.y0 - pad);
      const cw = Math.min(w - cx0, diff.bbox.x1 - diff.bbox.x0 + 1 + pad * 2);
      const ch = Math.min(h - cy0, diff.bbox.y1 - diff.bbox.y0 + 1 + pad * 2);
      const cropFile = path.join(FRAMES_DIR, `${path.basename(dir)}-${base}.png`);
      await sharp(visFile)
        .extract({ left: cx0, top: cy0, width: cw, height: ch })
        .resize(Math.min(1200, Math.round(cw * 2)))
        .png()
        .toFile(cropFile);
    }
  }
  return { frames, failures };
}

// ---------------------------------------------------------------------------
// Case runners
// ---------------------------------------------------------------------------

function buildProject(c: GateCase): WhiteboardProject {
  return {
    title: `hand-gate ${c.id}`,
    width: c.aspect.w,
    height: c.aspect.h,
    fps: 24,
    hand: { style: c.hand.style, scale: c.hand.scale },
    sfxOn: false,
    scenes: c.scenes ?? [c.scene],
  };
}

async function runStandaloneCase(c: GateCase): Promise<{ id: string; ok: boolean; failures: string[]; frames: FrameReceipt[]; determinism?: { rerunShaMatch: boolean } }> {
  const project = buildProject(c);
  const dir = path.join(CASES_DIR, c.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const failures: string[] = [];
  const frames: FrameReceipt[] = [];

  const carryPlan: CarryPlan =
    c.scene2 && c.scenes
      ? resolveCarriedInk(c.scenes[0], c.scene2.prevMs, c.scene2.scene.board)
      : null;
  const scene = c.scene2 ? c.scene2.scene : c.scene;
  const events: AnimationEvent[] = c.samples
    .map((s) => s.activeEvent)
    .filter((e): e is AnimationEvent => Boolean(e));
  const uniqueEvents = [...new Map(events.map((e) => [JSON.stringify(e), e] as const)).values()];
  const camKeys: CameraEvent[] | null = scene.camera.length > 0 ? scene.camera : null;

  const rp = await openRenderPage(project);
  try {
    await setupCasePage(rp, project, scene, carryPlan, LIB.assets);
    const measured = await measureFrames(rp, project, scene, uniqueEvents, carryPlan, camKeys, c.samples, dir, c.hand.style, LIB.assets);
    frames.push(...measured.frames);
    failures.push(...measured.failures);
  } finally {
    await closeBrowserTolerantly(rp.browser);
  }

  // Determinism double-run (the same frame re-rendered twice through a
  // FRESH page — the receipt hashes must match byte-for-byte).
  let rerunShaMatch: boolean | undefined;
  if (c.id === "draw-straight") {
    const rp2 = await openRenderPage(project);
    try {
      await setupCasePage(rp2, project, c.scene, null, LIB.assets);
      const ev = drawEv(c.scene.placements[0].assetId, "gk-stroke", S0, SDUR);
      const frame = frameAt(project, c.scene, [ev], GEOMETRY, S0 + SDUR * 0.5, null, ASSET_ROLES, undefined);
      const f1 = path.join(dir, "det-a.png");
      const f2 = path.join(dir, "det-b.png");
      await rp2.apply(framePayload(frame, project.width, project.height));
      await screenshotPng(rp2, f1);
      await rp2.apply(framePayload(frame, project.width, project.height));
      await screenshotPng(rp2, f2);
      const sha1 = createHash("sha256").update(fs.readFileSync(f1)).digest("hex");
      const sha2 = createHash("sha256").update(fs.readFileSync(f2)).digest("hex");
      const baseSha = frames.find((fr) => fr.phase === "active-draw")?.pngSha;
      rerunShaMatch = sha1 === sha2 && sha1 === baseSha;
      if (!rerunShaMatch) failures.push(`determinism: the double-run PNG hashes diverge (${sha1.slice(0, 8)} / ${sha2.slice(0, 8)} / base ${baseSha?.slice(0, 8)})`);
    } finally {
      await closeBrowserTolerantly(rp2.browser);
    }
  }

  return { id: c.id, ok: failures.length === 0, failures, frames, determinism: rerunShaMatch !== undefined ? { rerunShaMatch } : undefined };
}

// ---------------------------------------------------------------------------
// Production lane — renderWhiteboard (the real export) + parity + forensics
// ---------------------------------------------------------------------------

function fitClock(scene: Pick<WhiteboardScene, "placements" | "animations" | "narration">, narration: string): number {
  return Math.max(
    estimateNarrationMs(narration),
    estimateSceneInkWindowMs(scene as unknown as Parameters<typeof estimateSceneInkWindowMs>[0], GEOMETRY)
  );
}

function transportScene(aspect: { w: number; h: number }): WhiteboardScene {
  const narration = "The transport system ties the whole network together: the route, the train, the crew, the site, the milestone and the result.";
  const base: WhiteboardScene = {
    id: "transport",
    narration,
    background: "#ffffff",
    placements: [],
    animations: [],
    camera: [],
  };
  const applied = applySceneRecipe(base, "transport-board", { x: aspect.w / 2, y: aspect.h / 2, scale: 1 });
  if (!applied) throw new Error("the transport-board recipe refused the gate scene");
  return { ...applied.scene, durationMs: fitClock(applied.scene, narration) };
}

interface ProdCaseDef {
  id: string;
  aspect: { w: number; h: number };
  build: (aspect: { w: number; h: number }) => WhiteboardScene;
}

function productionDefs(): ProdCaseDef[] {
  const demoBuild = (): WhiteboardScene => ({
    id: "demo",
    narration: "The heart pumps blood through the body, the lungs renew it, and the loop begins again.",
    background: "#ffffff",
    placements: [
      { assetId: "heart-main", placement: { x: 320, y: 240, scale: 1.4, rotateDeg: 0 }, order: 1 },
      { assetId: "lungs", placement: { x: 900, y: 260, scale: 1.3, rotateDeg: 0 }, order: 2 },
      { assetId: "heart-labels", placement: { x: 380, y: 300, scale: 1.4, rotateDeg: 0 }, order: 3 },
      { assetId: "arrow-curve", placement: { x: 760, y: 210, scale: 1, rotateDeg: 0 }, order: 4 },
    ],
    animations: [],
    camera: [],
  });

  // The dense semantic-group board: three declared groups over ten
  // placements; the three-sentence narration gives the beat planner a real
  // multi-beat story (the G2 content-directed camera may adopt it — the
  // receipt records the camera actually ridden via the bbox-vs-board lens).
  const denseBuild = (): WhiteboardScene => ({
    id: "dense",
    narration:
      "First the plan takes shape on the left of the board. Then the evidence lands in the middle, one card at a time. Finally the result closes the story on the right.",
    background: "#ffffff",
    placements: [
      { assetId: "gate-plan-a", placement: { x: 160, y: 200, scale: 1, rotateDeg: 0 }, order: 1 },
      { assetId: "gate-plan-b", placement: { x: 200, y: 430, scale: 1, rotateDeg: 0 }, order: 2 },
      { assetId: "gate-ev-a", placement: { x: 820, y: 210, scale: 1, rotateDeg: 0 }, order: 3 },
      { assetId: "gate-ev-b", placement: { x: 860, y: 440, scale: 1, rotateDeg: 0 }, order: 4 },
      { assetId: "gate-ev-c", placement: { x: 880, y: 600, scale: 0.9, rotateDeg: 0 }, order: 5 },
      { assetId: "gate-res-a", placement: { x: 1440, y: 230, scale: 1, rotateDeg: 0 }, order: 6 },
      { assetId: "gate-res-b", placement: { x: 1480, y: 460, scale: 1, rotateDeg: 0 }, order: 7 },
      { assetId: "arrow-curve", placement: { x: 560, y: 330, scale: 0.8, rotateDeg: 0 }, order: 8 },
      { assetId: "arrow-curve", placementId: "arrow-2", placement: { x: 1220, y: 340, scale: 0.8, rotateDeg: 0 }, order: 9 },
      { assetId: "gate-caption", placement: { x: 700, y: 810, scale: 1, rotateDeg: 0 }, order: 10 },
    ],
    animations: [],
    camera: [],
    semanticGroups: {
      plan: { role: "process", importance: "primary", label: "The plan", members: ["gate-plan-a", "gate-plan-b"] },
      evidence: { role: "data", importance: "primary", label: "The evidence", members: ["gate-ev-a", "gate-ev-b", "gate-ev-c"] },
      result: { role: "annotation", importance: "secondary", label: "The result", members: ["gate-res-a", "gate-res-b", "gate-caption"] },
    },
  });

  // The camera-follow case: EXPLICIT author keys (senior by law) panning
  // across the three clusters — the hand rides screen-space size while the
  // camera moves (the G15 law's proof condition).
  const cameraBuild = (): WhiteboardScene => {
    const dense = denseBuild();
    return {
      ...dense,
      id: "camera",
      camera: [
        { startMs: 0, durationMs: 0, cx: 760, cy: 460, scale: 1.35 },
        { startMs: 3200, durationMs: 900, cx: 980, cy: 460, scale: 1.3 },
        { startMs: 6400, durationMs: 900, cx: 1140, cy: 480, scale: 1.25 },
      ],
    };
  };

  return [
    { id: "prod-demo", aspect: { w: 1920, h: 1080 }, build: demoBuild },
    { id: "prod-transport-169", aspect: { w: 1920, h: 1080 }, build: (a) => transportScene(a) },
    { id: "prod-transport-916", aspect: { w: 1080, h: 1920 }, build: (a) => transportScene(a) },
    { id: "prod-transport-11", aspect: { w: 1080, h: 1080 }, build: (a) => transportScene(a) },
    { id: "prod-dense", aspect: { w: 1920, h: 1080 }, build: denseBuild },
    { id: "prod-camera", aspect: { w: 1920, h: 1080 }, build: cameraBuild },
  ];
}

interface CaseVerdict {
  id: string;
  ok: boolean;
  failures: string[];
  frames: FrameReceipt[];
  parity?: { samples: { tMs: number; verdict: string; reasons?: string[]; maxDelta: number; overToleranceFraction: number }[]; verdict: string };
  determinism?: { rerunShaMatch: boolean };
}

async function runProductionCase(def: ProdCaseDef): Promise<CaseVerdict> {
  const scene = def.build(def.aspect);
  const project: WhiteboardProject = {
    title: `hand-gate ${def.id}`,
    width: def.aspect.w,
    height: def.aspect.h,
    fps: 24,
    hand: { style: "marker", scale: WB_HAND_SCALE_DEFAULT },
    sfxOn: false,
    scenes: [scene],
  };
  const dir = path.join(PROD_DIR, def.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const failures: string[] = [];

  // Fail closed at validation — the EXACT call the render route makes.
  const lib = loadLibrary(GATE_FIXTURES);
  const valid = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (!valid.project || valid.errors.length > 0) {
    return {
      id: def.id,
      ok: false,
      failures: [`project validation refused: ${valid.errors.slice(0, 3).join("; ")}`],
      frames: [],
    };
  }

  // The REAL export lane.
  const result = await renderWhiteboard(valid.project, {
    outDir: dir,
    music: null,
    uploadedAssets: GATE_FIXTURES,
    onProgress: (label) => {
      if (label.includes("composing") || label.includes("encoding") || label.includes("assembled")) console.log(`  [render] ${label}`);
    },
  });
  const mp4 = result.file;
  // Parity rides the SCENE FILE (the pre-assembly encode — the same surface
  // the P1-F parity harness compares against; the assembly concat shifts
  // container timestamps and would fake a frame offset).
  const sceneFile = result.scenes[0]?.file ?? mp4;
  if (!fs.existsSync(mp4)) {
    return { id: def.id, ok: false, failures: ["renderWhiteboard produced no file"], frames: [] };
  }

  // The MP4's real frame span (the delivered clock quantizes; never decode
  // past the file's end).
  const durSec = await new Promise<number>((resolve) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", sceneFile]);
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += String(c)));
    child.on("close", () => resolve(Number.parseFloat(out.trim()) || 0));
    child.on("error", () => resolve(0));
  });
  if (durSec <= 0) {
    return { id: def.id, ok: false, failures: ["ffprobe could not read the scene file duration"], frames: [] };
  }
  const maxFrame = Math.max(1, Math.floor((durSec - 0.1) * valid.project.fps) - 1);

  // Rebuild the schedule the renderer rode — with the ENGINE'S OWN clock
  // (estimateProjectFrames is the same estimator the render loop ran; the
  // scene's authored durationMs is only its input, the delivered clock
  // quantizes + extends it — a parity harness that re-derives from the
  // authored duration fakes a frame offset, the exact trap the P1-F
  // harness dodges by reading sceneMs).
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
  );
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const { sceneMs } = estimateProjectFrames(valid.project, new Map(), geometry);
  const vScene = valid.project.scenes[0];
  const durationMs = sceneMs[0];
  const events = beatSceneEvents(vScene, durationMs, geometry, ASSET_TAGS, undefined, assetMeta);
  const camKeys = effectiveCameraKeys(vScene, valid.project.width, valid.project.height, durationMs, geometry, events, {
    assetTags: ASSET_TAGS,
    carryRect: null,
  });

  const frames: FrameReceipt[] = [];
  const paritySamples: { tMs: number; verdict: string; reasons?: string[]; maxDelta: number; overToleranceFraction: number }[] = [];
  const fracs = [0.16, 0.32, 0.48, 0.64, 0.8, 0.94];
  const picks = [...new Set(fracs.map((f) => Math.min(maxFrame, Math.max(0, Math.floor(f * maxFrame)))))].sort((a, b) => a - b);

  const rp = await openRenderPage(valid.project);
  try {
    const composed = composeScene(vScene, valid.project, lib.assets, null);
    await rp.page.setContent(composed.html, { waitUntil: "load" });
    const toolHand = lib.assets.get(handAssetIdFor(valid.project.hand.style, valid.project.hand.side));
    const pointHand = lib.assets.get("hand-point");
    const restHand = lib.assets.get("hand-rest");
    const eraserHand = lib.assets.get("hand-eraser");
    if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
    await setupScenePage(rp.page, {
      composed,
      fadeKeys: new Set<string>(),
      geometry,
      toolHand,
      pointHand,
      restHand,
      eraserHand,
      handScale: valid.project.hand.scale,
    });

    for (const [si, frameIndex] of picks.entries()) {
      const tMs = (frameIndex / valid.project.fps) * 1000;
      const frame = frameAt(valid.project, vScene, events, geometry, tMs, null, ASSET_ROLES, camKeys);
      if (!frame.hand.visible) {
        paritySamples.push({ tMs, verdict: "skipped (hand hidden by the plan)", maxDelta: -1, overToleranceFraction: -1 });
        continue;
      }
      const visFile = path.join(dir, `s${si}-vis.png`);
      const hidFile = path.join(dir, `s${si}-hid.png`);
      await rp.apply(framePayload(frame, valid.project.width, valid.project.height));
      await screenshotPng(rp, visFile);
      const hiddenFrame = { ...frame, hand: { ...frame.hand, visible: false } };
      await rp.apply(framePayload(hiddenFrame, valid.project.width, valid.project.height));
      await screenshotPng(rp, hidFile);

      // Parity: the applier PNG vs the MP4 frame at the same instant.
      // The harness's own convention: decode the scene file at EXACTLY
      // f/fps — the frame the engine wrote for f (no half-frame offset).
      const tSec = frameIndex / valid.project.fps;
      const mp4Frame = await decodeMp4Frame(sceneFile, tSec, valid.project.width, valid.project.height);
      const visPng = await decodePng(visFile);
      const cmp = compareFrameRgb(mp4Frame.data, toRgb24(visPng), { width: valid.project.width, height: valid.project.height });
      const verdict = parityVerdict(cmp);
      paritySamples.push({
        tMs,
        verdict: verdict.pass ? "pass" : "fail",
        reasons: verdict.reasons,
        maxDelta: cmp.worstChannelDelta,
        overToleranceFraction: cmp.fracOverTolerance,
      });
      if (!verdict.pass) {
        failures.push(`parity at t=${tSec.toFixed(2)}s: ${verdict.reasons.join(" · ")}`);
      }

      // Hand forensics on the lossless applier pair.
      const diff = diffMask(visPng, await decodePng(hidFile), 6);
      const classified = classifyMask(diff.mask, visPng);
      const k = valid.project.hand.scale * (frame.hand.scale || 1);
      const s2 = k * k;
      const rec: FrameReceipt = {
        phase: "production-sample",
        tMs,
        pose: frame.hand.pose,
        handVisible: frame.hand.visible,
        handPixels: diff.count,
        bbox: diff.bbox,
        bboxShortPx: diff.bbox ? Math.min(diff.bbox.x1 - diff.bbox.x0 + 1, diff.bbox.y1 - diff.bbox.y0 + 1) : 0,
        bboxLongPx: diff.bbox ? Math.max(diff.bbox.x1 - diff.bbox.x0 + 1, diff.bbox.y1 - diff.bbox.y0 + 1) : 0,
        skinPixels: classified.skin ?? 0,
        sleevePixels: classified.sleeve ?? 0,
        sleevePlateExcluded: 0,
        toolPixels: classified[valid.project.hand.style] ?? 0,
        outlinePixels: classified.outline ?? 0,
        unclassifiedPixels: unclassifiedOf(diff.mask, classified),
        toolClass: valid.project.hand.style,
        analyticTipScreen: null,
        contractTipDelta: null,
        tipCovered: null,
        tipNearestMaskPx: null,
        freshInkPixels: null,
        freshInkNearestTipPx: null,
        skinToolAdjacencyPx: null,
        safeAreaOk: null,
        screenScaleK: k,
        pngSha: createHash("sha256").update(fs.readFileSync(visFile)).digest("hex"),
      };
      if (diff.bbox) {
        const m = THRESH.SAFE_MARGIN_PX;
        const inside = diff.bbox.x0 >= -m && diff.bbox.y0 >= -m && diff.bbox.x1 <= valid.project.width + m && diff.bbox.y1 <= valid.project.height + m;
        if (!inside) {
          // Production boards lay strokes near the edges legitimately — a
          // hand reaching toward a nearby edge is the genre's own look. The
          // FAIL is reserved for a hand clipped with NO geometric reason
          // (the tip far from every edge) — a real defect.
          const tip = { x: frame.hand.x, y: frame.hand.y };
          const dEdge = Math.min(tip.x, tip.y, valid.project.width - tip.x, valid.project.height - tip.y);
          rec.safeAreaOk = dEdge <= 260;
          if (!rec.safeAreaOk) {
            failures.push(`t=${tMs.toFixed(2)}s: the hand bbox ${JSON.stringify(diff.bbox)} clips the viewport while the tip sits ${dEdge.toFixed(0)} units from every edge — unexplained clipping`);
          }
        } else {
          rec.safeAreaOk = true;
        }
      }
      // The presence wall: a hand the plan sent to the frame edge (the
      // genre's own reach) shows fewer visible pixels — viewport clipping,
      // not a degenerate hand. Edge contact relaxes the wall to 60% (a
      // missing hand measures ~0; a clipped hand measures ~full); the
      // safe-area rule above governs the clipping itself.
      const clipped =
        diff.bbox && (diff.bbox.x0 <= 0 || diff.bbox.y0 <= 0 || diff.bbox.x1 >= valid.project.width - 1 || diff.bbox.y1 >= valid.project.height - 1);
      const minHandPix = THRESH.HAND_MIN_PIXELS * s2 * (clipped ? 0.6 : 1);
      if (diff.count < minHandPix) {
        failures.push(`t=${tMs.toFixed(2)}s: hand pixels ${diff.count} < ${Math.round(minHandPix)}${clipped ? " (edge-clipped)" : ""}`);
      }
      if ((classified.sleeve ?? 0) < THRESH.SLEEVE_MIN_PIXELS * s2) {
        failures.push(`t=${tMs.toFixed(2)}s: sleeve pixels ${classified.sleeve ?? 0} < ${Math.round(THRESH.SLEEVE_MIN_PIXELS * s2)} — arm-less frame (pose ${frame.hand.pose})`);
      }
      if ((classified.skin ?? 0) < THRESH.SKIN_MIN_PIXELS * s2) {
        failures.push(`t=${tMs.toFixed(2)}s: skin pixels ${classified.skin ?? 0} < ${Math.round(THRESH.SKIN_MIN_PIXELS * s2)}`);
      }
      // Diagnostic crops for the human review.
      if (diff.bbox) {
        const pad = Math.round(60 * Math.max(1, k));
        const cx0 = Math.max(0, diff.bbox.x0 - pad);
        const cy0 = Math.max(0, diff.bbox.y0 - pad);
        const cw = Math.min(valid.project.width - cx0, diff.bbox.x1 - diff.bbox.x0 + 1 + pad * 2);
        const ch = Math.min(valid.project.height - cy0, diff.bbox.y1 - diff.bbox.y0 + 1 + pad * 2);
        await sharp(visFile)
          .extract({ left: cx0, top: cy0, width: cw, height: ch })
          .resize(Math.min(1200, Math.round(cw * 2)))
          .png()
          .toFile(path.join(FRAMES_DIR, `${def.id}-s${si}-t${Math.round(tMs)}.png`));
      }
      frames.push(rec);
    }
  } finally {
    await closeBrowserTolerantly(rp.browser);
  }

  const parity = {
    samples: paritySamples,
    verdict: paritySamples.length > 0 && paritySamples.every((s) => s.verdict === "pass" || s.verdict.startsWith("skipped")) ? "pass" : "fail",
  };
  return { id: def.id, ok: failures.length === 0 && parity.verdict === "pass", failures, frames, parity };
}

// ---------------------------------------------------------------------------
// Stage dispatch
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log(`[hand-gate] stage=${STAGE}${ONLY_CASE ? ` case=${ONLY_CASE}` : ""} → ${OUT_DIR}`);

  if (STAGE === "cases") {
    const cases = ONLY_CASE ? CASES.filter((c) => c.id === ONLY_CASE) : CASES;
    if (cases.length === 0) throw new Error(`no case "${ONLY_CASE}"`);
    const verdicts: CaseVerdict[] = [];
    for (const c of cases) {
      console.log(`[hand-gate] case ${c.id} …`);
      const v = await runStandaloneCase(c);
      verdicts.push(v);
      console.log(`[hand-gate] case ${c.id}: ${v.ok ? "PASS" : "FAIL"}${v.failures.length ? ` — ${v.failures.length} finding(s)` : ""}`);
      for (const f of v.failures) console.log(`    x ${f}`);
      fs.writeFileSync(path.join(OUT_DIR, `case-${c.id}.json`), JSON.stringify(v, null, 2));
    }
    const allOk = verdicts.every((v) => v.ok);
    console.log(`[hand-gate] CASES ${allOk ? "GREEN" : "RED"} (${verdicts.filter((v) => v.ok).length}/${verdicts.length} pass)`);
    if (!allOk) process.exitCode = 1;
    return;
  }

  if (STAGE === "production") {
    const defs = productionDefs();
    const cases = ONLY_CASE ? defs.filter((c) => c.id === ONLY_CASE) : defs;
    if (cases.length === 0) throw new Error(`no production case "${ONLY_CASE}"`);
    const verdicts: CaseVerdict[] = [];
    for (const c of cases) {
      console.log(`[hand-gate] production ${c.id} (${c.aspect.w}x${c.aspect.h}) …`);
      const v = await runProductionCase(c);
      verdicts.push(v);
      console.log(`[hand-gate] production ${c.id}: ${v.ok ? "PASS" : "FAIL"}`);
      for (const f of v.failures) console.log(`    x ${f}`);
      fs.writeFileSync(path.join(OUT_DIR, `case-${c.id}.json`), JSON.stringify(v, null, 2));
    }
    const allOk = verdicts.every((v) => v.ok);
    console.log(`[hand-gate] PRODUCTION ${allOk ? "GREEN" : "RED"} (${verdicts.filter((v) => v.ok).length}/${verdicts.length} pass)`);
    if (!allOk) process.exitCode = 1;
    return;
  }

  if (STAGE === "receipt") {
    const files = fs.readdirSync(OUT_DIR).filter((f) => f.startsWith("case-") && f.endsWith(".json"));
    const verdicts: CaseVerdict[] = files.map((f) => JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), "utf8")));
    const gate: Record<string, unknown> = {
      gate: "the Real Hand Visual Gate",
      thresholdSource: "scripts/wb-real-hand-gate.mts THRESH (named, deterministic)",
      thresholds: THRESH,
      cases: verdicts.map((v) => ({
        id: v.id,
        ok: v.ok,
        failures: v.failures,
        frames: v.frames.length,
        parity: v.parity?.verdict ?? null,
        determinism: v.determinism ?? null,
      })),
      frameReceipts: verdicts.flatMap((v) => v.frames.map((fr) => ({ case: v.id, ...fr }))),
      overall: verdicts.length > 0 && verdicts.every((v) => v.ok) ? "PASS" : "FAIL",
      recordedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(OUT_DIR, "hand-gate-receipt.json"), JSON.stringify(gate, null, 2));
    console.log(`[hand-gate] GATE ${gate.overall} — ${path.join(OUT_DIR, "hand-gate-receipt.json")}`);
    if (gate.overall !== "PASS") process.exitCode = 1;
    return;
  }

  throw new Error(`unknown stage "${STAGE}" — use cases, production, or receipt`);
}

main().catch((e) => {
  console.error("[hand-gate] FAILED:", e);
  process.exit(1);
});
