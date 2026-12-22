#!/usr/bin/env node
// test-whiteboard-visual-gates.mts — the WB-SPRINT-01B-R WP4 visual-content
// acceptance battery (the production path's own regression gate).
//
// The b014372 lesson: a benchmark rode a green receipt while its 1,524
// delivered frames were an empty board (measured mean luma 254.51/255).
// Nothing in the tree measured DELIVERED PIXELS against the receipt. This
// battery closes that class: it renders a real project through
// renderWhiteboard, decodes the delivered MP4, and holds the pixels to the
// receipt. A production benchmark must FAIL when:
//   G1  a scene that carries placements produced zero drawing execution;
//   G2  the delivered frame sequence contains no meaningful artwork;
//   G3  the final artwork is missing (the board ends empty);
//   G4  scheduled progressive drawing is delivered as an unexplained
//       full-image reveal (one frame step carries most of the scene's ink);
//   G5  the receipts fail to correspond to the delivered content
//       (drawEventCount ⇄ measured ink growth; the presentation hold holds);
// and it must PASS an intentionally blank intro/transition scene (no
// placements — the legitimate empty beat the WP1 law allows).
//
// Negative fixtures:
//   N1  the b014372 defective call shape (renderWhiteboard WITHOUT
//       uploadedAssets) — the old implementation must fail the gate (the
//       WP1 preflight refuses it before any launch).
//   N2  the blank-detector self-check — the gate's own analysis path, fed
//       a synthetic all-white frame sequence, must report FAILURE (a gate
//       that cannot fail is not a gate).
//
// Run: node --import tsx scripts/test-whiteboard-visual-gates.mts
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildWb03bsFixtures } from "./wb03bs-fixtures.mts";

let passed = 0;
let failed = 0;
function ok(label: string): void {
  passed += 1;
  console.log(`✓ ${label}`);
}
function fail(label: string, detail: string): never {
  failed += 1;
  throw new Error(`${label} FAIL — ${detail}`);
}

// ---------------------------------------------------------------------------
// The pixel analysis (the ONE measurement path for gates G2-G5 and N2).
// Frames arrive as rawvideo grayscale rows; ink = luma < 200 (the white
// board sits ~255, the #dedede dot grid ~222 — both above the floor).
// ---------------------------------------------------------------------------
export interface FrameInkRow {
  frame: number;
  inkFraction: number;
}

export function analyzeGrayFrames(gray: Buffer, w: number, h: number): FrameInkRow[] {
  const px = w * h;
  const rows: FrameInkRow[] = [];
  for (let f = 0; f + px <= gray.length; f += px) {
    let ink = 0;
    const base = f;
    for (let i = 0; i < px; i++) {
      if (gray[base + i] < 200) ink++;
    }
    rows.push({ frame: rows.length, inkFraction: ink / px });
  }
  return rows;
}

export interface VisualGateVerdict {
  gate: string;
  pass: boolean;
  detail: string;
}

export interface VisualGateInput {
  /** Per-frame ink fractions over the WHOLE delivered timeline. */
  rows: FrameInkRow[];
  /** Scene order: id + delivered frame count + the receipt's draw-event
   *  count + the scene's authored placement count (a scene that CARRIES
   *  placements is a drawing scene by construction — zero executed draw
   *  events on it is the missing-transport defect class, not an empty
   *  beat). */
  scenes: Array<{ sceneId: string; frames: number; drawEventCount: number; placementCount: number }>;
  /** The engine's own drawing-genuineness receipts, in scene order (the
   *  no-false-success receipt: what was genuinely drawn progressively vs
   *  revealed by other means). */
  genuineness?: Array<{ progressiveShare: number }>;
  /** The ink floor a meaningful artwork beat must reach (fraction). */
  inkFloor: number;
  /** A single-frame step above this share of the scene's MAX ink is an
   *  unexplained full-image reveal (a real reveal delivers most of the
   *  artwork at once; progressive drawing + the hand's arrival stay far
   *  below). Measured against MAX ink, not the final frame — the tail
   *  park legitimately leaves the hand. */
  revealShare: number;
}

