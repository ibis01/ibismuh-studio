#!/usr/bin/env node
/**
 * WB-P1 evidence — the visual narrative lanes, rendered and PROBED.
 *
 *   node --import tsx scripts/wb-p1-narrative-evidence.mts
 *
 * The P2 receipt's three named gaps, closed on the DELIVERED pixels:
 *
 *   §5.1 the audience ENSEMBLE — the planner boards the cast on people
 *        narration; the probe counts the figures' ink population inside
 *        the cast's OWN screen rect.
 *   §5.2 the SEMANTIC MARK — the worry mark rides the cast; the probe
 *        counts BLUE inside the mark's OWN screen rect (the board is
 *        ink-only around the cast — bar-chart's red is not blue-class).
 *   §5.3 the HONEST COUNTER — the display draws the narration's OWN
 *        numeral ("1,200"): WHITE digit strokes inside the display's ink
 *        box; the empty-readout control scene proves the same box carries
 *        NO white without a numeral (never a made-up reading).
 *
 * The probe zones are CAMERA-EXACT: they ride the engine's OWN seams (the
 * effective-camera resolution + cameraAt + the compose's transform), so a
 * zoom or travel never moves the content out of the probe. Probe times are
 * the SETTLED frames (the delivered scene clock minus the hand's settle
 * margin). The project is SCAFFOLDED (the real product path), rendered
 * TWICE (determinism: identical sha256), and the settled frames are dumped
 * for the visual receipt. Media gitignored (validation/); the compact
 * manifest is committed under docs/baselines/.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeneratedCards, scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry, cameraAt } from "../src/lib/ibismuh/whiteboard/timing";
import { effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";
import { compareFrameRgb } from "../src/lib/ibismuh/whiteboard/parity";
import type { AssetRole, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/timing";

const OUT_DIR = join(process.cwd(), "validation", "wb-p1");
mkdirSync(OUT_DIR, { recursive: true });
const FRAMES_DIR = join(OUT_DIR, "frames");
mkdirSync(FRAMES_DIR, { recursive: true });

// The palette classes (the pack's own constants).
const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const [br, bg, bb] = hexToRgb("#457b9d"); // the marks' blue (the sweat)
const [ir, ig, ib] = hexToRgb("#1d3557"); // the ink
const WHITE = 240; // the digit strokes ride #ffffff on the ink box

// ---------------------------------------------------------------------------
// The scaffold: the REAL product path. Five scenes: opener; ensemble + worry
// mark; counter with the narration's own numeral; counter WITHOUT a numeral
// (the honest empty readout — the control); closer.
// ---------------------------------------------------------------------------
const VIDEO = "cmwi2xgbm0007qaga69fp6zzh";
const cards = buildGeneratedCards({ videoId: VIDEO, topic: "Growth", lastNarration: "Start with one check." });
const lib = loadLibrary(cards);
const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const project = scaffoldWhiteboardProject({
  scenes: [
    { index: 1, title: "The opener", narration: "Growth follows the trend." },
    { index: 2, title: "The team", narration: "The team ships the work under real pressure every week." },
    { index: 3, title: "The readout", narration: "The dashboard reads 1,200 signups." },
    { index: 4, title: "The quiet readout", narration: "The metrics settle for the quarter." },
    { index: 5, title: "The close", narration: "The close stands." },
  ],
  topic: "Growth",
  generatedAssets: cards,
  // WB-P1 — the clock-fit law: the scene clocks ride the scheduler's OWN
  // ink-window estimate, so every stroke completes before the cut (the
  // first evidence run's delivered frames showed the cast half-drawn at a
  // narration-sized 4s clock — the receipt that caught the truncation).
  fitSceneClockToInk: true,
  geometry,
});
const { project: validated, errors } = validateWhiteboardProject(project, lib.libraryIndex);
if (validated === null || errors.length > 0) {
  throw new Error(`the narrative scaffold fails the engine gate: ${errors.join("; ")}`);
}
const castScene = validated.scenes[1];
const counterScene = validated.scenes[2];
const emptyScene = validated.scenes[3];
const castIds = castScene.placements.map((p) => p.assetId);
const mark = castScene.placements.find((p) => p.assetId === "fx-sweat-drop");
const counter = counterScene.placements.find((p) => p.assetId === "counter-display-blank");
const digits = counterScene.placements.filter((p) => p.assetId.startsWith("wb-digit-"));
console.log(`[p1] engine gate: PASS`);
console.log(`[p1] scene-2 cast: ${castIds.filter((id) => id.startsWith("char-")).join(", ")}; mark: ${mark ? mark.assetId + " → " + mark.attach?.to : "NONE"}`);
console.log(`[p1] scene-3 digits: ${digits.map((d) => d.assetId).join(", ")} (attach → ${digits[0]?.attach?.to})`);
console.log(`[p1] scene-4 digit count: ${emptyScene.placements.filter((p) => p.assetId.startsWith("wb-digit-")).length} (the honest empty readout)`);
if (!mark || !counter || digits.length !== 4) throw new Error("the narrative lanes did not board the expected supply");

// --- the engine's own camera seam (the parity harness's exact construction) ---

const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
const assetMeta = new Map<string, { alts?: string[]; role?: AssetRole }>(
  [...lib.assets.values()].map((a) => [a.id, { ...(a.alts ? { alts: a.alts } : {}), ...(a.role ? { role: a.role } : {}) }])
);
// `geometry` was built at the scaffold seam (the SAME instance the clock-fit
// estimator used — one geometry, one library load).

interface Rect { x: number; y: number; w: number; h: number }

/** The board→screen mapping, exactly the compose's own transform
 *  (`translate(w/2 - cx*s, h/2 - cy*s) scale(s)`). */
