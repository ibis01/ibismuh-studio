// Audio mix engine — the single source of truth for how narration and music
// become one broadcast-normalized stereo track.
//
// Why this module exists (the -24.6 LUFS post-mortem):
//   The old finalizer only ran loudness normalization INSIDE the music
//   branch. A narration-only render (music off) shipped whatever the TTS
//   produced — measured live at -24.6 LUFS integrated, ~9 LU quieter than
//   the YouTube comfort zone. The fix is structural, not parametric:
//   EVERY final mix, with or without music, now flows through the same
//   measure-then-normalize contract implemented here.
//
// Pipeline contract (shared by the render finalizer, the mix-preview route
// and the QC gate):
//   1. Build the mix   — voice split, ducked bed (sidechaincompress), amix.
//   2. Measure it      — one loudnorm analysis pass (I / TP / LRA / thresh).
//   3. Normalize it    — LINEAR two-pass loudnorm to the delivery targets
//                        (dynamic single-pass only when measurement is
//                        impossible, e.g. fully silent input) + alimiter.
//
// Targets follow the delivery spec: stereo web video at ~-16 LUFS integrated
// with true peaks at or below -1 dBTP. Individual library tracks are ALSO
// anchored at -16 LUFS at ingest (music.ts), so the mix stage only trims the
// SUM, never fights per-track level drift.
//
// Pure functions (chain builders, parsers, static-run analysis) are exported
// for the offline unit suite; ffmpeg-touching helpers are thin wrappers.

import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { runProcess } from "./proc";

const _execFileAsync = promisify(execFile);

// ---------- delivery targets ----------

export const MIX_TARGETS = {
  /** Final integrated loudness (LUFS) — stereo web video. */
  integratedLUFS: -16,
  /** True-peak ceiling (dBTP) — leaves headroom for lossy encode overshoot. */
  truePeakDBTP: -1.0,
  /** Loudness-range gate for the normalization filter (LU). */
  lra: 11,
} as const;

/** QC pass window around the target — linear loudnorm lands well inside it. */
export const LUFS_PASS_WINDOW: readonly [number, number] = [-19.5, -13.0];
/** QC ceiling for loudness range — above this, volume feels inconsistent. */
export const LRA_WARN = 18;

// ---------- ducking ----------
// The ducking VOCABULARY (type + catalog + guards) lives in the leaf
// audiomix-duck.ts (Phase Six extraction): client-safe modules (the
// playbook adapters) import the vocabulary without pulling this engine's
// process surface in. ONE authority — this module re-exports it verbatim.

export {
  type DuckIntensity,
  DUCK_INTENSITIES,
  sanitizeDuckIntensity,
  isDuckIntensity,
} from "./audiomix-duck";

import { sanitizeDuckIntensity } from "./audiomix-duck";
import type { DuckIntensity } from "./audiomix-duck";

/**
 * sidechaincompress parameters per intensity. The sidechain is the VOICE:
 * when it crosses `threshold`, the bed is compressed by `ratio` with the
 * given attack/release envelope. `null` means ducking is disabled.
 */
export function duckParams(intensity: DuckIntensity): {
  threshold: number;
  ratio: number;
  attack: number;
  release: number;
} | null {
  switch (intensity) {
    case "off":
      return null;
    case "subtle":
      return { threshold: 0.06, ratio: 4, attack: 35, release: 650 };
    case "strong":
      return { threshold: 0.015, ratio: 14, attack: 15, release: 300 };
    case "standard":
    default:
      return { threshold: 0.03, ratio: 9, attack: 25, release: 450 };
  }
}

/**
 * The [music][sc] → [mduck] link for one intensity. "off" is a passthrough —
 * but the sidechain label is still CONSUMED (anullsink) so the caller's
 * asplit graph binds; an unconnected [sc] aborts the whole filter_complex.
 */
export function duckChain(intensity: DuckIntensity, musicLabel = "music", scLabel = "sc", outLabel = "mduck"): string {
  const p = duckParams(intensity);
  if (!p) return `[${scLabel}]anullsink;[${musicLabel}]anull[${outLabel}]`;
  return (
    `[${musicLabel}][${scLabel}]sidechaincompress=threshold=${p.threshold}:ratio=${p.ratio}:` +
    `attack=${p.attack}:release=${p.release}[${outLabel}]`
  );
}

// ---------- mix chain builders ----------
//
// Input contract (matches the finalizer's -i order):
//   input 0 — the stitched base MP4 (voice [+ SFX] on its audio track)
//   input 1 — the music source: library track file (looped) or lavfi drone