/** The ONE gate function: receipts ⇄ pixels. Pure over the measurements. */
export function runVisualGates(input: VisualGateInput): VisualGateVerdict[] {
  const verdicts: VisualGateVerdict[] = [];
  const { rows, scenes, inkFloor, revealShare } = input;
  let cursor = 0;
  const sceneRanges = scenes.map((s) => {
    const start = cursor;
    cursor += s.frames;
    return { ...s, start, end: cursor };
  });
  for (const scene of sceneRanges) {
    const seg = rows.slice(scene.start, scene.end);
    if (seg.length === 0) {
      verdicts.push({ gate: `G2/${scene.sceneId}`, pass: false, detail: "the scene delivered ZERO frames" });
      continue;
    }
    const maxInk = Math.max(...seg.map((r) => r.inkFraction));
    const finalInk = seg[seg.length - 1].inkFraction;
    const startInk = seg[0].inkFraction;
    if (scene.drawEventCount > 0) {
      // G1 — a scene that carries placements MUST have executed drawing:
      // zero draw events on a placed scene IS the b014372 defect class.
      if (scene.placementCount > 0) {
        verdicts.push({ gate: `G1/${scene.sceneId}`, pass: true, detail: "carries placements and executed drawing" });
      }
      // G1/G2 — a drawing scene must deliver meaningful artwork.
      verdicts.push({
        gate: `G2/${scene.sceneId}`,
        pass: maxInk >= inkFloor,
        detail: `scheduled ${scene.drawEventCount} draw events but the scene's max ink fraction is ${maxInk.toFixed(4)} (floor ${inkFloor})`,
      });
      // G4 — progressive delivery, two honest sensors:
      //  (a) the engine's own genuineness receipt — a scene whose schedule
      //      is progressive must not report itself as revealed;
      //  (b) the pixel outlier — no single frame step may deliver most of
      //      the scene's max ink (a full-image reveal does exactly that;
      //      progressive strokes + the hand's arrival stay far below).
      const gen = input.genuineness?.[sceneRanges.indexOf(scene)];
      if (gen) {
        verdicts.push({
          gate: `G4a/${scene.sceneId}`,
          pass: gen.progressiveShare > 0,
          detail: `the engine's genuineness receipt reports progressiveShare ${(gen.progressiveShare * 100).toFixed(0)}% — a drawing scene must deliver REAL progressive strokes`,
        });
      }
      let worstStep = 0;
      for (let i = 1; i < seg.length; i++) {
        worstStep = Math.max(worstStep, seg[i].inkFraction - seg[i - 1].inkFraction);
      }
      const share = maxInk > 0 ? worstStep / maxInk : 0;
      verdicts.push({
        gate: `G4b/${scene.sceneId}`,
        pass: share <= revealShare,
        detail: `the largest single-frame ink step is ${(share * 100).toFixed(1)}% of the scene's max ink (reveal limit ${(revealShare * 100).toFixed(0)}%)`,
      });
      // G5 — receipt correspondence: scheduled drawing ⇄ measured growth.
      // The board must GROW while the schedule draws (artwork appeared)
      // and still carry artwork at the scene's end (final ≥ the floor).
      // The tail legitimately reads lower than the mid-scene peak — the
      // hand exits and the camera settles — so the growth pair is
      // (max − start) for the drawing, and the final frame is held by the
      // persistence check below, not by a monotonic tail.
      verdicts.push({
        gate: `G5/${scene.sceneId}`,
        pass: maxInk - startInk >= inkFloor / 2 && finalInk >= inkFloor,
        detail: `ink grew ${startInk.toFixed(4)} → peak ${maxInk.toFixed(4)} while drawing, and ends at ${finalInk.toFixed(4)} (growth floor ${inkFloor / 2}, persistence floor ${inkFloor})`,
      });
    } else {
      // G1 — the missing-transport class: placements present, ZERO draw
      // events executed (the b014372 shape — the compose seam skipped
      // every placement and the receipt stayed clean).
      if (scene.placementCount > 0) {
        verdicts.push({
          gate: `G1/${scene.sceneId}`,
          pass: false,
          detail: `the scene carries ${scene.placementCount} placement(s) but executed ZERO draw events — required artwork silently vanished (the missing-transport defect class)`,
        });
      }
      // The legitimately empty beat: allowed to be blank — but it must not
      // HIDE artwork the receipt promised elsewhere (covered by the other
      // scenes' gates). The verdict documents the allowance.
      verdicts.push({
        gate: `allow/${scene.sceneId}`,
        pass: true,
        detail: `zero-placement beat delivered max ink ${maxInk.toFixed(4)} — the intentional blank allowance holds`,
      });
    }
  }
  // G3 — the final artwork: the LAST drawing scene must END inked (the
  // presentation hold parks the hand on the finished board).
  const lastDrawing = [...sceneRanges].reverse().find((s) => s.drawEventCount > 0);
  if (lastDrawing) {
    const seg = rows.slice(lastDrawing.start, lastDrawing.end);
    const finalInk = seg.length ? seg[seg.length - 1].inkFraction : 0;
    verdicts.push({
      gate: `G3/${lastDrawing.sceneId}`,
      pass: finalInk >= inkFloor,
      detail: `the delivered timeline ENDS at ink ${finalInk.toFixed(4)} (floor ${inkFloor}) — the final artwork must survive to the last frame`,
    });
  } else {
    verdicts.push({ gate: "G3", pass: false, detail: "no drawing scene anywhere in the receipt — nothing was scheduled to draw" });
  }
  return verdicts;
}

function decodeMp4ToGray(mp4: string, outPath: string, w: number, h: number): Buffer {
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-i", mp4,
    "-vf", `scale=${w}:${h}`, "-pix_fmt", "gray", "-f", "rawvideo", outPath,
  ]);
  return fs.readFileSync(outPath);
}

