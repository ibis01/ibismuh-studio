// WB-P5 Phase 2 — Opening Intelligence (the review + candidates half).
//
// The structured editorial checklist (§B4) as a DETERMINISTIC verdict, and
// the opening editor's candidate panel (§B5) riding the hook-panel seam's
// honesty doctrine: every score is `heuristic: true`, the panel PROPOSES,
// nothing auto-edits — applying a candidate is the user's click through the
// EXISTING save routes (the scenes PATCH / the script draft autosave), never
// a second commit path.
//
// Split from opening-intelligence.ts (the pure leaf) so ai.ts can inject the
// plan without an import cycle: this module may import hook-score (which
// imports ai.ts); the leaf may not.

import { aiCall } from "./budget";
import { llmChat } from "./llm";
import { parseJsonLoose } from "./ai";
import { scoreHookHeuristic, verifyTitlePromise } from "./hook-score";
import {
  detectOpeningCliches,
  OPENING_STRATEGIES,
  OPENING_SYSTEM_RULES,
  type OpeningCliche,
  type OpeningPlan,
} from "./opening-intelligence";

// ---------------------------------------------------------------------------
// §B4 — the structured opening review: the editorial checklist as a
// deterministic verdict.
// ---------------------------------------------------------------------------

export interface OpeningReview {
  /** The opening's first sentence, scored by the hook panel's own anchor
   *  (one scorer, reused — never a second quality model). */
  hookScore: ReturnType<typeof scoreHookHeuristic>;
  /** Deterministic cliché hits (empty = clean). */
  cliches: OpeningCliche[];
  /** The title-promise check (null when no title was supplied). */
  titlePromise: ReturnType<typeof verifyTitlePromise> | null;
  /** Sentences that strain spoken delivery (word count per sentence). */
  longSentences: { text: string; words: number }[];
  /** Word count vs the target duration's budget. */
  durationFit: { words: number; target: number; fit: boolean; note: string } | null;
  /** "strong" | "needs-work" | "weak" — with the reasons that earned it. */
  verdict: "strong" | "needs-work" | "weak";
  reasons: string[];
  heuristic: true;
}

/** Spoken-delivery ceiling: past ~34 words a single sentence is a breath
 *  hazard for TTS and captions. */
const SPOKEN_SENTENCE_WORD_CEILING = 34;

/** The pure review. `targetWords` optional — absent skips the fit check. */
export function reviewOpening(
  opening: string,
  opts: { title?: string | null; targetWords?: number | null } = {}
): OpeningReview {
  const text = opening.trim();
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  const hookScore = scoreHookHeuristic(firstSentence);
  const cliches = detectOpeningCliches(text);
  const titlePromise = opts.title ? verifyTitlePromise(opts.title, text) : null;

  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  const longSentences = sentences
    .map((s) => ({ text: s.trim(), words: s.trim().split(/\s+/).filter(Boolean).length }))
    .filter((s) => s.words > SPOKEN_SENTENCE_WORD_CEILING);

  const words = text.split(/\s+/).filter(Boolean).length;
  let durationFit: OpeningReview["durationFit"] = null;
  if (opts.targetWords && opts.targetWords > 0) {
    // The opening is 1-3 sentences of the whole script — a band around ~12%
    // of the target (never under 20 words) is the editorial norm enforced
    // here, at half/double tolerance (the blocks may compress or breathe).
    const ideal = Math.max(20, Math.round(opts.targetWords * 0.12));
    const fit = words >= ideal * 0.5 && words <= ideal * 2;
    durationFit = {
      words,
      target: ideal,
      fit,
      note: fit
        ? `${words} words sits inside the opening budget (~${ideal} for a ${opts.targetWords}-word script)`
        : words < ideal * 0.5
          ? `${words} words is thin for the opening budget (~${ideal}) — the stakes/promise blocks are likely missing`
          : `${words} words is heavy for the opening budget (~${ideal}) — the intro is eating the body`,
    };
  }

  const reasons: string[] = [];
  let penalty = 0;
  if (cliches.length > 0) {
    penalty += 2;
    reasons.push(`clichéd default opener: ${cliches.map((c) => c.label).join(", ")}`);
  }
  if (titlePromise && !titlePromise.delivers && titlePromise.missing.length > 0) {
    penalty += 1;
    reasons.push(`the title's terms never appear in the opening: ${titlePromise.missing.join(", ")}`);
  }
  if (hookScore.total < 35) {
    penalty += 1;
    reasons.push(`a weak first sentence (hook score ${hookScore.total}/100 — ${hookScore.notes.join("; ")})`);
  }
  if (longSentences.length > 0) {
    penalty += 1;
    reasons.push(
      `${longSentences.length} sentence${longSentences.length === 1 ? "" : "s"} strain spoken delivery (> ${SPOKEN_SENTENCE_WORD_CEILING} words)`
    );
  }
  if (durationFit && !durationFit.fit) {
    penalty += 1;
    reasons.push(durationFit.note);
  }
  if (reasons.length === 0)
    reasons.push("passes the editorial checklist — specific, cliché-free, promise-bearing, speakable");

  const verdict = penalty === 0 ? "strong" : penalty <= 2 ? "needs-work" : "weak";
  return { hookScore, cliches, titlePromise, longSentences, durationFit, verdict, reasons, heuristic: true };
}

/** The standing opening of a video, by mode: scene 1's narration (story) or
 *  the first paragraph (classic). One extraction — the review, the route and
 *  the UI all read the SAME text (no second opener detector). */
