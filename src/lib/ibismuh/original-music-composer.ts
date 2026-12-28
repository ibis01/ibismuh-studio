// Original oscillator synthesis; no external inputs, network, or samples.
import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { canonicalStringify } from "./canonical-json";
import { runProcess } from "./proc";
import { measureLoudness, normalizationFilter, type LoudnessMeasurement } from "./audiomix";
import { bedExpression } from "./music-bed-expression";
import { renderOriginalMusicV2Raw } from "./original-music-render-v2";
import { renderOriginalMusicV3Raw } from "./original-music-render-v3";
import { ORIGINAL_MUSIC_VERSION_V2, ORIGINAL_MUSIC_VERSION_V3, buildOriginalMusicRecipe, type OriginalMusicControls, type OriginalMusicRecipe } from "./original-music-recipe";

export interface OriginalMusicResult {
  path:string; controls:OriginalMusicControls; recipe:OriginalMusicRecipe; recipeHash:string;
  sha256:string; bytes:number; durationSec:number; sampleCount:number; measurement:LoudnessMeasurement;
}
const sha=(x:Buffer|string)=>createHash("sha256").update(x).digest("hex");
export async function generateOriginalMusic(input:{
  controls:OriginalMusicControls; outputPath:string; checkCancelled?:()=>Promise<void>;
}):Promise<OriginalMusicResult>{
  const recipe=buildOriginalMusicRecipe(input.controls);
  const outputPath=input.outputPath;
  if(!path.isAbsolute(outputPath)||path.extname(outputPath)!==".flac") throw new Error("Original output must be an absolute FLAC path");
  const existing=await fs.lstat(/*turbopackIgnore: true*/ outputPath).catch((e:NodeJS.ErrnoException)=>{if(e.code==="ENOENT")return null;throw e;});
  if(existing)throw new Error("Original output already exists");
  await input.checkCancelled?.();
  const scratch=await fs.mkdtemp(path.join(path.dirname(outputPath),".original-music-"));
  const raw=path.join(scratch,"raw.wav"), final=path.join(scratch,"final.flac");
  const samples=48000*recipe.controls.durationSec;
  try{
    if(recipe.version===ORIGINAL_MUSIC_VERSION_V3) await renderOriginalMusicV3Raw(recipe.score,raw,input.checkCancelled);
    else if(recipe.version===ORIGINAL_MUSIC_VERSION_V2) await renderOriginalMusicV2Raw(recipe.score,raw,input.checkCancelled);
    else await runProcess("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-f","lavfi","-i",`aevalsrc='${bedExpression(recipe.engine)}':s=48000:d=${recipe.controls.durationSec}`,
      "-af",`lowpass=f=${recipe.engine.lowpassHz},afade=t=in:ss=0:ns=${recipe.fadeInSamples},afade=t=out:ss=${samples-recipe.fadeOutSamples}:ns=${recipe.fadeOutSamples},atrim=end_sample=${samples},asetpts=N/SR/TB`,
      "-ar","48000","-ac","2","-c:a","pcm_s24le","-y",raw],{timeoutMs:120000});
    await input.checkCancelled?.();
    const measured=await measureLoudness(raw);
    if(!measured||!Object.values(measured).every(Number.isFinite))throw new Error("Original raw loudness is invalid");
    await runProcess("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-i",raw,"-af",`${normalizationFilter(measured,{integratedLUFS:-16,truePeakDBTP:-2,lra:11})},apad=whole_len=${samples},atrim=end_sample=${samples},asetpts=N/SR/TB`,
      "-ar","48000","-ac","2","-c:a","flac","-compression_level","8","-sample_fmt","s16","-y",final],{timeoutMs:120000});
    await input.checkCancelled?.();
    const measurement=await measureLoudness(final);
    if(!measurement||!Object.values(measurement).every(Number.isFinite)||Math.abs(measurement.integratedLUFS+16)>1||measurement.truePeakDBTP> -1.5)throw new Error("Original music loudness/peak QC failed");
    const probe=await runProcess("ffprobe",["-v","error","-select_streams","a:0","-show_streams","-show_frames","-show_entries","stream=sample_rate,channels,codec_name,duration_ts,time_base:frame=nb_samples","-of","json",final],{timeoutMs:30000});
    const info=JSON.parse(probe.stdout) as {streams:{sample_rate:string;channels:number;codec_name:string;duration_ts:number;time_base:string}[];frames:{nb_samples:number}[]};
    const actual=info.frames.reduce((n,f)=>n+Number(f.nb_samples),0);
    if(info.streams.length!==1||info.streams[0].codec_name!=="flac"||info.streams[0].sample_rate!=="48000"||info.streams[0].channels!==2||info.streams[0].duration_ts!==samples||info.streams[0].time_base!=="1/48000"||actual!==samples)throw new Error("Original music sample clock QC failed");
    const bytes=await fs.readFile(/*turbopackIgnore: true*/ final);
    if(bytes.length===0||bytes.length>60*1024*1024)throw new Error("Original music byte bound exceeded");
    await input.checkCancelled?.();
    await fs.copyFile(/*turbopackIgnore: true*/ final,/*turbopackIgnore: true*/ outputPath,constants.COPYFILE_EXCL);
    return {path:outputPath,controls:recipe.controls,recipe,recipeHash:sha(canonicalStringify(recipe)),sha256:sha(bytes),bytes:bytes.length,durationSec:recipe.controls.durationSec,sampleCount:actual,measurement};
  }finally{await fs.rm(/*turbopackIgnore: true*/ scratch,{recursive:true,force:true});}
}
