// TR01 offline proof: exact cut/fade frame allocation, real decoded visual
// handoff, no narration overlap or caption ghost. Synthetic color/motion
// fixtures + a single diagnostic tone; no music or provider calls.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { allocateStoryTransitionFrames, storyFrameAtTime, storySceneProgress, storyTransitionProgress, STORY_CUT, type StoryTransitionSpec } from "../src/lib/ibismuh/story-transition-clock";
import { buildStoryFadeFilterGraph, finalizeStudioArtifact, renderStudioScenes, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { renderStoryCaptionPng } from "../src/lib/ibismuh/story-caption-overlay";
import { storyCaptionLayout } from "../src/lib/ibismuh/story-caption-style";
import { runProcess } from "../src/lib/ibismuh/proc";

const fps=30,dims={width:320,height:180},durations=[1017,1017,1017];
const fade:StoryTransitionSpec={kind:"fade",durationMs:300};
const allocation=allocateStoryTransitionFrames(durations,fps,[STORY_CUT,fade,STORY_CUT]);
assert.deepEqual(allocation.scenes,[{startFrame:0,frameCount:31,fadeFrames:0},{startFrame:31,frameCount:30,fadeFrames:9},{startFrame:61,frameCount:31,fadeFrames:0}]);
assert.equal(allocation.totalFrames,92); // independent rounding would wrongly emit 93
assert.equal(storyTransitionProgress(0,9),0);assert.equal(storyTransitionProgress(4,9),0.5);assert.equal(storyTransitionProgress(8,9),1);assert.equal(storyTransitionProgress(9,9),1);assert.equal(storyTransitionProgress(0,0),1);
assert.equal(storySceneProgress(30,31),1);assert.equal(storySceneProgress(0,31),0);
assert.deepEqual(storyFrameAtTime(allocation,31*1000/fps),{frame:31,sceneIndex:1,localFrame:0});
assert.deepEqual(storyFrameAtTime(allocation,99999),{frame:91,sceneIndex:2,localFrame:30});
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[fade,STORY_CUT,STORY_CUT]),/first Story scene/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"fade",durationMs:500},STORY_CUT]),/40%/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"cut",durationMs:200},STORY_CUT]),/zero/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"dissolve",durationMs:300} as StoryTransitionSpec,STORY_CUT]),/Unsupported/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT]),/align/);
console.log("✓ cumulative Story transition frame clock, first/last samples and fail-closed duration/style/boundaries");
// Structural perf regression: a realistic long scene must not feed 660
// frames through blend just because the incoming opacity eventually reaches 1.
const longGraph=buildStoryFadeFilterGraph(60,{startFrame:60,frameCount:660,fadeFrames:15},30);
assert.match(longGraph,/tpad=stop_mode=clone:stop=14,/);
assert.match(longGraph,/\[headInput\]trim=end_frame=15,/);
assert.match(longGraph,/\[tailInput\]trim=start_frame=15,/);
assert.match(longGraph,/\[hold\]\[head\]blend=/);
assert.match(longGraph,/\[fade\]\[tail\]concat=n=2:v=1:a=0/);
assert(!longGraph.includes("stop=659"));
console.log("✓ 22-second Story scene structurally blends only its 15-frame head, tail bypasses expression");

