// render-kernel/audio.ts — THE NEUTRAL VO-SLOT NORMALIZER (Slice A).
//
// normalizeVoSlot moved from whiteboard/render.ts: the graphics lane was
// importing its VO loudness normalization FROM the whiteboard package —
// shared execution substrate, not whiteboard semantics. The law is
// unchanged (measure → in-window pass-through → loudnorm slot), with one
// honesty fix: the render gate's ENGINE LABEL is now a parameter. The
// moved version labeled every consumer's VO-normalize gate "whiteboard"
// (a graphics render that failed this gate reported "the whiteboard
// renderer is STUCK" — a mislabeled incident). Whiteboard callers keep
// byte-identical labels via the default; the graphics lane passes its own.
//
// Server-only infrastructure: fs/path/proc/render-gates — no lane imports.
import fs from "node:fs";
import path from "node:path";

import {
  LUFS_PASS_WINDOW,
  measureLoudness,
  normalizationFilter,
  type NormalizationTargets,
} from "../audiomix";
import { withRenderGate } from "../render-gates";
import { runProcess } from "../proc";

/** Normalize one scene's narration slot to the delivery targets: a
 * measurement already inside the pass window rides through UNTOUCHED (no
 * pointless re-encode), anything else lands as a normalized PCM16 wav in
 * `normDir`. Deterministic per (file, targets). */
export async function normalizeVoSlot(
  srcPath: string,
  normDir: string,
  sceneId: string,
  /** F-contract — the profile's own targets (absent = the house window). */
  targets?: NormalizationTargets,
  passWindow: readonly [number, number] = LUFS_PASS_WINDOW,
  /** The render-gate engine label (the incident's honest owner). */
  engine: string = "whiteboard",
): Promise<string> {
  const measurement = await measureLoudness(srcPath);
  if (
    measurement &&
    measurement.integratedLUFS >= passWindow[0] &&
    measurement.integratedLUFS <= passWindow[1]
  ) {
    return srcPath;
  }
  fs.mkdirSync(normDir, { recursive: true });
  const outPath = path.join(normDir, `vo-${sceneId}-norm.wav`);
  // S165 — the VO normalize rides the encode gate (a wedged loudnorm pass
  // names the scene slot instead of hanging the pre-flight silently).
  await withRenderGate(
    { engine, gate: "encode", detail: `vo normalize ("${sceneId}")` },
    () =>
      runProcess(
        "ffmpeg",
        [
          "-y", "-v", "error",
          "-i", srcPath,
          "-af", normalizationFilter(measurement, targets),
          "-c:a", "pcm_s16le",
          outPath,
        ],
        { timeoutMs: 5 * 60 * 1000, label: `${engine}-vo-norm` },
      ),
  );
  return outPath;
}
