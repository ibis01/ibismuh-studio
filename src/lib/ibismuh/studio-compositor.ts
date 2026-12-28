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
import { CLASSIC_MEASURED_CAPTION_CONTRACT, CLASSIC_MEASURED_CAPTION_TIMING, classicCaptionFrameInterval, classicCaptionRunCues, type ClassicMeasuredCue } from "./classic-measured-captions";
import { buildTransitionGraphMulti, partitionByCuts, planBlendGroupsMulti, type TransitionSettings, TRANSITION_IDS } from "./transitions";
import { validateStoryMotionBinding, storyMotionGraph, type StoryMotionBinding } from "./story-motion-binding";
import { allocateStoryTransitionFrames, storyBlackIntervalIsIntentional, type StoryTransitionSpec, type StoryTransitionClock } from "./story-transition-clock";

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
// Cut-separated Story runs share one decoder-visible pixel/matrix/range/SAR
// contract BEFORE encoding. This prevents a stream-copy join from silently
// reinitializing downstream caption/sample filters on mixed still/stock.
// Keep the already-approved single contiguous overlap graph exactly intact.
const STORY_CUT_NORMALIZE = "scale=in_range=auto:out_range=tv:in_color_matrix=auto:out_color_matrix=bt709,format=yuv420p,setsar=1,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709";
const STORY_CUT_COLOR_ARGS = ["-color_range","tv","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-chroma_sample_location","left"];
function cutSeparatedStory(clock:StoryTransitionClock|null):boolean {
  return !!clock && clock.scenes.slice(1).some(w=>w.fadeFrames===0);
}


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
  /** Explicit approved legacy Smart Motion binding; existing camera is retained for Reset. */
  storyMotion?: StoryMotionBinding;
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
  /** Explicit opted local Classic burned captions. This marker does NOT
   * enable Story transitions or modify the clean scene renderer. */
  classicMeasuredCaptions?: ClassicMeasuredCue[];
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

function explicitMotionDims(ctx:ComposeContext,dims:{width:number;height:number}):boolean {
  return ctx.scenes.some(s=>s.storyMotion!==undefined)&&Number.isSafeInteger(dims.width)&&Number.isSafeInteger(dims.height)&&dims.width>=2&&dims.height>=2&&dims.width%2===0&&dims.height%2===0&&Math.max(dims.width,dims.height)<=1920&&Math.min(dims.width,dims.height)<=1080;
}

function num(v: number, fallback: number): string {
  return Number.isFinite(v) ? String(v) : String(fallback);
}

/** Story-only frame allocation is shared by preparation, rendering and
 * final assembly; no independent per-scene rounding in the selected lane. */
function storyClock(ctx: ComposeContext, fps: number): StoryTransitionClock | null {
  if (!ctx.storyTransitions) {
    if (ctx.scenes.some((scene) => scene.transition !== undefined || scene.storyMotion !== undefined)) throw new Error("studio-compose: Story transition or Smart Motion supplied outside its explicit render contract");
    return null;
  }
  return allocateStoryTransitionFrames(ctx.scenes.map((scene) => scene.durationMs), fps, ctx.scenes.map((scene) => scene.transition));
}

/** Validate the source-normalized geometry used by the Story preview and
 * compositor. Camera rectangles must describe the actual output-aspect crop,
 * not a stretched image or the legacy output-coordinate approximation. */
