/**
 * photo-hand-preview.mts — G3 VISUAL PREVIEW: render real frames of the
 * traced photoreal hand through the EXACT production seams (composeScene →
 * setupScenePage → frameAt → APPLY_FRAME_FN) and screenshot them.
 *
 * Output: /home/z/my-project/hand-assets/debug/render-*.jpg + a verdict.
 */
import fs from "node:fs";
import path from "node:path";

import { handTrembleScaleFor, loadLibrary, poseHandAssetIdFor } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage } from "../src/lib/ibismuh/whiteboard/render";
import { frameAt, buildGeometry, scheduleScene, sceneDurationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";

const OUT = "/home/z/my-project/hand-assets/debug";

const scaffolded = scaffoldWhiteboardProject({
  topic: "How a photo hand writes on the board",
  scenes: [
    { index: 1, title: "The photo hand", narration: "The photo hand writes the opening line and points at the idea." },
    { index: 2, title: "The glide", narration: "The hand glides across the board and erases the ink." },
  ],
});
const project = scaffolded;
const lib = loadLibrary();
const geometry = buildGeometry(
  [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
);

const toolId = project.hand.style === "photo" ? "hand-photo-marker" : "hand-marker";
console.log("hand style:", project.hand.style, "scale:", project.hand.scale, "tool asset:", toolId, "present:", lib.assets.has(toolId));

// The lint-clean guarded accessor — a missing hand asset is a hard error.
function hand(id: string): { svg: string; viewBox: { w: number; h: number } } {
  const a = lib.assets.get(id);
  if (!a) throw new Error(`hand asset missing from the library: ${id}`);
  return a;
}

async function main(): Promise<void> {
  const { browser } = await launchRenderBrowser("photo-hand-preview");
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();

  let shot = 0;
  for (const scene of project.scenes) {
    const durationMs = sceneDurationMs(scene, null, null);
    const events = scheduleScene(scene, durationMs, geometry);
    const composed = composeScene(scene, project, lib.assets);
    await page.setContent(composed.html, { waitUntil: "load" });
    await setupScenePage(page, {
      composed,
      fadeKeys: new Set<string>(),
      geometry,
      toolHand: hand(toolId),
      pointHand: hand(poseHandAssetIdFor("point", project.hand.style)),
      restHand: hand(poseHandAssetIdFor("rest", project.hand.style)),
      eraserHand: hand(poseHandAssetIdFor("erase", project.hand.style)),
      handScale: project.hand.scale,
      handTrembleScale: handTrembleScaleFor(project.hand.style),
    });
    const drawEvents = events.filter((e) => e.type === "draw_path");
    const probes = [
      Math.round(durationMs * 0.08),
      drawEvents.length ? Math.round(drawEvents[Math.floor(drawEvents.length / 3)].startMs + 300) : Math.round(durationMs * 0.3),
      drawEvents.length ? Math.round(drawEvents[Math.floor(drawEvents.length * 0.7)].startMs + 500) : Math.round(durationMs * 0.6),
      Math.round(durationMs * 0.94),
    ];
    for (const tMs of probes) {
      const frame = frameAt(project, scene, events, geometry, tMs);
      await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frame, project.width, project.height))})`);
      const buf = await page.screenshot({ type: "jpeg", quality: 82 });
      fs.mkdirSync(OUT, { recursive: true });
      const hand = frame.hand;
      fs.writeFileSync(path.join(OUT, `render-s${scene.index}-${++shot}-t${tMs}.jpg`), buf);
      console.log(`scene ${scene.index} t=${tMs}ms hand=${hand.visible ? hand.pose : "hidden"} scale=${(hand.scale || 0).toFixed(2)}`);
    }
  }
  await browser.close();
  console.log("PREVIEW RENDER DONE");
}

main().catch((e) => { console.error(e); process.exit(1); });
