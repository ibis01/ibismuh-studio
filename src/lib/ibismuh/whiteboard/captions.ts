// captions.ts (whiteboard) — E-contract: the CAPTION lane derived from the
// CANONICAL timeline (the milestone plan's §E).
//
// The law: captions are DERIVED from the same clock the engine renders —
// the beat plan's sentence windows (the exact slices the drawing beats
// ride, voiced scenes riding their measured word anchors) — never from a
// separate guessed clock. The scene-level SRT ladder
// (captions-publish.ts) stays the honest floor; THIS module is the
// sentence-level upgrade the plan asks for, plus the validation the
// delivery standard requires (monotonic starts, positive intervals, media
// bounds, coverage, drift, occlusion).
//
// PURE + deterministic: same project + clocks → same cues, same SRT, same
// verdicts. No DOM, no db, no wall clock.

import { sentenceWindows, splitSentences } from "./beat-plan";
import type { WhiteboardScene } from "./storyboard";
import type { WordAnchors } from "./timing";

/** One sentence-level caption cue on the DELIVERED (absolute) clock. */
export interface WhiteboardCaptionCue {
  /** Stable id: `cap-<sceneId>-<beatId>` (the beat ids are the sentence
   *  ladder's stable ids — `beat-<n>`). */
  id: string;
  sceneId: string;
  text: string;
  startSec: number;
  durationSec: number;
}

/** The per-scene relative cue the renderer stitches onto the delivered
 *  clock (scene-local ms). */
export interface RelativeCaptionCue {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
}

/** The floor for any cue (a cue shorter than this is unreadable). */
export const CAPTION_MIN_CUE_MS = 400;
/** The cue-vs-window drift tolerance (the plan's §E drift screen). */
export const CAPTION_DRIFT_TOL_SEC = 0.75;

/** The scene's sentence-level caption cues, derived from the CANONICAL
 *  sentence-window law (the SAME derivation the drawing beats ride — one
 *  timeline; voiced scenes ride their measured word anchors, anchorless
 *  scenes the word-proportional slices). Scene-local ms, clamped to the
 *  scene clock, every sentence captioned (the caption ladder covers the
 *  narration's SENTENCES, not only the beats that carry placements). */
export function captionCuesForScene(
  scene: WhiteboardScene,
  clockMs: number,
  anchors?: WordAnchors
): RelativeCaptionCue[] {
  if (!(clockMs > 0)) return [];
  const ladder = sentenceWindows(scene.narration, clockMs, anchors);
  const texts = splitSentences(scene.narration);
  return ladder.windows.map((w, i) => ({
    id: `cap-${scene.id}-sentence-${i + 1}`,
    text: texts[i] ?? "",
    startMs: Math.max(0, Math.round(w.startMs)),
    endMs: Math.min(Math.round(clockMs), Math.max(Math.round(w.endMs), Math.round(w.startMs) + CAPTION_MIN_CUE_MS)),
  }));
}

/** The overlap-yield law (the QC captions law, one implementation): an
 *  earlier cue ALWAYS yields to the next start (a too-short cue is
 *  cosmetic; an overlap double-renders text). Returns NEW cues of the
 *  SAME shape (text and ids ride untouched). */
export function yieldOverlaps<T extends { startSec: number; durationSec: number }>(
  cues: readonly T[]
): T[] {
  const out = cues.map((c) => ({ ...c }));
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1];
    if (!next) continue;
    const end = out[i].startSec + out[i].durationSec;
    if (next.startSec - 0.05 < end) {
      const fixed = Math.max(next.startSec - 0.05, out[i].startSec + 0.15);
      out[i].durationSec = Math.max(0.15, fixed - out[i].startSec);
    }
  }
  return out;
}