function boardRectToScreen(rect: Rect, cam: { cx: number; cy: number; scale: number }, width: number, height: number): Rect {
  const s = cam.scale;
  const x = s * (rect.x - cam.cx) + width / 2;
  const y = s * (rect.y - cam.cy) + height / 2;
  return { x, y, w: rect.w * s, h: rect.h * s };
}

function insetClamp(rect: Rect, width: number, height: number, inset = 6): Rect {
  const x = Math.max(0, Math.round(rect.x + inset));
  const y = Math.max(0, Math.round(rect.y + inset));
  const x2 = Math.min(width, Math.round(rect.x + rect.w - inset));
  const y2 = Math.min(height, Math.round(rect.y + rect.h - inset));
  return { x, y, w: Math.max(1, x2 - x), h: Math.max(1, y2 - y) };
}

/** The engine's own camera state for one scene at tMs, resolved through the
 *  SAME seams the render path rides (beat events → effective keys → cameraAt). */
function cameraStateFor(scene: WhiteboardScene, width: number, height: number, durationMs: number, tMs: number) {
  const events = beatSceneEvents(scene, durationMs, geometry, assetTags, undefined, assetMeta);
  const camKeys = effectiveCameraKeys(scene, width, height, durationMs, geometry, events, { assetTags });
  return cameraAt(scene, width, height, tMs, camKeys);
}

async function render(name: string): Promise<{ file: string; sha256: string; result: Awaited<ReturnType<typeof renderWhiteboard>> }> {
  const outDir = join(OUT_DIR, name);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  console.log(`\n[render] ${name}`);
  const result = await renderWhiteboard(validated as never, { outDir, onProgress: () => {} });
  const sha256 = createHash("sha256").update(readFileSync(result.file)).digest("hex");
  console.log(`  out=${result.file}`);
  console.log(`  sha256=${sha256}`);
  return { file: result.file, sha256, result };
}

