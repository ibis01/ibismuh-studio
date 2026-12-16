#!/usr/bin/env node
// One-frame probe: the CURRENT (traced) hand's rendered bbox + pixel count,
// measured with the applier's own visible/hidden pair at a mid-stroke instant.
import { launchRenderBrowser, type RenderBrowserHandle } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import sharp from "sharp";

type ProbeDerived = { scene: WhiteboardScene; events: AnimationEvent[]; geometry: Map<string, AssetGeometry> };

async function renderFrame(
  browser: RenderBrowserHandle["browser"],
  project: WhiteboardProject,
  derived: ProbeDerived,
  lib: ReturnType<typeof loadLibrary>,
  tMs: number,
  hideHand: boolean,
): Promise<Buffer> {
  const composed = composeScene(derived.scene, project, lib.assets, null);
  const context = await browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(composed.html, { waitUntil: "load" });
  const toolHand = lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
  const pointHand = lib.assets.get(poseHandAssetIdFor("point", project.hand.style));
  const restHand = lib.assets.get(poseHandAssetIdFor("rest", project.hand.style));
  const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", project.hand.style));
  const laws = resolveQualityLaws(project.qualityProfile);
  await setupScenePage(page, {
    composed,
    fadeKeys: new Set<string>(),
    geometry: derived.geometry as unknown as Map<string, AssetGeometry>,
    toolHand, pointHand, restHand, eraserHand,
    handScale: project.hand.scale,
    handTrembleScale: handTrembleScaleFor(project.hand.style),
    ...(laws.pressureProfiles
      ? { roleRows: [...composed.pathAssetIds].map(([key]) => [key, "outline"] as [string, string]) }
      : {}),
  });
  const frame = frameAt(project, derived.scene, derived.events, derived.geometry, tMs, null, undefined, undefined);
  const text = framePayload(frame, project.width, project.height);
  const payload = JSON.parse(text) as { hand: { visible: boolean } };
  if (hideHand) payload.hand.visible = false;
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(JSON.stringify(payload))})`);
  const png = await page.screenshot({ type: "png" });
  await context.close();
  return png;
}

async function main(): Promise<void> {
  const fx = buildHouseFixtures();
  const project = {
    title: "probe", width: 1920, height: 1080, fps: 24,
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
  const events = beatSceneEvents(scene, scene.durationMs ?? 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  const derived = { scene, events, geometry };
  const { browser } = await launchRenderBrowser("probe");
  try {
    const t = 14191;
    const withHand = await renderFrame(browser, project, derived, lib, t, false);
    const withoutHand = await renderFrame(browser, project, derived, lib, t, true);
    const a = await sharp(withHand).raw().toBuffer();
    const b = await sharp(withoutHand).raw().toBuffer();
    let count = 0;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      if (d > 24) {
        count++;
        const px = (i / 3) % 1920;
        const py = Math.floor(i / 3 / 1920);
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
    }
    console.log(`current traced photo hand @ t=${t}: ${count} px (${((count / (1920 * 1080)) * 100).toFixed(1)}% of frame), bbox [${x0},${y0}]-[${x1},${y1}] = ${x1 - x0 + 1}x${y1 - y0 + 1}`);
    await sharp(withHand).extract({ left: Math.max(0, x0 - 40), top: Math.max(0, y0 - 40), width: Math.min(1920 - Math.max(0, x0 - 40), x1 - x0 + 81), height: Math.min(1080 - Math.max(0, y0 - 40), y1 - y0 + 81) }).toFile("/home/z/my-project/work/hand-asset/current-hand-probe.png");
  } finally {
    await browser.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
