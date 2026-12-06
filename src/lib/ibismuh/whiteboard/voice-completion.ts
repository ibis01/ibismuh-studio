// WB-M5 (master plan Phase 5, workstream A4 deep) — the VOICE-AWARE
// COMPLETION REPORT. Pure: reads the EFFECTIVE schedule (the same events
// the preview applies and the render runs — the one-source law) plus the
// narration budget and the scene clock, and reports the honest numbers
// INDEPENDENTLY:
//
//   1. progressiveShare    — work-weighted ink finished by the narration
//                            budget's end (what the voice covers).
//   2. allInkCompletes     — completion against the SCENE CLOCK. THE LAW:
//                            the share and the completion are DIFFERENT
//                            denominators (budget vs clock) — a 100 %
//                            progressive share is NOT proof every stroke
//                            finished, and nothing here may present it as
//                            one.
//   3-4. completedStrokes / incompleteStrokes — the cut math: strokes the
//                            render truncates mid-draw (an authored clock
//                            below the ink floor).
//   5. postNarrationTailMs — the silent visual tail after the narration
//                            ends.
//
// The weights ride the scheduler's OWN pacing — each event's durationMs,
// the fill law's emitted work — never a second cost model (the
// one-implementation discipline estimateSceneInkWindowMs set: zero
// duplicated cost arithmetic). Pure + deterministic: same inputs, same
// report, byte-for-byte.

import type { AnimationEvent } from "./storyboard";

/** The voice-aware verdict: the ink fits inside the narration ("fits"),
 *  completes on film but lands after the narration ends ("tail" — the
 *  silent extension, visible and countable), or gets cut mid-stroke by an
 *  authored clock below the ink floor ("cut"). */
export type VoiceVerdict = "fits" | "tail" | "cut";

export interface VoiceCompletionReport {
  /** The narration budget the share is measured against (ms). */
  budgetMs: number;
  /** The effective scene clock the completion is measured against (ms). */
  clockMs: number;
  /** Ink work events counted (draw_path + write_text ONLY — fades and
   *  moves are not pen work). */
  inkCount: number;
  /** Work-weighted share of ink FINISHED by the budget's end, in [0,1]. */
  progressiveShare: number;
  /** Ink events ending at or before the scene clock (complete on film). */
  completedStrokes: number;
  /** Ink events ending AFTER the scene clock (cut mid-stroke at render). */
  incompleteStrokes: number;
  /** Work-weighted completion against the SCENE clock, in [0,1]. */
  cutShare: number;
  /** THE COMPLETION LAW: every stroke finishes before the scene cut.
   *  Independent of progressiveShare by construction. */
  allInkCompletes: boolean;
  /** Silent visual tail after the narration ends (ms; 0 = none). */
  postNarrationTailMs: number;
  verdict: VoiceVerdict;
}

/** Build the voice-aware completion report. Returns null when the schedule
 *  carries NO ink work (an honest absence — there is nothing to report,
 *  not a zeroed report that would fabricate numbers). `events` is the
 *  EFFECTIVE schedule (authored verbatim + the fill law's derived work —
 *  the same array the preview applies); `budgetMs` is the narration budget
 *  (the VO-measured duration when one exists, else the house estimate);
 *  `clockMs` is the effective scene clock. Pure. */
export function voiceCompletionReport(args: {
  events: readonly AnimationEvent[];
  budgetMs: number;
  clockMs: number;
}): VoiceCompletionReport | null {
  const { events, clockMs } = args;
  const budgetMs = Math.round(args.budgetMs);
  const ink = events.filter((e) => e.type === "draw_path" || e.type === "write_text");
  if (ink.length === 0) return null;
  let total = 0;
  let byBudget = 0;
  let byClock = 0;
  let completed = 0;
  let incomplete = 0;
  let lastEnd = 0;
  for (const e of ink) {
    const dur = Math.max(0, Math.round(e.durationMs));
    const end = Math.round(e.startMs) + dur;
    total += dur;
    if (end <= budgetMs) byBudget += dur;
    if (end <= Math.round(clockMs)) {
      byClock += dur;
      completed += 1;
    } else {
      incomplete += 1;
    }
    if (end > lastEnd) lastEnd = end;
  }
  if (!(total > 0)) return null;
  const round3 = (x: number) => Math.round(x * 1000) / 1000;
  const tail = Math.max(0, lastEnd - budgetMs);
  const verdict: VoiceVerdict = incomplete > 0 ? "cut" : tail > 0 ? "tail" : "fits";
  return {
    budgetMs,
    clockMs: Math.round(clockMs),
    inkCount: ink.length,
    progressiveShare: round3(byBudget / total),
    completedStrokes: completed,
    incompleteStrokes: incomplete,
    cutShare: round3(byClock / total),
    allInkCompletes: incomplete === 0,
    postNarrationTailMs: tail,
    verdict,
  };
}
