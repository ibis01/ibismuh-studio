// studio-compositor.ts — ADR 0002: the studio lane's REAL compositor.
//
// THE LAW: the studio render's media stages (scene-render / audio-mix /
// final-compose) perform actual ffmpeg work through the same runProcess
// wrapper the video lane uses (proc.ts) — one rendering engine, no second
// one. A render is only complete when a validated MP4 exists in a
// per-attempt scratch dir; the caller durably stores it, checksums it, and
// persists the artifact metadata BEFORE any "ready" may be recorded.
//
// Supported output scope (declared, never silent): still-board composition —
// the scene's generated image when present, the lane's declared color-board
// fallback otherwise — with Ken-Burns camera motion when the scene declares
// a CameraPose, narration audio when a measured receipt exists, silent AAC
// otherwise. Draw-along / component animation / rig motion remain the video
// lane engines' capabilities and are NOT claimed here.
//
// The three exported functions map 1:1 onto the declared stages; each does
// its own work, its own cancel checks, and its own named failures. Scratch
// cleanup is the CALLER's law (one owner per attempt, success/failure/cancel).
// Everything is deterministic given the same inputs; no failure ever invents
// an artifact.

import { createHash } from "crypto";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { runProcess } from "./proc";
import { scratchDir } from "./storage";
import { RENDERER_VERSION } from "./planner-types";
import { measureLoudness, normalizationFilter, MIX_TARGETS } from "./audiomix";
import { writeStoryCaptionTrack } from "./story-caption-overlay";
import { storyCaptionLayout } from "./story-caption-style";
import type { StoryCaptionCue } from "./story-caption-style";
import { allocateStoryTransitionFrames, type StoryTransitionSpec, type StoryTransitionClock, type StorySceneFrames } from "./story-transition-clock";

/** Bounded-work guards — checked BEFORE any ffmpeg invocation (ADR 0002 D2). */
export const COMPOSE_LIMITS = {
  maxScenes: 60,
  maxSceneMs: 30_000,
  maxTotalMs: 600_000,
  maxWidth: 1920,
  maxHeight: 1080,
} as const;

/** ffmpeg settings — identical for every segment so the concat demuxer can copy. */
const X264_ARGS = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"];

/** The declared color-board palette (the planner's gradient-board fallback floor). */
const BOARD_COLORS = ["1a1a2e", "16213e", "0f3460", "1f2933", "253237", "2b1b2c"] as const;

export interface ComposeSceneInput {
  sceneRef: string;
  durationMs: number;
  /** Explicit incoming Story transition (omitted for legacy hard cut). */
  transition?: StoryTransitionSpec;
  /** Resolved local image path (safeAssetPath) or null → declared color board. */
  imagePath: string | null;
  /** Rights-verified silent stock clip, trimmed from its start (never looped). */
  videoPath?: string;
  /** Bound Story-library image dimensions. Camera rectangles are normalized source coordinates. */
  storySourceSize?: { width: number; height: number };
  /** Declared Ken-Burns rect pair (normalized 0..1) or null → still frame. */
  camera: {
    start: { x: number; y: number; w: number; h: number };
    end: { x: number; y: number; w: number; h: number };
    easing: "smooth" | "linear";
  } | null;
}

export interface ComposeContext {
  jobId: string;
  width: number;
  height: number;
  fps: number;
  scenes: ComposeSceneInput[];
  /** Measured narration WAV path (safeAssetPath) or null → silent mix. */
  narrationPath: string | null;
  /** Story delivery loudness contract; other lanes preserve their existing mix. */
  normalizeStoryNarration?: boolean;
  /** Present only for explicitly requested Story visible-caption MP4s. */
  storyCaptions?: StoryCaptionCue[];
  /** Explicit Story-only cumulative frame/visual fade contract; absent retains legacy lanes. */
  storyTransitions?: boolean;
  /** Called before each scene's ffmpeg run; throwing aborts (cancel law). */
  checkCancelled: () => Promise<void>;
  onSceneDone: (done: number, total: number) => Promise<void>;
}

export interface ValidationCheck {
  id: string;
  pass: boolean;
  detail: string;
}

export interface ComposeResult {
  /** The validated final MP4 (inside the attempt scratch dir — caller stores it). */
  finalPath: string;
  bytes: number;
  sha256: string;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: "h264";
  audioCodec: "aac";
  container: "mp4";
  validation: { passed: boolean; checks: ValidationCheck[] };
  rendererVersion: string;
}

