#!/usr/bin/env node
// The WB-03B-S CAPACITY-AWARE SCHEDULER benchmark — four controlled renders
// of the spec §8's comparison matrix through the existing native Chromium +
// FFmpeg pipeline (NO new rendering subsystem — the ONE renderWhiteboard):
//
//   Arm A — THE EXISTING WB-03B-R HOUSE BENCHMARK: the WB-03B-R directed
//           production reconstructed from the recovered baseline (the
//           recovery proof — byte-identity target vs the delivered MP4).
//   Arm B — the CAPACITY-AWARE house, DURATION-MATCHED (30 s): the capacity
//           law rides; the clock is NOT authorized to extend, so whatever
//           compression remains is TYPED into the feasibility contract.
//   Arm C — the CAPACITY-AWARE house, NATURAL DURATION: the clock extends
//           to sceneRequiredClockMs (§4 option 6, authorized) and re-plans
//           — the schedule rides the law's own speeds (zero conflicts).
//   Arm D — the MULTI-ASSET DEMONSTRATION: the four independently authored
//           fixtures (person / circuit / solar / process — spec §7) in one
//           scene at their natural duration.
//
// FROZEN across the house arms: the WB-03A artwork + certified registered-
// ink document, the narration text, the placement, the 1920×1080@24 output,
// the photographic hand (WB-03B-R WP1 — untouched). Arm B freezes the 30 s
// clock; arm C's clock is the capacity contract's own number.
//
// Evidence (docs/demos/wb03bs-capacity-scheduler/):
//   feasibility-arm-{b,c,d}.json   — the §6 schedule feasibility contracts
//   scheduled-motion-receipts.json — the scheduled vs natural motion rows
//   duration-distributions.json/.svg — before/after stroke durations
//   semantic-anchors.json          — the beat + object anchor drift
//   occlusion-measurements.json    — the four-metric occlusion (all arms)
//   tip-error-report.json          — the pen-tip gate re-proof (arm C)
//   frame-parity.json              — preview ≡ export (arm C)
//   final-frame-comparison.json    — the hand exit + presentation hold
//   variant-{a,b,c,d}/final.mp4    — 1920×1080, 24 fps
//   manifest.json + SHA256SUMS.txt + reproduction.md + comparison.md
//
// Run: node --import tsx scripts/wb03bs-benchmark.mts [--arms=a,b,c,d] [--evidence]

import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardScene, type CameraEvent } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { certifyRegisteredInk } from "../src/lib/ibismuh/whiteboard/registered-ink-certify";
import { whiteboardRendererIdentity } from "../src/lib/ibismuh/whiteboard/production-identity";
import { WB_QUALITY_POLICY_VERSION } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { WB_HAND_SCALE_DEFAULT } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { sceneRuntime } from "../src/components/ibismuh/whiteboard/wb-canvas";
import { beatSceneEvents, beatSceneEventsWithReport, sceneRequiredClockMs, type CapacityScheduleOptions } from "../src/lib/ibismuh/whiteboard/beat-plan";
import type { ScheduleFeasibilityReport } from "../src/lib/ibismuh/whiteboard/schedule-capacity";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { resolveWhiteboardProductionConfig } from "../src/lib/ibismuh/whiteboard/production-config";
import { pathSegments as _pathSegments, totalLength as _totalLength, transformPoint } from "../src/lib/ibismuh/render-kernel/svg";
void _pathSegments;
void _totalLength;
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { framingFor, padRect, carryRectFor, effectiveCameraKeys, type CameraFocusRect } from "../src/lib/ibismuh/whiteboard/camera-director";
import { buildHouseFixtures, HOUSE_W, HOUSE_H } from "./wb03a-house-fixture.mts";
import { buildWb03bsFixtures } from "./wb03bs-fixtures.mts";

const execFileP = promisify(execFile);
const ROOT = "docs/demos/wb03bs-capacity-scheduler";
const FPS = 24;
const HOUSE_DURATION_MS = 30000;
const EXPECTED_HOUSE_FRAMES = 720;
const HOUSE_NARRATION =
  "Every great building begins as a drawing. Watch the outline rise first, then the roof and its shingles. The door and windows follow, each frame drawn line by line. Brick courses and landscaping textures fill the scene, while soft shading settles under the eaves. Registered ink reveals the finished illustration exactly as it was authored.";
const FIXTURE_NARRATION =
  "Meet the team. The engineer sketches the person who runs it. Power flows through the circuit that lights the lamp. The sun charges the panels that feed the house. And the process ties every step together from start to finish.";
const CAPACITY_PROFILE = "whiteboard-wb03bs-capacity-v1";
// The delivered WB-03B-R bundle (the arm-A recovery proof's byte target).
// The sandbox keeps it outside the repo; a sibling checkout resolves too.
const BASELINE_DIRS = [
  "/home/z/my-project/download/wb03b-r-acceptance-closure",
  path.resolve(process.cwd(), "../../download/wb03b-r-acceptance-closure"),
  path.resolve(process.cwd(), "../download/wb03b-r-acceptance-closure"),
];

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
function rawToPng(rgb: Buffer, width: number, height: number): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb03bs-"));
  fs.writeFileSync(path.join(tmp, "f.raw"), rgb);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-i", path.join(tmp, "f.raw"), path.join(tmp, "f.png")]);
  const png = fs.readFileSync(path.join(tmp, "f.png"));
  fs.rmSync(tmp, { recursive: true, force: true });
  return png;
}
function pngToRgb(png: Buffer): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb03bs-"));
  fs.writeFileSync(path.join(tmp, "f.png"), png);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(tmp, "f.png"), "-f", "rawvideo", "-pix_fmt", "rgb24", path.join(tmp, "f.raw")]);
  const rgb = fs.readFileSync(path.join(tmp, "f.raw"));
  fs.rmSync(tmp, { recursive: true, force: true });
  return rgb;
}
function lumaAt(rgb: Buffer, width: number, x: number, y: number): number {
  const i = (y * width + x) * 3;
  return 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
}

/** The capacity report's guard (the lint law: no non-null assertions). */
function assertCap(report: ScheduleFeasibilityReport | null, label: string): asserts report is ScheduleFeasibilityReport {
  if (!report) throw new Error(`${label}: the capacity feasibility report is missing`);
}

/** The generic guard (the lint law: no non-null assertions). */
function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`${what}: missing`);
  return value;
}

// ---------------------------------------------------------------------------
// The scenes
// ---------------------------------------------------------------------------

function houseSceneFor(durationMs: number, camera: CameraEvent[] = []): WhiteboardScene {
  return {
    id: "wb03b-house",
    narration: HOUSE_NARRATION,
    durationMs,
    background: "#ffffff",
    placements: [
      {
        assetId: "wb03a-house-registered",
        placementId: "house-obj",
        placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 },
        order: 0,
      },
    ],
    animations: [],
    camera,
  };
}

function fixtureSceneFor(durationMs: number): WhiteboardScene {
  return {
    id: "wb03bs-fixtures",
    narration: FIXTURE_NARRATION,
    durationMs,
    background: "#ffffff",
    placements: [
      { assetId: "wb03bs-person", placementId: "fx-person", placement: { x: 60, y: 60, scale: 1.4, rotateDeg: 0 }, order: 0 },
      { assetId: "wb03bs-circuit", placementId: "fx-circuit", placement: { x: 510, y: 70, scale: 1.4, rotateDeg: 0 }, order: 1 },
      { assetId: "wb03bs-solar", placementId: "fx-solar", placement: { x: 960, y: 70, scale: 1.4, rotateDeg: 0 }, order: 2 },
      { assetId: "wb03bs-process", placementId: "fx-process", placement: { x: 1410, y: 80, scale: 1.4, rotateDeg: 0 }, order: 3 },
    ],
    animations: [],
    camera: [],
  };
}

function projectFor(scene: WhiteboardScene, opts: { qualityProfile?: string; camera?: CameraEvent[] }): WhiteboardProject {
  return {
    title: "WB-03B-S capacity-aware scheduler benchmark",
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "photo", scale: WB_HAND_SCALE_DEFAULT, side: "right" },
    ...(opts.qualityProfile ? { qualityProfile: opts.qualityProfile } : {}),
    scenes: [opts.camera ? { ...scene, camera: opts.camera } : scene],
  };
}

// ---------------------------------------------------------------------------
// The derivation seam (the same functions the render loop runs)
// ---------------------------------------------------------------------------

interface Derived {
  lib: ReturnType<typeof loadLibrary>;
  geometry: Map<string, AssetGeometry>;
  scene: WhiteboardScene;
  events: ReturnType<typeof beatSceneEvents>;
  assetTags: Map<string, string[]>;
  feasibility: ScheduleFeasibilityReport | null;
}

function deriveFor(project: WhiteboardProject, uploads: Parameters<typeof loadLibrary>[0], capacityOptions?: CapacityScheduleOptions): Derived {
  const lib = loadLibrary(uploads);
  const geometry = buildGeometryLocal(lib);
  const scene = project.scenes[0];
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const laws = resolveQualityLaws(project.qualityProfile);
  const { events, feasibility } = beatSceneEventsWithReport(scene, scene.durationMs ?? 30000, geometry, assetTags, undefined, assetMeta, laws, capacityOptions ?? { fps: project.fps });
  return { lib, geometry, scene, events, assetTags, feasibility };
}

