// Actual source-media engineering matrix using the already authorized
// original bridge-derived visual segments. No network, audio generation,
// providers, deployment; all styles use trusted program-frame clocks.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { TRANSITIONS,xfadeTransitionOf } from "../src/lib/ibismuh/transitions";
import { allocateStoryTransitionFrames,storyTransitionDefaultMs,storyIntentionalBlackWindows,storyBlackIntervalIsIntentional,STORY_CUT } from "../src/lib/ibismuh/story-transition-clock";
import { buildStoryMovingOverlapGraph,buildStoryBoundaryPreviewGraph } from "../src/lib/ibismuh/studio-compositor";
import { runProcess } from "../src/lib/ibismuh/proc";

if(!process.argv[2])throw Error("Explicit local authorized reference source/proof directory required");
const root=path.resolve(process.argv[2]);
const dir=path.join(root,"tr02-catalog");
await fs.mkdir(dir,{recursive:true});
const fps=30,w=320,h=180;
const raw=Array.from({length:3},(_,i)=>path.join(root,"production-a",`seg-${String(i).padStart(4,"0")}.mp4`));
const rawHashes=["a2d6fa4a375b32c3c7239909f0f96159bdbd25a32b46958a9c932a689a6d4157","bc3af518a28f83174781273582b54471e14fd8a713f772a37b56db7dcca5269c","3fe115edc3e1cc3ee561f3b1c8a6a95872b0c1a9dab2de972bc1da2c828b6aa1"];
for(const [i,file] of raw.entries())assert.equal(createHash("sha256").update(await fs.readFile(file)).digest("hex"),rawHashes[i]);
const ff=(args:string[])=>runProcess("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{timeoutMs:120000,label:"TR02 catalog real media"});
const x264=["-c:v","libx264","-preset","veryfast","-crf","20","-pix_fmt","yuv420p","-color_range","tv","-threads","2"];
const audio=path.join(dir,"same-narration.m4a");await ff(["-i",path.join(root,"render/same-narration.m4a"),"-t","8","-map","0:a:0","-c:a","copy",audio]);
const hashAudio=async(file:string)=>(await ff(["-i",file,"-map","0:a:0","-c:a","copy","-f","hash","-hash","sha256","-"])).stdout.trim();
const expectedAudio=await hashAudio(audio);
const decode=async(file:string)=> (await ff(["-threads","2","-i",file,"-map","0:v:0","-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"])).stdoutBuf;
const frameSize=w*h*3;
const frames=async(file:string)=>{const p=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time","-of","json",file],{timeoutMs:30000});return (JSON.parse(p.stdout).frames as {best_effort_timestamp_time:string}[]).map(f=>Math.round(Number(f.best_effort_timestamp_time)*fps));};
function mae(a:Buffer,b:Buffer){assert.equal(a.length,b.length);let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);return sum/a.length;}
const rows=[];
for(const style of TRANSITIONS.map(t=>t.id)){
 for(const [left,right] of [[0,1],[1,2]]){
   const clock=allocateStoryTransitionFrames([4000,4000],fps,[STORY_CUT,{kind:style,durationMs:storyTransitionDefaultMs(style)}]);
   const n=clock.scenes[1].fadeFrames;
   // 4s each + longest 42-frame overlap: scene17 and 18 both have enough
   // original decoded frames. Retain 120+n real source frames.
   const sourceA=raw[left],sourceB=raw[right];
   // Scale the exact authoritative source-frame slice once. (Full raw
   // source 19 has 156 actual frames, enough for its 120-frame incoming.)
   const aFile=path.join(dir,`uniform-input-a-${left}-${n}.mp4`),bFile=path.join(dir,`uniform-input-b-${right}.mp4`);
   for(const [source,dest,count] of [[sourceA,aFile,120+n],[sourceB,bFile,120]] as const){
      try{await fs.access(dest);}catch{await ff(["-threads","2","-i",source,"-vf",`scale=${w}:${h}:in_range=auto:out_range=tv:in_color_matrix=auto:out_color_matrix=bt709,setsar=1,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,"-frames:v",String(count),...x264,"-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-an",dest]);}
      assert.equal((await frames(dest)).length,count);
   }
   const full=n?buildStoryMovingOverlapGraph([120+n,120],[{style,durationSec:n/fps}],fps).video:"[0:v][1:v]concat=n=2:v=1:a=0,fps=30,settb=1/30,setpts=N[v]";
   if(n)assert(full.includes(`transition=${xfadeTransitionOf(style)}:`));
   const preview=buildStoryBoundaryPreviewGraph(clock,1);
   const output=path.join(dir,`full-${style}-${left}.mp4`),clip=path.join(dir,`preview-${style}-${left}.mp4`);
   await ff(["-threads","2","-i",aFile,"-threads","2","-i",bFile,"-i",audio,"-filter_complex_threads","1","-filter_complex",full,"-map","[v]","-map","2:a:0","-r","30","-frames:v","240",...x264,"-c:a","copy",output]);
   await ff(["-threads","2","-i",aFile,"-threads","2","-i",bFile,"-filter_complex_threads","1","-filter_complex",preview.video,"-map","[v]","-r","30","-frames:v",String(preview.frameCount),...x264,"-an",clip]);
   assert.deepEqual(await frames(output),Array.from({length:240},(_,i)=>i));
   assert.deepEqual(await frames(clip),Array.from({length:preview.frameCount},(_,i)=>i));
   assert.equal(await hashAudio(output),expectedAudio);
   const f=await decode(output),p=await decode(clip);
   assert.equal(f.length,240*frameSize);assert.equal(p.length,preview.frameCount*frameSize);
   const target=f.subarray(preview.startFrame*frameSize,(preview.startFrame+preview.frameCount)*frameSize);
   const error=mae(target,p);
   const rawGraph=async(graph:string,count:number)=>(await ff(["-threads","2","-i",aFile,"-threads","2","-i",bFile,"-filter_complex_threads","1","-filter_complex",graph,"-map","[v]","-fps_mode","passthrough","-frames:v",String(count),"-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"])).stdoutBuf;
   const rawFull=await rawGraph(full,240),rawPreview=await rawGraph(preview.video,preview.frameCount);
   assert.equal(rawFull.length,240*frameSize);assert.equal(rawPreview.length,preview.frameCount*frameSize);
   assert(rawFull.subarray(preview.startFrame*frameSize,(preview.startFrame+preview.frameCount)*frameSize).equals(rawPreview),`exact graph pixels drift: ${style} ${left}`);
   assert(error<6,`preview graph parity: ${style} ${left} MAE ${error}`);
   const row={style,direction:left===0?"still-stock":"stock-still",overlapFrames:n,previewFrames:preview.frameCount,startFrame:preview.startFrame,previewRGBMAE:error,exactPreEncodeGraphPixels:true,exactCFR:true,copiedAudio:true};rows.push(row);console.log(JSON.stringify(row));
 }
}
// Prove source-independent fadeblack threshold on a true white test card,
// not by exempting every black frame inside the authored overlap.
const dip=allocateStoryTransitionFrames([4000,4000],fps,[STORY_CUT,{kind:"fadeblack",durationMs:800}]);
assert.deepEqual(storyIntentionalBlackWindows(dip),[{startFrame:124,endFrame:129}]);
assert(storyBlackIntervalIsIntentional(dip,124,129));
assert(!storyBlackIntervalIsIntentional(dip,123,129));assert(!storyBlackIntervalIsIntentional(dip,124,130));assert(!storyBlackIntervalIsIntentional(dip,121,122));assert(!storyBlackIntervalIsIntentional(dip,144,145));
await fs.writeFile(path.join(dir,"receipt.json"),JSON.stringify({rows,expectedAudio,scope:"Real rights-cleared original source derivative graph matrix; 320x180 for bounded checks, not normal UI production acceptance"}));
console.log("PASS: 18 existing catalog entries × 2 real source directions, exact CFR/PCM preview parity and strict authored-black range");
