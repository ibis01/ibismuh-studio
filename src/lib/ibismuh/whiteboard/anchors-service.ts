// Slice 4 (Phase One §4.4) — the ONE voice-anchors service: preview ≡ final
// at the spoken-window seam.
//
// The whiteboard beat plan schedules each scene's strokes inside the SPOKEN
// window when per-word voice anchors exist (W4 slice 3) — and the FINAL
// render always ran that ladder. The PREVIEW did not: wb-canvas passed
// `undefined` into beatSceneEvents/tracedSplitForScene, so a voiced scene
// drew on the nominal window in the editor but the spoken window in the
// delivered MP4 — the exact class of preview ≠ final drift the directive
// forbids (and the perceived narration-vs-drawing desync).
//
// The fix is one service, two consumers:
//
//   - computeWhiteboardAnchors — the ladder loop extracted VERBATIM from
//     renderWhiteboard (the render now calls it; behavior byte-identical).
//   - resolveWhiteboardAnchorsForVideo — the server-side resolution the
//     editor's preview consumes through the anchors endpoint: the SAME
//     voFilesFor mapping law (scene-<n> → sceneWavFile, moved here from
//     video-jobs.ts — the no-private-copies generalization), the SAME
//     duration probes, the SAME ladder. An in-memory cache keyed by a
//     content signature (project body + per-scene WAV size) keeps the
//     editor's refetches cheap WITHOUT ever serving stale anchors — any
//     narration/VO/duration change changes the signature and recomputes.
//
// Never stored on the row (the W4 law: anchors are inputs, never state) —
// the cache is a process-local memo, not a persistence.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { videoDir } from "../ai";
import { sceneWavFile } from "../story";
import { wavDurationSec } from "../wav";
import { estimateProjectFrames, type WordAnchors } from "./timing";
import { sceneVoiceAnchors } from "./voice-anchors";
import type { WhiteboardProject } from "./storyboard";

// ---------------------------------------------------------------------------
// The render-side computation (extracted verbatim from renderWhiteboard).
// ---------------------------------------------------------------------------

export interface WhiteboardAnchorInputs {
  /** sceneId → the normalized VO wav path (the render's voResolved). */
  voResolved: Map<string, string>;
  /** sceneId → the PROBED wav duration in ms (the render's voMsBySceneId). */
  voMsBySceneId: Map<string, number>;
  /** Per-scene clock (ms) — the SAME array estimateProjectFrames produced. */
  sceneMs: number[];
}

/** The W4 slice 3 ladder, one implementation: for every voiced scene, the
 *  captions lane's alignment becomes per-word spans the beat plan schedules
 *  inside. The ladder never throws — a scene that degrades just stays on
 *  the estimator. `asr` mirrors the render's asrAnchors flag (the top rung
 *  costs a paid ASR call; the estimator rung is free). */
export async function computeWhiteboardAnchors(
  project: WhiteboardProject,
  inputs: WhiteboardAnchorInputs,
  asr: boolean
): Promise<Map<string, WordAnchors>> {
  const anchorsBySceneId = new Map<string, WordAnchors>();
  if (!asr) return anchorsBySceneId;
  for (const [si, scene] of project.scenes.entries()) {
    const voPath = inputs.voResolved.get(scene.id);
    const voMs = inputs.voMsBySceneId.get(scene.id);
    if (!voPath || !voMs) continue;
    try {
      const anchors = await sceneVoiceAnchors({
        narration: scene.narration,
        voPath,
        voDurationSec: voMs / 1000,
        sceneDurationMs: inputs.sceneMs[si],
        asr: true,
      });
      if (anchors) anchorsBySceneId.set(scene.id, anchors);
    } catch {
      // The ladder is contracted never to throw; this net is the honest
      // floor — a failed alignment degrades to the estimator, not a dead
      // render that already survived the frame-budget pre-flight.
    }
  }
  return anchorsBySceneId;
}

// ---------------------------------------------------------------------------
// The editor-side resolution + the process-local memo.
// ---------------------------------------------------------------------------

