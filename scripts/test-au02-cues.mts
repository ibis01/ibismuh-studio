// Offline non-musical sine measurements; no provider, recorded music or generation.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { musicRegions, compileMusicCues } from "../src/lib/ibismuh/studio-music-cues";
import { renderStudioMusicMix } from "../src/lib/ibismuh/studio-audio-mix";
import { runProcess } from "../src/lib/ibismuh/proc";
const regions = musicRegions([0,1,2].map(i=>({id:"b"+i,narrationWindow:{startMs:i*3000,endMs:(i+1)*3000},visualIntent:"fixture"})));
const controls = regions.map((r,i)=>({firstBeatId:r.beatId,trackId:"track"+i,volume:0.5,mood:"calm",energy:"low" as const}));
const compiled = compileMusicCues(controls,regions,9000);
assert.deepEqual(compiled.map(c=>[c.startSample,c.endSample,c.sourceSamples,c.transitionSamples]),[[0,144000,168000,24000],[144000,288000,168000,24000],[288000,432000,144000,0]]);
assert.throws(()=>compileMusicCues([controls[1],controls[2]],regions,9000),/covering/);
assert.throws(()=>compileMusicCues([controls[0],controls[2],controls[1]],regions,9000),/scene order/);
assert.throws(()=>compileMusicCues([controls[0],controls[0]],regions,9000),/scene order/);
assert.throws(()=>compileMusicCues(controls,regions,8999),/covering/);
assert.throws(()=>musicRegions([{id:"gap",narrationWindow:{startMs:1,endMs:3001},visualIntent:"fixture"}]),/clock/);
assert.throws(()=>musicRegions([{id:"a",narrationWindow:{startMs:0,endMs:3000},visualIntent:"fixture"},{id:"b",narrationWindow:{startMs:2999,endMs:6000},visualIntent:"fixture"}]),/clock/);
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"au02-cue-test-"));
const ff=async(args:string[])=>runProcess("ffmpeg",["-v","error","-y",...args],{timeoutMs:60000});
try {
  const tone=async(name:string,hz:number,sec:number,amp:number)=>{
    const f=path.join(scratch,name+".wav");
    await ff(["-f","lavfi","-i",`aevalsrc=${amp}*sin(2*PI*${hz}*t):s=48000:d=${sec}`,"-c:a","pcm_s16le",f]);return f;
  };
  const voice=await tone("voice",880,9,0.3);
  const files=await Promise.all([220,330,440].map((hz,i)=>tone("cue"+i,hz,4,0.3)));
  const cues=compiled.map((c,i)=>({...c,path:files[i],gain:0.3}));
  const input={narrationPath:voice,bedPath:files[0],cues,totalMs:9000,scratch,mix:{gain:1,fadeInSec:0,fadeOutSec:0,duckIntensity:"off" as const}};
  const a=await renderStudioMusicMix(input), b=await renderStudioMusicMix(input);
  const decode=async(f:string)=>(await ff(["-i",f,"-f","f32le","-ac","1","-ar","48000","-"])).stdoutBuf;
  const pa=await decode(a.audioPath),pb=await decode(b.audioPath);
  assert.equal(pa.length,pb.length);
  // AAC may decode priming/padding at end; stream's encoded presentation clock is authoritative.
  const {stdout}=await runProcess("ffprobe",["-v","error","-show_entries","stream=duration_ts","-of","json",a.audioPath],{timeoutMs:30000});
  assert.equal(Number(JSON.parse(stdout).streams[0].duration_ts),432000);
  let ab=0,aa=0,bb=0;
  for(let i=0;i<pa.length;i+=4){const x=pa.readFloatLE(i),y=pb.readFloatLE(i);ab+=x*y;aa+=x*x;bb+=y*y;}
  const corr=ab/Math.sqrt(aa*bb);assert.ok(corr>0.999);
  const amp=(hz:number,start:number,end:number)=>{let x=0,y=0;const lo=Math.floor(start*48000),hi=Math.floor(end*48000);for(let i=lo;i<hi;i++){const v=pa.readFloatLE(i*4),t=2*Math.PI*hz*i/48000;x+=v*Math.cos(t);y+=v*Math.sin(t);}return 2*Math.hypot(x,y)/(hi-lo);};
  assert.ok(amp(220,1,1.2)>0.02 && amp(330,1,1.2)<0.003);
  const outMid=amp(220,3.20,3.30)/amp(220,2.5,2.7),inMid=amp(330,3.20,3.30)/amp(330,4,4.2);
  assert.ok(outMid>0.60&&outMid<0.82&&inMid>0.60&&inMid<0.82,"both sources equal-power at midpoint");
  assert.ok(amp(220,4,4.2)<0.003&&amp(330,4,4.2)>0.02);
  assert.ok(amp(440,7,7.2)>0.02&&amp(330,7,7.2)<0.003);
  assert.ok(Math.abs(a.measurement.integratedLUFS+16)<=2&&a.measurement.truePeakDBTP<=-1);
  await assert.rejects(renderStudioMusicMix({...input,cues:cues.map((c,i)=>i===1?{...c,startSample:c.startSample+1}:c)}),/cue clock/);
  const short=await tone("short",550,1,0.3);
  await assert.rejects(renderStudioMusicMix({...input,cues:cues.map((c,i)=>i===1?{...c,path:short}:c)}),/too short/);
  let checks=0;await assert.rejects(renderStudioMusicMix({...input,checkCancelled:async()=>{if(++checks===3)throw Error("cancel marker")}}),/cancel marker/);
  console.log("AU02 cue clock / refusal / actual equal-power decoded mix PASS",JSON.stringify({corr,outMid,inMid,loudness:a.measurement,samples:432000}));
} finally { await fs.rm(scratch,{recursive:true,force:true}); }