function validateStoryVisualInputs(ctx: ComposeContext, clock: StoryTransitionClock, dims: {width:number;height:number},boundaryIndex?:number): void {
  const from=boundaryIndex===undefined?0:boundaryIndex-1,to=boundaryIndex===undefined?ctx.scenes.length:boundaryIndex+1;
  for (let i=from;i<to;i++) {
    const scene=ctx.scenes[i];
    if ((boundaryIndex===undefined||i===boundaryIndex)&&clock.scenes[i].fadeFrames>0 && ((!scene.imagePath && !scene.videoPath) || (!ctx.scenes[i-1].imagePath && !ctx.scenes[i-1].videoPath) || (scene.videoPath && ctx.scenes[i-1].videoPath))) throw new Error("studio-compose: Story fade requires bound adjacent media; stock-to-stock fades are not supported");
    if (scene.videoPath && scene.camera) throw new Error("studio-compose: Story stock clips cannot carry a still camera pose");
    if (scene.storySourceSize && (!Number.isInteger(scene.storySourceSize.width) || scene.storySourceSize.width<=0 || !Number.isInteger(scene.storySourceSize.height) || scene.storySourceSize.height<=0)) throw new Error("studio-compose: invalid Story source image dimensions");
    if(scene.storyMotion){
      const bind=scene.storyMotion,window=clock.scenes[i];
      validateStoryMotionBinding(bind);
      if(!scene.imagePath||scene.videoPath||!scene.storySourceSize||scene.storySourceSize.width!==bind.sourceSize.width||scene.storySourceSize.height!==bind.sourceSize.height||scene.sceneRef!==bind.sceneRef||bind.fps!==clock.fps||bind.programFrameCount!==window.frameCount||bind.sourceFrameCount!==window.sourceFrameCount)throw new Error("studio-compose: Smart Motion source geometry or measured frame binding differs");
      storyMotionGraph(bind,dims); // exact aspect/resolution check before FFmpeg
      // Existing two-key camera is intentionally kept but superseded by the
      // explicit binding; Reset returns the unchanged original camera route.
      continue;
    }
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
  if(scene.storyMotion && (await sha256File(scene.imagePath)).hash!==scene.storyMotion.assetChecksum)throw new Error("studio-compose: Smart Motion source bytes differ from approved binding");
}

/** Local Classic already quantizes each independent still to its own frame
 * count. Preserve that clean render geometry; caption timing uses actual
 * cumulative frame prefixes rather than re-rounding relative ms windows. */
function classicCaptionFrames(ctx:ComposeContext,fps:number):number|null{
  const cues=ctx.classicMeasuredCaptions;
  if(cues===undefined)return null;
  if(!cues.length||ctx.storyCaptions!==undefined||ctx.storyTransitions||!ctx.narrationPath||!ctx.normalizeStoryNarration||
    ctx.scenes.some(scene=>!scene.imagePath||scene.videoPath||scene.storyMotion||scene.transition||!scene.camera||
      !Number.isFinite(scene.camera.start.w)||scene.camera.start.w<=0||!Number.isFinite(scene.camera.end.w)||scene.camera.end.w<=0))
    throw new Error("Classic measured captions require measured narration and independent still scenes only");
  const frames=ctx.scenes.reduce((sum,scene)=>sum+Math.max(1,Math.round((scene.durationMs/1000)*fps)),0);
  let previous=0, previousMs=0;
  for(const cue of cues){
    if(cue.contract!==CLASSIC_MEASURED_CAPTION_CONTRACT||cue.timingSource!==CLASSIC_MEASURED_CAPTION_TIMING||
      !ctx.scenes.some(s=>s.sceneRef===cue.sceneRef)||!cue.text.trim()||cue.text.split("\n").length>2||cue.startMs!==previousMs)
      throw new Error("Classic measured caption contract invalid");
    const interval=classicCaptionFrameInterval(cue,fps,frames);
    if(interval.startFrame!==previous||interval.endFrame<=interval.startFrame)
      throw new Error("Classic measured caption frame coverage invalid");
    previous=interval.endFrame;previousMs=cue.endMs;
  }
  if(previousMs!==ctx.scenes.reduce((sum,s)=>sum+s.durationMs,0))throw new Error("Classic measured caption duration differs from narration clock");
  return frames;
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
  const requested={width:ctx.width,height:ctx.height};
  if(ctx.scenes.some(s=>s.storyMotion!==undefined)&&!explicitMotionDims(ctx,requested))throw new Error("studio-compose: explicit Story Smart Motion output geometry outside native bounds");
  const dims = explicitMotionDims(ctx,requested)?requested:clampDims(ctx.width, ctx.height);
  const fps = Math.min(Math.max(1, Math.round(ctx.fps || 30)), 60);
  classicCaptionFrames(ctx,fps); // validate marker and visible frame coverage before ffmpeg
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
  normalizeCutRuns=false,
): Promise<void> {
  const videoFilter=(vf:string)=>normalizeCutRuns?`${vf},${STORY_CUT_NORMALIZE}`:vf;
  const encoder=[...X264_ARGS,...(normalizeCutRuns?STORY_CUT_COLOR_ARGS:[])];
  const frames = allocatedFrames ?? Math.max(1, Math.round((scene.durationMs / 1000) * fps));
  const durSec = allocatedFrames === undefined ? (scene.durationMs / 1000).toFixed(3) : (frames / fps).toFixed(9);

  if(scene.storyMotion){
    if(!scene.imagePath||scene.videoPath||allocatedFrames!==scene.storyMotion.sourceFrameCount)throw new Error("studio-compose: Smart Motion requires its exact approved still and measured frame allocation");
    let graph=storyMotionGraph(scene.storyMotion,dims);
    if(normalizeCutRuns)graph=graph.replace(/\[v\]$/,`,${STORY_CUT_NORMALIZE}[v]`);
    await runProcess("ffmpeg",["-y","-threads","2","-i",scene.imagePath,"-filter_complex_threads","1","-filter_complex",graph,"-map","[v]","-r",String(fps),"-frames:v",String(frames),...encoder,"-threads","2","-an","-sn","-dn",outPath],{timeoutMs:120_000,label:`studio-compose native Smart Motion scene ${sceneIndex}`});
    return;
  }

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
    await runProcess("ffmpeg", ["-y", "-i", scene.videoPath, "-map", "0:v:0", "-vf", videoFilter(vf), "-r", String(fps), "-frames:v", String(frames), ...encoder, "-an", "-sn", "-dn", outPath], { timeoutMs: 120_000, label: `studio-compose stock scene ${sceneIndex}` });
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
      await runProcess("ffmpeg", ["-y", "-i", scene.imagePath, "-vf", videoFilter(vf), "-r", String(fps), "-frames:v", String(frames), ...encoder, "-an", outPath], { timeoutMs: 120_000, label: `studio-compose story ${sceneIndex}` });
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
          "-vf", videoFilter(vf),
          "-r", String(fps), "-frames:v", String(frames),
          ...encoder,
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
        "-vf", videoFilter(vf),
        "-r", String(fps), "-frames:v", String(frames),
        ...encoder,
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
      ...(normalizeCutRuns?["-vf",STORY_CUT_NORMALIZE]:[]),
      "-frames:v", String(frames),
      ...encoder,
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
    const frames = clock?.scenes[i].sourceFrameCount;
    if (clock) await verifyStoryImageSize(ctx.scenes[i]);
    await renderSceneSegment(ctx.scenes[i], i, dims, fps, segment, frames, cutSeparatedStory(clock));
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

/** The approved legacy overlap law: frame-quantized moving source post-roll,
 * no held frames and no audio graph. Normalize each input's CFR/SAR/range
 * before its xfade so decoded still/stock differences cannot reset overlays. */
export function buildStoryMovingOverlapGraph(sourceFrames: readonly number[], settings: TransitionSettings[], fps: number): { video: string; frames: number } {
  if (sourceFrames.length<2 || settings.length!==sourceFrames.length-1 || settings.some(s=>s.style==="cut"||!TRANSITION_IDS.has(s.style))) throw new Error("studio-compose: invalid Story moving overlap run");
  const graph=buildTransitionGraphMulti(sourceFrames.map(f=>f/fps),settings);
  if (!graph) throw new Error("studio-compose: missing Story moving overlap graph");
  const frames=sourceFrames.reduce((sum,f)=>sum+f,0)-settings.reduce((sum,s)=>sum+Math.round(s.durationSec*fps),0);
  if (Math.abs(graph.totalDurationSec-frames/fps)>1e-7) throw new Error("studio-compose: Story overlap debt is not frame-exact");
  const normalize=`setpts=PTS-STARTPTS,fps=${fps},settb=1/${fps},setsar=1,scale=in_range=auto:out_range=tv,format=yuv420p,setparams=range=limited`;
  const video=sourceFrames.map((_,i)=>`[${i}:v]${normalize}[s${i}]`).join(";")+";"+graph.video.replace(/\[(\d+):v\]/g,(_match,i)=>`[s${i}]`);
  return {video,frames};
}

interface StoryRunMedia {file:string;frames:number}
const STORY_OVERLAP_X264=["-c:v","libx264","-preset","veryfast","-crf","20","-pix_fmt","yuv420p","-color_range","tv","-threads","2"];

async function renderStoryOverlapRun(ctx:ComposeContext,scratch:string,media:StoryRunMedia[],settings:TransitionSettings[],dims:{width:number;height:number},fps:number,runId:number,normalizeCutRuns:boolean):Promise<StoryRunMedia> {
  // Legacy's bounded recursive grouping preserves internal overlap debt.
  // The last scene's full post-roll stays in each group until the later
  // inter-group overlap consumes it. No pairwise head/tail substitution.
  let round=0;
  while(media.length>1){
    const groups=planBlendGroupsMulti(media.map(m=>m.frames/fps),settings);
    const next:StoryRunMedia[]=[],nextSettings:TransitionSettings[]=[];
    for(const group of groups){
      await ctx.checkCancelled();
      const batch=media.slice(group.from,group.to+1);
      if(group.to<media.length-1) nextSettings.push(settings[group.to]);
      if(batch.length===1){next.push(batch[0]);continue;}
      const graph=buildStoryMovingOverlapGraph(batch.map(m=>m.frames),settings.slice(group.from,group.to),fps);
      const file=path.join(scratch,`story-overlap-${runId}-${round}-${group.from}.mp4`);
      await runProcess("ffmpeg",["-y",...batch.flatMap(m=>["-threads","2","-i",m.file]),"-filter_complex_threads","1","-filter_complex",graph.video,"-map","[v]","-r",String(fps),"-frames:v",String(graph.frames),...STORY_OVERLAP_X264,...(normalizeCutRuns?STORY_CUT_COLOR_ARGS:[]),"-an","-sn","-dn",file],{timeoutMs:120_000,label:"studio-compose Story legacy moving overlap"});
      await verifyStoryFrames(file,dims,fps,graph.frames,false);
      next.push({file,frames:graph.frames});
    }
    media=next;settings=nextSettings;round++;
  }
  return media[0];
}

/** Single-frame native Story black QC BEFORE any caption overlay.
 * Analyze normalized limited luma (no output re-encode) at the same 98%
 * picture / .10 pixel threshold as blackdetect. Full decoder frame clock
 * and process-end counters prevent partial analysis from passing silently.
 * The only exemption is the source-independent authored fadeblack envelope. */
export async function scanStoryBlackFrames(file:string,clock:StoryTransitionClock,startFrame:number,frameCount:number):Promise<{scanned:number;intentional:number;unexpected:number[]}> {
  if(!Number.isInteger(startFrame)||!Number.isInteger(frameCount)||startFrame<0||frameCount<1||startFrame+frameCount>clock.totalFrames)throw new Error("Invalid Story black QC frame window");
  const result=await runProcess("ffmpeg",["-nostdin","-hide_banner","-loglevel","info","-nostats","-threads","2","-i",file,"-map","0:v:0","-vf","scale=in_range=auto:out_range=tv,format=yuv420p,blackframe=amount=98:threshold=38","-an","-sn","-dn","-fps_mode","passthrough","-f","null","-","-progress","pipe:1"],{timeoutMs:120_000,label:"studio-compose Story pre-caption black frame QC"});
  const counters=[...result.stdout.matchAll(/^frame=(\d+)\s*$/gm)];
  if(!/^progress=end\s*$/m.test(result.stdout)||Number(counters.at(-1)?.[1])!==frameCount)throw new Error("studio-compose: incomplete Story black frame scan");
  const blackFrames=new Set<number>();
  for(const m of result.stderr.matchAll(/\[[^\]]*blackframe[^\]]*\]\s*frame:(\d+)\s+pblack:(\d+)\s+pts:-?\d+\s+t:([+-]?\d+(?:\.\d+)?)/g)){
    const frame=Number(m[1]),time=Number(m[3]);
    if(frame<0||frame>=frameCount||Math.round(time*clock.fps)!==frame||blackFrames.has(frame)||Number(m[2])<98)throw new Error("studio-compose: inconsistent Story black frame scan");
    blackFrames.add(frame);
  }
  // A blackframe log format change must never look like zero findings.
  const findingLines=result.stderr.split(/\r?\n/).filter(line=>/blackframe[^\]]*\].*pblack:/.test(line));
  if(findingLines.length!==blackFrames.size)throw new Error("studio-compose: unparsed Story black frame findings");
  const unexpected=[...blackFrames].map(f=>startFrame+f).filter(f=>!storyBlackIntervalIsIntentional(clock,f,f+1));
  return{scanned:frameCount,intentional:blackFrames.size-unexpected.length,unexpected};
}

