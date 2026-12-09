// Unlimited-SVG reconstruction lane — THE FALLBACK INTELLIGENCE (master
// prompt §13: the explicit fallback system; NOTHING degrades silently).
//
// THE SIX OUTCOMES (§13 A–F), decided per candidate and per element, in
// author language:
//   A — PROGRESSIVE DRAWING  (the genuine pen stroke path; the default for
//                              classified progressive strokes)
//   B — HANDWRITING          (the glyph policy draws the text)
//   C — FILL REVEAL          (revealed as a fill — never faked as a stroke)
//   D — SIMPLIFIED DRAWING   (a fallback-only element rides a simplified
//                              deterministic annotation, review required)
//   E — LABELLED RASTER      (the honest ceiling: the reference image is
//                              presented as a LABELLED raster reveal — the
//                              plan names it, the author chooses it; the
//                              engine's traced-fade raster lane renders it)
//   F — REFUSED              (the wall/author verdict; the element never
//                              renders)
//
// LAWS:
//   • The plan is DERIVED (manifest statuses + the §7 quality outcome) —
//     never claimed; determinst and pure.
//   • A fill is NEVER drawn as a stroke; reveal-only content can never
//     inflate the genuineness receipt (timing.ts's own accounting pins it).
//   • E is an AUTHOR CHOICE surfaced by the plan — the lane never silently
//     swaps a failed vector for a raster; the review surface names the
//     ceiling and the author decides (approve with the honest ceiling or
//     reject/regenerate).
//   • Provider-outage guarantees are presentation facts here: a failed job
//     leaves the readable error the UI already shows; nothing else changes.
import type { ReconstructedElementManifest } from "./contract";
import type { ReconstructionQualityReport } from "./quality";

export const WB_RECON_FALLBACK_VERSION = "wb-recon-fallback-1";

export type FallbackOutcome = "A" | "B" | "C" | "D" | "E" | "F";

export interface ElementFallbackPlan {
  elementId: string;
  outcome: FallbackOutcome;
  /** The author-facing sentence (the review table's plan column). */
  plan: string;
}

export interface CandidateFallbackPlan {
  schema: typeof WB_RECON_FALLBACK_VERSION;
  /** The candidate's honest presentation ceiling (A–F, no mixing). */
  ceiling: FallbackOutcome;
  /** The author-facing summary (the review surface's decision line). */
  summary: string;
  /** Why this ceiling — the evidence trail. */
  reasons: string[];
  perElement: ElementFallbackPlan[];
  counts: Record<FallbackOutcome, number>;
}

function elementPlan(m: ReconstructedElementManifest): ElementFallbackPlan {
  switch (m.status) {
    case "progressive-stroke":
      return {
        elementId: m.id,
        outcome: "A",
        plan: `draws genuinely along its own geometry (pen travels ${m.pathCommandCount} command(s)${m.reversed ? ", direction flipped" : ""})`,
      };
    case "handwritten-text":
      return { elementId: m.id, outcome: "B", plan: "the glyph handwriting policy draws it" };
    case "fill-reveal":
      return { elementId: m.id, outcome: "C", plan: "revealed as a fill after its containing stroke — never faked as a pen stroke" };
    case "fallback-only":
      return { elementId: m.id, outcome: "D", plan: "rides a simplified deterministic annotation (review required — non-ASCII text or unmeasurable geometry)" };
    case "compound-review":
      return { elementId: m.id, outcome: "F", plan: "retired fill-carrying compound — decide per part or regenerate (never rendered as-is)" };
    case "unsupported":
      return { elementId: m.id, outcome: "F", plan: `refused: ${m.evidence[0] ?? "unsupported feature"}` };
    case "rejected":
      return { elementId: m.id, outcome: "F", plan: `refused: ${m.evidence[0] ?? "the wall's verdict"}` };
  }
}

export interface FallbackDecisionInput {
  manifest: ReconstructedElementManifest[];
  /** The §7 quality report (null = the assessment could not run — the plan
   *  falls back to the manifest's own statuses, honestly). */
  quality: ReconstructionQualityReport | null;
  /** The wall's verdict for the candidate (refused candidates never reach a
   *  plan — the caller passes ok:false only for documentation). */
  admitted: boolean;
}

/** Decide the fallback plan. PURE + deterministic. */
export function decideFallback(input: FallbackDecisionInput): CandidateFallbackPlan {
  const perElement = input.manifest.map(elementPlan);
  const counts = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 } as Record<FallbackOutcome, number>;
  for (const p of perElement) counts[p.outcome]++;

  const reasons: string[] = [];
  let ceiling: FallbackOutcome;
  let summary: string;

  if (!input.admitted) {
    ceiling = "F";
    summary = "The candidate was refused before planning — the receipt names the reason; nothing renders";
    reasons.push("the wall (or the author) refused this candidate");
  } else if (counts.A === 0 && counts.C === 0 && counts.D === 0) {
    ceiling = "F";
    summary = "Nothing in this candidate can be presented honestly — reject or regenerate";
    reasons.push("no drawable, revealable or annotatable element survived classification");
  } else if (input.quality?.outcome === "RASTER_FALLBACK_ONLY") {
    ceiling = "E";
    summary = "The honest ceiling is a LABELLED RASTER REVEAL — the reference image is presented as a labelled raster (the engine's traced-fade lane); the vector candidate does not reproduce it. Approving stores the reveal path; regenerate for drawable vectors.";
    reasons.push(`the quality assessment collapsed (${input.quality.reasons[0] ?? "structural coverage below the floor"})`);
  } else if (counts.A === 0 && (counts.C > 0 || counts.D > 0)) {
    ceiling = "C";
    summary = "Nothing in this candidate draws as a stroke — the honest presentation is FILL REVEAL (+ annotations). The genuineness receipt will say so loudly.";
    reasons.push("zero progressive strokes survived classification");
  } else if (input.quality?.outcome === "FILL_REVEAL_ONLY") {
    ceiling = "C";
    summary = "The strokes did not survive classification — the honest presentation is FILL REVEAL for what remains";
    reasons.push("the quality assessment found no progressive stroke among the compiled elements");
  } else if (input.quality?.outcome === "NEEDS_EDITING") {
    ceiling = "A";
    summary = `The candidate draws progressively (A${counts.B > 0 ? " + handwriting (B)" : ""}${counts.C > 0 ? " + fill reveals (C)" : ""}) but needs your eye first: ${input.quality.reasons[0] ?? "metric drift"}`;
    reasons.push(...input.quality.reasons.slice(0, 2));
  } else {
    ceiling = "A";
    const bits = [`progressive drawing (A)`, ...(counts.B > 0 ? [`handwriting (B) for ${counts.B} label(s)`] : []), ...(counts.C > 0 ? [`fill reveals (C) for ${counts.C} shape(s)`] : [])];
    summary = `The candidate presents as ${bits.join(" + ")}${counts.F > 0 ? ` — ${counts.F} element(s) refused (F)` : ""}`;
    reasons.push(`the sequence plans ${counts.A} genuine stroke(s)`);
  }

  return {
    schema: WB_RECON_FALLBACK_VERSION,
    ceiling,
    summary,
    reasons,
    perElement,
    counts,
  };
}

/** Parse the plan off a wire payload (fail-soft). */
export function parseFallbackPlan(value: unknown): CandidateFallbackPlan | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as CandidateFallbackPlan;
  if (v.schema !== WB_RECON_FALLBACK_VERSION) return null;
  if (!["A", "B", "C", "D", "E", "F"].includes(v.ceiling)) return null;
  if (!Array.isArray(v.perElement)) return null;
  return v;
}