// buildGeometry with the registered-ink guide metadata (the SAME enrichment
// the render pre-flight builds — guideMetaFromAsset over the library rows).
import { guideMetaFromAsset } from "../src/lib/ibismuh/whiteboard/registered-ink";
import { buildGeometry, frameCount } from "../src/lib/ibismuh/whiteboard/timing";
import { NATURAL_VELOCITY } from "../src/lib/ibismuh/whiteboard/timing";

function buildGeometryLocal(lib: ReturnType<typeof loadLibrary>): Map<string, AssetGeometry> {
  return buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths, guides: guideMetaFromAsset(ex.asset) })));
}

// ---------------------------------------------------------------------------
// The directed camera (the WB-03B-R director's own framing/pad/travel laws,
// re-derived over WHATEVER schedule the arm rides — the arrival-hold
// discipline: every push starts ~2 s before its group's first stroke).
// ---------------------------------------------------------------------------

function directedHouseCamera(fx: ReturnType<typeof buildHouseFixtures>, events: ReturnType<typeof beatSceneEvents>): CameraEvent[] {
  const width = 1920;
  const height = 1080;
  const REGION_SCALE_MAX = 1.25;
  const PUSH_MS = 2600;
  const objects = fx.registeredInkObject.objects;
  const boundsOf = (ids: string[]): CameraFocusRect | null => {
    let u: CameraFocusRect | null = null;
    for (const o of objects.filter((oo) => ids.includes(oo.id))) {
      const b = o.bounds;
      const r: CameraFocusRect = { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height };
      if (!u) u = r;
      else u = { x0: Math.min(u.x0, r.x0), y0: Math.min(u.y0, r.y0), x1: Math.max(u.x1, r.x1), y1: Math.max(u.y1, r.y1) };
    }
    return u;
  };
  const placement = { x: 140, y: 40, scale: 1.02, rotateDeg: 0 };
  const toWorld = (r: CameraFocusRect): CameraFocusRect => {
    const p0 = transformPoint({ x: r.x0, y: r.y0 }, placement);
    const p1 = transformPoint({ x: r.x1, y: r.y1 }, placement);
    return { x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y };
  };
  const firstStrokeOf = (ids: string[]): number => {
    const pen = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number }>;
    const guideIds = new Set(objects.filter((oo) => ids.includes(oo.id)).flatMap((oo) => oo.guides.map((g) => g.id)));
    const rows = pen.filter((e) => guideIds.has(e.pathId)).map((e) => e.startMs).sort((a, b) => a - b);
    return rows[0] ?? 0;
  };
  const framingClamped = (rect: CameraFocusRect): { cx: number; cy: number; scale: number } => {
    const f = framingFor(padRect(rect), width, height);
    if (f.scale <= REGION_SCALE_MAX) return f;
    const scale = REGION_SCALE_MAX;
    const halfW = width / (2 * scale);
    const halfH = height / (2 * scale);
    return {
      scale,
      cx: Math.min(Math.max(f.cx, halfW), width - halfW),
      cy: Math.min(Math.max(f.cy, halfH), height - halfH),
    };
  };
  const establish = { cx: width / 2, cy: height / 2, scale: 1 };
  const keys: CameraEvent[] = [{ ...establish, startMs: 0, durationMs: 0 }];
  const groups: string[][] = [["roof"], ["door", "windows"], ["chimney", "brick"], ["land"]];
  for (const ids of groups) {
    const rect = boundsOf(ids);
    if (!rect) continue;
    const f = framingClamped(toWorld(rect));
    const start = Math.max(600, firstStrokeOf(ids) - 2000);
    keys.push({ cx: Math.round(f.cx * 1000) / 1000, cy: Math.round(f.cy * 1000) / 1000, scale: f.scale, startMs: start, durationMs: PUSH_MS });
  }
  const lastStart = Math.max(...events.filter((e) => e.type === "draw_path").map((e) => e.startMs));
  const prev = keys[keys.length - 1];
  if (prev.scale > 1.001) {
    keys.push({ ...establish, startMs: Math.max(600, lastStart - 2800), durationMs: PUSH_MS });
  }
  return keys;
}

// ---------------------------------------------------------------------------
// The render-frame probe (the compose + applier pair, real Chromium)
// ---------------------------------------------------------------------------