/** Split the base audio into the dry voice stem and the duck sidechain. */
export function voiceSplitChain(): string {
  return "[0:a]aformat=channel_layouts=stereo,asplit=2[voice][sc]";
}

/**
 * Library-track bed chain: trim to length, apply the user's gain + fades.
 * `fadeIn/fadeOut` must already be clamped to the video length by the caller.
 */
export function bedChain(o: {
  totalSec: number;
  gain: number;
  fadeInSec: number;
  fadeOutSec: number;
}): string {
  const fadeOutStart = Math.max(o.totalSec - o.fadeOutSec, 0);
  return (
    `[1:a]aformat=channel_layouts=stereo,atrim=duration=${o.totalSec.toFixed(3)},asetpts=N/SR/TB,` +
    `volume=${o.gain.toFixed(3)},afade=t=in:d=${Math.max(o.fadeInSec, 0).toFixed(2)},` +
    `afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${o.fadeOutSec.toFixed(2)}[music]`
  );
}

/** Synthesized-drone bed chain (render.ts inline niche drone fallback). */
export function droneBedChain(o: { totalSec: number; lowpassHz: number; fadeInSec: number; fadeOutSec: number }): string {
  const fadeOutStart = Math.max(o.totalSec - o.fadeOutSec, 0);
  return (
    `[1:a]aformat=channel_layouts=stereo,lowpass=f=${o.lowpassHz},afade=t=in:d=${o.fadeInSec.toFixed(2)},` +
    `afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${o.fadeOutSec.toFixed(2)}[music]`
  );
}

/** Voice + ducked bed → one stereo pre-normalization mix. */
export function mixTail(voiceWeight = 1, musicWeight = 1): string {
  return `[voice][mduck]amix=inputs=2:duration=first:normalize=0:weights='${voiceWeight} ${musicWeight}'[mix]`;
}

// ---------- per-scene music bed automation (Timeline Studio S2) ----------

/**
 * Per-scene music-bed level automation: a `volume` expression riding the
 * bed at factor[i] over segment i's window on the BLENDED timeline,
 * inserted between bedChain and duckChain (label [music] → [mvol]).
 *
 * Window rule — PRIORITY, not coverage: term i is active from segment i's
 * start to segment (i+1)'s start. Blended-timeline windows OVERLAP at each
 * seam (that's the blend), and simple gte/lt coverage would double-fire in
 * the overlap; priority windows give the seam to the incoming scene, which
 * is both gapless and single-valued. Past the last window the expression is
 * 0 — the bed is already trimmed to the video length, so nothing is lost.
 *
 * Returns null when the factors are uniform (a no-op volume filter would
 * cost a re-encode for nothing) or the input is malformed — callers skip
 * the chain entirely and keep the plain [music] label.
 */
export function musicLevelAutomation(
  segments: { start: number; duration: number }[],
  factors: number[]
): string | null {
  if (segments.length === 0 || factors.length !== segments.length) return null;
  const f = factors.map((x) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 8) : 1));
  if (f.every((x) => Math.abs(x - f[0]) < 0.001)) return null;
  const terms = segments.map((seg, i) => {
    const start = Math.max(0, seg.start);
    const next = segments[i + 1];
    const end = next
      ? Math.max(next.start, start + 0.05)
      : start + Math.max(seg.duration, 0.05);
    return `${f[i].toFixed(3)}*gte(t,${start.toFixed(3)})*lt(t,${end.toFixed(3)})`;
  });
  // eval=frame — the volume filter evaluates its expression ONCE at init by
  // default (t=0 → the first window's factor, frozen for the whole stream).
  // Per-frame eval is what makes the automation actually move with t.
  return `[music]volume='${terms.join("+")}':eval=frame[mvol]`;
}

// ---------- S167 — the transcript-driven duck automation lanes ----------
//
// The audit's borrow (Part 3.6 + the HyperFrames receipt, Part 2.4): the
// live sidechaincompress duck above reacts to the MIX; a transcript-driven
// render instead lays the duck down as a KEYFRAMED gain envelope — word /
// segment timestamps → automation (attack 0.15s / release 0.4s / duck 0.25,
// the measured HyperFrames numbers), rendered into the mix deterministically.
// These lanes are the deterministic form: PURE math (no ffmpeg, no clock),
// the envelope is a straight-line ramp per edge (attack down, hold at the
// depth, release up), and the chain compiles to ONE volume expression with
// eval=frame (the same per-frame-eval seam musicLevelAutomation proved).
// The legacy sidechain path is untouched — absent windows ⇒ no lane, the
// existing mix byte-for-byte.

