#!/usr/bin/env node
/**
 * Slice 4 — the anchors parity battery (preview ≡ final at the spoken window).
 *
 *   node --import tsx scripts/test-whiteboard-anchors-parity.mts
 *
 * The whiteboard render always scheduled voiced scenes inside their SPOKEN
 * window (W4 slice 3's ladder); the editor's preview passed `undefined`
 * into beatSceneEvents/tracedSplitForScene — the drawing paced against the
 * narration differently than the delivered MP4 (the perceived desync).
 * The slice makes the preview consume the SAME anchors from the ONE
 * service both surfaces share. This battery pins:
 *
 *   1.  MAPPING LAW — voFilesFor: scene-<n> ids resolve to the standing
 *       scene-NN.wav paths; hand-authored ids ride the estimate (absent).
 *   2.  GATE — computeWhiteboardAnchors(asr=false) → an empty map (the
 *       estimator path, byte-identical; no ladder calls at all).
 *   3.  LADDER — a REAL wav (sound-silence-sound) through the silence-run
 *       rung yields non-null anchors: per-word spans, ordered, inside the
 *       scene clock.
 *   4.  PARITY LAW — for a voiced scene, beatSceneEvents WITH the anchors
 *       produces a DIFFERENT schedule than WITHOUT (the spoken window is
 *       real): the seam the preview now rides is not a no-op.
 *   5.  SIGNATURE — the memo signature changes when a wav's size changes
 *       (an honest recompute, never a stale serve).
 *   6.  SOURCE PINS — the canvas passes the anchors into BOTH schedule
 *       calls (no bare `undefined` remains), the render rides the ONE
 *       service, video-jobs imports the shared voFilesFor, the endpoint
 *       serves the service with an honest empty-map degradation, and the
 *       studio fetches + passes the anchors.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The db-bearing chain needs the datasource env (the captions battery's law).
if (!process.env.DATABASE_URL) {
  try {
    const envText = fs.readFileSync(".env", "utf8");
    const m = envText.match(/^DATABASE_URL=(.*)$/m);
    if (m) process.env.DATABASE_URL = m[1].trim().replace(/^["']|["']$/g, "");
  } catch { /* no .env — CI injects the URL itself */ }
}

import type { WordAnchors } from "../src/lib/ibismuh/whiteboard/timing";

const { voFilesFor, computeWhiteboardAnchors, whiteboardAnchorSignature } = await import(
  "../src/lib/ibismuh/whiteboard/anchors-service"
);
const { sceneVoiceAnchors } = await import("../src/lib/ibismuh/whiteboard/voice-anchors");
const { beatSceneEvents } = await import("../src/lib/ibismuh/whiteboard/beat-plan");
const { buildGeometry } = await import("../src/lib/ibismuh/whiteboard/timing");
const { loadLibrary } = await import("../src/lib/ibismuh/whiteboard/assets");
const { buildBenchmarkProject } = await import("../src/lib/ibismuh/whiteboard/benchmark-scenarios");
const { videoDir } = await import("../src/lib/ibismuh/ai");

const NARRATION =
  "The quick brown fox jumps over the lazy dog while the studio clock keeps every stroke honest and timed to the spoken word.";

/** A sound–silence–sound wav (two speech runs) via ffmpeg. */
async function makeRunsWav(outPath: string): Promise<void> {
  const { runProcess } = await import("../src/lib/ibismuh/proc");
  await runProcess(
    "ffmpeg",
    [
      "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-filter_complex", "[0:a]aformat=sample_rates=48000:channel_layouts=stereo[a0];[1:a]atrim=0:0.5[a1];[2:a]aformat=sample_rates=48000:channel_layouts=stereo[a2];[a0][a1][a2]concat=n=3:v=0:a=1",
      "-y", outPath,
    ],
    { timeoutMs: 30_000, label: "anchors-battery-wav" },
  );
}

const failures: string[] = [];
async function pin(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`  FAIL ${name}`);
    console.error(err);
  }
}

