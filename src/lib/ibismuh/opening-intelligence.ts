// WB-P5 Phase 2 — Opening Intelligence (the LEAF): the deliberate opening
// plan, the cliché detector, and the shared opening law.
//
// From the master plan's workstream B: the script generator must become
// editorially intelligent about OPENINGS — not paragraphs from a topic, but
// a planned first impression (hook → context → stakes → promise →
// transition as EDITORIAL BUILDING BLOCKS, never a mandatory template).
//
// This module is a PURE LEAF (zero imports from the ibismuh graph) so the
// generators (ai.ts, story.ts) can inject the plan WITHOUT an import cycle
// (the review + candidates live in opening-review.ts, which may import the
// hook panel's scorer — the leaf must not).
//
// The architecture law (the Phase 0 map's conclusion): there is NO second
// script generator here. The plan is built deterministically (free, pure,
// re-derivable) BEFORE the body generation call and injected into the TWO
// existing generators. The anti-cliché law rides the classic validator as a
// RETRYABLE rejection — a banned default opener is a failed generation, not
// a shipped one.

// ---------------------------------------------------------------------------
// §B3 — the opening-strategy table. One row per editorial approach; the
// picker reads ONLY signals the platform actually carries (content policy,
// render mode, video format) plus an explicit creator override — the plan
// never invents an audience field the schema does not have.
// ---------------------------------------------------------------------------

/** The editorial building blocks (§B2) — which blocks a strategy emphasizes,
 *  in order. They are INSTRUCTIONS, not mandatory sentences. */
export type OpeningBlock =
  | "hook"
  | "context"
  | "stakes"
  | "promise"
  | "transition";

export interface OpeningStrategy {
  id: string;
  label: string;
  /** Why this strategy fits (the decision record's vocabulary). */
  why: string;
  /** The building blocks in emphasis order (§B2 — editorial, not template). */
  blocks: OpeningBlock[];
  /** The concrete instruction block injected into the generator prompts. */
  instructions: string;
}

export const OPENING_STRATEGIES: OpeningStrategy[] = [
  {
    id: "documentary",
    label: "Documentary",
    why: "a factual, film-like video earns a scene-setting opening that creates curiosity without sensationalizing",
    blocks: ["hook", "context", "stakes", "transition"],
    instructions:
      "Open with an intriguing scene or a grounded historical/factual question that the video will actually answer — a place, a date, a decision point. Establish context in one clause, then state why it matters now. No melodrama, no fabricated quotes; the curiosity must be honest and the question must be answered later in the script.",
  },
  {
    id: "educational",
    label: "Educational explainer",
    why: "a teaching video earns a relatable problem followed by a clear learning promise",
    blocks: ["hook", "stakes", "promise", "transition"],
    instructions:
      "Open with a relatable problem or a concrete misconception the viewer likely holds, make the cost of not understanding it explicit, then promise exactly what the viewer will be able to understand or do by the end. The promise must be fulfilled by the actual body sections.",
  },
  {
    id: "whiteboard",
    label: "Whiteboard explainer",
    why: "whiteboard visuals progressively unpack an idea, so the opening should hand the viewer the QUESTION the drawing answers",
    blocks: ["hook", "promise", "transition"],
    instructions:
      "Open with a striking concept, contrast or question the on-board drawing will progressively unpack — something a hand can literally draw its way through. Keep it short and concrete; the first visual must relate directly to the spoken hook, never a generic title card.",
  },
  {
    id: "story",
    label: "Storytelling",
    why: "a narrative video earns a compelling moment, conflict or situation before any exposition",
    blocks: ["hook", "context", "transition"],
    instructions:
      "Drop the viewer into a compelling moment — a conflict, a decision, a turn — with something concrete named in the first five words. Withhold exposition until the moment lands. The first scene continues that moment; do not summarize the story before telling it.",
  },
  {
    id: "advertisement",
    label: "Advertisement",
    why: "a promotional video earns the audience problem, the product's relevance, and a credible value proposition",
    blocks: ["hook", "stakes", "promise", "transition"],
    instructions:
      "Open on the audience's concrete problem (not the product), make its cost specific, then position the product as the credible answer with ONE verifiable value claim — no unverifiable superlatives, no invented statistics. The body must substantiate the claim.",
  },
  {
    id: "podcast",
    label: "Podcast / conversation",
    why: "a conversational format earns a natural spoken opening and a clear discussion premise",
    blocks: ["hook", "context", "promise"],
    instructions:
      "Open conversationally — the way a host would actually speak — and set the discussion premise in two sentences: what this conversation is about and why now. Contractions are fine; formality is not. No scripted-sounding announce voice.",
  },
  {
    id: "islamic-history",
    label: "Islamic history",
    why: "historically grounded religious content earns an opening that creates curiosity WITHOUT sensationalizing sacred events or people",
    blocks: ["hook", "context", "stakes", "transition"],
    instructions:
      "Open with a historically grounded detail — a place, a date, a documented decision or moment — that creates honest curiosity about the events to come. Never sensationalize religious events, never dramatize sacred figures for shock, never fabricate quotes or attributions. Verified information only; speculation must be visibly framed as such.",
  },
  {
    id: "presentation",
    label: "Presentation / keynote",
    why: "a talk-format video earns a strong thesis, audience relevance and a memorable framing",
    blocks: ["hook", "stakes", "promise", "transition"],
    instructions:
      "Open with the thesis stated memorably — one sentence the viewer could repeat — then make its relevance to this audience explicit. The framing device (a number, a contrast, a named moment) must recur in the body's conclusion.",
  },
  {
    id: "social",
    label: "Social video",
    why: "a short-form video earns a concise hook and an immediate payoff — the scroll does not wait",
    blocks: ["hook", "promise"],
    instructions:
      "Open with the single most concrete, most surprising element in the first five words, and deliver (or promise in one clause) the payoff immediately. Under one sentence of setup. Nothing that sounds like an intro.",
  },
  {
    id: "generic",
    label: "General explainer",
    why: "unknown format — the neutral, tone-aware explainer opening is the honest default",
    blocks: ["hook", "stakes", "promise", "transition"],
    instructions:
      "Open with a concrete, specific element of the topic (a fact, a number, a named moment, a question the body answers) and state what the viewer will gain. Match the requested tone. Avoid every banned default opener.",
  },
];