/** The measured automation constants (the audit's Part 2.4 numbers). */
export const DUCK_AUTOMATION = {
  /** Seconds from window start to full depth — the attack ramp. */
  attackSec: 0.15,
  /** Seconds from window end back to unity — the release ramp. */
  releaseSec: 0.4,
  /** The held gain inside a window (0.25 ≈ −12 dB — the measured duck). */
  depth: 0.25,
} as const;

/** One transcript window the bed ducks under. startSec/endSec are seconds
 *  on the mix clock (the blended timeline's t). */
export interface DuckWindow {
  startSec: number;
  endSec: number;
}

/** The envelope gain at time t: unity outside every window, a straight
 *  attack ramp (1 → depth over attackSec) into a hold, then a straight
 *  release ramp (depth → 1 over releaseSec). Overlapping windows take the
 *  DEEPEST dip (a duck never duckles). A window shorter than the attack
 *  never reaches full depth — the two ramps cross where they cross. Pure,
 *  deterministic — the keyframe pins hold it. */
export function duckGainAt(
  windows: readonly DuckWindow[],
  t: number,
  opts: { attackSec?: number; releaseSec?: number; depth?: number } = {}
): number {
  const attack = Number.isFinite(opts.attackSec) && (opts.attackSec as number) > 0
    ? (opts.attackSec as number)
    : DUCK_AUTOMATION.attackSec;
  const release = Number.isFinite(opts.releaseSec) && (opts.releaseSec as number) > 0
    ? (opts.releaseSec as number)
    : DUCK_AUTOMATION.releaseSec;
  const depth = Number.isFinite(opts.depth) && (opts.depth as number) > 0
    ? (opts.depth as number)
    : DUCK_AUTOMATION.depth;
  let deepest = 0;
  for (const w of windows) {
    const start = Number(w?.startSec);
    const end = Number(w?.endSec);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    // The dip shape: rise over the attack, fall over the release — the
    // ramps cross for a too-short window (min of the two shapes).
    const rise = (t - start) / attack;
    const fall = (end + release - t) / release;
    const dip = Math.min(1, Math.max(0, rise), Math.max(0, Math.min(1, fall)));
    deepest = Math.max(deepest, dip);
  }
  return 1 - (1 - depth) * deepest;
}

/** The KEYFRAMED envelope: the envelope sampled at the mix fps — the
 *  automation lane's deliverable, the thing the pins read and a consumer
 *  can lay down as literal keyframes. Times ascend, gains in [depth, 1]. */
export function duckEnvelopeKeyframes(
  windows: readonly DuckWindow[],
  fps: number,
  opts: { attackSec?: number; releaseSec?: number; depth?: number; totalSec?: number } = {}
): { tSec: number; gain: number }[] {
  const rate = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const total = Number.isFinite(opts.totalSec) && (opts.totalSec as number) > 0
    ? (opts.totalSec as number)
    : windows.reduce((m, w) => Math.max(m, (w?.endSec ?? 0) + DUCK_AUTOMATION.releaseSec), 0);
  const frames = Math.max(0, Math.ceil(total * rate));
  const out: { tSec: number; gain: number }[] = [];
  for (let i = 0; i <= frames; i++) {
    const tSec = i / rate;
    out.push({ tSec, gain: duckGainAt(windows, tSec, opts) });
  }
  return out;
}

/**
 * The automation chain for one ducked bed: the KEYFRAMED envelope compiled
 * into a `volume` expression riding eval=frame — the same per-frame seam
 * musicLevelAutomation uses. The expression is 1 − (1−depth)·max(dips):
 * each window contributes min(clip((t−s)/attack,0,1), clip((e+release−t)/
 * release,0,1)) — the exact shape duckGainAt evaluates. Returns null when
 * the windows are malformed/absent (callers keep the plain [music] label —
 * the legacy duck path or no duck at all, byte-for-byte).
 */
