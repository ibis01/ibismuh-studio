// Focused diagnostic fixture only: arbitrary test tones/noise, not music,
// speech generation, protected content or a production video. The actual
// authored V6 native workflow uses an explicitly approved V3 original track.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01e3-mix-fixture-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {renderStudioMusicMix}=await import("../src/lib/ibismuh/studio-audio-mix");
const {renderAuthoredSlides,verifyAuthoredSlideArtifact}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {prepareAuthoredSlideNarration,muxAuthoredSlideNarration,materializeAuthoredSlideNarrationSource}=await import("../src/lib/ibismuh/authored-slide-audio");
const {materializeApprovedAuthoredMusic,materializeApprovedAuthoredPicture,validateAuthoredMusicMixBinding,validateAuthoredPictureReuse,verifyAuthoredMusicMuxIdentity,verifyPreparedAuthoredSlideMusic}=await import("../src/lib/ibismuh/authored-slide-music");
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");
const {db}=await import("../src/lib/db");const hash=(x:Buffer|string)=>crypto.createHash("sha256").update(x).digest("hex");
function fixtureWav(samples:number,noise=false):Buffer{
  const bytes=Buffer.alloc(44+samples*4);bytes.write("RIFF",0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write("WAVEfmt ",8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(2,22);bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(192000,28);bytes.writeUInt16LE(4,32);bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(samples*4,40);
  let seed=13;for(let i=0;i<samples;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const local=i/48000%1;const value=noise?Math.round(((seed/4294967296)*2-1)*7000):Math.round(2500*(local<.15||local>.8?0:Math.min(1,(local-.15)*100,(.8-local)*100))*Math.sin(i/48000*Math.PI*2*437));bytes.writeInt16LE(value,44+i*4);bytes.writeInt16LE(value,46+i*4);}return bytes;
}
function ffmpeg(args:string[]):Buffer{const r=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error",...args],{timeout:120_000,maxBuffer:32*1024*1024});assert.equal(r.status,0,r.stderr.toString());return r.stdout;}
function pictureHashes(file:string):string[]{return ffmpeg(["-i",file,"-map","0:v:0","-f","framemd5","-"]).toString().split(/\r?\n/).filter(s=>/^\s*0,/.test(s)).map(s=>s.split(",").at(-1)?.trim()??"");}
try{
  const golden=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});assert.equal(hash(slideHtml(golden)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");assert.equal(hash(slideHtml(golden,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
  const spec=sanitizeSlideSpec({layout:"statement",headline:"Fictional diagnostic"}),slides=Array.from({length:8},(_,i)=>({sceneRef:`s${i+1}`,spec,frames:i<4?240:210}));
  const n={path:path.join(scratch,"raw.wav"),sha256:"1".repeat(64),samples:2880000};const m={path:path.join(scratch,"mix.m4a"),sha256:"2".repeat(64),samples:2880000};const p={path:path.join(scratch,"prior.mp4"),sha256:"3".repeat(64),frames:1800};
  const base={videoId:"fictional-sl01e3",slides,brand:null,outputDir:scratch,aspect:"16:9" as const,narrationContract:"authored-slide-narration-v4" as const,musicContract:"authored-slide-music-v6" as const};
  validateAuthoredMusicMixBinding(m,1800);validateAuthoredPictureReuse(p,1800,0);
  assert.throws(()=>validateAuthoredMusicMixBinding({...m,samples:2879999},1800),/sample clock/);assert.throws(()=>validateAuthoredPictureReuse(p,1800,1),/captioned/);
  await assert.rejects(renderAuthoredSlides({...base,narration:n}),/music contract/);
  await assert.rejects(renderAuthoredSlides({...base,narration:n,musicMix:m,musicContract:undefined}),/music contract/);
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"s1",musicMix:m}),/selected previews remain silent/);
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"s1",reusePicture:p}),/music contract/);
  const stop=async()=>{throw new Error("fixture stop before rendering");};
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"s1",checkCancelled:stop}),/fixture stop/);
  await assert.rejects(renderAuthoredSlides({...base,narration:n,musicMix:m,reusePicture:p,checkCancelled:stop}),/fixture stop/);
  if(process.argv.includes("--pure-only")){console.log(JSON.stringify({ok:true,pureOnly:true,v6Admission:true,legacyHtmlPins:2}));}
  else{
    const frames=90,samples=144000,rawPath=path.join(scratch,"raw.wav"),bedPath=path.join(scratch,"diagnostic-noise.wav");const raw=fixtureWav(samples);fs.writeFileSync(rawPath,raw);fs.writeFileSync(bedPath,fixtureWav(samples+48000,true));
    const narration={path:rawPath,sha256:hash(raw),samples};const prepDir=path.join(scratch,"audition");fs.mkdirSync(prepDir);const source=await materializeAuthoredSlideNarrationSource(narration,frames,prepDir);
    // Existing mixer once; all inputs are diagnostic nonmusical signals.
    const mix=await renderStudioMusicMix({narrationPath:source,bedPath,mix:{gain:.15,fadeInSec:.12,fadeOutSec:.18,duckIntensity:"standard"},totalMs:3000,scratch:prepDir});
    const music={path:mix.audioPath,sha256:hash(fs.readFileSync(mix.audioPath)),samples};const audition=await verifyPreparedAuthoredSlideMusic(mix.audioPath,music);
    const priorDir=path.join(scratch,"prior");fs.mkdirSync(priorDir);const priorAudio=await prepareAuthoredSlideNarration(narration,frames,priorDir);const picture=path.join(priorDir,"picture.mp4"),prior=path.join(priorDir,"prior-narrated.mp4");
    ffmpeg(["-y","-f","lavfi","-i","color=c=0x203850:s=1920x1080:r=30","-frames:v",String(frames),"-c:v","libx264","-pix_fmt","yuv420p","-an",picture]);await muxAuthoredSlideNarration(picture,priorAudio,prior,narration);await verifyAuthoredSlideArtifact(prior,frames,"16:9",true);
    const reuse={path:prior,sha256:hash(fs.readFileSync(prior)),frames};const runDir=path.join(scratch,"delivery");fs.mkdirSync(runDir);
    const badDir=path.join(scratch,"bad");fs.mkdirSync(badDir);await assert.rejects(materializeApprovedAuthoredMusic({...music,sha256:"0".repeat(64)},frames,badDir),/bytes changed/);await assert.rejects(materializeApprovedAuthoredPicture({...reuse,sha256:"0".repeat(64)},frames,0,badDir),/bytes changed/);
    const prepared=await materializeApprovedAuthoredMusic(music,frames,runDir);assert.deepEqual(prepared.packetProof,audition.packetProof);assert.deepEqual(prepared.decoded,audition.decoded);
    const reused=await materializeApprovedAuthoredPicture(reuse,frames,0,runDir);assert.equal(hash(fs.readFileSync(reused)),reuse.sha256);const out=path.join(runDir,"scored.mp4");
    const narrationQc=await muxAuthoredSlideNarration(reused,prepared.audioPath,out,narration);await verifyAuthoredSlideArtifact(out,frames,"16:9",true);
    const musicQc=await verifyAuthoredMusicMuxIdentity({picture:reused,final:out,music,prepared,frames,pictureReused:true,priorPictureSha256:reuse.sha256});const before=pictureHashes(prior),after=pictureHashes(out);assert.equal(before.length,frames);assert.deepEqual(after,before);assert.equal(musicQc.decodedPcmSha256,audition.decoded.sha256);assert.equal(musicQc.audioPacketDigest,audition.packetProof.digest);assert.equal(musicQc.picturePackets,frames);assert.equal(musicQc.pictureReused,true);
    console.log(JSON.stringify({ok:true,syntheticOnly:true,frames,decodedPictureExact:after.length,narrationQc,musicQc,approvedMixMeasurement:mix.measurement,priorSha256:reuse.sha256,outputSha256:hash(fs.readFileSync(out)),legacyHtmlPins:2}));
  }
}finally{await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
