// SND01 exact scene ambience, shared AU01/AU02 raw mix and final AAC.
// Offline only. Default test uses a nonmusical diagnostic PCM fixture.
// Optional authorized prior narration/music directory runs real wind/rain
// recipe and existing assets without composing or fetching any new music.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {buildStudioAmbienceGraph,renderStudioMusicMix,renderStudioSoundMix,type StudioAmbienceCue,type StudioMusicMixInput} from "../src/lib/ibismuh/studio-audio-mix";
import {runProcess} from "../src/lib/ibismuh/proc";

const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"snd01-mix-"));
const cwd=process.cwd(),actual=process.argv[2]?path.resolve(process.argv[2]):null;
const totalMs=8000,totalSamples=384000;
const run=(args:string[],label="SND01 fixture")=>runProcess("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-y",...args],{timeoutMs:120000,label});
const probe=async(f:string)=>JSON.parse((await runProcess("ffprobe",["-v","error","-show_streams","-show_format","-of","json",f],{timeoutMs:30000})).stdout);
const decode=async(f:string,trim?:[number,number])=>(await run(["-i",f,"-map","0:a:0",...(trim?["-af",`atrim=start_sample=${trim[0]}:end_sample=${trim[1]},asetpts=N/SR/TB`]:[]),"-ar","48000","-ac","2","-f","f32le","-"])).stdoutBuf;
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
function rms(buf:Buffer,start:number,end:number){let sum=0,count=0;for(let i=start*8;i<Math.min(end*8,buf.length);i+=4){const x=buf.readFloatLE(i);sum+=x*x;count++;}return Math.sqrt(sum/count);}
function corr(a:Buffer,b:Buffer){assert.equal(a.length,b.length);let ab=0,aa=0,bb=0,err=0;for(let i=0;i<a.length;i+=4){const x=a.readFloatLE(i),y=b.readFloatLE(i);ab+=x*y;aa+=x*x;bb+=y*y;err+=(x-y)**2;}return{correlation:ab/Math.sqrt(aa*bb),rmse:Math.sqrt(err/(a.length/4))};}
async function sourceSamples(file:string):Promise<number>{const p=await probe(file);assert.equal(p.streams.length,1);assert.equal(p.streams[0].sample_rate,"48000");assert.equal(p.streams[0].time_base,"1/48000");return Number(p.streams[0].duration_ts);}
try{
 const dc=path.join(scratch,"dc.wav"),voice=path.join(scratch,"voice.wav"),bedA=path.join(scratch,"bed-a.wav"),bedB=path.join(scratch,"bed-b.wav");
 // Diagnostic constant PCM, not a musical tone, to prove sample boundaries.
 await run(["-f","lavfi","-i","aevalsrc=0.25:s=48000:d=1","-ac","2","-c:a","pcm_f32le",dc]);
 const cues:StudioAmbienceCue[]=[
  {path:dc,gain:.1,startSample:12345,endSample:16345,sourceStartSample:101,sourceSamples:48000,fadeInSamples:100,fadeOutSamples:200},
  {path:dc,gain:.08,startSample:27111,endSample:29111,sourceStartSample:123,sourceSamples:48000,fadeInSamples:0,fadeOutSamples:0},
 ];
 const stem=path.join(scratch,"stem.wav");
 await run(["-i",dc,"-i",dc,"-i",dc,"-filter_complex_threads","1","-filter_complex",buildStudioAmbienceGraph(cues,1000,1),"-map","[ambience]","-ar","48000","-ac","2","-c:a","pcm_f32le",stem]);
 const pcm=await decode(stem);assert.equal(pcm.length,48000*8);
 const l=(n:number)=>pcm.readFloatLE(n*8);
 for(const n of [0,12344,12345,16345,27110,29111,47999])assert.equal(l(n),0,`silence at ${n}`);
 assert(l(12346)>0&&l(12346)<l(12445));assert(l(12445)>0.01);assert(l(16344)>0&&l(16344)<l(16144));
 assert(Math.abs(l(27111)-l(29110))<1e-8&&l(27111)>0.01);
 assert.throws(()=>buildStudioAmbienceGraph([{...cues[0],gain:.121}],1000,1),/gain/);
 assert.throws(()=>buildStudioAmbienceGraph([{...cues[0],endSample:48001}],1000,1),/window/);
 assert.throws(()=>buildStudioAmbienceGraph([cues[0],{...cues[1],startSample:15000}],1000,1),/window/);
 assert.throws(()=>buildStudioAmbienceGraph([{...cues[0],sourceSamples:3000}],1000,1),/coverage/);
 assert.throws(()=>buildStudioAmbienceGraph([{...cues[0],fadeOutSamples:25000}],1000,1),/fade/);
 console.log("✓ exact nonaligned start/end PCM, zero outside cues, explicit zero fades, bounded fades/gain and no overlaps");
 let wind=dc,rain=dc;
 if(actual){
   // Existing authorized prior documentary narration and original music bed
   // files only; no new score, voice, or service calls.
   await run(["-i",path.join(actual,"voice.wav"),"-af",`atrim=end_sample=${totalSamples},asetpts=N/SR/TB`,"-ar","48000","-ac","2","-c:a","pcm_s16le",voice]);
   for(const [name,file] of [["01-warm-bed.wav",bedA],["02-atmospheric-bed.wav",bedB]] as const)await run(["-i",path.join(actual,name),"-af","atrim=end_sample=240000,asetpts=N/SR/TB","-ar","48000","-ac","2","-c:a","pcm_s16le",file]);
   const {renderOriginalStoryAmbience}=await import("../src/lib/ibismuh/ambience");
   wind=path.join(scratch,"wind.wav");rain=path.join(scratch,"rain.wav");
   await renderOriginalStoryAmbience("wind",wind);await renderOriginalStoryAmbience("rain",rain);
 }else{
   // Nonmusical, deterministic seeded noise diagnostics, no composition.
   for(const [file,seed,amp,d] of [[voice,567,.5,8],[bedA,432,.15,5],[bedB,876,.15,5]] as const)
    await run(["-f","lavfi","-i",`anoisesrc=color=pink:amplitude=${amp}:r=48000:d=${d}:seed=${seed},highpass=f=180,lowpass=f=2500`,"-ac","2","-c:a","pcm_s16le",file]);
 }
 // Actual recipe sources are 60s, but select short finite portions; default
 // DC diagnostic source 1s stays under the exact cue duration contract.
 const aCount=await sourceSamples(wind),bCount=await sourceSamples(rain);
 const n=actual?72000:24000;
 const ambienceCues:StudioAmbienceCue[]=[
  {path:wind,gain:.1,startSample:48001,endSample:48001+n,sourceStartSample:103,sourceSamples:aCount,fadeInSamples:2400,fadeOutSamples:2400},
  {path:rain,gain:.12,startSample:240003,endSample:240003+n,sourceStartSample:77,sourceSamples:bCount,fadeInSamples:2400,fadeOutSamples:2400},
 ];
 const music:Pick<StudioMusicMixInput,"bedPath"|"mix"|"cues">={
   bedPath:bedA,mix:{gain:.04,fadeInSec:.2,fadeOutSec:.2,duckIntensity:"standard"},
   cues:[
    {path:bedA,gain:.04,startSample:0,endSample:192000,transitionSamples:24000,sourceSamples:216000},
    {path:bedB,gain:.04,startSample:192000,endSample:384000,transitionSamples:0,sourceSamples:192000},
   ],
 };
 const base={narrationPath:voice,totalMs,scratch};
 const off=await renderStudioMusicMix({...base,...music});
 const on=await renderStudioSoundMix({...base,ambienceCues});
 const both=await renderStudioSoundMix({...base,ambienceCues,music});
 const previewMix=await renderStudioSoundMix({...base,ambienceCues,music});
 const finalPcm=await decode(both.audioPath),previewPcm=await decode(previewMix.audioPath);
 const parity=corr(finalPcm,previewPcm);assert(parity.correlation>.999&&parity.rmse<.01);
 const start=48555,end=96001;
 const audition=await decode(previewMix.audioPath,[start,end]);
 assert.equal(audition.length,(end-start)*8);
 assert(audition.equals(previewPcm.subarray(start*8,end*8)),"audition trim matches full decoded mix exact samples");
 for(const m of [off,on,both,previewMix]){
  const p=await probe(m.audioPath),a=p.streams[0];
  assert.equal(a.codec_name,"aac");assert.equal(a.sample_rate,"48000");assert.equal(a.channels,2);
  assert(Math.abs(Number(p.format.duration)*1000-totalMs)<=2);
  assert(Math.abs(m.measurement.integratedLUFS+16)<=2);assert(m.measurement.truePeakDBTP<=-1);
 }
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[]}),/bounded/);
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[{...ambienceCues[0],sourceSamples:aCount-1}]}),/sample count/);
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[{...ambienceCues[0],path:"https://invalid.example/audio.wav"}]}),/local PCM/);
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[{...ambienceCues[0],path:off.audioPath}]}),/PCM WAV/);
 const truncated=path.join(scratch,"truncated.wav");
 const original=await fs.readFile(dc);await fs.writeFile(truncated,original.subarray(0,Math.floor(original.length/2)));
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[{...cues[0],path:truncated}]}),/sample count|decoded sample coverage|ffprobe failed/);
 let checks=0;const before=(await fs.readdir(scratch)).sort();
 await assert.rejects(renderStudioSoundMix({...base,ambienceCues:[ambienceCues[0]],checkCancelled:async()=>{if(++checks===4)throw Error("SND01 cancelled");}}),/SND01 cancelled/);
 assert.deepEqual((await fs.readdir(scratch)).sort(),before);
 const dry=await decode(voice);const wetDb=20*Math.log10(rms(await decode(wind),103,103+n)*.1/Math.max(1e-10,rms(dry,48001,48001+n)));
 // The real recipe is quiet; diagnostic DC intentionally louder and used
 // only for exact offset proof, so enforce dominance on actual assets.
 if(actual)assert(wetDb < -12,`ambience source gain over speech ${wetDb}dB`);
 console.log(JSON.stringify({scope:actual?"actual prior authorized narration/music + existing procedural wind/rain":"nonmusical diagnostic PCM/noise",sourceSamples:[aCount,bCount],off:off.measurement,ambienceOnly:on.measurement,musicAndAmbience:both.measurement,exactAuditionSamples:audition.length/8,decodedPreviewParity:parity,ambienceVsDryRmsDB:wetDb,finalPcmHash:sha(finalPcm),previewPcmHash:sha(previewPcm)}));
}finally{process.chdir(cwd);await fs.rm(scratch,{recursive:true,force:true});}
