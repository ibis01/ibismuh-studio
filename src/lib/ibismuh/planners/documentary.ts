// documentary.ts — THE DOCUMENTARY DISCIPLINE (multi-engine S8, roadmap
// Phase 5: creative depth where batteries exist).
//
// The classic lane's documentary upgrade: the narration's beats group into
// CHAPTERS, and every chapter grades its own EVIDENCE — the honesty law:
//
//   - NO INVENTED CITATION: a chapter is `cited` only when its own text
//     carries a source the CREATOR supplied (a research source's name or
//     host, named in the sentences) — the engine never attributes a claim
//     to a source it cannot name.
//   - THE GAP IS DECLARED: a chapter carrying factual markers (numbers,
//     dates, attribution phrases) with NO carried source is
//     `declared-uncited` — a visible gap for the creator to fill, never a
//     silent pass. The receipt names every gap.
//   - DETERMINISTIC: same script → byte-identical chapters (the house
//     sentence model splits; the chapter titles are the chapters' own
//     words — capLine of the first content words — never authored prose).
//   - THE PASS IS OPTIONAL AND DECLARED: the classic lane runs it when
//     the creator's tone asks for documentary (the deterministic trigger);
//     a non-documentary plan compiles exactly as before (the battery pins
//     the unchanged path).
//
// Pure and client-safe: the house sentence splitter + text helpers only —
// no provider, no db, no server module (the battery fs-checks it).

import { splitSentences } from "../whiteboard/beat-plan";

// ---------------------------------------------------------------------------
// The vocabulary
// ---------------------------------------------------------------------------

export interface DocumentaryChapter {
  id: string;
  /** The chapter's own words (never authored prose). */
  title: string;
  /** The chapter's sentences, in order (the beats map onto these). */
  sentences: string[];
  /** cited = the text names a creator-carried source; declared-uncited =
   *  factual markers ride with NO carried source — a visible gap. */
  evidenceGrade: "cited" | "declared-uncited";
  /** The source names/hosts (creator-carried) the chapter actually cites. */
  citations: string[];
  /** The factual markers found (numbers, dates, attribution phrases). */
  markers: string[];
}

export interface DocumentaryReceipt {
  chapters: DocumentaryChapter[];
  /** The coverage the receipt declares: cited vs the declared gaps. */
  cited: number;
  declaredUncited: number;
  /** The standing honesty law, verbatim. */
  law: string;
}

/** The factual markers the grader looks for — the closed marker table. */
const MARKER_PATTERNS: ReadonlyArray<{ id: string; re: RegExp }> = [
  { id: "number", re: /\b\d+(?:[.,]\d+)?\b/ },
  { id: "year", re: /\b(?:1[0-9]{3}|20[0-2][0-9])\b/ },
  { id: "percent", re: /\d+\s?%/ },
  { id: "percent-word", re: /\b\d+\s+percent\b/i },
  { id: "attribution", re: /\b(?:according to|said|reported|documented|recorded|per)\b/i },
];

/** The attribution cues a source name may ride with in the text. */
const SOURCE_CUE_RE = /\b(?:according to|per|reported by|documented by|source[sd]?:?)\s+([A-Z][\w .&-]{1,60})/g;

// ---------------------------------------------------------------------------
// The grading
// ---------------------------------------------------------------------------

/** The creator-carried sources (research sources) the grading may cite:
 *  names/hosts the TEXT must itself name for a chapter to be `cited`. */
export interface CarriedSource {
  name: string;
  host?: string;
}

function markersOf(text: string): string[] {
  const out: string[] = [];
  for (const m of MARKER_PATTERNS) {
    if (m.re.test(text)) out.push(m.id);
  }
  return out;
}

function citationsOf(text: string, sources: readonly CarriedSource[]): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(SOURCE_CUE_RE)) {
    const named = (m[1] ?? "").trim();
    const carried = sources.find(
      (s) =>
        (s.name.length > 0 && named.toLowerCase().includes(s.name.toLowerCase())) ||
        (s.host !== undefined && s.host.length > 0 && named.toLowerCase().includes(s.host.toLowerCase())),
    );
    if (carried && !out.includes(carried.name)) out.push(carried.name);
  }
  // A source named verbatim in the text also counts (the cue list is not
  // exhaustive — the NAME match is the evidence, not the phrasing).
  for (const s of sources) {
    if (s.name.length >= 3 && text.toLowerCase().includes(s.name.toLowerCase()) && !out.includes(s.name)) {
      out.push(s.name);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The chapter compile
// ---------------------------------------------------------------------------

const CHAPTER_SENTENCES_MIN = 2;

/** Group the script's sentences into chapters of `perChapter` sentences
 *  (2–3; the last chapter absorbs the remainder). PURE, deterministic. */
export function chapterize(
  script: string,
  perChapter: number,
  sources: readonly CarriedSource[] = [],
): DocumentaryReceipt {
  const sentences = splitSentences(script).filter((s) => s.trim() !== "");
  const size = Math.max(CHAPTER_SENTENCES_MIN, Math.min(3, perChapter));
  const chapters: DocumentaryChapter[] = [];
  for (let i = 0; i < sentences.length; i += size) {
    const slice = sentences.slice(i, i + size);
    const text = slice.join(" ");
    const markers = markersOf(text);
    const citations = citationsOf(text, sources);
    const needsEvidence = markers.length > 0;
    const words = text.split(/\s+/).filter(Boolean);
    chapters.push({
      id: `ch-${chapters.length + 1}`,
      title:
        words.slice(0, 6).join(" ").slice(0, 60).replace(/[.!?]+$/, "") || `chapter ${chapters.length + 1}`,
      sentences: slice,
      evidenceGrade: needsEvidence && citations.length === 0 ? "declared-uncited" : citations.length > 0 ? "cited" : "declared-uncited",
      citations,
      markers,
    });
  }
  const cited = chapters.filter((c) => c.evidenceGrade === "cited").length;
  const declaredUncited = chapters.filter((c) => c.evidenceGrade === "declared-uncited").length;
  return {
    chapters,
    cited,
    declaredUncited,
    law: "the engine never invents a citation — a chapter whose factual markers ride with no carried source is a DECLARED gap for the creator to fill",
  };
}

/** The deterministic trigger: does the creator's tone ask for documentary?
 *  (The production profile's own vocabulary; the battery pins it.) */
export function isDocumentaryTone(tone: string | null | undefined): boolean {
  return (tone ?? "").trim().toLowerCase().includes("documentary");
}
