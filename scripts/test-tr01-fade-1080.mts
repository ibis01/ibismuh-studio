// Manual TR01 1080p / 22s incoming scene benchmark, synthetic stills and a
// diagnostic tone only; no providers, network, external input or publish.
// Run: node --import tsx scripts/test-tr01-fade-1080.mts
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import sharp from "sharp";
import { renderStudioScenes, finalizeStudioArtifact, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { allocateStoryTransitionFrames, STORY_CUT } from "../src/lib/ibismuh/story-transition-clock";
import { runProcess } from "../src/lib/ibismuh/proc";
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"tr01-long-fade-"));
const dims={width:1920,height:1080},fps=30;
const previous=path.join(scratch,"prev.png"),incoming=path.join(scratch,"in.png"),audio=path.join(scratch,"audio.m4a");
const clock=allocateStoryTransitionFrames([2000,22000],fps,[STORY_CUT,{kind:"fade",durationMs:500}]);
const frameIds=[59,60,67,74,75,300,719],frameBytes=320*180*3;
const run=(args:string[],label:string)=>runProcess("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{timeoutMs:120_000,label});
async function sample(file:string){const r=await runProcess("ffmpeg",["-hide_banner","-loglevel","error","-threads","2","-i",file,"-vf",`select='${frameIds.map(n=>`eq(n,${n})`).join("+")}',scale=320:180:flags=area`,"-vsync","0","-f","rawvideo","-pix_fmt","rgb24","-"],{timeoutMs:120_000});assert.equal(r.stdoutBuf.length,frameBytes*frameIds.length);return (frameId:number)=>{const i=frameIds.indexOf(frameId);assert(i>=0);return r.stdoutBuf.subarray(i*frameBytes,(i+1)*frameBytes)};}
function mae(a:Buffer,b:Buffer,alpha=1,c?:Buffer){let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-(c?b[i]*(1-alpha)+c[i]*alpha:b[i]));return sum/a.length;}
async function audioHash(file:string){return (await runProcess("ffmpeg",["-v","error","-i",file,"-map","0:a:0","-c:a","copy","-f","hash","-hash","sha256","-"],{timeoutMs:30000})).stdout.trim();}
try {
 const pixels=Buffer.alloc(dims.width*dims.height*3);for(let y=0;y<dims.height;y++)for(let x=0;x<dims.width;x++){const p=(y*dims.width+x)*3;pixels[p]=x<dims.width/2?220:10;pixels[p+1]=x<dims.width/2?10:220;pixels[p+2]=10;}
 await sharp(pixels,{raw:{...dims,channels:3}}).png().toFile(previous);
 for(let y=0;y<dims.height;y++)for(let x=0;x<dims.width;x++){const p=(y*dims.width+x)*3,v=Math.round(x*255/(dims.width-1));pixels[p]=v;pixels[p+1]=(Math.floor(x/32)%2)*70+20;pixels[p+2]=255-v;}
 await sharp(pixels,{raw:{...dims,channels:3}}).png().toFile(incoming);
 await run(["-f","lavfi","-i","sine=frequency=880:sample_rate=48000:duration=24","-ac","2","-c:a","aac","-b:a","160k",audio],"diagnostic tone (not music)");
 const ctx:ComposeContext={jobId:"tr01-long-fixture",...dims,fps,narrationPath:null,storyTransitions:true,scenes:[
   {sceneRef:"previous",durationMs:2000,imagePath:previous,transition:STORY_CUT,storySourceSize:dims,camera:{start:{x:0,y:.25,w:.5,h:.5},end:{x:.5,y:.25,w:.5,h:.5},easing:"linear"}},
   {sceneRef:"incoming",durationMs:22000,imagePath:incoming,transition:{kind:"fade",durationMs:500},storySourceSize:dims,camera:{start:{x:0,y:.1,w:.8,h:.8},end:{x:.2,y:.1,w:.8,h:.8},easing:"linear"}},
 ],checkCancelled:async()=>{},onSceneDone:async(done,total)=>console.log(`raw scene ${done}/${total} finished`)};
 const cutCtx:ComposeContext={...ctx,scenes:ctx.scenes.map(s=>({...s,transition:STORY_CUT}))};
 let t=performance.now();await renderStudioScenes(cutCtx,scratch,dims,fps);const rawMs=Math.round(performance.now()-t);console.log("raw scene stage ms",rawMs);
 t=performance.now();const cut=await finalizeStudioArtifact(cutCtx,scratch,dims,fps,clock.totalMs,audio);const cutMs=Math.round(performance.now()-t);const cutPath=path.join(scratch,"cut.mp4");await fs.copyFile(cut.finalPath,cutPath);
 await renderStudioScenes(ctx,scratch,dims,fps);
 t=performance.now();const fade=await finalizeStudioArtifact(ctx,scratch,dims,fps,clock.totalMs,audio);const fadeMs=Math.round(performance.now()-t);console.log("fade final-compose elapsed ms",fadeMs);
 assert(fadeMs<120000,"bounded final fade must complete within existing 120s limit");
 const probe=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time","-of","json",fade.finalPath],{timeoutMs:120_000});const ts=(JSON.parse(probe.stdout).frames as {best_effort_timestamp_time:string}[]).map(f=>Number(f.best_effort_timestamp_time));assert.equal(ts.length,720);for(let i=0;i<ts.length;i++)assert(Math.abs(ts[i]-i/fps)<.001,`PTS ${i}`);
 const a=await sample(cutPath),b=await sample(fade.finalPath);const first=mae(b(60),a(59)),mid=mae(b(67),a(59),.5,a(67)),last=mae(b(74),a(74)),tailStart=mae(b(75),a(75)),tailMiddle=mae(b(300),a(300)),tailEnd=mae(b(719),a(719));
 assert(tailStart<5&&tailMiddle<5&&tailEnd<5);assert.equal(await audioHash(cutPath),await audioHash(fade.finalPath));
 console.log("TR01 1080p 22s incoming proof",JSON.stringify({width:dims.width,height:dims.height,fps,previousSeconds:2,incomingSeconds:22,fadeFrames:clock.scenes[1].fadeFrames,tailFrames:clock.scenes[1].frameCount-clock.scenes[1].fadeFrames,totalVideoFrames:ts.length,rawMs,cutMs,fadeMs,cutComparisonDuringFade:{first,mid,last},tailStart,tailMiddle,tailEnd,audioPacketsIdentical:true,exactPTS:true}));
}finally{await fs.rm(scratch,{recursive:true,force:true});}
