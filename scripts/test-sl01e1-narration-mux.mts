// SL01E1 focused compositor fixture: synthetic diagnostic tones only, not
// narration generation, music, provider, actual product or publication.
// The parent native workflow independently proves the real 60s V4 program.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01e1-audio-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {authoredSlideNarrationSamples,validateAuthoredSlideNarrationBinding,prepareAuthoredSlideNarration,muxAuthoredSlideNarration}=await import("../src/lib/ibismuh/authored-slide-audio");
const {renderAuthoredSlides,verifyAuthoredSlideArtifact}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");const {db}=await import("../src/lib/db");
const sha=(bytes:Buffer|string)=>crypto.createHash("sha256").update(bytes).digest("hex");
function wav(samples:number,channels:number,silent=false):Buffer {
 const bytes=Buffer.alloc(44+samples*channels*2);bytes.write("RIFF",0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write("WAVEfmt ",8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(channels,22);bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(48000*channels*2,28);bytes.writeUInt16LE(channels*2,32);bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(samples*channels*2,40);
 for(let i=0;i<samples;i++){const t=i/48000,local=t%1;const envelope=local<.1||local>.85?0:Math.min(1,(local-.1)*100,(.85-local)*100);const value=silent?0:Math.round(2600*envelope*Math.sin(2*Math.PI*437*t));for(let c=0;c<channels;c++)bytes.writeInt16LE(value,44+(i*channels+c)*2);}
 return bytes;
}
function ffmpeg(args:string[]):Buffer {const result=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error",...args],{timeout:120_000,maxBuffer:32*1024*1024});assert.equal(result.status,0,result.stderr.toString());return result.stdout;}
function frameHashes(file:string):string[]{return ffmpeg(["-i",file,"-map","0:v:0","-f","framemd5","-"]).toString().split(/\r?\n/).filter(s=>/^\s*0,/.test(s)).map(s=>s.split(",").at(-1)?.trim()??"");}
function rms(raw:Buffer,startSec:number,endSec:number):number {let sum=0,n=0;for(let i=Math.floor(startSec*48000);i<Math.floor(endSec*48000);i++){const v=raw.readInt16LE(i*4);sum+=v*v;n++;}return Math.sqrt(sum/n);}
try {
  assert.equal(authoredSlideNarrationSamples(1800),2880000);assert.equal(authoredSlideNarrationSamples(2700),4320000);
  assert.throws(()=>authoredSlideNarrationSamples(2701),/frame clock/);
  const sampleBinding={path:path.join(scratch,"fixture.wav"),sha256:"a".repeat(64),samples:2880000};
  validateAuthoredSlideNarrationBinding(sampleBinding,1800);assert.throws(()=>validateAuthoredSlideNarrationBinding(sampleBinding,1801),/sample clock/);
  const spec=sanitizeSlideSpec({layout:"statement",headline:"Synthetic fixture slide"});
  const golden=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
  assert.equal(sha(slideHtml(golden)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");assert.equal(sha(slideHtml(golden,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
  const slides=Array.from({length:8},(_,i)=>({sceneRef:`s${i+1}`,spec,frames:i<4?240:210})); // exactly 60s
  const base={videoId:"fictional-sl01e1-guard",slides,brand:null,outputDir:scratch,aspect:"16:9" as const,narrationContract:"authored-slide-narration-v4" as const};
  await assert.rejects(renderAuthoredSlides(base),/narration contract/);
  await assert.rejects(renderAuthoredSlides({...base,narration:sampleBinding,selectedSceneRef:"s1"}),/selected previews are visual-only/);
  await assert.rejects(renderAuthoredSlides({...base,narration:sampleBinding,narrationContract:undefined}),/narration contract/);
  await assert.rejects(renderAuthoredSlides({...base,slides:slides.slice(0,7),selectedSceneRef:"s1"}),/8–10/);
  await assert.rejects(renderAuthoredSlides({...base,slides:slides.map((r,i)=>i===0?{...r,frames:239}:r),selectedSceneRef:"s1"}),/whole seconds/);
  await assert.rejects(renderAuthoredSlides({...base,slides:slides.map(r=>({...r,frames:180})),selectedSceneRef:"s1"}),/60–90 seconds/);
  await assert.rejects(renderAuthoredSlides({...base,slides:slides.map((r,i)=>i===0?{...r,sceneRef:"arbitrary"}:r),selectedSceneRef:"arbitrary"}),/scene identity/);
  await assert.rejects(renderAuthoredSlides({...base,narration:{...sampleBinding,samples:2879999}}),/sample clock/);
  // A valid selected silent preview and full source both pass contract guards
  // before the first cancel checkpoint, proving exact V4 admission without
  // launching Chromium in pure mode.
  const stop=async()=>{throw new Error("fixture pre-render stop");};
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"s1",checkCancelled:stop}),/pre-render stop/);
  await assert.rejects(renderAuthoredSlides({...base,narration:sampleBinding,checkCancelled:stop}),/pre-render stop/);
  // Explicit short profile only, exact captions and full/selected clocks.
  const shortSlides=slides.map(r=>({...r,frames:210})),shortFrames=1680;
  const shortCaptions=shortSlides.map((r,i)=>({sceneRef:r.sceneRef,text:"Synthetic fixture",startMs:i*7000,endMs:i*7000+3000,contract:"authored-slide-captions-v5" as const,timingSource:"sentence-timestamps/proportional-words" as const}));
  const shortBase={...base,slides:shortSlides,durationProfile:"short-narrated-v1" as const,captionContract:"authored-slide-captions-v5" as const,captions:shortCaptions};
  await assert.rejects(renderAuthoredSlides({...shortBase,selectedSceneRef:"s1",checkCancelled:stop}),/pre-render stop/);
  await assert.rejects(renderAuthoredSlides({...shortBase,narration:{...sampleBinding,samples:authoredSlideNarrationSamples(shortFrames)},checkCancelled:stop}),/pre-render stop/);
  await assert.rejects(renderAuthoredSlides({...shortBase,durationProfile:undefined,selectedSceneRef:"s1"}),/60–90/);
  await assert.rejects(renderAuthoredSlides({...shortBase,aspect:"9:16",selectedSceneRef:"s1"}),/Invalid short narrated timing profile/);
  await assert.rejects(renderAuthoredSlides({...shortBase,captionContract:undefined,captions:undefined,selectedSceneRef:"s1"}),/Invalid short narrated timing profile/);
  await assert.rejects(renderAuthoredSlides({...shortBase,musicContract:"authored-slide-music-v6",selectedSceneRef:"s1"}),/Invalid short narrated timing profile/);

  if(process.argv.includes("--pure-only")){console.log(JSON.stringify({ok:true,pureOnly:true,legacyHtmlPins:2,v4Admission:true,sourceClock:[2880000,4320000]}));}
  else {
    const frames=90,samples=authoredSlideNarrationSamples(frames),source=path.join(scratch,"fixture.wav"),sourceBytes=wav(samples,2);fs.writeFileSync(source,sourceBytes);
    const input={path:source,sha256:sha(sourceBytes),samples};
    const invalid=path.join(scratch,"invalid");fs.mkdirSync(invalid);await assert.rejects(prepareAuthoredSlideNarration({...input,sha256:"0".repeat(64)},frames,invalid),/bytes or format changed/);
    const mono=path.join(scratch,"mono.wav"),monoBytes=wav(samples,1);fs.writeFileSync(mono,monoBytes);const monoDir=path.join(scratch,"mono-check");fs.mkdirSync(monoDir);await assert.rejects(prepareAuthoredSlideNarration({...input,path:mono,sha256:sha(monoBytes)},frames,monoDir),/48k stereo PCM/);
    const silent=path.join(scratch,"silent.wav"),silentBytes=wav(samples,2,true);fs.writeFileSync(silent,silentBytes);const silentDir=path.join(scratch,"silent-check");fs.mkdirSync(silentDir);await assert.rejects(prepareAuthoredSlideNarration({...input,path:silent,sha256:sha(silentBytes)},frames,silentDir),/silent or unmeasurable/);
    const runDir=path.join(scratch,"valid");fs.mkdirSync(runDir);let cancelChecks=0;const check=async()=>{cancelChecks++;};
    const audio=await prepareAuthoredSlideNarration(input,frames,runDir,check);
    // Diagnostic solid-color video fixture, not an authored deck acceptance.
    // It proves only the exact stream-copy audio mux and frame/sample law.
    const picture=path.join(runDir,"picture.mp4"),out=path.join(runDir,"narrated.mp4");
    ffmpeg(["-y","-f","lavfi","-i","color=c=0x203850:s=1920x1080:r=30","-frames:v",String(frames),"-c:v","libx264","-pix_fmt","yuv420p","-an",picture]);
    await verifyAuthoredSlideArtifact(picture,frames,"16:9");const receipt=await muxAuthoredSlideNarration(picture,audio,out,input,check);
    await verifyAuthoredSlideArtifact(out,frames,"16:9",true);await assert.rejects(verifyAuthoredSlideArtifact(out,frames,"16:9"),/invalid media shape/);
    const before=frameHashes(picture),after=frameHashes(out);assert.equal(before.length,frames);assert.deepEqual(after,before);
    const raw=ffmpeg(["-i",out,"-map","0:a:0","-vn","-c:a","pcm_s16le","-f","s16le","-"]);assert.equal(raw.length/4,receipt.decodedSamples);
    const audible=[rms(raw,.2,.6),rms(raw,1.2,1.6),rms(raw,2.2,2.6)],quiet=[rms(raw,0,.06),rms(raw,.9,.98),rms(raw,1.9,1.98),rms(raw,2.91,2.99)];
    assert.ok(audible.every(v=>v>1000));assert.ok(quiet.every(v=>v<500));
    assert.equal(receipt.sourceSamples,samples);assert.equal(receipt.audioSamples,samples);assert.ok(cancelChecks>=8);
    console.log(JSON.stringify({ok:true,syntheticOnly:true,frames,decodedPictureExact:after.length,receipt,cancelChecks,audibleRms:audible,quietRms:quiet,sha256:sha(fs.readFileSync(out)),legacyHtmlPins:2}));
  }
}finally{await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
