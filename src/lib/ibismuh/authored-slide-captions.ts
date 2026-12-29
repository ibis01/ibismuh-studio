// SL01E2: explicit V5 authored caption overlay. Reuse the measured Story
// panel and the existing exact global half-open frame interval helper. No
// new timing estimation, caption renderer, or change to Story/Classic.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { classicCaptionFrameInterval, classicCaptionRunCues } from "./classic-measured-captions";
import { writeStoryCaptionTrack } from "./story-caption-overlay";
import { storyCaptionLayout } from "./story-caption-style";
import type { AuthoredSlideCaptionCue } from "./authored-slides-contract";
import { runProcess } from "./proc";
const FPS=30;
const TIMEOUT=120_000;
export const AUTHORED_CAPTION_GLYPH_RECALL=.98;
export const AUTHORED_CAPTION_PANEL_RECALL=.95;
export interface AuthoredSlideCaptionQc {
  contract:"authored-slide-captions-v5";
  cues:number;
  checkedCueFrames:number;
  checkedClearFrames:number;
  minGlyphRecall:number;
  minPanelRecall:number;
  frameCount:number;
}
interface SceneWindow {sceneRef:string;frames:number}
export function validateAuthoredSlideCaptions(cues:readonly AuthoredSlideCaptionCue[],rows:readonly SceneWindow[]):void {
  if(!Array.isArray(cues)||!cues.length||cues.length>360)throw new Error("Invalid authored measured captions");
  const windows=new Map<string,{start:number;end:number;count:number}>();let total=0;
  for(const row of rows){windows.set(row.sceneRef,{start:total,end:total+row.frames,count:0});total+=row.frames;}
  let previousEndMs=0,previousEndFrame=0;
  for(const cue of cues){
    const w=windows.get(cue.sceneRef);
    if(cue.contract!=="authored-slide-captions-v5"||cue.timingSource!=="sentence-timestamps/proportional-words"||typeof cue.text!=="string"||!cue.text.trim()||cue.text.length>220||cue.text.split("\n").length>2||cue.text.split("\n").some(line=>!line.trim())||/[\u0000-\u0009\u000b-\u001f\u007f]/.test(cue.text)||!Number.isSafeInteger(cue.startMs)||!Number.isSafeInteger(cue.endMs)||cue.startMs<previousEndMs||cue.endMs<=cue.startMs||!w||cue.startMs*FPS<w.start*1000||cue.endMs*FPS>w.end*1000)throw new Error("Invalid authored measured caption window or text");
    const interval=classicCaptionFrameInterval(cue,FPS,total);
    if(interval.startFrame<previousEndFrame||interval.startFrame<w.start||interval.endFrame>w.end||interval.endFrame<=interval.startFrame)throw new Error("Authored measured caption has no visible nonoverlapping frame");
    previousEndMs=cue.endMs;previousEndFrame=interval.endFrame;w.count++;
  }
  if([...windows.values()].some(w=>!w.count))throw new Error("Every narrated authored scene requires measured captions");
}
export function mergeAuthoredCaptionQc(receipts:readonly AuthoredSlideCaptionQc[]):AuthoredSlideCaptionQc {
  if(!receipts.length)throw new Error("Authored caption QC missing");
  return{contract:"authored-slide-captions-v5",cues:receipts.reduce((n,r)=>n+r.cues,0),checkedCueFrames:receipts.reduce((n,r)=>n+r.checkedCueFrames,0),checkedClearFrames:receipts.reduce((n,r)=>n+r.checkedClearFrames,0),minGlyphRecall:Math.min(...receipts.map(r=>r.minGlyphRecall)),minPanelRecall:Math.min(...receipts.map(r=>r.minPanelRecall)),frameCount:receipts.reduce((n,r)=>n+r.frameCount,0)};
}
/** Actual decoded luma proof, not just manifest checks. First/middle/last
 * of each visible interval must contain the expected glyph cores and dark
 * caption card; clear gap boundaries must remain the light reserved band. */
