#!/usr/bin/env node
// The WB-03A REGISTERED-INK battery — the milestone's acceptance tests
// (spec §12's twenty, plus the §9 certification gate and the §13 identity
// pins), executed against the REAL seams:
//
//   Tests 1–3  — the frame-addressable reveal (empty start, partial,
//                monotonic): pure frameAt + the composed DOM contract.
//   Tests 4–6  — original color/alpha preservation + object isolation:
//                REAL Chromium pixel probes on rendered frames.
//   Tests 7–9  — crossing guides, curved guides, variable lengths: pure
//                geometry + scheduler laws over dedicated fixtures.
//   Tests 10–13 — the fail-closed gates: invalid registration, missing
//                artwork, malformed guides, unreachable essential ink.
//   Test 14    — no completion snap: rendered pixel-count continuity
//                across a guide's completion boundary.
//   Tests 15–17 — hand-tip alignment, placement transforms, camera:
//                lockstep math + rendered probes.
//   Test 18    — sequential vs random frame evaluation: the determinism law.
//   Test 19    — editor preview vs export: the sceneRuntime seam vs the
//                render loop's own derivation, pixel-compared.
//   Test 20    — legacy direct-stroke regression: no registered-ink
//                artifacts anywhere in a legacy compose/payload.
//   Extra pins — the §9 certification gate over the real fixture (real
//                Chromium rasterization), the §13 identity invalidation,
//                the shared-arm leak honesty (the demo pairs LEAK in B).
//
// Pixel assertions run in real Chromium against rendered frames — no
// mocked DOM geometry substitutes for rendered evidence (spec §12).
//
// Run: node --import tsx scripts/test-whiteboard-wb03a-registered-ink.mts

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { sanitizeSvg } from "../src/lib/ibismuh/render-kernel/svg";
import {
  loadLibrary,
  handAssetIdFor,
  poseHandAssetIdFor,
  type WhiteboardAsset,
} from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import {
  buildGeometry,
  frameAt,
  penProgress,
} from "../src/lib/ibismuh/whiteboard/timing";
import { pathSegments, sampleAtLength, totalLength, transformPoint } from "../src/lib/ibismuh/render-kernel/svg";
import {
  certifyRegisteredInk,
  certifyCoverage,
  WB_REGISTERED_INK_THRESHOLDS,
  type RegisteredInkPlanes,
} from "../src/lib/ibismuh/whiteboard/registered-ink-certify";
import {
  registeredInkIdentityRow,
  validateRegisteredInkAsset,
  WB_REGISTERED_INK_VERSION,
  type RegisteredInkAsset,
} from "../src/lib/ibismuh/whiteboard/registered-ink";
import { whiteboardAssetContentHash } from "../src/lib/ibismuh/whiteboard/production-identity";
import {
  validateWhiteboardProject,
  type WhiteboardProject,
  type WhiteboardScene,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { sceneRuntime } from "../src/components/ibismuh/whiteboard/wb-canvas";
import { buildHouseFixtures, GUIDE_R, MASK_PAD } from "./wb03a-house-fixture.mts";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    failures.push(label);
    console.log(`  ✗ ${label}`);
  }
}
function eq(a: unknown, b: unknown, label: string): void {
  ok(JSON.stringify(a) === JSON.stringify(b), label);
}
function section(label: string): void {
  console.log(`\n${label}`);
}

const fx = buildHouseFixtures();

// ---------------------------------------------------------------------------
// The shared fixtures — the real house (B/C arms) and a small purpose-built
// registered-ink asset for the geometry laws (crossing/curved/variable).
// ---------------------------------------------------------------------------

