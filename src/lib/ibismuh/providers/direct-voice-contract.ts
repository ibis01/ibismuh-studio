// Explicit stock voices in the hash-pinned, installed v1.0 bank. Separate
// direct local transport; not a replacement for HTTP. Project selection stays explicit.
const KOKORO_FILES = ["kokoro-v1.0.onnx", "voices-v1.0.bin"] as const;
const kokoro = <Id extends string>(id: Id, name: string, gender: "male" | "female", locale: "en-US" | "en-GB", classicNarration = false) => ({
  provider: "kokoro" as const, voiceId: `kokoro:${id}` as const, name, label: `${name} — local Kokoro (${gender})`, files: KOKORO_FILES,
  locale, projectNarration: true as const, classicNarration, model: `Kokoro-82M-v1.0/${id}`, sampleRate: 24000,
});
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
] as const;
export type DirectStockVoiceId = (typeof DIRECT_VOICES)[number]["voiceId"];
export function directVoice(provider: string, voiceId: string) {
  return DIRECT_VOICES.find(v => v.provider === provider && v.voiceId === voiceId);
}
export function directAuditionIdentity(voiceId: string) {
  const voice = DIRECT_VOICES.find(v => v.voiceId === voiceId);
  return voice ? { provider: `${voice.provider}-local`, model: voice.model, sampleRate: voice.sampleRate } : null;
}
