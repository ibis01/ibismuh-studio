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
  cues?: { path: string; gain: number; startSample: number; endSample: number; sourceSamples: number; transitionSamples: number }[];
  mix: StudioMusicMix;
  /** Measured Story timeline length, rounded to integral milliseconds. */
  totalMs: number;
  scratch: string;
  checkCancelled?: () => Promise<void>;
}

/** SND01 explicit scene ambience: 48k decoded PCM and exact authored
 * narration-clock windows. Source length is a verified full-file count. */
export interface StudioAmbienceCue {
  path: string;
  gain: number;
  startSample: number;
  endSample: number;
  sourceStartSample: number;
  sourceSamples: number;
  fadeInSamples: number;
  fadeOutSamples: number;
}
export interface StudioSoundMixInput {
  narrationPath: string;
  totalMs: number;
  scratch: string;
  ambienceCues: StudioAmbienceCue[];
  music?: Pick<StudioMusicMixInput,"bedPath"|"mix"|"cues">;
  checkCancelled?: () => Promise<void>;
}
export const STUDIO_AMBIENCE_MAX_GAIN = 0.12;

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

/** Strict SND01 PCM source receipt, never infer samples from a rounded
 * format duration or permit a network protocol/extra stream. */
async function ambienceSourceSamples(file:string):Promise<number> {
  if(!path.isAbsolute(file)||!(await fs.stat(/*turbopackIgnore: true*/ file)).isFile())throw new Error("Story ambience requires local PCM WAV");
  const result=await runProcess("ffprobe",["-v","error",...localInput,"-show_streams","-show_format","-of","json",file],{timeoutMs:30000,label:"Story ambience exact PCM probe"});
  const p=JSON.parse(result.stdout) as {streams?:{codec_type?:string;codec_name?:string;channels?:number;sample_rate?:string;time_base?:string;duration_ts?:number|string}[];format?:{format_name?:string}};
  const streams=p.streams??[],audio=streams[0],count=Number(audio?.duration_ts);
  if(p.format?.format_name!=="wav"||streams.length!==1||audio.codec_type!=="audio"||!["pcm_s16le","pcm_s24le","pcm_f32le"].includes(audio.codec_name??"")||![1,2].includes(audio.channels??0)||audio.sample_rate!=="48000"||audio.time_base!=="1/48000"||!Number.isSafeInteger(count)||count<1||count>60*sampleRate)throw new Error("Story ambience requires exact finite 48 kHz PCM WAV");
  // PCM RIFF headers alone are not proof of decoded coverage. Check every
  // audio frame's sample count so a truncated/corrupt file cannot be hidden
  // by the program-length pad later in the mix graph.
  const decoded=await runProcess("ffprobe",["-v","error",...localInput,"-select_streams","a:0","-show_entries","frame=nb_samples","-show_frames","-of","json",file],{timeoutMs:30000,label:"Story ambience decoded sample proof"});
  const frames=(JSON.parse(decoded.stdout) as {frames?:{nb_samples?:number|string}[]}).frames??[];
  const counts=frames.map(f=>Number(f.nb_samples));
  if(decoded.stderr.trim()||!counts.length||counts.some(n=>!Number.isSafeInteger(n)||n<1)||counts.reduce((a,b)=>a+b,0)!==count)throw new Error("Story ambience decoded sample coverage differs from PCM receipt");
  return count;
}

function validateAmbience(cues:StudioAmbienceCue[],totalMs:number):void {
  const total=totalMs*48;
  if(!Number.isSafeInteger(totalMs)||totalMs<1||totalMs>600000||!Array.isArray(cues)||cues.length<1||cues.length>60)throw new Error("Invalid bounded Story ambience clock");
  let previousEnd=0;
  for(const c of cues){
    if(!c||![c.startSample,c.endSample,c.sourceStartSample,c.sourceSamples,c.fadeInSamples,c.fadeOutSamples].every(Number.isSafeInteger))throw new Error("Invalid Story ambience sample offsets");
    const n=c.endSample-c.startSample,cap=Math.min(24000,Math.floor(n/2));
    if(c.startSample<previousEnd||c.endSample>total||n<1||c.sourceStartSample<0||c.sourceSamples<1||c.sourceSamples>60*sampleRate||c.sourceStartSample+n>c.sourceSamples||!Number.isFinite(c.gain)||c.gain<=0||c.gain>STUDIO_AMBIENCE_MAX_GAIN||c.fadeInSamples<0||c.fadeOutSamples<0||c.fadeInSamples>cap||c.fadeOutSamples>cap)throw new Error("Invalid Story ambience window, gain, fade or source coverage");
    previousEnd=c.endSample;
  }
}

