// SL01E3: final delivery of an already approved whole-program Studio mix.
// The shared renderStudioMusicMix ran once during preparation/audition. This
// adapter NEVER recomposes, generates, loops or renormalizes the approved mix.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { authoredSlideDecodedPcmProof, authoredSlideNarrationSamples, probeAudio, verifyAuthoredSlideNarration, type AuthoredSlideNarrationQc } from "./authored-slide-audio";
import type { AuthoredSlideCaptionQc } from "./authored-slide-captions";
import { runProcess } from "./proc";

export interface AuthoredSlideMusicMixInput {path:string;sha256:string;samples:number}
export interface AuthoredSlidePictureReuse {path:string;sha256:string;frames:number;captionQc?:AuthoredSlideCaptionQc}
export interface AuthoredSlideMusicQc {
  mixSha256:string;
  samples:number;
  audioPacketDigest:string;
  audioPackets:number;
  decodedPcmSha256:string;
  pictureReused:boolean;
  pictureSourceSha256:string;
  picturePacketDigest:string;
  picturePackets:number;
}
interface PacketProof {digest:string;packets:number}
interface PacketStream {codec_name:string;codec_type:string;time_base:string;extradata_hash?:string}
interface PacketData {pts:number;dts:number;duration:number;size:string|number;data_hash:string;side_data_list?:{side_data_type:string;skip_samples?:number;discard_padding?:number}[]}
const LOCAL_INPUT=["-protocol_whitelist","file,pipe"];
const hex=/^[a-f0-9]{64}$/;
const packetHash=/^SHA256:[a-f0-9]{64}$/i;
export function validateAuthoredMusicMixBinding(input:AuthoredSlideMusicMixInput,frames:number):void {
  if(!path.isAbsolute(input.path)||!hex.test(input.sha256)||!Number.isSafeInteger(input.samples)||input.samples!==authoredSlideNarrationSamples(frames))throw new Error("Invalid approved authored music mix binding or sample clock");
}
export function validateAuthoredPictureReuse(input:AuthoredSlidePictureReuse,frames:number,captionCues:number):void {
  if(!path.isAbsolute(input.path)||!hex.test(input.sha256)||input.frames!==frames)throw new Error("Invalid approved authored picture reuse binding");
  const q=input.captionQc;
  if(captionCues===0){if(q)throw new Error("Captioned picture cannot be reused for a clean authored deck");}
  else if(!q||q.contract!=="authored-slide-captions-v5"||q.frameCount!==frames||q.cues!==captionCues||!Number.isSafeInteger(q.checkedCueFrames)||q.checkedCueFrames<q.cues||q.checkedCueFrames>frames||!Number.isSafeInteger(q.checkedClearFrames)||q.checkedClearFrames<0||q.checkedClearFrames>frames||!Number.isFinite(q.minGlyphRecall)||q.minGlyphRecall<.98||q.minGlyphRecall>1||!Number.isFinite(q.minPanelRecall)||q.minPanelRecall<.95||q.minPanelRecall>1)throw new Error("Approved captioned picture reuse QC is incomplete");
}
/** Read exact approved bytes once into a private file, using bounded streaming
 * IO for the prior picture. No symlink, network URL, unbound alternate
 * source or second unchecked source read can reach the media readers. */