const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"tr01-story-test-"));
const image=path.join(scratch,"outgoing.png"),incomingImage=path.join(scratch,"incoming.png"),clip=path.join(scratch,"incoming.mp4"),audioPath=path.join(scratch,"audio.m4a");
const frameBytes=dims.width*dims.height*3;
const ff=(args:string[])=>runProcess("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{timeoutMs:60_000,label:"TR01 synthetic fixture"});
async function decoded(file:string):Promise<Buffer>{const result=await runProcess("ffmpeg",["-hide_banner","-loglevel","error","-i",file,"-map","0:v:0","-vsync","0","-f","rawvideo","-pix_fmt","rgb24","-"],{timeoutMs:60_000});return result.stdoutBuf;}
async function audioHash(file:string):Promise<string>{const result=await runProcess("ffmpeg",["-hide_banner","-loglevel","error","-i",file,"-map","0:a:0","-c:a","copy","-f","hash","-hash","sha256","-"],{timeoutMs:30_000});return result.stdout.trim();}
function frame(buf:Buffer,i:number):Buffer {assert(buf.length>=(i+1)*frameBytes);return buf.subarray(i*frameBytes,(i+1)*frameBytes);}
function delta(a:Buffer,b:Buffer,alpha=1,c?:Buffer):number{assert.equal(a.length,b.length);let err=0;for(let i=0;i<a.length;i++)err+=Math.abs(a[i]-(c ? b[i]*(1-alpha)+c[i]*alpha : b[i]));return err/a.length;}
function colorMean(a:Buffer):number[]{const sums=[0,0,0];for(let i=0;i<a.length;i++)sums[i%3]+=a[i];return sums.map(s=>s/(a.length/3));}
async function frameTimes(file:string):Promise<number[]>{const p=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time","-of","json",file],{timeoutMs:30_000});return (JSON.parse(p.stdout).frames as {best_effort_timestamp_time:string}[]).map(f=>Number(f.best_effort_timestamp_time));}
async function captionMask(text:string):Promise<Set<number>>{const {data,info}=await sharp(await renderStoryCaptionPng(text,dims.width,dims.height)).ensureAlpha().raw().toBuffer({resolveWithObject:true});const out=new Set<number>();assert.equal(info.channels,4);
  // yuv420p overlay coordinates align down to even chroma positions. Apply
  // that exact documented pixel-grid shift, not a permissive fuzzy match.
  const panel=storyCaptionLayout(dims.width,dims.height),shiftX=panel.boxX%2,shiftY=panel.boxY%2;
  for(let p=0;p<dims.width*dims.height;p++)if(data[p*4]>210&&data[p*4+1]>210&&data[p*4+2]>210&&data[p*4+3]>128)out.add(p-shiftX-shiftY*dims.width);return out;}
function decodedMask(f:Buffer):Set<number>{const out=new Set<number>();const panel=storyCaptionLayout(dims.width,dims.height);for(let y=panel.boxY;y<panel.boxY+panel.boxH;y++)for(let x=panel.boxX;x<panel.boxX+panel.boxW;x++){const p=y*dims.width+x;if(f[p*3]>205&&f[p*3+1]>205&&f[p*3+2]>205)out.add(p);}return out;}
function iou(a:Set<number>,b:Set<number>):number{let shared=0;for(const v of a)if(b.has(v))shared++;return shared/(a.size+b.size-shared);}
try {
  // Outgoing camera moves from solid red left half to solid green right
  // half. A fade using the original first image frame instead of the real
  // final crop is readily detectable in the decoded result.
  const pixels=Buffer.alloc(640*360*3);for(let y=0;y<360;y++)for(let x=0;x<640;x++){const p=(y*640+x)*3;pixels[p]=x<320?220:10;pixels[p+1]=x<320?10:220;pixels[p+2]=10;}
  await sharp(pixels,{raw:{width:640,height:360,channels:3}}).png().toFile(image);
  // Incoming still has a textured horizontal color gradient. Its camera
  // pans during the fade, so holding the first incoming frame produces a
  // measurable error. Stock footage is a distinct later hard-cut control.
  const gradient=Buffer.alloc(pixels.length);for(let y=0;y<360;y++)for(let x=0;x<640;x++){const p=(y*640+x)*3,v=Math.round(x*255/639);gradient[p]=v;gradient[p+1]=(Math.floor(x/16)%2)*70+20;gradient[p+2]=255-v;}
  await sharp(gradient,{raw:{width:640,height:360,channels:3}}).png().toFile(incomingImage);
  // Silent stock clip is a hard-cut control, never admitted to a fade.
  await ff(["-f","lavfi","-i","nullsrc=s=320x180:r=30:d=2,geq=lum='40+N*4':cb=190:cr=90","-c:v","libx264","-pix_fmt","yuv420p","-an",clip]);
  await ff(["-f","lavfi","-i",`sine=frequency=880:sample_rate=48000:duration=${allocation.totalMs/1000}`,"-ac","2","-c:a","aac","-b:a","160k",audioPath]);
  const ctx:ComposeContext={jobId:"tr01-fixture",...dims,fps,narrationPath:null,storyTransitions:true,scenes:[
    {sceneRef:"s1",durationMs:durations[0],imagePath:image,transition:STORY_CUT,storySourceSize:{width:640,height:360},camera:{start:{x:0,y:0.25,w:0.5,h:0.5},end:{x:0.5,y:0.25,w:0.5,h:0.5},easing:"linear"}},
    {sceneRef:"s2",durationMs:durations[1],imagePath:incomingImage,transition:fade,storySourceSize:{width:640,height:360},camera:{start:{x:0,y:0.25,w:0.5,h:0.5},end:{x:0.5,y:0.25,w:0.5,h:0.5},easing:"linear"}},
    {sceneRef:"s3",durationMs:durations[2],imagePath:null,videoPath:clip,transition:STORY_CUT,camera:null},
  ],checkCancelled:async()=>{},onSceneDone:async()=>{}};
  const cutCtx:ComposeContext={...ctx,scenes:ctx.scenes.map(s=>({...s,transition:STORY_CUT}))};
  await renderStudioScenes(ctx,scratch,dims,fps);
  const cut=await finalizeStudioArtifact(cutCtx,scratch,dims,fps,allocation.totalMs,audioPath);const cutPath=path.join(scratch,"cut.mp4");await fs.copyFile(cut.finalPath,cutPath);
  const blended=await finalizeStudioArtifact(ctx,scratch,dims,fps,allocation.totalMs,audioPath);const fadePath=path.join(scratch,"fade.mp4");await fs.copyFile(blended.finalPath,fadePath);
  const cutPixels=await decoded(cutPath),fadePixels=await decoded(fadePath);
  assert.equal(cutPixels.length,allocation.totalFrames*frameBytes);assert.equal(fadePixels.length,cutPixels.length);
  const prev=frame(cutPixels,30),before=frame(cutPixels,0);assert(colorMean(prev)[1]>180&&colorMean(before)[0]>180,"outgoing camera ends green after starting red");
  const firstErr=delta(frame(fadePixels,31),prev);
  const midErr=delta(frame(fadePixels,35),prev,0.5,frame(cutPixels,35));
  const heldIncomingErr=delta(frame(fadePixels,35),prev,0.5,frame(cutPixels,31));
  const lastErr=delta(frame(fadePixels,39),frame(cutPixels,39));
  const postErr=delta(frame(fadePixels,40),frame(cutPixels,40));
  console.log("TR01 decoded errors",JSON.stringify({firstErr,midErr,heldIncomingErr,lastErr,postErr}));
  assert(firstErr<5,"first fade frame is held outgoing final crop");assert(midErr<8&&midErr+1<heldIncomingErr,"middle blend uses actual advancing incoming camera frame");assert(lastErr<5&&postErr<5,"last fade and post fade frames are full incoming");
  assert(delta(frame(fadePixels,60),frame(cutPixels,60))<5);assert.equal(delta(frame(fadePixels,61),frame(cutPixels,61)),0,"later stock hard cut unchanged");
  for(const file of [cutPath,fadePath]){const ts=await frameTimes(file);assert.equal(ts.length,allocation.totalFrames);for(let i=0;i<ts.length;i++)assert(Math.abs(ts[i]-i/fps)<0.001,`nonuniform Story frame timestamp ${i}`);}
  assert.equal(await audioHash(cutPath),await audioHash(fadePath),"fade leaves copied narration packets unchanged");
  const captioned=await finalizeStudioArtifact({...ctx,storyCaptions:[{text:"AAAAAA",startMs:0,endMs:1017},{text:"WWWWWW",startMs:1017,endMs:2034},{text:"END",startMs:2034,endMs:3051}]},scratch,dims,fps,allocation.totalMs,audioPath);
  const burned=await decoded(captioned.finalPath);assert.equal(burned.length,fadePixels.length);
  const boundaryMask=decodedMask(frame(burned,31)),newMask=await captionMask("WWWWWW"),oldMask=await captionMask("AAAAAA");
  const newIou=iou(boundaryMask,newMask),oldIou=iou(boundaryMask,oldMask);console.log("TR01 caption mask",JSON.stringify({newIou,oldIou}));
  assert(newIou>0.6&&newIou>oldIou+0.15,"first fade frame contains only NEW caption, not outgoing caption ghost");
  assert.equal(await audioHash(captioned.finalPath),await audioHash(cutPath),"visible captions do not alter copied narration packets");
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],storySourceSize:{width:800,height:450}},...ctx.scenes.slice(1)]},scratch,dims,fps),/source image dimensions mismatch/);
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],storySourceSize:undefined},...ctx.scenes.slice(1)]},scratch,dims,fps),/actual source image dimensions/);
  await assert.rejects(renderStudioScenes({...ctx,scenes:[ctx.scenes[0],{...ctx.scenes[1],imagePath:null,videoPath:clip,camera:null},ctx.scenes[2]]},scratch,dims,fps),/stock clips support hard cuts only/);
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],imagePath:null,videoPath:clip,camera:null},...ctx.scenes.slice(1)]},scratch,dims,fps),/stock clips support hard cuts only/);
  await assert.rejects(finalizeStudioArtifact({...ctx,scenes:[ctx.scenes[0],{...ctx.scenes[1],imagePath:null,videoPath:clip,camera:null},ctx.scenes[2]]},scratch,dims,fps,allocation.totalMs,audioPath),/stock clips support hard cuts only/);
  console.log(`✓ real ${allocation.totalFrames}-frame cut/fade/visible-caption MP4s share exact CFR clock, moving still camera sample, outgoing crop, caption boundary and identical audio packets`);
} finally { await fs.rm(scratch,{recursive:true,force:true}); }