/** Sample-exact unnormalized ambience stem chain; exported for the
 * nonmusical fixture test. Each explicit cue has one finite source slice,
 * sample-aligned fades, silence outside its measured scene window, no loop.
 * Inputs are verified before invoking FFmpeg by renderStudioSoundMix. */
export function buildStudioAmbienceGraph(cues:StudioAmbienceCue[],totalMs:number,firstInput:number):string {
  validateAmbience(cues,totalMs);
  if(!Number.isSafeInteger(firstInput)||firstInput<1)throw new Error("Invalid Story ambience input index");
  const graph=cues.map((c,i)=>{
    const n=c.endSample-c.startSample;
    return `[${firstInput+i}:a]aformat=sample_fmts=flt:channel_layouts=stereo,atrim=start_sample=${c.sourceStartSample}:end_sample=${c.sourceStartSample+n},asetpts=N/SR/TB,volume=${c.gain.toFixed(6)}${c.fadeInSamples?`,afade=t=in:ss=0:ns=${c.fadeInSamples}`:""}${c.fadeOutSamples?`,afade=t=out:ss=${n-c.fadeOutSamples}:ns=${c.fadeOutSamples}`:""},adelay=${c.startSample}S:all=1[amb${i}]`;
  });
  const joined=cues.map((_,i)=>`[amb${i}]`).join("");
  graph.push(`${joined}${cues.length===1?"anull":`amix=inputs=${cues.length}:duration=longest:normalize=0`},apad,atrim=end_sample=${totalMs*48},asetpts=N/SR/TB[ambience]`);
  return graph.join(";");
}

function usableMeasurement(value: LoudnessMeasurement | null): value is LoudnessMeasurement {
  return value !== null && Object.values(value).every(Number.isFinite);
}

/** Exact whole-project audio mix. Preview callers must trim THIS normalized
 * mix after rendering it, not normalize a preview window independently.
 * No other renderer lane is involved and no effects besides bed fades,
 * gain, ducking and the shared normalization are applied. */
export async function renderStudioMusicMix(input: StudioMusicMixInput): Promise<StudioMusicMixResult> {
  return renderStudioMixCore(input,input,[]);
}
/** Native Story ambience, optional already-approved AU01/AU02 music, and
 * dry narration are mixed as raw PCM BEFORE one final normalization pass.
 * Empty/off remains exclusively the previous pathways. */
export async function renderStudioSoundMix(input:StudioSoundMixInput):Promise<StudioMusicMixResult> {
  validateAmbience(input.ambienceCues,input.totalMs);
  return renderStudioMixCore(input,input.music,input.ambienceCues);
}

