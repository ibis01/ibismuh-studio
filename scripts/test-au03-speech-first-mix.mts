// AU03 diagnostic spectral probes only; these are nonmusical test signals,
// not speech, music, actual media, or a creator-facing deliverable.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { renderStudioMusicMix, assertSpeechFirstNarration } from "../src/lib/ibismuh/studio-audio-mix";
import { SPEECH_FIRST_MIX_RECIPE } from "../src/lib/ibismuh/studio-music-contract";
import { runProcess } from "../src/lib/ibismuh/proc";
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"au03-diagnostic-"));
const bedPath=path.join(scratch,"probe-bed.wav");
const totalMs=6000;
const ff=async(args:string[])=>runProcess("ffmpeg",["-nostdin","-y","-v","error",...args],{timeoutMs:60000,label:"AU03 nonmusical diagnostics"});
async function pcm(file:string){return (await ff(["-i",file,"-ar","48000","-ac","1","-f","f32le","-"])).stdoutBuf;}
function amplitude(buf:Buffer,hz:number,start:number,end:number){
  const lo=Math.round(start*48000),hi=Math.round(end*48000);assert(buf.length>=hi*4);
  let re=0,im=0;
  for(let i=lo;i<hi;i++){const x=buf.readFloatLE(i*4),phase=2*Math.PI*hz*i/48000;re+=x*Math.cos(phase);im+=x*Math.sin(phase);}
  return 2*Math.hypot(re,im)/(hi-lo);
}
const dbRatio=(a:number,b:number)=>20*Math.log10(a/b);
try{
  await ff(["-f","lavfi","-i","aevalsrc=0.25*sin(2*PI*220*t):s=48000:d=1","-c:a","pcm_s16le",bedPath]);
  const narrationPath=path.join(scratch,"quiet-probe.wav");
  await ff(["-f","lavfi","-i","aevalsrc=0.015*sin(2*PI*880*t)*if(between(t\\,1.5\\,3.5)\\,0\\,1):s=48000:d=6","-c:a","pcm_s16le",narrationPath]);
  const common={narrationPath,bedPath,totalMs,scratch,mix:{gain:.3,fadeInSec:0,fadeOutSec:0,duckIntensity:"strong" as const}};
  const old=await renderStudioMusicMix(common);
  const b=await pcm(old.audioPath);
  const voice=amplitude(b,880,.8,1.2),bed=amplitude(b,220,.8,1.2),gap=amplitude(b,220,2.8,3.2);
  const ratio=dbRatio(voice,bed);
  console.log(JSON.stringify({scope:"legacy quiet diagnostic",voiceBedDb:ratio,duckRecoveryDb:dbRatio(gap,bed),delivery:old.measurement}));
  assert(Math.abs(old.measurement.integratedLUFS+16)<=2&&old.measurement.truePeakDBTP<=-1);
  assert(ratio<0,"legacy quiet fixture must reproduce speech masking");
  const evidence=[];
  for(const [label,level] of [["quiet",.015],["normal",.1],["loud",.7]] as const){
    const file=path.join(scratch,label+"-voice-probe.wav");
    await ff(["-f","lavfi","-i",`aevalsrc=${level}*sin(2*PI*880*t)*if(between(t\\,1.5\\,3.5)\\,0\\,1):s=48000:d=6`,"-c:a","pcm_s16le",file]);
    for(const duckIntensity of ["subtle","standard","strong"] as const){
      const input={...common,narrationPath:file,mixRecipe:SPEECH_FIRST_MIX_RECIPE,mix:{...common.mix,duckIntensity}};
      await assertSpeechFirstNarration(file,totalMs);
      const result=await renderStudioMusicMix(input);
      assert(result.speechFirst?.recipe===SPEECH_FIRST_MIX_RECIPE);
      const decoded=await pcm(result.audioPath),a=amplitude(decoded,880,.8,1.2),m=amplitude(decoded,220,.8,1.2),g=amplitude(decoded,220,2.8,3.2);
      const speechBedDb=dbRatio(a,m),recoveryDb=dbRatio(g,m);
      const probe=await runProcess("ffprobe",["-v","error","-show_entries","stream=codec_name,channels,sample_rate,time_base,duration_ts","-of","json",result.audioPath],{timeoutMs:30000});
      const streams=JSON.parse(probe.stdout).streams;
      assert.equal(streams.length,1);assert.equal(streams[0].codec_name,"aac");assert.equal(streams[0].channels,2);assert.equal(streams[0].sample_rate,"48000");assert.equal(streams[0].time_base,"1/48000");assert.equal(Number(streams[0].duration_ts),totalMs*48);
      const row={label,duckIntensity,speechBedDb,recoveryDb,deliveryLUFS:result.measurement.integratedLUFS,deliveryPeak:result.measurement.truePeakDBTP,sourceLUFS:result.speechFirst.stereoSource.integratedLUFS,leveledLUFS:result.speechFirst.leveledVoice.integratedLUFS};
      evidence.push(row);
      console.log(JSON.stringify(row));
      assert(speechBedDb>=12,JSON.stringify(row));assert(recoveryDb>=5,JSON.stringify(row));
      assert(Math.abs(result.measurement.integratedLUFS+16)<=2&&result.measurement.truePeakDBTP<=-1);
      assert(amplitude(decoded,880,2.8,3.2)<a*.02,"voice probe absent in silent window");
      assert(amplitude(decoded,880,1.46,1.48)>a*.7&&amplitude(decoded,880,1.52,1.54)<a*.05,"first probe boundary preserved within 20ms");
      assert(amplitude(decoded,880,3.46,3.48)<a*.05&&amplitude(decoded,880,3.52,3.54)>a*.7,"second probe boundary preserved within 20ms");
      if(label==="quiet"&&duckIntensity==="standard"){
        // Same approved recipe, whole mix twice, identical actual audition
        // window extraction (no independent window normalization).
        const repeat=await renderStudioMusicMix(input),window=(f:string)=>ff(["-ss","0.5","-i",f,"-t","2","-ac","2","-ar","48000","-f","s16le","-"]);
        const first=(await window(result.audioPath)).stdoutBuf,second=(await window(repeat.audioPath)).stdoutBuf;
        assert.equal(first.length,192000*2);assert.equal(second.length,first.length);
        let sum=0,max=0,xy=0,xx=0,yy=0;
        for(let i=0;i<first.length;i+=2){const x=first.readInt16LE(i)/32768,y=second.readInt16LE(i)/32768,d=x-y;sum+=d*d;max=Math.max(max,Math.abs(d));xy+=x*y;xx+=x*x;yy+=y*y;}
        const rmse=Math.sqrt(sum/(first.length/2)),correlation=xy/Math.sqrt(xx*yy);
        // Reuse the previously accepted AU01 independent AAC-encode tolerance
        // in normalized full-scale units; no false bit-identical claim.
        assert(correlation>=.999&&rmse<=.005&&max<=.05,JSON.stringify({correlation,rmse,max}));
        console.log(JSON.stringify({auditionParity:{samplesPerChannel:first.length/4,correlation,rmse,max}}));
      }
    }
  }
  const silent=path.join(scratch,"silence.wav");
  await ff(["-f","lavfi","-i","anullsrc=r=48000:cl=mono","-t","6","-c:a","pcm_s16le",silent]);
  await assert.rejects(()=>assertSpeechFirstNarration(silent,totalMs),/silent or cannot be measured/);
  await assert.rejects(()=>renderStudioMusicMix({...common,narrationPath:silent,mixRecipe:SPEECH_FIRST_MIX_RECIPE}),/silent or cannot be measured/);
  await assert.rejects(()=>assertSpeechFirstNarration(silent,5000),/duration differs/);
  await assert.rejects(()=>renderStudioMusicMix({...common,mixRecipe:SPEECH_FIRST_MIX_RECIPE,mix:{...common.mix,gain:0}}),/positive gain/);
  await assert.rejects(()=>renderStudioMusicMix({...common,mixRecipe:SPEECH_FIRST_MIX_RECIPE,mix:{...common.mix,duckIntensity:"off"}}),/enabled ducking/);
  const oldOff=await renderStudioMusicMix({...common,mix:{...common.mix,duckIntensity:"off"}}),oldMuted=await renderStudioMusicMix({...common,mix:{...common.mix,gain:0}});
  assert.equal(oldOff.speechFirst,undefined);assert.equal(oldMuted.speechFirst,undefined);
  const offPcm=await pcm(oldOff.audioPath),mutedPcm=await pcm(oldMuted.audioPath);
  assert(Math.abs(dbRatio(amplitude(offPcm,220,.8,1.2),amplitude(offPcm,220,2.8,3.2)))<1);
  assert(amplitude(mutedPcm,220,.8,1.2)<amplitude(mutedPcm,880,.8,1.2)*.02);
  console.log(JSON.stringify({scope:"AU03 measured nonmusical spectral probe",cases:evidence.length,minimumRatio:Math.min(...evidence.map(r=>r.speechBedDb)),minimumRecovery:Math.min(...evidence.map(r=>r.recoveryDb)),legacyOffAndZero:true,silenceRefusal:true}));
}finally{await fs.rm(scratch,{recursive:true,force:true});}
