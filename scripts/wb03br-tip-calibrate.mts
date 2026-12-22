#!/usr/bin/env node
/** WB-03B-R WP3 — the tip-anchor feedback calibration: render the
 *  nib-isolation frame (all ink suppressed, real Chromium), measure the
 *  rendered nib apex's offset from the plan tip, and correct the recorded
 *  nibPx in hand-raster-meta.json by the measured delta (in raster px).
 *  Run → regenerate the module → re-measure; converges in 1-2 passes. */
import fs from "node:fs";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import sharp from "sharp";

async function main(): Promise<void> {
  const fx = buildHouseFixtures();
  const meta = JSON.parse(fs.readFileSync("/home/z/my-project/work/hand-asset/hand-raster-meta.json", "utf8"));
  const D = meta.localUnitsPerFinalPx;
  const project = {
    title: "calibration", width: 1920, height: 1080, fps: 24,
    hand: { style: "photo" as const, scale: 1.8, side: "right" as const },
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
  const events = beatSceneEvents(scene, 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  const derived = { scene, events, geometry, lib };
  const pen = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  pen.sort((a, b) => a.startMs - b.startMs);
  const probes = [0.3, 0.55, 0.8].map((f) => {
    const e = pen[Math.floor(f * pen.length)];
    return e.startMs + e.durationMs * 0.5;
  });

  const { browser } = await launchRenderBrowser("wb03br-calibrate");
  try {
    const offsets: Array<{ x: number; y: number }> = [];
    for (const tMs of probes) {
      const composed = composeScene(derived.scene, project, lib.assets, null);
      const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      await context.route("**/*", (route) => route.abort());
      const page = await context.newPage();
      await page.setContent(composed.html, { waitUntil: "load" });
      const toolHand = lib.assets.get(handAssetIdFor("photo", "right"));
      const pointHand = lib.assets.get(poseHandAssetIdFor("point", "photo"));
      const restHand = lib.assets.get(poseHandAssetIdFor("rest", "photo"));
      const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", "photo"));
      const laws = resolveQualityLaws(project.qualityProfile);
      await setupScenePage(page, {
        composed, fadeKeys: new Set<string>(), geometry: geometry as unknown as Map<string, AssetGeometry>,
        toolHand, pointHand, restHand, eraserHand,
        handScale: 1.8, handTrembleScale: handTrembleScaleFor("photo"),
        ...(laws.pressureProfiles ? { roleRows: [...composed.pathAssetIds].map(([key]) => [key, "outline"] as [string, string]) } : {}),
      });
      const frame = frameAt(project, derived.scene, derived.events, derived.geometry, tMs, null, undefined, undefined);
      const payload = JSON.parse(framePayload(frame, 1920, 1080)) as { hand: { visible: boolean }; draws: [string, number][] };
      payload.draws = payload.draws.map(([k]) => [k, 0] as [string, number]);
      await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(JSON.stringify(payload))})`);
      const png = await page.screenshot({ type: "png" });
      await context.close();
      const hand = frame.hand;
      if (!hand.visible) throw new Error("hand hidden at the calibration probe");
      const cam = frame.camera;
      const tip = { x: (hand.x - cam.cx) * cam.scale + 960, y: (hand.y - cam.cy) * cam.scale + 540 };
      const rotDeg = (typeof hand.tiltDeg === "number" ? hand.tiltDeg : -32) + handTrembleScaleFor("photo") * 5 * Math.sin(tMs / 210.0);
      const dir = { x: Math.cos((rotDeg * Math.PI) / 180), y: Math.sin((rotDeg * Math.PI) / 180) };
      const rgb = await sharp(png).raw().toBuffer();
      const lumaAt = (x: number, y: number): number => {
        const i = (y * 1920 + x) * 3;
        return 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
      };
      let bestProj = Infinity;
      let ax = 0, ay = 0, aw = 0;
      for (let along = -14; along <= 24; along++) {
        for (let side = -14; side <= 14; side++) {
          const px = Math.round(tip.x + dir.x * along - dir.y * side);
          const py = Math.round(tip.y + dir.y * along + dir.x * side);
          if (px < 0 || py < 0 || px >= 1920 || py >= 1080) continue;
          const luma = lumaAt(px, py);
          if (luma < 110) {
            if (along < bestProj) { bestProj = along; ax = 0; ay = 0; aw = 0; }
            if (along <= bestProj + 1.5) {
              const w = Math.max(1, 220 - luma);
              ax += px * w; ay += py * w; aw += w;
            }
          }
        }
      }
      if (aw === 0) throw new Error("no nib pixels found at the probe");
      const gx = (ax / aw - tip.x) / 1; // screen px, camera scale 1
      const gy = (ay / aw - tip.y) / 1;
      offsets.push({ x: gx, y: gy });
      console.log(`t=${Math.round(tMs)}: rendered apex offset (${gx.toFixed(2)}, ${gy.toFixed(2)}) screen px`);
    }
    const mean = {
      x: offsets.reduce((a, o) => a + o.x, 0) / offsets.length,
      y: offsets.reduce((a, o) => a + o.y, 0) / offsets.length,
    };
    console.log(`mean offset: (${mean.x.toFixed(2)}, ${mean.y.toFixed(2)}) screen px = (${(mean.x / 1.8).toFixed(2)}, ${(mean.y / 1.8).toFixed(2)}) local = (${(mean.x / 1.8 / D).toFixed(2)}, ${(mean.y / 1.8 / D).toFixed(2)}) raster px`);
    // the correction: nibPx += offset/D (the apex rendered at +offset means
    // the true nib sits that far into the image from the recorded nib)
    meta.nibFinalPx = [
      meta.nibFinalPx[0] + mean.x / 1.8 / D,
      meta.nibFinalPx[1] + mean.y / 1.8 / D,
    ];
    fs.writeFileSync("/home/z/my-project/work/hand-asset/hand-raster-meta.json", JSON.stringify(meta, null, 2));
    console.log("meta corrected:", meta.nibFinalPx.map((v: number) => v.toFixed(2)));
  } finally {
    await browser.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