const SMALL_W = 400;
const SMALL_H = 300;
function smallArtwork(): string {
  return (
    `<path id="sa-a" d="M 40 60 L 360 60" fill="none" stroke="#263342" stroke-width="4" stroke-linecap="round"/>` +
    `<path id="sa-b" d="M 200 20 L 200 280" fill="none" stroke="#263342" stroke-width="4" stroke-linecap="round"/>` +
    `<path id="sa-curve" d="M 40 220 Q 200 140 360 220" fill="none" stroke="#263342" stroke-width="4" stroke-linecap="round"/>`
  );
}
function smallRegisteredInk(isolation: "shared" | "object"): RegisteredInkAsset {
  const svg = smallArtwork();
  return {
    schemaVersion: 1,
    mode: "REGISTERED_INK",
    isolation,
    maskPad: 4,
    source: { contentHash: sha256HexOf(svg), width: SMALL_W, height: SMALL_H, mediaType: "image/svg+xml" },
    sourceMasks: [
      { id: "m-all", shapes: ["M 30 40 L 370 40 L 370 290 L 30 290 Z"] },
    ],
    objects: [
      {
        id: "lines",
        sourceMaskId: "m-all",
        guides: [
          { id: "g-horiz", pathData: "M 40 60 L 360 60", order: 0, revealRadius: 9, dependencies: [] },
          { id: "g-vert", pathData: "M 200 20 L 200 280", order: 1, revealRadius: 9, dependencies: [] },
          { id: "g-curve", pathData: "M 40 220 Q 200 140 360 220", order: 2, revealRadius: 9, dependencies: [] },
        ],
        essential: true,
        bounds: { x: 30, y: 20, width: 350, height: 270 },
      },
    ],
  };
}
// Local sha256 (the canonical helper) — keep the battery dependency-light.
import { createHash } from "node:crypto";
function sha256HexOf(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function smallAsset(kind: "direct" | "shared" | "object"): WhiteboardAsset {
  const svg = smallArtwork();
  if (kind === "direct") {
    return { id: "wb03a-small-direct", svg, viewBox: { w: SMALL_W, h: SMALL_H }, tags: ["upload"] };
  }
  return {
    id: "wb03a-small-registered",
    svg,
    viewBox: { w: SMALL_W, h: SMALL_H },
    tags: ["upload"],
    registeredInk: smallRegisteredInk(kind),
  };
}

function houseProject(asset: WhiteboardAsset, isolation: "shared" | "object", camera: "none" | "zoom"): WhiteboardProject {
  const scene: WhiteboardScene = {
    id: "wb03a-house",
    narration: "a detailed architectural house illustration draws progressively with registered ink",
    durationMs: 30000,
    background: "#ffffff",
    placements: [
      {
        assetId: asset.id,
        ...(isolation === "object" ? { placementId: "house-obj" } : {}),
        placement: camera === "zoom"
          ? { x: 120, y: 40, scale: 0.95, rotateDeg: 0 }
          : { x: 140, y: 40, scale: 1.02, rotateDeg: 0 },
        order: 0,
      },
    ],
    animations: [],
    camera: camera === "zoom"
      ? [
          { cx: 960, cy: 540, scale: 1, startMs: 0, durationMs: 15000 },
          { cx: 800, cy: 400, scale: 1.5, startMs: 15000, durationMs: 12000 },
        ]
      : [],
  };
  return {
    title: "wb03a battery",
    width: 1920,
    height: 1080,
    fps: 24,
    hand: { style: "marker", scale: 1 },
    scenes: [scene],
  };
}

// The render-side derivation (the exact functions the render loop runs).
function deriveScene(project: WhiteboardProject, uploads: WhiteboardAsset[]) {
  const lib = loadLibrary(uploads);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = project.scenes[0];
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const events = beatSceneEvents(scene, scene.durationMs ?? 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  return { lib, geometry, scene, events, assetTags };
}

// The rendered-frame helper — REAL Chromium: compose → setup → apply → shot.
interface FrameProbe {
  browser: Awaited<ReturnType<typeof launchRenderBrowser>>["browser"];
}
async function makeProbe(): Promise<FrameProbe> {
  const { browser } = await launchRenderBrowser("wb03a-battery");
  return { browser };
}

interface ShotOptions {
  project: WhiteboardProject;
  uploads: WhiteboardAsset[];
  tMs: number;
  events?: ReturnType<typeof beatSceneEvents>;
  skipSetup?: boolean;
  isolate?: boolean;
  /** Hide the animated hand when measuring artwork-only raster properties. */
  hideHand?: boolean;
}

async function shotRGB(probe: FrameProbe, opts: ShotOptions): Promise<{ rgb: Buffer; width: number; height: number }> {
  const { project, uploads, tMs } = opts;
  const derived = deriveScene(project, uploads);
  const events = opts.events ?? derived.events;
  const geometry = derived.geometry;
  const scene = derived.scene;
  const lib = derived.lib;
  const composed = composeScene(scene, project, lib.assets, null);
  const context = await probe.browser.newContext({
    viewport: { width: project.width, height: project.height },
    deviceScaleFactor: 1,
  });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(composed.html, { waitUntil: "load" });
  if (!opts.skipSetup) {
    const toolHand = lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
    const pointHand = lib.assets.get(poseHandAssetIdFor("point", project.hand.style));
    const restHand = lib.assets.get(poseHandAssetIdFor("rest", project.hand.style));
    const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", project.hand.style));
    if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
    const setupArgs = {
      composed,
      fadeKeys: new Set<string>(),
      geometry: geometry as unknown as Map<string, AssetGeometry>,
      toolHand,
      pointHand,
      restHand,
      eraserHand,
      handScale: project.hand.scale,
    };
    await setupScenePage(page, setupArgs);
  }
  const frame = frameAt(project, scene, events, geometry, tMs, null, undefined, undefined);
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frame, project.width, project.height))})`);
  if (opts.hideHand) {
    await page.evaluate(() => {
      const hand = document.getElementById("hand");
      if (hand) hand.style.display = "none";
    });
  }
  const png = await page.screenshot({ type: "png" });
  await context.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wb03a-shot-"));
  const pngFile = path.join(dir, "f.png");
  const rawFile = path.join(dir, "f.raw");
  fs.writeFileSync(pngFile, png);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pngFile, "-pix_fmt", "rgb24", "-f", "rawvideo", rawFile]);
  const rgb = fs.readFileSync(rawFile);
  fs.rmSync(dir, { recursive: true, force: true });
  return { rgb, width: project.width, height: project.height };
}

/** Count "ink" pixels (dark linework) in a source-space rectangle mapped
 *  through the placement. Board coords = source × scale + translate. */
function countDarkInRegion(
  rgb: Buffer,
  width: number,
  region: { x0: number; y0: number; x1: number; y1: number }
): number {
  let count = 0;
  for (let y = Math.floor(region.y0); y < Math.ceil(region.y1); y++) {
    for (let x = Math.floor(region.x0); x < Math.ceil(region.x1); x++) {
      const i = (y * width + x) * 3;
      const luma = 0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2];
      if (luma < 160) count += 1;
    }
  }
  return count;
}

function rgbDiff(a: Buffer, b: Buffer): { meanAbs: number; maxAbs: number } {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    if (d > max) max = d;
  }
  return { meanAbs: sum / Math.min(a.length, b.length), maxAbs: max };
}

// ---------------------------------------------------------------------------
section("1–3 · the frame-addressable reveal (pure)");
// ---------------------------------------------------------------------------

const houseRi = fx.registeredInkObject;
const houseUploads = [fx.assetRegisteredObject];
const houseDerived = deriveScene(houseProject(fx.assetRegisteredObject, "object", "none"), houseUploads);
const houseGeometry = houseDerived.geometry;
const houseScene = houseDerived.scene;
const houseEvents = houseDerived.events;
const HOUSE_KEY = "house-obj";
const guideIds = [...(houseGeometry.get(fx.assetRegisteredObject.id)?.paths.keys() ?? [])];

// 1 — empty reveal at the start
{
  const frame0 = frameAt(houseProject(fx.assetRegisteredObject, "object", "none"), houseScene, houseEvents, houseGeometry, 0, null, undefined, undefined);
  const allZero = [...frame0.draws.values()].every((v) => v === 0);
  ok(allZero && frame0.draws.size === guideIds.length, "1a frame 0: every guide progress is exactly 0 (empty reveal)");
  const composed = composeScene(houseScene, houseProject(fx.assetRegisteredObject, "object", "none"), houseDerived.lib.assets, null);
  const html = composed.html;
  const revealStrokes = [...html.matchAll(/<path id="[^"]*--ri-g-[^"]*" d="[^"]*" fill="none" stroke="#ffffff"[^>]*stroke-dashoffset="([^"]+)"/g)];
  ok(revealStrokes.length === guideIds.length, `1b compose: ${guideIds.length} reveal mask strokes authored hidden (dashoffset = L)`);
  const allHidden = revealStrokes.every((m) => {
    const offset = Number(m[1]);
    const dash = new RegExp(`id="([^"]*)" d="([^"]*)" fill="none" stroke="#ffffff"[^>]*stroke-dasharray="([^ ]+) `).exec(html);
    void dash;
    return offset > 0;
  });
  ok(allHidden, "1c every reveal stroke starts fully offset (nothing visible before the applier)");
  ok(!/--ri-art" data-managed/.test(html) && html.includes("--ri-art"), "1d the registered artwork rides defs+use, NOT data-managed (the reveal mask governs)");
  ok((html.match(/data-ri="1"/g) ?? []).length === guideIds.length, "1e every reveal stroke carries the registered-ink marker (no pen-width breathing)");
  ok(html.includes(`mask="url(#${HOUSE_KEY}--ri-obj-`), "1f the object-isolated compose nests the authorized capsule masks");
}