export function duckAutomationChain(
  windows: readonly DuckWindow[],
  musicLabel = "music",
  outLabel = "mduck",
  opts: { attackSec?: number; releaseSec?: number; depth?: number } = {}
): string | null {
  const attack = Number.isFinite(opts.attackSec) && (opts.attackSec as number) > 0
    ? (opts.attackSec as number)
    : DUCK_AUTOMATION.attackSec;
  const release = Number.isFinite(opts.releaseSec) && (opts.releaseSec as number) > 0
    ? (opts.releaseSec as number)
    : DUCK_AUTOMATION.releaseSec;
  const depth = Number.isFinite(opts.depth) && (opts.depth as number) > 0
    ? (opts.depth as number)
    : DUCK_AUTOMATION.depth;
  const clean = (windows ?? [])
    .map((w) => ({ start: Number(w?.startSec), end: Number(w?.endSec) }))
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start && w.start >= 0);
  if (clean.length === 0) return null;
  const dip = (w: { start: number; end: number }): string =>
    `min(clip((t-${w.start.toFixed(3)})/${attack.toFixed(3)},0,1),clip((${(w.end + release).toFixed(3)}-t)/${release.toFixed(3)},0,1))`;
  // max() in ffmpeg expressions is two-arg — nest for multiple windows.
  const deepest = clean
    .map(dip)
    .reduce((acc, d) => (acc ? `max(${acc},${d})` : d), "");
  return (
    `[${musicLabel}]volume='1-${(1 - depth).toFixed(3)}*${deepest}':eval=frame[${outLabel}]`
  );
}

// ---------- MD-1: the engine-lane bed contract (the shared audio law) ----------
//
// The whiteboard and graphics2d lanes used to assemble their music beds with
// PRIVATE ffmpeg graphs — hardcoded 0.16/1.0 gains, fixed 1.5s/2s fades, no
// ducking, no sum-level loudness pass — so a Settings volume slider, a
// per-video fade or an approved plan's ducking level had no effect on those
// lanes, and their finals could land outside the QC loudness window with
// nothing to correct them. This section is the ONE contract every lane now
// compiles its bed from: the same bedChain / droneBedChain / duckChain
// primitives the story finalizer uses, the same measure-then-normalize
// delivery pass, and the same fallback law (music on + no usable track = the
// synthesized drone — on EVERY lane, never lane-dependent silence).

/**
 * The music bed an engine-lane render receives — the ResolvedMusic-derived
 * shape (music.ts), shared verbatim with the story family. A `drone` bed is
 * the unified fallback: music enabled but no usable library track — the SAME
 * synthesized-bed outcome the story lanes ship, receipted as such.
 */
export type EngineBed =
  | {
      kind: "track";
      filePath: string;
      /** Linear bed gain — the resolved slider value (track anchored −16 LUFS). */
      gain: number;
      fadeInSec: number;
      fadeOutSec: number;
      duckIntensity: DuckIntensity;
      /** The resolution explanation, for the render receipt. */
      why: string;
    }
  | {
      kind: "drone";
      /** lavfi source string (render.ts droneSource(profile)). */
      source: string;
      lowpassHz: number;
      duckIntensity: DuckIntensity;
      why: string;
    };

/**
 * The shared fade clamp — the story finalizer's law (a fade never eats more
 * than a third of the program), now the ONE law for every lane. Non-finite
 * or non-positive fades fall to the house defaults (1.5s in / 2.5s out).
 */
