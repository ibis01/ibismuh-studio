// workflow-fallback.ts — the deterministic, ZERO-AI narrative draft for the
// Whiteboard workflow's script stage (M1 slice).
//
// THE HONESTY LAW: this builder exists so the vertical slice works with no AI
// provider configured. Its output is a DECLARED deterministic draft — the
// workflow records it with fallbackUsed=true and a plain-language note, and
// the UI labels it "deterministic draft" everywhere. It is never presented as
// provider-backed quality, and it never overwrites an existing script.
//
// Determinism contract: same brief → byte-identical script and scenes. No
// clock, no randomness, no network.

export interface WbBriefInput {
  /** The subject — mirrors Video.topic. Required. */
  subject: string;
  audience?: string | null;
  objective?: string | null;
  difficulty?: string | null;
  tone?: string | null;
}

export interface FallbackScene {
  index: number;
  title: string;
  narration: string;
  visual: string;
  camera: string;
  mood: string;
  caption: string;
}

export interface FallbackNarrative {
  script: string;
  sections: string[];
  scenes: FallbackScene[];
  wordCount: number;
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function sentence(text: string): string {
  const t = text.trim();
  return t.length === 0 ? "" : t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Build the deterministic draft: four scenes (opening hook, the core idea,
 * how it works, recap). The narration is a truthful, generic scaffold that
 * names the subject and the learning objective — a starting point for the
 * user's edit, never a finished explanation.
 */
export function buildFallbackNarrative(brief: WbBriefInput): FallbackNarrative {
  const subject = brief.subject.trim();
  if (!subject) {
    throw new Error("wb_fallback_no_subject: the deterministic draft needs a subject");
  }
  const audience = (brief.audience ?? "").trim() || "the viewer";
  const objective = (brief.objective ?? "").trim();
  const difficulty = (brief.difficulty ?? "").trim() || "beginner";
  const objectiveLine =
    objective.length > 0
      ? ` By the end, ${audience} should be able to ${objective.replace(/^to\s+/i, "")}.`
      : ` By the end, ${audience} should have a clear mental picture of ${subject}.`;

  const scenes: FallbackScene[] = [
    {
      index: 1,
      title: "Opening",
      narration: `What exactly is ${subject}? That is the question this video answers, step by step, at a ${difficulty} level.${objectiveLine}`,
      visual: `A hand draws the title card: "${subject}".`,
      camera: "zoom-in",
      mood: "curious",
      caption: subject.slice(0, 60),
    },
    {
      index: 2,
      title: "The core idea",
      narration: `Start with the core idea. ${sentence(subject)} is best understood as one picture: the parts that matter, and how they connect. This draft names that picture in plain words — replace it with your own explanation as you review.`,
      visual: "A simple diagram: the subject in the centre, three labelled parts around it.",
      camera: "zoom-in",
      mood: "clear",
      caption: "The core idea",
    },
    {
      index: 3,
      title: "How it works",
      narration: `Now walk through it in order. First the setup, then the mechanism, then the result. Each step lands on the board before the narration moves on, so the drawing and the explanation stay together.`,
      visual: "Three numbered steps drawn left to right, connected by arrows.",
      camera: "zoom-in",
      mood: "instructive",
      caption: "How it works",
    },
    {
      index: 4,
      title: "Recap",
      narration: `Recap in one breath: ${subject} — the core idea, the steps, the result. This deterministic draft ends here; regenerate with a provider or edit each scene before you render.`,
      visual: "The three steps fade back and the recap sentence is written underneath.",
      camera: "zoom-in",
      mood: "settled",
      caption: "Recap",
    },
  ];

  const script = scenes
    .map((s) => `## ${s.title}\n\n${s.narration}`)
    .join("\n\n");

  return {
    script,
    sections: scenes.map((s) => s.title),
    scenes,
    wordCount: countWords(script),
  };
}
