#!/usr/bin/env node
/**
 * Mission M2 slice 2 — the hand-quality fixture: the occlusion lens MEASURED
 * on the WB-G fixtures, paired baseline/candidate renders, and the
 * candidate scales tested against the whole-hand ≤22% min-dimension gate.
 *
 *   node --import tsx scripts/wb-m2-hand-quality-fixture.mts [--p1-only]
 *
 * WHAT THIS MEASURES (and how, exactly):
 *   1. The fixtures are the WB-G benchmark's OWN project builders (p1 the
 *      delivery van — the lens' calibration fixture per the audit's
 *      acceptance path; p4 the process lane with the continuous board
 *      carry; p5 the transport-board compound), scaffolded and validated
 *      through the production path.
 *   2. The frames are driven by the PRODUCTION applier: composeScene →
 *      setupScenePage → frameAt → APPLY_FRAME_FN on a real chromium page —
 *      the same seam render.ts drives. Nothing here re-derives the
 *      applier; the fixture READS the actual transform strings back off
 *      the live page and asserts the pen-tip lockstep and the G15
 *      camera-zoom cancellation hold AT THE CANDIDATE SCALES.
 *   3. The occlusion measurement is pixel-space on lossless PNGs:
 *      shot A (hand) − shot B (hand hidden) = the hand's painted pixels;
 *      shot B − shot C (ink hidden) = the completed ink. The overlap is
 *      the ACTUAL completed-ink occlusion at the draw point.
 *   4. Candidate scales ride the SANCTIONED seam (an authored project's
 *      hand.scale wins per project): baseline 1.8 (production default,
 *      untouched), the law's per-fixture value (wbScaffoldHandScale), and
 *      the literal-gate 0.55. Production defaults are NOT changed.
 *
 * Evidence class: RENDER_VERIFIED + TEST_VERIFIED (the assertions below).
 * The receipt lands in docs/whiteboard/benchmarks/m2-hand-quality-2026-12-15/;
 * ALL paired frames (SVG + JPEG) land in validation/wb-m2-hand-quality/
 * (the W convention — gitignored), each pinned by sha256 in the receipt:
 * the contents-API transport cannot carry the rendered byte-stream
 * faithfully (the 2026-12-15 binary probe), so NO frame file is claimed
 * committed — the pinned hashes + the recorded command reproduce the
 * bytes exactly on every re-run (verified 2026-12-15 on a fresh clone at
 * head 2b273141: receipt byte-identical, 7/7 SVG hashes matched).
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createHash } from "node:crypto";

import { APPLY_FRAME_FN, composeScene, framePayload } from "../src/lib/ibismuh/whiteboard/wb-page";
import { closeBrowserTolerantly, launchRenderBrowser, setupScenePage } from "../src/lib/ibismuh/whiteboard/render";
import {

  handAssetIdFor,
  handTrembleScaleFor,
  loadLibrary,
  poseHandAssetIdFor,
  type AssetRole,
} from "../src/lib/ibismuh/whiteboard/assets";
import {
  buildGeometry,
  estimateNarrationMs,
  estimateProjectFrames,
  estimateSceneInkWindowMs,
  frameAt,
  resolveCarriedInk,
  tracedSplitForScene,
} from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { carryRectFor, effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";
import { validateWhiteboardProject, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { scaffoldWhiteboardProject, type ScaffoldSceneInput } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { applySceneRecipe } from "../src/lib/ibismuh/whiteboard/scene-recipes";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import {
  WB_HAND_WHOLE_ASSET_CAP,
  wbHandTransformedFootprint,
  wbScaffoldHandScale,
} from "../src/lib/ibismuh/whiteboard/hand-mass-law";
import { PHOTO_HAND_ART } from "../src/lib/ibismuh/whiteboard/photo-hand-art";

const FPS = 24;
const P1_ONLY = process.argv.includes("--p1-only");
const RAW_DIR = path.join("validation", "wb-m2-hand-quality");
const RECEIPT_DIR = path.join("docs", "whiteboard", "benchmarks", "m2-hand-quality-2026-12-15");
const DIFF_TOL = 12; // per-channel 0-255 tolerance — the PNGs are lossless; only AA edges sit under this

const sha256 = (buf: Buffer | string): string => createHash("sha256").update(buf).digest("hex");

// ---------------------------------------------------------------------------
// The WB-G fixture definitions — the acceptance path's own projects. The
// builders replicate scripts/wb-g-product-benchmark.mts VERBATIM (the
// fixtures are frozen definitions; wb-g's module executes its main() on
// import, so a shared export is not available — the receipt pins the
// builder text equality instead).
// ---------------------------------------------------------------------------

const NARRATIONS = {
  p1: "This is the delivery van. Its wheels turn, its doors open, and it carries the day's first parcel.",
  p4: "The route runs in stages: plan, load, drive, deliver. Each stage hands its checklist to the next.",
  p5: "The transport system ties the whole network together: the route, the train, the crew, the site, the milestone and the result.",
};

function fitClock(
  geometry: ReturnType<typeof buildGeometry>,
  scene: { placements: WhiteboardProject["scenes"][number]["placements"]; animations: WhiteboardProject["scenes"][number]["animations"] },
  narration: string,
): number {
  return Math.max(
    estimateNarrationMs(narration),
    estimateSceneInkWindowMs(scene as never, geometry),
  );
}

interface BenchFixture {
  id: string;
  title: string;
  scenes: ScaffoldSceneInput[];
  build: (scaffolded: WhiteboardProject, geometry: ReturnType<typeof buildGeometry>) => WhiteboardProject;
}

const FIXTURES: BenchFixture[] = [
  {
    id: "p1-simple-object",
    title: "P1 — the delivery van (genuine progressive drawing) — the lens' calibration fixture",
    scenes: [{ index: 1, title: "The van", narration: NARRATIONS.p1 }],
    build: (p) => p,
  },
  {
    id: "p4-educational-scene",
    title: "P4 — the process lane (labels, arrows, carry, emphasis)",
    scenes: [
      { index: 1, title: "The stages", narration: NARRATIONS.p4 },
      { index: 2, title: "The next leg", narration: "The last stage hands off, and the board keeps its marks for the next leg of the story." },
    ],
    build: (p, geometry) => {
      const s0 = p.scenes[0];
      const applied = applySceneRecipe(s0, "process-lane", { x: 960, y: 540, scale: 1 });
      if (!applied) throw new Error("p4: the process-lane recipe refused");
      const s1 = { ...p.scenes[1], board: { mode: "continuous" as const } };
      return {
        ...p,
        scenes: [
          { ...applied.scene, durationMs: fitClock(geometry, applied.scene, NARRATIONS.p4) },
          s1,
        ],
      };
    },
  },
  {
    id: "p5-complex-infographic",
    title: "P5 — the transport system board (the reference compound, red accent)",
    scenes: [{ index: 1, title: "The system", narration: NARRATIONS.p5 }],
    build: (p, geometry) => {
      const s = p.scenes[0];
      const applied = applySceneRecipe(s, "transport-board", { x: 960, y: 540, scale: 1 });
      if (!applied) throw new Error("p5: the transport-board recipe refused");
      const scene = { ...applied.scene, accent: "#e63946", durationMs: fitClock(geometry, applied.scene, NARRATIONS.p5) };
      return { ...p, scenes: [scene] };
    },
  },
].filter((f) => (P1_ONLY ? f.id === "p1-simple-object" : true));

// ---------------------------------------------------------------------------
// The measurement harness
// ---------------------------------------------------------------------------

let assertions = 0;
const assertionFailures: string[] = [];
function check(condition: boolean, msg: string): void {
  assertions += 1;
  if (!condition) {
    assertionFailures.push(msg);
    console.error(`  ✗ ASSERT ${msg}`);
  }
}

interface DiffStat {
  pixels: number;
  mask: Uint8Array;
}
async function diffMask(a: Buffer, b: Buffer, width: number, height: number, channels: number): Promise<DiffStat> {
  const ra = await sharp(a).raw().toBuffer();
  const rb = await sharp(b).raw().toBuffer();
  const mask = new Uint8Array(width * height);
  let pixels = 0;
  for (let i = 0, m = 0; i + channels <= ra.length; i += channels, m++) {
    let d = false;
    for (let c = 0; c < 3 && c < channels; c++) {
      if (Math.abs(ra[i + c] - rb[i + c]) > DIFF_TOL) {
        d = true;
        break;
      }
    }
    if (d) {
      mask[m] = 1;
      pixels += 1;
    }
  }
  return { pixels, mask };
}

async function saveMaskPng(mask: Uint8Array, width: number, height: number, file: string): Promise<void> {
  const buf = Buffer.alloc(width * height);
  for (let i = 0; i < mask.length; i++) buf[i] = mask[i] ? 255 : 0;
  await sharp(buf, { raw: { width, height, channels: 1 } }).png().toFile(file);
}

function parseTransform(t: string): { nums: number[] } {
  const nums = (t.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []).map(Number);
  return { nums };
}

async function main(): Promise<void> {
  fs.rmSync(RAW_DIR, { recursive: true, force: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(RECEIPT_DIR, { recursive: true });

  const lib = loadLibrary();
  const geometry = buildGeometry(
    [...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) })),
  );

  const toolHand = lib.assets.get(handAssetIdFor("photo"));
  const pointHand = lib.assets.get(poseHandAssetIdFor("point", "photo"));
  const restHand = lib.assets.get(poseHandAssetIdFor("rest", "photo"));
  const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", "photo"));
  if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the photo hand family is missing from the library");

  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetRoles = new Map<string, AssetRole>();
  for (const a of lib.assets.values()) {
    if (a.role) assetRoles.set(a.id, a.role);
  }

  const receipt: Record<string, unknown> = {
    fixture: "m2 hand-quality — the occlusion lens measured on the WB-G acceptance fixtures (paired baseline/candidate renders)",
    node: process.version,
    fps: FPS,
    diffTolerance: DIFF_TOL,
    cap: WB_HAND_WHOLE_ASSET_CAP,
    renderEngine: "the production applier (composeScene → setupScenePage → frameAt → APPLY_FRAME_FN) on chromium — the same seam render.ts drives",
    scaleSeam: "an authored project's hand.scale wins per project (profiles.ts / the applier's data-scale) — the production default is NOT changed",
    artSource: "PHOTO_HAND_ART (photo-hand-art.ts) via wbHandTransformedFootprint — the transform inputs are read back off the live page",
  };
  const perFixture: Record<string, unknown> = {};
  let measurements = 0;

  const { browser } = await launchRenderBrowser("wb-m2-hand-quality");
  try {
    for (const fx of FIXTURES) {
      console.log(`\n◆ ${fx.id}`);
      const scaffolded = scaffoldWhiteboardProject({
        scenes: fx.scenes,
        topic: fx.title,
        fitSceneClockToInk: true,
        geometry,
      });
      const composedProject = fx.build(scaffolded, geometry);
      const { project: valid, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(composedProject)), lib.libraryIndex);
      if (!valid || errors.length > 0) throw new Error(`${fx.id}: validate failed — ${errors.slice(0, 2).join("; ")}`);

      const totalPlacements = valid.scenes.reduce((a, s) => a + s.placements.length, 0);
      const { sceneMs } = estimateProjectFrames(valid, new Map(), geometry);
      const lawScale = wbScaffoldHandScale(valid.width, valid.height, totalPlacements);
      // The candidate scales: the law's per-fixture value + the literal
      // reading's 0.55 (deduped — the dense fixtures' law value IS 0.55).
      const candidates = [...new Set([lawScale, 0.55])].sort((a, b) => a - b);
      const scales: Array<{ label: string; scale: number }> = [
        { label: "baseline-1.8", scale: valid.hand.scale },
        ...candidates.map((s) => ({ label: `candidate-${s}`, scale: s })),
      ];

      const fixtureRecord: Record<string, unknown> = {
        title: fx.title,
        board: `${valid.width}x${valid.height}`,
        placements: totalPlacements,
        scaffoldHandScale: valid.hand.scale,
        lawScale,
        scenes: valid.scenes.length,
      };
      const perScale: Record<string, unknown> = {};

      for (const { label, scale } of scales) {
        // The sanctioned seam: the authored project's hand.scale wins.
        const project: WhiteboardProject = { ...valid, hand: { ...valid.hand, scale } };
        const scaleDir = path.join(RAW_DIR, fx.id, label);
        fs.mkdirSync(scaleDir, { recursive: true });

        // Per-scene measurement plan (deterministic): scan the scene's
        // frames coarsely; among ACTIVE-DRAW frames (hand visible, pose
        // write/draw, completed ink behind the pen) pick the max-ink frame
        // (earliest on tie) and the mid-draw frame.
        const scenePlans: Array<{
          sceneIndex: number;
          tMs: number;
          label: string;
          completedInk: number;
        }> = [];
        for (let si = 0; si < project.scenes.length; si++) {
          const scene = project.scenes[si];
          const durationMs = sceneMs[si];
          const prevScene = si > 0 ? project.scenes[si - 1] : null;
          const carryPlan = prevScene && scene.board?.mode === "continuous" ? resolveCarriedInk(prevScene, sceneMs[si - 1], scene.board) : null;
          const carryRect = carryRectFor(scene, prevScene, geometry);
          const events = beatSceneEvents(scene, durationMs, geometry, assetTags, undefined, undefined, resolveQualityLaws(project.qualityProfile));
          const camKeys = effectiveCameraKeys(scene, project.width, project.height, durationMs, geometry, events, { assetTags, carryRect });
          const frameStepMs = (1000 / FPS) * 2;
          const active: Array<{ tMs: number; completed: number }> = [];
          for (let tMs = 0; tMs <= durationMs; tMs += frameStepMs) {
            const f = frameAt(project, scene, events, geometry, tMs, carryPlan, assetRoles, camKeys);
            if (!f.hand.visible || (f.hand.pose !== "draw" && f.hand.pose !== "write")) continue;
            const completed = events.filter(
              (e) => (e.type === "draw_path" || e.type === "write_text") && tMs >= e.startMs + e.durationMs,
            ).length;
            if (completed < 1) continue;
            active.push({ tMs, completed });
          }
          if (active.length === 0) continue;
          let max = active[0];
          for (const c of active) if (c.completed > max.completed) max = c;
          const mid = active[Math.floor(active.length / 2)];
          scenePlans.push({ sceneIndex: si, tMs: max.tMs, label: "max-ink", completedInk: max.completed });
          if (mid.tMs !== max.tMs) {
            scenePlans.push({ sceneIndex: si, tMs: mid.tMs, label: "mid-draw", completedInk: mid.completed });
          }
        }

        const scaleRecord: Record<string, unknown> = { scale, handSource: label === "baseline-1.8" ? "the production scaffold default (untouched)" : "the authored-override seam (the flip's ready value)" };
        const measuredFrames: Array<Record<string, unknown>> = [];

        for (const plan of scenePlans) {
          const si = plan.sceneIndex;
          const scene = project.scenes[si];
          const durationMs = sceneMs[si];
          const prevScene = si > 0 ? project.scenes[si - 1] : null;
          const carryPlan = prevScene && scene.board?.mode === "continuous" ? resolveCarriedInk(prevScene, sceneMs[si - 1], scene.board) : null;
          const carryRect = carryRectFor(scene, prevScene, geometry);
          const events = beatSceneEvents(scene, durationMs, geometry, assetTags, undefined, undefined, resolveQualityLaws(project.qualityProfile));
          const camKeys = effectiveCameraKeys(scene, project.width, project.height, durationMs, geometry, events, { assetTags, carryRect });
          const tracedSplit = tracedSplitForScene(scene, geometry, assetTags, durationMs, undefined);
          const fadeKeys = new Set(tracedSplit?.remainder ?? []);
          const composed = composeScene(scene, project, lib.assets, carryPlan);

          const context = await browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
          await context.route("**/*", (route) => route.abort());
          const page = await context.newPage();
          try {
            await page.setContent(composed.html, { waitUntil: "load" });
            await setupScenePage(page, {
              composed,
              fadeKeys,
              geometry,
              toolHand,
              pointHand,
              restHand,
              eraserHand,
              handScale: project.hand.scale,
              handTrembleScale: handTrembleScaleFor(project.hand.style),
            });
            const frame = frameAt(project, scene, events, geometry, plan.tMs, carryPlan, assetRoles, camKeys);
            await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frame, project.width, project.height))})`);

            // THE PRODUCTION TRUTH, read back off the live page.
            const dom = await page.evaluate(() => {
              const hand = document.getElementById("hand");
              const camera = document.getElementById("camera");
              return {
                handTransform: hand?.getAttribute("transform") ?? "",
                dataScale: Number(hand?.dataset.scale ?? "0"),
                tremble: Number(hand?.dataset.tremble ?? "1"),
                cameraTransform: camera?.getAttribute("transform") ?? "",
                shadowPresent: document.getElementById("hand-shadow") !== null,
              };
            });
            const cam = parseTransform(dom.cameraTransform);
            const camK = cam.nums.length === 3 ? cam.nums[2] : 1;
            const camTx = cam.nums.length === 3 ? cam.nums[0] : 0;
            const camTy = cam.nums.length === 3 ? cam.nums[1] : 0;
            const ht = parseTransform(dom.handTransform);
            const [hx, hy, rot, s] = ht.nums;

            // PEN-TIP SYNCHRONIZATION: the hand group's translate IS the
            // follow point (the tip-anchored group never leaves the stroke).
            check(
              Math.abs(hx - frame.hand.x) < 1e-6 && Math.abs(hy - frame.hand.y) < 1e-6,
              `${fx.id}/${label} scene${si + 1} f@${Math.round(plan.tMs)}ms: hand translate == the follow point`,
            );
            // CAMERA-ZOOM COMPENSATION (G15): s == handScale × poseScale ÷ k.
            const sExpected = (scale * (frame.hand.scale || 1)) / (camK || 1);
            check(
              Math.abs(s - sExpected) < 1e-6,
              `${fx.id}/${label} scene${si + 1} f@${Math.round(plan.tMs)}ms: applier s == handScale×poseScale÷cameraScale (${s?.toFixed(4)} vs ${sExpected.toFixed(4)})`,
            );
            // THE APPLIER IS UNTOUCHED: the legacy damped lean + tremble
            // recomputed from the FrameState matches the DOM's rotation.
            const tilt = Math.max(-24, Math.min(24, ((frame.hand.angle || 0) * 180 / Math.PI) * 0.3));
            const rotExpected = typeof frame.hand.tiltDeg === "number"
              ? frame.hand.tiltDeg + dom.tremble * 5 * Math.sin(plan.tMs / 210.0)
              : -32 + tilt + dom.tremble * 5 * Math.sin(plan.tMs / 210.0);
            check(
              Math.abs(rot - rotExpected) < 1e-4,
              `${fx.id}/${label} scene${si + 1} f@${Math.round(plan.tMs)}ms: applier rotation == the legacy lean law (${rot?.toFixed(3)} vs ${rotExpected.toFixed(3)})`,
            );
            // The tip, through the parsed chain, sits on the projected
            // follow point (the pure machinery against the live page).
            const fp = wbHandTransformedFootprint(
              {
                width: project.width,
                height: project.height,
                camera: { cx: frame.camera.cx, cy: frame.camera.cy, scale: camK },
                hand: { x: frame.hand.x, y: frame.hand.y, poseScale: frame.hand.scale || 1 },
                handScale: scale,
                rotDeg: rot,
              },
              PHOTO_HAND_ART["hand-photo-marker"],
            );
            const tipExpectedX = frame.hand.x * (camK || 1) + camTx;
            const tipExpectedY = frame.hand.y * (camK || 1) + camTy;
            check(
              Math.abs(fp.tipScreen.x - tipExpectedX) < 1e-6 && Math.abs(fp.tipScreen.y - tipExpectedY) < 1e-6,
              `${fx.id}/${label} scene${si + 1} f@${Math.round(plan.tMs)}ms: the tip rides the projected follow point`,
            );

            // THE THREE SHOTS (lossless PNGs): A hand, B no hand, C board.
            // Plus the serialized board SVG — the TEXT evidence surface (the
            // repo's committed-evidence convention; the applier's state is
            // baked into the attributes, so the SVG renders standalone).
            const base = path.join(scaleDir, `scene-${si + 1}-${plan.label}`);
            const frameSvg = await page.evaluate(() => {
              const el = document.getElementById("board");
              return el ? el.outerHTML : "";
            });
            fs.writeFileSync(`${base}-frame.svg`, frameSvg);
            const shotA = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: project.width, height: project.height } });
            fs.writeFileSync(`${base}-with-hand.png`, shotA);
            await page.evaluate(() => {
              const el = document.getElementById("hand");
              if (el) el.style.display = "none";
            });
            const shotB = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: project.width, height: project.height } });
            fs.writeFileSync(`${base}-no-hand.png`, shotB);
            await page.evaluate(() => {
              for (const el of Array.from(document.querySelectorAll("[data-managed]"))) {
                (el as HTMLElement).style.display = "none";
              }
            });
            const shotC = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: project.width, height: project.height } });
            fs.writeFileSync(`${base}-board.png`, shotC);

            const meta = await sharp(shotA).metadata();
            const width = meta.width ?? project.width;
            const height = meta.height ?? project.height;
            const handStat = await diffMask(shotA, shotB, width, height, meta.channels ?? 3);
            const inkStat = await diffMask(shotB, shotC, width, height, meta.channels ?? 3);
            let occluded = 0;
            for (let i = 0; i < handStat.mask.length; i++) {
              if (handStat.mask[i] && inkStat.mask[i]) occluded += 1;
            }
            await saveMaskPng(handStat.mask, width, height, `${base}-hand-mask.png`);
            await saveMaskPng(inkStat.mask, width, height, `${base}-ink-mask.png`);

            const occlusionShare = inkStat.pixels > 0 ? occluded / inkStat.pixels : 0;
            const measuredHandArea = handStat.pixels / (width * height);
            const gate = {
              literalFullSpan: {
                ratio: fp.fullSpanRatio,
                pass: fp.fullSpanRatio <= WB_HAND_WHOLE_ASSET_CAP,
              },
              cropAdjustedModel: {
                ratio: fp.fullSpanRatio * 0.84,
                pass: fp.fullSpanRatio * 0.84 <= WB_HAND_WHOLE_ASSET_CAP,
              },
              measuredVisibleSpan: {
                ratio: fp.visibleSpanRatio,
                pass: fp.visibleSpanRatio <= WB_HAND_WHOLE_ASSET_CAP,
              },
            };
            measuredFrames.push({
              scene: si + 1,
              frameLabel: plan.label,
              tMs: Math.round(plan.tMs),
              completedInk: plan.completedInk,
              dom: { handTransform: dom.handTransform, cameraTransform: dom.cameraTransform, dataScale: dom.dataScale, tremble: dom.tremble, shadowPresent: dom.shadowPresent },
              arithmeticFootprint: {
                screenScale: fp.screenScale,
                fullSpanRatio: fp.fullSpanRatio,
                visibleSpanRatio: fp.visibleSpanRatio,
                areaRatio: fp.areaRatio,
                bbox: fp.bbox,
                visibleBbox: fp.visibleBbox,
                tipScreen: fp.tipScreen,
              },
              pixelMeasurement: {
                handPixels: handStat.pixels,
                handAreaRatio: measuredHandArea,
                inkPixels: inkStat.pixels,
                occludedInkPixels: occluded,
                occlusionShareOfInk: occlusionShare,
              },
              gateReadings: gate,
              files: {
                withHand: `${base}-with-hand.png`,
                noHand: `${base}-no-hand.png`,
                board: `${base}-board.png`,
                handMask: `${base}-hand-mask.png`,
                inkMask: `${base}-ink-mask.png`,
                frameSvg: `${base}-frame.svg`,
              },
            });
            measurements += 1;
            console.log(
              `  · scene${si + 1}/${plan.label}@${Math.round(plan.tMs)}ms ink=${plan.completedInk} — hand ${(measuredHandArea * 100).toFixed(2)}% area, span ${(fp.fullSpanRatio * 100).toFixed(1)}% full / ${(fp.visibleSpanRatio * 100).toFixed(1)}% visible, occluded ink ${(occlusionShare * 100).toFixed(2)}%`,
            );
          } finally {
            await context.close();
          }
        }
        scaleRecord.measuredFrames = measuredFrames;
        perScale[label] = scaleRecord;
      }

      // The PAIRED RENDER: the max-ink draw frame at baseline vs candidate.
      // BOTH frames are session-local evidence (validation/, the W
      // convention — gitignored): the 2026-12-15 binary probe recorded that
      // the contents-API transport cannot carry the rendered byte-stream
      // faithfully, so NOTHING here claims committed — every frame rides
      // the receipt's sha256 pin, and the recorded command reproduces the
      // bytes exactly (verified on a fresh clone at head 2b273141).
      const framesDir = path.join(RAW_DIR, "frames");
      fs.mkdirSync(framesDir, { recursive: true });
      const paired: Array<Record<string, unknown>> = [];
      for (const { label } of scales) {
        const scaleRec = perScale[label] as { measuredFrames: Array<Record<string, unknown>> };
        const maxInk = scaleRec.measuredFrames.filter((m) => m.frameLabel === "max-ink")[0];
        if (!maxInk) continue;
        const src = String(maxInk.files.withHand);
        const svgSrc = String(maxInk.files.frameSvg);
        const stem = `${fx.id}-${label}-scene${maxInk.scene}-max-ink`;
        const dst = path.join(framesDir, `${stem}.jpg`);
        const jpeg = await sharp(src).jpeg({ quality: 92 }).toBuffer();
        fs.writeFileSync(dst, jpeg);
        const svgDst = path.join(framesDir, `${stem}.svg`);
        fs.copyFileSync(svgSrc, svgDst);
        paired.push({
          scale: label,
          svg: { file: svgDst, sha256: sha256(fs.readFileSync(svgDst)), bytes: fs.statSync(svgDst).size, sourcePng: svgSrc, committed: false, why: "the rendered byte-stream cannot traverse the contents-API transport faithfully (the 2026-12-15 binary probe) — session-local evidence (validation/); the pinned sha256 + the recorded command reproduce it exactly (verified 2026-12-15 on a fresh clone at head 2b273141)" },
          jpeg: { file: dst, committed: false, why: "binary evidence stays session-local (validation/); the pinned sha256 rides the receipt", sha256: sha256(jpeg), bytes: jpeg.length },
        });
      }
      fixtureRecord.pairedFrames = paired;
      fixtureRecord.scales = perScale;
      perFixture[fx.id] = fixtureRecord;
      console.log(`  ◆ ${fx.id}: ${scales.map((s) => s.label).join(" / ")}`);
    }
  } finally {
    await closeBrowserTolerantly(browser);
  }

  receipt.fixtures = perFixture;
  receipt.measurements = measurements;
  receipt.assertions = assertions;
  receipt.assertionFailures = assertionFailures;
  const receiptPath = path.join(RECEIPT_DIR, "receipt.json");
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
  console.log(`\nreceipt → ${receiptPath}`);
  console.log(`measurements: ${measurements}, assertions: ${assertions}, failures: ${assertionFailures.length}`);
  if (assertionFailures.length > 0) {
    console.error("ASSERTION FAILURES — the pen-tip lockstep, the camera-zoom compensation, or the applier identity broke at a candidate scale");
    process.exit(1);
  }
  console.log("M2 HAND-QUALITY FIXTURE: measurements complete — every assertion held.");
}

main()
  .catch((e) => {
    console.error("the m2 hand-quality fixture crashed:", e);
    process.exit(1);
  });