async function checkDecodedCaptionFrames(file:string,trackDir:string,localCues:ReturnType<typeof classicCaptionRunCues>,dims:{width:number;height:number},frames:number):Promise<AuthoredSlideCaptionQc>{
  const panel=storyCaptionLayout(dims.width,dims.height),points=new Map<number,number|null>();
  const intervals=localCues.map(c=>({start:Math.round(c.startMs*FPS/1000),end:Math.round(c.endMs*FPS/1000)}));
  for(const [i,w] of intervals.entries()){
    if(w.start<0||w.end>frames||w.end<=w.start)throw new Error("Invalid local authored caption frame interval");
    for(const f of [w.start,Math.floor((w.start+w.end-1)/2),w.end-1])points.set(f,i);
    const prev=intervals[i-1]?.end??0,next=intervals[i+1]?.start??frames;
    if(w.start>prev)points.set(w.start-1,null);
    if(w.end<next)points.set(w.end,null);
  }
  // Include beginning/end of leading and trailing quiet slots, even when
  // a gap is long; only actual in-range points are decoded.
  if(intervals[0].start>0)points.set(0,null);
  if((intervals.at(-1)?.end??frames)<frames)points.set(frames-1,null);
  const samples=[...points.entries()].sort((a,b)=>a[0]-b[0]);
  const select=samples.map(([f])=>`eq(n\\,${f})`).join("+");
  const result=await runProcess("ffmpeg",["-nostdin","-v","error","-xerror","-threads","2","-i",file,"-map","0:v:0","-vf",`select=${select},format=gray,crop=${panel.boxW}:${panel.boxH}:${panel.boxX}:${panel.boxY}:exact=1`,"-fps_mode","passthrough","-frames:v",String(samples.length),"-an","-sn","-dn","-f","rawvideo","pipe:1"],{timeoutMs:TIMEOUT,label:"authored caption decoded glyph and gap proof"});
  const pixels=panel.boxW*panel.boxH;
  if(result.stdoutBuf.length!==pixels*samples.length)throw new Error("Authored caption decoded frame proof incomplete");
  const loadMask=async(i:number)=>{
    const png=path.join(trackDir,`story-caption-${String(i).padStart(4,"0")}.png`);
    const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.width!==panel.boxW||info.height!==panel.boxH||info.channels!==4)throw new Error("Authored caption panel raster geometry changed");
    const flags=new Uint8Array(pixels);let glyphCount=0,darkCount=0;
    for(let p=0;p<pixels;p++){const k=p*4,r=data[k],g=data[k+1],b=data[k+2],a=data[k+3];if(a>=245&&r>=230&&g>=230&&b>=230){flags[p]=1;glyphCount++;}else if(a>=205&&r<=60&&g<=60&&b<=60){flags[p]=2;darkCount++;}}
    if(glyphCount<20||darkCount<pixels/2)throw new Error("Authored caption card has no meaningful glyphs or panel");
    return{flags,glyphCount,darkCount};
  };
  let loadedIndex=-1,mask:Awaited<ReturnType<typeof loadMask>>|null=null;
  let checkedCueFrames=0,checkedClearFrames=0,minGlyphRecall=1,minPanelRecall=1;
  for(const [i,[frame,cue]] of samples.entries()){
    const raw=result.stdoutBuf.subarray(i*pixels,(i+1)*pixels);
    if(cue===null){let light=0;for(const v of raw)if(v>=180)light++;if(light/pixels<.99)throw new Error(`Authored caption clear-gap proof failed at frame ${frame}`);checkedClearFrames++;continue;}
    if(loadedIndex!==cue||!mask){mask=await loadMask(cue);loadedIndex=cue;}
    let glyph=0,dark=0;for(let p=0;p<pixels;p++){if(mask.flags[p]===1&&raw[p]>=180)glyph++;else if(mask.flags[p]===2&&raw[p]<100)dark++;}
    const glyphRecall=glyph/mask.glyphCount,panelRecall=dark/mask.darkCount;
    if(glyphRecall<AUTHORED_CAPTION_GLYPH_RECALL||panelRecall<AUTHORED_CAPTION_PANEL_RECALL)throw new Error(`Authored caption glyph/panel proof failed at frame ${frame}: ${glyphRecall}/${panelRecall}`);
    minGlyphRecall=Math.min(minGlyphRecall,glyphRecall);minPanelRecall=Math.min(minPanelRecall,panelRecall);checkedCueFrames++;
  }
  if(checkedCueFrames<localCues.length)throw new Error("Authored caption QC did not cover every cue");
  return{contract:"authored-slide-captions-v5",cues:localCues.length,checkedCueFrames,checkedClearFrames,minGlyphRecall,minPanelRecall,frameCount:frames};
}
/** The same selected source scene and exact global cue interval are used in
 * both a silent preview and the corresponding scene of the narrated export. */
