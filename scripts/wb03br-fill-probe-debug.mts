#!/usr/bin/env node
// Debug the failing tip probe: render the fill-sweep probe frame with the
// raster hand, dump the crop around the tip + the scan-window luma stats.
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt, naturalStrokeProgress } from "../src/lib/ibismuh/whiteboard/timing";
import { strokeVelocityRoleOf } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import sharp from "sharp";

interface ProbeAsset {
  id: string;
  viewBox: { w: number; h: number };
  tags: string[];
  svg: string;
}
function probeAsset(): ProbeAsset {
  // mirror the battery's probe fixture: a few guides incl. a fill sweep
  return {
    id: "probe-asset",
    viewBox: { w: 800, h: 600 },
    tags: ["probe"],
    svg: `
      <path id="g-pa-straight" d="M 60 120 L 740 120" fill="none" stroke="#263342" stroke-width="2"/>
      <path id="g-pa-curve" d="M 80 220 Q 400 140 720 240" fill="none" stroke="#263342" stroke-width="2"/>
      <path id="g-fx0-0" d="M 90 340 L 700 340" fill="none" stroke="#263342" stroke-width="2"/>
      <path id="g-fx0-1" d="M 90 380 L 700 380" fill="none" stroke="#263342" stroke-width="2"/>
    `,
  };
}

async function main(): Promise<void> {
  const asset = probeAsset();
  const project = {
    title: "probe", width: 1920, height: 1080, fps: 24,
    hand: { style: "photo" as const, scale: 1.8, side: "right" as const },
    qualityProfile: "whiteboard-wb03b-performance-v1",
    scenes: [{
      id: "probe-scene", narration: "Probe the fill sweep.", durationMs: 12000, background: "#ffffff",
      placements: [{ assetId: asset.id, placementId: "p1", placement: { x: 300, y: 120, scale: 1.4, rotateDeg: 0 }, order: 0 }],
      animations: [], camera: [],
    }],
  };
  const lib = loadLibrary([asset]);
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (!validated.project) throw new Error(validated.errors.join(" · "));
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = validated.project.scenes[0];
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const events = beatSceneEvents(scene, scene.durationMs ?? 12000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(validated.project.qualityProfile));
  const derived = { scene, events, geometry, lib };
  const pen = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  console.log("pen events:", pen.map((e) => `${e.pathId}@${e.startMs}+${e.durationMs}`).join(" "));
  const fill = pen.find((e) => e.pathId === "g-fx0-0");
  if (!fill) throw new Error("no fill event");
  const tMs = fill.startMs + fill.durationMs * 0.6;
  console.log(`probing ${fill.pathId} at t=${tMs} (frac 0.6 of ${fill.durationMs}ms)`);
  const { browser } = await launchRenderBrowser("probe-fill");
  try {
    const composed = composeScene(derived.scene, validated.project, lib.assets, null);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(composed.html, { waitUntil: "load" });
    const toolHand = lib.assets.get(handAssetIdFor("photo", "right"));
    const pointHand = lib.assets.get(poseHandAssetIdFor("point", "photo"));
    const restHand = lib.assets.get(poseHandAssetIdFor("rest", "photo"));
    const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", "photo"));
    const laws = resolveQualityLaws(validated.project.qualityProfile);
    await setupScenePage(page, {
      composed, fadeKeys: new Set<string>(), geometry: geometry as unknown as Map<string, AssetGeometry>,
      toolHand, pointHand, restHand, eraserHand,
      handScale: 1.8, handTrembleScale: handTrembleScaleFor("photo"),
      ...(laws.pressureProfiles ? { roleRows: [...composed.pathAssetIds].map(([key]) => [key, "outline"] as [string, string]) } : {}),
    });
    const frame = frameAt(validated.project, derived.scene, derived.events, derived.geometry, tMs, null, undefined, undefined);
    const text = framePayload(frame, 1920, 1080);
    await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(JSON.stringify(JSON.parse(text)))})`);
    const png = await page.screenshot({ type: "png" });
    await context.close();
    const hand = frame.hand;
    console.log("hand:", JSON.stringify({ ...hand, x: Math.round(hand.x * 100) / 100, y: Math.round(hand.y * 100) / 100, angle: Math.round((hand.angle ?? 0) * 100) / 100 }));
    const segs = geometry.get(asset.id)?.paths.get("g-fx0-0");
    const drawn = segs ? naturalStrokeProgress(segs, 0.6, strokeVelocityRoleOf("g-fx0-0")) : 0;
    console.log("fill progress at frac 0.6:", drawn);
    await sharp(png).extract({ left: Math.max(0, Math.round(hand.x) - 200), top: Math.max(0, Math.round(hand.y) - 160), width: 420, height: 320 }).toFile("/home/z/my-project/work/hand-asset/fill-probe-crop.png");
  } finally {
    await browser.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
