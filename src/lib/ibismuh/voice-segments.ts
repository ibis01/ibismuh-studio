// Programme V — the segment receipts: the sentence-to-audio mapping that
// keeps timeline editing exact.
//
// The law (the task's spec, section 4): "Preserve sentence-to-audio
// segment mapping for accurate timeline editing." The scene WAVs already
// map 1:1 to scenes; these receipts add the CHUNK rung — which text rode
// which synthesis call, how long each chunk's audio measured, what voice /
// speed / directive produced it — as a durable JSON artifact per video
// (`voiceover-segments.json` through the storage driver, the same
// durability contract the per-scene reads got in the 2026-11 fix).
//
// Fail-open by law: receipts are METADATA. A receipts-write hiccup must
// never fail a voiceover that actually rendered — the executor wraps the
// write in its own try/catch and logs, and readSegmentReceipts returns
// null (an honest "unknown", not a fabricated empty set) on any read miss.

import { put, get } from "./storage";

export const VOICE_SEGMENTS_VERSION = 1;

/** The storage key the receipts live under (per video). */
export function voiceSegmentsKey(videoId: string): string {
  return `${videoId}/voiceover-segments.json`;
}

export interface VoiceSegmentReceipt {
  /** The scene the chunk narrates (0-based scene list index is scene.index). */
  readonly sceneIndex: number;
  /** Chunk position WITHIN the scene's read (0-based). */
  readonly chunkIndex: number;
  /** The chunk id the voice-manager chunker minted (unique per scene scope). */
  readonly chunkId: string;
  /** The exact text that was spoken (post-pronunciation-application is the
   *  executor's business; the receipt carries the chunk as chunked). */
  readonly text: string;
  /** [start, end) character range inside the scene's narration text. */
  readonly charRange: readonly [number, number];
  /** The scene WAV the chunk's audio lives inside (merged in order). */
  readonly wavFile: string;
  /** MEASURED duration of this chunk's audio (seconds) — the timeline's
   *  edit currency. 0 when unmeasurable (an honest unknown). */
  readonly durationSec: number;
  /** The scene's total read duration (filled after the scene merge). */
  readonly sceneDurationSec: number;
  /** The voice + speed the read used (the re-voice diff's input). */
  readonly voice: string;
  readonly speed: number;
  /** The Director's directive fields when a plan drove the read. */
  readonly style?: string;
  readonly emotion?: string;
  readonly directiveRate?: number;
  /** True for the scene-1 hook read (the introduction system's segment). */
  readonly opening?: boolean;
}

export interface VoiceSegmentManifest {
  readonly version: typeof VOICE_SEGMENTS_VERSION;
  readonly videoId: string;
  readonly writtenAt: string;
  readonly totalDurationSec: number;
  readonly segments: readonly VoiceSegmentReceipt[];
}

/** Persist the receipts for one video (storage driver first, best-effort
 *  local copy under the video dir for the render lane's fs consumers). */
export async function writeSegmentReceipts(
  videoId: string,
  segments: readonly VoiceSegmentReceipt[],
): Promise<{ ok: boolean; error?: string }> {
  try {
    // The total counts each SCENE once (a multi-chunk scene's receipts all
    // carry the same sceneDurationSec — summing raw rows would double-count).
    const perScene = new Map<number, number>();
    for (const s of segments) {
      perScene.set(s.sceneIndex, Math.max(perScene.get(s.sceneIndex) ?? 0, s.sceneDurationSec || 0));
    }
    const manifest: VoiceSegmentManifest = {
      version: VOICE_SEGMENTS_VERSION,
      videoId,
      writtenAt: new Date().toISOString(),
      totalDurationSec: Math.round([...perScene.values()].reduce((n, v) => n + v, 0) * 100) / 100,
      segments,
    };
    await put(voiceSegmentsKey(videoId), Buffer.from(JSON.stringify(manifest)));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Read the receipts back. null = no receipts (never generated, or an
 *  unreadable manifest) — the honest unknown. */
export async function readSegmentReceipts(videoId: string): Promise<VoiceSegmentManifest | null> {
  try {
    const buf = await get(voiceSegmentsKey(videoId));
    if (!buf || buf.length < 16) return null;
    const parsed = JSON.parse(buf.toString("utf8")) as VoiceSegmentManifest;
    if (parsed.version !== VOICE_SEGMENTS_VERSION || !Array.isArray(parsed.segments)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** The receipts for one scene, in chunk order (the timeline's per-scene
 *  view). Empty when no receipts exist — callers render an honest
 *  "unmeasured" state, never a fabricated mapping. */
export function segmentsForScene(
  manifest: VoiceSegmentManifest | null,
  sceneIndex: number,
): readonly VoiceSegmentReceipt[] {
  if (!manifest) return [];
  return manifest.segments.filter((s) => s.sceneIndex === sceneIndex);
}

/** The OPENING (hook) segment — scene 1's first chunk, when receipts exist. */
export function openingSegment(manifest: VoiceSegmentManifest | null): VoiceSegmentReceipt | null {
  const first = segmentsForScene(manifest, 1)[0];
  return first ?? null;
}
