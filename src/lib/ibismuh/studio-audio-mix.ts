// AU-01 — single audio-only seam for the Story preview and final delivery.
// The caller owns asset authorization/licensing, narration receipt identity,
// and an isolated scratch directory. No provider/music generation occurs here.
import fs from "node:fs/promises";
import path from "node:path";
import {
  bedChain, clampFadesToLength, duckChain, isDuckIntensity, measureLoudness,
  mixTail, MIX_TARGETS, normalizationFilter, voiceSplitChain,
  type DuckIntensity, type LoudnessMeasurement,
} from "./audiomix";
import { runProcess } from "./proc";

export interface StudioMusicMix {
  /** Effective LINEAR bed gain, not the user-facing slider position. */
  gain: number;
  fadeInSec: number;
  fadeOutSec: number;
  duckIntensity: DuckIntensity;
}

export interface StudioMusicMixInput {
  narrationPath: string;
  bedPath: string;
  mix: StudioMusicMix;
  /** Measured Story timeline length, rounded to integral milliseconds. */
  totalMs: number;
  scratch: string;
  checkCancelled?: () => Promise<void>;
}

export interface StudioMusicMixResult {
  audioPath: string;
  /** Independent re-measurement of the actual encoded delivery audio. */
  measurement: LoudnessMeasurement;
  /** Raw mixed stereo signal, before applying shared normalization. */
  sourceMeasurement: LoudnessMeasurement;
}

const sampleRate = 48_000;
const releaseTargets = { ...MIX_TARGETS, truePeakDBTP: -2 };
const maxDurationMs = 60 * 60 * 1000;
const timeoutMs = 8 * 60 * 1000;
// Permit only local files/pipes in the media readers; no network URL or
// remote playlist can turn this offline mixer into a provider call.
const localInput = ["-protocol_whitelist", "file,pipe"];

function validate(input: StudioMusicMixInput): void {
  const { mix, totalMs } = input;
  if (!Number.isInteger(totalMs) || totalMs < 1 || totalMs > maxDurationMs) {
    throw new Error("Story music mix requires a positive bounded measured duration");
  }
  if (!Number.isFinite(mix.gain) || mix.gain < 0 || mix.gain > 1 ||
      !Number.isFinite(mix.fadeInSec) || mix.fadeInSec < 0 ||
      !Number.isFinite(mix.fadeOutSec) || mix.fadeOutSec < 0 ||
      !isDuckIntensity(mix.duckIntensity)) {
    throw new Error("Invalid Story music mix settings");
  }
}

type Probe = {
  streams?: { codec_type?: string; codec_name?: string; sample_rate?: string; channels?: number; duration?: string }[];
  format?: { duration?: string };
};

async function audioProbe(file: string): Promise<{ stream: NonNullable<Probe["streams"]>[number]; durationMs: number }> {
  if (!path.isAbsolute(file) || !(await fs.stat(file)).isFile()) throw new Error("Story music mix requires local audio files");
  const { stdout } = await runProcess("ffprobe", ["-v", "error", ...localInput, "-show_streams", "-show_format", "-of", "json", file], { timeoutMs: 30_000, label: "Story audio probe" });
  const result = JSON.parse(stdout) as Probe;
  const streams = result.streams ?? [];
  const audio = streams.filter((s) => s.codec_type === "audio");
  if (audio.length !== 1) throw new Error("Story music mix requires one finite audio stream per input");
  const stream = audio[0];
  const durationMs = Number(stream.duration ?? result.format?.duration) * 1000;
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Story music mix audio duration unavailable");
  return { stream, durationMs };
}

function usableMeasurement(value: LoudnessMeasurement | null): value is LoudnessMeasurement {
  return value !== null && Object.values(value).every(Number.isFinite);
}

/** Exact whole-project audio mix. Preview callers must trim THIS normalized
 * mix after rendering it, not normalize a preview window independently.
 * No other renderer lane is involved and no effects besides bed fades,
 * gain, ducking and the shared normalization are applied. */
