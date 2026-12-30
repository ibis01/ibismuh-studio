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
import { SPEECH_FIRST_MIX_RECIPE, type StudioMixRecipe } from "./studio-music-contract";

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
  cues?: { path: string; gain: number; startSample: number; endSample: number; sourceSamples: number; transitionSamples: number }[];
  mix: StudioMusicMix;
  /** Explicit bound recipe; absence retains the existing mixer byte path. */
  mixRecipe?: StudioMixRecipe;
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
  speechFirst?: { recipe: StudioMixRecipe; stereoSource: LoudnessMeasurement; leveledVoice: LoudnessMeasurement };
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
  if (input.mixRecipe !== undefined && (input.mixRecipe !== SPEECH_FIRST_MIX_RECIPE ||
      input.cues !== undefined || mix.gain <= 0 || mix.duckIntensity === "off" || totalMs < 1000)) {
    throw new Error("Speech-first requires a measured single bed with positive gain and enabled ducking");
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

/** Reject unusable source before the creator can approve the opt-in. The
 * actual leveled stem is measured again in stereo at mix time. */
export async function assertSpeechFirstNarration(file:string,totalMs:number):Promise<void>{
  if(!Number.isInteger(totalMs)||totalMs<1000||totalMs>maxDurationMs)throw Error("Speech-first requires a bounded measured narration clock");
  const voice=await audioProbe(file);
  if(Math.abs(voice.durationMs-totalMs)>50)throw Error("Speech-first narration duration differs from the measured clock");
  if(!usableMeasurement(await measureLoudness(file)))throw Error("Speech-first narration is silent or cannot be measured");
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
  if (!input.cues) await audioProbe(input.bedPath);
  else {
    const cues = input.cues;
    if (cues.length < 2 || cues.length > 3 || cues[0].startSample !== 0 || cues.at(-1)?.endSample !== input.totalMs*48 ||
        cues.some((c,i) => ![c.startSample,c.endSample,c.sourceSamples,c.transitionSamples].every(Number.isSafeInteger) ||
          c.endSample-c.startSample < 96000 || (i > 0 && c.startSample !== cues[i-1].endSample) ||
          c.transitionSamples !== (i===cues.length-1 ? 0 : 24000) || c.sourceSamples !== c.endSample-c.startSample+c.transitionSamples ||
          !Number.isFinite(c.gain) || c.gain < 0 || c.gain > 1))
      throw new Error("Invalid measured Story cue clock");
    for (const c of cues) {
      const probe = await audioProbe(c.path);
      if (Math.floor(probe.durationMs*48 + 0.00001) < c.sourceSamples) throw new Error("Story cue source is too short; no implicit loop");
    }
  }
  // The measured Story clock may be rounded to a video frame boundary. A
  // sub-frame trim is allowed, never truncating a materially longer voice.
  if (voice.durationMs > input.totalMs + 50) throw new Error("Story music mix would truncate narration");
  if(input.mixRecipe===SPEECH_FIRST_MIX_RECIPE&&Math.abs(voice.durationMs-input.totalMs)>50)
    throw Error("Speech-first narration duration differs from the measured clock");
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
  let graph = [
    `[0:a]aresample=${sampleRate},${exactLength}[narration]`,
    voiceSplitChain().replace("[0:a]", "[narration]"),
    bedFilter,
    duckChain(input.mix.duckIntensity), mixTail(),
    `[mix]aresample=${sampleRate},${exactLength}[output]`,
  ].join(";");
  let succeeded = false;
  let speechFirst:StudioMusicMixResult["speechFirst"];
  let voicePath=input.narrationPath;
  try {
    await checkCancelled();
    if(input.mixRecipe===SPEECH_FIRST_MIX_RECIPE){
      // Measure the actual stereo signal BEFORE sidechain and bed gain.
      // Otherwise a quiet voice can fail to trigger the absolute ducking
      // thresholds while the combined mix still passes integrated LUFS.
      const stereo=path.join(work,"speech-first-stereo.wav"),leveled=path.join(work,"speech-first-leveled.wav");
      await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror",...localInput,"-i",voicePath,"-map","0:a:0",
        "-filter_threads","1","-af",`aresample=${sampleRate},aformat=channel_layouts=stereo,${exactLength}`,"-ar",String(sampleRate),"-ac","2","-threads","1","-fflags","+bitexact","-flags:a","+bitexact","-c:a","pcm_f32le",stereo],{timeoutMs,label:"Speech-first stereo source"});
      await checkCancelled();
      const stereoSource=await measureLoudness(stereo);
      if(!usableMeasurement(stereoSource))throw Error("Speech-first narration is silent or cannot be measured");
      await checkCancelled();
      await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror",...localInput,"-i",stereo,"-map","0:a:0",
        "-filter_threads","1","-af",`${normalizationFilter(stereoSource,releaseTargets,{compensateLimiterLatency:true})},${exactLength}`,"-ar",String(sampleRate),"-ac","2","-threads","1","-fflags","+bitexact","-flags:a","+bitexact","-c:a","pcm_f32le",leveled],{timeoutMs,label:"Speech-first measured voice leveling"});
      await checkCancelled();
      const stem=await audioProbe(leveled);
      if(stem.stream.channels!==2||Number(stem.stream.sample_rate)!==sampleRate||Math.abs(stem.durationMs*48-samples)>0.05)
        throw Error("Speech-first leveled voice does not cover the exact sample clock");
      const leveledVoice=await measureLoudness(leveled);
      if(!usableMeasurement(leveledVoice)||Math.abs(leveledVoice.integratedLUFS-MIX_TARGETS.integratedLUFS)>2||
         leveledVoice.truePeakDBTP>MIX_TARGETS.truePeakDBTP)throw Error("Speech-first leveled narration is outside voice targets");
      speechFirst={recipe:SPEECH_FIRST_MIX_RECIPE,stereoSource,leveledVoice};
      voicePath=leveled;
      await checkCancelled();
    }
    let bedArgs = ["-stream_loop", "-1", "-t", duration, ...localInput, "-i", input.bedPath];
    if (input.cues) {
      // Materialize a bounded, sample-exact bed from verified local sources.
      // PCM duration is independently checked before voice mixing: a short
      // source must never be hidden by narration padding or AAC priming.
      const cueBed = path.join(work,"cue-bed.wav");
      const cueGraph: string[] = input.cues.map((c,i) =>
        `[${i}:a]aresample=${sampleRate},aformat=channel_layouts=stereo,atrim=end_sample=${c.sourceSamples},asetpts=N/SR/TB,volume=${c.gain.toFixed(6)}[cue${i}]`);
      for (let i=1;i<input.cues.length;i++) {
        cueGraph.push(`[${i===1?"cue0":"joined"+(i-1)}][cue${i}]acrossfade=ns=${input.cues[i-1].transitionSamples}:c1=qsin:c2=qsin[joined${i}]`);
      }
      await runProcess("ffmpeg", ["-nostdin","-y","-v","error","-xerror",...input.cues.flatMap(c=>[...localInput,"-i",c.path]),
        "-filter_complex_threads","1","-filter_complex",cueGraph.join(";"),"-map",`[joined${input.cues.length-1}]`,"-ar","48000","-ac","2","-c:a","pcm_f32le",cueBed], {timeoutMs,label:"Story cue crossfades"});
      const bed = await audioProbe(cueBed);
      if (Math.abs(bed.durationMs*48-samples)>0.05) throw new Error("Story cue bed does not cover exact sample clock");
      await checkCancelled();
      bedArgs = [...localInput,"-i",cueBed];
      graph = graph.replace(bedFilter, bedFilter.replace(/volume=[\d.]+/, "volume=1"));
    }
    await runProcess("ffmpeg", ["-nostdin", "-y", "-v", "error", "-xerror", ...localInput, "-i", voicePath,
      ...bedArgs,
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
    return { audioPath, measurement, sourceMeasurement, ...(speechFirst?{speechFirst}:{}) };
  } finally {
    // A failed/cancelled mix cannot leave publishable-looking partial bytes.
    if (succeeded) {
      await fs.rm(rawPath, { force: true });
      await fs.rm(path.join(work,"cue-bed.wav"), { force: true });
      if(speechFirst){
        await fs.rm(path.join(work,"speech-first-stereo.wav"),{force:true});
        await fs.rm(path.join(work,"speech-first-leveled.wav"),{force:true});
      }
    }
    else await fs.rm(work, { recursive: true, force: true });
  }
}