/** Scratch root for one compose attempt — the caller removes it when done. */
export function composeScratchDir(jobId: string): string {
  return scratchDir(`studio-compose-${jobId}`);
}

function clampDims(width: number, height: number): { width: number; height: number } {
  // Even dimensions (x264/yuv420p law) bounded by the COMPOSE_LIMITS ceiling.
  const scale = Math.min(1, COMPOSE_LIMITS.maxWidth / Math.max(1, width), COMPOSE_LIMITS.maxHeight / Math.max(1, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

function num(v: number, fallback: number): string {
  return Number.isFinite(v) ? String(v) : String(fallback);
}

/** Story-only frame allocation is shared by preparation, rendering and
 * final assembly; no independent per-scene rounding in the selected lane. */
function storyClock(ctx: ComposeContext, fps: number): StoryTransitionClock | null {
  if (!ctx.storyTransitions) {
    if (ctx.scenes.some((scene) => scene.transition !== undefined)) throw new Error("studio-compose: Story transition supplied outside its explicit render contract");
    return null;
  }
  return allocateStoryTransitionFrames(ctx.scenes.map((scene) => scene.durationMs), fps, ctx.scenes.map((scene) => scene.transition));
}

/** Validate the source-normalized geometry used by the Story preview and
 * compositor. Camera rectangles must describe the actual output-aspect crop,
 * not a stretched image or the legacy output-coordinate approximation. */
function validateStoryVisualInputs(ctx: ComposeContext, clock: StoryTransitionClock, dims: {width:number;height:number}): void {
  for (let i=0;i<ctx.scenes.length;i++) {
    const scene=ctx.scenes[i];
    if (clock.scenes[i].fadeFrames>0 && (!scene.imagePath || scene.videoPath || !ctx.scenes[i-1].imagePath || ctx.scenes[i-1].videoPath)) throw new Error("studio-compose: Story fade requires bound still images in both adjacent scenes; stock clips support hard cuts only");
    if (scene.videoPath && scene.camera) throw new Error("studio-compose: Story stock clips cannot carry a still camera pose");
    if (scene.storySourceSize && (!Number.isInteger(scene.storySourceSize.width) || scene.storySourceSize.width<=0 || !Number.isInteger(scene.storySourceSize.height) || scene.storySourceSize.height<=0)) throw new Error("studio-compose: invalid Story source image dimensions");
    if (!scene.imagePath || !scene.camera) continue;
    const src=scene.storySourceSize;
    if (!src) throw new Error("studio-compose: Story camera transition requires actual source image dimensions");
    if (scene.camera.easing!=="smooth" && scene.camera.easing!=="linear") throw new Error("studio-compose: invalid Story camera easing");
    for (const rect of [scene.camera.start,scene.camera.end]) {
      if (![rect.x,rect.y,rect.w,rect.h].every(Number.isFinite) || rect.x<0 || rect.y<0 || rect.w<=0 || rect.h<=0 || rect.x+rect.w>1+1e-8 || rect.y+rect.h>1+1e-8 || Math.abs((rect.w*src.width/(rect.h*src.height))/(dims.width/dims.height)-1)>0.02) throw new Error("studio-compose: Story camera crop is outside source geometry or incompatible with output aspect");
    }
  }
}

async function verifyStoryImageSize(scene: ComposeSceneInput): Promise<void> {
  if (!scene.imagePath || !scene.storySourceSize) return;
  const result=await runProcess("ffprobe",["-v","error","-show_entries","stream=codec_type,width,height","-of","json",scene.imagePath],{timeoutMs:20_000,label:"Story source image dimensions"});
  const video=(JSON.parse(result.stdout) as {streams?: {codec_type?:string;width?:number;height?:number}[]}).streams?.find(s=>s.codec_type==="video");
  if (video?.width!==scene.storySourceSize.width || video?.height!==scene.storySourceSize.height) throw new Error(`studio-compose: Story source image dimensions mismatch for ${scene.sceneRef}`);
}

/** Validate the compose inputs and prepare the attempt scratch dir. */
export function prepareCompose(ctx: ComposeContext): { scratch: string; dims: { width: number; height: number }; fps: number; totalMs: number } {
  if (!ctx.scenes.length) throw new Error("studio-compose: the plan declares zero scenes — nothing to compose");
  if (ctx.scenes.length > COMPOSE_LIMITS.maxScenes) {
    throw new Error(`studio-compose: ${ctx.scenes.length} scenes exceeds the ${COMPOSE_LIMITS.maxScenes}-scene limit`);
  }
  const totalMs = ctx.scenes.reduce((sum, s) => sum + s.durationMs, 0);
  if (totalMs > COMPOSE_LIMITS.maxTotalMs) {
    throw new Error(`studio-compose: ${totalMs}ms total exceeds the ${COMPOSE_LIMITS.maxTotalMs}ms limit`);
  }
  for (const s of ctx.scenes) {
    if (!(s.durationMs >= 200) || s.durationMs > COMPOSE_LIMITS.maxSceneMs) {
      throw new Error(`studio-compose: scene ${s.sceneRef} duration ${s.durationMs}ms is outside [200, ${COMPOSE_LIMITS.maxSceneMs}]`);
    }
    if (s.videoPath && (s.imagePath || !fs.existsSync(s.videoPath))) {
      throw new Error(`studio-compose: scene ${s.sceneRef} stock video is missing or ambiguously bound`);
    }
    if (s.imagePath && !fs.existsSync(s.imagePath)) {
      throw new Error(`studio-compose: scene ${s.sceneRef} image file is missing on disk — regenerate the asset`);
    }
  }
  const dims = clampDims(ctx.width, ctx.height);
  const fps = Math.min(Math.max(1, Math.round(ctx.fps || 30)), 60);
  const clock=storyClock(ctx, fps); // reject invalid Story transitions before ffmpeg/scratch
  if (clock) validateStoryVisualInputs(ctx,clock,dims);
  const scratch = composeScratchDir(ctx.jobId);
  fs.mkdirSync(scratch, { recursive: true });
  return { scratch, dims, fps, totalMs };
}

/** One scene → one h264 segment with identical encoding params (concat-safe). */
async function renderSceneSegment(
  scene: ComposeSceneInput,
  sceneIndex: number,
  dims: { width: number; height: number },
  fps: number,
  outPath: string,
  allocatedFrames?: number,
): Promise<void> {
  const frames = allocatedFrames ?? Math.max(1, Math.round((scene.durationMs / 1000) * fps));
  const durSec = allocatedFrames === undefined ? (scene.durationMs / 1000).toFixed(3) : (frames / fps).toFixed(9);

  if (scene.videoPath) {
    // Trim only real decoded footage; shorter clips must be replaced, never
    // stretched, looped or filled with a still/board. Strip all non-video
    // streams as a second defense even though reusable derivatives are silent.
    const input = await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", scene.videoPath], { timeoutMs: 20_000, label: `studio-compose stock probe ${sceneIndex}` });
    const info = JSON.parse(input.stdout) as { streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }[]; format?: { duration?: string; format_name?: string } };
    const streams = info.streams ?? [];
    const video = streams.find((stream) => stream.codec_type === "video");
    const seconds = Number(video?.duration ?? info.format?.duration);
    if (!video || video.codec_name !== "h264" || !info.format?.format_name?.includes("mp4") || streams.length !== 1 || streams.some((stream) => stream.codec_type !== "video") || !video.width || !video.height || video.width > 3840 || video.height > 3840 || !Number.isFinite(seconds) || seconds + 0.001 < frames / fps) {
      throw new Error(`studio-compose: stock video for ${scene.sceneRef} is not a silent H.264 MP4 or does not cover ${frames / fps}s`);
    }
    const vf = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},setsar=1,fps=${fps},format=yuv420p`;
    await runProcess("ffmpeg", ["-y", "-i", scene.videoPath, "-map", "0:v:0", "-vf", vf, "-r", String(fps), "-frames:v", String(frames), ...X264_ARGS, "-an", "-sn", "-dn", outPath], { timeoutMs: 120_000, label: `studio-compose stock scene ${sceneIndex}` });
    const output = await runProcess("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,nb_frames,width,height,r_frame_rate", "-of", "json", outPath], { timeoutMs: 20_000, label: `studio-compose stock output proof ${sceneIndex}` });
    const verified = (JSON.parse(output.stdout) as { streams?: { codec_type?: string; nb_frames?: string; width?: number; height?: number; r_frame_rate?: string }[] }).streams ?? [];
    const rendered = verified[0];
    if (verified.length !== 1 || rendered?.codec_type !== "video" || Number(rendered.nb_frames) !== frames || rendered.width !== dims.width || rendered.height !== dims.height || rendered.r_frame_rate !== `${fps}/1`) {
      throw new Error(`studio-compose: stock video scene ${scene.sceneRef} did not produce exactly ${frames} silent ${dims.width}x${dims.height}@${fps} frames`);
    }
    return;
  }

  if (scene.imagePath && fs.existsSync(scene.imagePath)) {
    // Ken Burns via zoompan: the declared rect pair is lerped across the
    // scene's frames. Supersample 2x so the pan does not jitter on the
    // per-frame crop; x/y are input-pixel expressions, z is 1/rect.w.
    // SINGLE input frame (no -loop): zoompan duplicates that one frame d
    // times and `on` counts 0..d-1 within it — a looped input would restart
    // the d-cycle per input frame and push the zoom past its target.
    const S = 2;
    const bigW = dims.width * S;
    const bigH = dims.height * S;
    const cam = scene.camera;
    let vf: string;
    if (cam && scene.storySourceSize && cam.start.w > 0 && cam.end.w > 0) {
      // Fit the un-distorted source onto a frame of the OUTPUT aspect, then
      // translate source-normalized camera rectangles into that padded frame.
      // The crop stays wholly inside the source; no pad pixels enter the shot.
      // Interpolate crop width (not inverse-width) and honor the same easing as canvas.
      const sw = scene.storySourceSize.width;
      const sh = scene.storySourceSize.height;
      const scale = Math.min(bigW / sw, bigH / sh);
      const fitW = Math.max(2, Math.round(sw * scale / 2) * 2);
      const fitH = Math.max(2, Math.round(sh * scale / 2) * 2);
      const dx = Math.floor((bigW - fitW) / 2);
      const dy = Math.floor((bigH - fitH) / 2);
      const p0 = `on/${Math.max(1, frames - 1)}`;
      const p = cam.easing === "linear" ? p0 : `if(lt(${p0},0.5),2*pow(${p0},2),1-pow(-2*${p0}+2,2)/2)`;
      const interp = (a: number, b: number) => `${a}+(${b}-${a})*${p}`;
      const x = `(${interp(cam.start.x, cam.end.x)})*${fitW}+${dx}`;
      const y = `(${interp(cam.start.y, cam.end.y)})*${fitH}+${dy}`;
      const z = `${bigW}/((${interp(cam.start.w, cam.end.w)})*${fitW})`;
      vf = `scale=${fitW}:${fitH},pad=${bigW}:${bigH}:${dx}:${dy},zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${dims.width}x${dims.height}:fps=${fps},format=yuv420p`;
      await runProcess("ffmpeg", ["-y", "-i", scene.imagePath, "-vf", vf, "-r", String(fps), "-frames:v", String(frames), ...X264_ARGS, "-an", outPath], { timeoutMs: 120_000, label: `studio-compose story ${sceneIndex}` });
      return;
    }
    if (cam && Number.isFinite(cam.start.w) && cam.start.w > 0 && cam.end.w > 0) {
      const d = frames;
      const p = `on/${Math.max(1, d - 1)}`;
      const z0 = 1 / Math.min(1, cam.start.w);
      const z1 = 1 / Math.min(1, cam.end.w);
      const x0 = Math.min(Math.max(cam.start.x, 0), 1);
      const x1 = Math.min(Math.max(cam.end.x, 0), 1);
      const y0 = Math.min(Math.max(cam.start.y, 0), 1);
      const y1 = Math.min(Math.max(cam.end.y, 0), 1);
      const zoomExpr = `${num(z0, 1)}+(${num(z1, 1)}-${num(z0, 1)})*${p}`;
      vf =
        `scale=${bigW}:${bigH}:force_original_aspect_ratio=increase,crop=${bigW}:${bigH},` +
        `zoompan=z='${zoomExpr}':x='(${x0}+(${x1}-${x0})*${p})*iw':y='(${y0}+(${y1}-${y0})*${p})*ih':d=${d}:s=${dims.width}x${dims.height}:fps=${fps},` +
        `format=yuv420p`;
      await runProcess(
        "ffmpeg",
        [
          "-y", "-i", scene.imagePath,
          "-vf", vf,
          "-r", String(fps), "-frames:v", String(frames),
          ...X264_ARGS,
          "-an",
          outPath,
        ],
        { timeoutMs: 120_000, label: `studio-compose scene ${sceneIndex}` },
      );
      return;
    }
    // Still frame (no camera pose declared): loop the still for the scene's
    // duration at the plan frame rate.
    vf = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},format=yuv420p`;
    await runProcess(
      "ffmpeg",
      [
        "-y", "-loop", "1", "-t", durSec, "-i", scene.imagePath,
        "-vf", vf,
        "-r", String(fps), "-frames:v", String(frames),
        ...X264_ARGS,
        "-an",
        outPath,
      ],
      { timeoutMs: 120_000, label: `studio-compose scene ${sceneIndex}` },
    );
    return;
  }

  // Declared color-board fallback (no image for this scene).
  const color = BOARD_COLORS[sceneIndex % BOARD_COLORS.length];
  await runProcess(
    "ffmpeg",
    [
      "-y", "-f", "lavfi", "-i", `color=c=0x${color}:s=${dims.width}x${dims.height}:r=${fps}:d=${durSec}`,
      "-frames:v", String(frames),
      ...X264_ARGS,
      "-an",
      outPath,
    ],
    { timeoutMs: 60_000, label: `studio-compose board ${sceneIndex}` },
  );
}

/**
 * STAGE scene-render — one real ffmpeg segment per scene, cancel-checked
 * before each scene, progress reported per scene. Fails named on the first
 * impossible scene (missing image file, out-of-limits duration).
 */
export async function renderStudioScenes(ctx: ComposeContext, scratch: string, dims: { width: number; height: number }, fps: number): Promise<void> {
  const clock = storyClock(ctx, fps);
  if (clock) validateStoryVisualInputs(ctx,clock,dims);
  for (let i = 0; i < ctx.scenes.length; i++) {
    await ctx.checkCancelled();
    const segment = path.join(scratch, `seg-${String(i).padStart(4, "0")}.mp4`);
    const frames = clock?.scenes[i].frameCount;
    if (clock) await verifyStoryImageSize(ctx.scenes[i]);
    await renderSceneSegment(ctx.scenes[i], i, dims, fps, segment, frames);
    if (frames !== undefined) await verifyStoryFrames(segment, dims, fps, frames, false);
    await ctx.onSceneDone(i + 1, ctx.scenes.length);
  }
}

/** Exact decoded frame counts and geometry are mandatory for the selected
 * Story clock; a shorter stock/board output may never be quietly stretched. */
async function verifyStoryFrames(file: string, dims: {width:number;height:number}, fps: number, frames: number, withAudio: boolean): Promise<void> {
  const result=await runProcess("ffprobe", ["-v","error","-show_entries","stream=codec_type,codec_name,nb_frames,width,height,r_frame_rate","-of","json",file], {timeoutMs:20_000,label:"Story exact frame proof"});
  const streams=(JSON.parse(result.stdout) as {streams?: {codec_type?:string;codec_name?:string;nb_frames?:string;width?:number;height?:number;r_frame_rate?:string}[]}).streams ?? [];
  const video=streams.find((stream)=>stream.codec_type==="video");
  const audio=streams.filter((stream)=>stream.codec_type==="audio");
  if (streams.length !== (withAudio ? 2 : 1) || audio.length !== (withAudio ? 1 : 0) || !video || video.codec_name!=="h264" || Number(video.nb_frames)!==frames || video.width!==dims.width || video.height!==dims.height || video.r_frame_rate!==`${fps}/1`) {
    throw new Error(`studio-compose: Story segment must carry exactly ${frames} ${dims.width}x${dims.height}@${fps} video frames and ${withAudio ? "one audio stream" : "no audio"}; got ${video?.nb_frames ?? "?"} ${video?.width ?? "?"}x${video?.height ?? "?"}@${video?.r_frame_rate ?? "?"}, ${streams.length} stream(s)`);
  }
}

/** Duration-preserving fade, no xfade overlap/acrossfade. Decode the real
 * previous FINAL uncaptioned frame into a held source; blend it with the
 * actual incoming frame at the same local timestamp, never freeze/skip the
 * incoming clip. The output remains exactly the incoming frame count. */
export function buildStoryFadeFilterGraph(previousFrames: number, window: StorySceneFrames, fps: number): string {
  // Blend ONLY the bounded fade head. Evaluating the per-pixel expression
  // over the whole incoming scene (even with alpha=1) makes a 22-second
  // 1080p still needlessly expensive. The untouched visual tail bypasses
  // blend, then concatenation restores the exact local CFR frame clock.
  if (window.fadeFrames < 2 || window.fadeFrames >= window.frameCount) throw new Error("studio-compose: Story fade head must leave an unchanged scene tail");
  const alpha = `clip((N-1)/${window.fadeFrames-1},0,1)`; // FFmpeg blend N is 1-based
  const filters = [
    `[0:v]trim=start_frame=${previousFrames-1}:end_frame=${previousFrames},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=${window.fadeFrames-1},setpts=N/(${fps}*TB),format=yuv420p[hold]`,
    "[1:v]split=2[headInput][tailInput]",
    `[headInput]trim=end_frame=${window.fadeFrames},setpts=N/(${fps}*TB),format=yuv420p[head]`,
    `[tailInput]trim=start_frame=${window.fadeFrames},setpts=N/(${fps}*TB),format=yuv420p[tail]`,
    `[hold][head]blend=all_expr='A*(1-${alpha})+B*${alpha}':shortest=1[fade]`,
    `[fade][tail]concat=n=2:v=1:a=0,setpts=N/(${fps}*TB)[v]`,
  ].join(";");
  return filters;
}

async function applyStoryFade(previous: string, incoming: string, destination: string, previousFrames: number, window: StorySceneFrames, dims:{width:number;height:number}, fps:number): Promise<void> {
  const filters=buildStoryFadeFilterGraph(previousFrames,window,fps);
  await runProcess("ffmpeg", ["-y","-threads","2","-i",previous,"-threads","2","-i",incoming,"-filter_complex_threads","1","-filter_complex",filters,"-map","[v]","-r",String(fps),"-frames:v",String(window.frameCount),...X264_ARGS,"-threads","2","-an","-sn","-dn",destination],{timeoutMs:120_000,label:"studio-compose Story visual fade"});
  await verifyStoryFrames(destination,dims,fps,window.frameCount,false);
}

/**
 * STAGE audio-mix — the narration track (real audio, resampled to 48 kHz
 * stereo AAC) or the declared silent mix at the composed total duration.
 */
export async function mixStudioAudio(ctx: ComposeContext, scratch: string, totalMs: number): Promise<string> {
  await ctx.checkCancelled();
  const audioPath = path.join(scratch, "audio.m4a");
  const durSec = (totalMs / 1000).toFixed(3);
  if (ctx.narrationPath && fs.existsSync(ctx.narrationPath)) {
    if (ctx.normalizeStoryNarration) {
      // Measure the SAME stereo signal sent to the delivery encoder. Measuring
      // a mono TTS file and then duplicating its channels would bias the result.
      const stereoPath = path.join(scratch, "story-narration-stereo.wav");
      await runProcess(
        "ffmpeg",
        ["-y", "-i", ctx.narrationPath, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", stereoPath],
        { timeoutMs: 120_000, label: "studio-compose stereo narration" },
      );
      await ctx.checkCancelled();
      const measured = await measureLoudness(stereoPath);
      await ctx.checkCancelled();
      // Reserve additional lossy-encode true-peak headroom. Reuse the shared
      // house two-pass loudnorm and limiter rather than inventing a gain law.
      const targets = { ...MIX_TARGETS, truePeakDBTP: -2 };
      await runProcess(
        "ffmpeg",
        ["-y", "-i", stereoPath, "-af", normalizationFilter(measured, targets), "-ac", "2", "-c:a", "aac", "-b:a", "160k", audioPath],
        { timeoutMs: 120_000, label: "studio-compose normalized Story narration" },
      );
      fs.rmSync(stereoPath, { force: true });
      return audioPath;
    }
    await runProcess(
      "ffmpeg",
      ["-y", "-i", ctx.narrationPath, "-af", "aresample=48000", "-ac", "2", "-c:a", "aac", "-b:a", "160k", audioPath],
      { timeoutMs: 120_000, label: "studio-compose narration mix" },
    );
    return audioPath;
  }
  await runProcess(
    "ffmpeg",
    ["-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", durSec, "-c:a", "aac", "-b:a", "96k", audioPath],
    { timeoutMs: 60_000, label: "studio-compose silent mix" },
  );
  return audioPath;
}

/** Streamed sha256 — the file never fully sits in memory (bounded buffers). */
async function sha256File(filePath: string): Promise<{ hash: string; bytes: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      hash.update(chunk);
    });
    stream.on("end", () => resolve());
    stream.on("error", reject);
  });
  return { hash: hash.digest("hex"), bytes };
}