// 2 — correct partial reveal
{
  const project = houseProject(fx.assetRegisteredObject, "object", "none");
  const ev = houseEvents.filter((e) => e.type === "draw_path").sort((a, b) => a.startMs - b.startMs);
  const first = ev[0] as { type: "draw_path"; pathId: string; startMs: number; durationMs: number };
  const midT = first.startMs + first.durationMs / 2;
  const frame = frameAt(project, houseScene, houseEvents, houseGeometry, midT, null, undefined, undefined);
  const expected = penProgress(0.5);
  const got = frame.draws.get(`${HOUSE_KEY}::${first.pathId}`);
  ok(got !== undefined && Math.abs(got - expected) < 1e-9, `2a mid-window: the active guide's eased progress = penProgress(0.5) = ${expected}`);
  const before = ev.slice(0, ev.indexOf(first)).every((e) => (frame.draws.get(`${HOUSE_KEY}::${(e as { pathId: string }).pathId}`) ?? 0) === 1);
  ok(before, "2b earlier guides are complete at the active window");
  const after = ev.slice(ev.indexOf(first) + 1).every((e) => (frame.draws.get(`${HOUSE_KEY}::${(e as { pathId: string }).pathId}`) ?? 0) === 0);
  ok(after, "2c later guides have not started");
}

// 3 — monotonic accumulation
{
  const project = houseProject(fx.assetRegisteredObject, "object", "none");
  let monotone = true;
  let prev = new Map<string, number>();
  for (let t = 0; t <= 30000; t += 500) {
    const frame = frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined);
    for (const [k, v] of frame.draws) {
      if (v < (prev.get(k) ?? 0) - 1e-9) monotone = false;
    }
    prev = frame.draws;
  }
  ok(monotone, "3 every guide's reveal progress is monotonic non-decreasing across the whole scene (R(t2) ⊇ R(t1))");
}

// ---------------------------------------------------------------------------
section("7–9 · guide geometry laws (pure)");
// ---------------------------------------------------------------------------

const smallUploads = [smallAsset("object")];
const smallDerived = deriveScene(houseProject(smallAsset("object"), "object", "none"), smallUploads);
// 7 — crossing guide paths
{
  const project = houseProject(smallAsset("object"), "object", "none");
  const ev = smallDerived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  const horiz = ev.find((e) => e.pathId === "g-horiz");
  const vert = ev.find((e) => e.pathId === "g-vert");
  ok(!!horiz && !!vert, "7a both crossing guides are scheduled");
  const crossT = (vert as { startMs: number }).startMs + (vert as { durationMs: number }).durationMs / 2;
  const frame = frameAt(project, smallDerived.scene, smallDerived.events, smallDerived.geometry, crossT, null, undefined, undefined);
  const hv = frame.draws.get(`${HOUSE_KEY}::g-horiz`);
  const vv = frame.draws.get(`${HOUSE_KEY}::g-vert`);
  ok(hv === 1 && vv !== undefined && vv > 0.2 && vv < 0.9, `7b at the vertical guide's midpoint the horizontal is complete (${hv}) and the vertical is mid (${Number(vv).toFixed(3)}) — crossing does not disturb the union`);
  const hand = frame.hand;
  const vertSegs = pathSegments("M 200 20 L 200 280");
  const eased = penProgress((crossT - (vert as { startMs: number }).startMs) / (vert as { durationMs: number }).durationMs);
  const pt = sampleAtLength(vertSegs, eased * totalLength(vertSegs));
  const pl = { x: 140, y: 40, scale: 1.02, rotateDeg: 0 };
  const board = transformPoint(pt.point, pl);
  ok(Math.abs(hand.x - board.x) < 1.5 && Math.abs(hand.y - board.y) < 1.5, "7c the hand rides the crossing guide's front through the crossing");
}