function copyBoundArtifact(input:{path:string;sha256:string},destination:string,maxBytes:number):void {
  if(!path.isAbsolute(input.path)||!hex.test(input.sha256))throw new Error("Invalid approved authored artifact binding");
  const source=fs.openSync(/*turbopackIgnore: true*/ input.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  let target:number|undefined,created=false,complete=false;
  try{
    const info=fs.fstatSync(source);if(!info.isFile()||info.size<1||info.size>maxBytes)throw new Error("Approved authored artifact bytes outside bounds");
    target=fs.openSync(/*turbopackIgnore: true*/ destination,"wx",0o600);created=true;
    const chunk=Buffer.alloc(1024*1024),hash=crypto.createHash("sha256");let offset=0;
    while(offset<info.size){const n=fs.readSync(source,chunk,0,Math.min(chunk.length,info.size-offset),null);if(!n)throw new Error("Approved authored artifact bytes changed");hash.update(chunk.subarray(0,n));let written=0;while(written<n){const w=fs.writeSync(target,chunk,written,n-written);if(!w)throw new Error("Approved authored artifact copy incomplete");written+=w;}offset+=n;}
    if(fs.fstatSync(source).size!==info.size||hash.digest("hex")!==input.sha256)throw new Error("Approved authored artifact bytes changed");complete=true;
  }finally{fs.closeSync(source);if(target!==undefined)fs.closeSync(target);if(created&&!complete)fs.rmSync(/*turbopackIgnore: true*/ destination,{force:true});}
}
export async function authoredArtifactSha256(file:string):Promise<string>{const hash=crypto.createHash("sha256");for await(const chunk of fs.createReadStream(/*turbopackIgnore: true*/ file))hash.update(chunk);return hash.digest("hex");}
/** Actual packet payload and clock proof, including stream codec extradata.
 * Normalize timestamps to video frames or 48k audio samples, not container
 * metadata strings. The independent decoded audio proof below also binds
 * audition and delivered AAC including priming/tail behavior. */
export async function authoredPacketProof(file:string,kind:"video"|"audio"):Promise<PacketProof>{
  const {stdout}=await runProcess("ffprobe",["-v","error",...LOCAL_INPUT,"-select_streams",kind==="video"?"v:0":"a:0","-show_streams","-show_packets","-show_data_hash","sha256","-show_entries","stream=codec_type,codec_name,time_base,extradata_hash:packet=pts,dts,duration,size,data_hash:packet_side_data=side_data_type,skip_samples,discard_padding","-of","json",file],{timeoutMs:120_000,label:`authored ${kind} packet identity proof`});
  const probe=JSON.parse(stdout) as {streams?:PacketStream[];packets?:PacketData[]};const stream=probe.streams?.[0],packets=probe.packets??[];
  if(probe.streams?.length!==1||!stream||stream.codec_type!==kind||stream.codec_name!==(kind==="video"?"h264":"aac")||!stream.extradata_hash||!packetHash.test(stream.extradata_hash)||!packets.length||packets.length>(kind==="video"?2700:5000))throw new Error(`Invalid authored ${kind} packet proof`);
  const [num,den]=stream.time_base.split("/").map(Number),rate=kind==="video"?30:48000;
  if(!Number.isSafeInteger(num)||!Number.isSafeInteger(den)||num<=0||den<=0)throw new Error("Invalid authored packet timebase");
  const clock=(t:number)=>{const value=t*num*rate/den;if(!Number.isSafeInteger(t)||!Number.isSafeInteger(value))throw new Error("Authored packet clock is not integral");return value;};
  const normalized=packets.map(p=>{
    const pts=clock(p.pts),dts=clock(p.dts),duration=clock(p.duration),size=Number(p.size);
    if(duration<=0||!Number.isSafeInteger(size)||size<=0||!packetHash.test(p.data_hash))throw new Error("Invalid authored packet payload or duration");
    if(kind==="video"&&duration!==1)throw new Error("Authored picture packet is not one exact frame");
    const skip=p.side_data_list?.find(d=>d.side_data_type==="Skip Samples");
    return{pts,dts,duration,size,hash:p.data_hash.toLowerCase(),...(skip?{skipSamples:skip.skip_samples??0,discardPadding:skip.discard_padding??0}:{})};
  });
  const digest=crypto.createHash("sha256").update(JSON.stringify({codec:stream.codec_name,extradata:stream.extradata_hash.toLowerCase(),packets:normalized})).digest("hex");
  return{digest,packets:packets.length};
}
export interface PreparedAuthoredMusicProof {audioPath:string;packetProof:PacketProof;decoded:{samples:number;sha256:string};qc:AuthoredSlideNarrationQc}
/** Verify the exact approved audition AAC. Its declared timeline, priming,
 * decoded count and measured loudness follow the existing E1 delivery law. */
export async function verifyPreparedAuthoredSlideMusic(file:string,input:AuthoredSlideMusicMixInput,checkCancelled?:()=>Promise<void>):Promise<Omit<PreparedAuthoredMusicProof,"audioPath">>{
  if(!path.isAbsolute(file)||!hex.test(input.sha256)||await authoredArtifactSha256(file)!==input.sha256)throw new Error("Approved authored music mix bytes changed");
  const streams=await probeAudio(file,false);if(streams.length!==1||streams[0]?.codec_type!=="audio"||streams[0].codec_name!=="aac")throw new Error("Approved authored music mix is not one AAC audio stream");
  const qc=await verifyAuthoredSlideNarration(file,input,checkCancelled);
  const packetProof=await authoredPacketProof(file,"audio");const decoded=await authoredSlideDecodedPcmProof(file);
  if(decoded.samples!==qc.decodedSamples)throw new Error("Approved authored music mix decoded sample identity changed");await checkCancelled?.();return{packetProof,decoded,qc};
}
export async function materializeApprovedAuthoredMusic(input:AuthoredSlideMusicMixInput,frames:number,dir:string,checkCancelled?:()=>Promise<void>):Promise<PreparedAuthoredMusicProof>{
  validateAuthoredMusicMixBinding(input,frames);await checkCancelled?.();const audioPath=path.join(/*turbopackIgnore: true*/ dir,"authored-approved-mix.m4a");copyBoundArtifact(input,audioPath,16*1024*1024);const proof=await verifyPreparedAuthoredSlideMusic(audioPath,input,checkCancelled);return{audioPath,...proof};
}
export async function materializeApprovedAuthoredPicture(input:AuthoredSlidePictureReuse,frames:number,captionCues:number,dir:string,checkCancelled?:()=>Promise<void>):Promise<string>{
  validateAuthoredPictureReuse(input,frames,captionCues);await checkCancelled?.();const picture=path.join(/*turbopackIgnore: true*/ dir,"authored-approved-picture.mp4");copyBoundArtifact(input,picture,256*1024*1024);await checkCancelled?.();return picture;
}
/** Confirm actual stream-copy result contains exactly the approved AAC and
 * the unchanged video packet stream. Existing narration QC separately
 * verifies the final presentation clock and encoded peak/loudness. */
export async function verifyAuthoredMusicMuxIdentity(input:{picture:string;final:string;music:AuthoredSlideMusicMixInput;prepared:PreparedAuthoredMusicProof;frames:number;pictureReused:boolean;priorPictureSha256?:string;checkCancelled?:()=>Promise<void>}):Promise<AuthoredSlideMusicQc>{
  await input.checkCancelled?.();
  const before=await authoredPacketProof(input.picture,"video"),after=await authoredPacketProof(input.final,"video");
  if(before.packets!==input.frames||after.packets!==before.packets||before.digest!==after.digest)throw new Error("Authored music mux changed approved picture packets");
  const audio=await authoredPacketProof(input.final,"audio"),decoded=await authoredSlideDecodedPcmProof(input.final);
  if(audio.digest!==input.prepared.packetProof.digest||audio.packets!==input.prepared.packetProof.packets||decoded.samples!==input.prepared.decoded.samples||decoded.sha256!==input.prepared.decoded.sha256)throw new Error("Authored music mux differs from approved audition audio");
  const sourceSha=await authoredArtifactSha256(input.picture);if(input.priorPictureSha256&&input.priorPictureSha256!==sourceSha)throw new Error("Approved authored picture bytes changed before mux");
  await input.checkCancelled?.();
  return{mixSha256:input.music.sha256,samples:input.music.samples,audioPacketDigest:audio.digest,audioPackets:audio.packets,decodedPcmSha256:decoded.sha256,pictureReused:input.pictureReused,pictureSourceSha256:sourceSha,picturePacketDigest:after.digest,picturePackets:after.packets};
}