export async function renderStudioMusicMix(input: StudioMusicMixInput): Promise<StudioMusicMixResult> {
  validate(input);
  const checkCancelled = input.checkCancelled ?? (async () => {});
  await checkCancelled();
  const voice = await audioProbe(input.narrationPath);
  await audioProbe(input.bedPath);
  // The measured Story clock may be rounded to a video frame boundary. A
  // sub-frame trim is allowed, never truncating a materially longer voice.
  if (voice.durationMs > input.totalMs + 50) throw new Error("Story music mix would truncate narration");
  if (!path.isAbsolute(input.scratch)) throw new Error("Story music mix requires an absolute isolated scratch path");
  const work = await fs.mkdtemp(path.join(input.scratch, "story-audio-"));
  const rawPath = path.join(work, "mixed.wav");
  const audioPath = path.join(work, "audio.m4a");
  const totalSec = input.totalMs / 1000;
  const duration = totalSec.toFixed(3);
  const samples = input.totalMs * (sampleRate / 1000);
  const exactLength = `apad,atrim=end_sample=${samples},asetpts=N/SR/TB`;
  // Apply the existing fade law, but an explicit zero means no fade at all;
  // use a suffix-free gain chain for the no-fade case (FFmpeg afade=d=0
  // means its DEFAULT sample count, not a true no-op).
  const fades = clampFadesToLength(input.mix.fadeInSec, input.mix.fadeOutSec, totalSec);
  const bed = bedChain({ totalSec, gain: input.mix.gain, ...fades });
  const bedFilter = bed
    .replace(input.mix.fadeInSec === 0 ? /,afade=t=in:d=[\d.]+/ : /$^/, "")
    .replace(input.mix.fadeOutSec === 0 ? /,afade=t=out:st=[\d.]+:d=[\d.]+/ : /$^/, "");
  const graph = [
    `[0:a]aresample=${sampleRate},${exactLength}[narration]`,
    voiceSplitChain().replace("[0:a]", "[narration]"),
    bedFilter,
    duckChain(input.mix.duckIntensity), mixTail(),
    `[mix]aresample=${sampleRate},${exactLength}[output]`,
  ].join(";");
  let succeeded = false;
  try {
    await checkCancelled();
    await runProcess("ffmpeg", ["-nostdin", "-y", "-v", "error", "-xerror", ...localInput, "-i", input.narrationPath,
      "-stream_loop", "-1", "-t", duration, ...localInput, "-i", input.bedPath,
      "-filter_threads", "1", "-filter_complex_threads", "1", "-filter_complex", graph, "-map", "[output]", "-vn", "-sn", "-dn", "-map_metadata", "-1", "-ar", String(sampleRate), "-ac", "2", "-threads", "1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-c:a", "pcm_f32le", rawPath,
    ], { timeoutMs, label: "Story bed mix" });
    await checkCancelled();
    const sourceMeasurement = await measureLoudness(rawPath);
    if (!usableMeasurement(sourceMeasurement)) throw new Error("Story music mix loudness measurement failed");
    await checkCancelled();
    await runProcess("ffmpeg", ["-nostdin", "-y", "-v", "error", "-xerror", ...localInput, "-i", rawPath,
      "-map", "0:a:0", "-filter_threads", "1", "-af", `${normalizationFilter(sourceMeasurement, releaseTargets)},${exactLength}`,
      "-t", duration, "-vn", "-sn", "-dn", "-map_metadata", "-1", "-ar", String(sampleRate), "-ac", "2", "-threads", "1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-c:a", "aac", "-b:a", "160k", audioPath,
    ], { timeoutMs, label: "Story music normalized audio" });
    await checkCancelled();
    const output = await audioProbe(audioPath);
    if (output.stream.codec_name !== "aac" || output.stream.channels !== 2 || Number(output.stream.sample_rate) !== sampleRate || Math.abs(output.durationMs - input.totalMs) > 2) {
      throw new Error("Story music mix encoded geometry or duration mismatch");
    }
    const measurement = await measureLoudness(audioPath);
    if (!usableMeasurement(measurement) || measurement.truePeakDBTP > MIX_TARGETS.truePeakDBTP ||
      Math.abs(measurement.integratedLUFS - MIX_TARGETS.integratedLUFS) > 2) {
      throw new Error("Story music mix encoded loudness or true peak outside delivery targets");
    }
    await checkCancelled();
    succeeded = true;
    return { audioPath, measurement, sourceMeasurement };
  } finally {
    // A failed/cancelled mix cannot leave publishable-looking partial bytes.
    if (succeeded) await fs.rm(rawPath, { force: true });
    else await fs.rm(work, { recursive: true, force: true });
  }
}
