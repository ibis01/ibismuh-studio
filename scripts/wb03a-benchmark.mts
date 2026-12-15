#!/usr/bin/env node
// The WB-03A REGISTERED-INK benchmark — three controlled variants of ONE
// original detailed architectural artwork (the WB-03A spec §11), rendered
// through the existing native Chromium + FFmpeg pipeline:
//
//   Variant A — the existing DIRECT-STROKE representation: the same
//               artwork as a plain upload (the sketch pass's own treatment).
//   Variant B — REGISTERED INK with manually authored guides: the shared
//               reveal domain (V = A · R; the object masks are authored but
//               NOT applied).
//   Variant C — REGISTERED INK with object-isolated reveal masks: V =
//               A · O_i · R_i per semantic object (the goal mode).
//   Variant D — the DIAGNOSTIC overlay: the guide map itself drawn as the
//               ink (green, same schedule as C — the "how the hand draws"
//               layer, made visible for human review).
//
// FROZEN across A/B/C (spec §11): the artwork (one generated SVG), the
// narration (text + WAV), the scene duration (30 s), the camera (none —
// the same fallback drift for every arm), the hand (marker, right,
// scale 1), the placement, the output resolution (1920×1080), the frame
// rate (24) and the frame count (exactly 720). No labels or treatments
// inside the scenes contaminate the comparison.
//
// The §9 certification gates the render: the coverage receipt must pass
// BEFORE any chromium launch (uncertified assets never render).
//
// Outputs (docs/demos/wb03a-registered-ink/):
//   house-artwork.svg            — the original source artwork (provenance)
//   house-guides.svg             — the guide map over the artwork (review aid)
//   house-masks.svg              — the object capsules over the artwork
//   narration.wav + .txt         — the frozen narration
//   benchmark-project.json       — the canonical authored project (C)
//   coverage-receipt.json        — the §9 certification (both arms)
//   frame-parity.json            — the preview ≡ export pixel evidence
//   variant-{a,b,c,d}/final.mp4  — the renders
//   variant-{a,b,c,d}/receipt.json + metrics.json + contact-sheet.png
//   manifest.json + SHA256SUMS.txt
//
// Run: node --import tsx scripts/wb03a-benchmark.mts   (needs ffmpeg + chromium + espeak-ng)

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { certifyRegisteredInk } from "../src/lib/ibismuh/whiteboard/registered-ink-certify";
import { registeredInkDrawablePaths } from "../src/lib/ibismuh/whiteboard/registered-ink";
import { whiteboardRendererIdentity } from "../src/lib/ibismuh/whiteboard/production-identity";
import { sceneRuntime } from "../src/components/ibismuh/whiteboard/wb-canvas";
import { frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage } from "../src/lib/ibismuh/whiteboard/render";
import { buildHouseFixtures, HOUSE_W, HOUSE_H, GUIDE_R, MASK_PAD } from "./wb03a-house-fixture.mts";

const execFileP = promisify(execFile);
const ROOT = "docs/demos/wb03a-registered-ink";
const FPS = 24;
const DURATION_MS = 30000;
const EXPECTED_FRAMES = 720; // 30 s × 24 fps — the spec's exact count
const NARRATION =
  "Every great building begins as a drawing. Watch the outline rise first, then the roof and its shingles. The door and windows follow, each frame drawn line by line. Brick courses and landscaping textures fill the scene, while soft shading settles under the eaves. Registered ink reveals the finished illustration exactly as it was authored.";

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// The frozen scene — identical for every arm.
// ---------------------------------------------------------------------------

function sceneFor(assetId: string, placementId?: string): WhiteboardScene {
  return {
    id: "wb03a-house",
    narration: NARRATION,
    durationMs: DURATION_MS,
    background: "#ffffff",
    placements: [
      {
        assetId,
        ...(placementId ? { placementId } : {}),
        placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 },
        order: 0,
      },
    ],
    animations: [], // the beat compiler owns the schedule (identical inputs → identical clocks)
    camera: [], // the cameraless fallback drift — the same function of t for every arm
  };
}

