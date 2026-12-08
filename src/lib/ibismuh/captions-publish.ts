// Slice 3 (Phase One §4.3) — the captions track's independent life.
//
// Before this slice the caption publish lived inline in the whiteboard
// render's success path, was "record-keeping only" on failure, and left NO
// user-visible state: a missed SRT surfaced only as a 404 on the captions
// endpoint (or a ZIP quietly missing the file), and the only remedy was a
// full re-render. The one-source fix lives here:
//
//   - publishSceneCaptions — the ONE scene-level SRT publisher. The
//     render-time path and the retry path both ride it (never a forked
//     builder).
//   - captionRebuildEvidence — parses the DELIVERED evidence (the render
//     manifest's additive captionWindows + the row's scene captions) into
//     publisher inputs. The honesty law: NO evidence ⇒ null, and the
//     retry endpoint answers 409 instead of fabricating timings.
//
// The manifest windows ride the SAME additive pattern as expectedCuts
// (W1) / narrationAlignment (W1N): written only by the engine path that
// owns the delivered clock, tolerated absent on every older manifest.
// (This module is deliberately NOT the ASR smart-captions lane — that one
// lives in captions.ts and stays untouched.)

import fs from "node:fs";
import path from "node:path";

import { videoDir } from "./ai";
import { buildSrtFromSegments, parseScenes } from "./story";
import { buildCueSrt } from "./whiteboard/captions";
import type { Scene } from "./types";
import { putFromPath } from "./storage";

/** The delivered per-scene windows the caption cues are built from. */
export interface CaptionWindow {
  startSec: number;
  durationSec: number;
}

/** The manifest shape's additive slice — only what this module reads. */
interface ManifestWithCaptionWindows {
  captionWindows?: CaptionWindow[];
}

/** The E-contract sentence cues the manifest may carry (the additive
 *  slice's shape — only what this module reads). */
export interface ManifestCaptionCue {
  id: string;
  sceneId: string;
  text: string;
  startSec: number;
  durationSec: number;
}

/** Parse the rebuild evidence from the row: the manifest's additive
 *  captionWindows (the delivered clock) + the row's scene captions, and —
 *  when present — the E-contract sentence cues (the publisher prefers
 *  them: sentence-level cues beat the scene-level ladder). Returns null
 *  when the windows side is missing/empty — the caller answers 409 (no
 *  fabricated timings, ever). */
export function captionRebuildEvidence(
  manifestJson: string | null | undefined,
  scenesJson: string | null | undefined,
): { scenes: Scene[]; windows: CaptionWindow[]; cues?: ManifestCaptionCue[] } | null {
  if (!manifestJson || !scenesJson) return null;
  let windows: CaptionWindow[] | null = null;
  try {
    const parsed = JSON.parse(manifestJson) as ManifestWithCaptionWindows;
    if (
      Array.isArray(parsed.captionWindows) &&
      parsed.captionWindows.length > 0 &&
      parsed.captionWindows.every(
        (w) => typeof w?.startSec === "number" && typeof w?.durationSec === "number",
      )
    ) {
      windows = parsed.captionWindows;
    }
  } catch {
    return null; // corrupt manifest — no honest evidence
  }
  if (!windows) return null;
  const scenes = parseScenes(scenesJson);
  if (scenes.length === 0) return null;
  // E-contract — the sentence cues ride when the manifest carries a
  // well-formed list (tolerant: a malformed list degrades to the scene
  // ladder, never a failed rebuild).
  let cues: ManifestCaptionCue[] | undefined;
  try {
    const raw = (JSON.parse(manifestJson) as { captionCues?: unknown }).captionCues;
    if (
      Array.isArray(raw) &&
      raw.length > 0 &&
      raw.every(
        (c) =>
          typeof c?.id === "string" &&
          typeof c?.sceneId === "string" &&
          typeof c?.text === "string" &&
          typeof c?.startSec === "number" &&
          typeof c?.durationSec === "number",
      )
    ) {
      cues = raw as ManifestCaptionCue[];
    }
  } catch {
    cues = undefined;
  }
  return { scenes, windows, ...(cues ? { cues } : {}) };
}

/** The ONE caption publisher: build the SRT from the E-contract sentence
 *  cues when they are supplied (the sentence-level upgrade), else from the
 *  scene captions and the delivered windows (the honest floor). Write it
 *  into the video's storage folder and upload it under the SAME key the
 *  captions endpoint/export ZIP read. Throws on failure — the CALLER owns
 *  the state writes (ok/failed) around it. Returns the cue count for the
 *  receipt. */
export async function publishSceneCaptions(
  videoId: string,
  scenes: Scene[],
  windows: CaptionWindow[],
  cues?: ManifestCaptionCue[],
): Promise<{ cueCount: number; file: string }> {
  if (cues && cues.length > 0) {
    if (windows.length === 0) {
      throw new Error("no caption evidence — nothing to publish");
    }
    const srtCues = buildCueSrt(cues);
    if (!srtCues.trim()) {
      throw new Error("the caption builder produced an empty SRT");
    }
    const localPath = path.join(videoDir(videoId), "subtitles.srt");
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, srtCues);
    await putFromPath(`${videoId}/subtitles.srt`, localPath);
    const cueCount = srtCues.split(/\r?\n\r?\n/).filter((c) => c.trim().length > 0).length;
    return { cueCount, file: localPath };
  }
  if (windows.length === 0 || scenes.length === 0) {
    throw new Error("no caption evidence — nothing to publish");
  }
  // buildSrtFromSegments speaks the { start, duration } seconds shape —
  // the delivered windows are { startSec, durationSec } (the manifest's
  // additive contract); the mapping stays here, one seam.
  const srt = buildSrtFromSegments(
    scenes,
    windows.map((w) => ({ start: w.startSec, duration: w.durationSec })),
  );
  if (!srt.trim()) {
    throw new Error("the caption builder produced an empty SRT");
  }
  const localPath = path.join(videoDir(videoId), "subtitles.srt");
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, srt);
  await putFromPath(`${videoId}/subtitles.srt`, localPath);
  const cueCount = srt.split(/\r?\n\r?\n/).filter((c) => c.trim().length > 0).length;
  return { cueCount, file: localPath };
}
