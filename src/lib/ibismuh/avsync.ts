// A/V SYNC — the QC lens pair (directive Phase Twelve).
//
// Two honest, ffmpeg-only measurements, one module so the evidence code is
// the SAME code QC renders and the render receipt carries:
//
//   av-sync              — container truth on the DELIVERED final: the H.264
//                          and AAC streams' start alignment and duration
//                          agreement. Measurable on every narrated render
//                          regardless of the music bed. Measured live
//                          2026-11-30 on the render pipeline's own encode
//                          recipe: the concat carries a CONSTANT ~21 ms
//                          AAC-priming offset (5-scene probe: onsets
//                          +21/+22/+22/+21/+22 ms — NOT cumulative), so the
//                          pass thresholds sit above the measured constant
//                          and only real mux faults trip them.
//
//   narration-alignment  — the stitch clock: each scene's voice onset
//                          measured against the contract
//                          expected = blendedStart + LEAD_SEC + wavOnset,
//                          on the BEDLESS pre-mix base (speech onsets are
//                          measurable there — the delivered final lays the
//                          ducked bed under the voice, so silence detection
//                          on the final cannot separate speech from music).
//                          The render measures through THIS module while the
//                          base is alive (it is cleaned in the render's
//                          finally by design — disk hygiene wins over
//                          re-probing; QC re-verifies the final's mux
//                          independently via av-sync).
//
// Every verdict function is PURE over the probe/ffmpeg text — the unit
// battery pins them (happy path, empty evidence → unmeasured, SFX-polluted
// windows → nearest-run matching, the fail path with per-scene deltas).

import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

// ---------- silencedetect parsing ----------

export interface SilenceInterval {
  start: number;
  end: number;
}

/**
 * Parse ffmpeg silencedetect stderr into silence intervals. Handles the
 * ffmpeg 7/8 log-prefix drift (the same class the QC battery's blackdetect
 * parser already tolerates): `[silencedetect @ …]`, `lavfi.silencedetect.`,
 * varying spacing. Unparseable input returns [] — the caller answers
 * "unmeasured", never clean.
 */
export function parseSilencedetect(stderr: string): SilenceInterval[] {
  const starts = [...stderr.matchAll(/silence_start:\s*(-?\d+(?:\.\d+)?)/g)].map((m) => ({
    at: Number(m[1]),
    idx: m.index ?? 0,
  }));
  const ends = [...stderr.matchAll(/silence_end:\s*(\d+(?:\.\d+)?)/g)].map((m) => ({
    at: Number(m[1]),
    idx: m.index ?? 0,
  }));
  const intervals: SilenceInterval[] = [];
  let s = 0;
  let e = 0;
  // Pair each silence_start with the first silence_end emitted after it.
  while (s < starts.length) {
    while (e < ends.length && ends[e].idx < starts[s].idx) e++;
    if (e >= ends.length) break;
    intervals.push({ start: starts[s].at, end: ends[e].at });
    s++;
    e++;
  }
  return intervals;
}

/**
 * The first VOICE onset: the end of the first silence interval that OPENS at
 * or after `windowStart` (a speech run begins where silence ends). null when
 * no qualifying interval — the caller records an unmeasured window.
 */
export function firstOnsetAfter(silences: SilenceInterval[], windowStart: number): number | null {
  for (const s of silences) {
    if (s.start >= windowStart - 1e-6) return s.end;
  }
  return null;
}

/**
 * Speech-run candidates for one window: the END of every silence interval
 * that closes inside [windowStart, windowStart + windowDur + tol). A speech
 * run BEGINS where silence ends — the onset itself is the anchor. The
 * interval may OPEN slightly before the window (the previous scene's tail
 * decays into the lead silence ~16ms early — measured on the Stage 1 drift
 * artifact), so filtering on the interval START would lose onsets the
 * tolerance would accept; the end-anchored window + the matching tolerance
 * as collection guard keeps every acceptable onset collectable. SFX runs
 * and the voice run both appear — nearest-matching picks the run the
 * contract actually predicts.
 */