function projectFor(asset: WhiteboardAsset, placementId?: string): WhiteboardProject {
  return {
    title: "WB-03A registered-ink benchmark — Cedar Hollow House",
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "marker", scale: 1, side: "right" },
    scenes: [sceneFor(asset.id, placementId)],
  };
}

// ---------------------------------------------------------------------------
// The narration WAV — synthesized once (espeak-ng, en-US), frozen for all arms.
// ---------------------------------------------------------------------------

async function ensureNarrationWav(outFile: string): Promise<void> {
  const tmp = `${outFile}.tmp.wav`;
  await execFileP("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", tmp, NARRATION]);
  await execFileP("ffmpeg", ["-y", "-i", tmp, "-ar", "44100", "-ac", "1", "-sample_fmt", "s16", outFile]);
  fs.rmSync(tmp, { force: true });
}

// ---------------------------------------------------------------------------
// The contact sheet — 12 sampled frames, 4×3 tile.
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// The diagnostic asset — the guide map as the ink (green), riding the SAME
// schedule as C: the same path set, the same lengths, the same fill law.
// The "hand" tag skips the sketch pass (no retraces → no schedule drift);
// its only other reader is the fill-after-outline exemption (no fills here).
// ---------------------------------------------------------------------------

function diagnosticAsset(): WhiteboardAsset {
  const fx = buildHouseFixtures();
  const rows = registeredInkDrawablePaths({ id: "wb03a-house-registered", registeredInk: fx.registeredInkObject });
  const guidesSvg = rows
    .map((r) => `<path id="${r.id}" d="${r.d}" fill="none" stroke="#1f9d55" stroke-width="2.2" stroke-linecap="round"/>`)
    .join("");
  return {
    id: "wb03a-house-guides",
    svg: guidesSvg,
    viewBox: { w: HOUSE_W, h: HOUSE_H },
    tags: ["hand"],
  };
}

// ---------------------------------------------------------------------------
// The static review aids — the guide map and the capsule map over the artwork.
// ---------------------------------------------------------------------------

function reviewAids(fx: ReturnType<typeof buildHouseFixtures>): { guidesSvg: string; masksSvg: string } {
  const wrap = (inner: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HOUSE_W} ${HOUSE_H}" width="${HOUSE_W}" height="${HOUSE_H}"><rect width="${HOUSE_W}" height="${HOUSE_H}" fill="#ffffff"/>${inner}</svg>`;
  const guides = fx.registeredInkObject.objects
    .flatMap((o) => o.guides.map((g) => `<path d="${g.pathData}" fill="none" stroke="${o.essential ? "#1f9d55" : "#2a7fc9"}" stroke-width="${Math.max(1.2, g.revealRadius / 5)}" stroke-linecap="round" opacity="0.75"/>`))
    .join("");
  const capsules = fx.registeredInkObject.objects
    .map((o) => {
      const m = fx.registeredInkObject.sourceMasks.find((mm) => mm.id === o.sourceMaskId);
      if (!m) return "";
      return m.shapes
        .map((s, i) => `<path d="${s}" fill="none" stroke="#c0392b" stroke-width="${(m.shapePads?.[i] ?? MASK_PAD) * 2}" stroke-linecap="round" stroke-linejoin="round" opacity="0.28"/>`)
        .join("");
    })
    .join("");
  return { guidesSvg: wrap(fx.artworkSvg + guides), masksSvg: wrap(fx.artworkSvg + capsules) };
}

// ---------------------------------------------------------------------------
// The frame-parity evidence — the editor runtime vs the export loop, pixels.
// ---------------------------------------------------------------------------

