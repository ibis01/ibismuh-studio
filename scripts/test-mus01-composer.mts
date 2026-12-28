import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { ORIGINAL_LIBRARY, bedExpression } from "../src/lib/ibismuh/music-bed-expression";
import { ORIGINAL_MUSIC_ENERGIES, ORIGINAL_MUSIC_MOODS, buildOriginalMusicRecipe, parseOriginalMusicControls } from "../src/lib/ibismuh/original-music-recipe";
import { generateOriginalMusic } from "../src/lib/ibismuh/original-music-composer";
import { canonicalStringify } from "../src/lib/ibismuh/canonical-json";
import { runProcess } from "../src/lib/ibismuh/proc";
const sha=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
assert.equal(ORIGINAL_LIBRARY.length,16);
assert.equal(sha(JSON.stringify(ORIGINAL_LIBRARY.map(a=>[a.slug,bedExpression(a)]))),"9a4f79bbce6b7d218c8fe0847ecb369ac20fe5daa4adb6ab02d87d437f8a22be");
for(const {id:mood} of ORIGINAL_MUSIC_MOODS){
 const rs=ORIGINAL_MUSIC_ENERGIES.map(energy=>buildOriginalMusicRecipe({mood,energy,seed:1229,durationSec:15}));
 assert(rs[0].tempoBpm<rs[1].tempoBpm&&rs[1].tempoBpm<rs[2].tempoBpm);
 assert(rs[0].density<rs[1].density&&rs[1].density<rs[2].density);
 assert.equal(new Set(rs.map(r=>bedExpression(r.engine))).size,3);
 assert.notEqual(canonicalStringify(rs[1]),canonicalStringify(buildOriginalMusicRecipe({...rs[1].controls,seed:1230})));
}
assert.throws(()=>parseOriginalMusicControls({mood:"documentary",seed:1,durationSec:15,reference:"anything"}));
assert.throws(()=>parseOriginalMusicControls({mood:"documentary",seed:1,durationSec:91}));
assert.throws(()=>parseOriginalMusicControls({mood:"documentary",energy:"turbo",seed:1,durationSec:15}));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"mus01-test-"));
try{
 const controls=parseOriginalMusicControls({mood:"documentary",energy:"medium",seed:1229,durationSec:15});
 const a=await generateOriginalMusic({controls,outputPath:path.join(dir,"a.flac")});
 const b=await generateOriginalMusic({controls,outputPath:path.join(dir,"b.flac")});
 const c=await generateOriginalMusic({controls:{...controls,mood:"uplifting-ad",energy:"high"},outputPath:path.join(dir,"c.flac")});
 for(const r of [a,b,c]){
  assert.equal(r.sampleCount,720000);assert.equal(r.sha256,sha(await fs.readFile(r.path)));
  assert.equal(r.recipeHash,sha(canonicalStringify(r.recipe)));
  assert(Math.abs(r.measurement.integratedLUFS+16)<=1);assert(r.measurement.truePeakDBTP<= -1.5);
 }
 assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,c.sha256);
 const pcm=async(file:string)=>(await runProcess("ffmpeg",["-v","error","-i",file,"-f","s16le","-c:a","pcm_s16le","-"],{timeoutMs:30000})).stdoutBuf;
 const x=await pcm(a.path),y=await pcm(c.path);
 assert.equal(x.length,720000*4);assert.equal(y.length,x.length);
 let xy=0,xx=0,yy=0;
 for(let i=0;i<x.length;i+=2){const v=x.readInt16LE(i),w=y.readInt16LE(i);xy+=v*w;xx+=v*v;yy+=w*w;}
 const corr=xy/Math.sqrt(xx*yy);assert(Math.abs(corr)<.95);
 await assert.rejects(()=>generateOriginalMusic({controls,outputPath:a.path}),/already exists/);
 await assert.rejects(()=>generateOriginalMusic({controls,outputPath:path.join(dir,"cancel.flac"),checkCancelled:async()=>{throw new Error("cancelled");}}),/cancelled/);
 assert.deepEqual((await fs.readdir(dir)).sort(),["a.flac","b.flac","c.flac"]);
 console.log(JSON.stringify({legacyGraphs:16,moodEnergyRecipes:21,repeatByteIdentical:true,distinctPcmCorrelation:corr,samples:[a,c].map(r=>({recipeHash:r.recipeHash,sha256:r.sha256,bytes:r.bytes,sampleCount:r.sampleCount,measurement:r.measurement,mood:r.controls.mood,tempoBpm:r.recipe.tempoBpm,density:r.recipe.density}))},null,2));
}finally{await fs.rm(dir,{recursive:true,force:true});}
