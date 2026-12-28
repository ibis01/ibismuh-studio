// SL01A: strict, silent authored portrait adapter over the existing kinetic
// HTML deck engine. No planner, asset/provider acquisition, audio graph,
// static fallback, shared legacy cache, or second renderer is entered here.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

import { authoredBarWeights, renderKineticSlideClips } from "./slides-kinetic";
import { authoredSlideGeometry, sanitizeSlideSpec, sanitizeBrandAccent, type AuthoredSlideAspect, type SlideBrand, type SlideSpec } from "./slides";
import { concatSegments } from "./render";
import { runProcess } from "./proc";

export const AUTHORED_SLIDE_FPS = 30;
export const AUTHORED_SLIDE_WIDTH = 1080;
export const AUTHORED_SLIDE_HEIGHT = 1920;

export interface AuthoredSlideRenderRow {
  sceneRef: string;
  spec: SlideSpec;
  frames: number;
}
export interface AuthoredSlideRenderInput {
  videoId: string;
  slides: readonly AuthoredSlideRenderRow[];
  brand: SlideBrand | null;
  outputDir: string;
  aspect?: AuthoredSlideAspect;
  selectedSceneRef?: string;
  checkCancelled?: () => Promise<void>;
  onProgress?: (done: number,total: number,label: string) => void;
}
export interface AuthoredSlideRenderResult {
  outputPath: string;
  frames: number;
  width: 1080|1920;
  height: 1080|1920;
  fps: 30;
  sha256: string;
  sceneRefs: string[];
  audioStreams: 0;
  blackFrames: 0;
}

function validate(input: AuthoredSlideRenderInput): void {
  authoredSlideGeometry(input.aspect);
  if (!input.videoId || input.slides.length < 3 || input.slides.length > 7) throw new Error("Authored deck requires 3–7 slides");
  if (input.brand && (input.brand.logoUrl !== null || sanitizeBrandAccent(input.brand.accentHex) !== input.brand.accentHex)) throw new Error("Authored deck requires a local logo-free brand snapshot");
  const refs = new Set<string>();
  for (const [index,row] of input.slides.entries()) {
    if (typeof row.sceneRef !== "string" || !row.sceneRef.trim() || refs.has(row.sceneRef)) throw new Error("Invalid authored scene identity");
    refs.add(row.sceneRef);
    if (!Number.isInteger(row.frames) || row.frames < 60 || row.frames > 240) throw new Error("Authored slide duration is outside 2–8 seconds");
    const spec = row.spec;
    if (!isDeepStrictEqual(spec,sanitizeSlideSpec(spec)) || spec.useImage || !["statement","steps","bars"].includes(spec.layout) || index === 0 && spec.layout !== "statement") throw new Error("Unsupported or noncanonical authored slide spec");
    if (spec.layout === "steps" && spec.steps.length < 2 || spec.layout === "bars" && (!spec.number || spec.bars.length < 2 || spec.bars.some(b => !b.valueText))) throw new Error("Authored slide missing its actual focal content");
    if (spec.layout === "bars") authoredBarWeights(spec);
  }
  if (input.slides.reduce((sum,row)=>sum+row.frames,0)>30*AUTHORED_SLIDE_FPS) throw new Error("Authored deck exceeds 30 seconds");
  if (input.selectedSceneRef !== undefined && !refs.has(input.selectedSceneRef)) throw new Error("Selected authored scene is absent");
}