/** The compositor's own probe contract — full stream + format entries (the
 *  shared qc.ts ffprobeJson narrows to stream fields + duration only). */
async function probeMedia(file: string): Promise<{
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
  format?: { duration?: string; format_name?: string };
}> {
  const probe = await runProcess(
    "ffprobe",
    [
      "-v", "error",
      "-show_entries", "stream=codec_type,codec_name,width,height",
      "-show_entries", "format=duration,format_name",
      "-of", "json",
      file,
    ],
    { timeoutMs: 60_000, label: "studio-compose probe" },
  );
  return JSON.parse(probe.stdout) as {
    streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
    format?: { duration?: string; format_name?: string };
  };
}

/** ffprobe validation of the composed artifact (ADR 0002 D2 — ready law). */
export async function validateComposedArtifact(
  finalPath: string,
  expect: { width: number; height: number; durationMs: number; audioCodec: "aac" },
): Promise<{ passed: boolean; checks: ValidationCheck[]; durationMs: number }> {
  const checks: ValidationCheck[] = [];
  const add = (id: string, pass: boolean, detail: string) => checks.push({ id, pass, detail });
  const stat = await fsp.stat(finalPath).catch(() => null);
  add("size", Boolean(stat && stat.size > 0), stat ? `${stat.size} bytes` : "file missing");

  let probe: NonNullable<Awaited<ReturnType<typeof probeMedia>>> = {};
  try {
    probe = await probeMedia(finalPath);
  } catch (err) {
    add("probe", false, `ffprobe failed: ${err instanceof Error ? err.message.slice(0, 200) : "unknown"}`);
    return { passed: false, checks, durationMs: 0 };
  }
  add("probe", true, "ffprobe answered");

  const formatName = probe.format?.format_name ?? "";
  add("container", formatName.includes("mp4"), `format_name=${formatName || "unknown"}`);

  const video = (probe.streams ?? []).find((s) => s.codec_type === "video");
  add("video-stream", Boolean(video && video.codec_name === "h264"), `codec=${video?.codec_name ?? "missing"}`);
  add(
    "dimensions",
    Boolean(video && video.width === expect.width && video.height === expect.height),
    `probe=${video?.width ?? "?"}x${video?.height ?? "?"} expect=${expect.width}x${expect.height}`,
  );

  const audio = (probe.streams ?? []).find((s) => s.codec_type === "audio");
  add("audio-stream", Boolean(audio && audio.codec_name === expect.audioCodec), `codec=${audio?.codec_name ?? "missing"}`);

  const durationSec = Number(probe.format?.duration ?? NaN);
  const durationMs = Number.isFinite(durationSec) ? Math.round(durationSec * 1000) : 0;
  const tolerance = Math.max(1500, Math.round(expect.durationMs * 0.05));
  add(
    "duration",
    Number.isFinite(durationSec) && Math.abs(durationMs - expect.durationMs) <= tolerance,
    `probe=${durationMs}ms expect=${expect.durationMs}ms tolerance=${tolerance}ms`,
  );

  return { passed: checks.every((c) => c.pass), checks, durationMs };
}

