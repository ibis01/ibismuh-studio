import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runProcess } from "../src/lib/ibismuh/proc";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";
import { matchStoryAsset, verifiedStoryVideo, storyVideoAllowedForPolicy, type StoryAssetRecord } from "../src/lib/ibismuh/story-asset-catalog";
import { storyVideoResponse } from "../src/lib/ibismuh/story-video-response";
import { renderStudioScenes, mixStudioAudio, finalizeStudioArtifact, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";

const library = { kind: "video", sourceKind: "stock", storageKey: "stock/bridge.mp4", contentHash: "a".repeat(64), durationMs: 2500, width: 320, height: 240, bytes: 10000, sourcePageUrl: "https://example.test/source", licenseLabel: "CC0-1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attributionRequired: false, attributionText: null, rightsStatus: "approved", verificationStatus: "pass", verificationJson: JSON.stringify({ audioStreams: 0 }), requestJson: JSON.stringify({ storyMutedVideo: true, faceStatus: "none" }) };
assert.equal(verifiedStoryVideo(library), true);
for (const patch of [{ verificationStatus: "fail" }, { rightsStatus: "rejected" }, { contentHash: "wrong" }, { verificationJson: '{"audioStreams":1}' }, { requestJson: "{}" }, { attributionRequired: true }, { durationMs: 0 }, { bytes: 70 * 1024 * 1024 }, { sourcePageUrl: null }, { storageKey: "stock/bridge.webm" }]) assert.equal(verifiedStoryVideo({ ...library, ...patch }), false, JSON.stringify(patch));
assert.equal(storyVideoAllowedForPolicy(library, true), true);
assert.equal(storyVideoAllowedForPolicy({ requestJson: '{"faceStatus":"prominent"}' }, true), false);
assert.equal(storyVideoAllowedForPolicy({ requestJson: '{"safetyFlags":["unsafe"]}' }, false), false);
const shot = directVisualStory([{ id: "s1", index: 0, narration: "A train crosses the bridge.", visualIntent: "Train crossing a bridge" }], { topic: "Bridge" }).shots[0];
const record: StoryAssetRecord = { id: "video", kind: "video", durationMs: 2500, mutedVideoVerified: true, checksum: library.contentHash, sourceUrl: library.sourcePageUrl, license: { spdx: "CC0-1.0", sourceUrl: library.licenseUrl, approved: true }, width: 320, height: 240, aspectRatio: 4 / 3, subject: ["bridge", "train"], action: ["crossing"], palette: [], safetyFlags: [], previewKey: library.storageKey, storageKey: library.storageKey, provenance: "stock", rightsStatus: "approved", faceStatus: "none" };
assert.equal(matchStoryAsset(shot, [record], { minimumDurationMs: 2000 }).status, "matched");
assert.equal(matchStoryAsset(shot, [record], { minimumDurationMs: 3000 }).status, "no-match");
assert.equal(matchStoryAsset(shot, [{ ...record, action: ["sleeping"] }]).status, "no-match", "stock motion must match action, not just generic subject");
assert.equal(matchStoryAsset(shot, [{ ...record, mutedVideoVerified: false }]).status, "no-match");
const range = storyVideoResponse(Uint8Array.from([0, 1, 2, 3]), "bytes=1-2");
assert.equal(range.status, 206); assert.equal(range.headers.get("content-range"), "bytes 1-2/4"); assert.equal(range.headers.get("cache-control"), "private, no-store"); assert.deepEqual(Array.from(new Uint8Array(await range.arrayBuffer())), [1, 2]);
assert.equal(storyVideoResponse(Uint8Array.from([0, 1]), "bytes=3-4").status, 416);
assert.equal(storyVideoResponse(Uint8Array.from([0, 1]), "bytes=0-1,1-2").status, 416);
console.log("✓ stock catalog rights, silence, source, action and duration gates; private seek ranges");

const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "kb04-stock-video-"));
try {
  const clip = path.join(scratch, "clip.mp4"); const audioClip = path.join(scratch, "audio-clip.mp4"); const still = path.join(scratch, "still.jpg");
  await runProcess("ffmpeg", ["-y", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=24:duration=2.5", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", clip], { timeoutMs: 60_000 });
  await runProcess("ffmpeg", ["-y", "-i", clip, "-f", "lavfi", "-i", "sine=frequency=400:duration=2.5", "-c:v", "copy", "-c:a", "aac", "-shortest", audioClip], { timeoutMs: 60_000 });
  await runProcess("ffmpeg", ["-y", "-i", clip, "-frames:v", "1", still], { timeoutMs: 60_000 });
  const scene = { sceneRef: "s1", durationMs: 1200, imagePath: null, videoPath: clip, camera: null };
  const ctx: ComposeContext = { jobId: "kb04-stock-regression", width: 1920, height: 1080, fps: 30, scenes: [scene, { sceneRef: "s2", durationMs: 800, imagePath: still, camera: null }], narrationPath: null, checkCancelled: async () => {}, onSceneDone: async () => {} };
  await renderStudioScenes(ctx, scratch, { width: 1920, height: 1080 }, 30);
  // The real compositor names each segment by index. Inspect from the output directory rather than simulating renderer behavior.
  const files = (await fs.readdir(scratch)).filter((name) => name.startsWith("seg-") && name.endsWith(".mp4")).sort();
  assert.equal(files.length, 2); assert.ok(files[0]);
  const probe = await runProcess("ffprobe", ["-v", "error", "-show_streams", "-of", "json", path.join(scratch, files[0])], { timeoutMs: 60_000 });
  const streams = JSON.parse(probe.stdout).streams;
  assert.equal(streams.length, 1); assert.equal(streams[0].codec_type, "video"); assert.equal(streams[0].width, 1920); assert.equal(streams[0].height, 1080); assert.equal(streams[0].r_frame_rate, "30/1"); assert.equal(Number(streams[0].nb_frames), 36);
  // The actual mixed clip/still output must retain each cue across a
  // decoder format reinitialization at the shot boundary (83-second pilot
  // caught missing captions after the first stock shot).
  const captions=[{text:"The railway clip moves.",startMs:0,endMs:1200},{text:"This is the still image.",startMs:1200,endMs:2000}];
  const audio=await mixStudioAudio(ctx,scratch,2000);
  const final=await finalizeStudioArtifact({...ctx,storyCaptions:captions},scratch,{width:1920,height:1080},30,2000,audio);
  const {renderStoryCaptionPng}=await import("../src/lib/ibismuh/story-caption-overlay");
  const sharp=(await import("sharp")).default;
  for(let i=0;i<2;i++){
    const raw=(await runProcess("ffmpeg",["-v","error","-ss",i===0?"0.6":"1.6","-i",final.finalPath,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"],{timeoutMs:30000})).stdoutBuf;
    const mask=await sharp(await renderStoryCaptionPng(captions[i].text,1920,1080)).ensureAlpha().raw().toBuffer();
    let glyph=0, found=0;
    for(let j=0;j<1920*1080;j++){const p=j*4,q=j*3;if(mask[p]>230&&mask[p+1]>230&&mask[p+2]>230&&mask[p+3]>200){glyph++;if(raw[q]>185&&raw[q+1]>185&&raw[q+2]>185)found++;}}
    assert.ok(glyph>100&&found/glyph>0.9,`scene ${i+1} decoded frame lost caption glyphs: ${found}/${glyph}`);
  }
  console.log("✓ both actual clip/still MP4 scenes preserve the intended decoded caption glyph mask");
  await assert.rejects(renderStudioScenes({ ...ctx, scenes: [{ ...scene, durationMs: 3000 }] }, scratch, { width: 1920, height: 1080 }, 30), /does not cover/);
  await assert.rejects(renderStudioScenes({ ...ctx, scenes: [{ ...scene, videoPath: audioClip }] }, scratch, { width: 1920, height: 1080 }, 30), /not a silent/);
  console.log("✓ actual mixed still/stock render: 1080p 30fps, exact 36 silent clip frames, clips too short or with an audio stream refused");
} finally { await fs.rm(scratch, { recursive: true, force: true }); }

// Migration-era guard: an unmanaged DB already shaped by db-push must not
// replay the delivery-mode ALTER, while the pre-column era must execute it.
const { BASELINE_SENTINELS, decideBaselinePrefix } = await import("./migrate-stage2.mjs");
const names = BASELINE_SENTINELS.map((s: { migration: string }) => s.migration);
assert.deepEqual(names, [...names].sort());
const captionIndex = names.indexOf("20261227170000_story_caption_mode");
assert.ok(captionIndex >= 0);
assert.equal(names[captionIndex + 1], "20261227183000_au01_studio_music");
const before = (table: string, column: string) => table === "WhiteboardWorkflow" && column === "stateVersion";
const previous = decideBaselinePrefix(BASELINE_SENTINELS, () => false, before, () => false);
assert.equal(previous.at(-1), "20261213150000_whiteboard_workflow_stabilization");
assert.ok(!previous.includes("20261227170000_story_caption_mode"));
const current = decideBaselinePrefix(BASELINE_SENTINELS, () => false, (table: string, column: string) =>
  (table === "RenderJob" && column === "captionMode") || before(table, column), () => false);
assert.equal(current.at(-1), "20261227170000_story_caption_mode");
console.log("✓ Story caption-era baseline prefix is pinned; previous schemas still deploy caption mode");

await assert.rejects(runProcess(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"], { timeoutMs: 10_000 }), /terminated by SIGTERM/);
console.log("✓ media subprocess terminated by signal is not successful completion");

// AU-01 retains both predecessor snapshots and baselines the new additive
// DDL only when its own newest column is observed.
assert.ok(!current.includes("20261227183000_au01_studio_music"));
const au01 = decideBaselinePrefix(BASELINE_SENTINELS, () => false, (table: string, column: string) =>
  (table === "MusicTrack" && column === "storageFingerprint") ||
  (table === "RenderJob" && ["captionMode", "musicMixJson", "musicMixFingerprint"].includes(column)) ||
  (table === "StudioProject" && column === "musicSelectionJson") || before(table, column), () => false);
assert.equal(au01.at(-1), "20261227183000_au01_studio_music");
assert.deepEqual(au01.slice(0,-1),current);
console.log("✓ AU-01 current schema baselines new additive migration; caption-era schema must deploy it");