export function speechCandidatesIn(
  silences: SilenceInterval[],
  windowStart: number,
  windowDur: number,
  tolSec = 0.15
): number[] {
  const lo = windowStart - 1e-6;
  const hi = windowStart + windowDur + tolSec;
  return silences.filter((s) => s.end >= lo && s.end < hi).map((s) => s.end);
}

/** Nearest measured candidate to `expected`, or null when none is within tol. */
export function nearestWithin(
  expected: number,
  candidates: number[],
  tolSec: number
): { onset: number; delta: number } | null {
  let best: { onset: number; delta: number } | null = null;
  for (const c of candidates) {
    const d = c - expected;
    if (Math.abs(d) <= tolSec && (best === null || Math.abs(d) < Math.abs(best.delta))) {
      best = { onset: c, delta: d };
    }
  }
  return best;
}

// ---------- the verdicts ----------

export interface NarrationAlignmentEvidence {
  /** Per scene: the window on the blended clock + the contract expectation. */
  windows: { startSec: number; durSec: number; expectedOnsetSec: number }[];
  /** Per window: the measured speech-run candidates (empty = unmeasured). */
  candidatesSec: number[][];
  /** The tolerance the measurement ran at (label honesty). */
  toleranceSec: number;
}

/**
 * The narration-alignment verdict: pass when every window measured a run
 * inside the tolerance; fail with the per-scene deltas for the misses;
 * unmeasured when NO window could be measured (the honest state — a partial
 * measurement never reads clean overall; its misses are itemized).
 */
export function narrationAlignmentVerdict(
  evidence: NarrationAlignmentEvidence
): { status: "pass" | "fail" | "unmeasured"; value: string; note: string } {
  const tol = evidence.toleranceSec;
  const matches = evidence.windows.map((w, i) =>
    nearestWithin(w.expectedOnsetSec, evidence.candidatesSec[i] ?? [], tol)
  );
  const misses = matches
    .map((m, i) => ({ m, scene: i + 1, expected: evidence.windows[i].expectedOnsetSec }))
    .filter((r) => r.m === null);
  if (misses.length === evidence.windows.length) {
    return {
      status: "unmeasured",
      value: `0/${evidence.windows.length} windows measurable`,
      note: "no speech onset found in any window — the measurement could not run",
    };
  }
  const measuredCount = evidence.windows.length - misses.length;
  const worst = matches
    .filter((m): m is { onset: number; delta: number } => m !== null)
    .reduce((a, m) => (Math.abs(m.delta) > Math.abs(a.delta) ? m : a), { onset: 0, delta: 0 });
  const value = `${measuredCount}/${evidence.windows.length} onsets within ±${tol.toFixed(2)}s · worst ${worst.delta >= 0 ? "+" : ""}${(worst.delta * 1000).toFixed(0)}ms`;
  if (misses.length > 0) {
    return {
      status: "fail",
      value,
      note:
        misses
          .map(
            (r) =>
              `scene ${r.scene}: expected voice at ${r.expected.toFixed(2)}s, no measured onset within ±${tol.toFixed(2)}s`
          )
          .join("; "),
    };
  }
  return {
    status: "pass",
    value,
    note: "",
  };
}

// ---------- the container probe ----------

export interface StreamAlignment {
  videoStart: number;
  audioStart: number;
  videoDur: number;
  audioDur: number;
}

interface StreamRow {
  codec_type?: string;
  start_time?: string;
  duration?: string;
}

