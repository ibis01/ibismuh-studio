import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { ORIGINAL_LIBRARY, bedExpression } from "../src/lib/ibismuh/music-bed-expression";
import { ORIGINAL_MUSIC_MOODS, ORIGINAL_MUSIC_ENERGIES, ORIGINAL_MUSIC_VERSION_V3, buildOriginalMusicRecipe, parseOriginalMusicControls, originalMusicProviderFor, isOriginalMusicProvider } from "../src/lib/ibismuh/original-music-recipe";
import { renderOriginalMusicV3Raw } from "../src/lib/ibismuh/original-music-render-v3";
import { generateOriginalMusic } from "../src/lib/ibismuh/original-music-composer";
import { canonicalStringify } from "../src/lib/ibismuh/canonical-json";
import { runProcess } from "../src/lib/ibismuh/proc";
const sha=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
const v1=parseOriginalMusicControls({mood:"documentary",energy:"medium",seed:1229,durationSec:15});
assert.equal(Object.hasOwn(v1,"version"),false);
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe(v1))),"e1c497df4cbb720b7bf9c1cbb4c4fee9d1b209f79ba6ac37317aed513d0400a7");
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe({...v1,mood:"uplifting-ad",energy:"high"}))),"333a63c0188cef795efe379a9696a4a98ff9a1b134f999bb1c83fad08d71e6a6");
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe({...v1,version:"studio-original-v2"}))),"70a991628f0abaa1d49ebe7c4925fed7d1f7b8d2c6386a4d526be07f0dc259c9");
assert.equal(sha(canonicalStringify(buildOriginalMusicRecipe({...v1,mood:"uplifting-ad",energy:"high",version:"studio-original-v2"}))),"3d199f58fff1437c169f3154a1ace226a5b94902a2964dfde9659f646fe0a366");
assert.equal(sha(JSON.stringify(ORIGINAL_LIBRARY.map(a=>[a.slug,bedExpression(a)]))),"9a4f79bbce6b7d218c8fe0847ecb369ac20fe5daa4adb6ab02d87d437f8a22be");
assert.throws(()=>parseOriginalMusicControls({...v1,version:"studio-original-v4"}));
for(const v of ["studio-original-v1","studio-original-v2","studio-original-v3"] as const)assert(isOriginalMusicProvider(originalMusicProviderFor(v)));
const v3={...v1,version:ORIGINAL_MUSIC_VERSION_V3} as const;
const summary=[];
for(const {id:mood} of ORIGINAL_MUSIC_MOODS){
 const scores=ORIGINAL_MUSIC_ENERGIES.map(energy=>buildOriginalMusicRecipe({...v3,mood,energy,durationSec:90}));
 for(const r of scores){
  assert(r.version===ORIGINAL_MUSIC_VERSION_V3);
  assert.equal(r.score.sampleCount,4320000);assert(r.score.maxPolyphony<=16);
  assert.deepEqual(r.score.sections.map(s=>s.kind),["opening","build","space","return","resolution"]);
  assert.equal(r.score.sections[0].startSample,0);assert.equal(r.score.sections.at(-1)?.endSample,r.score.sampleCount);
  for(let i=1;i<r.score.sections.length;i++)assert.equal(r.score.sections[i].startSample,r.score.sections[i-1].endSample);
  assert(new Set(r.score.chords.map(c=>c.root)).size>1);
  assert.notDeepEqual(r.score.motifs.call,r.score.motifs.answer);
  assert(r.score.notes.some(n=>n.role==="lead")&&r.score.notes.some(n=>n.role==="answer")&&r.score.notes.some(n=>n.role==="bass"));
  const sectionCount=(kind:string)=>{const s=r.score.sections.find(s=>s.kind===kind);assert(s);return r.score.notes.filter(n=>n.startSample>=s.startSample&&n.startSample<s.endSample).length/((s.endSample-s.startSample)/48000);};
  assert(sectionCount("space")<sectionCount("return"));
  assert(r.score.notes.every(n=>n.startSample>=0&&n.endSample<=r.score.sampleCount&&n.endSample>n.startSample));
  assert.equal(canonicalStringify(r),canonicalStringify(buildOriginalMusicRecipe(JSON.parse(canonicalStringify(r.controls)))));
  summary.push({mood,energy:r.energy,notes:r.score.notes.length,polyphony:r.score.maxPolyphony,spaceNotesPerSec:sectionCount("space"),returnNotesPerSec:sectionCount("return")});
 }
 assert(scores[0].density<scores[1].density&&scores[1].density<scores[2].density);
}
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"mus03-test-"));
try{
 const receipts=[],start=performance.now();
 const a=await generateOriginalMusic({controls:{...v3,durationSec:30},outputPath:path.join(dir,"a.flac")});
 const b=await generateOriginalMusic({controls:{...v3,durationSec:30},outputPath:path.join(dir,"b.flac")});
 const c=await generateOriginalMusic({controls:{...v3,mood:"uplifting-ad",energy:"high",durationSec:30},outputPath:path.join(dir,"c.flac")});
 const long=await generateOriginalMusic({controls:{...v3,mood:"suspense",energy:"high",durationSec:90},outputPath:path.join(dir,"long.flac")});
 for(const r of [a,b,c,long]){
  assert.equal(r.sampleCount,r.controls.durationSec*48000);assert.equal(r.sha256,sha(await fs.readFile(r.path)));
  assert.equal(r.recipeHash,sha(canonicalStringify(r.recipe)));
  assert(Math.abs(r.measurement.integratedLUFS+16)<=1);assert(r.measurement.truePeakDBTP<= -1.5);
  receipts.push({mood:r.controls.mood,energy:r.controls.energy,seconds:r.durationSec,samples:r.sampleCount,recipeHash:r.recipeHash,sha:r.sha256,bytes:r.bytes,measurement:r.measurement});
 }
 assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,c.sha256);
 const pcm=async(f:string)=>(await runProcess("ffmpeg",["-v","error","-i",f,"-f","s16le","-c:a","pcm_s16le","-"],{timeoutMs:30000})).stdoutBuf;
 const x=await pcm(a.path),y=await pcm(c.path);assert.equal(x.length,1440000*4);assert.equal(y.length,x.length);
 let xy=0,xx=0,yy=0,stereo=0;
 for(let i=0;i<x.length;i+=2){const v=x.readInt16LE(i),w=y.readInt16LE(i);xy+=v*w;xx+=v*v;yy+=w*w;if(i%4===0)stereo+=(v-x.readInt16LE(i+2))**2;}
 const corr=xy/Math.sqrt(xx*yy);assert(Math.abs(corr)<.95);assert(stereo/xx>.001);
 const rms=(s:number,e:number)=>{let sq=0;for(let i=s*4;i<e*4;i+=2)sq+=x.readInt16LE(i)**2;return Math.sqrt(sq/((e-s)*2));};
 assert(rms(0,4800)<rms(48000,96000)*.3);assert(rms(1435200,1440000)<rms(48000,96000)*.3);
 const r=buildOriginalMusicRecipe(v3);assert(r.version===ORIGINAL_MUSIC_VERSION_V3);
 let checks=0;await assert.rejects(()=>renderOriginalMusicV3Raw(r.score,path.join(dir,"cancel.wav"),async()=>{if(++checks===2)throw new Error("cancelled");}),/cancelled/);
 console.log(JSON.stringify({legacyExact:true,v1v2RecipeHashes:true,all21Scores:true,summary,repeatByteIdentical:true,distinctPcmCorrelation:corr,stereoDifferenceRatio:stereo/xx,elapsedMs:Math.round(performance.now()-start),receipts},null,2));
}finally{await fs.rm(dir,{recursive:true,force:true});}
