import extraPiperManifest from "../../../../scripts/local-piper-extra-manifest.json";
// Explicit stock voices in the hash-pinned, installed v1.0 bank. Separate
// direct local transport; not a replacement for HTTP. Project selection stays explicit.
const KOKORO_FILES = ["kokoro-v1.0.onnx", "voices-v1.0.bin"] as const;
const kokoro = <Id extends string>(id: Id, name: string, gender: "male" | "female", locale: "en-US" | "en-GB", classicNarration = false) => ({
  provider: "kokoro" as const, voiceId: `kokoro:${id}` as const, name, label: `${name} — local Kokoro (${gender})`, files: KOKORO_FILES,
  locale, projectNarration: true as const, classicNarration, model: `Kokoro-82M-v1.0/${id}`, sampleRate: 24000,
});
type ExtraPiperId = keyof typeof extraPiperManifest.voices;
export const EXTRA_PIPER_REVISION = extraPiperManifest.revision;
export const EXTRA_PIPER_FILE_LIMITS = extraPiperManifest.fileLimits;
const extraPiperIds = Object.keys(extraPiperManifest.voices) as ExtraPiperId[];
function extraPiper<Id extends ExtraPiperId>(id:Id){
  const entry=extraPiperManifest.voices[id];
  return {provider:"piper" as const,voiceId:`piper:${id}` as const,name:entry.name,label:`${entry.name} — local Piper (${entry.gender})`,
    files:[`${entry.relativeDir}/${id}.onnx`,`${entry.relativeDir}/${id}.onnx.json`,`${entry.relativeDir}/MODEL_CARD`] as const,
    locale:entry.locale,projectNarration:true as const,classicNarration:false as const,model:`Piper/${id}@${EXTRA_PIPER_REVISION}`,sampleRate:extraPiperManifest.sampleRate};
}
export function extraPiperVoice(voiceId:string){
  if(!voiceId.startsWith("piper:"))return null;
  const id=voiceId.slice(6) as ExtraPiperId;
  if(!Object.prototype.hasOwnProperty.call(extraPiperManifest.voices,id))return null;
  return {id,revision:EXTRA_PIPER_REVISION,model:`Piper/${id}@${EXTRA_PIPER_REVISION}`,...extraPiperManifest.voices[id]};
}
export const DIRECT_VOICES = [
  // Retain historical two entries, identity and ordering.
  kokoro("am_michael", "Michael", "male", "en-US", true),
  { provider: "piper" as const, voiceId: "piper:en_US-joe-medium" as const, name: "Joe", label: "Joe — local Piper (male)", files: ["piper-joe.onnx", "piper-joe.onnx.json"], locale: "en-US", projectNarration: true as const, classicNarration: true, model: "Piper/en_US-joe-medium@6992629", sampleRate: 22050 },
  kokoro("af_heart", "Heart", "female", "en-US"),
  kokoro("af_bella", "Bella", "female", "en-US"),
  kokoro("af_nicole", "Nicole", "female", "en-US"),
  kokoro("af_sky", "Sky", "female", "en-US"),
  kokoro("af_sarah", "Sarah", "female", "en-US"),
  kokoro("am_adam", "Adam", "male", "en-US"),
  kokoro("am_echo", "Echo", "male", "en-US"),
  kokoro("am_eric", "Eric", "male", "en-US"),
  kokoro("bf_emma", "Emma", "female", "en-GB"),
  kokoro("bf_isabella", "Isabella", "female", "en-GB"),
  kokoro("bm_george", "George", "male", "en-GB"),
  kokoro("bm_lewis", "Lewis", "male", "en-GB"),
  ...extraPiperIds.map(extraPiper),
] as const;
export type DirectStockVoiceId = (typeof DIRECT_VOICES)[number]["voiceId"];
export function directVoice(provider: string, voiceId: string) {
  return DIRECT_VOICES.find(v => v.provider === provider && v.voiceId === voiceId);
}
export function directAuditionIdentity(voiceId: string) {
  const voice = DIRECT_VOICES.find(v => v.voiceId === voiceId);
  return voice ? { provider: `${voice.provider}-local`, model: voice.model, sampleRate: voice.sampleRate } : null;
}