async function main(): Promise<void> {
  const fixtures = buildWb03bsFixtures();

  // The gate's working resolution (the analysis downscale — the FULL frame
  // rides the render; this is the measurement raster).
  const AW = 320;
  const AH = 180;
  const INK_FLOOR = 0.01; // 1% of the frame — meaningful artwork at 320x180
  const REVEAL_SHARE = 0.6; // no single frame step delivers >60% of the scene's max ink

  // N1 — the b014372 defective call shape fails the gate (the preflight).
  {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1br-g-n1-"));
    const project = {
      title: "wbs1br visual-gates negative", width: 640, height: 360, fps: 24,
      hand: { style: "marker" as const, scale: 1, side: "right" as const },
      scenes: [{
        id: "n1-beat", narration: "x", durationMs: 3000, background: "#ffffff",
        placements: [{ assetId: fixtures.solar.asset.id, placementId: "n1-p1", placement: { x: 120, y: 40, scale: 0.8, rotateDeg: 0 }, order: 0 }],
        animations: [], camera: [],
      }],
    };
    try {
      await renderWhiteboard(project as never, { outDir }); // NO uploadedAssets — the defective shape
      fail("N1-defective-shape", "the missing-upload render PASSED — the old defective implementation was not stopped");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("unresolved required placements")) fail("N1-defective-shape", `unexpected refusal: ${msg}`);
      ok("N1-defective-shape — the b014372 call shape is refused before any launch (the old implementation fails the gate)");
    }
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  // N2 — the blank-detector self-check (a gate that cannot fail is not a gate).
  {
    const px = AW * AH;
    const blank = Buffer.alloc(px * 3, 255);
    const rows = analyzeGrayFrames(blank, AW, AH);
    const verdicts = runVisualGates({
      rows,
      scenes: [{ sceneId: "blank-beat", frames: rows.length, drawEventCount: 37, placementCount: 1 }],
      inkFloor: INK_FLOOR,
      revealShare: REVEAL_SHARE,
    });
    const g2 = verdicts.find((v) => v.gate.startsWith("G2/"));
    if (!g2 || g2.pass) fail("N2-blank-detector", `the gate PASSED an all-white frame sequence — ${g2?.detail}`);
    ok(`N2-blank-detector — the analysis path FAILS a synthetic all-white board (${g2.detail})`);
  }

  // The positive: a REAL render whose delivered pixels must satisfy G1-G5.
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1br-g-pos-"));
  try {
    const project = {
      title: "wbs1br visual-gates positive", width: 640, height: 360, fps: 24,
      hand: { style: "marker" as const, scale: 1, side: "right" as const },
      scenes: [
        {
          id: "intro-empty", narration: "x", durationMs: 1000, background: "#ffffff",
          placements: [], animations: [], camera: [],
        },
        {
          id: "draw-beat", narration: "x", durationMs: 4200, background: "#ffffff",
          placements: [{ assetId: fixtures.circuit.asset.id, placementId: "pos-p1", placement: { x: 120, y: 40, scale: 0.8, rotateDeg: 0 }, order: 0 }],
          animations: [], camera: [],
        },
      ],
    };
    const result = await renderWhiteboard(project as never, { outDir, uploadedAssets: [fixtures.circuit.asset] });
    const gray = decodeMp4ToGray(result.file, path.join(outDir, "frames.gray"), AW, AH);
    const rows = analyzeGrayFrames(gray, AW, AH);
    const expectedFrames = result.scenes.reduce((a, s) => a + s.frames, 0);
    if (rows.length < expectedFrames * 0.95) {
      fail("decode", `decoded ${rows.length} frames against ${expectedFrames} delivered`);
    }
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
    for (const v of verdicts) {
      if (!v.pass) fail(v.gate, v.detail);
      console.log(`  ✓ ${v.gate} — ${v.detail}`);
    }
    // The receipt correspondence beyond the pixel gates: the drawing scene's
    // scheduled events must be non-zero AND the delivered ink must actually
    // appear inside THAT scene's frame range (not the intro's).
    const drawEv = result.capacityFeasibilityByScene.find((e) => e.sceneId === "draw-beat");
    if (!drawEv || drawEv.drawEventCount <= 0) fail("receipt", "the drawing scene carries zero scheduled draw events");
    const introFrames = result.scenes[0]?.frames ?? 0;
    const introSeg = rows.slice(0, introFrames);
    const drawSeg = rows.slice(introFrames, introFrames + (result.scenes[1]?.frames ?? 0));
    const introMax = Math.max(...introSeg.map((r) => r.inkFraction));
    const drawMax = Math.max(...drawSeg.map((r) => r.inkFraction));
    if (drawMax <= introMax) fail("receipt", `the drawing scene's ink (${drawMax.toFixed(4)}) does not exceed the empty intro's (${introMax.toFixed(4)})`);
    ok(`receipt-correspondence — intro max ink ${introMax.toFixed(4)} (intentional blank) vs draw scene max ink ${drawMax.toFixed(4)}`);
    ok(`positive-render-gates — ${verdicts.length} verdicts, all pass (G1-G5 + the empty-beat allowance)`);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  console.log(`\nvisual-gates battery: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

// The battery runs only when INVOKED DIRECTLY — the benchmark imports the
// pure gate functions (analyzeGrayFrames/runVisualGates) and must not pay
// this battery's render as an import side effect.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