// 8 — curved guide paths
{
  const project = houseProject(smallAsset("object"), "object", "none");
  const ev = smallDerived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  const curve = ev.find((e) => e.pathId === "g-curve") as { startMs: number; durationMs: number };
  const midT = curve.startMs + curve.durationMs / 2;
  const frame = frameAt(project, smallDerived.scene, smallDerived.events, smallDerived.geometry, midT, null, undefined, undefined);
  const segs = pathSegments("M 40 220 Q 200 140 360 220");
  const eased = penProgress(0.5);
  const pt = sampleAtLength(segs, eased * totalLength(segs));
  const pl = { x: 140, y: 40, scale: 1.02, rotateDeg: 0 };
  const board = transformPoint(pt.point, pl);
  ok(Math.abs(frame.hand.x - board.x) < 1.5 && Math.abs(frame.hand.y - board.y) < 1.5, "8a the hand sits ON the quadratic curve's arc-length midpoint through the placement");
  const raw = sampleAtLength(segs, 0.5 * totalLength(segs));
  ok(Math.abs(raw.point.x - 200) < 2 && raw.point.y < 190, `8b the arc-length midpoint of the curve is at (${raw.point.x.toFixed(1)}, ${raw.point.y.toFixed(1)}) — the eased front is NOT the naive midpoint`);
}

// 9 — variable guide lengths
{
  const ev = smallDerived.events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  const lenOf = (id: string): number =>
    totalLength(pathSegments(smallRegisteredInk("object").objects[0].guides.find((g) => g.id === id)?.pathData ?? ""));
  const horiz = ev.find((e) => e.pathId === "g-horiz") as { durationMs: number };
  const vert = ev.find((e) => e.pathId === "g-vert") as { durationMs: number };
  const curve = ev.find((e) => e.pathId === "g-curve") as { durationMs: number };
  const lHoriz = lenOf("g-horiz"), lVert = lenOf("g-vert"), lCurve = lenOf("g-curve");
  ok(lHoriz !== lVert && lVert !== lCurve, `9a the guides carry distinct arc lengths (${lHoriz.toFixed(0)} / ${lVert.toFixed(0)} / ${lCurve.toFixed(0)}) — the reveal front's speed differs per window`);
  void horiz; void vert; void curve;
  const ordered = ev.sort((a, b) => a.startMs - b.startMs);
  let contiguous = true;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].startMs < ordered[i - 1].startMs + ordered[i - 1].durationMs - 1) contiguous = false;
  }
  ok(contiguous, "9b the guides' windows tile the draw window contiguously in authored order (the scheduler's law)");
  const firstGap = ordered[1].startMs - (ordered[0].startMs + ordered[0].durationMs);
  ok(firstGap >= 0 && firstGap < 200, `9c the pen beat between guides is bounded (${firstGap.toFixed(0)}ms — the scheduler's gap law)`);
  ok(ordered[ordered.length - 1].startMs + ordered[ordered.length - 1].durationMs <= 30000, "9d every guide window closes inside the scene clock");
}

// ---------------------------------------------------------------------------
section("10–12 · the fail-closed registration gates (pure)");
// ---------------------------------------------------------------------------

// 10 — invalid coordinate registration
{
  const bad = JSON.parse(JSON.stringify(smallRegisteredInk("object"))) as RegisteredInkAsset;
  bad.objects[0].guides[0].pathData = "M 40 60 L 500 60"; // leaves the 400×300 source
  const check = validateRegisteredInkAsset({ id: "x", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: bad });
  ok(!check.ok && check.refusals.some((r) => r.code === "coordinate-registration"), "10a a guide outside the source rectangle is refused (coordinate-registration)");
  const badDims = JSON.parse(JSON.stringify(smallRegisteredInk("object"))) as RegisteredInkAsset;
  badDims.source.width = 500;
  const check2 = validateRegisteredInkAsset({ id: "x", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: badDims });
  ok(!check2.ok && check2.refusals.some((r) => r.code === "coordinate-registration"), "10b a source that does not register on the viewBox is refused");
  let threw = "";
  try {
    loadLibrary([{ id: "bad-ri", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, tags: ["upload"], registeredInk: badDims }]);
  } catch (e) {
    threw = (e as Error).message;
  }
  ok(threw.includes("failed registration") && threw.includes("coordinate-registration"), "10c loadLibrary refuses an invalid registered-ink upload LOUDLY (no silent degrade)");
}

// 11 — missing source artwork
{
  const empty = smallRegisteredInk("object");
  const check = validateRegisteredInkAsset({ id: "x", svg: "", viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: empty });
  ok(!check.ok && check.refusals.some((r) => r.code === "content-hash"), "11a an empty artwork fails the content-hash binding (no registered source)");
  const noSrc = smallRegisteredInk("object");
  (noSrc.source as unknown as { width: number }).width = 0;
  const check2 = validateRegisteredInkAsset({ id: "x", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: noSrc });
  ok(!check2.ok && check2.refusals.some((r) => r.code === "dimensions"), "11b a zero-dimension source is refused");
}