export function clampFadesToLength(
  fadeInSec: number | null | undefined,
  fadeOutSec: number | null | undefined,
  totalSec: number
): { fadeInSec: number; fadeOutSec: number } {
  const cap = Math.max(totalSec / 3, 0.2);
  const num = (v: number | null | undefined, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? v : dflt;
  return {
    fadeInSec: Math.min(num(fadeInSec, 1.5), cap),
    fadeOutSec: Math.min(num(fadeOutSec, 2.5), cap),
  };
}

/** An engine lane's SFX stage for the shared assembly: extra AUDIO inputs
 *  riding AFTER the bed input (the bed keeps input 1 — the story contract's
 *  slot), each bound to its amix label. `chains` holds the filter fragments
 *  producing each label; empty means the input's own stream label is
 *  referenced directly (the whiteboard's pre-concatenated sfx layer). */
export interface EngineSfxStage {
  inputArgs: string[];
  chains: string[];
  labels: string[];
}

/**
 * Pass 1 — an engine lane's audio mix, compiled from the SHARED primitives.
 * Under narration the bed rides the resolved gain and DUCKS through the same
 * sidechain the story family uses; a SOLO bed (no narration this run) carries
 * the program at full level with nothing to duck under (the S64 receipt), and
 * the drone bed rides both laws identically. A bed-less mix references the
 * program audio directly; a fully-silent cue mix anchors its duration with a
 * generated silence (never a short cue). Returns null when there is nothing
 * to mix (no bed, no sfx) — the caller keeps the concat stream-copy verbatim.
 */
export function engineMixPassArgs(input: {
  concatList: string;
  mixFile: string;
  totalSec: number;
  bed: EngineBed | null;
  hasVo: boolean;
  sfx?: EngineSfxStage | null;
}): string[] | null {
  const bed = input.bed;
  const sfx = input.sfx;
  if (!bed && (!sfx || sfx.inputArgs.length === 0)) return null;

  const args: string[] = ["-f", "concat", "-safe", "0", "-i", input.concatList];
  const filters: string[] = [];

  // The bed stage — input 1. The fades clamp to the program length by the
  // shared law; the drone keeps the story fallback's fixed 3s/4s envelope.
  if (bed) {
    const fades = clampFadesToLength(
      bed.kind === "track" ? bed.fadeInSec : 3,
      bed.kind === "track" ? bed.fadeOutSec : 4,
      input.totalSec
    );
    if (bed.kind === "track") {
      args.push("-stream_loop", "-1", "-t", input.totalSec.toFixed(3), "-i", bed.filePath);
      filters.push(
        bedChain({
          totalSec: input.totalSec,
          gain: input.hasVo ? bed.gain : 1,
          fadeInSec: fades.fadeInSec,
          fadeOutSec: fades.fadeOutSec,
        })
      );
    } else {
      args.push("-f", "lavfi", "-t", input.totalSec.toFixed(3), "-i", bed.source);
      filters.push(
        droneBedChain({
          totalSec: input.totalSec,
          lowpassHz: bed.lowpassHz,
          fadeInSec: fades.fadeInSec,
          fadeOutSec: fades.fadeOutSec,
        })
      );
    }
  }
  // The sfx stage — the extra inputs ride AFTER the bed (the caller's
  // chains reference these input indexes: bed ? 2+ : 1+).
  args.push(...(sfx?.inputArgs ?? []));

  // The narration stage — the split gives the dry voice + the duck sidechain,
  // the SAME link the story finalizer lays. Ducking applies only when both a
  // bed and a voice exist; a solo bed has nothing to duck under.
  if (bed && input.hasVo) {
    filters.push(voiceSplitChain(), duckChain(sanitizeDuckIntensity(bed.duckIntensity)));
  }

  for (const c of sfx?.chains ?? []) filters.push(c);

  // The mix arm — normalize=0 (never amix's hidden ½ divider), bounded by the
  // FIRST input: the program when narrated, the −t-bounded bed when solo, the
  // generated silence anchor for a fully-silent cue mix. Weights mirror the
  // story law (drone 0.85 under the voice, track unity).
  let headLabels: string[];
  if (bed && input.hasVo) headLabels = ["[voice]", "[mduck]"];
  else if (bed) headLabels = ["[music]"];
  else if (input.hasVo) headLabels = ["[0:a]"];
  else {
    filters.push(`anullsrc=r=48000:cl=stereo:d=${input.totalSec.toFixed(3)}[sil]`);
    headLabels = ["[sil]"];
  }
  headLabels = [...headLabels, ...(sfx?.labels ?? [])];
  const bedWeight = bed && input.hasVo && bed.kind === "drone" ? "0.85" : "1";
  const weights = headLabels.map((_, i) => (i === 1 && bed && input.hasVo ? bedWeight : "1"));
  const weightsArg = weights.some((w) => w !== "1") ? `:weights='${weights.join(" ")}'` : "";
  filters.push(
    `${headLabels.join("")}amix=inputs=${headLabels.length}:duration=first:normalize=0${weightsArg}[a]`
  );

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[a]",
    "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2",
    "-y", input.mixFile
  );
  return args;
}

/**
 * Pass 3 — mux the normalized mix under the concat's video. The picture side
 * is the lanes' proven encode (format=yuv420p + libx264 veryfast crf19 —
 * byte-law-identical to the pre-contract mixed path); the audio side rides
 * the SHARED normalizationFilter (linear two-pass loudnorm to −16 LUFS /
 * −1 dBTP + the safety limiter) so an engine final LANDS inside the QC
 * window instead of gambling on it post-landing. No -shortest (the S75 E10
 * receipt): every stream is bounded already — the mix by duration=first, the
 * video by the concat's own length.
 */
