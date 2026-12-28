// Fictional short stills and diagnostic PCM only; regression, not a product
// render or a narration/music generation. Check actual decoded frame glyphs.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { runProcess } from "../src/lib/ibismuh/proc";
import { renderStudioScenes, finalizeStudioArtifact, prepareCompose, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { CLASSIC_MEASURED_CAPTION_CONTRACT, CLASSIC_MEASURED_CAPTION_TIMING, classicCaptionFrameAt, classicCaptionFrameInterval, type ClassicMeasuredCue } from "../src/lib/ibismuh/classic-measured-captions";
import { renderStoryCaptionPng } from "../src/lib/ibismuh/story-caption-overlay";
import { storyCaptionLayout } from "../src/lib/ibismuh/story-caption-style";
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"classic-caption-test-"));
try {
  const fps=30, dims={width:640,height:360};
  const stills:string[]=[];
  for(const [i,background] of [{r:36,g:74,b:86},{r:90,g:42,b:52},{r:39,g:82,b:55}].entries()){
    const file=path.join(scratch,"still-"+i+".png");
    await sharp({create:{width:640,height:360,channels:3,background}}).png().toFile(file);stills.push(file);
  }
  const durations=[1017,1017,1017],totalMs=durations.reduce((a,b)=>a+b,0);
  const samples=totalMs*48,pcm=Buffer.alloc(44+samples*2);
  pcm.write("RIFF",0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write("WAVEfmt ",8);pcm.writeUInt32LE(16,16);
  pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(48000,24);pcm.writeUInt32LE(96000,28);
  pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write("data",36);pcm.writeUInt32LE(samples*2,40);
  let rng=17;for(let i=0;i<samples;i++){rng=(Math.imul(rng,1664525)+1013904223)>>>0;pcm.writeInt16LE(Math.round((rng/4294967296-.5)*3600),44+i*2);}
  const audioWav=path.join(scratch,"test-signal.wav"),aac=path.join(scratch,"test-signal.m4a");await fs.writeFile(audioWav,pcm);
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-i",audioWav,"-ar","48000","-ac","2","-c:a","aac","-b:a","160k",aac],{timeoutMs:30000});
  const scenes=stills.map((imagePath,i)=>({sceneRef:"s"+i,durationMs:durations[i],imagePath,camera:{start:{x:0,y:0,w:1,h:1},end:{x:0,y:0,w:1,h:1},easing:"linear" as const}}));
  const clean:ComposeContext={jobId:"classic-caption-clean-fixture",...dims,fps,scenes,narrationPath:audioWav,normalizeStoryNarration:true,checkCancelled:async()=>{},onSceneDone:async()=>{}};
  const cue=(sceneRef:string,text:string,startMs:number,endMs:number):ClassicMeasuredCue=>({sceneRef,text,startMs,endMs,contract:CLASSIC_MEASURED_CAPTION_CONTRACT,timingSource:CLASSIC_MEASURED_CAPTION_TIMING});
  const cues=[
    cue("s0","First measured line.",0,403),
    cue("s0","Alpha at the seam.\nPreserve every word.",403,1017),
    cue("s1","Second beat begins.",1017,1490),
    cue("s1","Frame rounding matters.",1490,2034),
    cue("s2","Final beat first phrase.",2034,2490),
    cue("s2","Last words remain visible.",2490,totalMs),
  ];
  const burned:ComposeContext={...clean,jobId:"classic-caption-burned-fixture",classicMeasuredCaptions:cues};
  assert.throws(()=>prepareCompose({...burned,storyCaptions:cues}),/independent still scenes/);
  assert.throws(()=>prepareCompose({...burned,scenes:scenes.map(s=>({...s,camera:null}))}),/independent still scenes/);
  assert.throws(()=>prepareCompose({...burned,classicMeasuredCaptions:[{...cues[0],endMs:1},...cues.slice(1)]}),/frame coverage/);
  const cleanScratch=path.join(scratch,"clean"),burnScratch=path.join(scratch,"burn");
  await fs.mkdir(cleanScratch);await fs.mkdir(burnScratch);
  await renderStudioScenes(clean,cleanScratch,dims,fps);
  // Same actual independent source scene files: the marker only changes
  // final overlay/mux; no synthetic recreation of a visual plan.
  for(let i=0;i<scenes.length;i++){const file=`seg-${String(i).padStart(4,"0")}.mp4`;await fs.copyFile(path.join(cleanScratch,file),path.join(burnScratch,file));}
  const off=await finalizeStudioArtifact(clean,cleanScratch,dims,fps,totalMs,aac);
  const on=await finalizeStudioArtifact(burned,burnScratch,dims,fps,totalMs,aac);
  const frames=durations.reduce((s,d)=>s+Math.round(d*fps/1000),0);
  assert.equal(frames,93);assert.notEqual(frames,Math.round(totalMs*fps/1000));
  const decodeVideo=async(file:string)=>(await runProcess("ffmpeg",["-v","error","-i",file,"-map","0:v:0","-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"],{timeoutMs:30000})).stdoutBuf;
  const decodeAudio=async(file:string)=>(await runProcess("ffmpeg",["-v","error","-i",file,"-map","0:a:0","-f","s16le","-c:a","pcm_s16le","-"],{timeoutMs:30000})).stdoutBuf;
  const raw=await decodeVideo(on.finalPath),rawClean=await decodeVideo(off.finalPath);
  const frameBytes=dims.width*dims.height*3;
  assert.equal(raw.length,frames*frameBytes);assert.equal(rawClean.length,raw.length);
  const cleanAudio=await decodeAudio(off.finalPath),burnedAudio=await decodeAudio(on.finalPath);assert(cleanAudio.length>samples*2);assert.deepEqual(cleanAudio,burnedAudio);
  const layout=storyCaptionLayout(dims.width,dims.height),masks=new Map<string,number[]>();
  for(const c of cues){
    const rgba=await sharp(await renderStoryCaptionPng(c.text,dims.width,dims.height)).ensureAlpha().raw().toBuffer();
    const indices:number[]=[];
    for(let p=0;p<dims.width*dims.height;p++)if(rgba[p*4]>230&&rgba[p*4+1]>230&&rgba[p*4+2]>230&&rgba[p*4+3]>200)indices.push(p);
    assert(indices.length>50);masks.set(c.text,indices);
  }
  const counts=new Map<string,number>();let minRecall=1,clear=0;
  const white=(buf:Buffer,offset:number)=>buf[offset]>180&&buf[offset+1]>180&&buf[offset+2]>180;
  for(let f=0;f<frames;f++){
    const offset=f*frameBytes;
    const expected=classicCaptionFrameAt(cues,(f+.5)*1000/fps,fps,frames);
    // Confirm original clean visual really is caption-free.
    assert(!white(rawClean,offset+(layout.boxY*dims.width+layout.boxX)*3));
    if(!expected){
      let lit=0;for(let y=layout.boxY;y<layout.boxY+layout.boxH;y++)for(let x=layout.boxX;x<layout.boxX+layout.boxW;x++)if(white(raw,offset+(y*dims.width+x)*3))lit++;
      assert(lit<8,`unexpected glyph on clear frame ${f}: ${lit}`);clear++;continue;
    }
    const mask=masks.get(expected.text);assert(mask);
    const found=mask.filter(p=>white(raw,offset+p*3)).length;
    const recall=found/mask.length;minRecall=Math.min(minRecall,recall);
    assert(recall>.90,`caption ${expected.text} missing from decoded frame ${f}: ${found}/${mask.length}`);
    counts.set(expected.text,(counts.get(expected.text)??0)+1);
  }
  for(const c of cues){const interval=classicCaptionFrameInterval(c,fps,frames);assert.equal(counts.get(c.text),interval.endFrame-interval.startFrame);}
  assert.equal(classicCaptionFrameInterval(cues[4],fps,frames).startFrame,61,"global cue begins on previous actual scene's final frame");
  assert.equal(clear,1);
  assert(on.validation.checks.some(c=>c.id==="classic-measured-captions"&&c.pass));
  assert(!off.validation.checks.some(c=>c.id==="classic-measured-captions"));
  console.log(JSON.stringify({result:"PASS",cleanFrames:rawClean.length/frameBytes,burnedFrames:raw.length/frameBytes,cues:counts.size,allVisibleFrames:frames-clear,clear,minGlyphRecall:minRecall,identicalDecodedPcmBytes:cleanAudio.length,globalSceneSeam:61}));
}finally{await fs.rm(scratch,{recursive:true,force:true});}
