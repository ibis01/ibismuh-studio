// KB-04: measure the REAL narration duration through the app's own TTS path
// (synthesizeWav per scene with IBISMUH_STUDIO_TTS_PROVIDER=flite, merged via
// mergeWavs) for the actual deterministic plan. RESEARCH TOOL.
process.env.IBISMUH_STUDIO_TTS_PROVIDER = "flite";
import fs from "node:fs/promises";
import path from "node:path";
import { splitNarrationBeats, atomizeNarration, targetCompositionCount } from "../src/lib/ibismuh/planners/story";
import { estimateNarrationMs } from "../src/lib/ibismuh/planners/index";
import { synthesizeWav } from "../src/lib/ibismuh/providers/zai-tts";

/** Merge per-scene WAV payloads exactly like pipeline.ts mergeWavs: concat the
 * PCM data payloads under the first scene's header. */
function mergeWavs(parts: Array<{ wav: Uint8Array; durationMs: number; sampleRate: number; channels: number }>) {
  const first = parts[0];
  const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const payloadOf = (bytes: Uint8Array): Uint8Array => {
    const dv = view(bytes);
    // find the "data" chunk (44-byte canonical header from buildWavHeader)
    let offset = 12;
    while (offset < bytes.length - 8) {
      const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const size = dv.getUint32(offset + 4, true);
      if (id === "data") return bytes.subarray(offset + 8, offset + 8 + size);
      offset += 8 + size + (size % 2);
    }
    return bytes.subarray(44);
  };
  const payloads = parts.map((p) => payloadOf(p.wav));
  const total = payloads.reduce((sum, p) => sum + p.length, 0);
  const merged = new Uint8Array(44 + total);
  merged.set(first.wav.subarray(0, 44), 0);
  let offset = 44;
  for (const payload of payloads) { merged.set(payload, offset); offset += payload.length; }
  const dv = view(merged);
  dv.setUint32(40, total, true);
  const bytesPerFrame = first.sampleRate * first.channels * 2;
  return { wav: merged, durationMs: Math.round((total / bytesPerFrame) * 1000), sampleRate: first.sampleRate, channels: first.channels };
}

const src = await fs.readFile(path.resolve("docs/quality/kb04/kb04-narration-source.txt"), "utf8");
const script = src.split("THE SCRIPT\n==========")[1].split("REFERENCES CONSULTED")[0].trim();
const beats = splitNarrationBeats(script);
const est = estimateNarrationMs(script);
console.log(`scenes: ${beats.length}, atoms: ${atomizeNarration(script).length}, estimator: ${(est / 1000).toFixed(1)}s, target: ${targetCompositionCount(est)}`);

const parts: Array<{ wav: Uint8Array; durationMs: number; sampleRate: number; channels: number }> = [];
for (const [i, beat] of beats.entries()) {
  const result = await synthesizeWav(beat, "tongtong");
  if (!result) throw new Error(`scene ${i + 1} synthesis failed`);
  parts.push(result);
  console.log(`  s${i + 1}: ${beat.split(/\s+/).length}w -> ${(result.durationMs / 1000).toFixed(2)}s measured`);
}
const merged = mergeWavs(parts);
console.log(`\nTOTAL measured narration: ${(merged.durationMs / 1000).toFixed(2)}s (${(merged.durationMs / 60000).toFixed(2)} min), ${merged.sampleRate}Hz ${merged.channels}ch`);
await fs.writeFile("/tmp/kb04-narration-measured.wav", merged.wav);
console.log("wrote /tmp/kb04-narration-measured.wav");
