// SL01E1: the existing measured narration normalization, under the strict
// authored whole-frame clock. The caller owns tenant/receipt authorization;
// the compositor independently pins the actual private source bytes.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { measureLoudness, MIX_TARGETS, normalizationFilter } from "./audiomix";
import { runProcess } from "./proc";

export interface AuthoredSlideNarrationInput { path:string;sha256:string;samples:number }
export interface AuthoredSlideNarrationQc {
  sourceSha256:string;
  sourceSamples:number;
  audioSamples:number;
  decodedSamples:number;
  primingSamples:number;
  paddingSamples:number;
  integratedLUFS:number;
  truePeakDBTP:number;
}
const SAMPLE_RATE=48_000;
const MAX_SAMPLES=90*SAMPLE_RATE;
const LOCAL_INPUT=["-protocol_whitelist","file,pipe"];
const RUN_TIMEOUT=120_000;
export function authoredSlideNarrationSamples(frames:number):number {
  if(!Number.isSafeInteger(frames)||frames<60||frames>2700)throw new Error("Invalid authored narration frame clock");
  return frames*(SAMPLE_RATE/30);
}
export function validateAuthoredSlideNarrationBinding(input:AuthoredSlideNarrationInput,frames:number):void {
  if(!path.isAbsolute(input.path)||!/^([a-f0-9]{64})$/.test(input.sha256)||!Number.isSafeInteger(input.samples)||input.samples!==authoredSlideNarrationSamples(frames))throw new Error("Invalid authored narration binding or sample clock");
}
const sha256=(bytes:Buffer)=>crypto.createHash("sha256").update(bytes).digest("hex");
interface AudioStream {codec_type:string;codec_name:string;sample_rate:string;channels:number;time_base:string;duration_ts:number;start_pts?:number}
interface AudioPacket {pts:number;dts:number;duration:number;side_data_list?:{side_data_type:string;skip_samples?:number;discard_padding?:number}[]}
export async function probeAudio(file:string,select:boolean):Promise<AudioStream[]> {
  const {stdout}=await runProcess("ffprobe",["-v","error",...LOCAL_INPUT,...(select?["-select_streams","a:0"]:[]),"-show_streams","-show_entries","stream=codec_type,codec_name,sample_rate,channels,time_base,duration_ts,start_pts","-of","json",file],{timeoutMs:30_000,label:"authored narration stream probe"});
  const data=JSON.parse(stdout) as {streams?:AudioStream[]};return data.streams??[];
}
async function decodeAuthoredSlidePcm(file:string):Promise<{samples:number;bytes:Buffer}> {
  // Source and final AAC are bounded by the 90-second narrated authored clock. Decode
  // fully; do not trim/pad here or let a missing tail appear to pass.
  const {stdoutBuf}=await runProcess("ffmpeg",["-nostdin","-v","error","-xerror",...LOCAL_INPUT,"-i",file,"-map","0:a:0","-vn","-sn","-dn","-c:a","pcm_s16le","-f","s16le","pipe:1"],{timeoutMs:RUN_TIMEOUT,label:"authored narration decoded sample proof"});
  const samples=stdoutBuf.length/4;if(!Number.isSafeInteger(samples)||samples<1||samples>MAX_SAMPLES+4096)throw new Error("Invalid authored narration decoded sample count");return{samples,bytes:stdoutBuf};
}
async function decodedSampleCount(file:string):Promise<number>{return (await decodeAuthoredSlidePcm(file)).samples;}
export async function authoredSlideDecodedPcmProof(file:string):Promise<{samples:number;sha256:string}>{const decoded=await decodeAuthoredSlidePcm(file);return{samples:decoded.samples,sha256:sha256(decoded.bytes)};}
function readBoundWav(input:AuthoredSlideNarrationInput):Buffer {
  const fd=fs.openSync(/*turbopackIgnore: true*/ input.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {
    const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size<44||stat.size>24*1024*1024)throw new Error("Authored narration source outside safe byte bounds");
    const bytes=Buffer.alloc(stat.size);let offset=0;
    while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)throw new Error("Authored narration bytes changed");offset+=n;}
    if(fs.fstatSync(fd).size!==bytes.length||sha256(bytes)!==input.sha256||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WAVE")throw new Error("Authored narration bytes or format changed");
    return bytes;
  }finally{fs.closeSync(fd);}
}
/** Independently verify source and normalize using Studio's shared measured
 * gain/loudness law. Source is already padded to the whole-slot frame clock;
 * don't replace it with generated silence or implicitly speed it up. */
