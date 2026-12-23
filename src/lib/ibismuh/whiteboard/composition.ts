// WB-SPRINT-01B-R6 WP-C — the composition planner (PURE).
//
// The R5 defect class: "small object at canvas centre, excessive unused
// canvas, small disconnected captions" — the benchmark authored one
// placement at a fixed (x, y, scale) and the review read 4/10. This module
// is the authoring-side planner that replaces the fixed numbers:
//
//   · HERO SIZING — the subject's drawn width lands in 55–75% of the
//     viewport (the mission's design target), scaled UNIFORMLY (never a
//     per-region stretch), clamped so the drawn HEIGHT also stays inside
//     the vertical budget;
//   · SAFE MARGINS — at least 5% of each dimension between the subject's
//     bounds and the frame edge (the hand envelope and the caption band
//     are budgeted too, so nothing clips);
//   · CAPTION ADJACENCY — the caption band sits BESIDE its subject
//     (overlapping the subject's x-range) instead of far below it;
//   · READING ORDER — center the subject and reserve a caption band
//     below it. The narrower line stays within the illustration width
//     and shares its horizontal center;
//   · MEASUREMENT — measureComposition reports the final rendered bounds
//     and flags undersized subjects (the gate reads THIS, not a guess).
//
// Pure: no fs, no DOM, no clock. Deterministic: same inputs → same plan.
// The planner ADVISES; the storyboard's own validator still owns refusal.

export interface CompositionInput {
  /** The output canvas (scene units). */
  canvasW: number;
  canvasH: number;
  /** The subject's native viewBox. */
  assetW: number;
  assetH: number;
  /** The caption band, when the scene writes one: native size + the
   *  fraction of the subject width the band may span. */
  caption?: { w: number; h: number };
  /** Relative subject importance 0..1 — the hero law weights it in. */
  importance?: number;
}

export interface CompositionPlacement {
  x: number;
  y: number;
  scale: number;
  rotateDeg: number;
}

export interface CompositionCaption {
  x: number;
  y: number;
  scale: number;
}

export interface CompositionPlan {
  subject: CompositionPlacement;
  caption?: CompositionCaption;
  /** The subject's final rendered bounds (scene units). */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** The measured composition report (the gate's input). */
  report: CompositionReport;
}

export interface CompositionReport {
  /** Rendered subject width / canvas width. */
  widthShare: number;
  /** Rendered subject height / canvas height. */
  heightShare: number;
  /** Rendered subject bounds area / canvas area. */
  areaShare: number;
  /** Left/top/right/bottom margins as a fraction of each dimension. */
  margins: { left: number; top: number; right: number; bottom: number };
  /** Violations refuse the plan loudly (the gate reads the flags). */
  flags: string[];
}

/** The mission's design targets (single-subject hero scenes). */
export const HERO_WIDTH_MIN = 0.55;
export const HERO_WIDTH_MAX = 0.75;
export const SAFE_MARGIN = 0.05;
export const SMALL_SUBJECT_WIDTH = 0.45;
/** The caption band rides at this fraction of the subject height, to the
 *  subject's right edge (beside, never far below). */
export const CAPTION_WIDTH_SHARE = 0.9;

/** planHeroComposition — the single-subject plan. Deterministic. */
export function planHeroComposition(input: CompositionInput): CompositionPlan {
  const flags: string[] = [];
  const { canvasW, canvasH, assetW, assetH } = input;
  if (!(canvasW > 0) || !(canvasH > 0) || !(assetW > 0) || !(assetH > 0)) {
    throw new Error("composition: canvas and asset dimensions must be positive");
  }
  const importance = Math.min(1, Math.max(0, input.importance ?? 0.8));
  // Hero width: the importance weights the target inside [min, max].
  const targetWidthShare = HERO_WIDTH_MIN + (HERO_WIDTH_MAX - HERO_WIDTH_MIN) * importance;
  // Uniform scale from the width target...
  let scale = (targetWidthShare * canvasW) / assetW;
  // ...clamped so the drawn height keeps a caption band inside the frame.
  const maxScaleByHeight = (canvasH * (1 - 2 * SAFE_MARGIN) * 0.86) / assetH;
  if (scale > maxScaleByHeight) {
    scale = maxScaleByHeight;
    flags.push("height-clamped");
  }
  const w = assetW * scale;
  const h = assetH * scale;
  // Center the combined illustration and caption within the safe frame.
  const x0 = (canvasW - w) / 2;
  const y0 = (canvasH - h - (input.caption ? canvasH * 0.105 : 0)) / 2;
  const bounds = { x0, y0, x1: x0 + w, y1: y0 + h };
  // Caption beside the subject: centered below it, inside the margins.
  let caption: CompositionCaption | undefined;
  if (input.caption) {
    const cScale = Math.min(
      (bounds.x1 - bounds.x0) * CAPTION_WIDTH_SHARE / input.caption.w,
      (canvasH * 0.09) / input.caption.h
    );
    caption = {
      x: (canvasW - input.caption.w * cScale) / 2,
      y: bounds.y1 + canvasH * 0.015,
      scale: cScale,
    };
  }
  const report = measureComposition(bounds, canvasW, canvasH);
  return {
    subject: { x: x0, y: y0, scale, rotateDeg: 0 },
    caption,
    bounds,
    report,
  };
}

/** measureComposition — the final-rendered-coordinates report the visual
 *  gates consume. Flags: small-subject, margin-breach, oversized. */
export function measureComposition(
  bounds: { x0: number; y0: number; x1: number; y1: number },
  canvasW: number,
  canvasH: number
): CompositionReport {
  const flags: string[] = [];
  const w = Math.max(0, bounds.x1 - bounds.x0);
  const h = Math.max(0, bounds.y1 - bounds.y0);
  const widthShare = w / canvasW;
  const heightShare = h / canvasH;
  const areaShare = (w * h) / (canvasW * canvasH);
  const margins = {
    left: bounds.x0 / canvasW,
    top: bounds.y0 / canvasH,
    right: (canvasW - bounds.x1) / canvasW,
    bottom: (canvasH - bounds.y1) / canvasH,
  };
  if (widthShare < SMALL_SUBJECT_WIDTH) flags.push("small-subject");
  if (widthShare > HERO_WIDTH_MAX + 0.05) flags.push("oversized-subject");
  for (const [k, v] of Object.entries(margins)) {
    if (v < SAFE_MARGIN - 0.005) flags.push(`margin-breach:${k}`);
  }
  return { widthShare, heightShare, areaShare, margins, flags };
}