const srtTime = (sec: number): string => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(milli, 3)}`;
};

/** Build the numbered SRT from sentence cues (the same format the story
 *  lane publishes — never a forked format). Overlaps yield (the law). */
export function buildCueSrt(cues: WhiteboardCaptionCue[]): string {
  const yielded = yieldOverlaps(cues);
  return yielded
    .map((c, i) => `${i + 1}\n${srtTime(c.startSec)} --> ${srtTime(c.startSec + Math.max(0.15, c.durationSec))}\n${c.text}\n`)
    .join("\n");
}

/** Parse a WebVTT body into cues (seconds). Tolerant of cue identifiers
 *  and NOTE/STYLE blocks; returns [] on garbage (honest absence). */
export function parseVttCues(vtt: string): { startSec: number; endSec: number; text: string }[] {
  if (!vtt.trim().startsWith("WEBVTT")) return [];
  const blocks = vtt.replace(/\r\n/g, "\n").split(/\n\n+/);
  const cues: { startSec: number; endSec: number; text: string }[] = [];
  const toSec = (stamp: string): number | null => {
    const m = stamp.match(/^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})$/);
    if (!m) return null;
    return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000);
  };
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    if (lines[0].startsWith("NOTE") || lines[0].startsWith("STYLE") || lines[0].startsWith("WEBVTT")) continue;
    const tsLine = lines.find((l) => l.includes("-->"));
    if (!tsLine) continue;
    const [a, b] = tsLine.split("-->").map((s) => s.trim().split(" ")[0]);
    const startSec = toSec(a);
    const endSec = toSec(b);
    if (startSec === null || endSec === null) continue;
    const text = lines.filter((l) => l !== tsLine && !/^\d+$/.test(l.trim())).join("\n");
    cues.push({ startSec, endSec, text });
  }
  return cues;
}

export interface CaptionValidationReport {
  ok: boolean;
  /** Fail-closed violations (the plan's §E screens). */
  errors: string[];
  /** Honest observations that are not violations. */
  warnings: string[];
  stats: {
    count: number;
    /** The fraction of the expected windows' time the cues cover (null
     *  when no expectation was supplied). */
    coverage: number | null;
    /** The largest cue-vs-expected-window start drift, seconds (null
     *  when no expectation was supplied). */
    maxDriftSec: number | null;
    overlaps: number;
  };
}

/** The plan's §E caption validation — monotonic starts, positive
 *  intervals, media bounds, coverage, drift, occlusion (overlaps). Pure;
 *  fail-closed on violations, honest warnings on observations. */
export function validateCaptionCues(
  cues: WhiteboardCaptionCue[],
  opts: {
    /** The delivered media duration (seconds) — bounds screen. */
    durationSec?: number;
    /** The expected windows the cues must cover (the canonical windows —
     *  the scene-level ladder or the plan's own windows). */
    expectedWindows?: { startSec: number; durationSec: number }[];
  } = {}
): CaptionValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let overlaps = 0;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (!(c.durationSec > 0)) errors.push(`cue ${c.id}: non-positive interval (${c.durationSec}s)`);
    if (c.startSec < 0) errors.push(`cue ${c.id}: negative start (${c.startSec}s)`);
    if (opts.durationSec !== undefined && c.startSec + c.durationSec > opts.durationSec + 0.5) {
      errors.push(`cue ${c.id}: past the media bounds (${(c.startSec + c.durationSec).toFixed(2)}s > ${opts.durationSec.toFixed(2)}s)`);
    }
    if (i > 0 && c.startSec < cues[i - 1].startSec) {
      errors.push(`cue ${c.id}: starts before the previous cue (${c.startSec}s < ${cues[i - 1].startSec}s) — non-monotonic`);
    }
  }
  for (let i = 0; i < cues.length; i++) {
    for (let j = i + 1; j < cues.length; j++) {
      const a = cues[i];
      const b = cues[j];
      if (b.startSec >= a.startSec + a.durationSec) break; // sorted-ish scan
      if (b.startSec + b.durationSec > a.startSec && a.startSec + a.durationSec > b.startSec) {
        overlaps++;
      }
    }
  }
  if (overlaps > 0) errors.push(`${overlaps} overlapping cue pair(s) — captions must never double-render (occlusion)`);

  let coverage: number | null = null;
  let maxDriftSec: number | null = null;
  if (opts.expectedWindows && opts.expectedWindows.length > 0) {
    const total = opts.expectedWindows.reduce((a, w) => a + Math.max(0, w.durationSec), 0);
    let covered = 0;
    for (const w of opts.expectedWindows) {
      const wEnd = w.startSec + Math.max(0, w.durationSec);
      const span = Math.max(0, w.durationSec);
      if (span <= 0) continue;
      let hit = 0;
      for (const c of cues) {
        const cEnd = c.startSec + c.durationSec;
        const inter = Math.min(cEnd, wEnd) - Math.max(c.startSec, w.startSec);
        if (inter > 0) hit += inter;
      }
      covered += Math.min(span, hit);
      // Drift measures the cue that OWNS this window (an intersecting one);
      // an uncovered window is the coverage screen's finding, not a drift
      // violation (unspoken silence is honest board time).
      const owners = cues.filter((c) => c.startSec + c.durationSec > w.startSec && wEnd > c.startSec);
      if (owners.length > 0) {
        const nearest = owners.reduce((best, c) => Math.min(best, Math.abs(c.startSec - w.startSec)), Number.POSITIVE_INFINITY);
        if (Number.isFinite(nearest)) maxDriftSec = Math.max(maxDriftSec ?? 0, nearest);
      }
    }
    coverage = total > 0 ? Math.round((covered / total) * 1000) / 1000 : null;
    if (coverage !== null && coverage < 0.9) {
      warnings.push(`coverage ${(coverage * 100).toFixed(0)}% of the expected windows — the unspoken gaps are the board's own silence`);
    }
    if (maxDriftSec !== null && maxDriftSec > CAPTION_DRIFT_TOL_SEC) {
      errors.push(`cue drift ${(maxDriftSec).toFixed(2)}s exceeds the ${CAPTION_DRIFT_TOL_SEC}s tolerance from the canonical windows`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      count: cues.length,
      coverage,
      maxDriftSec: maxDriftSec === null ? null : Math.round(maxDriftSec * 1000) / 1000,
      overlaps,
    },
  };
}
