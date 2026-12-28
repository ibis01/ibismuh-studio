// Native pre-caption frame QC, including exact FFmpeg white→white fadeblack
// limits and adversarial single-frame black defects. No external media/music.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {allocateStoryTransitionFrames,storyIntentionalBlackWindows,STORY_CUT} from "../src/lib/ibismuh/story-transition-clock";
import {renderStudioScenes,finalizeStudioArtifact,scanStoryBlackFrames,buildStoryMovingOverlapGraph,type ComposeContext} from "../src/lib/ibismuh/studio-compositor";
import {runProcess} from "../src/lib/ibismuh/proc";
const root=await fs.mkdtemp(path.join(os.tmpdir(),"tr02-black-qc-"));
const dims={width:320,height:180},fps=30;
const ff=(args:string[])=>runProcess("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{timeoutMs:120000,label:"TR02 black fixture"});
const img=path.join(root,"white.png"),audio=path.join(root,"silent.m4a");
const durationMs=4000;
const clock=allocateStoryTransitionFrames([durationMs,durationMs],fps,[STORY_CUT,{kind:"fadeblack",durationMs:800}]);
assert.deepEqual(storyIntentionalBlackWindows(clock),[{startFrame:124,endFrame:129}]);
try{
 await sharp({create:{...dims,channels:3,background:"#ffffff"}}).png().toFile(img);
 await ff(["-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t","8","-c:a","aac",audio]);
 const ctx:ComposeContext={jobId:"tr02-black",...dims,fps,storyTransitions:true,narrationPath:null,scenes:[
  {sceneRef:"a",durationMs,imagePath:img,camera:null,transition:STORY_CUT},
  {sceneRef:"b",durationMs,imagePath:img,camera:null,transition:{kind:"fadeblack",durationMs:800}},
 ],checkCancelled:async()=>{},onSceneDone:async()=>{}};
 await renderStudioScenes(ctx,root,dims,fps);
 const result=await finalizeStudioArtifact(ctx,root,dims,fps,8000,audio);
 assert(result.validation.checks.some(c=>c.id==="story-black-frames"&&c.pass&&/240 pre-caption frames/.test(c.detail)));
 const original=path.join(root,"story-overlap-0-0-0.mp4");
 const scan=await scanStoryBlackFrames(original,clock,0,240);assert.equal(scan.scanned,240);assert(scan.intentional>=1);assert.deepEqual(scan.unexpected,[]);
 const wrong=allocateStoryTransitionFrames([4000,4000],fps,[STORY_CUT,{kind:"fade",durationMs:800}]);
 assert((await scanStoryBlackFrames(original,wrong,0,240)).unexpected.length>=1);
 const injected=path.join(root,"injected.mp4");
 await ff(["-i",original,"-vf","drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='eq(n,5)+eq(n,123)+eq(n,129)+eq(n,239)'","-c:v","libx264","-crf","18","-pix_fmt","yuv420p","-an",injected]);
 const defects=await scanStoryBlackFrames(injected,clock,0,240);
 for(const frame of [5,123,129,239])assert(defects.unexpected.includes(frame),`unexpected frame ${frame} missed`);
 await assert.rejects(scanStoryBlackFrames(original,clock,0,239),/incomplete/);
 // Production finalization refuses unexpected black before captions exist:
 // replace the first raw visual input with an all-black 144-frame segment.
 const g=buildStoryMovingOverlapGraph([144,120],[{style:"fadeblack",durationSec:.8}],30);assert.equal(g.frames,240);
 await ff(["-f","lavfi","-i","color=c=black:s=320x180:r=30:d=4.8","-c:v","libx264","-pix_fmt","yuv420p","-an",path.join(root,"seg-0000.mp4")]);
 await assert.rejects(finalizeStudioArtifact({...ctx,storyCaptions:[{text:"Never mask black defect",startMs:0,endMs:8000}]},root,dims,fps,8000,audio),/unexpected Story black frame/);
 console.log(JSON.stringify({approved:scan,unexpected:defects.unexpected,wrongStyleDetected:true,lastFrameDetected:true,preCaptionRefusal:true}));
}finally{await fs.rm(root,{recursive:true,force:true});}
