// TR01 offline proof: exact cut/fade frame allocation, real decoded visual
// handoff, no narration overlap or caption ghost. Synthetic color/motion
// fixtures + a single diagnostic tone; no music or provider calls.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { allocateStoryTransitionFrames, storyFrameAtTime, storySceneProgress, storyTransitionProgress, storyTransitionDefaultMs, STORY_CUT, type StoryTransitionSpec } from "../src/lib/ibismuh/story-transition-clock";
import { buildStoryMovingOverlapGraph, finalizeStudioArtifact, renderStudioScenes, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { renderStoryCaptionPng } from "../src/lib/ibismuh/story-caption-overlay";
import { storyCaptionLayout } from "../src/lib/ibismuh/story-caption-style";
import { TRANSITIONS, xfadeTransitionOf } from "../src/lib/ibismuh/transitions";
import { runProcess } from "../src/lib/ibismuh/proc";

const fps=30,dims={width:320,height:180},durations=[1017,1017,1017];
const fade:StoryTransitionSpec={kind:"fade",durationMs:300};
const allocation=allocateStoryTransitionFrames(durations,fps,[STORY_CUT,fade,STORY_CUT]);
assert.deepEqual(allocation.scenes,[{style:"cut",startFrame:0,frameCount:31,fadeFrames:0,postRollFrames:9,sourceFrameCount:40},{style:"fade",startFrame:31,frameCount:30,fadeFrames:9,postRollFrames:0,sourceFrameCount:30},{style:"cut",startFrame:61,frameCount:31,fadeFrames:0,postRollFrames:0,sourceFrameCount:31}]);
assert.equal(allocation.totalFrames,92); // independent rounding would wrongly emit 93
assert.equal(storyTransitionProgress(0,9),0);assert.equal(storyTransitionProgress(4,9),4/9);assert.equal(storyTransitionProgress(8,9),8/9);assert.equal(storyTransitionProgress(9,9),1);assert.equal(storyTransitionProgress(0,0),1);
assert.equal(storySceneProgress(30,31),1);assert.equal(storySceneProgress(0,31),0);
assert.deepEqual(storyFrameAtTime(allocation,31*1000/fps),{frame:31,sceneIndex:1,localFrame:0});
assert.deepEqual(storyFrameAtTime(allocation,99999),{frame:91,sceneIndex:2,localFrame:30});
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[fade,STORY_CUT,STORY_CUT]),/first Story scene/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"fade",durationMs:500},STORY_CUT]),/40%/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"cut",durationMs:200},STORY_CUT]),/zero/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT,{kind:"not-a-transition",durationMs:300} as StoryTransitionSpec,STORY_CUT]),/Unsupported/);
assert.throws(()=>allocateStoryTransitionFrames(durations,fps,[STORY_CUT]),/align/);
assert.equal(TRANSITIONS.length,18);
for(const {id:style} of TRANSITIONS){
 const durationMs=storyTransitionDefaultMs(style);
 const clock=allocateStoryTransitionFrames([4000,4000],30,[STORY_CUT,{kind:style,durationMs}]);
 assert.equal(clock.totalFrames,240);assert.equal(clock.scenes[1].style,style);
 const n=clock.scenes[1].fadeFrames;
 assert.equal(clock.scenes[0].sourceFrameCount,120+n);
 if(style==="cut"){assert.equal(n,0);continue;}
 const graph=buildStoryMovingOverlapGraph([120+n,120],[{style,durationSec:n/30}],30);
 assert.equal(graph.frames,240);assert(graph.video.includes(`transition=${xfadeTransitionOf(style)}:`));
 if(style==="iris")assert.equal(n,8);
 if(style==="whiteout")assert.equal(n,42);
 if(style==="zoomthrough")assert.equal(n,14);
}
console.log("✓ cumulative Story transition frame clock, first/last samples and fail-closed duration/style/boundaries");
const graph=buildStoryMovingOverlapGraph([75,660],[{style:"fade",durationSec:0.5}],30);
assert.equal(graph.frames,720);
assert.match(graph.video,/xfade=transition=fade:duration=0.500:offset=2.000/);
assert(!/tpad|blend=all_expr|acrossfade/.test(graph.video));
assert.throws(()=>buildStoryMovingOverlapGraph([75,660],[{style:"cut",durationSec:0}],30),/invalid/);
console.log("✓ legacy moving overlap consumes only real post-roll, no held frame/audio graph");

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
async function assertUniformCutStream(file:string,frames:number):Promise<void>{
  const p=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time,pix_fmt,color_range,color_space,color_primaries,color_transfer,sample_aspect_ratio","-of","json",file],{timeoutMs:30000});
  const list=JSON.parse(p.stdout).frames as {best_effort_timestamp_time:string;pix_fmt:string;color_range:string;color_space:string;color_primaries:string;color_transfer:string;sample_aspect_ratio:string}[];
  assert.equal(list.length,frames);
  for(const [i,f] of list.entries()){
    assert.equal(Math.round(Number(f.best_effort_timestamp_time)*fps),i);
    assert.equal(f.pix_fmt,"yuv420p");assert.equal(f.color_range,"tv");assert.equal(f.color_space,"bt709");assert.equal(f.color_primaries,"bt709");assert.equal(f.color_transfer,"bt709");assert.equal(f.sample_aspect_ratio,"1:1");
  }
}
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
  await renderStudioScenes(cutCtx,scratch,dims,fps);
  const cut=await finalizeStudioArtifact(cutCtx,scratch,dims,fps,allocation.totalMs,audioPath);const cutPath=path.join(scratch,"cut.mp4");await fs.copyFile(cut.finalPath,cutPath);
  await renderStudioScenes(ctx,scratch,dims,fps);
  const outgoing=await decoded(path.join(scratch,"seg-0000.mp4")),incoming=await decoded(path.join(scratch,"seg-0001.mp4"));
  const blended=await finalizeStudioArtifact(ctx,scratch,dims,fps,allocation.totalMs,audioPath);const fadePath=path.join(scratch,"fade.mp4");await fs.copyFile(blended.finalPath,fadePath);
  const cutPixels=await decoded(cutPath),fadePixels=await decoded(fadePath);
  assert.equal(cutPixels.length,allocation.totalFrames*frameBytes);assert.equal(fadePixels.length,cutPixels.length);
  const prev=frame(outgoing,31),before=frame(outgoing,0);assert(colorMean(before)[0]>180);
  const firstErr=delta(frame(fadePixels,31),prev);
  const midErr=delta(frame(fadePixels,35),frame(outgoing,35),4/9,frame(incoming,4));
  const lastErr=delta(frame(fadePixels,39),frame(outgoing,39),8/9,frame(incoming,8));
  const postErr=delta(frame(fadePixels,40),frame(incoming,9));
  const outgoingMotion=delta(frame(outgoing,31),frame(outgoing,39));
  console.log("TR01R decoded errors",JSON.stringify({firstErr,midErr,lastErr,postErr,outgoingMotion}));
  assert(firstErr<5&&midErr<8&&lastErr<8&&postErr<5&&outgoingMotion>2);
  assert(delta(frame(fadePixels,60),frame(cutPixels,60))<5);assert.equal(delta(frame(fadePixels,61),frame(cutPixels,61)),0,"later stock hard cut unchanged");
  for(const file of [cutPath,fadePath]){const ts=await frameTimes(file);assert.equal(ts.length,allocation.totalFrames);for(let i=0;i<ts.length;i++)assert(Math.abs(ts[i]-i/fps)<0.001,`nonuniform Story frame timestamp ${i}`);}
  await assertUniformCutStream(cutPath,92);await assertUniformCutStream(fadePath,92);
  assert.equal(await audioHash(cutPath),await audioHash(fadePath),"fade leaves copied narration packets unchanged");
  const captioned=await finalizeStudioArtifact({...ctx,storyCaptions:[{text:"AAAAAA",startMs:0,endMs:1017},{text:"WWWWWW",startMs:1017,endMs:2034},{text:"END",startMs:2034,endMs:3051}]},scratch,dims,fps,allocation.totalMs,audioPath);
  await assertUniformCutStream(captioned.finalPath,92);
  const burned=await decoded(captioned.finalPath);assert.equal(burned.length,fadePixels.length);
  const boundaryMask=decodedMask(frame(burned,31)),newMask=await captionMask("WWWWWW"),oldMask=await captionMask("AAAAAA");
  const newIou=iou(boundaryMask,newMask),oldIou=iou(boundaryMask,oldMask);console.log("TR01 caption mask",JSON.stringify({newIou,oldIou}));
  assert(newIou>0.6&&newIou>oldIou+0.15,"first fade frame contains only NEW caption, not outgoing caption ghost");
  assert.equal(await audioHash(captioned.finalPath),await audioHash(cutPath),"visible captions do not alter copied narration packets");
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],storySourceSize:{width:800,height:450}},...ctx.scenes.slice(1)]},scratch,dims,fps),/source image dimensions mismatch/);
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],storySourceSize:undefined},...ctx.scenes.slice(1)]},scratch,dims,fps),/actual source image dimensions/);
  const stock={...ctx.scenes[1],imagePath:null,videoPath:clip,camera:null};
  const mixed={...ctx,scenes:[ctx.scenes[0],stock,{...ctx.scenes[1],sceneRef:"s3",durationMs:durations[2]}]};
  await renderStudioScenes(mixed,scratch,dims,fps);
  const mixedResult=await finalizeStudioArtifact(mixed,scratch,dims,fps,allocation.totalMs,audioPath);
  assert.equal((await frameTimes(mixedResult.finalPath)).length,92);
  await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],imagePath:null,videoPath:clip,camera:null},stock,ctx.scenes[2]]},scratch,dims,fps),/stock-to-stock/);
  const tooShort=path.join(scratch,"too-short.mp4");await ff(["-i",clip,"-t","1.1","-c","copy",tooShort]);
  await assert.rejects(renderStudioScenes({...mixed,scenes:[mixed.scenes[0],{...stock,videoPath:tooShort},mixed.scenes[2]]},scratch,dims,fps),/does not cover/);
  // Force a recursive legacy blend above the four-input decoder cap.
  // Compare decoded video against the same single complete legacy graph.
  const groupCtx:ComposeContext={...ctx,scenes:Array.from({length:5},(_,i)=>({...ctx.scenes[i%2],sceneRef:`group-${i}`,durationMs:1000,transition:i?fade:STORY_CUT}))};
  await renderStudioScenes(groupCtx,scratch,dims,fps);
  const groupAudio=path.join(scratch,"group-audio.m4a");await ff(["-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t","5","-c:a","aac",groupAudio]);
  const groupResult=await finalizeStudioArtifact(groupCtx,scratch,dims,fps,5000,groupAudio);
  const directPath=path.join(scratch,"full-legacy-reference.mp4");
  const direct=buildStoryMovingOverlapGraph([39,39,39,39,30],Array.from({length:4},()=>({style:"fade",durationSec:.3})),fps);
  await ff([...Array.from({length:5},(_,i)=>["-threads","2","-i",path.join(scratch,`seg-${String(i).padStart(4,"0")}.mp4`)]).flat(),"-filter_complex_threads","1","-filter_complex",direct.video,"-map","[v]","-r","30","-frames:v","150","-c:v","libx264","-preset","veryfast","-crf","20","-pix_fmt","yuv420p","-color_range","tv","-threads","2","-an",directPath]);
  const directPixels=await decoded(directPath),groupPixels=await decoded(groupResult.finalPath);
  assert.equal(directPixels.length,150*frameBytes);assert.equal(groupPixels.length,directPixels.length);
  const groupMae=delta(groupPixels,directPixels);assert(groupMae<3,`recursive legacy group pixel MAE ${groupMae}`);
  assert.deepEqual((await frameTimes(groupResult.finalPath)).map(t=>Math.round(t*fps)),Array.from({length:150},(_,i)=>i));
  console.log("✓ five-scene bounded recursive legacy overlap vs complete reference, decoded mean RGB delta",groupMae);
  console.log(`✓ real ${allocation.totalFrames}-frame cut/fade/visible-caption MP4s share exact CFR clock, moving still camera sample, outgoing crop, caption boundary and identical audio packets`);
} finally { await fs.rm(scratch,{recursive:true,force:true}); }
