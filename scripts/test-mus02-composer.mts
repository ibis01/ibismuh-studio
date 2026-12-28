import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { ORIGINAL_LIBRARY, bedExpression } from "../src/lib/ibismuh/music-bed-expression";
import { ORIGINAL_MUSIC_MOODS, ORIGINAL_MUSIC_ENERGIES, ORIGINAL_MUSIC_VERSION_V2, buildOriginalMusicRecipe, parseOriginalMusicControls, originalMusicProviderFor, isOriginalMusicProvider } from "../src/lib/ibismuh/original-music-recipe";
import { renderOriginalMusicV2Raw } from "../src/lib/ibismuh/original-music-render-v2";
import { generateOriginalMusic } from "../src/lib/ibismuh/original-music-composer";
import { canonicalStringify } from "../src/lib/ibismuh/canonical-json";
import { runProcess } from "../src/lib/ibismuh/proc";
const sha=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
const v1=parseOriginalMusicControls({mood:"documentary",energy:"medium",seed:1229,durationSec:15});
assert.equal(Object.hasOwn(v1,"version"),false);
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe(v1))),"e1c497df4cbb720b7bf9c1cbb4c4fee9d1b209f79ba6ac37317aed513d0400a7");
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe({...v1,mood:"uplifting-ad",energy:"high"}))),"333a63c0188cef795efe379a9696a4a98ff9a1b134f999bb1c83fad08d71e6a6");
assert.equal(sha(JSON.stringify(ORIGINAL_LIBRARY.map(a=>[a.slug,bedExpression(a)]))),"9a4f79bbce6b7d218c8fe0847ecb369ac20fe5daa4adb6ab02d87d437f8a22be");
assert.throws(()=>parseOriginalMusicControls({...v1,version:"studio-original-v3"}));
assert(isOriginalMusicProvider(originalMusicProviderFor("studio-original-v1")));
assert(isOriginalMusicProvider(originalMusicProviderFor("studio-original-v2")));
const v2={...v1,version:ORIGINAL_MUSIC_VERSION_V2} as const;
for(const {id:mood} of ORIGINAL_MUSIC_MOODS){
 const scores=ORIGINAL_MUSIC_ENERGIES.map(energy=>buildOriginalMusicRecipe({...v2,mood,energy,durationSec:90}));
 for(const r of scores){
  assert(r.version===ORIGINAL_MUSIC_VERSION_V2);
  assert.equal(r.score.sampleCount,4320000);assert(r.score.maxPolyphony<=14);
  assert(r.score.notes.some(n=>n.timbre==="velvet"));
  assert(r.score.notes.some(n=>n.timbre==="bass"));
  assert(r.score.notes.some(n=>n.timbre==="keys"||n.timbre==="plucked"));
  assert(r.score.chords.length>2&&new Set(r.score.chords.map(c=>c.rootDegree)).size>1);
  assert(r.score.notes.every(n=>n.startSample>=0&&n.endSample<=r.score.sampleCount&&n.endSample>n.startSample));
  assert.equal(canonicalStringify(r),canonicalStringify(buildOriginalMusicRecipe(JSON.parse(canonicalStringify(r.controls)))));
 }
 assert(scores[0].density<scores[1].density&&scores[1].density<scores[2].density);
}
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"mus02-test-"));
try{
 const receipts=[];
 const start=performance.now();
 const a=await generateOriginalMusic({controls:v2,outputPath:path.join(dir,"a.flac")});
 const b=await generateOriginalMusic({controls:v2,outputPath:path.join(dir,"b.flac")});
 const c=await generateOriginalMusic({controls:{...v2,mood:"uplifting-ad",energy:"high"},outputPath:path.join(dir,"c.flac")});
 const long=await generateOriginalMusic({controls:{...v2,mood:"suspense",energy:"high",durationSec:90},outputPath:path.join(dir,"long.flac")});
 for(const r of [a,b,c,long]){
  assert.equal(r.sampleCount,r.controls.durationSec*48000);assert.equal(r.sha256,sha(await fs.readFile(r.path)));
  assert.equal(r.recipeHash,sha(canonicalStringify(r.recipe)));
  assert(Math.abs(r.measurement.integratedLUFS+16)<=1);assert(r.measurement.truePeakDBTP<= -1.5);
  receipts.push({mood:r.controls.mood,energy:r.controls.energy,seconds:r.durationSec,samples:r.sampleCount,recipeHash:r.recipeHash,sha:r.sha256,bytes:r.bytes,measurement:r.measurement});
 }
 assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,c.sha256);
 const pcm=async(f:string)=>(await runProcess("ffmpeg",["-v","error","-i",f,"-f","s16le","-c:a","pcm_s16le","-"],{timeoutMs:30000})).stdoutBuf;
 const x=await pcm(a.path),y=await pcm(c.path);assert.equal(x.length,720000*4);assert.equal(y.length,x.length);
 let xy=0,xx=0,yy=0;
 for(let i=0;i<x.length;i+=2){const v=x.readInt16LE(i),w=y.readInt16LE(i);xy+=v*w;xx+=v*v;yy+=w*w;}
 const corr=xy/Math.sqrt(xx*yy);assert(Math.abs(corr)<.95);
 const rms=(s:number,e:number)=>{let sq=0;for(let i=s*4;i<e*4;i+=2)sq+=x.readInt16LE(i)**2;return Math.sqrt(sq/((e-s)*2));};
 assert(rms(0,4800)<rms(48000,96000)*.3);
 assert(rms(715200,720000)<rms(48000,96000)*.3);
 const r=buildOriginalMusicRecipe(v2);assert(r.version===ORIGINAL_MUSIC_VERSION_V2);
 let checks=0;await assert.rejects(()=>renderOriginalMusicV2Raw(r.score,path.join(dir,"cancel.wav"),async()=>{if(++checks===2)throw new Error("cancelled");}),/cancelled/);
 console.log(JSON.stringify({legacyExact:true,all21Scores:true,repeatByteIdentical:true,distinctPcmCorrelation:corr,elapsedMs:Math.round(performance.now()-start),receipts},null,2));
}finally{await fs.rm(dir,{recursive:true,force:true});}