export function extractOpening(video: { format: string; script: string | null; scenes: string | null }): {
  opening: string;
  mode: "story" | "classic";
  sceneId?: string;
} {
  if (video.format === "story") {
    // parseScenes would import story.ts (heavy); the scenes JSON's first
    // narration reads structurally — an array of objects with narration.
    try {
      const arr = JSON.parse(video.scenes ?? "[]") as { narration?: string; id?: string }[];
      const first = Array.isArray(arr) ? arr[0] : null;
      return {
        opening: String(first?.narration ?? "").trim(),
        mode: "story",
        sceneId: first?.id,
      };
    } catch {
      return { opening: "", mode: "story" };
    }
  }
  const firstParagraph = (video.script ?? "").split(/\n\s*\n/).filter((p) => p.trim())[0] ?? "";
  return { opening: firstParagraph.trim(), mode: "classic" };
}

// ---------------------------------------------------------------------------
// §B5 — the opening candidates (the editor's alternatives). One metered
// LLM round-trip; every candidate is a FULL opening labeled by the strategy
// it deliberately uses (editorial distinction, not rewording), reviewed by
// the deterministic checklist, cliché-filtered with the drops counted.
// ---------------------------------------------------------------------------

export interface OpeningCandidate {
  text: string;
  /** The strategy the candidate deliberately uses (editorial distinction,
   *  not rewording). */
  strategy: string;
  /** Why this candidate is editorially DIFFERENT (the model's own record). */
  whyDistinct: string;
  review: OpeningReview;
  panelScore: number;
}

export interface OpeningCandidatePanel {
  candidates: OpeningCandidate[];
  plan: OpeningPlan;
  /** How many model candidates were dropped by the cliché filter. */
  droppedCliches: number;
  heuristic: true;
}

const OPENING_CANDIDATES_PROMPT = `${OPENING_SYSTEM_RULES}

You write COMPLETE video openings (2-4 spoken sentences: the hook plus the strategy's blocks plus the transition into the first body section). You are given the video's topic, format signals, tone, and the strategy each candidate must use. Generate candidates from DIFFERENT strategies so each is editorially distinct — not rewordings of one idea. Output STRICT JSON:

{
  "openings": [
    { "strategy": "<strategy id>", "whyDistinct": "<=140 chars: what this opening does differently", "text": "<the full opening, 2-4 spoken sentences>" }
  ]
}

Rules: 5 candidates, no two from the same strategy, every candidate obeys the OPENING LAW. Never wrap in markdown fences. Never add commentary.`;

function clampOpeningText(s: string): string {
  return s.replace(/\s+/g, " ").trim().slice(0, 1200);
}

/** Generate + review N opening candidates. The deterministic review anchors
 *  every candidate (the hook heuristic 60% + the verdict 40%: strong = full
 *  marks, needs-work = half, weak = none). No separate LLM judge — the
 *  review IS the deterministic judge (the hook panel's judge remains the
 *  quick hook-line flow). A gateway failure throws; the route degrades
 *  honestly with the standing review attached. */
export async function generateOpeningCandidates(opts: {
  topic: string;
  plan: OpeningPlan;
  tone?: string;
  niche?: string;
  title?: string | null;
  targetWords?: number | null;
  scriptExcerpt?: string;
  candidates?: number;
}): Promise<OpeningCandidatePanel> {
  const want = Math.max(2, Math.min(8, opts.candidates ?? 5));
  const strategyIds = OPENING_STRATEGIES.filter((s) => s.id !== "generic")
    .map((s) => s.id)
    .join(", ");
  const userPrompt = [
    `Topic: ${opts.topic}`,
    opts.niche ? `Niche: ${opts.niche}` : null,
    opts.tone ? `Tone: ${opts.tone}` : null,
    opts.title ? `Video title: ${opts.title}` : null,
    opts.targetWords
      ? `Target script length: about ${opts.targetWords} words (the opening should be ~12% of that)`
      : null,
    opts.scriptExcerpt
      ? `Body excerpt (the opening must lead INTO this):\n${opts.scriptExcerpt.slice(0, 1200)}`
      : null,
    `The video's planned strategy is "${opts.plan.strategy.label}" (${opts.plan.pickedBy}); write ONE candidate on it, and the others from different strategies across: ${strategyIds}.`,
    `Generate ${want} candidate openings.`,
    "Output the STRICT JSON now.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const completion = await aiCall("llm", "opening candidates generation", () =>
    llmChat({
      messages: [
        { role: "system", content: OPENING_CANDIDATES_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.8,
    })
  );
  const text = completion.choices?.[0]?.message?.content ?? "";
  const parsed = parseJsonLoose(text);
  const raw = Array.isArray(parsed.openings) ? parsed.openings : [];

  const seen = new Set<string>();
  const candidates: OpeningCandidate[] = [];
  let droppedCliches = 0;
  for (const o of raw) {
    const row = o as Record<string, unknown>;
    const t = clampOpeningText(String(row?.text ?? ""));
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    // The cliché filter: a banned default opener never reaches the editor.
    const review = reviewOpening(t, {
      title: opts.title ?? undefined,
      targetWords: opts.targetWords ?? undefined,
    });
    if (review.cliches.length > 0) {
      droppedCliches++;
      continue;
    }
    candidates.push({
      text: t,
      strategy: String(row?.strategy ?? "generic").slice(0, 40),
      whyDistinct: String(row?.whyDistinct ?? "").slice(0, 160),
      review,
      panelScore: 0,
    });
    if (candidates.length >= want) break;
  }
  if (candidates.length === 0)
    throw new Error("The model returned no usable opening candidates — try again");

  for (const c of candidates) {
    const reviewBonus = c.review.verdict === "strong" ? 100 : c.review.verdict === "needs-work" ? 50 : 0;
    c.panelScore = Math.round(c.review.hookScore.total * 0.6 + reviewBonus * 0.4);
  }
  candidates.sort((a, b) => b.panelScore - a.panelScore);
  return { candidates, plan: opts.plan, droppedCliches, heuristic: true };
}