export interface StoryBoundaryPreviewInput {
  ctx:ComposeContext;
  scratch:string;
  dims:{width:number;height:number};
  fps:number;
  /** Incoming scene index, not zero-based boundary ordinal. */
  boundaryIndex:number;
}
export interface StoryBoundaryPreviewResult {
  file:string;
  /** Absolute program-clock frame of first displayed picture. */
  startFrame:number;
  frameCount:number;
  transitionFrames:number;
}

/** Build a bounded silent preview from exact raw scene samples; the caller
 * must supply two verified full source-frame allocations. The trim happens
 * before the SAME xfade builder used by export. No browser imitation, no
 * shortcut that restarts the source camera or stretches stock footage. */
export function buildStoryBoundaryPreviewGraph(clock:StoryTransitionClock,boundaryIndex:number):{video:string;startFrame:number;frameCount:number;transitionFrames:number} {
  if(!Number.isInteger(boundaryIndex)||boundaryIndex<1||boundaryIndex>=clock.scenes.length)throw new Error("Invalid Story boundary index");
  const left=clock.scenes[boundaryIndex-1],right=clock.scenes[boundaryIndex],fps=clock.fps;
  const overlap=right.fadeFrames;
  const lead=Math.min(Math.round(fps/2),left.frameCount);
  const tail=Math.min(Math.round(fps/2),right.frameCount-overlap);
  // Do not include the preceding transition's overlap in the left lead.
  // A very short program may have insufficient independent context.
  const safeLead=Math.min(lead,left.frameCount-left.fadeFrames);
  if(safeLead<1||tail<1||left.postRollFrames!==overlap)throw new Error("Story boundary has insufficient preview context");
  const startFrame=right.startFrame-safeLead;
  const frameCount=safeLead+overlap+tail;
  const trim0=`[0:v]trim=start_frame=${left.frameCount-safeLead}:end_frame=${left.sourceFrameCount},setpts=PTS-STARTPTS[a]`;
  const trim1=`[1:v]trim=start_frame=0:end_frame=${overlap+tail},setpts=PTS-STARTPTS[b]`;
  let video:string;
  if(overlap){
    const graph=buildStoryMovingOverlapGraph([safeLead+overlap,overlap+tail],[{style:right.style,durationSec:overlap/fps}],fps);
    if(graph.frames!==frameCount)throw new Error("Story preview frame debt mismatch");
    video=[trim0,trim1,graph.video.replace(/\[0:v\]/g,"[a]").replace(/\[1:v\]/g,"[b]")].join(";");
  }else{
    const norm=`fps=${fps},settb=1/${fps},setsar=1,format=yuv420p`;
    video=[trim0,trim1,`[a]${norm}[aa]`,`[b]${norm}[bb]`,`[aa][bb]concat=n=2:v=1:a=0,fps=${fps},settb=1/${fps},setpts=N[v]`].join(";");
  }
  return{video,startFrame,frameCount,transitionFrames:overlap};
}