export function engineMuxPassArgs(input: {
  concatList: string;
  mixFile: string;
  finalFile: string;
  measured: LoudnessMeasurement | null;
  /** F-contract — the delivery profile's own targets (absent = house). */
  targets?: NormalizationTargets;
}): string[] {
  return [
    "-y",
    "-f", "concat", "-safe", "0", "-i", input.concatList,
    "-i", input.mixFile,
    "-filter_complex", `[0:v]format=yuv420p[v];[1:a]${normalizationFilter(input.measured, input.targets)}[a]`,
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "19",
    "-c:a", "aac", "-b:a", "160k",
    input.finalFile,
  ];
}

/** The assembly receipt an engine lane returns — the honest loudness numbers
 *  the final actually landed (null measured = the mix was fully silent or
 *  unmeasurable; the dynamic single-pass still shipped, never raw audio). */
export interface EngineAudioReceipt {
  mixed: boolean;
  integratedLUFS: number | null;
  truePeakDBTP: number | null;
}

/**
 * The engine-lane final assembly — the story finalizer's three-stage contract
 * (build the mix → measure → normalize + encode) applied to the concat-based
 * engine lanes. ONE runner, both lanes; the lane's own gated ffmpeg runner is
 * injected (each lane owns its timeout + log context). Nothing to mix ⇒ the
 * concat stream-copies verbatim (the silent-draft law, byte-identical).
 */
export async function assembleEngineFinal(input: {
  /** Bound the narration-only mix to the video clock after slot AAC decoding. */
  narrationDurationSec?: number;
  concatList: string;
  finalFile: string;
  totalSec: number;
  bed: EngineBed | null;
  hasVo: boolean;
  sfx?: EngineSfxStage | null;
  /** F-contract — the delivery profile's own loudness targets (absent =
   *  the house −16 LUFS contract; byte-identical). */
  targets?: NormalizationTargets;
  /** GFX-SPRINT-03 (WP-01h) — the graphics lane's encode-determinism pin:
   *  bitexact muxing (no Lavf build tag, zeroed timestamps). Absent = the
   *  byte-identical legacy args (the additive-seam law — the whiteboard
   *  callers never set it). */
  bitexact?: boolean;
  runFfmpeg: (args: string[], label: string) => Promise<void>;
}): Promise<EngineAudioReceipt> {
  const workDir = path.dirname(input.finalFile);
  const mixFile = path.join(workDir, "mix.wav");
  const mixArgs = engineMixPassArgs({
    concatList: input.concatList,
    mixFile,
    totalSec: input.totalSec,
    bed: input.bed,
    hasVo: input.hasVo,
    sfx: input.sfx,
  });
  if (mixArgs === null) {
    // F-contract (the WB-SPRINT-01B-R benchmark-B WP6 finding): a
    // narrated-only production (VO rode, no bed/sfx) previously kept the
    // concat stream-copy — the DELIVERED file then rode only the per-slot
    // normalization, and the AAC encodes pushed the delivered true peak
    // above the profile ceiling (measured −0.3 dBTP against the −1.0
    // ceiling). The delivery contract binds the DELIVERED file, so when
    // program audio rode the render the concat's audio is extracted,
    // MEASURED, and ridden through the SAME linear-loudnorm + limiter tail
    // the bed path uses — the video stays the concat's bytes (stream copy,
    // no re-encode). A fully-silent render (no VO, no bed) keeps the
    // verbatim copy.
    if (input.hasVo) {
      await input.runFfmpeg(
        ["-y", "-f", "concat", "-safe", "0", "-i", input.concatList, "-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", mixFile],
        "narrated-only program audio extract"
      );
      const measured = await measureLoudness(mixFile);
      // Each separately encoded scene can add partial AAC packets. Keep
      // video stream-copy intact and constrain only the 48 kHz audio tail.
      const samples = Math.round((input.narrationDurationSec ?? 0) * 48000);
      const tail = samples > 0 ? `,apad=whole_len=${samples},atrim=end_sample=${samples}` : "";
      await input.runFfmpeg(
        [
          "-y",
          "-f", "concat", "-safe", "0", "-i", input.concatList,
          "-i", mixFile,
          "-filter_complex", `[1:a]${normalizationFilter(measured, input.targets)}${tail}[a]`,
          "-map", "0:v", "-map", "[a]",
          "-c:v", "copy",
          "-c:a", "aac", "-b:a", "160k",
          input.finalFile,
        ],
        "final assembly (narrated-only loudness + mux)"
      );
      fs.rmSync(mixFile, { force: true });
      return {
        mixed: true,
        integratedLUFS: measured ? Math.round(measured.integratedLUFS * 10) / 10 : null,
        truePeakDBTP: measured ? Math.round(measured.truePeakDBTP * 10) / 10 : null,
      };
    }
    await input.runFfmpeg(
      ["-y", ...(input.bitexact === true ? ["-fflags", "+bitexact"] : []), "-f", "concat", "-safe", "0", "-i", input.concatList, "-c", "copy", input.finalFile],
      "final concat copy"
    );
    return { mixed: false, integratedLUFS: null, truePeakDBTP: null };
  }
  await input.runFfmpeg(mixArgs, "final assembly (audio mix)");
  const measured = await measureLoudness(mixFile);
  await input.runFfmpeg(
    engineMuxPassArgs({ concatList: input.concatList, mixFile, finalFile: input.finalFile, measured, targets: input.targets }),
    "final assembly (loudness + mux)"
  );
  fs.rmSync(mixFile, { force: true });
  return {
    mixed: true,
    integratedLUFS: measured ? Math.round(measured.integratedLUFS * 10) / 10 : null,
    truePeakDBTP: measured ? Math.round(measured.truePeakDBTP * 10) / 10 : null,
  };
}