async function renderStudioMixCore(input:Pick<StudioMusicMixInput,"narrationPath"|"totalMs"|"scratch"|"checkCancelled">,music:Pick<StudioMusicMixInput,"bedPath"|"mix"|"cues">|undefined,ambienceCues:StudioAmbienceCue[]):Promise<StudioMusicMixResult> {
  if(music)validate({...input,bedPath:music.bedPath,mix:music.mix,cues:music.cues});
  const checkCancelled = input.checkCancelled ?? (async () => {});
  await checkCancelled();
  const voice = await audioProbe(input.narrationPath);
  if (music && !music.cues) await audioProbe(music.bedPath);
  else if(music?.cues) {
    const cues = music.cues;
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
  if(ambienceCues.length) {
    const checked=new Map<string,number>();
    for(const cue of ambienceCues){
      await checkCancelled();
      let verified=checked.get(cue.path);
      if(verified===undefined){verified=await ambienceSourceSamples(cue.path);checked.set(cue.path,verified);}
      if(verified!==cue.sourceSamples)throw new Error("Story ambience source sample count differs from approved receipt");
    }
  }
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
  let bedFilter="";
  let graph:string;
  if(music){
    const fades = clampFadesToLength(music.mix.fadeInSec, music.mix.fadeOutSec, totalSec);
    const bed = bedChain({ totalSec, gain: music.mix.gain, ...fades });
    bedFilter = bed
      .replace(music.mix.fadeInSec === 0 ? /,afade=t=in:d=[\d.]+/ : /$^/, "")
      .replace(music.mix.fadeOutSec === 0 ? /,afade=t=out:st=[\d.]+:d=[\d.]+/ : /$^/, "");
    if(!ambienceCues.length){
      // Byte-for-byte existing AU01/AU02 graph, options, and source path.
      graph = [
        `[0:a]aresample=${sampleRate},${exactLength}[narration]`,
        voiceSplitChain().replace("[0:a]", "[narration]"),
        bedFilter,
        duckChain(music.mix.duckIntensity), mixTail(),
        `[mix]aresample=${sampleRate},${exactLength}[output]`,
      ].join(";");
    }else{
      graph=[
        `[0:a]aresample=${sampleRate},${exactLength}[narration]`,
        "[narration]aformat=channel_layouts=stereo,asplit=3[voice][sc][asc]",
        bedFilter,duckChain(music.mix.duckIntensity),
        buildStudioAmbienceGraph(ambienceCues,input.totalMs,2),
        duckChain("strong","ambience","asc","aduck"),
        "[voice][mduck][aduck]amix=inputs=3:duration=first:normalize=0:weights='1 1 1'[mix]",
        `[mix]aresample=${sampleRate},${exactLength}[output]`,
      ].join(";");
    }
  }else{
    graph=[
      `[0:a]aresample=${sampleRate},${exactLength}[narration]`,
      "[narration]aformat=channel_layouts=stereo,asplit=2[voice][asc]",
      buildStudioAmbienceGraph(ambienceCues,input.totalMs,1),
      duckChain("strong","ambience","asc","aduck"),
      "[voice][aduck]amix=inputs=2:duration=first:normalize=0:weights='1 1'[mix]",
      `[mix]aresample=${sampleRate},${exactLength}[output]`,
    ].join(";");
  }
  let succeeded = false;
  try {
    await checkCancelled();
    let bedArgs = music ? ["-stream_loop", "-1", "-t", duration, ...localInput, "-i", music.bedPath] : [];
    if (music?.cues) {
      // Materialize a bounded, sample-exact bed from verified local sources.
      // PCM duration is independently checked before voice mixing: a short
      // source must never be hidden by narration padding or AAC priming.
      const cueBed = path.join(work,"cue-bed.wav");
      const cueGraph: string[] = music.cues.map((c,i) =>
        `[${i}:a]aresample=${sampleRate},aformat=channel_layouts=stereo,atrim=end_sample=${c.sourceSamples},asetpts=N/SR/TB,volume=${c.gain.toFixed(6)}[cue${i}]`);
      for (let i=1;i<music.cues.length;i++) {
        cueGraph.push(`[${i===1?"cue0":"joined"+(i-1)}][cue${i}]acrossfade=ns=${music.cues[i-1].transitionSamples}:c1=qsin:c2=qsin[joined${i}]`);
      }
      await runProcess("ffmpeg", ["-nostdin","-y","-v","error","-xerror",...music.cues.flatMap(c=>[...localInput,"-i",c.path]),
        "-filter_complex_threads","1","-filter_complex",cueGraph.join(";"),"-map",`[joined${music.cues.length-1}]`,"-ar","48000","-ac","2","-c:a","pcm_f32le",cueBed], {timeoutMs,label:"Story cue crossfades"});
      const bed = await audioProbe(cueBed);
      if (Math.abs(bed.durationMs*48-samples)>0.05) throw new Error("Story cue bed does not cover exact sample clock");
      await checkCancelled();
      bedArgs = [...localInput,"-i",cueBed];
      graph = graph.replace(bedFilter, bedFilter.replace(/volume=[\d.]+/, "volume=1"));
    }
    await runProcess("ffmpeg", ["-nostdin", "-y", "-v", "error", "-xerror", ...localInput, "-i", input.narrationPath,
      ...bedArgs, ...ambienceCues.flatMap(c=>[...localInput,"-i",c.path]),
      "-filter_threads", "1", "-filter_complex_threads", "1", "-filter_complex", graph, "-map", "[output]", "-vn", "-sn", "-dn", "-map_metadata", "-1", "-ar", String(sampleRate), "-ac", "2", "-threads", "1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-c:a", "pcm_f32le", rawPath,
    ], { timeoutMs, label: ambienceCues.length ? "Story sound mix" : "Story bed mix" });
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
    if (succeeded) { await fs.rm(rawPath, { force: true }); await fs.rm(path.join(work,"cue-bed.wav"), { force: true }); }
    else await fs.rm(work, { recursive: true, force: true });
  }
}