/** Render only the two approved source scenes, in a dedicated scratch
 * attempt. Full source frame allocations preserve exact zoompan easing and
 * video seek semantics. Preview itself is at most 2.5 seconds, no narration,
 * music, captions, or provider. Authorization and identity belong upstream. */
export async function renderStoryBoundaryPreview(input:StoryBoundaryPreviewInput):Promise<StoryBoundaryPreviewResult>{
  const {ctx,scratch,dims,fps,boundaryIndex}=input;
  if(!ctx.storyTransitions||dims.width<2||dims.height<2||dims.width%2||dims.height%2||(!explicitMotionDims(ctx,dims)&&(dims.width>COMPOSE_LIMITS.maxWidth||dims.height>COMPOSE_LIMITS.maxHeight))||!Number.isInteger(fps)||fps<1||fps>60)throw new Error("Invalid Story boundary preview geometry or render contract");
  const clock=storyClock(ctx,fps);
  if(!clock)throw new Error("Story boundary preview needs the measured frame clock");
  const graph=buildStoryBoundaryPreviewGraph(clock,boundaryIndex);
  validateStoryVisualInputs(ctx,clock,dims,boundaryIndex);
  await fsp.mkdir(scratch,{recursive:true});
  const files:string[]=[];
  for(const i of [boundaryIndex-1,boundaryIndex]){
    const scene=ctx.scenes[i];
    if(scene.durationMs>COMPOSE_LIMITS.maxSceneMs||scene.durationMs<200||(!scene.imagePath&&!scene.videoPath)||!!scene.imagePath===!!scene.videoPath||!fs.existsSync(/*turbopackIgnore: true*/ scene.imagePath??scene.videoPath??""))throw new Error("Story boundary preview requires existing approved adjacent source media within scene limits");
    await ctx.checkCancelled();
    await verifyStoryImageSize(scene);
    const file=path.join(scratch,`preview-source-${i}.mp4`);
    await renderSceneSegment(scene,i,dims,fps,file,clock.scenes[i].sourceFrameCount,cutSeparatedStory(clock));
    await verifyStoryFrames(file,dims,fps,clock.scenes[i].sourceFrameCount,false);
    files.push(file);
  }
  await ctx.checkCancelled();
  const file=path.join(scratch,"boundary-preview.mp4");
  await runProcess("ffmpeg",["-y",...files.flatMap(f=>["-threads","2","-i",f]),"-filter_complex_threads","1","-filter_complex",graph.video,"-map","[v]","-r",String(fps),"-frames:v",String(graph.frameCount),...STORY_OVERLAP_X264,...(cutSeparatedStory(clock)?STORY_CUT_COLOR_ARGS:[]),"-an","-sn","-dn","-movflags","+faststart",file],{timeoutMs:120_000,label:"studio-compose exact Story boundary preview"});
  await verifyStoryFrames(file,dims,fps,graph.frameCount,false);
  return{file,startFrame:graph.startFrame,frameCount:graph.frameCount,transitionFrames:graph.transitionFrames};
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
  const classicTotalFrames=classicCaptionFrames(ctx,fps);
  const clock = storyClock(ctx, fps);
  if (clock) validateStoryVisualInputs(ctx,clock,dims);
  if (ctx.storyCaptions && !ctx.storyCaptions.length) throw new Error("Story visible caption render has no validated cues");
  const rawSegments=ctx.scenes.map((_,i)=>path.join(scratch,`seg-${String(i).padStart(4,"0")}.mp4`));
  const settings:TransitionSettings[]=clock ? clock.scenes.slice(1).map(w=>({style:w.style,durationSec:w.fadeFrames/fps})) : [];
  const runs=partitionByCuts(ctx.scenes.length,clock?settings:ctx.scenes.slice(1).map(()=>({style:"cut",durationSec:0})));
  let sceneStartMs=0,classicStartFrame=0;
  let scannedStoryFrames=0,intentionalStoryBlack=0;
  for (const [runId,run] of runs.entries()) {
    await ctx.checkCancelled();
    const durationMs=ctx.scenes.slice(run.from,run.to+1).reduce((sum,s)=>sum+s.durationMs,0);
    const sceneEndMs=sceneStartMs+durationMs;
    const windows=clock?.scenes.slice(run.from,run.to+1);
    const frameCount=windows?.reduce((sum,w)=>sum+w.frameCount,0) ?? Math.max(1,Math.round(durationMs*fps/1000));
    const segmentPaths=rawSegments.slice(run.from,run.to+1);
    for(const [i,seg] of segmentPaths.entries()){
      if(!fs.existsSync(seg))throw new Error(`studio-compose: scene segment ${run.from+i} is missing from the attempt scratch — compose aborted`);
      if(windows)await verifyStoryFrames(seg,dims,fps,windows[i].sourceFrameCount,false);
      else if(classicTotalFrames!==null)await verifyStoryFrames(seg,dims,fps,frameCount,false);
    }
    let seg=segmentPaths[0];
    if(windows && segmentPaths.length>1){
      const result=await renderStoryOverlapRun(ctx,scratch,segmentPaths.map((file,i)=>({file,frames:windows[i].sourceFrameCount})),settings.slice(run.from,run.to),dims,fps,runId,cutSeparatedStory(clock));
      if(result.frames!==frameCount)throw new Error("studio-compose: Story moving overlap changed program duration");
      seg=result.file;
    }
    if(clock&&windows){
      await ctx.checkCancelled();
      const scan=await scanStoryBlackFrames(seg,clock,windows[0].startFrame,frameCount);
      if(scan.unexpected.length)throw new Error(`studio-compose: unexpected Story black frame(s): ${scan.unexpected.slice(0,8).join(", ")} (${scan.unexpected.length} total)`);
      scannedStoryFrames+=scan.scanned;intentionalStoryBlack+=scan.intentional;
    }
    if(ctx.storyCaptions||ctx.classicMeasuredCaptions){
      // Burn captions only AFTER the complete uniform visual run. Never
      // blend letters, shift measured cues, or overlay mixed decoder inputs.
      const startFrame=windows?.[0].startFrame;
      const storyCues=ctx.storyCaptions??[];
      const localCues=classicTotalFrames!==null&&ctx.classicMeasuredCaptions ? classicCaptionRunCues(ctx.classicMeasuredCaptions,classicStartFrame,frameCount,fps,classicTotalFrames): startFrame!==undefined ? storyCues.flatMap(c=>{
        const start=Math.max(startFrame,Math.round(c.startMs*fps/1000));
        const end=Math.min(startFrame+frameCount,Math.round(c.endMs*fps/1000));
        return end>start?[{text:c.text,startMs:(start-startFrame)*1000/fps,endMs:(end-startFrame)*1000/fps}]:[];
      }):storyCues.filter(c=>c.startMs<sceneEndMs&&c.endMs>sceneStartMs).map(c=>({text:c.text,startMs:Math.max(0,c.startMs-sceneStartMs),endMs:Math.min(durationMs,c.endMs-sceneStartMs)}));
      if(localCues.length){
        const normalizeCaptionRuns=cutSeparatedStory(clock)||classicTotalFrames!==null;
        const subdir=path.join(scratch,`caption-track-${String(runId).padStart(4,"0")}`);
        await fsp.mkdir(subdir,{recursive:true});
        const overlay=await writeStoryCaptionTrack(subdir,localCues,dims,fps,windows||classicTotalFrames!==null?frameCount*1000/fps:durationMs);
        const panel=storyCaptionLayout(dims.width,dims.height);
        const destination=path.join(scratch,`captioned-seg-${String(runId).padStart(4,"0")}.mp4`);
        await runProcess("ffmpeg",[
          "-y","-threads","2","-i",seg,"-threads","1","-f","concat","-safe","0","-i",overlay,
          "-filter_complex_threads","1","-filter_complex",`[0:v]format=yuv420p[base];[1:v]format=rgba[cap];[base][cap]overlay=x=${panel.boxX}:y=${panel.boxY}:eof_action=repeat:repeatlast=1${classicTotalFrames!==null?":format=yuv444":""}${normalizeCaptionRuns?`,${STORY_CUT_NORMALIZE}`:""}[v]`,
          "-map","[v]","-frames:v",String(frameCount),...(segmentPaths.length>1?STORY_OVERLAP_X264:[...X264_ARGS,"-threads","2"]),...(normalizeCaptionRuns?STORY_CUT_COLOR_ARGS:[]),"-an","-sn","-dn",destination,
        ],{timeoutMs:120_000,label:`studio-compose visible captions run ${runId}`});
        if(windows||classicTotalFrames!==null)await verifyStoryFrames(destination,dims,fps,frameCount,false);
        seg=destination;
      }
    }
    lines.push(`file '${seg.replace(/'/g, "'\\''")}'`);
    if(windows||classicTotalFrames!==null)lines.push(`duration ${(frameCount/fps).toFixed(9)}`);
    sceneStartMs=sceneEndMs;
    if(classicTotalFrames!==null)classicStartFrame+=frameCount;
  }
  await fsp.writeFile(listPath, lines.join("\n") + "\n", "utf8");
  await runProcess("ffmpeg",[
    "-y","-f","concat","-safe","0","-i",listPath,"-i",audioPath,
    "-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","copy","-movflags","+faststart",finalPath,
  ],{timeoutMs:120_000,label:"studio-compose final"});

  if (clock) await verifyStoryFrames(finalPath,dims,fps,clock.totalFrames,true);
  if(classicTotalFrames!==null){
    if(classicStartFrame!==classicTotalFrames)throw new Error("Classic caption program frame count changed");
    await verifyStoryFrames(finalPath,dims,fps,classicTotalFrames,true);
  }
  const validation = await validateComposedArtifact(finalPath, {
    width: dims.width,
    height: dims.height,
    durationMs: totalMs,
    audioCodec: "aac",
  });
  if(clock){
    if(scannedStoryFrames!==clock.totalFrames)throw new Error("studio-compose: Story black QC did not cover the full program");
    validation.checks.push({id:"story-black-frames",pass:true,detail:`scanned ${scannedStoryFrames} pre-caption frames; ${intentionalStoryBlack} authored fadeblack frame(s); 0 unexplained`});
  }
  if(classicTotalFrames!==null)validation.checks.push({id:"classic-measured-captions",pass:true,detail:`${ctx.classicMeasuredCaptions?.length??0} validated cues over ${classicTotalFrames} independent scene frames`});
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