/** The platform signals the picker reads. Deliberately no audience/platform
 *  field — the schema does not carry one and the plan must not invent it.
 *  Nullable to match the Video row's columns (the callers pass them raw). */
export interface OpeningPlanInput {
  topic: string;
  /** The video row's format ("script" = classic narration, "story" = scenes). */
  format?: string | null;
  /** The video row's render mode ("whiteboard" pins the whiteboard strategy). */
  renderMode?: string | null;
  /** The content policy — "islamic-history" pins its strategy (B3's row). */
  contentPolicy?: string | null;
  tone?: string | null;
  /** The creator's explicit strategy override (the opening editor's picker). */
  strategyOverride?: string | null;
}

export interface OpeningPlan {
  strategy: OpeningStrategy;
  /** The deterministic pick record: which signal fired (the provenance). */
  pickedBy: string;
}

/** The fail-closed table read: a missing id is a pinned-table bug, thrown
 *  loudly — never a silent undefined strategy (the house bans non-null
 *  assertions; the battery pins every id, so this can only fire on drift). */
function strategyOrThrow(id: string): OpeningStrategy {
  const s = OPENING_STRATEGIES.find((x) => x.id === id);
  if (!s) throw new Error(`opening strategy "${id}" is missing from the table (the battery pins every id)`);
  return s;
}

/** The pure strategy pick — first-hit-wins over the signals the platform
 *  actually carries, with the creator override senior to everything. */
export function planOpeningStrategy(input: OpeningPlanInput): OpeningPlan {
  if (input.strategyOverride) {
    const s = OPENING_STRATEGIES.find((x) => x.id === input.strategyOverride);
    if (s) return { strategy: s, pickedBy: "creator override" };
  }
  if (input.contentPolicy === "islamic-history") {
    return {
      strategy: strategyOrThrow("islamic-history"),
      pickedBy: "content policy islamic-history",
    };
  }
  if (input.renderMode === "whiteboard") {
    return {
      strategy: strategyOrThrow("whiteboard"),
      pickedBy: "render mode whiteboard",
    };
  }
  if (input.format === "story") {
    return { strategy: strategyOrThrow("story"), pickedBy: "scene-based format" };
  }
  if (input.format === "script") {
    return {
      strategy: strategyOrThrow("educational"),
      pickedBy: "classic narration format",
    };
  }
  return {
    strategy: strategyOrThrow("generic"),
    pickedBy: "unknown format — the honest fallback",
  };
}