/** Shared exact story index mapping. Unnamed/manual ids have no implied
 * narration source; never infer one from their position in the board. */
export function whiteboardSceneWavIndex(sceneId:string):number|null {
 const m=/^scene-(\d+)$/.exec(sceneId);
 if(!m)return null;
 const index=Number(m[1]);
 return Number.isInteger(index)&&index>=1&&index<=999?index:null;
}

/** voFilesFor — the ONE scene→WAV mapping law both engine lanes ride (moved
 *  verbatim from video-jobs.ts): the scaffold names scenes `scene-<index>`
 *  after the STORY scene index — the only mapping the WAV layout
 *  (sceneWavFile) supports; hand-authored scene ids ride the narration
 *  estimate (documented Phase A degradation). */
export function voFilesFor(
  scenes: readonly { id: string }[],
  videoId: string
): Map<string, string> {
  const voFiles = new Map<string, string>();
  for (const scene of scenes) {
    const index=whiteboardSceneWavIndex(scene.id);
    if(index===null)continue;
    const wav = path.join(videoDir(videoId), sceneWavFile(index));
    if (fs.existsSync(wav)) voFiles.set(scene.id, wav);
  }
  return voFiles;
}

const ANCHORS_CACHE_CAP = 8;
const anchorsCache = new Map<string, Record<string, WordAnchors>>();

/** The content signature the memo keys on: the project body (narrations,
 *  explicit durations, scene ids) + every standing scene WAV's byte size.
 *  ANY change — a narration edit, a regenerated VO, a scene added — changes
 *  the signature and forces an honest recompute. Cheap: one stat per wav. */
export async function whiteboardAnchorSignature(
  videoId: string,
  project: WhiteboardProject
): Promise<string> {
  const hash = createHash("sha256");
  hash.update(videoId);
  hash.update(JSON.stringify(project.scenes.map((s) => [s.id, s.narration, s.durationMs])));
  for (const [, wav] of voFilesFor(project.scenes, videoId)) {
    try {
      hash.update(String(fs.statSync(wav).size));
    } catch {
      hash.update("gone");
    }
  }
  return hash.digest("hex");
}

/** The editor's resolution: the SAME voFiles mapping, the SAME duration
 *  probes (wav header math — the doc route's voMs law), the SAME scene
 *  clock (estimateProjectFrames' explicit > VO-measured > estimate
 *  precedence), the SAME ladder. Served through the anchors endpoint so
 *  the preview consumes what the render consumes. Memoized per signature. */
export async function resolveWhiteboardAnchorsForVideo(
  videoId: string,
  project: WhiteboardProject,
  asr = true
): Promise<Record<string, WordAnchors>> {
  const signature = await whiteboardAnchorSignature(videoId, project);
  const hit = anchorsCache.get(signature);
  if (hit) return hit;

  const voFiles = voFilesFor(project.scenes, videoId);
  const voResolved = new Map<string, string>();
  const voMsBySceneId = new Map<string, number>();
  for (const [sceneId, wav] of voFiles) {
    let sec: number | null = null;
    try {
      sec = wavDurationSec(fs.readFileSync(wav));
    } catch {
      sec = null;
    }
    if (sec !== null && sec > 0) {
      voResolved.set(sceneId, wav);
      voMsBySceneId.set(sceneId, Math.round(sec * 1000));
    }
  }
  const { sceneMs } = estimateProjectFrames(project, voMsBySceneId);
  const anchors = await computeWhiteboardAnchors(
    project,
    { voResolved, voMsBySceneId, sceneMs },
    asr,
  );
  const plain: Record<string, WordAnchors> = {};
  for (const [sceneId, a] of anchors) plain[sceneId] = a;

  // A small LRU — the memo is a latency tool, never a persistence.
  anchorsCache.set(signature, plain);
  while (anchorsCache.size > ANCHORS_CACHE_CAP) {
    const oldest = anchorsCache.keys().next().value;
    if (oldest === undefined) break;
    anchorsCache.delete(oldest);
  }
  return plain;
}
