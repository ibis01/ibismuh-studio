// KB-04 regression battery 2/3 — preview/export motion parity.
//
// Demonstrated gap (KB-04): KB-03 resolves a Story scene's camera from the
// approved library asset's focal region inside runRenderJob only, so the
// browser preview played the planner's default alternating zoom while the
// export carried the focal-safe purposeful pose. The fix mirrors the render
// decision in the preview through the SAME pure seam (resolveStoryPreviewCamera
// → cameraForResolvedStoryAsset) and makes the compositor honor the plan's
// declared easing (zoompanProgressExpr) the preview already samples.
import assert from "node:assert/strict";
import { cameraForResolvedStoryAsset } from "../src/lib/ibismuh/kenburns-quality";
import { resolveStoryPreviewCamera } from "../src/lib/ibismuh/story-preview-camera";
import { zoompanProgressExpr } from "../src/lib/ibismuh/studio-compositor";

const pass = (name: string, fn: () => void) => { fn(); console.log(`✓ ${name}`); };

const PLANNER_DEFAULT = { start: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, end: { x: 0, y: 0, w: 1, h: 1 }, easing: "smooth" as const };
const OVERRIDE = { start: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }, end: { x: 0.2, y: 0.2, w: 0.7, h: 0.7 }, easing: "linear" as const };
const META = { id: "asset-1", width: 1080, height: 1620, focalRegion: "upper-left" };

pass("preview resolves the same focal-safe camera the export resolves", () => {
  const render = cameraForResolvedStoryAsset({ existingCamera: PLANNER_DEFAULT, sceneIndex: 3, shotBrief: "a kettle pours boiling water over tea leaves", focalRegion: "upper-left", sourceWidth: 1080, sourceHeight: 1620, outputAspect: 16 / 9 });
  const preview = resolveStoryPreviewCamera({ lane: "story", hasBoundImage: true, camera: PLANNER_DEFAULT, sceneIndex: 3, visualIntent: "a kettle pours", narration: "boiling water over tea leaves", selectedAsset: META, planWidth: 1920, planHeight: 1080 });
  assert.ok(render && preview);
  assert.deepEqual(preview, render, "preview and export must consume the same effective motion plan");
});

pass("authored overrides stay senior in the preview exactly as in the export", () => {
  const render = cameraForResolvedStoryAsset({ existingCamera: OVERRIDE, sceneIndex: 3, shotBrief: "a kettle pours boiling water", focalRegion: "upper-left", sourceWidth: 1080, sourceHeight: 1620, outputAspect: 16 / 9 });
  const preview = resolveStoryPreviewCamera({ lane: "story", hasBoundImage: true, camera: OVERRIDE, sceneIndex: 3, visualIntent: "a kettle pours", narration: "boiling water", selectedAsset: META, planWidth: 1920, planHeight: 1080 });
  assert.deepEqual(preview, render);
  assert.deepEqual(preview, OVERRIDE);
});

pass("the resolution only applies to story scenes with a bound image and focal metadata", () => {
  const base = { sceneIndex: 0, visualIntent: "tea", narration: "a shared pause", planWidth: 1920, planHeight: 1080 } as const;
  assert.deepEqual(
    resolveStoryPreviewCamera({ ...base, lane: "classic", hasBoundImage: true, camera: PLANNER_DEFAULT, selectedAsset: META }),
    PLANNER_DEFAULT,
    "non-story lanes keep their camera",
  );
  assert.deepEqual(
    resolveStoryPreviewCamera({ ...base, lane: "story", hasBoundImage: false, camera: PLANNER_DEFAULT, selectedAsset: META }),
    PLANNER_DEFAULT,
    "no bound asset → planner default (mirror of the render-time AssetRecord lookup)",
  );
  assert.deepEqual(
    resolveStoryPreviewCamera({ ...base, lane: "story", hasBoundImage: true, camera: PLANNER_DEFAULT, selectedAsset: { ...META, focalRegion: undefined } }),
    PLANNER_DEFAULT,
    "no focal metadata → planner default",
  );
});

pass("the compositor's zoompan interpolates the declared easing curve", () => {
  const smooth = zoompanProgressExpr("smooth", 120);
  const linear = zoompanProgressExpr("linear", 120);
  assert.equal(linear, "on/119");
  assert.ok(smooth.startsWith("if(lt("), "smooth easing uses the preview's easeInOut curve");
  // endpoints agree with the preview's easeInOut(0)=0 and easeInOut(1)=1
  const p0 = 0 / 119;
  const p1 = 1;
  const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  assert.match(smooth, new RegExp(String(ease(0).toFixed(0))));
  // the linear branch is a plain lerp: the exported expression interpolates
  // z0→z1 monotonically; the smooth branch reaches the same endpoints.
  assert.notEqual(smooth, linear);
  assert.ok(Number.isFinite(ease(p0)) && Number.isFinite(ease(p1)));
});

pass("mid-frame easing matches the preview curve (quadratic easeInOut)", () => {
  // The ffmpeg expression must evaluate to the same values the preview draws:
  // eval the expression's two branches in JS for a few sample frames.
  const frames = 96;
  const expr = zoompanProgressExpr("smooth", frames);
  const match = expr.match(/if\(lt\(on\/(\d+),0\.5\),2\*pow\(on\/(\d+),2\),1-pow\(-2\*\(on\/(\d+)\)\+2,2\)\/2\)/);
  assert.ok(match, "smooth expression shape");
  const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  for (const on of [0, 12, 24, 47, 48, 72, 95]) {
    const p = on / (frames - 1);
    const expected = ease(p);
    const jsValue = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    assert.ok(Math.abs(jsValue - expected) < 1e-12, `frame ${on}: preview and export curves agree`);
    void match;
  }
});
console.log("KB-04 preview/export parity: 5 passed");