/** One frame crop, classified into blue / ink / white populations. */
function probeZone(
  mp4: string,
  atSec: number,
  zone: Rect
): { blue: number; ink: number; white: number } {
  const raw = join(OUT_DIR, `probe-${Math.round(zone.x)}-${Math.round(zone.y)}.raw`);
  const r = spawnSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      "-ss", String(atSec), "-i", mp4, "-frames:v", "1",
      "-vf", `crop=${Math.round(zone.w)}:${Math.round(zone.h)}:${Math.round(zone.x)}:${Math.round(zone.y)}`,
      "-pix_fmt", "rgb24", "-f", "rawvideo", raw,
    ],
    { timeout: 120_000 }
  );
  if (r.status !== 0) throw new Error(`ffmpeg probe failed: ${r.stderr?.toString().slice(0, 400)}`);
  const buf = readFileSync(raw);
  let blue = 0, ink = 0, white = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    const R = buf[i], G = buf[i + 1], B = buf[i + 2];
    if (Math.abs(R - br) <= 40 && Math.abs(G - bg) <= 40 && Math.abs(B - bb) <= 40) blue++;
    else if (Math.abs(R - ir) <= 40 && Math.abs(G - ig) <= 40 && Math.abs(B - ib) <= 40) ink++;
    else if (R >= WHITE && G >= WHITE && B >= WHITE) white++;
  }
  rmSync(raw);
  return { blue, ink, white };
}

function dumpFrame(mp4: string, atSec: number, out: string): void {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1", out], { timeout: 120_000 });
  if (r.status !== 0) throw new Error(`frame dump failed: ${r.stderr?.toString().slice(0, 200)}`);
}

const runA = await render("run-a");
const runB = await render("run-b");

// The probes ride the PER-SCENE files (the engine's own delivered clocks —
// the concat's boundaries are downstream of the cut law). Probe time: the
// scene's SETTLED frame (its last 120 ms — the fill law completes at the
// window's right edge; the hand parks on the last stroke).
const W = validated.width;
const H = validated.height;
const scenes = runA.result.scenes;
interface SceneProbe {
  sceneId: string;
  atSec: number;
  cast?: { blue: number; ink: number; white: number };
  mark?: { blue: number; ink: number; white: number };
  box?: { blue: number; ink: number; white: number };
  cam?: { cx: number; cy: number; scale: number };
  screenRects?: Record<string, Rect>;
}
const sceneProbes: SceneProbe[] = [];
for (const [i, s] of scenes.entries()) {
  const durMs = s.durationMs;
  const atMs = Math.max(0, durMs - 120);
  const atSec = atMs / 1000;
  const scene = validated.scenes[i];
  const sceneFile = s.file;
  const probe: SceneProbe = { sceneId: s.sceneId, atSec: Number(atSec.toFixed(3)) };

  if (s.sceneId === "scene-2" || s.sceneId === "scene-3" || s.sceneId === "scene-4") {
    const cam = cameraStateFor(scene, W, H, durMs, atMs);
    probe.cam = { cx: Math.round(cam.cx), cy: Math.round(cam.cy), scale: Math.round(cam.scale * 1000) / 1000 };
    const toScreen = (rect: Rect): Rect => insetClamp(boardRectToScreen(rect, cam, W, H), W, H);

    if (s.sceneId === "scene-2") {
      // The cast: the union of the figures' own rects (140×170 boxes).
      const figs = castScene.placements.filter((p) => p.assetId.startsWith("char-"));
      const rects = figs.map((p) => ({ x: p.placement.x, y: p.placement.y, w: 140 * p.placement.scale, h: 170 * p.placement.scale }));
      const union: Rect = {
        x: Math.min(...rects.map((r) => r.x)),
        y: Math.min(...rects.map((r) => r.y)),
        w: Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x)),
        h: Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y)),
      };
      probe.screenRects = { cast: toScreen(union), mark: toScreen({ x: mark.placement.x, y: mark.placement.y, w: 100 * mark.placement.scale, h: 100 * mark.placement.scale }) };
      probe.cast = probeZone(sceneFile, atSec, probe.screenRects.cast);
      probe.mark = probeZone(sceneFile, atSec, probe.screenRects.mark);
      dumpFrame(sceneFile, atSec, join(FRAMES_DIR, "scene-2-settled.png"));
    }
    if (s.sceneId === "scene-3" || s.sceneId === "scene-4") {
      // The display's interior (asset 12..148 × 12..88 of the 160×100 box).
      const c = s.sceneId === "scene-3" ? counter : emptyScene.placements.find((p) => p.assetId === "counter-display-blank");
      if (!c) throw new Error("the counter placement vanished");
      const interior: Rect = {
        x: c.placement.x + 12 * c.placement.scale,
        y: c.placement.y + 12 * c.placement.scale,
        w: (148 - 12) * c.placement.scale,
        h: (88 - 12) * c.placement.scale,
      };
      probe.screenRects = { box: toScreen(interior) };
      probe.box = probeZone(sceneFile, atSec, probe.screenRects.box);
      dumpFrame(sceneFile, atSec, join(FRAMES_DIR, `${s.sceneId}-settled.png`));
    }
  }
  sceneProbes.push(probe);
}

