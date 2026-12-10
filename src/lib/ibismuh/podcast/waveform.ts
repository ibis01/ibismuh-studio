// podcast/waveform.ts — the SERVER-side amplitude decoder (multi-engine S5).
//
// The waveform honesty law: the bars ARE the audio. This module decodes the
// standing scene WAVs (the studio 48 kHz 16-bit PCM the voiceover stage
// produces) into per-turn peak buckets and hands them to the PURE grammar
// (podcast/grammar.ts — which never touches fs). Server-only by design:
// the client preview compiles WITHOUT waveforms and the receipt declares
// them missing until the voiceover lands.

import { sceneWavFile } from "../story";

/** Parse a 16-bit PCM WAV buffer into `buckets` peak amplitudes (0..1).
 *  Walks the RIFF chunk list to the data chunk (a malformed buffer returns
 *  null — the caller treats it as "no audio", the honesty law's missing
 *  branch, never a fake wave). */
export function wavPeakBuckets(buf: Buffer, buckets: number): number[] | null {
  if (buckets < 1) return null;
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  // Walk the chunk list.
  let offset = 12;
  let fmt: { channels: number; bits: number } | null = null;
  let data: { start: number; length: number } | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      fmt = { channels: buf.readUInt16LE(offset + 10), bits: buf.readUInt16LE(offset + 22) };
    } else if (id === "data") {
      data = { start: offset + 8, length: Math.min(size, buf.length - offset - 8) };
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!data || !fmt || fmt.bits !== 16 || fmt.channels < 1) return null;
  const bytesPerSample = 2 * fmt.channels;
  const samples = Math.floor(data.length / bytesPerSample);
  if (samples < buckets) return null;
  const perBucket = Math.floor(samples / buckets);
  const out: number[] = [];
  let globalPeak = 1; // normalize by the file's own peak (a quiet mic must still render a wave)
  const peaks: number[] = [];
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    for (let i = 0; i < perBucket; i++) {
      const idx = data.start + (b * perBucket + i) * bytesPerSample;
      const v = Math.abs(buf.readInt16LE(idx));
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > globalPeak) globalPeak = peak;
  }
  for (const p of peaks) out.push(globalPeak > 0 ? p / globalPeak : 0);
  return out;
}

/** The scene WAV layout mapping (the render's own law: scene-N ↔ sceneWavFile). */
export { sceneWavFile };