export async function materializeAuthoredSlideNarrationSource(input:AuthoredSlideNarrationInput,frames:number,dir:string,checkCancelled?:()=>Promise<void>):Promise<string> {
  validateAuthoredSlideNarrationBinding(input,frames);await checkCancelled?.();
  const raw=path.join(/*turbopackIgnore: true*/ dir,"authored-narration-source.wav");
  fs.writeFileSync(/*turbopackIgnore: true*/ raw,readBoundWav(input),{flag:"wx",mode:0o600});
  const streams=await probeAudio(raw,false),stream=streams[0];
  if(streams.length!==1||!stream||stream.codec_type!=="audio"||stream.codec_name!=="pcm_s16le"||stream.channels!==2||Number(stream.sample_rate)!==SAMPLE_RATE||stream.time_base!=="1/48000"||stream.duration_ts!==input.samples||await decodedSampleCount(raw)!==input.samples)throw new Error("Authored narration source is not exact 48k stereo PCM");
  await checkCancelled?.();return raw;
}
export async function prepareAuthoredSlideNarration(input:AuthoredSlideNarrationInput,frames:number,dir:string,checkCancelled?:()=>Promise<void>):Promise<string> {
  const raw=await materializeAuthoredSlideNarrationSource(input,frames,dir,checkCancelled);
  const measured=await measureLoudness(raw);if(!measured)throw new Error("Authored narration source is silent or unmeasurable");
  await checkCancelled?.();
  const pcm=path.join(/*turbopackIgnore: true*/ dir,"authored-narration-normalized.wav");
  // Identical measured normalization as existing Story, reserving extra
  // lossy encode peak margin. Exact sample bounding is applied after the
  // shared filter's resampling, never by truncating the source input.
  const filter=`${normalizationFilter(measured,{...MIX_TARGETS,truePeakDBTP:-2})},apad=whole_len=${input.samples},atrim=end_sample=${input.samples},asetpts=N/SR/TB`;
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror",...LOCAL_INPUT,"-i",raw,"-map","0:a:0","-af",filter,"-vn","-sn","-dn","-ar","48000","-ac","2","-c:a","pcm_s24le",pcm],{timeoutMs:RUN_TIMEOUT,label:"authored measured narration normalization"});
  await checkCancelled?.();
  if(await decodedSampleCount(pcm)!==input.samples)throw new Error("Normalized authored narration sample count changed");
  const audio=path.join(/*turbopackIgnore: true*/ dir,"authored-narration.m4a");
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror",...LOCAL_INPUT,"-i",pcm,"-map","0:a:0","-vn","-sn","-dn","-ar","48000","-ac","2","-c:a","aac","-b:a","160k",audio],{timeoutMs:RUN_TIMEOUT,label:"authored measured narration AAC encode"});await checkCancelled?.();return audio;
}
/** AAC is not assumed to decode to the edit-list duration: prove packet
 * clock, encoder priming, and the actual full decode including possible
 * last-packet padding. The displayed audio timeline must be exact. */
export async function verifyAuthoredSlideNarration(file:string,input:AuthoredSlideNarrationInput,checkCancelled?:()=>Promise<void>):Promise<AuthoredSlideNarrationQc> {
  const streams=await probeAudio(file,true),a=streams[0];
  if(streams.length!==1||!a||a.codec_type!=="audio"||a.codec_name!=="aac"||Number(a.sample_rate)!==SAMPLE_RATE||a.channels!==2||a.time_base!=="1/48000"||a.start_pts!==0||a.duration_ts!==input.samples)throw new Error("Authored AAC stream does not have exact presentation sample clock");
  const result=await runProcess("ffprobe",["-v","error",...LOCAL_INPUT,"-select_streams","a:0","-show_packets","-show_entries","packet=pts,dts,duration:packet_side_data=side_data_type,skip_samples,discard_padding","-of","json",file],{timeoutMs:30_000,label:"authored narration AAC packet and priming proof"});
  const packets=(JSON.parse(result.stdout) as {packets?:AudioPacket[]}).packets??[];
  if(!packets.length)throw new Error("Authored AAC packets unavailable");
  const first=packets[0];const primingSamples=-first.pts;const skip=first.side_data_list?.find(d=>d.side_data_type==="Skip Samples")?.skip_samples??0;
  if(!Number.isSafeInteger(primingSamples)||primingSamples<0||primingSamples>4096||skip!==primingSamples)throw new Error("Authored AAC priming was not explicitly verified");
  let end=first.pts;
  for(const p of packets){if(!Number.isSafeInteger(p.pts)||p.pts!==end||p.dts!==p.pts||!Number.isSafeInteger(p.duration)||p.duration<1||p.duration>1024)throw new Error("Authored AAC packet clock gap or overlap");end+=p.duration;}
  if(end!==input.samples)throw new Error("Authored AAC packet duration differs from frame sample clock");
  await checkCancelled?.();
  const decodedSamples=await decodedSampleCount(file);const paddingSamples=decodedSamples-input.samples;
  if(paddingSamples<0||paddingSamples>1023)throw new Error("Authored AAC decoded sample count truncates narration or exceeds one tail packet");
  await checkCancelled?.();
  const measured=await measureLoudness(file);if(!measured||measured.integratedLUFS < -18 || measured.integratedLUFS > -14 || measured.truePeakDBTP > MIX_TARGETS.truePeakDBTP)throw new Error("Authored narration delivery loudness or true-peak QC failed");
  await checkCancelled?.();
  return{sourceSha256:input.sha256,sourceSamples:input.samples,audioSamples:input.samples,decodedSamples,primingSamples,paddingSamples,integratedLUFS:measured.integratedLUFS,truePeakDBTP:measured.truePeakDBTP};
}
export async function muxAuthoredSlideNarration(picture:string,audio:string,out:string,input:AuthoredSlideNarrationInput,checkCancelled?:()=>Promise<void>):Promise<AuthoredSlideNarrationQc> {
  await checkCancelled?.();
  // Picture and measured audio are complete independently. No -shortest,
  // frame/timing adjustment, re-encode of picture, or implicit audio stream.
  await runProcess("ffmpeg",["-nostdin","-y","-v","error","-xerror",...LOCAL_INPUT,"-i",picture,...LOCAL_INPUT,"-i",audio,"-map","0:v:0","-map","1:a:0","-c","copy","-sn","-dn","-movflags","+faststart",out],{timeoutMs:RUN_TIMEOUT,label:"authored exact silent picture and measured narration mux"});
  await checkCancelled?.();return verifyAuthoredSlideNarration(out,input,checkCancelled);
}
