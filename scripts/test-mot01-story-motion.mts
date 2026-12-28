// Native Smart Motion binding: real legacy planner, exact run allocations,
// preview/source mapping, real FFmpeg decoded frames and strict refusals.
// Optional authorized bridge asset directory enables production-content
// tests; default CI uses generated non-musical image fixtures.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import sharp from "sharp";
import {MOTION_DEFAULTS,motionRuns,sceneFilterGraph,planSceneMovements,sampleMotionPlan,type Aspect,type MotionSettings} from "../src/lib/ibismuh/motion";
import {buildStoryMotionBindings,sampleStoryMotionRect,storyMotionGraph,validateStoryMotionBinding,rebindStoryMotionFrames,type StoryMotionBinding,type StoryMotionSceneInput} from "../src/lib/ibismuh/story-motion-binding";
import {renderStudioScenes,renderStoryBoundaryPreview,type ComposeContext} from "../src/lib/ibismuh/studio-compositor";
import {canonicalStringify} from "../src/lib/ibismuh/canonical";
import {runProcess} from "../src/lib/ibismuh/proc";

const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"mot01-motion-"));
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const receiptHash="1".repeat(64);
const assetsArg=process.argv[2];
const srcs:string[]=[];
if(assetsArg){srcs.push(path.join(assetsArg,"scene16-dvids-official-2000w.jpg"),path.join(assetsArg,"scene17-dvids-official-2000w.jpg"),path.join(assetsArg,"scene19-original.jpg"));}
else{
 for(const [i,dim] of [[0,{width:1000,height:700}],[1,{width:1000,height:700}],[2,{width:700,height:1000}]] as const){
  const b=Buffer.alloc(dim.width*dim.height*3);
  for(let y=0;y<dim.height;y++)for(let x=0;x<dim.width;x++){
   const p=(y*dim.width+x)*3;b[p]=64+Math.floor(x*160/dim.width);b[p+1]=64+Math.floor(y*160/dim.height);b[p+2]=((Math.floor(x/29)+Math.floor(y/31))%2)*110+70;
  }
  const f=path.join(scratch,`fixture-${i}.png`);await sharp(b,{raw:{...dim,channels:3}}).png().toFile(f);srcs.push(f);
 }
}
const fps=30;
const sourceInputs:StoryMotionSceneInput[]=[];
for(const [i,file] of srcs.entries()){
 const meta=await sharp(file).metadata();assert(meta.width&&meta.height);
 const title=i===0?"Bridge design blueprint":i===1?"Bridge workers inspect steel joints":"Archival bridge maintenance photograph";
 sourceInputs.push({sceneRef:`s${i}`,assetId:`catalog-${i}`,assetChecksum:sha(await fs.readFile(file)),receiptHash,sourceSize:{width:meta.width,height:meta.height},focalRegion:i===1?"left":i===2?"upper-right":"center",title,visual:title,narration:"Factual engineering explanation",camera:"pan-right",programFrameCount:i===0?360:450,sourceFrameCount:i===0?384:450});
}
if(assetsArg)assert.deepEqual(sourceInputs.map(s=>s.assetChecksum),["06f1c4b845a219b5690f2e977a89ab6af37177863f7f58edfd97a70a17d7b0c6","78a4aa42471682a0527e6be746f4dcf9942b262810c18a6092c058b78600edfe","f7d78dfe060b8b636de3a36301d123ae0bf35be3783296effefca2ac4936d6f3"]);
const rows=[];
try{
 for(const aspect of ["16:9","9:16","1:1"] as Aspect[]){
  for(const settings of [MOTION_DEFAULTS,{...MOTION_DEFAULTS,mode:"pan",curve:"linear",intensity:20},{...MOTION_DEFAULTS,mode:"zoom",intensity:1},{...MOTION_DEFAULTS,mode:"off"}] as MotionSettings[]){
   const bs=buildStoryMotionBindings({scenes:sourceInputs,fps,aspect,settings});
   for(const b of bs){
    validateStoryMotionBinding(b);
    const persisted=JSON.parse(canonicalStringify(b)) as StoryMotionBinding;validateStoryMotionBinding(persisted);
    assert.deepEqual(persisted,b);
    assert.deepEqual(sampleStoryMotionRect(persisted,0),sampleStoryMotionRect(b,0));
    const target=aspect==="16:9"?{width:1280,height:720}:aspect==="9:16"?{width:720,height:1280}:{width:720,height:720};
    assert.equal(storyMotionGraph(persisted,target),storyMotionGraph(b,target));
    for(let i=0;i<b.sourceFrameCount;i++){
     const r=sampleStoryMotionRect(b,i),f=b.sourceFocal;
     assert(r.x>=-1e-9&&r.y>=-1e-9&&r.x+r.w<=1+1e-9&&r.y+r.h<=1+1e-9,"crop must remain inside original source");
     assert(f.x>=r.x-1e-9&&f.x<=r.x+r.w+1e-9&&f.y>=r.y-1e-9&&f.y<=r.y+r.h+1e-9,"approved focal must stay in every crop");
     const asp=aspect==="16:9"?16/9:aspect==="9:16"?9/16:1;
     assert(Math.abs(r.w*b.sourceSize.width/(r.h*b.sourceSize.height)-asp)<1e-9);
    }
    const rebound=rebindStoryMotionFrames(b,b.programFrameCount+24);
    assert.deepEqual(rebound.plan,b.plan);assert.deepEqual(rebound.baseCrop,b.baseCrop);
   }
  }
 }
 const bs=buildStoryMotionBindings({scenes:sourceInputs,fps,aspect:"16:9",settings:MOTION_DEFAULTS});
 assert(bs[0].plan.shots.length>=2);assert(bs[1].plan.shots.length>=2);
 assert.throws(()=>validateStoryMotionBinding({...bs[0],baseCrop:{...bs[0].baseCrop,x:bs[0].baseCrop.x+2}}),/crop/);
 assert.throws(()=>validateStoryMotionBinding({...bs[0],receiptHash:"wrong"}),/identity/);
 assert.throws(()=>validateStoryMotionBinding({...bs[0],plan:{...bs[0].plan,shots:[{...bs[0].plan.shots[0],kind:"shake"}]}}),/shot/);
 assert.throws(()=>sampleStoryMotionRect(bs[0],bs[0].sourceFrameCount),/frame sample/);
 // Pin existing legacy compiler/sampler unchanged when native opt-in absent.
 const leg=planSceneMovements([{index:1,title:"Map",narration:"Map",visual:"Map",camera:"pan-right",mood:"",caption:"",hostInScene:false,rehook:false,sfx:"none"}],MOTION_DEFAULTS,{durationsSec:[12]})[0];
 assert.match(sceneFilterGraph({dur:12,plan:leg,settings:MOTION_DEFAULTS,fps}),/trim=start_frame=.*zoompan/);
 assert(sampleMotionPlan(leg,MOTION_DEFAULTS,0,12,fps).scale>=1);

 const testSets:{binding:StoryMotionBinding;file:string;dims:{width:number;height:number}}[]=[
  {binding:bs[0],file:srcs[0],dims:assetsArg?{width:1920,height:1080}:{width:640,height:360}},
  {binding:buildStoryMotionBindings({scenes:[sourceInputs[2]],fps,aspect:"9:16",settings:{...MOTION_DEFAULTS,curve:"linear"}})[0],file:srcs[2],dims:assetsArg?{width:720,height:1280}:{width:360,height:640}},
 ];
 for(const [i,{binding:b,file,dims}] of testSets.entries()){
   const graph=storyMotionGraph(b,dims);
   assert(graph.includes("crop=")&&!graph.includes("force_original_aspect_ratio"));
   const runs=motionRuns(b.plan,b.sourceFrameCount);
   const frames=[...new Set([0,Math.floor(b.sourceFrameCount/2),b.sourceFrameCount-1,...runs.slice(0,-1).flatMap(r=>[r.end-1,r.end])])].sort((x,y)=>x-y);
   const out=path.join(scratch,`real-${i}.mp4`),started=Date.now();
   await runProcess("ffmpeg",["-y","-threads","2","-i",file,"-filter_complex_threads","1","-filter_complex",graph,"-map","[v]","-r",String(fps),"-frames:v",String(b.sourceFrameCount),"-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-threads","2","-an",out],{timeoutMs:120000,label:"MOT01 native real sampled graph"});
   const elapsedMs=Date.now()-started;
   const p=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time","-of","json",out],{timeoutMs:30000});
   const pts=(JSON.parse(p.stdout).frames as {best_effort_timestamp_time:string}[]).map(r=>Math.round(Number(r.best_effort_timestamp_time)*fps));
   assert.deepEqual(pts,Array.from({length:b.sourceFrameCount},(_,i)=>i));
   const ow=dims.width>dims.height?160:90,oh=dims.width>dims.height?90:160,size=ow*oh*3;
   const decoded=(await runProcess("ffmpeg",["-v","error","-threads","2","-i",out,"-vf",`select='${frames.map(n=>`eq(n,${n})`).join("+")}',scale=${ow}:${oh}`,"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"],{timeoutMs:30000})).stdoutBuf;
   assert.equal(decoded.length,size*frames.length);
   const errors=[];
   for(const [j,n] of frames.entries()){
    const r=sampleStoryMotionRect(b,n);
    const left=Math.round(r.x*b.sourceSize.width),top=Math.round(r.y*b.sourceSize.height);
    const width=Math.min(b.sourceSize.width-left,Math.max(1,Math.round(r.w*b.sourceSize.width))),height=Math.min(b.sourceSize.height-top,Math.max(1,Math.round(r.h*b.sourceSize.height)));
    const expected=await sharp(file).extract({left,top,width,height}).resize(ow,oh,{fit:"fill"}).removeAlpha().raw().toBuffer();
    const actual=decoded.subarray(j*size,(j+1)*size);
    let sum=0;for(let k=0;k<size;k++)sum+=Math.abs(actual[k]-expected[k]);errors.push({frame:n,mae:sum/size});
   }
   // Real encoded pixels compared to independently source-cropped preview
   // samples: RGB interpolation/color matrix differences are tolerated, not
   // falsely described as bit-identical. A wrong shot/crop exceeds the gate.
   assert(errors.every(e=>e.mae<12),JSON.stringify(errors));
   rows.push({aspect:b.aspect,dims,sourceFrameCount:b.sourceFrameCount,runEnds:runs.map(r=>r.end),elapsedMs,errors});
   console.log(JSON.stringify(rows.at(-1)));
   await fs.rm(out);
 }
 // Real native compositor path incl selected pair and outgoing postroll;
 // small resolution for routine CI, 720p private boundary if real assets.
 const dims=assetsArg?{width:1280,height:720}:{width:320,height:180};
 const ctx:ComposeContext={jobId:"mot01-fixture",...dims,fps,storyTransitions:true,narrationPath:null,scenes:[
  {sceneRef:bs[0].sceneRef,durationMs:12000,imagePath:srcs[0],storySourceSize:bs[0].sourceSize,storyMotion:bs[0],camera:null,transition:{kind:"cut",durationMs:0}},
  {sceneRef:bs[1].sceneRef,durationMs:15000,imagePath:srcs[1],storySourceSize:bs[1].sourceSize,storyMotion:bs[1],camera:null,transition:{kind:"fade",durationMs:800}},
 ],checkCancelled:async()=>{},onSceneDone:async()=>{}};
 const previewDir=path.join(scratch,"preview");
 const preview=await renderStoryBoundaryPreview({ctx,scratch:previewDir,dims,fps,boundaryIndex:1});
 assert.equal(preview.startFrame,345);assert.equal(preview.frameCount,54);
 // Strict byte identity mismatch is rejected independently of geometry.
 await assert.rejects(renderStudioScenes({...ctx,scenes:[{...ctx.scenes[0],storyMotion:{...bs[0],assetChecksum:"0".repeat(64)}},ctx.scenes[1]]},scratch,dims,fps),/source bytes differ/);
 console.log(JSON.stringify({scope:assetsArg?"verified original bridge images":"local generated image fixtures",rows,preview:{startFrame:preview.startFrame,frameCount:preview.frameCount,transitionFrames:preview.transitionFrames},sourceHashRefusal:true}));
} finally { await fs.rm(scratch,{recursive:true,force:true}); }
