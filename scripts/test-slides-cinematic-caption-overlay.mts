// Native FFmpeg overlay proof only: synthetic picture, no voice/provider.
// Exercises exact preview/global frame windows, gaps, old receipt and tamper rejection.
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {burnAuthoredSlideCaptions,mergeAuthoredCaptionQc,verifyDecodedAuthoredCaptionProgram} from "../src/lib/ibismuh/authored-slide-captions";
import {runProcess} from "../src/lib/ibismuh/proc";
import type {AuthoredSlideCaptionCue} from "../src/lib/ibismuh/authored-slides-contract";
const root=await mkdtemp(path.join(os.tmpdir(),"cinema-caption-")),dims={width:1920,height:1080};
const cue=(sceneRef:string,text:string,startMs:number,endMs:number):AuthoredSlideCaptionCue=>({sceneRef,text,startMs,endMs,contract:"authored-slide-captions-v5",timingSource:"sentence-timestamps/proportional-words"});
const list=[cue("s1","Heat follows the pipe.",500,2000),cue("s2","The fan moves air.",3500,5000)];
const picture=path.join(root,"base.mp4");
try {
 await runProcess("ffmpeg",["-nostdin","-y","-v","error","-f","lavfi","-i","color=c=0xf7f7f8:s=1920x1080:r=30:d=3","-vf","drawbox=x=0:y=0:w=iw:h=792:color=0x0d1a2d:t=fill","-c:v","libx264","-pix_fmt","yuv420p","-colorspace","bt709","-threads","2",picture],{timeoutMs:60000,label:"fictional caption base"});
 const burn=async(name:string,startFrame:number,appearance?:"cinema-dark-v1")=>{const output=path.join(root,name+".mp4");const qc=await burnAuthoredSlideCaptions({picture,output,scratch:path.join(root,name),cues:list,startFrame,frames:90,totalFrames:180,dims,appearance});return {output,qc};};
 const legacy=await burn("legacy",0);assert.equal(legacy.qc.appearance,undefined);assert.equal(Object.keys(legacy.qc).length,7);
 const first=await burn("dark1",0,"cinema-dark-v1"),second=await burn("dark2",90,"cinema-dark-v1");
 for(const q of [first.qc,second.qc]){assert.equal(q.appearance,"cinema-dark-v1");assert.equal(q.checkedCueFrames,3);assert.equal(q.checkedClearFrames,4);assert.ok((q.minBackdropRecall??0)>=.99);}
 assert.throws(()=>mergeAuthoredCaptionQc([legacy.qc,first.qc]),/appearance receipt mismatch/);
 const combined=mergeAuthoredCaptionQc([first.qc,second.qc]);assert.equal(combined.frameCount,180);
 const concatManifest=path.join(root,"final.txt");await writeFile(concatManifest,"file 'dark1.mp4'\nfile 'dark2.mp4'\n");
 const final=path.join(root,"final.mp4");
 await runProcess("ffmpeg",["-nostdin","-y","-v","error","-f","concat","-safe","0","-i",concatManifest,"-c","copy",final],{timeoutMs:60000,label:"fictional caption final"});
 const independent=await verifyDecodedAuthoredCaptionProgram(final,path.join(root,"final-qc"),list,dims,180,"cinema-dark-v1");
 assert.equal(independent.cues,2);assert.equal(independent.checkedCueFrames,6);assert.ok((independent.minBackdropRecall??0)>=.99);
 // Preview and final are the exact same encoded frame sequence (copy concat).
 const decode=async(file:string,frame:number)=>{const r=await runProcess("ffmpeg",["-nostdin","-v","error","-i",file,"-vf",`select=eq(n\\,${frame}),format=rgb24`,"-frames:v","1","-f","rawvideo","pipe:1"],{timeoutMs:60000,label:"fictional caption frame parity"});assert.equal(r.stdoutBuf.length,1920*1080*3);return r.stdoutBuf;};
 for(const frame of [0,15,59,60,89])assert.ok((await decode(first.output,frame)).equals(await decode(final,frame)));
 await assert.rejects(verifyDecodedAuthoredCaptionProgram(legacy.output,path.join(root,"legacy-as-dark"),list.slice(0,1),dims,90,"cinema-dark-v1"),/clear-gap|backdrop|glyph\/panel/);
 await assert.rejects(verifyDecodedAuthoredCaptionProgram(first.output,path.join(root,"dark-as-legacy"),list.slice(0,1),dims,90),/clear-gap/);
 // Check actual clear frame color, not only luma. A residual bright glyph
 // or a pale margin is already refused by the native decoder above.
 const active=await decode(first.output,30),clear=await decode(first.output,0);
 const at=(buf:Buffer,x:number,y:number)=>[...buf.subarray((y*1920+x)*3,(y*1920+x)*3+3)];
 const close=(actual:number[],expected:number[],tolerance:number)=>actual.every((v,i)=>Math.abs(v-expected[i])<=tolerance);
 assert.ok(close(at(clear,100,900),[13,26,45],12),JSON.stringify(at(clear,100,900)));
 assert.ok(close(at(active,250,900),[41,56,75],12),JSON.stringify(at(active,250,900)));
 console.log("PASS cinematic caption native exact frame parity, distinct panel and backdrop, empty gap, receipt refusal and historical overlay",JSON.stringify({combined,independent,clearRgb:at(clear,100,900),panelRgb:at(active,250,900)}));
} finally {await rm(root,{recursive:true,force:true});}