// ---------------------------------------------------------------------------
// §B4 — the cliché detector. The master plan's named defaults plus their
// closest variants. Detection is deterministic; a hit rides the classic
// validator as a RETRYABLE rejection and the review as a needs-work reason.
// ---------------------------------------------------------------------------

export interface OpeningCliche {
  label: string;
  match: string;
}

/** The banned-default openers (§B4's list + the closest mechanical
 *  variants). Case-insensitive, punctuation-tolerant. */
const OPENING_CLICHE_PATTERNS: { label: string; re: RegExp }[] = [
  { label: "have-you-ever-wondered", re: /have you ever (?:wondered|asked)/i },
  { label: "in-todays-video", re: /in today'?s (?:video|episode)/i },
  { label: "welcome-back", re: /welcome (?:back|to (?:another|my|the) (?:video|channel|episode))/i },
  { label: "in-this-video", re: /in this (?:video|episode)[, ]*(?:we(?:'| a)?re? (?:going to|gonna)|i(?:'| wi)?ll)/i },
  { label: "today-we-discuss", re: /today,? (?:we(?:'| wi)?ll|we are|we're) (?:be )?(?:discuss|talk|explor|cover|dive)/i },
  { label: "since-the-dawn", re: /since the dawn of (?:time|history)/i },
  { label: "throughout-history", re: /throughout (?:human )?history,? (?:humans|people|we|societies)/i },
  { label: "in-a-world", re: /in a world where/i },
];

/** The pure cliché detector — every hit carries its label (the evidence). */
export function detectOpeningCliches(text: string): OpeningCliche[] {
  const found: OpeningCliche[] = [];
  for (const p of OPENING_CLICHE_PATTERNS) {
    const m = p.re.exec(text);
    if (m) found.push({ label: p.label, match: m[0] });
  }
  return found;
}

// ---------------------------------------------------------------------------
// §B1 — the plan injection. The blocks the two generators receive BEFORE
// the body is written (the deliberate plan; zero extra LLM cost).
// ---------------------------------------------------------------------------

/** The shared anti-cliché + building-blocks law for the generator system
 *  prompts (one text, injected verbatim in both generators — one law, one
 *  wording, pinned by the battery). */
export const OPENING_SYSTEM_RULES = `OPENING LAW (the first impression is planned, never defaulted):
- Build the opening from these editorial blocks IN THE ORDER THE STRATEGY GIVES: hook (a reason to pay attention — intriguing question, verifiable surprising fact, unexpected contradiction, short dramatic scenario, relatable problem, strong statement, unresolved mystery, immediate demonstration, or a human moment), context (what this video is about, in one clause), stakes or relevance (why it matters to THIS viewer), promise (what the viewer will understand, discover or experience), transition (the first body section must follow naturally).
- These are building blocks, NOT a mandatory five-sentence template. Use the blocks the strategy emphasizes; never pad.
- BANNED default openers (a script that opens with one is a FAILED response): "Have you ever wondered...", "In today's video...", "Welcome back to another video...", "In this video, we are going to...", "Today, we will be discussing..." — and every close variant.
- The opening must be specific to THIS topic, supported by the evidence available, and its promise must be fulfilled by the actual body. Never sacrifice factual accuracy for drama; speculation must be visibly framed as speculation.`;

/** The per-video plan block injected into the user prompt (the strategy's
 *  own instructions + the blocks it emphasizes). */
export function openingPromptBlock(plan: OpeningPlan): string {
  return [
    `OPENING PLAN (deliberate, decided before this script is written):`,
    `Strategy: ${plan.strategy.label} — ${plan.strategy.why}`,
    `Blocks in emphasis order: ${plan.strategy.blocks.join(" → ")}`,
    plan.strategy.instructions,
  ].join("\n");
}
