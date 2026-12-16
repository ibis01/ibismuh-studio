#!/usr/bin/env node
// WP3 (WB-SPRINT-01B) — the hand-scale evidence sweep (real Chromium).
//
// The prompt's law: "Do not blindly replace guide-distance 1.8 with 0.65
// without visual and quantitative evidence." This harness produces exactly
// that evidence: for each candidate scale it measures, with the WB-03B
// battery's own §7 method (identical arithmetic, same fixture, same probe
// schedule):
//
//   - hand footprint (hand pixels / frame area)  — gate ≤ 22%
//   - completed-artwork occlusion P95            — proposal ≤ 10%
//   - max occlusion outside approved passes      — gate ≤ 20%
//   - the hand's bbox height (the realism anchor — the photographic hand's
//     own size receipt: fist ~270px on 1080 at scale 1.8; the scribe genre
//     norm is 250-300px)
//
// plus a contact sheet per scale (the visual half of the evidence).
//
// Usage: node --import tsx scripts/wb-sprint01b-hand-scale-evidence.mts [--out DIR] [--scales 1.8,1.6,1.4,1.0,0.65]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/wb-sprint-01b/hand-scale-evidence";
})();
const SCALES = (() => {
  const i = process.argv.indexOf("--scales");
  return i > 0 && process.argv[i + 1]
    ? process.argv[i + 1].split(",").map(Number)
    : [1.8, 1.6, 1.4, 1.0, 0.65];
})();

type FrameHandState = { visible: boolean; x: number; y: number; tiltDeg?: number };

function pngToRgb(png: Buffer): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1b-png-"));
  const pngPath = path.join(tmp, "f.png");
  const rawPath = path.join(tmp, "f.raw");
  fs.writeFileSync(pngPath, png);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pngPath, "-f", "rawvideo", "-pix_fmt", "rgb24", rawPath]);
  const rgb = fs.readFileSync(rawPath);
  fs.rmSync(tmp, { recursive: true, force: true });
  return rgb;
}

interface ProbeLike {
  browser: Awaited<ReturnType<typeof launchRenderBrowser>>["browser"];
}

