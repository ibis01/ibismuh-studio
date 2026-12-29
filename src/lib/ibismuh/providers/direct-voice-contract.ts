// The only direct voices implemented by the pinned local worker. Separate
// transport identity, not a replacement for the legacy HTTP provider config.
export const DIRECT_VOICES = [
  { provider: "kokoro", voiceId: "kokoro:am_michael", label: "Michael — local Kokoro (male)", files: ["kokoro-v1.0.onnx", "voices-v1.0.bin"] },
  { provider: "piper", voiceId: "piper:en_US-joe-medium", label: "Joe — local Piper (male)", files: ["piper-joe.onnx", "piper-joe.onnx.json"] },
] as const;
export function directVoice(provider: string, voiceId: string) {
  return DIRECT_VOICES.find(v => v.provider === provider && v.voiceId === voiceId);
}
