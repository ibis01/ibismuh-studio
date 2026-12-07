// Audio decode — provider audio containers → the studio WAV format.
//
// The TTS contract in this app is "always returns WAV bytes" (the WAV
// merging, scene cutting, ASR verify and captions all assume 24 kHz mono
// PCM-16). Adapters whose provider serves COMPRESSED audio (Edge-TTS serves
// MP3 — audio-24khz-48kbitrate-mono-mp3; Cloudflare Workers AI's Deepgram
// Aura lane serves MP3) decode through ONE ffmpeg pass here instead of
// hand-rolling MP3 parsers.
//
// Format target matches the ingest normalizer (voice.ts): mono, 24 kHz,
// PCM-16 — every downstream consumer works unchanged.

import fs from "fs";
import os from "os";
import path from "path";
import { runProcess } from "./proc";

/** The studio format every TTS-produced WAV carries (voice.ts's contract). */
export const STUDIO_WAV_ARGS = [
  "-vn", // drop any video/album-art stream
  "-ac", "1", // mono
  "-ar", "24000", // 24 kHz — the TTS house rate
  "-c:a", "pcm_s16le",
] as const;

/**
 * Decode compressed audio bytes (MP3 today; any container ffmpeg reads) into
 * the studio WAV format. Throws a readable error on undecodable input —
 * the caller surfaces it as a failed synthesis, never silent garbage.
 *
 * Zombie-aware: rides proc.ts's runProcess (the 07:46 post-mortem's fix),
 * so a reaping hiccup cannot hang a render forever.
 */
export async function decodeToStudioWav(
  bytes: Buffer,
  opts: { label: string; timeoutMs?: number } = { label: "audio decode" },
): Promise<Buffer> {
  if (bytes.length < 64) {
    throw new Error(`${opts.label}: returned only ${bytes.length} bytes — not audio`);
  }

  // Stage the bytes with a container hint. MP3 frames are self-describing,
  // so the extension is only a demuxer hint — .bin would also decode, but
  // naming it honestly keeps ffmpeg's stderr readable.
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `tf-decode-${stamp}.mp3`);
  const outPath = path.join(os.tmpdir(), `tf-decode-${stamp}.wav`);
  try {
    fs.writeFileSync(inPath, bytes);
    const { stderr, code } = await runProcess(
      "ffmpeg",
      [
        "-hide_banner", "-nostats",
        "-y",
        "-i", inPath,
        ...STUDIO_WAV_ARGS,
        outPath,
      ],
      { timeoutMs: opts.timeoutMs ?? 120_000, label: opts.label },
    );
    if (code !== null && code !== 0) {
      const tail = stderr.split("\n").filter(Boolean).slice(-4).join("\n").slice(0, 400);
      throw new Error(`${opts.label}: ffmpeg decode failed (${tail || `exit ${code}`})`);
    }
    const out = fs.readFileSync(outPath);
    if (out.length < 44) {
      throw new Error(`${opts.label}: decoded audio came out empty`);
    }
    return out;
  } finally {
    fs.rmSync(inPath, { force: true });
    fs.rmSync(outPath, { force: true });
  }
}