// ---------- loudness measurement (pass 1) ----------

export interface LoudnessMeasurement {
  integratedLUFS: number;
  truePeakDBTP: number;
  lra: number;
  /** Loudness threshold loudnorm measured — required by the linear pass. */
  threshLUFS: number;
  /** target_offset loudnorm computed for the delivery targets. */
  offsetLU: number;
}

/**
 * Parse the JSON block a `loudnorm=print_format=json` analysis pass appends
 * to stderr. Pure — unit-tested against -inf / malformed / happy paths.
 */
export function parseLoudnormJson(stderr: string): LoudnessMeasurement | null {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, string>;
  try {
    raw = JSON.parse(stderr.slice(start, end + 1)) as Record<string, string>;
  } catch {
    return null;
  }
  const num = (v: string | undefined): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const out: LoudnessMeasurement = {
    integratedLUFS: num(raw.input_i),
    truePeakDBTP: num(raw.input_tp),
    lra: num(raw.input_lra),
    threshLUFS: num(raw.input_thresh),
    offsetLU: num(raw.target_offset),
  };
  // -inf / NaN integrated loudness (pure silence) cannot drive a linear pass.
  if (!Number.isFinite(out.integratedLUFS)) return null;
  return out;
}

/**
 * Measure one audio-bearing file against the delivery targets.
 * Returns null when the file can't be decoded or is fully silent.
 * (Zombie-aware runner — see proc.ts.)
 */
export async function measureLoudness(file: string): Promise<LoudnessMeasurement | null> {
  try {
    const { stderr } = await runProcess(
      "ffmpeg",
      [
        "-hide_banner", "-nostats",
        "-i", file,
        "-af", `loudnorm=I=${MIX_TARGETS.integratedLUFS}:TP=${MIX_TARGETS.truePeakDBTP}:LRA=${MIX_TARGETS.lra}:print_format=json`,
        "-f", "null", "-",
      ],
      { timeoutMs: 8 * 60 * 1000 }
    );
    return parseLoudnormJson(stderr);
  } catch {
    return null;
  }
}

// ---------- normalization (pass 2) ----------

/**
 * The normalization tail applied to the measured mix: LINEAR two-pass
 * loudnorm (pure gain when headroom allows — no dynamic pumping) plus a
 * safety limiter and the pipeline's 48 kHz. Falls back to dynamic single-pass
 * loudnorm when no measurement is available, so the output is never raw.
 */
/** The delivery targets a filter pass normalizes to (F-contract: profiles
 *  override; absent = the house MIX_TARGETS — byte-identical). */
export interface NormalizationTargets {
  integratedLUFS: number;
  truePeakDBTP: number;
  lra: number;
}

export function normalizationFilter(m: LoudnessMeasurement | null, targets?: NormalizationTargets, options?: { compensateLimiterLatency?: boolean }): string {
  const t = targets ?? MIX_TARGETS;
  const base = `loudnorm=I=${t.integratedLUFS}:TP=${t.truePeakDBTP}:LRA=${t.lra}`;
  const measured =
    m !== null
      ? `:measured_I=${m.integratedLUFS.toFixed(2)}:measured_TP=${m.truePeakDBTP.toFixed(2)}` +
        `:measured_LRA=${m.lra.toFixed(2)}:measured_thresh=${m.threshLUFS.toFixed(2)}` +
        `:offset=${m.offsetLU.toFixed(2)}:linear=true`
      : "";
  // loudnorm upsamples internally (up to 192 kHz) — aresample returns the
  // track to 48 kHz before the AAC encode.
  // The limiter ceiling is −1.5 dBFS (0.841 linear), NOT the delivery −1.0
  // dBTP: alimiter caps SAMPLE peaks, but the QC gate measures TRUE
  // (inter-sample) peaks on the encoded AAC, which overshoot sample peaks by
  // up to ~0.5 dB. Capping samples at −1.5 keeps the measured true peak
  // inside the −1.0 dBTP delivery target (Battle Yamuk shipped −0.5 dBTP
  // with the old 0.891 ceiling).
  // AU03's additional pre-leveling pass compensates its own lookahead.
  // All existing one-pass callers leave this absent (exact legacy filter).
  return `${base}${measured},alimiter=limit=0.841:level=false${options?.compensateLimiterLatency?":latency=1":""},aresample=48000`;
}