export async function burnAuthoredSlideCaptions(input:{picture:string;output:string;scratch:string;cues:readonly AuthoredSlideCaptionCue[];startFrame:number;frames:number;totalFrames:number;dims:{width:number;height:number};checkCancelled?:()=>Promise<void>}):Promise<AuthoredSlideCaptionQc>{
  await input.checkCancelled?.();
  const local=classicCaptionRunCues(input.cues,input.startFrame,input.frames,FPS,input.totalFrames);
  if(!local.length)throw new Error("Authored scene has no measured caption interval");
  fs.mkdirSync(/*turbopackIgnore: true*/ input.scratch,{recursive:true});
  const manifest=await writeStoryCaptionTrack(input.scratch,local,input.dims,FPS,input.frames*1000/FPS);
  const panel=storyCaptionLayout(input.dims.width,input.dims.height);
  await input.checkCancelled?.();
  // Existing Story/Classic caption raster and concat overlay, with the same
  // yuv444 exact-position overlay that prevents odd-pixel glyph drift; the
  // final authored stream retains the uniform native BT709 30fps H264 format.
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror","-threads","2","-i",input.picture,"-threads","1","-f","concat","-safe","0","-i",manifest,"-filter_complex_threads","1","-filter_complex",`[0:v]format=yuv420p[base];[1:v]format=rgba[cap];[base][cap]overlay=x=${panel.boxX}:y=${panel.boxY}:eof_action=repeat:repeatlast=1:format=yuv444,scale=in_range=auto:out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1[v]`,"-map","[v]","-frames:v",String(input.frames),"-c:v","libx264","-preset","veryfast","-crf","19","-color_range","tv","-colorspace","bt709","-threads","2","-an","-sn","-dn",input.output],{timeoutMs:TIMEOUT,label:"authored measured caption native overlay"});
  await input.checkCancelled?.();const qc=await checkDecodedCaptionFrames(input.output,input.scratch,local,input.dims,input.frames);await input.checkCancelled?.();return qc;
}

/** Independent final-program acceptance proof used by the native harness.
 * Build only the existing expected caption-card rasters and inspect decoded
 * global cue/gap frames of the actual published artifact. Never reburn or
 * rerender its picture/audio. */
export async function verifyDecodedAuthoredCaptionProgram(file:string,scratch:string,cues:readonly AuthoredSlideCaptionCue[],dims:{width:number;height:number},totalFrames:number):Promise<AuthoredSlideCaptionQc>{
  const local=classicCaptionRunCues(cues,0,totalFrames,FPS,totalFrames);
  if(!local.length||local.length!==cues.length)throw new Error("Authored final caption program cue coverage changed");
  fs.mkdirSync(/*turbopackIgnore: true*/ scratch,{recursive:true});
  await writeStoryCaptionTrack(scratch,local,dims,FPS,totalFrames*1000/FPS);
  return checkDecodedCaptionFrames(file,scratch,local,dims,totalFrames);
}