async function main() {
  console.log("Slice 4 — the anchors parity battery (preview ≡ final at the spoken window)\n");

  // 1 — the mapping law.
  await pin("mapping law: scene-<n> ids resolve to the standing scene-NN.wav paths", () => {
    const vid = `anchors-battery-${Date.now()}`;
    const dir = videoDir(vid);
    fs.mkdirSync(dir, { recursive: true });
    try {
      fs.writeFileSync(path.join(dir, "scene-01.wav"), "x");
      fs.writeFileSync(path.join(dir, "scene-02.wav"), "yy");
      const map = voFilesFor(
        [{ id: "scene-1" }, { id: "scene-2" }, { id: "hand-authored" }, { id: "scene-99999" }],
        vid,
      );
      assert.equal(map.size, 2, "only the scaffold ids with existing wavs resolve");
      assert.equal(map.get("scene-1"), path.join(dir, "scene-01.wav"));
      assert.equal(map.get("scene-2"), path.join(dir, "scene-02.wav"));
      assert.ok(!map.has("hand-authored"), "hand-authored ids ride the estimate (absent)");
      assert.ok(!map.has("scene-99999"), "out-of-range indices are refused");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  // 2 — the gate: asr=false is the estimator path, no ladder calls.
  await pin("gate: computeWhiteboardAnchors(asr=false) returns an empty map", async () => {
    const project = buildBenchmarkProject("16:9");
    const map = await computeWhiteboardAnchors(
      project,
      { voResolved: new Map(), voMsBySceneId: new Map(), sceneMs: project.scenes.map(() => 5000) },
      false,
    );
    assert.equal(map.size, 0, "the gate closes the whole ladder (byte-identical estimator)");
  });

  // 3 — the ladder's core with a REAL wav (the silence-run rung, no ASR).
  const tmpWav = path.join(os.tmpdir(), `anchors-battery-runs-${Date.now()}.wav`);
  let anchors: WordAnchors | null = null;
  await pin("ladder: a real sound-silence-sound wav yields per-word spoken spans", async () => {
    await makeRunsWav(tmpWav);
    anchors = await sceneVoiceAnchors({
      narration: NARRATION,
      voPath: tmpWav,
      voDurationSec: 2.5,
      sceneDurationMs: 6000,
      asr: false, // the silence-run rung — the paid ASR rung is never a battery's business
    });
    assert.ok(anchors, "the ladder must answer for a voiced scene");
    assert.ok(anchors.byWord.length > 0, "per-word spans must exist");
    for (let i = 1; i < anchors.byWord.length; i++) {
      assert.ok(
        anchors.byWord[i].index > anchors.byWord[i - 1].index,
        "the word indices must be ordered"
      );
    }
    for (const w of anchors.byWord) {
      assert.ok(w.startMs >= 0 && w.endMs <= 6000 && w.endMs > w.startMs, `span [${w.startMs},${w.endMs}] must sit inside the scene clock`);
    }
  });

  // 4 — the parity law: with the anchors, the schedule genuinely moves.
  await pin("parity law: beatSceneEvents WITH anchors schedules inside the spoken window", () => {
    if (!anchors) throw new Error("the ladder pin must have produced anchors");
    const project = buildBenchmarkProject("16:9");
    const scene = { ...project.scenes[0], narration: NARRATION };
    const lib = loadLibrary([]);
    const geometry = buildGeometry(
      [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
    );
    const assetTags = new Map<string, string[]>(
      [...lib.assets.values()].map((a) => [a.id, a.tags])
    );
    const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
      [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
    );
    const durationMs = 6000;
    const without = beatSceneEvents(scene, durationMs, geometry, assetTags, undefined, assetMeta);
    const withAnchors = beatSceneEvents(scene, durationMs, geometry, assetTags, anchors, assetMeta);
    const ser = (evs: ReturnType<typeof beatSceneEvents>) =>
      JSON.stringify(evs.map((e) => [e.assetId, e.kind, e.startMs, e.durationMs]));
    assert.notEqual(ser(withAnchors), ser(without), "the spoken window must move the schedule");
    // The anchors' envelope starts after zero (speech begins after the wav
    // opens) — with-anchors draw starts must be >= the nominal schedule's
    // earliest draw start (the spoken window can only delay the first stroke).
    const firstStart = (evs: ReturnType<typeof beatSceneEvents>) =>
      Math.min(...evs.filter((e) => e.kind === "draw").map((e) => e.startMs));
    assert.ok(
      firstStart(withAnchors) >= firstStart(without),
      `the spoken-window draw start (${firstStart(withAnchors)}) must not precede the nominal (${firstStart(without)})`
    );
  });

  // 5 — the signature: a changed wav size forces an honest recompute.
  await pin("signature: a changed wav size changes the memo signature", async () => {
    const vid = `anchors-battery-sig-${Date.now()}`;
    const dir = videoDir(vid);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const project = buildBenchmarkProject("16:9");
      const sc0 = { ...project.scenes[0], id: "scene-1", narration: NARRATION };
      const proj = { ...project, scenes: [sc0] };
      const wavPath = path.join(dir, "scene-01.wav");
      fs.writeFileSync(wavPath, "aaa");
      const sig1 = await whiteboardAnchorSignature(vid, proj);
      fs.writeFileSync(wavPath, "aaaa"); // the VO changed on disk
      const sig2 = await whiteboardAnchorSignature(vid, proj);
      assert.notEqual(sig1, sig2, "a regenerated VO must invalidate the memo");
      const sig3 = await whiteboardAnchorSignature(vid, proj);
      assert.equal(sig2, sig3, "an unchanged state must stay memo-stable");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  // 6 — the source pins: the seam cannot silently regress.
  await pin("source pins: the canvas consumes the anchors; the render rides the ONE service", async () => {
    const canvas = await fs.promises.readFile("src/components/ibismuh/whiteboard/wb-canvas.tsx", "utf8");
    // d961a04 (whiteboard-premium) appended the quality-laws argument to the
    // canvas's beat-plan call; the pin tracks the ANCHOR SEAM (the anchors
    // argument rides the call, in position) rather than the exact arity, so
    // trailing args may evolve but dropping/reordering anchorsForScene still
    // fails here. The CI red window (run #48115807290's check job) is the
    // receipt that this pin and the seam had drifted apart.
    assert.ok(
      canvas.includes("beatSceneEvents(scene, durationMs, geometry, assetTags, anchorsForScene, assetMeta"),
      "the preview's beat plan must consume the anchors"
    );
    assert.ok(
      canvas.includes("tracedSplitForScene(scene, geometry, assetTags, durationMs, anchorsForScene)"),
      "the preview's traced split must consume the anchors"
    );
    assert.ok(!canvas.includes("assetTags, undefined, assetMeta"), "the bare-undefined lie must be gone");
    assert.ok(canvas.includes("anchorsBySceneId?: Record<string, WordAnchors>"), "the canvas prop must exist");
    const render = await fs.promises.readFile("src/lib/ibismuh/whiteboard/render.ts", "utf8");
    assert.ok(render.includes("computeWhiteboardAnchors("), "the render must ride the ONE service");
    assert.ok(!render.includes("await sceneVoiceAnchors({"), "the inline ladder copy must be gone");
    const vj = await fs.promises.readFile("src/lib/ibismuh/video-jobs.ts", "utf8");
    assert.ok(vj.includes('from "./whiteboard/anchors-service"'), "video-jobs must import the shared voFilesFor");
    assert.ok(!vj.includes("function voFilesFor("), "no private voFilesFor copy may survive");
    const route = await fs.promises.readFile("src/app/api/videos/[id]/whiteboard/anchors/route.ts", "utf8");
    assert.ok(route.includes("resolveWhiteboardAnchorsForVideo"), "the endpoint must serve the service");
    const studio = await fs.promises.readFile("src/components/ibismuh/whiteboard/whiteboard-studio.tsx", "utf8");
    assert.ok(studio.includes("whiteboard/anchors"), "the studio must fetch the anchors");
    assert.ok(studio.includes("anchorsBySceneId={anchorsBySceneId}"), "the studio must pass the anchors down");
    const svc = await fs.promises.readFile("src/lib/ibismuh/whiteboard/anchors-service.ts", "utf8");
    assert.ok(svc.includes("export function voFilesFor"), "the service owns the mapping law");
    assert.ok(svc.includes("ANCHORS_CACHE_CAP = 8"), "the memo cap must stay small");
  });

  // cleanup
  try { fs.rmSync(tmpWav, { force: true }); } catch { /* already gone */ }

  console.log("");
  if (failures.length > 0) {
    console.error(`${failures.length} failed: ${failures.join(" | ")}`);
    process.exit(1);
  }
  console.log("ALL CHECKS PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