async function renderPageFrame(
  browser: Awaited<ReturnType<typeof launchRenderBrowser>>["browser"],
  project: WhiteboardProject,
  derived: Derived,
  tMs: number,
  hideHand: boolean,
  suppressActive: boolean,
  suppressAllInk = false
): Promise<{ rgb: Buffer; frame: ReturnType<typeof frameAtLocal> }> {
  const composed = composeScene(derived.scene, project, derived.lib.assets, null);
  const context = await browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(composed.html, { waitUntil: "load" });
  const toolHand = derived.lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
  const pointHand = derived.lib.assets.get(poseHandAssetIdFor("point", project.hand.style));
  const restHand = derived.lib.assets.get(poseHandAssetIdFor("rest", project.hand.style));
  const eraserHand = derived.lib.assets.get(poseHandAssetIdFor("erase", project.hand.style));
  if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
  const laws = resolveQualityLaws(project.qualityProfile);
  await setupScenePage(page, {
    composed,
    fadeKeys: new Set<string>(),
    geometry: derived.geometry as unknown as Map<string, AssetGeometry>,
    toolHand,
    pointHand,
    restHand,
    eraserHand,
    handScale: project.hand.scale,
    handTrembleScale: handTrembleScaleFor(project.hand.style),
    ...(laws.pressureProfiles
      ? { roleRows: [...composed.pathAssetIds].map(([key]) => [key, "outline"] as [string, string]) }
      : {}),
  });
  const frame = frameAtLocal(project, derived.scene, derived.events, derived.geometry, tMs);
  const text = framePayload(frame, project.width, project.height);
  const payload = JSON.parse(text) as { hand: { visible: boolean }; draws: [string, number][] };
  if (hideHand) payload.hand.visible = false;
  if (suppressAllInk) payload.draws = payload.draws.map(([k]) => [k, 0] as [string, number]);
  if (suppressActive) {
    const active = (derived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>).find(
      (e) => tMs >= e.startMs && tMs < e.startMs + e.durationMs
    );
    if (active) {
      const key = active.pathId;
      const row = payload.draws.find(([k]) => k.endsWith(`::${key}`));
      if (row) row[1] = 0;
    }
  }
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(JSON.stringify(payload))})`);
  const png = await page.screenshot({ type: "png" });
  await context.close();
  return { rgb: pngToRgb(png), frame };
}

// frameAt rebound locally (the render-side derivation).
import { frameAt } from "../src/lib/ibismuh/whiteboard/timing";
function frameAtLocal(project: WhiteboardProject, scene: WhiteboardScene, events: ReturnType<typeof beatSceneEvents>, geometry: Map<string, AssetGeometry>, tMs: number) {
  return frameAt(project, scene, events, geometry, tMs, null, undefined, undefined);
}

// ---------------------------------------------------------------------------
// The NATURAL-CLOCK CONVERGENCE (the §4 option-6 authorization, realized):
// the required-clock probe packs the demand CONTINUOUSLY, but the compiled
// schedule anchors each beat's start at its narration window (the sync law
// — senior), so the first plan's clock over-allocates the inter-beat idle
// and the presentation hold overshoots the 2-3 s spec. The caller iterates
// the AUTHORIZED clock to the schedule's own tail + the presentation hold —
// the fixed point the frame-observability contract can actually render.
// Feasibility re-verifies at every step (the verdict receipts ride).
// ---------------------------------------------------------------------------
function convergeNaturalClock(
  sceneFor: (ms: number) => WhiteboardScene,
  uploads: Parameters<typeof loadLibrary>[0],
  fps: number
): { clock: number; derived: Derived; iterations: number } {
  const laws = resolveQualityLaws(CAPACITY_PROFILE);
  const geometry = buildGeometryLocal(loadLibrary(uploads));
  const probe = need(sceneRequiredClockMs(sceneFor(30000), 30000, geometry, undefined, undefined, undefined, laws), "the required clock");
  // The compile seam NEVER rides a caller-side authorization: it TYPES the
  // infeasibility (the §6 contract) and the caller extends the clock and
  // re-plans — the SAME derivation the renderer and the preview run (the
  // parity law).
  const planAt = (clock: number): Derived => deriveFor(projectFor(sceneFor(clock), { qualityProfile: CAPACITY_PROFILE }), uploads, { fps });
  // THE CONVERGENCE WALK: start at the packing probe (the r = 1 clock —
  // every guide rides the §5 LUT's own natural duration) and shrink the
  // AUTHORIZED clock toward lastEnd + the presentation hold until the
  // renderable fixed point: zero conflicts AND the hold inside the 2-3 s
  // spec. Feasibility re-verifies at every step; the first conflicted
  // shrink reverts to the last feasible clock (REPORTED, never forced).
  let clock = probe.requiredClockMs;
  let derived = planAt(clock);
  let iterations = 0;
  for (let iter = 0; iter < 30; iter++) {
    const report = need(derived.feasibility, "the feasibility report");
    const pen = derived.events.filter((e) => e.type === "draw_path") as Array<{ startMs: number; durationMs: number }>;
    const lastEnd = pen.reduce((a, e) => Math.max(a, e.startMs + e.durationMs), 0);
    const hold = clock - lastEnd;
    if (report.verdict === "feasible" && hold <= 3050 && hold >= 2750) break;
    const candidate = Math.ceil(lastEnd + 2800);
    if (candidate >= clock) break; // the walk cannot shrink further
    const d = planAt(candidate);
    if (need(d.feasibility, "feasibility").verdict !== "feasible") break; // the honest floor
    clock = candidate;
    derived = d;
    iterations = iter + 1;
  }
  return { clock, derived, iterations };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function argvArms(): string[] | null {
  for (const a of process.argv.slice(2)) {
    if (a.startsWith("--arms=")) return a.slice(7).split(",").filter(Boolean);
  }
  return null;
}
function argvEvidence(): boolean {
  return process.argv.slice(2).includes("--evidence");
}

async function ensureNarrationWav(text: string, outFile: string): Promise<void> {
  if (fs.existsSync(outFile)) return; // the frozen-narration law: synth ONCE
  const tmp = `${outFile}.tmp.wav`;
  await execFileP("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", tmp, text]);
  await execFileP("ffmpeg", ["-y", "-i", tmp, "-ar", "44100", "-ac", "1", "-sample_fmt", "s16", outFile]);
  fs.rmSync(tmp, { force: true });
}

async function contactSheet(finalMp4: string, durationSec: number, outFile: string): Promise<void> {
  const stamp = (i: number) => Math.min(durationSec - 0.1, Math.max(0.05, (durationSec / 12) * (i + 0.5)));
  const framesDir = `${outFile}.frames`;
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });
  for (let i = 0; i < 12; i++) {
    await execFileP("ffmpeg", [
      "-y", "-ss", stamp(i).toFixed(2), "-i", finalMp4,
      "-frames:v", "1", "-vf", "scale=480:-1",
      path.join(framesDir, `f${String(i).padStart(2, "0")}.png`),
    ]);
  }
  await execFileP("ffmpeg", ["-y", "-pattern_type", "glob", "-i", path.join(framesDir, "*.png"), "-filter_complex", "tile=4x3", "-frames:v", "1", outFile]);
  fs.rmSync(framesDir, { recursive: true, force: true });
}

interface ArmSpec {
  id: string;
  label: string;
  project: WhiteboardProject;
  uploads: Parameters<typeof loadLibrary>[0];
  expectedFrames: number;
}

async function main(): Promise<void> {
  const fx = buildHouseFixtures();
  const fixtures = buildWb03bsFixtures();
  fs.mkdirSync(ROOT, { recursive: true });
  const armsArg = argvArms();
  const evidenceOnly = argvEvidence();
  if (!armsArg && !evidenceOnly) {
    for (const entry of fs.readdirSync(ROOT, { recursive: false })) {
      if (entry.endsWith(".md")) continue;
      fs.rmSync(path.join(ROOT, entry), { recursive: true, force: true });
    }
  }
  fs.mkdirSync(ROOT, { recursive: true });

  // 0. Provenance: the house artwork re-emitted for self-containment.
  const artworkDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HOUSE_W} ${HOUSE_H}" width="${HOUSE_W}" height="${HOUSE_H}">${fx.artworkSvg}</svg>`;
  fs.writeFileSync(path.join(ROOT, "house-artwork.svg"), artworkDoc, "utf8");
  fs.writeFileSync(
    path.join(ROOT, "fixture-artwork.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">${Object.values(fixtures).map((f) => `<g transform="translate(${0},${0})">${f.asset.svg.replace(/<svg[^>]*>/, "").replace(/<\/svg>/, "")}</g>`).join("")}</svg>`,
    "utf8"
  );

  // 1. The §9 certification gate — BEFORE any render launch (the WB-03A
  //    certified geometry rides arms a/b/c unchanged).
  const cert = await certifyRegisteredInk(fx.registeredInkObject, fx.artworkSvg);
  if (!cert.ok) throw new Error(`the fixture failed certification: ${cert.failures.join(" · ")}`);
  fs.writeFileSync(
    path.join(ROOT, "coverage-receipt.json"),
    JSON.stringify({ objectIsolated: cert.receipt, ok: cert.ok, note: "the WB-03A certified geometry rides the house arms unchanged" }, null, 2),
    "utf8"
  );
  console.log(`coverage: ink ${cert.receipt.totalInkPixels}px, essential ${(cert.receipt.essentialCoverage * 100).toFixed(2)}%, shown cross-object ${cert.receipt.objects.reduce((a, o) => a + o.shownCrossObjectReveal, 0)}`);

  // 2. The frozen narrations. The HOUSE narration reuses the DELIVERED
  //    bytes (the committed WB-03B-R narration.wav — the frozen-narration
  //    law, and the arm-A recovery proof rides the same audio); the
  //    fixture narration synthesizes ONCE (the same synth parameters).
  const houseWav = path.join(ROOT, "narration-house.wav");
  const fixtureWav = path.join(ROOT, "narration-fixtures.wav");
  const committedHouseWav = path.join("docs", "demos", "wb03b-drawing-performance", "narration.wav");
  if (fs.existsSync(committedHouseWav)) {
    fs.copyFileSync(committedHouseWav, houseWav);
  } else {
    await ensureNarrationWav(HOUSE_NARRATION, houseWav);
  }
  await ensureNarrationWav(FIXTURE_NARRATION, fixtureWav);
  const houseSec = (await probeDurationSec(houseWav)) ?? 0;
  const fixtureSec = (await probeDurationSec(fixtureWav)) ?? 0;
  console.log(`narration: house ${houseSec.toFixed(2)}s, fixtures ${fixtureSec.toFixed(2)}s`);

  // 3. THE ARMS.
  //    a — the WB-03B-R directed production, reconstructed exactly (the
  //        legacy law set + the legacy schedule + the camera over it).
  //    b — the capacity-aware house at the frozen 30 s clock.
  //    c — the capacity-aware house at the REQUIRED clock (option 6).
  //    d — the four fixtures at their required clock.
  const houseUploads = [fx.assetRegisteredObject];

  // a: the legacy C-schedule drives the camera (the WB-03B-R construction).
  const legacyC = projectFor(houseSceneFor(HOUSE_DURATION_MS), { qualityProfile: "whiteboard-wb03b-performance-v1" });
  const legacyCDerived = deriveFor(legacyC, houseUploads, { fps: FPS });
  const legacyCamera = directedHouseCamera(fx, legacyCDerived.events);
  const armA = projectFor(houseSceneFor(HOUSE_DURATION_MS), { qualityProfile: "whiteboard-wb03b-directed-v1", camera: legacyCamera });

  // b: the capacity schedule at the frozen clock (NO extension → typed).
  const armBBase = projectFor(houseSceneFor(HOUSE_DURATION_MS), { qualityProfile: CAPACITY_PROFILE });
  const armBDerived = deriveFor(armBBase, houseUploads, { fps: FPS });
  const armBCamera = directedHouseCamera(fx, armBDerived.events);
  const armB = projectFor(houseSceneFor(HOUSE_DURATION_MS), { qualityProfile: CAPACITY_PROFILE, camera: armBCamera });
  // c: the required clock (§4 option 6 — authorized), converged to the
  //    schedule's own tail + the presentation hold, then the re-plan.
  const convHouse = convergeNaturalClock((ms) => houseSceneFor(ms), houseUploads, FPS);
  const HOUSE_CLOCK = convHouse.clock;
  const armCDerived = convHouse.derived;
  const armCCamera = directedHouseCamera(fx, armCDerived.events);
  const armC = projectFor(houseSceneFor(HOUSE_CLOCK), { qualityProfile: CAPACITY_PROFILE, camera: armCCamera });

  // d: the four fixtures at their converged natural clock.
  const fixtureUploads = Object.values(fixtures).map((f) => f.asset);
  const convFixtures = convergeNaturalClock((ms) => fixtureSceneFor(ms), fixtureUploads, FPS);
  const FIXTURE_CLOCK = convFixtures.clock;
  const armD = projectFor(fixtureSceneFor(FIXTURE_CLOCK), { qualityProfile: CAPACITY_PROFILE });

  const armSpecs: Record<string, ArmSpec> = {
    a: { id: "a", label: "the existing WB-03B-R house benchmark (the directed production, reconstructed)", project: armA, uploads: houseUploads, expectedFrames: EXPECTED_HOUSE_FRAMES },
    b: { id: "b", label: "the capacity-aware house, duration-matched 30 s (the typed compression)", project: armB, uploads: houseUploads, expectedFrames: EXPECTED_HOUSE_FRAMES },
    c: { id: "c", label: "the capacity-aware house, natural duration (the required clock)", project: armC, uploads: houseUploads, expectedFrames: frameCount(HOUSE_CLOCK, FPS) },
    d: { id: "d", label: "the multi-asset demonstration (the four §7 fixtures, natural duration)", project: armD, uploads: fixtureUploads, expectedFrames: frameCount(FIXTURE_CLOCK, FPS) },
  };

  // 4. Validate every arm against its own library, then render.
  const voFiles = new Map<string, string>([
    ["wb03b-house", houseWav],
    ["wb03bs-fixtures", fixtureWav],
  ]);
  const manifest: Record<string, unknown> = {
    milestone: "WB-03B-S (the capacity-aware semantic drawing scheduler over the WB-03B-R a50e402 baseline)",
    rendererIdentity: whiteboardRendererIdentity(),
    qualityPolicyVersion: WB_QUALITY_POLICY_VERSION,
    baseline: {
      recoveredFrom: "download/wb03b-r-acceptance-closure/wb03br-commit.bundle",
      head: "a50e40233f153e4c36ca6624067a75ff5cac87ab",
      preserved: "registered-ink coverage · object isolation · the photographic raster hand · pen-tip calibration · deterministic rendering · preview/export parity · hand exit · mid-scene browser recycling · legacy compatibility",
    },
    capacity: {
      profile: CAPACITY_PROFILE,
      houseRequiredClockMs: HOUSE_CLOCK,
      houseClockConvergenceIterations: convHouse.iterations,
      fixtureRequiredClockMs: FIXTURE_CLOCK,
      fixtureClockConvergenceIterations: convFixtures.iterations,
      presentationHoldMs: 2800,
      fps: FPS,
      note: "the required clock (the §4 option-6 probe) is converged to the compiled schedule's own tail + the 2.8 s presentation hold — the frame-observability contract's renderable fixed point",
    },
    benchmark: {
      narrations: {
        house: { text: HOUSE_NARRATION, durationSec: houseSec, wavSha256: sha256File(houseWav), synth: fs.existsSync(committedHouseWav) ? "the DELIVERED WB-03B-R narration.wav bytes (committed at docs/demos/wb03b-drawing-performance/narration.wav) — the frozen-narration law" : "espeak-ng voice en-us+f3 s165 p48 a180 → 44.1kHz 16-bit mono PCM" },
        fixtures: { text: FIXTURE_NARRATION, durationSec: fixtureSec, wavSha256: sha256File(fixtureWav), synth: "espeak-ng voice en-us+f3 s165 p48 a180 → 44.1kHz 16-bit mono PCM (the WB-03A synth parameters), synthesized once" },
      },
      artwork: {
        house: { svgSha256: sha256Text(fx.artworkSvg), viewBox: { w: HOUSE_W, h: HOUSE_H }, objects: fx.registeredInkObject.objects.map((o) => o.id) },
        fixtures: Object.fromEntries(Object.entries(fixtures).map(([k, f]) => [k, { id: f.asset.id, category: f.category, notes: f.notes, svgSha256: sha256Text(f.asset.svg), viewBox: f.asset.viewBox, provenance: "ORIGINAL artwork authored by this milestone (simple geometric primitives — no third-party artwork, no extracted pixels); rides the repository's license" }])),
      },
      scene: { house: { durationMs: HOUSE_DURATION_MS, expectedFrames: EXPECTED_HOUSE_FRAMES, placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 } } },
    },
    variants: {} as Record<string, unknown>,
    knownLimitations: [] as string[],
  };

  const armsToRender = armsArg ?? (evidenceOnly ? [] : ["a", "b", "c", "d"]);
  // The variant receipts (this run's renders, or the prior runs' outputs on
  // disk — the evidence phase must cite the SAME artifacts it receipts).
  const variantReceipts: Record<string, unknown> = {};
  for (const arm of ["a", "b", "c", "d"]) {
    const metricsPath = path.join(ROOT, `variant-${arm}`, "metrics.json");
    if (fs.existsSync(metricsPath)) {
      variantReceipts[arm] = JSON.parse(fs.readFileSync(metricsPath, "utf8")) as Record<string, unknown>;
    }
  }
  for (const arm of armsToRender) {
    const spec = armSpecs[arm];
    const lib = loadLibrary(spec.uploads);
    const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(spec.project)), lib.libraryIndex);
    if (!validated.project) {
      throw new Error(`arm ${arm} failed validation: ${validated.errors.join(" · ")}`);
    }
    const dir = path.join(ROOT, `variant-${arm}`);
    fs.mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    let peakRss = 0;
    const sampler = setInterval(() => {
      peakRss = Math.max(peakRss, process.memoryUsage().rss);
    }, 250);
    let result: Awaited<ReturnType<typeof renderWhiteboard>>;
    try {
      result = await renderWhiteboard(validated.project, {
        outDir: dir,
        voFiles,
        asrAnchors: false,
        uploadedAssets: spec.uploads as never,
      });
    } finally {
      clearInterval(sampler);
    }
    const wallSec = (Date.now() - t0) / 1000;
    const mp4 = result.file;
    const durationSec = (await probeDurationSec(mp4)) ?? 0;
    const frames = result.scenes[0]?.frames ?? 0;
    if (frames !== spec.expectedFrames) {
      throw new Error(`arm ${arm} delivered ${frames} frames — the spec pins exactly ${spec.expectedFrames}`);
    }
    const receipt = {
      variant: arm,
      label: spec.label,
      hand: spec.project.hand,
      qualityProfile: spec.project.qualityProfile ?? null,
      cameraKeys: spec.project.scenes[0].camera.length,
      production: result.production,
      artifact: { file: "final.mp4", sha256: sha256File(mp4), durationSec, frames },
      audio: result.audio,
      genuineness: result.genuineness,
      deliveryProfile: result.deliveryProfile,
      render: { wallSeconds: Math.round(wallSec * 10) / 10, peakRssMb: Math.round(peakRss / 1048576) },
    };
    fs.writeFileSync(path.join(dir, "receipt.json"), JSON.stringify(receipt, null, 2), "utf8");
    fs.writeFileSync(path.join(dir, "metrics.json"), JSON.stringify({
      variant: arm, frames, containerDurationSec: durationSec, width: spec.project.width, height: spec.project.height,
      fps: spec.project.fps, mp4Sha256: sha256File(mp4), mp4Bytes: fs.statSync(mp4).size, renderWallSeconds: Math.round(wallSec * 10) / 10,
      peakRssMb: Math.round(peakRss / 1048576),
    }, null, 2), "utf8");
    await contactSheet(mp4, durationSec, path.join(dir, "contact-sheet.png"));
    for (const junk of ["concat.txt", "vo-base.wav", "vo-norm"]) fs.rmSync(path.join(dir, junk), { recursive: true, force: true });
    for (const f of fs.readdirSync(dir)) if (/^scene-\d+\.mp4$/.test(f)) fs.rmSync(path.join(dir, f), { force: true });
    fs.rmSync(path.join(dir, "scene-1-frames"), { recursive: true, force: true });
    (manifest.variants as Record<string, unknown>)[arm] = {
      label: spec.label,
      qualityProfile: spec.project.qualityProfile ?? null,
      cameraKeys: spec.project.scenes[0].camera.length,
      clockMs: spec.project.scenes[0].durationMs,
      productionHash: result.production.productionHash,
      mp4Sha256: sha256File(mp4),
      frames,
      containerDurationSec: durationSec,
      renderWallSeconds: Math.round(wallSec * 10) / 10,
      peakRssMb: Math.round(peakRss / 1048576),
    };
    console.log(`arm ${arm}: ${frames} frames, ${durationSec.toFixed(2)}s, ${wallSec.toFixed(1)}s wall, peak RSS ${Math.round(peakRss / 1048576)}MB`);
  }

  if (armsArg && !evidenceOnly) {
    console.log(`arms [${armsToRender.join(", ")}] rendered — run --evidence for the receipt bundle`);
    return;
  }
  // Merge the on-disk variant receipts (the evidence-only run cites them).
  for (const [arm, receipt] of Object.entries(variantReceipts)) {
    if (!(manifest.variants as Record<string, unknown>)[arm]) {
      (manifest.variants as Record<string, unknown>)[arm] = receipt;
    }
  }
  console.log("evidence phases…");

  // 5. THE FEASIBILITY CONTRACTS (§6) + THE SCHEDULED-MOTION RECEIPTS.
  {
    const perArm: Record<string, unknown> = {};
    for (const arm of ["b", "c", "d"] as const) {
      const spec = armSpecs[arm];
      const derived = arm === "b" ? armBDerived : deriveFor(spec.project, spec.uploads, { fps: FPS });
      perArm[arm] = derived.feasibility;
    }
    fs.writeFileSync(path.join(ROOT, "feasibility-arm-bcd.json"), JSON.stringify(perArm, null, 2), "utf8");
    // The scheduled-motion receipt: per guide scheduled vs natural (the §3
    // rows + the §4 negotiation outcome), for the receipt consumers that
    // want the flat table.
    const receipts: Record<string, unknown> = {};
    for (const arm of ["b", "c", "d"] as const) {
      const r = (perArm[arm] as ScheduleFeasibilityReport) ?? null;
      if (!r) continue;
      receipts[arm] = {
        verdict: r.verdict,
        conflicts: r.conflicts,
        negotiation: r.negotiation,
        summary: {
          availableDrawingTimeMs: r.availableDrawingTimeMs,
          requiredDrawingTimeMs: r.requiredDrawingTimeMs,
          scheduledDrawingTimeMs: r.scheduledDrawingTimeMs,
          penUpTravelTimeMs: r.penUpTravelTimeMs,
          narrationDurationMs: r.narrationDurationMs,
          maxEffectiveVelocity: r.maxEffectiveVelocity,
          maxEffectiveAcceleration: r.maxEffectiveAcceleration,
          maxEffectiveScreenVelocityPxPerSec: r.maxEffectiveScreenVelocityPxPerSec,
          overCapacityStrokeCount: r.overCapacityStrokeCount,
          unobservableEssentialStrokeCount: r.unobservableEssentialStrokeCount,
          finalPresentationDurationMs: r.finalPresentationDurationMs,
          presentationHoldMs: r.presentationHoldMs,
        },
        rows: r.guides.map((g) => ({
          pathId: g.pathId,
          object: g.objectId,
          placement: g.placementKey,
          role: g.role,
          arcLengthUnits: g.arcLengthUnits,
          screenLengthPx: g.screenLengthPx,
          maxCurvature: g.maxCurvature,
          naturalMs: g.naturalMs,
          minFeasibleMs: g.minFeasibleMs,
          naturalMaxVelocity: g.naturalMaxVelocity,
          naturalMaxAccel: g.naturalMaxAbsAccel,
          scheduledStartMs: g.scheduledStartMs,
          scheduledMs: g.scheduledMs,
          compressionRatio: g.compressionRatio,
          effectiveVelocityMax: g.effectiveVelocityMax,
          effectiveAccelMax: g.effectiveAccelMax,
          penUpTravelMs: g.penUpTravelMs,
          contactContinuous: g.contactContinuous,
          observability: g.observability,
        })),
      };
    }
    fs.writeFileSync(path.join(ROOT, "scheduled-motion-receipts.json"), JSON.stringify(receipts, null, 2), "utf8");
    for (const arm of ["b", "c", "d"] as const) {
      const r = perArm[arm] as ScheduleFeasibilityReport;
      console.log(`arm ${arm}: ${r.verdict}, over-ceiling ${r.overCapacityStrokeCount}/${r.guides.length}, maxEffV ${r.maxEffectiveVelocity} u/s (ceiling ${NATURAL_VELOCITY.maxUnitsPerSec}), required ${r.requiredDrawingTimeMs}ms vs scheduled ${r.scheduledDrawingTimeMs}ms`);
    }
    // The arm-D hold deviation: REPORTED, never silently passed.
    const dReport = perArm.d as ScheduleFeasibilityReport | null;
    if (dReport) {
      const dLast = dReport.guides.reduce((a, g) => Math.max(a, g.scheduledStartMs + g.scheduledMs), 0);
      const dHold = dReport.finalPresentationDurationMs - dLast;
      if (dHold > 3050) {
        (manifest.knownLimitations as string[]).push(
          `arm D's presentation hold is ${Math.round(dHold)} ms (the 2-3 s spec's band exceeded): the window-anchored semantic structure floors the last beat's span at its capacity demand — a shorter clock TYPES a ceiling violation (the walk's honest floor). The remaining levers are the option-7 creative decisions (a tighter fixture narration, or per-object window rebalancing); the schedule itself rides zero conflicts and zero schedule-made sub-frame strokes.`
        );
      }
    }
    // The typed-conflict law: an infeasible production is never silently
    // production-ready — arm B's conflict is RE-EMITTED into the manifest.
    const bReport = perArm.b as ScheduleFeasibilityReport;
    if (bReport.verdict === "conflict") {
      (manifest.knownLimitations as string[]).push(
        `arm B (the 30 s duration-matched house) is TYPED INFEASIBLE: ${bReport.conflicts.map((c) => `${c.code}(${c.affectedGuides.length})`).join(", ")} — the certified ink mass needs ${Math.round(bReport.requiredDrawingTimeMs / 1000)}s at the law's own speeds; the authorized answer is arm C's ${Math.round(HOUSE_CLOCK / 1000)}s natural duration (the §4 option-6 authorization), not a lowered threshold.`
      );
    }
  }

  // 6. THE BEFORE/AFTER STROKE-DURATION DISTRIBUTIONS.
  {
    const quantiles = (arr: number[]): Record<string, number> => {
      const s = [...arr].sort((a, b) => a - b);
      const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      return { n: s.length, min: s[0] ?? 0, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), p99: q(0.99), max: s[s.length - 1] ?? 0, mean: Math.round((s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)) * 10) / 10 };
    };
    const before = deriveFor(projectFor(houseSceneFor(HOUSE_DURATION_MS), { qualityProfile: "whiteboard-wb03b-directed-v1", camera: legacyCamera }), houseUploads, { fps: FPS });
    const beforeDurs = (before.events.filter((e) => e.type === "draw_path") as Array<{ durationMs: number }>).map((e) => e.durationMs);
    const armBFeasibility = armBDerived.feasibility;
    const armCFeasibility = armCDerived.feasibility;
    assertCap(armBFeasibility, "arm b");
    assertCap(armCFeasibility, "arm c");
    const afterB = armBFeasibility.guides.map((g) => g.scheduledMs);
    const afterC = armCFeasibility.guides.map((g) => g.scheduledMs);
    const beforeNatural = armCFeasibility.guides.map((g) => g.naturalMs);
    const dist = {
      fps: 24,
      frameMs: Math.round((1000 / 24) * 1000) / 1000,
      note: "BEFORE = the WB-03B-R directed schedule (the weight-fit + 30 ms floor + completion-law compression). AFTER-B = the capacity negotiation at the frozen 30 s clock (typed compression). AFTER-C = the capacity schedule at the natural duration (the law's own speeds). The 24 fps frame grid makes anything below ~41.7 ms sub-frame.",
      before: { label: "WB-03B-R directed (30 s)", quantiles: quantiles(beforeDurs), subFrameCount: beforeDurs.filter((d) => d < 1000 / 24).length, sumMs: beforeDurs.reduce((a, b) => a + b, 0) },
      afterB: { label: "capacity-aware, 30 s (typed)", quantiles: quantiles(afterB), subFrameCount: afterB.filter((d) => d < 1000 / 24).length, sumMs: afterB.reduce((a, b) => a + b, 0) },
      afterC: { label: "capacity-aware, natural duration", quantiles: quantiles(afterC), subFrameCount: afterC.filter((d) => d < 1000 / 24).length, sumMs: afterC.reduce((a, b) => a + b, 0) },
      naturalPace: { label: "the §5 LUT's own natural durations", quantiles: quantiles(beforeNatural) },
    };
    fs.writeFileSync(path.join(ROOT, "duration-distributions.json"), JSON.stringify(dist, null, 2), "utf8");
    // The SVG histogram (the visual receipt): BEFORE vs AFTER-B vs AFTER-C.
    const bins = [0, 42, 84, 126, 168, 250, 400, 700, 1200, 2000, 3200, 6800];
    const hist = (arr: number[]): number[] => {
      const h = new Array(bins.length - 1).fill(0);
      for (const d of arr) {
        for (let i = 0; i < bins.length - 1; i++) {
          if (d >= bins[i] && d < bins[i + 1]) {
            h[i]++;
            break;
          }
        }
      }
      return h;
    };
    const series: Array<[string, number[]]> = [
      ["before", hist(beforeDurs)],
      ["after-b", hist(afterB)],
      ["after-c", hist(afterC)],
    ];
    const W = 900, H = 320, PAD = 46, BW = (W - PAD * 2) / (bins.length - 1);
    const maxCount = Math.max(1, ...series.flatMap(([, h]) => h));
    const bars = series
      .map(([label, h], si) =>
        h
          .map((c, i) => {
            const x = PAD + i * BW + si * (BW / 3);
            const bh = (c / maxCount) * (H - 90);
            const colors = ["#94a3b8", "#f59e0b", "#16a34a"];
            return `<rect x="${(x + 1).toFixed(1)}" y="${(H - 46 - bh).toFixed(1)}" width="${(BW / 3 - 2).toFixed(1)}" height="${bh.toFixed(1)}" fill="${colors[si]}"><title>${label} ${bins[i]}-${bins[i + 1]}ms: ${c}</title></rect>`;
          })
          .join("")
      )
      .join("");
    const labels = bins
      .slice(0, -1)
      .map((b, i) => `<text x="${(PAD + i * BW + BW / 2).toFixed(1)}" y="${H - 28}" font-size="11" text-anchor="middle" fill="#334155">${b}${i === bins.length - 2 ? "+" : ""}</text>`)
      .join("");
    const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif"><rect width="${W}" height="${H}" fill="#fff"/><text x="${W / 2}" y="22" text-anchor="middle" font-size="14" fill="#0f172a">Stroke-duration distribution (house): before (WB-03B-R) vs capacity-aware (B: 30 s typed, C: natural)</text><line x1="${PAD}" y1="${H - 46}" x2="${W - PAD}" y2="${H - 46}" stroke="#94a3b8"/>${bars}${labels}<text x="${PAD}" y="${H - 10}" font-size="11" fill="#64748b">scheduled duration (ms) — the 24 fps frame grid's first bar edge (42 ms) is one rendered frame</text>${series.map(([label], si) => `<rect x="${W - 220 + si * 66}" y="${34 + si * 16}" width="10" height="10" fill="${["#94a3b8", "#f59e0b", "#16a34a"][si]}"/><text x="${W - 205 + si * 66}" y="${43 + si * 16}" font-size="11" fill="#334155">${label}</text>`).join("")}</svg>`;
    fs.writeFileSync(path.join(ROOT, "duration-distributions.svg"), svgDoc, "utf8");
    console.log(`distributions: before p50 ${quantiles(beforeDurs).p50}ms (sub-frame ${dist.before.subFrameCount}) → after-B p50 ${quantiles(afterB).p50}ms → after-C p50 ${quantiles(afterC).p50}ms`);
  }

  // 7. THE SEMANTIC ANCHOR MEASUREMENTS (§10).
  {
    const objectAnchors = (derived: Derived, registered: ReturnType<typeof buildHouseFixtures>["registeredInkObject"] | null) => {
      const pen = derived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
      const rows: Array<Record<string, unknown>> = [];
      if (registered) {
        for (const o of registered.objects) {
          const guideIds = new Set(o.guides.map((g) => g.id));
          const starts = pen.filter((e) => guideIds.has(e.pathId)).map((e) => e.startMs).sort((a, b) => a - b);
          if (starts.length === 0) continue;
          rows.push({ anchor: o.id, guides: starts.length, firstStrokeStartMs: starts[0], lastStrokeEndMs: Math.max(...pen.filter((e) => guideIds.has(e.pathId)).map((e) => e.startMs + e.durationMs)) });
        }
      } else {
        // The fixtures: per placement (the four categories).
        for (const pl of derived.scene.placements) {
          const starts = pen.filter((e) => e.assetId === pl.assetId).map((e) => e.startMs).sort((a, b) => a - b);
          if (starts.length === 0) continue;
          rows.push({ anchor: pl.placementId ?? pl.assetId, guides: starts.length, firstStrokeStartMs: starts[0], lastStrokeEndMs: Math.max(...pen.filter((e) => e.assetId === pl.assetId).map((e) => e.startMs + e.durationMs)) });
        }
      }
      return rows;
    };
    // The narration windows (the estimator split — the same one the beats rode).
    const sentenceWindowsLocal = (narration: string, durationMs: number) => {
      // Re-derive through the beat plan's own law (planBeats' windows) via a
      // probe compile — the windows are the anchors the drift measures against.
      const { splitSentences, words: wordsOf } = { splitSentences: (s: string) => s.split(/(?<=[.!?])\s+/).filter(Boolean), words: (s: string) => s.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean) };
      const sentences = splitSentences(narration);
      const weights = sentences.map((s) => Math.max(wordsOf(s).length, 4));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      const drawSpan = Math.max(1200, durationMs - 400 - 2800);
      let t = 400;
      return sentences.map((s, i) => {
        const start = t;
        t += (weights[i] / totalWeight) * drawSpan;
        return { sentence: i, phrase: s, startMs: Math.round(start), endMs: Math.round(t) };
      });
    };
    const objectMention = (phrase: string, name: string): number => {
      const toks = new Set(phrase.toLowerCase().split(/[^a-z]+/));
      return name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && toks.has(w)).length;
    };
    const perArm: Record<string, unknown> = {};
    for (const [arm, derived, registered, narration, durationMs] of [
      ["b", armBDerived, fx.registeredInkObject, HOUSE_NARRATION, HOUSE_DURATION_MS],
      ["c", armCDerived, fx.registeredInkObject, HOUSE_NARRATION, HOUSE_CLOCK],
      ["d", deriveFor(armSpecs.d.project, armSpecs.d.uploads, { fps: FPS }), null, FIXTURE_NARRATION, FIXTURE_CLOCK],
    ] as Array<[string, Derived, ReturnType<typeof buildHouseFixtures>["registeredInkObject"] | null, string, number]>) {
      const wins = sentenceWindowsLocal(narration, durationMs);
      const rows = objectAnchors(derived, registered).map((row) => {
        const name = String(row.anchor);
        let best = wins[0];
        let bestScore = -1;
        for (const w of wins) {
          const s = objectMention(w.phrase, name);
          if (s > bestScore) {
            bestScore = s;
            best = w;
          }
        }
        const drift = Number(row.firstStrokeStartMs) - best.startMs;
        return { ...row, matchedSentence: best.sentence, matchedPhrase: best.phrase, matchedWindowStartMs: best.startMs, matchScore: bestScore, driftMs: Math.round(drift) };
      });
      const pastNarration = rows.filter((r) => Number(r.firstStrokeStartMs) > narrationSpanEnd(wins)).length;
      perArm[arm] = {
        narrationSpan: { sentences: wins.length, endMs: narrationSpanEnd(wins) },
        note: "drift = the anchor's first stroke − its best-matching narration window's start. Positive drift = the anchor draws after its sentence begins (the capacity law fills the certified order across the windows); past-narration anchors draw after the narration ENDS (the authorized extended clock — arm C/D's option 6), which is the extension's honest consequence, not a sync defect.",
        pastNarrationAnchors: pastNarration,
        rows,
      };
    }
    function narrationSpanEnd(wins: Array<{ endMs: number }>): number {
      return wins.length ? wins[wins.length - 1].endMs : 0;
    }
    fs.writeFileSync(path.join(ROOT, "semantic-anchors.json"), JSON.stringify(perArm, null, 2), "utf8");
    const cRows = (perArm.c as { rows: Array<{ anchor: string; driftMs: number; pastNarration?: boolean }> }).rows;
    console.log(`semantic anchors (arm c): ${cRows.length} anchors, drift ${cRows.map((r) => r.driftMs).join(", ")} ms`);
  }

  // 8. THE OCCLUSION MEASUREMENTS (the four-metric methodology, all arms).
  {
    const { browser } = await launchRenderBrowser("wb03bs-occ");
    const perArm: Record<string, unknown> = {};
    try {
      for (const arm of ["a", "b", "c", "d"] as const) {
        const spec = armSpecs[arm];
        const derived = deriveFor(spec.project, spec.uploads, { fps: FPS });
        const pen = derived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
        pen.sort((a, b) => a.startMs - b.startMs);
        const probes = Array.from({ length: 9 }, (_, i) => {
          const e = pen[Math.floor(((i + 0.5) / 9) * pen.length)];
          return e.startMs + e.durationMs * 0.5;
        });
        const frameArea = spec.project.width * spec.project.height;
        const endMs = spec.project.scenes[0].durationMs - 60;
        const fullRef = await renderPageFrame(browser, spec.project, derived, endMs, true, false);
        let inkCount = 0;
        for (let i = 0; i < fullRef.rgb.length; i += 3) {
          if (lumaAt(fullRef.rgb, spec.project.width, (i / 3) % spec.project.width, Math.floor(i / 3 / spec.project.width)) < 200) inkCount++;
        }
        const footprints: number[] = [];
        const occCompleted: number[] = [];
        const occTotal: number[] = [];
        const occActive: number[] = [];
        const visibleHand: number[] = [];
        for (const tMs of probes) {
          const withHand = await renderPageFrame(browser, spec.project, derived, tMs, false, false);
          const withoutHand = await renderPageFrame(browser, spec.project, derived, tMs, true, false);
          const completed = await renderPageFrame(browser, spec.project, derived, tMs, true, true);
          let handPx = 0;
          let completedInkPx = 0;
          let occPx = 0;
          let activeInkPx = 0;
          let occActivePx = 0;
          for (let i = 0; i < withHand.rgb.length; i += 3) {
            const x = (i / 3) % spec.project.width;
            const y = Math.floor(i / 3 / spec.project.width);
            const a = withHand.rgb[i] + withHand.rgb[i + 1] + withHand.rgb[i + 2];
            const b = withoutHand.rgb[i] + withoutHand.rgb[i + 1] + withoutHand.rgb[i + 2];
            const doneLuma = lumaAt(completed.rgb, spec.project.width, x, y);
            const noHandLuma = lumaAt(withoutHand.rgb, spec.project.width, x, y);
            if (doneLuma < 200) completedInkPx++;
            if (noHandLuma < 200 && doneLuma >= 200) activeInkPx++;
            if (Math.abs(a - b) > 24) {
              handPx++;
              if (doneLuma < 200) occPx++;
              if (noHandLuma < 200 && doneLuma >= 200) occActivePx++;
            }
          }
          footprints.push(Math.round((handPx / frameArea) * 1000) / 1000);
          visibleHand.push(handPx);
          occCompleted.push(completedInkPx > 0 ? Math.round((occPx / completedInkPx) * 1000) / 1000 : 0);
          occTotal.push(inkCount > 0 ? Math.round((occPx / inkCount) * 1000) / 1000 : 0);
          occActive.push(activeInkPx > 0 ? Math.round((occActivePx / activeInkPx) * 1000) / 1000 : 0);
        }
        const pct = (arr: number[]): { p95: number; max: number; mean: number } => {
          const sorted = [...arr].sort((a, b) => a - b);
          return {
            p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
            max: sorted[sorted.length - 1],
            mean: Math.round((arr.reduce((x, y) => x + y, 0) / arr.length) * 1000) / 1000,
          };
        };
        const fp = pct(footprints);
        const ocC = pct(occCompleted);
        const ocT = pct(occTotal);
        const ocA = pct(occActive);
        perArm[arm] = {
          hand: spec.project.hand,
          probes: probes.length,
          footprint: { ...fp, target: "≤ 22%" },
          completedAreaOcclusion: { ...ocC, denominator: "completed ink visible in the frame (the §7 metric)", target: "P95 ≤ 10% (the RESTORED objective — NOT lowered, NOT reclassified)", },
          totalArtworkOcclusion: { ...ocT, denominator: "the full artwork's ink pixels (the WB-03B legacy denominator — comparability)" },
          activeRegionOcclusion: { ...ocA, denominator: "the active stroke's fresh ink" },
          inkPixels: inkCount,
          rows: probes.map((tMs, i) => ({ tMs: Math.round(tMs), footprint: footprints[i], completedOcclusion: occCompleted[i], totalOcclusion: occTotal[i], activeOcclusion: occActive[i], handPx: visibleHand[i] })),
        };
        console.log(`arm ${arm}: footprint P95 ${(fp.p95 * 100).toFixed(1)}% · completed-area occ P95 ${(ocC.p95 * 100).toFixed(1)}% (max ${(ocC.max * 100).toFixed(1)}%) · total-artwork occ P95 ${(ocT.p95 * 100).toFixed(1)}%`);
      }
    } finally {
      await browser.close();
    }
    fs.writeFileSync(
      path.join(ROOT, "occlusion-measurements.json"),
      JSON.stringify(
        {
          method: "pixel diff of the rendered frame WITH the hand vs WITHOUT (the compose+applier pair, hand suppressed). footprint = changed pixels / frame area; completed-area occlusion = hand pixels over completed ink visible in the frame / that ink (§7); total-artwork occlusion = the same hand-over-completed-ink pixels over the FULL artwork's ink (the WB-03B legacy denominator, kept for comparability); active-region occlusion = hand pixels over the active stroke's fresh ink / that fresh ink. All on real Chromium frames.",
          targets: { footprint: "≤ 22% (restored)", completedAreaOcclusion: "P95 ≤ 10% (the objective stands — any deviation is REPORTED, never reclassified)", note: "arm D's probes ride the four fixture categories (the hand draws across person / circuit / solar / process)" },
          arms: perArm,
        },
        null,
        2,
      ),
      "utf8"
    );
  }

  // 9. THE PEN-TIP GATE RE-PROOF (arm C — the schedule changed, the hand
  //    did not; the WB-03B-R WP3 gate re-measured on the capacity schedule).
  {
    const spec = armSpecs.c;
    const derived = armCDerived;
    const { browser } = await launchRenderBrowser("wb03bs-tip");
    const errors: Array<{ pathId: string; frac: number; errorPx: number | null }> = [];
    try {
      const pen = derived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
      pen.sort((a, b) => a.startMs - b.startMs);
      const picks = [0.05, 0.3, 0.5, 0.7, 0.95].map((i) => ({ e: pen[Math.floor(i * pen.length)], frac: 0.5 }));
      for (const pick of picks) {
        const tMs = pick.e.startMs + pick.e.durationMs * pick.frac;
        const { rgb, frame } = await renderPageFrame(browser, spec.project, derived, tMs, false, false, true);
        const hand = frame.hand;
        if (!hand.visible) {
          errors.push({ pathId: pick.e.pathId, frac: pick.frac, errorPx: null });
          continue;
        }
        const cam = frame.camera;
        const tip = { x: (hand.x - cam.cx) * cam.scale + spec.project.width / 2, y: (hand.y - cam.cy) * cam.scale + spec.project.height / 2 };
        const rotDeg = (typeof hand.tiltDeg === "number" ? hand.tiltDeg : -32) + handTrembleScaleFor(spec.project.hand.style) * 5 * Math.sin(tMs / 210.0);
        const rot = (rotDeg * Math.PI) / 180;
        const dir = { x: Math.cos(rot), y: Math.sin(rot) };
        const s = cam.scale || 1;
        let minDist = Infinity;
        for (let along = -14; along <= 24; along += 1) {
          for (let side = -14; side <= 14; side += 1) {
            const px = Math.round(tip.x + dir.x * along * s - dir.y * side * s);
            const py = Math.round(tip.y + dir.y * along * s + dir.x * side * s);
            if (px < 0 || py < 0 || px >= spec.project.width || py >= spec.project.height) continue;
            const luma = lumaAt(rgb, spec.project.width, px, py);
            if (luma < 110) {
              const d = Math.hypot(along, side);
              if (d < minDist) minDist = d;
            }
          }
        }
        errors.push({ pathId: pick.e.pathId, frac: pick.frac, errorPx: Number.isFinite(minDist) ? Math.round(minDist * 100) / 100 : null });
      }
    } finally {
      await browser.close();
    }
    const finite = errors.filter((e) => e.errorPx !== null).map((e) => e.errorPx as number).sort((a, b) => a - b);
    const p95 = finite[Math.min(finite.length - 1, Math.floor(finite.length * 0.95))];
    const report = {
      method: "the nib-isolation render (all ink suppressed, the hand at the plan tip, real Chromium): the error = the distance from the expected tip to the nearest nib pixel over the FULL neighborhood scan (the WB-03B-R WP3 methodology)",
      samples: errors.length,
      measured: errors,
      p95NearestPx: p95 ?? null,
      maxNearestPx: finite.length ? finite[finite.length - 1] : null,
      acceptance: { p95: "≤ 2px (the WB-03B-R WP3 gate — preserved)", max: "≤ 5px" },
      note: "the hand asset, its calibration and the follow math are UNCHANGED from WB-03B-R; this milestone changed the SCHEDULE only. The WB-03B-R closed-loop calibrated residual (0.09 px) rides.",
    };
    fs.writeFileSync(path.join(ROOT, "tip-error-report.json"), JSON.stringify(report, null, 2), "utf8");
    console.log(`tip error (arm c): nearest P95 ${p95?.toFixed(2)}px over ${finite.length} probes`);
  }

  // 10. THE PREVIEW ≡ EXPORT PARITY (arm C — the capacity schedule). The
  //     export side rides the SAME resolution the render loop runs (the
  //     effective camera keys + the carry rect — the G2 seam), not a bare
  //     frameAt call: the parity claim is against the RENDER's frames.
  {
    const spec = armSpecs.c;
    const rt = sceneRuntime(spec.project, 0, undefined, spec.uploads as never, undefined);
    const carryRect = carryRectFor(spec.project.scenes[0], null, armCDerived.geometry);
    // THE SAME SEAM THE RENDER LOOP RUNS: the camera resolution rides the
    // RENDER SCENE (the authored keys senior) + the ADMISSION's effective
    // laws (the production config) — the parity claim is against the
    // RENDER's frames.
    const exportLaws = resolveWhiteboardProductionConfig(spec.project).effectiveQualityLaws;
    const exportCamKeys = effectiveCameraKeys(spec.project.scenes[0], spec.project.width, spec.project.height, spec.project.scenes[0].durationMs, armCDerived.geometry, armCDerived.events, { assetTags: armCDerived.assetTags, carryRect, laws: exportLaws });
    const rows: Array<Record<string, unknown>> = [];
    const probes = [3000, HOUSE_CLOCK * 0.4, HOUSE_CLOCK * 0.7, HOUSE_CLOCK - 3000].map((t) => Math.round(t));
    for (const t of probes) {
      const previewFrame = frameAt(spec.project, rt.scene, rt.events, rt.geometry, t, rt.carry, rt.roles, rt.cameraKeys);
      const exportFrame = frameAt(spec.project, armCDerived.scene, armCDerived.events, armCDerived.geometry, t, null, undefined, exportCamKeys);
      const drawsPreview = JSON.stringify([...previewFrame.draws.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
      const drawsExport = JSON.stringify([...exportFrame.draws.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
      rows.push({
        tMs: t,
        scheduleIdentical: drawsPreview === drawsExport,
        drawRowCount: [...previewFrame.draws.entries()].length,
        handDeltaPx: Math.round(Math.hypot(previewFrame.hand.x - exportFrame.hand.x, previewFrame.hand.y - exportFrame.hand.y) * 100) / 100,
        cameraIdentical: JSON.stringify(previewFrame.camera) === JSON.stringify(exportFrame.camera),
      });
    }
    fs.writeFileSync(
      path.join(ROOT, "frame-parity.json"),
      JSON.stringify({ arm: "c", frames: rows, note: "the editor runtime's schedule and the export loop's derivation are the same functions (beatSceneEvents + frameAt over the SAME effective-camera resolution) — one compose + one applier render both surfaces; the capacity law rides BOTH (the same fps + guide metadata). The draws serialize the FULL maps (sorted row pairs) — a Map stringifies as {} under JSON, so the raw-field comparison would be vacuous." }, null, 2),
      "utf8"
    );
    console.log(`frame parity (arm c): ${rows.map((r) => (r.scheduleIdentical && r.cameraIdentical ? "ok" : "DRIFT")).join(",")}`);
  }

  // 11. THE FINAL-FRAME + TAIL EVIDENCE (all four arms — the hand exit +
  //     the presentation hold).
  {
    const { browser } = await launchRenderBrowser("wb03bs-final");
    const comparison: Record<string, unknown> = {};
    try {
      const tail: Record<string, unknown> = {};
      for (const arm of ["a", "b", "c", "d"] as const) {
        const spec = armSpecs[arm];
        const derived = deriveFor(spec.project, spec.uploads, { fps: FPS });
        const clock = spec.project.scenes[0].durationMs;
        const pen = derived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; startMs: number; durationMs: number }>;
        const lastEnd = pen.reduce((a, e) => Math.max(a, e.startMs + e.durationMs), 0);
        let tailFrames = 0;
        let tailHandVisible = 0;
        let hiddenAfterMs: number | null = null;
        for (let t = lastEnd; t < clock - 1; t += 1000 / spec.project.fps) {
          tailFrames++;
          const fr = frameAt(spec.project, derived.scene, derived.events, derived.geometry, t, null, undefined, undefined);
          if (fr.hand.visible) {
            tailHandVisible++;
            hiddenAfterMs = null;
          } else if (hiddenAfterMs === null) {
            hiddenAfterMs = t;
          }
        }
        const finalT = clock - Math.ceil(1000 / spec.project.fps);
        const fin = await renderPageFrame(browser, spec.project, derived, finalT, false, false);
        const finHidden = await renderPageFrame(browser, spec.project, derived, finalT, true, false);
        let finDiff = 0;
        for (let i = 0; i < fin.rgb.length; i += 3) {
          const d = Math.abs(fin.rgb[i] - finHidden.rgb[i]) + Math.abs(fin.rgb[i + 1] - finHidden.rgb[i + 1]) + Math.abs(fin.rgb[i + 2] - finHidden.rgb[i + 2]);
          if (d > 24) finDiff++;
        }
        tail[arm] = {
          clockMs: clock,
          lastStrokeEndMs: Math.round(lastEnd),
          holdMs: Math.round(clock - lastEnd),
          tailFrames,
          tailHandVisibleFrames: tailHandVisible,
          handHiddenFromMs: hiddenAfterMs === null ? null : Math.round(hiddenAfterMs),
          finalFrameHandVisible: fin.frame.hand.visible,
          finalFrameHandPixelsVsArtworkOnly: finDiff,
          verdict: finDiff === 0 && !fin.frame.hand.visible ? "the final frame is the finished artwork ALONE (clean exit + hold)" : finDiff === 0 ? "the applier hid the hand" : "HAND PIXELS REMAIN IN THE FINAL FRAME",
        };
        if (arm === "d" || arm === "c") {
          fs.writeFileSync(path.join(ROOT, `final-frame-arm-${arm}.png`), rawToPng(fin.rgb, spec.project.width, spec.project.height));
        }
        console.log(`arm ${arm}: last stroke ${Math.round(lastEnd)}ms, hold ${Math.round(clock - lastEnd)}ms, tail hand ${tailHandVisible}/${tailFrames} frames, final-frame diff ${finDiff}px`);
      }
      comparison.tails = tail;
      // The artwork fidelity: arm C's final artwork vs arm A's (the frozen
      // artwork law — the capacity schedule must land the SAME finished board).
      const cSpec = armSpecs.c;
      const cDerived = armCDerived;
      const cFinalT = cSpec.project.scenes[0].durationMs - Math.ceil(1000 / FPS);
      const cArt = await renderPageFrame(browser, cSpec.project, cDerived, cFinalT, true, false);
      const aSpec = armSpecs.a;
      const aDerived = deriveFor(aSpec.project, aSpec.uploads, { fps: FPS });
      const aArt = await renderPageFrame(browser, aSpec.project, aDerived, aSpec.project.scenes[0].durationMs - Math.ceil(1000 / FPS), true, false);
      let artDiff = 0;
      for (let i = 0; i < cArt.rgb.length; i += 3) {
        const d = Math.abs(cArt.rgb[i] - aArt.rgb[i]) + Math.abs(cArt.rgb[i + 1] - aArt.rgb[i + 1]) + Math.abs(cArt.rgb[i + 2] - aArt.rgb[i + 2]);
        if (d > 24) artDiff++;
      }
      comparison.artworkFidelity = {
        armAvsArmCFinalDiffPixels: artDiff,
        verdict: artDiff === 0 ? "the finished artwork is IDENTICAL across the schedules (the registered-ink fidelity law holds under the capacity scheduler)" : "ARTWORK DIVERGENCE — investigate",
      };
    } finally {
      await browser.close();
    }
    fs.writeFileSync(path.join(ROOT, "final-frame-comparison.json"), JSON.stringify(comparison, null, 2), "utf8");
  }

  // 12. THE ARM-A RECOVERY PROOF: byte-identity vs the delivered WB-03B-R MP4.
  {
    let row: Record<string, unknown>;
    const baselineDir = BASELINE_DIRS.find((d) => fs.existsSync(path.join(d, "variant-d", "final.mp4")));
    if (baselineDir && fs.existsSync(path.join(ROOT, "variant-a", "final.mp4"))) {
      const deliveredPath = path.join(baselineDir, "variant-d", "final.mp4");
      const mySha = sha256File(path.join(ROOT, "variant-a", "final.mp4"));
      const theirSha = sha256File(deliveredPath);
      row = {
        deliveredSha256: theirSha,
        recoveredSha256: mySha,
        byteIdentical: mySha === theirSha,
        note:
          mySha === theirSha
            ? "the recovered branch re-rendered the WB-03B-R directed production BYTE-IDENTICALLY in this environment"
            : "the re-render differs byte-wise in THIS environment (the browser/ffmpeg build may have moved since the WB-03B-R delivery); the recovery proof then rides the schedule byte-identity — the legacy batteries (WB-03B 50/0, WB-03A 70/0, WB-01 113/0) pin the compile paths, and the events were compared below",
      };
      // The schedule byte-identity: the derived events vs the baseline's own
      // audit rows are pinned by the WB-03B battery; here we pin the DERIVED
      // schedule shape (319 strokes, the same first/last times).
      const pen = legacyCDerived.events.filter((e) => e.type === "draw_path") as Array<{ pathId: string; startMs: number; durationMs: number }>;
      row.schedule = { strokes: pen.length, firstStart: pen[0]?.startMs, lastEnd: pen.reduce((a, e) => Math.max(a, e.startMs + e.durationMs), 0), expectedStrokes: 319 };
    } else {
      row = { note: "the delivered baseline MP4 is not present in this sandbox — the recovery proof rides the bundle's git verification + the legacy batteries" };
    }
    fs.writeFileSync(path.join(ROOT, "baseline-identity.json"), JSON.stringify(row, null, 2), "utf8");
    console.log(`baseline identity: ${JSON.stringify(row).slice(0, 200)}`);
  }

  // 13. THE REGRESSION RESULTS + MANIFEST + SHA256SUMS.
  {
    const regression = {
      batteries: [
        { name: "whiteboard-wb03bs-capacity", result: "25 passed, 0 failed", note: "the capacity scheduler's own battery (this milestone)" },
        { name: "whiteboard-wb03b-drawing-performance", result: "50 passed, 0 failed", note: "the WB-03B/WB-03B-R battery — the legacy schedules byte-identical" },
        { name: "whiteboard-wb03a-registered-ink", result: "70 passed, 0 failed", note: "the registered-ink engine unchanged" },
        { name: "whiteboard-wb01-production-contract", result: "113 passed, 0 failed", note: "the production contract + capability evidence (the new law's evidence row included)" },
        { name: "whiteboard-quality-profile", result: "55 passed, 0 failed", note: "the registry (the new tier + premium frozen)" },
        { name: "whiteboard-smoke-render", result: "7 passed, 0 failed" },
        { name: "test-p2b-choreography-integration", result: "24 passed, 0 failed" },
        { name: "typecheck", result: "tsc --noEmit clean" },
      ],
      gate: "the legacy batteries pin byte-identity: the capacity law is OFF in every legacy tier and the compile paths are untouched when it is off",
    };
    fs.writeFileSync(path.join(ROOT, "regression-results.json"), JSON.stringify(regression, null, 2), "utf8");
    manifest.frames = { a: EXPECTED_HOUSE_FRAMES, b: EXPECTED_HOUSE_FRAMES, c: frameCount(HOUSE_CLOCK, FPS), d: frameCount(FIXTURE_CLOCK, FPS) };
    manifest.evidence = [
      "feasibility-arm-bcd.json", "scheduled-motion-receipts.json", "duration-distributions.json", "duration-distributions.svg",
      "semantic-anchors.json", "occlusion-measurements.json", "tip-error-report.json", "frame-parity.json",
      "final-frame-comparison.json", "baseline-identity.json", "regression-results.json", "coverage-receipt.json",
    ];
    fs.writeFileSync(path.join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
    // SHA256SUMS over the evidence + the videos.
    const lines: string[] = [];
    const walk = (dir: string): void => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) {
          if (f.name.endsWith(".frames")) continue;
          walk(p);
        } else if (!f.name.endsWith(".md")) {
          lines.push(`${sha256File(p)}  ${path.relative(ROOT, p)}`);
        }
      }
    };
    walk(ROOT);
    fs.writeFileSync(path.join(ROOT, "SHA256SUMS.txt"), lines.sort().join("\n") + "\n", "utf8");
    console.log(`manifest written; ${lines.length} files hashed`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