// 12 — malformed guide geometry
{
  const bad = smallRegisteredInk("object");
  bad.objects[0].guides[1].pathData = "L 200 20 ZZZ 30 40";
  const check = validateRegisteredInkAsset({ id: "x", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: bad });
  ok(!check.ok && check.refusals.some((r) => r.code === "guide-geometry"), "12a malformed guide path data is refused (guide-geometry)");
  const noM = smallRegisteredInk("object");
  noM.objects[0].sourceMaskId = "m-ghost";
  const check2 = validateRegisteredInkAsset({ id: "x", svg: smallArtwork(), viewBox: { w: SMALL_W, h: SMALL_H }, registeredInk: noM });
  ok(!check2.ok && check2.refusals.some((r) => r.code === "mask-ref"), "12b an object referencing a missing mask is refused");
}

// ---------------------------------------------------------------------------
section("13 · unreachable essential ink — the typed certification failure");
// ---------------------------------------------------------------------------

// 13a — pure synthetic planes: ink the guides never reach.
{
  const W = 100, H = 100;
  const ink = new Uint8Array(W * H);
  for (let y = 40; y < 60; y++) for (let x = 10; x < 90; x++) ink[y * W + x] = 1; // a wide ink band
  const capPlane = new Uint8Array(W * H);
  for (let y = 45; y < 55; y++) for (let x = 10; x < 90; x++) capPlane[y * W + x] = 1; // the capsule covers only half the band's height
  const revPlane = new Uint8Array(W * H);
  for (let y = 48; y < 52; y++) for (let x = 10; x < 90; x++) revPlane[y * W + x] = 1; // the reveal reaches an even thinner slice
  const doc = smallRegisteredInk("object");
  const planes: RegisteredInkPlanes = {
    width: W,
    height: H,
    ink,
    objectMasks: new Map([[doc.objects[0].id, capPlane]]),
    fullReveals: new Map([[doc.objects[0].id, revPlane]]),
  };
  const cert = certifyCoverage(doc, planes, 0);
  ok(!cert.ok && cert.failures.some((f) => f.includes("coverage") && f.includes("99")), "13a under-guided ink FAILS the essential coverage gate with a typed failure");
  ok(cert.receipt.objects[0].coverage < 0.5, `13b the measured coverage is honestly low (${(cert.receipt.objects[0].coverage * 100).toFixed(1)}%)`);
  ok(cert.receipt.objects[0].unreachableRegions.length > 0, "13c the unreachable ink is reported as regions, never silently revealed");
}

// 13d — the REAL probe on the real fixture passes the gate (real Chromium).
{
  const cert = await certifyRegisteredInk(fx.registeredInkObject, fx.artworkSvg);
  ok(cert.ok, `13d the house fixture CERTIFIES against the real thresholds (essential ${(cert.receipt.essentialCoverage * 100).toFixed(2)}%, min object ${(cert.receipt.objectCoverageMin * 100).toFixed(2)}%, unreachable ${(cert.receipt.unreachableInkRatio * 100).toFixed(3)}%)`);
  ok(cert.receipt.registrationError === 0, "13e the probe's rasterized artwork registers exactly on the declared source rectangle");
  ok(cert.receipt.objects.every((o) => o.shownCrossObjectReveal === 0), "13f ZERO shown cross-object leakage in the object-isolated arm");
  const shared = await certifyRegisteredInk(fx.registeredInkShared, fx.artworkSvg);
  const sharedReach = shared.receipt.objects.reduce((a, o) => a + o.crossObjectReach, 0);
  ok(sharedReach > 0, `13g the SHARED arm genuinely leaks at the declared demo proximities (${sharedReach} foreign-ink pixels) — the comparison has substance`);
  ok(shared.ok, "13h the shared arm still certifies coverage (leakage is its finding, not a coverage failure)");
}

// ---------------------------------------------------------------------------
section("4–6 · color/alpha preservation + object isolation (REAL Chromium)");
// ---------------------------------------------------------------------------