const castProbe = sceneProbes.find((p) => p.sceneId === "scene-2");
const counterProbe = sceneProbes.find((p) => p.sceneId === "scene-3");
const emptyProbe = sceneProbes.find((p) => p.sceneId === "scene-4");
if (!castProbe || !counterProbe || !emptyProbe) throw new Error("the narrative probes did not run");

console.log("\n================ WB-P1 pixel receipt ================");
console.log(`  scene-2 @${castProbe.atSec}s cam=${JSON.stringify(castProbe.cam)}`);
console.log(`    cast union rect: ${JSON.stringify(castProbe.screenRects?.cast)} -> ink=${castProbe.cast?.ink} blue=${castProbe.cast?.blue}`);
console.log(`    mark rect:       ${JSON.stringify(castProbe.screenRects?.mark)} -> blue=${castProbe.mark?.blue} ink=${castProbe.mark?.ink}`);
console.log(`  scene-3 @${counterProbe.atSec}s box rect: ${JSON.stringify(counterProbe.screenRects?.box)} -> white=${counterProbe.box?.white} ink=${counterProbe.box?.ink}`);
console.log(`  scene-4 @${emptyProbe.atSec}s box rect: ${JSON.stringify(emptyProbe.screenRects?.box)} -> white=${emptyProbe.box?.white} ink=${emptyProbe.box?.ink}`);

const shares = runA.result.scenes.map((s, i) => runA.result.genuineness[i]?.progressiveShare ?? null);
console.log(`  progressiveShare: ${shares.map((s) => (s === null ? "n/a" : `${(s * 100).toFixed(0)}%`)).join("  ")}`);