async function renderPayloadShot(
  probe: ProbeLike,
  project: { width: number; height: number },
  composed: ReturnType<typeof composeScene>,
  derived: {
    geometry: Map<string, AssetGeometry>;
    lib: ReturnType<typeof loadLibrary>;
  },
  handScale: number,
  payloadText: string,
): Promise<Buffer> {
  const context = await probe.browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(composed.html, { waitUntil: "load" });
  const toolHand = derived.lib.assets.get(handAssetIdFor("photo", "right"));
  const pointHand = derived.lib.assets.get(poseHandAssetIdFor("point", "photo"));
  const restHand = derived.lib.assets.get(poseHandAssetIdFor("rest", "photo"));
  const eraserHand = derived.lib.assets.get(poseHandAssetIdFor("erase", "photo"));
  if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
  await setupScenePage(page, {
    composed,
    fadeKeys: new Set<string>(),
    geometry: derived.geometry as unknown as Map<string, AssetGeometry>,
    toolHand,
    pointHand,
    restHand,
    eraserHand,
    handScale,
    handTrembleScale: handTrembleScaleFor("photo"),
  });
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(payloadText)})`);
  const png = await page.screenshot({ type: "png" });
  await context.close();
  return png;
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fx = buildHouseFixtures();
  const frameArea = 1920 * 1080;
  const approvedObjects = new Set(["brick", "shade"]);
  const { browser } = await launchRenderBrowser("wbs1b-hand-scale");
  const probe: ProbeLike = { browser };
  const receipt: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    method: "the WB-03B battery §7 arithmetic (with/without-hand diff, completed-ink luma<200, 12 draw-midpoint probes, approved = brick/shade)",
    fixture: "wb03a-house-fixture (the registered-ink house)",
    gates: { footprintMax: 0.22, occlusionP95Proposal: 0.1, occlusionMaxExcludingApproved: 0.2, fistGenreNormPx: [250, 300] },
    scales: {},
  };

  try {
    for (const scale of SCALES) {
      console.log(`\n=== scale ${scale} ===`);
      const project = {
        title: "wbs1b hand-scale evidence", width: 1920, height: 1080, fps: 24,
        hand: { style: "photo" as const, scale, side: "right" as const },
        qualityProfile: "whiteboard-wb03b-performance-v1",
        scenes: [{
          id: "wb03b-house", narration: "x", durationMs: 30000, background: "#ffffff",
          placements: [{ assetId: fx.assetRegisteredObject.id, placementId: "house-obj", placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, order: 0 }],
          animations: [], camera: [],
        }],
      };
      const lib = loadLibrary([fx.assetRegisteredObject]);
      const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
      const scene = project.scenes[0];
      const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
      const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
        [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
      );
      const events = beatSceneEvents(scene, scene.durationMs ?? 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
      const composed = composeScene(scene, project, lib.assets, null);
      const evts = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
      evts.sort((a, b) => a.startMs - b.startMs);
      const objectOf = (pathId: string): string | null => {
        const o = fx.registeredInkObject.objects.find((oo) => oo.guides.some((g) => g.id === pathId));
        return o ? o.id : null;
      };
      const activeEventAt = (tMs: number) => evts.find((x) => tMs >= x.startMs && tMs < x.startMs + x.durationMs) ?? null;
      const isApproved = (tMs: number): boolean => {
        const e = activeEventAt(tMs);
        const o = e ? objectOf(e.pathId) : null;
        return o !== null && approvedObjects.has(o);
      };

      // the finished-ink reference (hand hidden, all guides complete)
      const fullFrame = frameAt(project, scene, events, geometry, 29900, null, undefined, undefined);
      const fullPayload = JSON.parse(framePayload(fullFrame, project.width, project.height)) as { hand: { visible: boolean } };
      fullPayload.hand.visible = false;
      const fullRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(fullPayload)));
      let inkCount = 0;
      for (let i = 0; i < fullRgb.length; i += 3) {
        const l = 0.2126 * fullRgb[i] + 0.7152 * fullRgb[i + 1] + 0.0722 * fullRgb[i + 2];
        if (l < 200) inkCount++;
      }

      const probes = Array.from({ length: 12 }, (_, i) => {
        const e = evts[Math.floor(((i + 0.5) / 12) * evts.length)];
        return e.startMs + e.durationMs * 0.5;
      });
      const footprints: number[] = [];
      const occlusions: Array<{ v: number; approved: boolean; tMs: number }> = [];
      const handHeights: number[] = [];
      const sheetFrames: Buffer[] = [];
      for (let k = 0; k < probes.length; k++) {
        const tMs = probes[k];
        const frame = frameAt(project, scene, events, geometry, tMs, null, undefined, undefined);
        const withText = framePayload(frame, project.width, project.height);
        const withRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, withText));
        const withPayload = JSON.parse(withText) as { hand: FrameHandState; draws: [string, number][] };
        // hand suppressed
        const withoutPayload = JSON.parse(withText) as { hand: { visible: boolean } };
        withoutPayload.hand.visible = false;
        const withoutRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(withoutPayload)));
        // completed reference: hand hidden + active stroke suppressed
        const active = activeEventAt(tMs);
        const completedPayload = JSON.parse(withText) as { hand: { visible: boolean }; draws: [string, number][] };
        completedPayload.hand.visible = false;
        if (active) {
          const row = completedPayload.draws.find(([key]) => key === `house-obj::${active.pathId}`);
          if (row) row[1] = 0;
        }
        const completedRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(completedPayload)));

        let handPx = 0;
        let occludedInkPx = 0;
        let minY = 1e9, maxY = -1;
        for (let y = 0; y < project.height; y++) {
          for (let x = 0; x < project.width; x++) {
            const i3 = (y * project.width + x) * 3;
            const a = withRgb[i3] + withRgb[i3 + 1] + withRgb[i3 + 2];
            const b = withoutRgb[i3] + withoutRgb[i3 + 1] + withoutRgb[i3 + 2];
            if (Math.abs(a - b) > 24) {
              handPx++;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              const lc = 0.2126 * completedRgb[i3] + 0.7152 * completedRgb[i3 + 1] + 0.0722 * completedRgb[i3 + 2];
              if (lc < 200) occludedInkPx++;
            }
          }
        }
        footprints.push(handPx / frameArea);
        if (inkCount > 0) occlusions.push({ v: occludedInkPx / inkCount, approved: isApproved(tMs), tMs });
        if (maxY >= minY) handHeights.push(maxY - minY + 1);
        if (k === 2 || k === 5 || k === 8) sheetFrames.push(withRgb);
      }

      const sortedOcc = [...occlusions].map((o) => o.v).sort((a, b) => a - b);
      const p95Occ = sortedOcc[Math.min(sortedOcc.length - 1, Math.floor(sortedOcc.length * 0.95))];
      const unapproved = occlusions.filter((o) => !o.approved);
      const worstUnapproved = unapproved.length ? Math.max(...unapproved.map((o) => o.v)) : 0;
      const worstFootprint = Math.max(...footprints);
      handHeights.sort((a, b) => a - b);
      const medianHandHeight = handHeights[Math.floor(handHeights.length / 2)];

      // the contact sheet (3 frames side by side, half resolution)
      const sheetW = Math.floor(1920 / 2);
      const sheetH = Math.floor(1080 / 2);
      const sheet = sharp({ create: { width: sheetW * 3 + 8, height: sheetH, channels: 3, background: { r: 255, g: 255, b: 255 } } });
      const composites: sharp.OverlayOptions[] = [];
      for (let i = 0; i < sheetFrames.length; i++) {
        const buf = await sharp(sheetFrames[i], { raw: { width: 1920, height: 1080, channels: 3 } }).resize(sheetW, sheetH).png().toBuffer();
        composites.push({ input: buf, left: i * (sheetW + 4), top: 0 });
      }
      const sheetPath = path.join(OUT_DIR, `contact-sheet-scale-${scale}.png`);
      await sheet.composite(composites).png().toFile(sheetPath);

      const row = {
        scale,
        footprintWorst: worstFootprint,
        occlusionP95: p95Occ,
        occlusionMaxUnapproved: worstUnapproved,
        occlusionAll: occlusions.map((o) => ({ v: Math.round(o.v * 10000) / 10000, approved: o.approved })),
        handBboxHeightMedianPx: medianHandHeight,
        inkCount,
        contactSheet: path.basename(sheetPath),
      };
      (receipt.scales as Record<string, unknown>)[String(scale)] = row;
      console.log(`footprint worst ${(worstFootprint * 100).toFixed(1)}% (gate 22%) | occlusion P95 ${(p95Occ * 100).toFixed(1)}% (proposal 10%) | max unapproved ${(worstUnapproved * 100).toFixed(1)}% (gate 20%) | hand bbox median ${medianHandHeight}px`);
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(`\nreceipt: ${path.join(OUT_DIR, "receipt.json")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