/** Probe the delivered file's two streams (start_time + duration per stream). */
export async function probeStreamAlignment(mp4Path: string): Promise<StreamAlignment | null> {
  try {
    const probe = async (select: string): Promise<{ streams?: StreamRow[] }> => {
      const { stdout } = await execFileAsync(
        "ffprobe",
        [
          "-v", "error",
          "-select_streams", select,
          "-show_entries", "stream=codec_type,start_time,duration",
          "-of", "json",
          mp4Path,
        ],
        { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
      );
      return JSON.parse(stdout) as { streams?: StreamRow[] };
    };
    const vs = (await probe("v:0")).streams?.[0];
    const as = (await probe("a:0")).streams?.[0];
    if (!vs || !as) return null;
    const videoStart = Number(vs.start_time ?? 0);
    const audioStart = Number(as.start_time ?? 0);
    const videoDur = Number(vs.duration ?? NaN);
    const audioDur = Number(as.duration ?? NaN);
    if (![videoStart, audioStart, videoDur, audioDur].every(Number.isFinite)) return null;
    return { videoStart, audioStart, videoDur, audioDur };
  } catch {
    return null;
  }
}

/**
 * The container verdict: pass when the streams START within maxStartDelta and
 * their lengths agree within maxDurDelta. The measured pipeline constant
 * (~21 ms priming, ~4.4 ms/segment overhang — the Stage 1 probe) rides far
 * inside both; a mux fault moves real numbers.
 */
export function streamAlignmentVerdict(
  s: StreamAlignment,
  maxStartDelta = 0.12,
  maxDurDelta = 1.0
): { status: "pass" | "fail"; value: string; note: string } {
  const startDelta = s.audioStart - s.videoStart;
  const durDelta = s.audioDur - s.videoDur;
  const value = `start Δ ${(startDelta * 1000).toFixed(1)}ms · length Δ ${(durDelta * 1000).toFixed(0)}ms`;
  const ok = Math.abs(startDelta) <= maxStartDelta && Math.abs(durDelta) <= maxDurDelta;
  return {
    status: ok ? "pass" : "fail",
    value,
    note: ok
      ? ""
      : [
          Math.abs(startDelta) > maxStartDelta
            ? `audio starts ${(startDelta * 1000).toFixed(0)}ms off the video (limit ±${(maxStartDelta * 1000).toFixed(0)}ms)`
            : "",
          Math.abs(durDelta) > maxDurDelta
            ? `audio stream ${(durDelta * 1000).toFixed(0)}ms longer/shorter than video (limit ±${(maxDurDelta * 1000).toFixed(0)}ms)`
            : "",
        ]
          .filter(Boolean)
          .join("; "),
  };
}

// ---------- the render-side measurement ----------

/**
 * Measure each scene's speech-run candidates on the BEDLESS pre-mix base.
 * One silencedetect pass over the whole file (speech-band filtered — SFX and
 * ambience ride the same track; the band + nearest-run matching keeps the
 * voice honest), then per window: every silence interval opening inside the
 * window yields a candidate (its end).
 *
 * Never throws — a crashed ffmpeg returns null (unmeasured), which the
 * verdict renders as the honest unmeasured state.
 */
export async function measureNarrationAlignment(input: {
  basePath: string;
  windows: { startSec: number; durSec: number; expectedOnsetSec: number }[];
  /** silencedetect noise floor (dB, negative). Default −30 — the speech-band
   *  filter's floor: the ambience bed rides far below the voice band's
   *  energy, the voice peaks far above. */
  noiseDb?: number;
  toleranceSec?: number;
}): Promise<NarrationAlignmentEvidence | null> {
  const noiseDb = input.noiseDb ?? -30;
  const toleranceSec = input.toleranceSec ?? 0.15;
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner", "-nostats",
        "-i", input.basePath,
        "-af", "highpass=f=200,lowpass=f=3800," +
          `silencedetect=n=${noiseDb}dB:d=0.25`,
        "-f", "null", "-",
      ],
      { timeout: 5 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 }
    );
    const silences = parseSilencedetect(stderr);
    return {
      windows: input.windows,
      candidatesSec: input.windows.map((w) =>
        speechCandidatesIn(silences, w.startSec, w.durSec, toleranceSec)
      ),
      toleranceSec,
    };
  } catch {
    return null;
  }
}

/**
 * The first speech onset in ONE file (a scene WAV's own voice start — the
 * contract expectation is blendedStart + LEAD_SEC + this). null when the
 * file carries no measurable speech run (or the probe crashed) — the caller
 * answers "the expectation is unknowable" and skips the evidence, never a
 * fabricated number.
 */
export async function measureSpeechOnset(file: string): Promise<number | null> {
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner", "-nostats",
        "-i", file,
        "-af", "highpass=f=200,lowpass=f=3800," +
          "silencedetect=n=-30dB:d=0.25",
        "-f", "null", "-",
      ],
      { timeout: 2 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 }
    );
    const silences = parseSilencedetect(stderr);
    return firstOnsetAfter(silences, 0);
  } catch {
    return null;
  }
}
