import { DIRECT_VOICES } from "./providers/direct-voice-contract";
import { directVoiceAvailability } from "./providers/direct-voice";
import { LocalNarrationError } from "./providers/story-local-tts";
import { legacyDirectCompatible, type LegacyDirectScope } from "./legacy-voice-selection";

/** Exact installed choice; presence does not claim a measured model test. */
export async function checkLegacyDirectReady(voice:string, speed:number, scope?: LegacyDirectScope) {
  if (!legacyDirectCompatible(voice,scope)) throw new LocalNarrationError("This exact installed local voice is unavailable for the selected scope",400);
  if (speed !== 1) throw new LocalNarrationError("Installed local voices currently require native 1× pace",400);
  const v=DIRECT_VOICES.find(v=>v.voiceId===voice);
  if(!v)throw new LocalNarrationError("Choose an exact installed stock voice",400);
  if (await directVoiceAvailability(v.provider,voice)!=="local-configured") throw new LocalNarrationError("Installed local voice runtime or pinned model files unavailable; check local setup",503);
}
export async function legacyDirectCatalog(scope:LegacyDirectScope) {
 return Promise.all(DIRECT_VOICES.filter(v=>legacyDirectCompatible(v.voiceId,scope)).map(async v=>{
   const ready=await directVoiceAvailability(v.provider,v.voiceId)==="local-configured";
   return {id:v.voiceId,label:v.label,local:true,disabled:!ready,reason:ready?undefined:"Local runtime or pinned model files unavailable"};
 }));
}