// ---------- visual pacing (static-shot detection) ----------
//
// freezedetect catches EXACT frozen frames; a still image with a barely
// moving Ken Burns crop (or Smart Motion off, or static stock) evades it
// while still reading as "nothing happens on screen". This pass samples the
// video at low resolution + fixed fps and flags runs where consecutive
// samples are visually identical — the editor's "this shot holds too long".

export const STATIC_SAMPLE = {
  fps: 2,
  width: 160,
  height: 90,
  /** Mean |Δluma| (0..255) below which two samples count as identical. */
  diffThreshold: 0.9,
  /** A static stretch must last this long before it's flagged. */
  minRunSec: 6,
} as const;

export interface StaticRun {
  startSec: number;
  endSec: number;
}

/** Mean absolute per-byte difference between two equal-length frames. */
export function frameMeanDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length === 0 || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/**
 * Collapse a sampled frame stream into static runs. Pure — regression-tested
 * with synthetic buffers. `frameBytes` = one sample's byte length.
 */
export function staticRunsFromFrames(
  frames: Uint8Array,
  frameBytes: number,
  opts: {
    fps: number;
    diffThreshold: number;
    minRunSec: number;
  } = STATIC_SAMPLE
): StaticRun[] {
  const count = frameBytes > 0 ? Math.floor(frames.length / frameBytes) : 0;
  if (count < 2) return [];
  const runs: StaticRun[] = [];
  // A static run starts at sample i when sample i..j are pairwise-identical;
  // `start` is the index of the FIRST sample of the identical stretch.
  let start = 0;
  for (let i = 1; i <= count; i++) {
    const prev = frames.subarray((i - 1) * frameBytes, i * frameBytes);
    const cur = i < count ? frames.subarray(i * frameBytes, (i + 1) * frameBytes) : null;
    const identical =
      cur !== null && frameMeanDiff(prev, cur) < opts.diffThreshold;
    if (!identical) {
      // samples [start .. i-1] were one pairwise-identical stretch; it is
      // "static" when it spans at least minRunSec of wall time.
      const runSec = (i - 1 - start) / opts.fps;
      if (runSec >= opts.minRunSec && start < i - 1) {
        runs.push({ startSec: start / opts.fps, endSec: (i - 1) / opts.fps });
      }
      start = i;
    }
  }
  return runs;
}

/**
 * Sample the video and return flagged static runs. Never throws — a failed
 * analysis returns [] (the QC check reports "not measured" instead).
 */
export async function detectStaticRuns(file: string): Promise<{ runs: StaticRun[]; measured: boolean }> {
  const { fps, width, height } = STATIC_SAMPLE;
  const frameBytes = width * height;
  try {
    // Zombie-aware runner with raw luma bytes on stdout — read the temp
    // output back as a Buffer (utf8 decoding would corrupt binary data).
    const { stdoutBuf } = await runProcess(
      "ffmpeg",
      [
        "-hide_banner", "-nostats",
        "-i", file,
        "-vf", `fps=${fps},scale=${width}:${height},format=gray`,
        "-f", "rawvideo", "-",
      ],
      { timeoutMs: 8 * 60 * 1000 }
    );
    const frames = new Uint8Array(stdoutBuf.buffer, stdoutBuf.byteOffset, stdoutBuf.length);
    return { runs: staticRunsFromFrames(frames, frameBytes), measured: true };
  } catch {
    return { runs: [], measured: false };
  }
}

/** Format a static-run list for a QC check detail line. */
export function staticRunsDetail(runs: StaticRun[]): string {
  return runs
    .slice(0, 4)
    .map((r) => `${r.startSec.toFixed(0)}–${r.endSec.toFixed(0)}s`)
    .join(", ");
}
