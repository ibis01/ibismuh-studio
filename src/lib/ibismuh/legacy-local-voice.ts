import { DIRECT_VOICES } from "./providers/direct-voice-contract";
import { directVoiceAvailability } from "./providers/direct-voice";
import { LocalNarrationError, synthesizeLocalNarrationParts } from "./providers/story-local-tts";
import { classicLocalSentences, collapseClassic } from "./native-classic-contract";
import { legacyDirectCompatible, legacyDirectScope, type LegacyDirectScope } from "./legacy-voice-selection";
import { mergeWavs, wavDurationSec } from "./wav";
import { db } from "./tenant-db";
import { isJobRunning } from "./jobs";
export async function legacyVoiceStageBusy(videoId:string){
  return isJobRunning(videoId,"voiceover")||isJobRunning(videoId,"render")||!!await db.job.findFirst({where:{entityId:videoId,kind:{in:["voiceover","render"]},status:{in:["pending","running"]}},select:{id:true}});
}
export async function checkLegacyDirectReady(voice:string, speed:number, scope?: LegacyDirectScope) {
  if (!legacyDirectCompatible(voice,scope)) throw new LocalNarrationError("This exact installed local voice is unavailable for the selected production lane",400);
  if (speed !== 1) throw new LocalNarrationError("Installed local voices currently require native 1× pace",400);
  const v=DIRECT_VOICES.find(v=>v.voiceId===voice)!;
  if (await directVoiceAvailability(v.provider,voice)!=="local-configured") throw new LocalNarrationError("Installed local voice runtime or pinned model files unavailable; check local setup",503);
}
export async function checkLegacyRowVoice(row: Parameters<typeof legacyDirectScope>[0] & {voice:string;ttsSpeed:number}) {
  await checkLegacyDirectReady(row.voice,row.ttsSpeed,legacyDirectScope(row));
}
export async function legacyDirectCatalog(scope:LegacyDirectScope) {
 return Promise.all(DIRECT_VOICES.filter(v=>legacyDirectCompatible(v.voiceId,scope)).map(async v=>{
   const ready=await directVoiceAvailability(v.provider,v.voiceId)==="local-configured";
   return {id:v.voiceId,label:v.label,local:true,disabled:!ready,reason:ready?undefined:"Local runtime or pinned model files unavailable"};
 }));
}
export function legacyDirectChunks(text:string) {
  const out:string[]=[];
  for(const sentence of classicLocalSentences(text)){
    let part="";
    for(const word of sentence.split(" ")){
      if(word.length>1000)throw new LocalNarrationError("A narration word exceeds the local read limit",400);
      if(part&&part.length+1+word.length>1000){out.push(part);part="";}
      part=part?part+" "+word:word;
    }
    if(part)out.push(part);
  }
  if(!out.length||out.join(" ")!==collapseClassic(text))throw new LocalNarrationError("Local narration source is empty or incomplete",400);
  return out;
}
export async function stageLegacyDirectReads(texts:string[],voice:string,signal?:AbortSignal){
  const chunks=texts.map(legacyDirectChunks);
  const batch=await synthesizeLocalNarrationParts(chunks.flat(),voice,{signal});
  if(signal?.aborted)throw new LocalNarrationError("Local narration was cancelled",499);
  let cursor=0;
  const reads=chunks.map(group=>{
    const buffers=group.map(()=>Buffer.from(batch.parts[cursor++].wav));
    return {...mergeWavs(buffers),chunks:group,durations:buffers.map(wavDurationSec)};
  });
  if(cursor!==batch.parts.length)throw new LocalNarrationError("Local narration part count mismatch");
  return reads;
}
