// GFX-SPRINT-03 — the NARRATION-AWARE TIMELINE (WP-09).
//
// The doc grammar already carries narration + the VO-measured clock (the
// renderer's voFiles slots ride scene WAVs — vo-ms.ts is the ONE probe).
// THIS module adds the semantic layer between the words and the motion:
//
//   - SENTENCE TIMING: the scene's narration split into sentences, each
//     allocated a proportional slice of the scene clock (word-count law,
//     the house WORDS_PER_SEC estimate) — so elements can schedule ON a
//     phrase, not just at scene-relative offsets.
//   - PHRASE CUES: sentence boundaries become scene events (kind "cue")
//     the QC battery and the audio assembly read — the S131 event
//     channel is the carrier, this module is the author.
//   - FIXTURE SYNC VERIFICATION: the honest, provider-free acceptance —
//     a local WAV fixture of KNOWN duration rides a scene (scene-<n> id
//     law), the measured clock (vo-ms.ts / wavDurationSec) is asserted
//     against the scene clock with the reading pause (the +350ms house
//     pad). Real narration acceptance is reported SEPARATELY (the sprint
//     honesty law: no provider in the sandbox — nothing is fabricated).
//
// PURE — no fs, no network, no clock. The fixture builder itself is the
// caller's script (it shells ffmpeg; this module consumes the bytes).
import { estimateNarrationMs, WORDS_PER_SEC } from "../render-kernel/text";
import type { GraphicsScene } from "./types";

/** The sentences of one narration (deterministic split on terminal
 *  punctuation; the final fragment rides even without punctuation). */
export function narrationSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [text.trim()];
}

export interface PhraseWindow {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
  words: number;
}

/** The phrase windows across the scene clock: each sentence's share is
 *  its word-count fraction of the narration's word total, mapped onto
 *  the scene's DELIVERED narration span (explicit durationMs when set —
 *  the timing law — else the house estimate). Deterministic. */
export function phraseWindows(scene: Pick<GraphicsScene, "narration" | "durationMs">): PhraseWindow[] {
  const sentences = narrationSentences(scene.narration);
  const wordCounts = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const totalWords = wordCounts.reduce((s, w) => s + w, 0);
  const narrationMs = scene.durationMs !== undefined && scene.durationMs > 0
    ? scene.durationMs
    : estimateNarrationMs(scene.narration);
  let cursor = 0;
  return sentences.map((text, index) => {
    const words = wordCounts[index] ?? 0;
    const share = totalWords > 0 ? (words / totalWords) * narrationMs : narrationMs / sentences.length;
    const startMs = Math.round(cursor);
    const endMs = Math.round(cursor + share);
    cursor += share;
    return { index, text, startMs, endMs, words };
  });
}

/** The scene cue events for the phrase boundaries (kind "cue", the S131
 *  carrier; labels ≤ eventLabelMax are the builder's choice). Elements
 *  schedule through phraseWindows; the events give the QC + audio
 *  assembly the SAME facts. */
export function phraseCueEvents(scene: Pick<GraphicsScene, "narration" | "durationMs">): { tMs: number; kind: "cue"; label: string }[] {
  return phraseWindows(scene)
    .slice(1) // the first phrase starts at 0 — no cue needed
    .map((w) => ({ tMs: w.startMs, kind: "cue" as const, label: w.text.slice(0, 64) }));
}

/** The reading-pause law (the house pad the measured clock applies):
 *  an explicit scene clock must carry the narration PLUS the pause. */
export const NARRATION_READING_PAD_MS = 350;

/** Assert the scene clock honors the measured narration (the fixture
 *  verification): scene.durationMs (or the estimate) ≥ narrationMs + pad
 *  when narration is present. Returns the numbers for the receipt.
 *  Pure. */
export function verifySceneClock(scene: Pick<GraphicsScene, "narration" | "durationMs">, measuredNarrationMs?: number): {
  narrationMs: number;
  sceneMs: number;
  pad: number;
  pass: boolean;
} {
  const narrationMs = measuredNarrationMs !== undefined && measuredNarrationMs > 0
    ? measuredNarrationMs
    : estimateNarrationMs(scene.narration);
  const sceneMs = scene.durationMs !== undefined && scene.durationMs > 0
    ? scene.durationMs
    : estimateNarrationMs(scene.narration) + NARRATION_READING_PAD_MS;
  const required = narrationMs + NARRATION_READING_PAD_MS;
  return {
    narrationMs,
    sceneMs,
    pad: NARRATION_READING_PAD_MS,
    pass: scene.narration.trim() === "" ? true : sceneMs >= required,
  };
}

/** The words-per-second estimate the house clock uses — re-exported so
 *  the battery pins the SAME constant (one clock model, no re-derivation). */
export const NARRATION_WORDS_PER_SEC = WORDS_PER_SEC;