/**
 * STAGE final-compose — concat the attempt's segments, mux the audio track
 * (+faststart), then ffprobe-validate BEFORE returning. A failed validation
 * is a failed compose — no partial artifact is ever returned.
 */
export async function finalizeStudioArtifact(ctx: ComposeContext, scratch: string, dims: { width: number; height: number }, fps: number, totalMs: number, audioPath: string): Promise<ComposeResult> {
  await ctx.checkCancelled();
  const finalPath = path.join(scratch, "final.mp4");

  const listPath = path.join(scratch, "concat.txt");
  const lines: string[] = [];
  const clock = storyClock(ctx, fps);
  if (clock) validateStoryVisualInputs(ctx,clock,dims);
  if (ctx.storyCaptions && !ctx.storyCaptions.length) throw new Error("Story visible caption render has no validated cues");
  let sceneStartMs = 0;
  for (let i = 0; i < ctx.scenes.length; i++) {
    await ctx.checkCancelled();
    const scene=ctx.scenes[i], sceneEndMs=sceneStartMs+scene.durationMs;
    const window=clock?.scenes[i];
    const frameCount=window?.frameCount ?? Math.max(1,Math.round(scene.durationMs*fps/1000));
    let seg = path.join(scratch, `seg-${String(i).padStart(4, "0")}.mp4`);
    if (!fs.existsSync(seg)) throw new Error(`studio-compose: scene segment ${i} is missing from the attempt scratch — compose aborted`);
    // Recheck retained raw segments here as well: a resumed/cached assembly
    // must never inherit a pre-TR01 independently rounded frame count.
    if (window) await verifyStoryFrames(seg,dims,fps,frameCount,false);
    if (window && window.fadeFrames > 0) {
      const previous=path.join(scratch,`seg-${String(i-1).padStart(4,"0")}.mp4`);
      const previousWindow=clock?.scenes[i-1];
      if (!previousWindow || !fs.existsSync(previous)) throw new Error("studio-compose: Story fade previous scene missing");
      const destination=path.join(scratch,`faded-seg-${String(i).padStart(4,"0")}.mp4`);
      await applyStoryFade(previous,seg,destination,previousWindow.frameCount,window,dims,fps);
      seg=destination;
      await ctx.checkCancelled();
    }
    if (ctx.storyCaptions) {
      // Keep each filter graph strictly within one decoded scene. A mixed
      // image/video concat can reinitialize on pixel format/color metadata
      // changes and silently discard secondary caption frames. Local cue
      // clocks keep the last frame of every shot and the first of the next.
      const localCues=window ? ctx.storyCaptions.flatMap(c=>{
        // Quantize the GLOBAL cue boundary once, then intersect the scene's
        // allocated frames. Captions are never included in the previous held
        // picture or crossfaded. A cue crossing the cut changes only at its
        // own measured boundary, not at a separately rounded scene clock.
        const start=Math.max(window.startFrame,Math.round(c.startMs*fps/1000));
        const end=Math.min(window.startFrame+window.frameCount,Math.round(c.endMs*fps/1000));
        return end>start ? [{text:c.text,startMs:(start-window.startFrame)*1000/fps,endMs:(end-window.startFrame)*1000/fps}] : [];
      }) : ctx.storyCaptions
        .filter(c=>c.startMs<sceneEndMs && c.endMs>sceneStartMs)
        .map(c=>({text:c.text,startMs:Math.max(0,c.startMs-sceneStartMs),endMs:Math.min(scene.durationMs,c.endMs-sceneStartMs)}));
      if (localCues.length) {
        const subdir=path.join(scratch,`caption-track-${String(i).padStart(4,"0")}`);
        await fsp.mkdir(subdir,{recursive:true});
        const overlay=await writeStoryCaptionTrack(subdir,localCues,dims,fps,window ? frameCount*1000/fps : scene.durationMs);
        const panel=storyCaptionLayout(dims.width,dims.height);
        const destination=path.join(scratch,`captioned-seg-${String(i).padStart(4,"0")}.mp4`);
        await runProcess("ffmpeg",[
          "-y","-threads","2","-i",seg,"-threads","1","-f","concat","-safe","0","-i",overlay,
          "-filter_complex_threads","1","-filter_complex",`[0:v]format=yuv420p[base];[1:v]format=rgba[cap];[base][cap]overlay=x=${panel.boxX}:y=${panel.boxY}:eof_action=repeat:repeatlast=1[v]`,
          "-map","[v]","-frames:v",String(frameCount),...X264_ARGS,"-threads","2","-an","-sn","-dn",destination,
        ],{timeoutMs: 120_000,label:`studio-compose visible captions scene ${i}`});
        if (window) await verifyStoryFrames(destination,dims,fps,frameCount,false);
        seg=destination;
      }
    }
    lines.push(`file '${seg.replace(/'/g, "'\\''")}'`);
    if (window) lines.push(`duration ${(window.frameCount/fps).toFixed(9)}`);
    sceneStartMs=sceneEndMs;
  }
  await fsp.writeFile(listPath, lines.join("\n") + "\n", "utf8");
  await runProcess("ffmpeg",[
    "-y","-f","concat","-safe","0","-i",listPath,"-i",audioPath,
    "-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","copy","-movflags","+faststart",finalPath,
  ],{timeoutMs:120_000,label:"studio-compose final"});

  if (clock) await verifyStoryFrames(finalPath,dims,fps,clock.totalFrames,true);
  const validation = await validateComposedArtifact(finalPath, {
    width: dims.width,
    height: dims.height,
    durationMs: totalMs,
    audioCodec: "aac",
  });
  if (!validation.passed) {
    const failed = validation.checks.filter((c) => !c.pass).map((c) => `${c.id} (${c.detail})`).join(", ");
    throw new Error(`studio-compose: artifact validation failed — ${failed}`);
  }
  const { hash, bytes } = await sha256File(finalPath);

  return {
    finalPath,
    bytes,
    sha256: hash,
    durationMs: validation.durationMs,
    width: dims.width,
    height: dims.height,
    fps,
    videoCodec: "h264",
    audioCodec: "aac",
    container: "mp4",
    validation: { passed: true, checks: validation.checks },
    rendererVersion: RENDERER_VERSION,
  };
}