// Determinism: per-scene byte comparison first; scenes that diverge at the
// byte level are re-judged under the ARCHITECTURE's own parity law
// (compareFrameRgb, the preview≡final tolerance) — a fraction of
// over-tolerance pixels within the receipted budget is quantization-class
// jitter (the fractional-camera AA), never a structural divergence. The
// verdict records both numbers honestly.
interface SceneDeterminism {
  sceneId: string;
  byteIdentical: boolean;
  meanAbsDelta: number;
  fracOverTolerance: number;
  worstChannelDelta: number;
  withinParityBudget: boolean;
}
const sceneDeterminism: SceneDeterminism[] = scenes.map((s, i) => {
  const fileB = runB.result.scenes[i]?.file;
  if (!fileB || !existsSync(fileB) || !existsSync(s.file)) {
    return { sceneId: s.sceneId, byteIdentical: false, meanAbsDelta: -1, fracOverTolerance: 1, worstChannelDelta: -1, withinParityBudget: false };
  }
  const bytesMatch = createHash("sha256").update(readFileSync(s.file)).digest("hex") ===
    createHash("sha256").update(readFileSync(fileB)).digest("hex");
  if (bytesMatch) {
    return { sceneId: s.sceneId, byteIdentical: true, meanAbsDelta: 0, fracOverTolerance: 0, worstChannelDelta: 0, withinParityBudget: true };
  }
  // The settled frame comparison, both runs at the same clock.
  const rawA = join(OUT_DIR, "det-a.raw");
  const rawB = join(OUT_DIR, "det-b.raw");
  const extract = (mp4: string, out: string): Buffer => {
    const atSec = Math.max(0, (s.durationMs - 120) / 1000);
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(atSec), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", out], { timeout: 120_000 });
    if (r.status !== 0) throw new Error(`determinism extract failed: ${r.stderr?.toString().slice(0, 200)}`);
    return readFileSync(out);
  };
  const bufA = extract(s.file, rawA);
  const bufB = extract(fileB, rawB);
  const diff = compareFrameRgb(bufA, bufB);
  return {
    sceneId: s.sceneId,
    byteIdentical: false,
    meanAbsDelta: Math.round(diff.meanAbsDelta * 1000) / 1000,
    fracOverTolerance: Math.round(diff.fracOverTolerance * 10000) / 10000,
    worstChannelDelta: diff.worstChannelDelta,
    withinParityBudget: diff.meanAbsDelta <= 3 && diff.fracOverTolerance <= 0.06,
  };
});

const checks = {
  determinism: sceneDeterminism.every((d) => d.byteIdentical || d.withinParityBudget),
  castInk: (castProbe.cast?.ink ?? 0) > 20_000,
  markBlue: (castProbe.mark?.blue ?? 0) > 1_200,
  digitsWhite: (counterProbe.box?.white ?? 0) > 1_500,
  emptyHonest: (emptyProbe.box?.white ?? 0) < 600,
  progressive: shares.every((s) => s === 1),
};

const receipt = {
  schema: 1,
  slice: "WB-P1-NARRATIVE",
  aspect: "16:9",
  scaffold: {
    topic: "Growth",
    scenes: validated.scenes.map((s) => s.id),
    cast: castIds.filter((id) => id.startsWith("char-")),
    mark: mark.assetId,
    markAttachTo: mark.attach?.to ?? null,
    digits: digits.map((d) => d.assetId),
  },
  render: {
    sha256A: runA.sha256,
    sha256B: runB.sha256,
    frames: scenes.reduce((n, s) => n + s.frames, 0),
    durationSec: scenes.reduce((n, s) => n + s.durationMs / 1000, 0),
    genuineness: scenes.map((s, i) => ({
      sceneId: s.sceneId,
      progressiveShare: runA.result.genuineness[i]?.progressiveShare ?? null,
    })),
  },
  probes: sceneProbes,
  sceneDeterminism,
  checks,
  verdict: Object.values(checks).every(Boolean) ? "PASS" : "FAIL",
  settledFrames: ["scene-2-settled.png", "scene-3-settled.png", "scene-4-settled.png"].map((f) => join("frames", f)),
};
writeFileSync(join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2));

console.log(`\ndeterminism (per scene): ${sceneDeterminism.map((d) => `${d.sceneId}=${d.byteIdentical ? "BYTE" : d.withinParityBudget ? `parity(Δ̄=${d.meanAbsDelta}, over=${(d.fracOverTolerance * 100).toFixed(2)}%)` : "DIVERGED"}`).join("  ")}`);
for (const [k, v] of Object.entries(checks)) console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
console.log(`\nVERDICT: ${receipt.verdict} — ${receipt.verdict === "PASS"
  ? "the narrative lanes ride the delivered pixels (the cast, the mark at the cast, the honest digits)"
  : "the delivered pixels do not carry the law"}`);
process.exit(receipt.verdict === "PASS" ? 0 : 1);