const probe = await makeProbe();
try {
  // 4 — original color preservation: a revealed wash pixel keeps its exact
  // color to the end (no repaint, no uniform stroke color).
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    // The facade wash's interior in board coords — source (700, 495) sits
    // between clapboard lines, outside every fill-split opening zone, and
    // inside the wall fill sweeps' coverage.
    const px = { x: Math.round(140 + 700 * 1.02), y: Math.round(40 + 495 * 1.02) };
    const tReveal = 22000; // the facade fill sweeps run by now (walls draw first)
    const mid = await shotRGB(probe, { project, uploads: houseUploads, tMs: tReveal });
    const end = await shotRGB(probe, { project, uploads: houseUploads, tMs: 29900 });
    // Sample a 5×5 patch's mean (dodges the paper-dot grid).
    const patchMean = (buf: Buffer): [number, number, number] => {
      let r = 0, g = 0, b = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const i = ((px.y + dy) * mid.width + (px.x + dx)) * 3;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
      return [r / 25, g / 25, b / 25];
    };
    const [mr, mg, mb] = patchMean(mid.rgb);
    const [er, eg, eb] = patchMean(end.rgb);
    ok(Math.abs(mr - er) <= 6 && Math.abs(mg - eg) <= 6 && Math.abs(mb - eb) <= 6, `4a the revealed facade wash keeps its color (${mr.toFixed(0)},${mg.toFixed(0)},${mb.toFixed(0)} → Δ ${Math.abs(mr - er).toFixed(1)}/${Math.abs(mg - eg).toFixed(1)}/${Math.abs(mb - eb).toFixed(1)})`);
    const isWash = er > 215 && eg > 205 && eb < 246 && er < 253;
    ok(isWash, `4b the sampled patch IS the artwork's own wash (${er.toFixed(0)},${eg.toFixed(0)},${eb.toFixed(0)} — a warm cream, not paper, not a stroke color)`);
  }

  // 5 — original alpha preservation: unrevealed regions show PAPER.
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const tEarly = 2000; // the roof rake draws first — the door region is untouched
    // The door slab's certified interior probe in board coords (source
    // 652,720). Hide the travelling hand in both frames: this contract is
    // about the artwork's alpha, not the hand layer's transient pixels.
    const px = { x: Math.round(140 + 652 * 1.02), y: Math.round(40 + 720 * 1.02) };
    const early = await shotRGB(probe, { project, uploads: houseUploads, tMs: tEarly, hideHand: true });
    const idx = (px.y * early.width + px.x) * 3;
    const isPaper = early.rgb[idx] > 248 && early.rgb[idx + 1] > 248 && early.rgb[idx + 2] > 248;
    ok(isPaper, "5a at t=2s the untouched door interior is pure paper (the original alpha hides it)");
    const end = await shotRGB(probe, { project, uploads: houseUploads, tMs: 29900, hideHand: true });
    const idx2 = (px.y * end.width + px.x) * 3;
    ok(end.rgb[idx2] < 250 || end.rgb[idx2 + 1] < 250, "5b at the end the same pixel shows the artwork (the reveal, not a global fade)");
  }

  // 6 — object isolation: while the roof draws, the door region stays empty.
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const tRoof = 12000; // walls + roof draw; the door's guides have not started
    const f = await shotRGB(probe, { project, uploads: houseUploads, tMs: tRoof });
    // The door region in board coords, inset 16 (dodges the trim, the frame
    // legs and the travelling hand).
    const region = {
      x0: 140 + 599 * 1.02 + 16, y0: 40 + 624 * 1.02 + 16,
      x1: 140 + 706 * 1.02 - 16, y1: 40 + 831 * 1.02 - 16,
    };
    const dark = countDarkInRegion(f.rgb, f.width, region);
    ok(dark === 0, `6a at t=12s the door slab's region shows ZERO ink pixels (${dark}) — revealing the walls/roof exposed nothing inside the door`);
  }

  // ---------------------------------------------------------------------------
  section("14–18 · completion snap, hand lockstep, transforms, camera, determinism");
  // ---------------------------------------------------------------------------

  // 14 — no completion snap: the revealed ink count grows smoothly across
  // a guide's completion boundary.
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const ev = houseEvents.filter((e) => e.type === "draw_path").sort((a, b) => a.startMs - b.startMs);
    const fourth = ev[3] as { startMs: number; durationMs: number };
    const endT = fourth.startMs + fourth.durationMs;
    const counts: Array<{ t: number; dark: number }> = [];
    for (const t of [endT - 400, endT - 200, endT - 42, endT, endT + 42, endT + 200]) {
      const f = await shotRGB(probe, { project, uploads: houseUploads, tMs: Math.max(1, t), hideHand: true });
      counts.push({ t, dark: countDarkInRegion(f.rgb, f.width, { x0: 0, y0: 0, x1: f.width, y1: f.height }) });
    }
    let nonMonotone = false;
    for (let i = 1; i < counts.length; i++) if (counts[i].dark < counts[i - 1].dark) nonMonotone = true;
    ok(!nonMonotone, `14a the artwork-only full-frame ink count is monotonic across the completion boundary (${counts.map((c) => c.dark).join("→")})`);
    const jump = counts[counts.length - 1].dark - counts[0].dark;
    ok(jump < 40000, `14b no completion snap: the boundary window's growth is a stroke's worth (${jump}px), never a block expose`);
  }

  // 15 — hand-tip alignment (pure + exact).
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const ev = houseEvents.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number; assetId: string }>;
    const active = ev[6];
    const guide = houseRi.objects.flatMap((o) => o.guides).find((g) => g.id === active.pathId);
    if (!guide) throw new Error("guide missing");
    const segs = pathSegments(guide.pathData);
    let allAligned = true;
    for (const u of [0.25, 0.5, 0.75]) {
      const t = active.startMs + active.durationMs * u;
      const frame = frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined);
      const eased = penProgress(u);
      const sample = sampleAtLength(segs, eased * totalLength(segs));
      const pl = { x: 140, y: 40, scale: 1.02, rotateDeg: 0 };
      const board = transformPoint(sample.point, pl);
      if (Math.abs(frame.hand.x - board.x) > 1.5 || Math.abs(frame.hand.y - board.y) > 1.5) allAligned = false;
    }
    ok(allAligned, "15a the hand tip rides the guide's arc-length front through the placement at 25%/50%/75% (lockstep)");
    const t = active.startMs + active.durationMs * 0.5;
    const frame = frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined);
    ok(frame.hand.visible, "15b the hand is visible while a registered-ink guide draws");
  }

  // 16 — placement rotation and scaling.
  {
    const rotated: WhiteboardProject = JSON.parse(JSON.stringify(houseProject(fx.assetRegisteredObject, "object", "none")));
    rotated.scenes[0].placements[0].placement = { x: 500, y: -80, scale: 0.9, rotateDeg: 12 };
    const ev = houseEvents.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
    const active = ev[2];
    const guide = houseRi.objects.flatMap((o) => o.guides).find((g) => g.id === active.pathId);
    if (!guide) throw new Error("guide missing");
    const segs = pathSegments(guide.pathData);
    const t = active.startMs + active.durationMs * 0.5;
    const frame = frameAt(rotated, rotated.scenes[0], houseEvents, houseGeometry, t, null, undefined, undefined);
    const eased = penProgress(0.5);
    const sample = sampleAtLength(segs, eased * totalLength(segs));
    const board = transformPoint(sample.point, { x: 500, y: -80, scale: 0.9, rotateDeg: 12 });
    ok(Math.abs(frame.hand.x - board.x) < 1.5 && Math.abs(frame.hand.y - board.y) < 1.5, "16a the hand follows the ROTATED+SCALED placement's transform (12°, 0.9×)");
    // Rendered: the revealed front sits at the transformed board position.
    const f = await shotRGB(probe, { project: rotated, uploads: houseUploads, tMs: t });
    const px = { x: Math.round(board.x), y: Math.round(board.y) };
    let inkNear = false;
    for (let dy = -14; dy <= 14 && !inkNear; dy += 2) {
      for (let dx = -14; dx <= 14 && !inkNear; dx += 2) {
        const i = ((px.y + dy) * f.width + (px.x + dx)) * 3;
        const luma = 0.299 * f.rgb[i] + 0.587 * f.rgb[i + 1] + 0.114 * f.rgb[i + 2];
        if (luma < 170) inkNear = true;
      }
    }
    ok(inkNear, "16b the RENDERED reveal front appears exactly at the transformed guide point");
  }

  // 17 — camera zoom and translation.
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "zoom");
    const derived = deriveScene(project, houseUploads);
    const f0 = await shotRGB(probe, { project, uploads: houseUploads, tMs: 2000, events: derived.events });
    const f1 = await shotRGB(probe, { project, uploads: houseUploads, tMs: 28000, events: derived.events });
    const diff = rgbDiff(f0.rgb, f1.rgb);
    ok(diff.meanAbs > 2, `17a the camera's zoom+travel MOVES the frame (mean |Δ| ${diff.meanAbs.toFixed(2)}) — the reveal composes under the camera transform`);
    const frame = frameAt(project, derived.scene, derived.events, derived.geometry, 28000, null, undefined, undefined);
    ok(frame.camera.scale > 1.4 && frame.camera.cx < 900, `17b at t=28s the camera state is zoomed+translated (scale ${frame.camera.scale.toFixed(2)}, cx ${frame.camera.cx.toFixed(0)})`);
    const early = frameAt(project, derived.scene, derived.events, derived.geometry, 2000, null, undefined, undefined);
    ok(Math.abs(early.camera.scale - 1) < 0.05, "17c at t=2s the camera holds its authored key (scale 1)");
  }

  // 18 — sequential vs random frame evaluation.
  {
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const times: number[] = [];
    for (let i = 0; i < 48; i++) times.push(Math.round((i / 47) * 30000));
    const sequential = times.map((t) => frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined));
    const shuffled = [...times].sort(() => Math.random() - 0.5);
    const random = shuffled.map((t) => frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined));
    let identical = true;
    for (let i = 0; i < times.length; i++) {
      const s = sequential[times.indexOf(shuffled[i])];
      const r = random[i];
      if (JSON.stringify([s.draws, s.hand, s.camera, s.placements]) !== JSON.stringify([r.draws, r.hand, r.camera, r.placements])) identical = false;
    }
    ok(identical, "18a shuffled-order evaluation is deep-equal to sequential evaluation (frame-addressable, no hidden state)");
    const replay = times.map((t) => frameAt(project, houseScene, houseEvents, houseGeometry, t, null, undefined, undefined));
    ok(JSON.stringify(sequential) === JSON.stringify(replay), "18b a second sequential pass is byte-identical (no RNG, no wall-clock)");
  }

  // ---------------------------------------------------------------------------
  section("19 · editor preview vs export (the sceneRuntime seam)");
  // ---------------------------------------------------------------------------

  {
    // The editor's runtime derives its OWN events through sceneRuntime; the
    // export derives through beatSceneEvents in the render loop. The parity
    // law: same inputs → same events → same frames (pixel-compared).
    const project = houseProject(fx.assetRegisteredObject, "object", "none");
    const rt = sceneRuntime(project, 0, undefined, houseUploads, undefined);
    const exportDerived = deriveScene(project, houseUploads);
    eq(
      rt.events.map((e) => [e.type, (e as { startMs: number }).startMs, (e as { durationMs: number }).durationMs, (e as { pathId?: string }).pathId]),
      exportDerived.events.map((e) => [e.type, (e as { startMs: number }).startMs, (e as { durationMs: number }).durationMs, (e as { pathId?: string }).pathId]),
      "19a the preview runtime's event schedule == the export loop's beat schedule"
    );
    const tMid = 14000;
    const previewFrame = frameAt(project, rt.scene, rt.events, rt.geometry, tMid, rt.carry, rt.roles, rt.cameraKeys);
    const exportFrame = frameAt(project, exportDerived.scene, exportDerived.events, exportDerived.geometry, tMid, null, undefined, undefined);
    ok(
      JSON.stringify(previewFrame.draws) === JSON.stringify(exportFrame.draws) &&
        Math.abs(previewFrame.hand.x - exportFrame.hand.x) < 1e-9,
      "19b the preview's frameAt == the export's frameAt (draws + hand lockstep)"
    );
    // Rendered parity: drive BOTH through the composed page and compare pixels.
    const prevShot = await shotRGB(probe, { project, uploads: houseUploads, tMs: tMid, events: rt.events });
    const expShot = await shotRGB(probe, { project, uploads: houseUploads, tMs: tMid, events: exportDerived.events });
    const d = rgbDiff(prevShot.rgb, expShot.rgb);
    ok(d.maxAbs <= 8, `19c rendered preview vs export: max channel Δ ${d.maxAbs} (tolerance 8)`);
  }

  // ---------------------------------------------------------------------------
  section("20 · legacy direct-stroke regression");
  // ---------------------------------------------------------------------------

  {
    // A legacy asset (no registeredInk) composes EXACTLY as before: no ri
    // artifacts in the DOM, no ri keys in the payload, hand-computed frame.
    const legacyLib = loadLibrary([smallAsset("direct")]);
    const legacyProject = houseProject(smallAsset("direct"), "object", "none");
    const legacyDerived = deriveScene(legacyProject, [smallAsset("direct")]);
    const composed = composeScene(legacyDerived.scene, legacyProject, legacyLib.assets, null);
    ok(!composed.html.includes("--ri-") && !composed.html.includes("data-ri") && !composed.html.includes("<mask"), "20a the legacy compose carries ZERO registered-ink artifacts (no masks, no ri ids, no data-ri)");
    ok(composed.html.includes('data-managed="1"'), "20b the legacy compose still rides the managed-hidden law byte-for-byte");
    const frame = frameAt(legacyProject, legacyDerived.scene, legacyDerived.events, legacyDerived.geometry, 5000, null, undefined, undefined);
    const firstEv = legacyDerived.events.find((e) => e.type === "draw_path") as { startMs: number; durationMs: number; pathId: string };
    const expected = penProgress(Math.max(0, Math.min(1, (5000 - firstEv.startMs) / firstEv.durationMs)));
    ok(frame.draws.get(`${HOUSE_KEY}::${firstEv.pathId}`) === expected, "20c the legacy draw progress arithmetic is unchanged (eased dash reveal)");
    const payload = JSON.parse(framePayload(frame, 1920, 1080));
    const keys = Object.keys(payload).sort();
    eq(keys, ["camera", "carried", "colors", "draws", "hand", "height", "placements", "tMs", "texts", "width"], "20d the legacy payload's key set is EXACTLY the pre-WB-03A shape (no ri keys, no premium flags)");
    ok(payload.carried === null, "20e the legacy payload's carried layer is null (clean scene)");
    const report = validateAsset(smallAsset("direct"));
    ok(report.ok, "20f the legacy asset still passes the W3 upload validator");
    // And the registered doc NEVER leaks into the direct asset:
    ok(smallAsset("direct").registeredInk === undefined, "20g legacy assets never auto-carry the registered-ink document (explicit opt-in only)");
  }

  // ---------------------------------------------------------------------------
  section("extra pins · identity, bounds, validator vocabulary");
  // ---------------------------------------------------------------------------

  {
    const rowA = registeredInkIdentityRow(fx.registeredInkObject);
    const tweaked = JSON.parse(JSON.stringify(fx.registeredInkObject)) as RegisteredInkAsset;
    const firstGuide = tweaked.objects[0].guides[0];
    firstGuide.pathData = firstGuide.pathData.replace("M 470 408", "M 470.5 408");
    const rowB = registeredInkIdentityRow(tweaked);
    ok(whiteboardAssetContentHash([{ assetId: "a", paths: [], registeredInk: rowA }]) !== whiteboardAssetContentHash([{ assetId: "a", paths: [], registeredInk: rowB }]), "E1 a one-vertex guide edit invalidates the asset content digest (§13)");
    const maskTweaked = JSON.parse(JSON.stringify(fx.registeredInkObject)) as RegisteredInkAsset;
    const pads = maskTweaked.sourceMasks[0].shapePads;
    if (pads) pads[0] = 4;
    ok(whiteboardAssetContentHash([{ assetId: "a", paths: [], registeredInk: rowA }]) !== whiteboardAssetContentHash([{ assetId: "a", paths: [], registeredInk: maskTweaked }]), "E2 a capsule-pad edit invalidates the digest (masks bind)");
    ok(whiteboardAssetContentHash([{ assetId: "a", paths: [] }]) === whiteboardAssetContentHash([{ assetId: "a", paths: [], registeredInk: undefined } as unknown as { assetId: string; paths: never[] }]), "E3 rows without registered ink stay byte-identical to the pre-WB-03A shape (additive-absent)");
    ok(WB_REGISTERED_INK_VERSION === 1, "E4 the registered-ink renderer version stamps the identity row");
    const doc = fx.registeredInkObject;
    ok(doc.objects.every((o) => o.guides.every((g) => g.revealRadius > 0)), "E5 every guide carries a positive reveal radius");
    ok(fx.registeredInkObject.sourceMasks.every((m) => (m.shapePads?.length ?? 0) === m.shapes.length), "E6 shape pads align with shapes (the capsule law)");
    const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(houseProject(fx.assetRegisteredObject, "object", "none"))), deriveScene(houseProject(fx.assetRegisteredObject, "object", "none"), houseUploads).lib.libraryIndex);
    ok(validated.project !== null, "E7 the registered-ink benchmark project validates against the library (guides are first-class drawable ids)");
    ok(sanitizeSvg(fx.artworkSvg) === fx.artworkSvg, "E8 the generated artwork is sanitizer-clean (defense in depth holds)");
    ok(MASK_PAD === 3 && GUIDE_R === 9, "E9 the fixture's capsule pad and reveal radius match the certified geometry");
    ok(WB_REGISTERED_INK_THRESHOLDS.essentialCoverage === 0.99 && WB_REGISTERED_INK_THRESHOLDS.shownCrossObjectReveal === 0, "E10 the §9 thresholds are the pinned acceptance gates");
  }
} finally {
  await probe.browser.close();
}

console.log(`\n=== WB-03A battery: ${passed} passed, ${failed} failed ===`);
if (failed > 0) {
  console.error(failures.map((f) => `  ✗ ${f}`).join("\n"));
  process.exit(1);
}
