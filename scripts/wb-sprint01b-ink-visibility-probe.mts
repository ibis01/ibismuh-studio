#!/usr/bin/env node
// WP4 (WB-SPRINT-01B) — the ink-visibility controlled probe (real Chromium).
// Renders the registered-ink house fixture at 1920×1080 on the CURRENT tree
// and measures the actual delivered pixels: dark-ink coverage, ink luma
// distribution, and the per-row ink thickness profile. Comparable 1:1 with
// the WB-INTEGRATION-03 four-arm benchmark frames (same fixture, same
// probe instants t=20s / t=28s).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

const OUT_DIR = process.argv[2] ?? "/tmp/inkprobe-current";

function pngToRgb(png: Buffer): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp4-png-"));
  const pngPath = path.join(tmp, "f.png");
  const rawPath = path.join(tmp, "f.raw");
  fs.writeFileSync(pngPath, png);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pngPath, "-f", "rawvideo", "-pix_fmt", "rgb24", rawPath]);
  const rgb = fs.readFileSync(rawPath);
  fs.rmSync(tmp, { recursive: true, force: true });
  return rgb;
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fx = buildHouseFixtures();
  const project = {
    title: "wp4 ink probe", width: 1920, height: 1080, fps: 24,
    hand: { style: "photo" as const, scale: 1.5, side: "right" as const },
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

  const { browser } = await launchRenderBrowser("wp4-ink");
  try {
    for (const tMs of [20000, 28000]) {
      const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      await context.route("**/*", (route) => route.abort());
      const page = await context.newPage();
      await page.setContent(composed.html, { waitUntil: "load" });
      const toolHand = lib.assets.get(handAssetIdFor("photo", "right"));
      const pointHand = lib.assets.get(poseHandAssetIdFor("point", "photo"));
      const restHand = lib.assets.get(poseHandAssetIdFor("rest", "photo"));
      const eraserHand = lib.assets.get(poseHandAssetIdFor("erase", "photo"));
      if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
      await setupScenePage(page, {
        composed,
        fadeKeys: new Set<string>(),
        geometry: geometry as unknown as Map<string, AssetGeometry>,
        toolHand, pointHand, restHand, eraserHand,
        handScale: project.hand.scale,
        handTrembleScale: handTrembleScaleFor("photo"),
      });
      const frame = frameAt(project, scene, events, geometry, tMs, null, undefined, undefined);
      // hand hidden — the ink-only measurement (the hand pixels would pollute)
      const payload = JSON.parse(framePayload(frame, project.width, project.height)) as { hand: { visible: boolean } };
      payload.hand.visible = false;
      await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(JSON.stringify(payload))})`);
      const png = await page.screenshot({ type: "png" });
      fs.writeFileSync(path.join(OUT_DIR, `ink-t${tMs}.png`), png);
      await context.close();

      // measure: dark coverage + per-row max ink run (thickness) on the RGB
      const rgb = pngToRgb(png);
      const w = 1920, h = 1080;
      let dark = 0;
      let mid = 0;
      const lumas: number[] = [];
      const total = w * h;
      for (let i = 0; i < rgb.length; i += 3) {
        const l = 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
        if (l < 128) { dark++; lumas.push(l); } else if (l < 200) mid++;
      }
      // ink thickness: for 400 sampled ink columns, the max consecutive dark run
      const runs: number[] = [];
      for (let s = 0; s < 400; s++) {
        const x = Math.floor((s + 0.5) / 400 * w);
        let best = 0, cur = 0;
        for (let y = 0; y < h; y++) {
          const i3 = (y * w + x) * 3;
          const l = 0.2126 * rgb[i3] + 0.7152 * rgb[i3 + 1] + 0.0722 * rgb[i3 + 2];
          if (l < 160) { cur++; if (cur > best) best = cur; } else cur = 0;
        }
        if (best > 0) runs.push(best);
      }
      runs.sort((a, b) => a - b);
      const medianRun = runs[Math.floor(runs.length / 2)] ?? 0;
      console.log(
        `t=${tMs}: dark ${((dark / total) * 100).toFixed(2)}% mid ${((mid / total) * 100).toFixed(2)}% ` +
        `ink-luma-mean ${(lumas.reduce((a, b) => a + b, 0) / Math.max(1, lumas.length)).toFixed(0)} ` +
        `vertical-ink-run median ${medianRun}px p90 ${runs[Math.floor(runs.length * 0.9)] ?? 0}px`
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