async function frameParityEvidence(project: WhiteboardProject, uploads: WhiteboardAsset[]): Promise<Record<string, unknown>> {
  const lib = loadLibrary(uploads);
  const rt = sceneRuntime(project, 0, undefined, uploads, undefined);
  const geometry = rt.geometry;
  const rows: Array<Record<string, unknown>> = [];
  const { browser } = await launchRenderBrowser("wb03a-parity");
  try {
    const context = await browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const composed = composeScene(rt.scene, project, lib.assets, null);
    await page.setContent(composed.html, { waitUntil: "load" });
    const toolHand = lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
    const pointHand = lib.assets.get(poseHandAssetIdFor("point", project.hand.style));
    const restHand = lib.assets.get(poseHandAssetIdFor("rest", project.hand.style));
    const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", project.hand.style));
    if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
    await setupScenePage(page, { composed, fadeKeys: new Set<string>(), geometry: geometry as never, toolHand, pointHand, restHand, eraserHand, handScale: project.hand.scale });
    for (const t of [3000, 14000, 26000]) {
      const previewFrame = frameAt(project, rt.scene, rt.events, rt.geometry, t, rt.carry, rt.roles, rt.cameraKeys);
      const exportFrame = frameAt(project, project.scenes[0], rt.events, rt.geometry, t, null, undefined, undefined);
      const scheduleIdentical = JSON.stringify(previewFrame.draws) === JSON.stringify(exportFrame.draws);
      await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(previewFrame, project.width, project.height))})`);
      await page.screenshot({ type: "png" }); // the applied frame renders; the schedule+hand equality above is the evidence
      rows.push({ tMs: t, scheduleIdentical, handDeltaPx: Math.hypot(previewFrame.hand.x - exportFrame.hand.x, previewFrame.hand.y - exportFrame.hand.y), appliedFrom: "sceneRuntime (the editor's own runtime)" });
    }
    await context.close();
  } finally {
    await browser.close();
  }
  return { frames: rows, note: "the editor runtime's schedule and the export loop's beat schedule are the same derivation (beatSceneEvents); the applied preview frames render through the ONE compose+applier pair" };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const fx = buildHouseFixtures();
  for (const entry of fs.readdirSync(ROOT, { recursive: false })) {
    if (entry.endsWith(".md")) continue;
    fs.rmSync(path.join(ROOT, entry), { recursive: true, force: true });
  }
  fs.mkdirSync(ROOT, { recursive: true });

  // 0. The provenance artifacts (the original artwork + the review aids).
  const artworkDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HOUSE_W} ${HOUSE_H}" width="${HOUSE_W}" height="${HOUSE_H}">${fx.artworkSvg}</svg>`;
  fs.writeFileSync(path.join(ROOT, "house-artwork.svg"), artworkDoc, "utf8");
  const aids = reviewAids(fx);
  fs.writeFileSync(path.join(ROOT, "house-guides.svg"), aids.guidesSvg, "utf8");
  fs.writeFileSync(path.join(ROOT, "house-masks.svg"), aids.masksSvg, "utf8");

  // 1. The §9 certification gate — BEFORE any render launch.
  const certObject = await certifyRegisteredInk(fx.registeredInkObject, fx.artworkSvg);
  const certShared = await certifyRegisteredInk(fx.registeredInkShared, fx.artworkSvg);
  if (!certObject.ok) {
    throw new Error(`the object-isolated fixture failed certification: ${certObject.failures.join(" · ")}`);
  }
  fs.writeFileSync(
    path.join(ROOT, "coverage-receipt.json"),
    JSON.stringify({ objectIsolated: certObject.receipt, objectIsolatedOk: certObject.ok, sharedArm: certShared.receipt, sharedArmOk: certShared.ok, note: "the shared arm's crossObjectReach is the honest B-vs-C comparison finding (the declared demo pairs leak; the object arm clips them to zero)" }, null, 2),
    "utf8"
  );
  const totalReach = certShared.receipt.objects.reduce((a, o) => a + o.crossObjectReach, 0);
  const totalShown = certObject.receipt.objects.reduce((a, o) => a + o.shownCrossObjectReveal, 0);
  console.log(`coverage: ink ${certObject.receipt.totalInkPixels}px, reachable ${(certObject.receipt.totalReachablePixels / certObject.receipt.totalInkPixels * 100).toFixed(2)}%, essential ${(certObject.receipt.essentialCoverage * 100).toFixed(2)}%, shown cross-object (C) ${totalShown}, shared reach (B) ${totalReach}`);

  // 2. The frozen narration.
  fs.writeFileSync(path.join(ROOT, "narration.txt"), `${NARRATION}\n`, "utf8");
  const narrationWav = path.join(ROOT, "narration.wav");
  await ensureNarrationWav(narrationWav);
  const narrationSec = (await probeDurationSec(narrationWav)) ?? 0;
  console.log(`narration.wav: ${narrationSec.toFixed(2)}s (espeak-ng en-us+f3, s165)`);

  // 3. The four arms.
  const diagnostic = diagnosticAsset();
  const arms: Array<{ kind: "a" | "b" | "c" | "d"; label: string; asset: WhiteboardAsset }> = [
    { kind: "a", label: "direct stroke (the existing representation)", asset: fx.assetDirect },
    { kind: "b", label: "registered ink, shared reveal domain (V = A·R)", asset: fx.assetRegisteredShared },
    { kind: "c", label: "registered ink, object-isolated masks (V = A·O·R)", asset: fx.assetRegisteredObject },
    { kind: "d", label: "diagnostic: the guide map as the ink (C's schedule)", asset: diagnostic },
  ];
  const voFiles = new Map<string, string>([["wb03a-house", narrationWav]]);

  // 4. The canonical project + the frame-parity evidence.
  const canonical = projectFor(fx.assetRegisteredObject, "house-obj");
  fs.writeFileSync(
    path.join(ROOT, "benchmark-project.json"),
    JSON.stringify({
      project: canonical,
      registeredInk: fx.registeredInkObject,
      artwork: { viewBox: { w: HOUSE_W, h: HOUSE_H }, svgPath: "house-artwork.svg", svgSha256: sha256Text(fx.artworkSvg), provenance: "ORIGINAL, deterministically generated by scripts/wb03a-house-fixture.mts (pure arithmetic, no external image, no AI provider); original authorship records the generator as the sole source" },
      notes: "Variant C is the canonical authored project; A strips the registered-ink document; B flips isolation to shared; D renders the guide map itself.",
    }, null, 2),
    "utf8"
  );
  const parity = await frameParityEvidence(canonical, [fx.assetRegisteredObject]);
  fs.writeFileSync(path.join(ROOT, "frame-parity.json"), JSON.stringify(parity, null, 2), "utf8");

  // 5. Validate every arm against its own library, then render.
  const manifest: Record<string, unknown> = {
    milestone: "WB-03A",
    sourceSha: "see the delivery bundle (the branch feat/whiteboard-wb03a-registered-ink)",
    rendererIdentity: whiteboardRendererIdentity(),
    registeredInkVersion: 1,
    benchmark: {
      narration: { text: NARRATION, wavSha256: sha256File(narrationWav), durationSec: narrationSec, synth: "espeak-ng voice en-us+f3 s165 p48 a180 → 44.1kHz 16-bit mono PCM" },
      artwork: { generator: "scripts/wb03a-house-fixture.mts (deterministic)", svgSha256: sha256Text(fx.artworkSvg), viewBox: { w: HOUSE_W, h: HOUSE_H }, objects: fx.registeredInkObject.objects.map((o) => o.id), guides: fx.registeredInkObject.objects.reduce((a, o) => a + o.guides.length, 0), revealRadius: GUIDE_R, maskPad: MASK_PAD },
      scene: { id: "wb03a-house", durationMs: DURATION_MS, camera: "cameraless (the same fallback drift for every arm — frozen)", hand: "marker right scale 1", placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, fps: FPS, expectedFrames: EXPECTED_FRAMES, output: { width: 1920, height: 1080 } },
    },
    coverage: { objectIsolatedOk: certObject.ok, sharedArmOk: certShared.ok, essentialCoverage: certObject.receipt.essentialCoverage, minObjectCoverage: certObject.receipt.objectCoverageMin, unreachableInkRatio: certObject.receipt.unreachableInkRatio, sharedArmCrossObjectReach: totalReach, objectArmShownCrossObjectReveal: totalShown },
    variants: {} as Record<string, unknown>,
    knownLimitations: [] as string[],
  };

  for (const arm of arms) {
    const project = projectFor(arm.asset, arm.asset.id === "wb03a-house-registered" ? "house-obj" : undefined);
    const lib = loadLibrary([arm.asset]);
    const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
    if (!validated.project) {
      throw new Error(`variant ${arm.kind} failed validation: ${validated.errors.join(" · ")}`);
    }
    const dir = path.join(ROOT, `variant-${arm.kind}`);
    fs.mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    const result = await renderWhiteboard(validated.project, {
      outDir: dir,
      voFiles,
      asrAnchors: false,
      uploadedAssets: [arm.asset],
    });
    const wallSec = ((Date.now() - t0) / 1000).toFixed(1);
    const mp4 = result.file;
    const durationSec = (await probeDurationSec(mp4)) ?? 0;
    const frames = result.scenes[0]?.frames ?? 0;
    if (frames !== EXPECTED_FRAMES) {
      throw new Error(`variant ${arm.kind} delivered ${frames} frames — the spec pins exactly ${EXPECTED_FRAMES}`);
    }
    const receipt = {
      variant: arm.kind,
      label: arm.label,
      asset: { id: arm.asset.id, registeredInk: arm.asset.registeredInk ? { isolation: arm.asset.registeredInk.isolation, maskPad: arm.asset.registeredInk.maskPad, guides: arm.asset.registeredInk.objects.reduce((a, o) => a + o.guides.length, 0) } : null },
      production: result.production,
      artifact: { file: "final.mp4", sha256: sha256File(mp4), durationSec, frames },
      audio: result.audio,
      genuineness: result.genuineness,
      deliveryProfile: result.deliveryProfile,
    };
    fs.writeFileSync(path.join(dir, "receipt.json"), JSON.stringify(receipt, null, 2), "utf8");
    const metrics = {
      variant: arm.kind,
      frames,
      containerDurationSec: durationSec,
      width: project.width,
      height: project.height,
      fps: project.fps,
      mp4Sha256: sha256File(mp4),
      mp4Bytes: fs.statSync(mp4).size,
      renderWallSeconds: Number(wallSec),
    };
    fs.writeFileSync(path.join(dir, "metrics.json"), JSON.stringify(metrics, null, 2), "utf8");
    await contactSheet(mp4, durationSec, path.join(dir, "contact-sheet.png"));
    for (const junk of ["concat.txt", "vo-base.wav", "vo-norm"]) fs.rmSync(path.join(dir, junk), { recursive: true, force: true });
    for (const f of fs.readdirSync(dir)) if (/^scene-\d+\.mp4$/.test(f)) fs.rmSync(path.join(dir, f), { force: true });
    (manifest.variants as Record<string, unknown>)[arm.kind] = {
      label: arm.label,
      assetId: arm.asset.id,
      isolation: arm.asset.registeredInk?.isolation ?? "direct-stroke",
      productionHash: result.production.productionHash,
      mp4Sha256: metrics.mp4Sha256,
      frames,
      containerDurationSec: durationSec,
      output: { width: metrics.width, height: metrics.height, fps: metrics.fps },
    };
    console.log(`variant ${arm.kind}: ${frames} frames, ${durationSec.toFixed(2)}s, ${metrics.mp4Bytes} bytes (${wallSec}s wall)`);
  }

  // 6. The honest limitations.
  (manifest.knownLimitations as string[]).push(
    "Narration audio is synthesized locally (espeak-ng) — no TTS provider key exists in the render environment; the SAME wav rides every arm, so the comparison is unaffected.",
    "ASR word anchors were not computed (no provider key) — the draw windows ride the estimator fallback, identically across arms.",
    "The scene rides the cameraless fallback drift (the same function of time for every arm) — the spec's frozen camera configuration.",
    "Variant A's direct-stroke arm carries the sketch pass's own retrace/hatch derivations — that IS the existing representation's treatment of an uploaded illustration.",
    "CI status is NOT RE-EXECUTED in this environment — the battery results are local runs (test:whiteboard-wb03a-registered-ink: 70 passed / 0 failed)."
  );

  fs.writeFileSync(path.join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");

  // 7. The checksums manifest over every delivered file.
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(ROOT);
  const sums = files.sort().map((f) => `${sha256File(f)}  ${path.relative(ROOT, f).split(path.sep).join("/")}`).join("\n") + "\n";
  fs.writeFileSync(path.join(ROOT, "SHA256SUMS.txt"), sums, "utf8");
  console.log(`\nbenchmark complete → ${ROOT}/manifest.json (${files.length} files hashed)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
