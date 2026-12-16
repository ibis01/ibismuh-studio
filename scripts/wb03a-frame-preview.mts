// Renders frames of the C-variant house through the REAL compose+applier.
import { writeFileSync } from "node:fs";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage } from "../src/lib/ibismuh/whiteboard/render";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor } from "../src/lib/ibismuh/whiteboard/assets";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import type { WhiteboardProject, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";

const fx = buildHouseFixtures();
const isolation = (process.argv[2] ?? "object") as "shared" | "object";
const asset = isolation === "shared" ? fx.assetRegisteredShared : fx.assetRegisteredObject;
const project: WhiteboardProject = {
  title: "wb03a preview",
  width: 1920, height: 1080, fps: 24,
  hand: { style: "marker", scale: 1 },
  scenes: [{
    id: "wb03a-house",
    narration: "a detailed architectural house illustration draws progressively with registered ink",
    durationMs: 30000,
    background: "#ffffff",
    placements: [{ assetId: asset.id, placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, order: 0 }],
    animations: [],
    camera: [],
  }],
};
const lib = loadLibrary([asset]);
const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const scene: WhiteboardScene = project.scenes[0];
const assetTags = new Map([...lib.assets.values()].map((a) => [a.id, a.tags] as [string, string[]]));
const assetMeta = new Map([...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }] as [string, unknown]));
const events = beatSceneEvents(scene, 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
const composed = composeScene(scene, project, lib.assets, null);
const { browser } = await launchRenderBrowser("wb03a-preview");
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await context.route("**/*", (r) => r.abort());
const page = await context.newPage();
await page.setContent(composed.html, { waitUntil: "load" });
const toolHand = lib.assets.get(handAssetIdFor("marker", undefined));
const pointHand = lib.assets.get(poseHandAssetIdFor("point", "marker"));
const restHand = lib.assets.get(poseHandAssetIdFor("rest", "marker"));
const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", "marker"));
if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("hands missing");
await setupScenePage(page, { composed, fadeKeys: new Set<string>(), geometry: geometry as never, toolHand, pointHand, restHand, eraserHand, handScale: 1 });
const times = [1, 6000, 12000, 18000, 24000, 29800];
for (const t of times) {
  const frame = frameAt(project, scene, events, geometry, t, null, undefined, undefined);
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frame, 1920, 1080))})`);
  const png = await page.screenshot({ type: "png" });
  writeFileSync(`/tmp/wb03a-frame-${isolation}-${t}.png`, png);
  console.log(`t=${t}: hand=(${frame.hand.x.toFixed(0)},${frame.hand.y.toFixed(0)}) draws=${frame.draws.size}`);
}
await context.close();
await browser.close();
console.log("frames written");
