// render-kernel/text.ts — THE NEUTRAL TEXT/TIMING PRIMITIVES KERNEL (Slice A).
//
// These helpers were the deepest dependency inversion in the repo: every
// non-whiteboard lane (graphics, characters, advertisement, podcast, the
// documentary planner) imported its sentence tokenizer, its sentence
// classifier and its narration estimator FROM the whiteboard package
// (whiteboard/beat-plan.ts, whiteboard/timing.ts). They are lane-neutral
// text laws — the kernel owns them now; the whiteboard modules re-export
// for byte-identical internal behavior. Moved VERBATIM; the batteries that
// pin these functions' outputs (K1 rig-director pins, S147 rhetorical
// layer, the documentary discipline battery) keep their bytes.
//
// PURE: string in, deterministic value out. No lane imports, no fs, no DB.

// ---------- the sentence tokenizer (whiteboard/beat-plan law) ----------

/** Split narration into sentences: terminate on . ! ? (keeping the
 * punctuation — and any trailing quotes/brackets — attached), collapse
 * whitespace, drop empties. Text without terminal punctuation is ONE
 * sentence. Deterministic. */
export function splitSentences(narration: string): string[] {
  const text = narration.replace(/\s+/g, " ").trim();
  if (!text) return [];
  const parts = text.split(/(?<=[.!?]["')\]]*)\s+/);
  const out = parts.map((s) => s.trim()).filter(Boolean);
  return out.length > 0 ? out : [text];
}

/** The narration tokenizer — the ANCHOR INDEX SPACE's law: the W4 voice
 * anchors (whiteboard/voice-anchors.ts) index words in exactly this
 * tokenization, so the beat windows' per-sentence slices line up with the
 * anchor list. The K1 rig director tokenizes gestures with the SAME
 * function — one tokenizer, every consumer. */
export function words(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);
}

// ---------- the sentence-purpose classifier (the cue rules) ----------

export type BeatPurpose = "setup" | "subject" | "action" | "support" | "emphasis";

/** Sentence-purpose cues, checked in order (emphasis wins over everything:
 * an exclamation or a stakes phrase owns its sentence). Index 0 defaults
 * to setup when nothing stronger fires — the opener IS the setup.
 * Exported so the whiteboard rhetorical layer (beat-plan.ts's
 * classifyRhetorical) reuses the SAME cue family instead of a copy. */
export const EMPHASIS_RE = /[!]|\b(key|crucial|critical|most important|remember|the trick|the whole point|never forget)\b/i;
export const SETUP_RE = /\b(imagine|picture|let's|lets|consider|suppose|first(ly)?|to start|to begin|welcome|what (if|is|are|do|does|did)|how (do|does|did)|why (do|does|did))\b/i;
export const SUBJECT_RE = /\b(is|are|means|refers?|called|known as|defined as|represents|stands for)\b/i;
export const ACTION_RE = /\b(then|next|after|now|push(es|ed)?|flows?|moves?|sends?|draws?|writes?|adds?|takes?|turns?|becomes?|starts?|begins?|runs?|grows?|rises?|falls?|beats?|pumps?|launch(es|ed)?)\b/i;

/** The structural sentence classifier — S125 (K1): the rig director
 * consumes the SAME classifier for its gesture beats ("one classifier, two
 * consumers" — roadmap §6). Cue rules and precedence UNCHANGED. */
export function classifySentence(sentence: string, index: number): BeatPurpose {
  if (EMPHASIS_RE.test(sentence)) return "emphasis";
  if (SETUP_RE.test(sentence)) return "setup";
  if (SUBJECT_RE.test(sentence)) return "subject";
  if (ACTION_RE.test(sentence)) return "action";
  if (index === 0) return "setup";
  return "support";
}

// ---------- the narration estimator (whiteboard/timing law) ----------

/** ~2.6 words/sec — the whiteboard lane's draw-window narration law. The
 * graphics, advertisement and podcast lanes ride the SAME estimator (they
 * imported it from whiteboard/timing.ts); the PLANNER-level estimator
 * (planners/index.ts's sceneShell law, 380 ms/word) is a DIFFERENT,
 * documented law and stays where it is. */
export const WORDS_PER_SEC = 2.6;

/** Estimated scene duration from narration (ms), clamped 4–30 s. */
export function estimateNarrationMs(text: string): number {
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round(Math.max(4000, Math.min(30_000, (wordCount / WORDS_PER_SEC) * 1000)));
}

// ---------- the word-anchor index space (whiteboard/timing types) ----------

/** One word's spoken span. `index` is the word's position in the scene's
 *  narration (0-based, the SAME tokenization words() uses) — the captions
 *  lane's contract. Moved (Slice A): the character lane's rig director and
 *  rig frame were importing it FROM the whiteboard package. */
export interface WordAnchor {
  index: number;
  startMs: number;
  endMs: number;
}

export interface WordAnchors {
  byWord: WordAnchor[];
}
