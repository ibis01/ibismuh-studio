import assert from "node:assert/strict";
import { cameraForResolvedStoryAsset, captionCueWindow, focalPoint, purposefulCameraPose, readableCaption, safeCropBounds } from "../src/lib/ibismuh/kenburns-quality";

const pass = (name: string, fn: () => void) => { fn(); console.log(`✓ ${name}`); };

pass("edge focal regions stay inside safe landscape crop bounds", () => {
  const crop = safeCropBounds(1920, 1080, 16 / 9, "right", 1.12);
  assert.ok(crop.x >= 0 && crop.x + crop.w <= 1);
  assert.ok(crop.y >= 0 && crop.y + crop.h <= 1);
  assert.ok(crop.x <= 0.72 && crop.x + crop.w >= 0.72);
});

pass("portrait input is safely covered for landscape output", () => {
  const crop = safeCropBounds(1080, 1920, 16 / 9, "upper-left", 1.05);
  assert.ok(crop.h < 0.4);
  assert.ok(crop.h <= 1);
  assert.ok(crop.x >= 0 && crop.y >= 0);
});

pass("director action selects a purposeful camera, not generic alternation", () => {
  const pose = purposefulCameraPose({ shotBrief: "A kettle pours boiling water over tea leaves", focalRegion: "left", index: 0 });
  assert.equal(pose.move, "pan-right");
  assert.notDeepEqual(pose.start, pose.end);
  assert.ok(Math.abs(pose.end.x - pose.start.x) <= 0.18);
});

pass("quiet closing shot can hold without a jump", () => {
  const pose = purposefulCameraPose({ shotBrief: "The prepared tea is shared in a quiet kitchen", focalRegion: "center" });
  assert.equal(pose.move, "hold");
  assert.deepEqual(pose.start, pose.end);
});

pass("resolved portrait asset uses focal-safe motion in the Story camera path", () => {
  const camera = cameraForResolvedStoryAsset({ existingCamera: { start: { x: 0, y: 0, w: 1, h: 1 }, end: { x: 0, y: 0, w: 1, h: 1 }, easing: "smooth" }, sceneIndex: 1, shotBrief: "a bridge tower rises above the river", focalRegion: "upper-right", sourceWidth: 900, sourceHeight: 1600, outputAspect: 16 / 9 });
  assert.ok(camera);
  assert.ok(camera.start.x >= 0 && camera.start.x + camera.start.w <= 1);
  assert.ok(camera.end.x >= 0 && camera.end.x + camera.end.w <= 1);
  assert.ok(camera.start.y >= 0 && camera.start.y + camera.start.h <= 1);
});

pass("non-default authored camera override remains untouched after asset resolution", () => {
  const authored = { start: { x: 0.22, y: 0.08, w: 0.55, h: 0.7 }, end: { x: 0.12, y: 0.1, w: 0.5, h: 0.64 }, easing: "linear" as const };
  assert.deepEqual(cameraForResolvedStoryAsset({ existingCamera: authored, sceneIndex: 0, shotBrief: "pan across a bridge", focalRegion: "left", sourceWidth: 1600, sourceHeight: 900, outputAspect: 16 / 9 }), authored);
});

pass("caption layout never exceeds two readable lines", () => {
  const caption = readableCaption("Fresh water meets dry leaves as the kettle begins to pour the first fragrant stream.");
  assert.ok(caption.lines.length <= 2);
  assert.ok(caption.lines.every((line) => line.length <= 42));
});

pass("caption timings remain ordered and non-overlapping", () => {
  const first = captionCueWindow(0, 2, 2.1);
  const second = captionCueWindow(2.1, 4);
  assert.ok(first.endSec <= second.startSec);
  assert.ok(second.endSec > second.startSec);
});

assert.deepEqual(focalPoint("right"), { x: 0.72, y: 0.5 });
console.log("KB-03 Ken Burns quality: 8 passed, 0 failed");
