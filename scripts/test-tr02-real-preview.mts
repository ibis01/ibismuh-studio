// Real authorized A source media: execute public server preview seam,
// with unrelated paths intentionally withheld as in private preview jobs.
// Compare matching preview window to already approved uncaptioned A output.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { renderStoryBoundaryPreview,scanStoryBlackFrames,type ComposeContext,type ComposeSceneInput } from "../src/lib/ibismuh/studio-compositor";
import { allocateStoryTransitionFrames } from "../src/lib/ibismuh/story-transition-clock";
import { runProcess } from "../src/lib/ibismuh/proc";
if(!process.argv[2])throw Error("Explicit local authorized reference source/proof directory required");
const root=path.resolve(process.argv[2]);
const dims={width:1920,height:1080},fps=30;
const receipt=JSON.parse(await fs.readFile(path.join(root,"TR01R-comparison-final-receipt.json"),"utf8")) as {scenes:ComposeSceneInput[];sources:{file:string;checksum:string;kind:string}[]};
const durations=[6244,15125,5200];
const scenes:ComposeSceneInput[]=receipt.scenes.map((s,i)=>({...s,durationMs:durations[i],imagePath:receipt.sources[i].kind==="image"?path.join(root,"assets",receipt.sources[i].file):null,videoPath:receipt.sources[i].kind==="video"?path.join(root,"assets",receipt.sources[i].file):undefined,transition:i?{kind:"fade",durationMs:800}:{kind:"cut",durationMs:0}}));
for(const a of receipt.sources)assert.equal(createHash("sha256").update(await fs.readFile(path.join(root,"assets",a.file))).digest("hex"),a.checksum);
const clock=allocateStoryTransitionFrames(durations,fps,scenes.map(s=>s.transition));
const reference=path.join(root,"production-a/story-overlap-0-0-0.mp4");
assert.equal(createHash("sha256").update(await fs.readFile(reference)).digest("hex"),"ba998ebe66f5e69597684f5262fff8754d0398783d151d331679cf3eb05914d5");
const scan=await scanStoryBlackFrames(reference,clock,0,clock.totalFrames);assert.deepEqual(scan,{scanned:797,intentional:0,unexpected:[]});
const frameBytes=320*180*3;
const decode=async(file:string,start:number,count:number)=>(await runProcess("ffmpeg",["-v","error","-threads","2","-i",file,"-vf",`trim=start_frame=${start}:end_frame=${start+count},scale=320:180`,"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"],{timeoutMs:120000})).stdoutBuf;
const rows=[];
for(const boundaryIndex of [1,2]){
 const ctx:ComposeContext={jobId:"tr02-real-preview",...dims,fps,scenes:scenes.map((s,i)=>i===boundaryIndex||i===boundaryIndex-1?s:{...s,imagePath:null,videoPath:undefined}),storyTransitions:true,narrationPath:null,checkCancelled:async()=>{},onSceneDone:async()=>{}};
 const scratch=path.join(root,`production-preview-${boundaryIndex}`);
 const start=Date.now(),out=await renderStoryBoundaryPreview({ctx,scratch,dims,fps,boundaryIndex});
 const elapsedMs=Date.now()-start;
 assert(out.frameCount===54&&out.transitionFrames===24&&out.startFrame===clock.scenes[boundaryIndex].startFrame-15);
 const a=await decode(reference,out.startFrame,out.frameCount),b=await decode(out.file,0,out.frameCount);
 assert.equal(a.length,out.frameCount*frameBytes);assert.equal(b.length,a.length);
 let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);const mae=sum/a.length;assert(mae<5);
 const row={boundaryIndex,...out,elapsedMs,previewDecodedRGBMAE:mae};rows.push(row);console.log(JSON.stringify(row));
}
await fs.writeFile(path.join(root,"tr02-real-preview-receipt.json"),JSON.stringify({scope:"Actual full server preview helper; 1080p30 same source/camera/A overlap, local preview independently lossy-encoded, no audio or captions",rows,scan}));
