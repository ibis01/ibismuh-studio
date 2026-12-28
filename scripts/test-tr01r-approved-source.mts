// Local optional engineering proof with owner-approved original source slice.
// Requires the authorized source directory and reference; never downloads.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {renderStudioScenes,finalizeStudioArtifact,type ComposeContext,type ComposeSceneInput} from "../src/lib/ibismuh/studio-compositor";
import {runProcess} from "../src/lib/ibismuh/proc";
import {type StoryCaptionCue} from "../src/lib/ibismuh/story-caption-style";
if (!process.argv[2] || !process.argv[3] || !process.argv[4]) throw Error("Pass the extracted authorized source archive, final comparison receipt JSON, and approved A reference MP4");
const root=path.resolve(process.argv[2]),receiptPath=path.resolve(process.argv[3]),reference=path.resolve(process.argv[4]);
assert.equal(createHash("sha256").update(await fs.readFile(reference)).digest("hex"),"e389bd5df3399b55de21b780aaf4bb717e4d6c9a79a58575cbfc7e4c7347e881");
const scratch=path.join(root,"production-a");
await fs.mkdir(scratch,{recursive:true});
const receipt=JSON.parse(await fs.readFile(receiptPath,"utf8")) as {scenes:ComposeSceneInput[];sources:{file:string;checksum:string;kind:string}[];frameBounds:number[]};
const durations=[6244,15125,5200];
const dims={width:1920,height:1080},fps=30,totalMs=26569;
const scenes:ComposeSceneInput[]=receipt.scenes.map((s,i)=>({...s,durationMs:durations[i],imagePath:receipt.sources[i].kind==="image"?path.join(root,"assets",receipt.sources[i].file):null,videoPath:receipt.sources[i].kind==="video"?path.join(root,"assets",receipt.sources[i].file):undefined,transition:i?{kind:"fade",durationMs:800}:{kind:"cut",durationMs:0}}));
for(const a of receipt.sources) assert.equal(createHash("sha256").update(await fs.readFile(path.join(root,"assets",a.file))).digest("hex"),a.checksum);
const srt=await fs.readFile(path.join(root,"TR01R-comparison.srt"),"utf8");
function ms(s:string){const m=s.match(/(\d+):(\d+):(\d+),(\d+)/);assert(m);return (+m[1]*3600 + +m[2]*60 + +m[3])*1000 + +m[4];}
const cues:StoryCaptionCue[]=srt.trim().split(/\r?\n\r?\n/).map(c=>{const lines=c.split(/\r?\n/);const [startMs,endMs]=lines[1].split(" --> ").map(ms);return{startMs,endMs,text:lines.slice(2).join("\n")}});
const ctx:ComposeContext={jobId:"tr01r-approved-source",...dims,fps,scenes,narrationPath:null,storyTransitions:true,storyCaptions:cues,checkCancelled:async()=>{},onSceneDone:async(d,t)=>console.log("raw source",d,t)};
let t=Date.now();await renderStudioScenes(ctx,scratch,dims,fps);console.log("raw elapsed ms",Date.now()-t);
const voice=path.join(scratch,"approved-reference-narration.m4a");
await runProcess("ffmpeg",["-v","error","-y","-i",reference,"-map","0:a:0","-c:a","copy",voice],{timeoutMs:20000});
t=Date.now();const result=await finalizeStudioArtifact(ctx,scratch,dims,fps,totalMs,voice);console.log("final elapsed ms",Date.now()-t,result.sha256,result.finalPath);
const probe=await runProcess("ffprobe",["-v","error","-select_streams","v:0","-show_entries","frame=best_effort_timestamp_time","-of","json",result.finalPath],{timeoutMs:120000});
const ts=(JSON.parse(probe.stdout).frames as {best_effort_timestamp_time:string}[]).map(x=>Math.round(Number(x.best_effort_timestamp_time)*fps));assert.deepEqual(ts,Array.from({length:797},(_,i)=>i));
const pcm=async(f:string)=>(await runProcess("ffmpeg",["-v","error","-i",f,"-map","0:a:0","-f","s16le","-"],{timeoutMs:120000})).stdoutBuf;
assert.deepEqual(await pcm(result.finalPath),await pcm(reference));
const decodedFrames=async(f:string)=>(await runProcess("ffmpeg",["-v","error","-i",f,"-map","0:v:0","-f","framemd5","-"],{timeoutMs:120000})).stdout;
const hashes=(raw:string)=>raw.split(/\r?\n/).filter(line=>/^0,/.test(line)).map(line=>line.split(",").at(-1)?.trim());
assert.deepEqual(hashes(await decodedFrames(result.finalPath)), hashes(await decodedFrames(reference)));
console.log("797 exact CFR frames, every decoded frame hash and audio PCM identical to approved A");