// Probe every presented frame, not just container-declared nb_frames. Integer
// PTS in the stream timescale catches concat rounding / duplicate frames.
export async function verifyAuthoredSlideArtifact(file: string,frames: number,aspect:AuthoredSlideAspect="9:16"): Promise<void> {
  const {width,height}=authoredSlideGeometry(aspect);
  const result = await runProcess("ffprobe",["-v","error","-show_streams","-show_frames","-show_entries","stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,time_base:frame=media_type,best_effort_timestamp","-of","json",file],{timeoutMs:120_000,label:"authored-slide artifact frame QC"});
  const probe = JSON.parse(result.stdout) as {streams?:{codec_type:string;codec_name:string;width:number;height:number;pix_fmt:string;avg_frame_rate:string;time_base:string}[];frames?:{media_type:string;best_effort_timestamp:number}[]};
  const stream = probe.streams?.[0];
  if (probe.streams?.length !== 1 || !stream || stream.codec_type !== "video" || stream.codec_name !== "h264" || stream.width !== width || stream.height !== height || stream.pix_fmt !== "yuv420p" || stream.avg_frame_rate !== "30/1" || probe.frames?.length !== frames) throw new Error(`Authored slide output has invalid media shape or frame count: ${JSON.stringify({streams:probe.streams,actualFrames:probe.frames?.length,expectedFrames:frames})}`);
  const [num,den] = stream.time_base.split("/").map(Number);
  if (!Number.isInteger(num) || !Number.isInteger(den) || num<=0 || den<=0 || probe.frames.some((frame,i) => frame.media_type!=="video" || !Number.isInteger(frame.best_effort_timestamp) || frame.best_effort_timestamp * num * 30 !== i * den)) throw new Error("Authored slide output has noncanonical frame PTS");
  const black = await runProcess("ffmpeg",["-nostdin","-hide_banner","-loglevel","info","-nostats","-threads","2","-i",file,"-map","0:v:0","-vf","scale=in_range=auto:out_range=tv,format=yuv420p,blackframe=amount=98:threshold=38","-an","-sn","-dn","-fps_mode","passthrough","-f","null","-","-progress","pipe:1"],{timeoutMs:120_000,label:"authored-slide full-frame black QC"});
  const counters=[...black.stdout.matchAll(/^frame=(\d+)\s*$/gm)];
  if (!/^progress=end\s*$/m.test(black.stdout) || Number(counters.at(-1)?.[1])!==frames || /blackframe[^\]]*\].*pblack:/.test(black.stderr)) throw new Error("Authored slide black-frame QC failed or incomplete");
}

export async function renderAuthoredSlides(input: AuthoredSlideRenderInput): Promise<AuthoredSlideRenderResult> {
  validate(input);
  const geometry=authoredSlideGeometry(input.aspect);
  await input.checkCancelled?.();
  const root = path.resolve(input.outputDir);
  // concat list entries use the existing native quote syntax. These paths
  // are server-owned, and we refuse any ambiguous syntax rather than parse it.
  if (/[\r\n']/u.test(root)) throw new Error("Invalid authored slide output directory");
  fs.mkdirSync(root,{recursive:true});
  const dir = fs.mkdtempSync(path.join(root,"authored-slides-"));
  const outputPath = path.join(dir,"visual.mp4");
  let complete=false;
  try {
    const items=input.slides.map((row,index)=>({scene:{index:index+1,rehook:false},spec:row.spec,durationMs:row.frames*1000/AUTHORED_SLIDE_FPS,imageUrl:null}));
    const selected=input.selectedSceneRef===undefined ? input.slides.map((_,i)=>i) : [input.slides.findIndex(row=>row.sceneRef===input.selectedSceneRef)];
    const rows=selected.map(i=>input.slides[i]);
    const clips=await renderKineticSlideClips(dir,selected.map(i=>items[i]),{
      outDir:dir,brand:input.brand,motion:null,fps:AUTHORED_SLIDE_FPS,force:true,strictAuthored:true,aspect:input.aspect,checkCancelled:input.checkCancelled,onProgress:input.onProgress,
    });
    const paths=clips.map(file=>{ if (!file || !fs.existsSync(/*turbopackIgnore: true*/ file)) throw new Error("Authored slide renderer did not produce every clip"); return file; });
    await input.checkCancelled?.();
    for (const [i,file] of paths.entries()) await verifyAuthoredSlideArtifact(file,rows[i].frames,input.aspect);
    if (paths.length===1) fs.renameSync(paths[0],outputPath);
    else await concatSegments(paths,outputPath,rows.map(row=>row.frames/AUTHORED_SLIDE_FPS));
    await input.checkCancelled?.();
    const frames=rows.reduce((sum,row)=>sum+row.frames,0);
    if (paths.length>1) await verifyAuthoredSlideArtifact(outputPath,frames,input.aspect);
    const sha256=crypto.createHash("sha256").update(fs.readFileSync(/*turbopackIgnore: true*/ outputPath)).digest("hex");
    await input.checkCancelled?.();
    // The unique private render directory retains only its verified artifact.
    for (const entry of fs.readdirSync(/*turbopackIgnore: true*/ dir)) if (entry!=="visual.mp4") fs.rmSync(path.join(dir,entry),{recursive:true,force:true});
    complete=true;
    return {outputPath,frames,...geometry,fps:30,sha256,sceneRefs:rows.map(row=>row.sceneRef),audioStreams:0,blackFrames:0};
  } finally {
    if (!complete) fs.rmSync(/*turbopackIgnore: true*/ dir,{recursive:true,force:true});
  }
}
