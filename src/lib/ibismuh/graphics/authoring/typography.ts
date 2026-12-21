// GFX-SPRINT-05 — the professional typography module (WP-05E / Phase 6
// annotation placement).
//
// Context-aware label composition instead of caption bars: a label level
// hierarchy (primaryTitle 72 / secondaryTitle 52 / technicalLabel 34–42 /
// caption), eight-direction placement candidates around the semantic
// target (top · bottom · left · right · the four diagonals), scored by
// distance, collisions with important objects, label–label collisions,
// leader-line length and safe-area compliance — the lowest-cost VALID
// candidate wins, ties break in the fixed side order (deterministic).
//
// Text measurement: the measurer interface rides the pinned rendering
// environment when provided (the doc's own font metrics); the default is
// the deterministic width heuristic (0.56·size per char, 1.25·size line
// height) — enough for placement scoring, never for glyphs themselves.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { ArtDirectionSpec, LabelLevel, LabelSpec } from "./contracts";
import { boundsIntersect, dist, type Bounds, type Vec2 } from "./geometry";

export interface TextMeasurer {
  measure(text: string, sizePx: number): { width: number; height: number };
}

const HEURISTIC: TextMeasurer = {
  measure(text: string, sizePx: number) {
    return { width: text.length * sizePx * 0.56, height: sizePx * 1.25 };
  },
};

export function labelSizePx(level: LabelLevel, style: ArtDirectionSpec): number {
  switch (level) {
    case "primaryTitle": return style.typography.primaryTitlePx;
    case "secondaryTitle": return style.typography.secondaryTitlePx;
    case "technicalLabel": return style.typography.technicalLabelPx;
    case "caption": return style.typography.captionPx;
  }
}

/** The effective label size: an explicit sizePx (validated against the
 *  bands) wins over the level default (GFX-05B §5 — the design ranges are
 *  targets the PLAN dials per text, the bands keep them readable). */
export function effectiveLabelSizePx(label: LabelSpec, style: ArtDirectionSpec): number {
  return label.sizePx ?? labelSizePx(label.level, style);
}

// ---------------------------------------------------------------------------
// GFX-05B §5 — the 1920×1080 typography design bands. Every authored
// sizePx must fall INSIDE one band (±2px tolerance). The application's
// 12px CSS floor is a separate law — the exported video floors at 26px
// (the secondary-annotation band's lower edge).
// ---------------------------------------------------------------------------
export const TYPOGRAPHY_BANDS: readonly { name: string; min: number; max: number }[] = [
  { name: "hero-title", min: 64, max: 88 },
  { name: "section-title", min: 48, max: 64 },
  { name: "primary-explanation", min: 36, max: 48 },
  { name: "diagram-label", min: 30, max: 38 },
  { name: "secondary-annotation", min: 26, max: 32 },
];

/** The band a size falls in, ±2px tolerance; null when it misses ALL bands
 *  (the TYPO-030 refusal). */
export function bandFor(px: number): { name: string; min: number; max: number } | null {
  for (const b of TYPOGRAPHY_BANDS) {
    if (px >= b.min - 2 && px <= b.max + 2) return b;
  }
  return null;
}

/** The 5% TITLE-SAFE rect (the text-only safe law — art may bleed to the
 *  frame edge; text may not): 5% of each dimension, each side. */
export function textSafeBounds(board: { width: number; height: number }): Bounds {
  const mx = board.width * 0.05;
  const my = board.height * 0.05;
  return { x: mx, y: my, width: board.width - mx * 2, height: board.height - my * 2 };
}

export function measureLabel(
  label: LabelSpec,
  style: ArtDirectionSpec,
  measurer: TextMeasurer = HEURISTIC,
): Bounds {
  const size = effectiveLabelSizePx(label, style);
  const { width, height } = measurer.measure(label.text, size);
  return { x: 0, y: 0, width, height };
}

export const LABEL_SIDES = [
  "top", "bottom", "left", "right",
  "top-left", "top-right", "bottom-left", "bottom-right",
] as const;

export type LabelSide = (typeof LABEL_SIDES)[number];

export interface LabelPlacement {
  labelId: string;
  side: LabelSide;
  /** The label box's top-left in screen units. */
  position: Vec2;
  bounds: Bounds;
  /** Leader line: from the label's nearest edge midpoint to the anchor
   *  (absent when the label already sits within the leader threshold). */
  leader?: { from: Vec2; to: Vec2 };
  score: number;
}

export interface LabelPlacementContext {
  label: LabelSpec;
  /** The semantic target's screen bounds. */
  targetBounds: Bounds;
  /** The exact anchor point the leader lands on (defaults to target center). */
  anchorPoint?: Vec2;
  /** Other important objects' screen bounds (collision class). */
  occupied: readonly Bounds[];
  /** Already-placed labels' bounds (label–label collision class). */
  placedLabels: readonly Bounds[];
  board: { width: number; height: number };
  style: ArtDirectionSpec;
  measurer?: TextMeasurer;
}

/** Score a candidate: distance + collisions + leader length + safe area,
 *  all normalized to 0..1 (the Phase-6 scoring law). Lower is better. */
function scoreCandidate(
  side: LabelSide,
  box: Bounds,
  ctx: LabelPlacementContext,
  anchor: Vec2,
  leaderLength: number,
): { score: number; leader?: { from: Vec2; to: Vec2 } } {
  const safe = textSafeBounds({ width: ctx.board.width, height: ctx.board.height });
  const targetCenter: Vec2 = [ctx.targetBounds.x + ctx.targetBounds.width / 2, ctx.targetBounds.y + ctx.targetBounds.height / 2];
  const boxCenter: Vec2 = [box.x + box.width / 2, box.y + box.height / 2];

  // distance from target (normalized by the board diagonal)
  const diag = Math.hypot(ctx.board.width, ctx.board.height);
  const distance = Math.min(1, dist(boxCenter, targetCenter) / (diag * 0.35));

  // safe-area compliance: OUTSIDE the safe area refuses entirely (checked
  // by the caller); a NEAR-MISS (inside but touching the inset edge) costs.
  const margin = 0.06;
  const nearEdge =
    (box.x <= safe.x + margin ? 0.2 : 0) +
    (box.y <= safe.y + margin ? 0.2 : 0) +
    (box.x + box.width >= safe.x + safe.width - margin ? 0.2 : 0) +
    (box.y + box.height >= safe.y + safe.height - margin ? 0.2 : 0);

  // collisions with important objects
  let collisions = 0;
  for (const o of ctx.occupied) {
    if (boundsIntersect(box, o)) collisions += 1;
  }
  const collisionCost = Math.min(1, collisions * 0.5);

  // label–label collisions
  let labelCollisions = 0;
  for (const o of ctx.placedLabels) {
    if (boundsIntersect(box, o)) labelCollisions += 1;
  }
  const labelCost = Math.min(1, labelCollisions * 0.8);

  // leader length (shorter is better — the keep-labels-close law)
  const leaderCost = Math.min(1, leaderLength / (diag * 0.18));

  const score =
    0.3 * distance +
    0.25 * collisionCost +
    0.2 * labelCost +
    0.15 * leaderCost +
    0.1 * nearEdge;
  return {
    score,
    ...(leaderLength > 28 ? { leader: { from: nearestEdgePoint(box, anchor), to: anchor } } : {}),
  };
}

function nearestEdgePoint(box: Bounds, p: Vec2): Vec2 {
  const x = Math.max(box.x, Math.min(p[0], box.x + box.width));
  const y = Math.max(box.y, Math.min(p[1], box.y + box.height));
  return [x, y];
}

function candidateBox(side: LabelSide, size: Bounds, target: Bounds, gap: number): Bounds {
  const w = size.width;
  const h = size.height;
  const cx = target.x + target.width / 2;
  const cy = target.y + target.height / 2;
  switch (side) {
    case "top": return { x: cx - w / 2, y: target.y - gap - h, width: w, height: h };
    case "bottom": return { x: cx - w / 2, y: target.y + target.height + gap, width: w, height: h };
    case "left": return { x: target.x - gap - w, y: cy - h / 2, width: w, height: h };
    case "right": return { x: target.x + target.width + gap, y: cy - h / 2, width: w, height: h };
    case "top-left": return { x: target.x - gap - w * 0.7, y: target.y - gap - h, width: w, height: h };
    case "top-right": return { x: target.x + target.width + gap - w * 0.3, y: target.y - gap - h, width: w, height: h };
    case "bottom-left": return { x: target.x - gap - w * 0.7, y: target.y + target.height + gap, width: w, height: h };
    case "bottom-right": return { x: target.x + target.width + gap - w * 0.3, y: target.y + target.height + gap, width: w, height: h };
  }
}

/** Place one label. Returns the lowest-cost VALID candidate; a typed
 *  failure when no candidate fits the safe area. */
export function placeLabel(ctx: LabelPlacementContext): { ok: true; placement: LabelPlacement } | { ok: false; code: string; message: string } {
  const style = ctx.style;
  const size = measureLabel(ctx.label, style, ctx.measurer);
  const anchor = ctx.anchorPoint ?? [ctx.targetBounds.x + ctx.targetBounds.width / 2, ctx.targetBounds.y + ctx.targetBounds.height / 2];
  // GFX-05B — the TEXT safe gate is the 5% title-safe rect (stricter than
  // the art safe margin): text never enters the outer 5% of the frame.
  const safe = textSafeBounds({ width: ctx.board.width, height: ctx.board.height });
  const gap = style.spacingUnit * 3;
  const preferred = ctx.label.preferredSide ?? "auto";

  const sides: LabelSide[] = preferred === "auto"
    ? [...LABEL_SIDES]
    : [preferred, ...LABEL_SIDES.filter((s) => s !== preferred)];

  let best: { side: LabelSide; box: Bounds; score: number; leader?: { from: Vec2; to: Vec2 } } | undefined;
  for (const side of sides) {
    const box = candidateBox(side, size, ctx.targetBounds, gap);
    // the safe-area gate: text OUTSIDE the safe bounds refuses
    if (box.x < safe.x || box.y < safe.y ||
        box.x + box.width > safe.x + safe.width ||
        box.y + box.height > safe.y + safe.height) {
      continue;
    }
    const leaderLen = dist(nearestEdgePoint(box, anchor), anchor);
    const { score, leader } = scoreCandidate(side, box, ctx, anchor, leaderLen);
    if (best === undefined || score < best.score) {
      best = { side, box, score, ...(leader !== undefined ? { leader } : {}) };
    }
  }

  if (best === undefined) {
    return {
      ok: false,
      code: "TYPO-010",
      message: `label "${ctx.label.id}" has no valid placement inside the safe area (${safe.width}x${safe.height}) — targetBounds ${JSON.stringify(ctx.targetBounds)} anchor ${JSON.stringify(anchor)}`,
    };
  }
  return {
    ok: true,
    placement: {
      labelId: ctx.label.id,
      side: best.side,
      position: [best.box.x, best.box.y],
      bounds: best.box,
      ...(best.leader !== undefined ? { leader: best.leader } : {}),
      score: Math.round(best.score * 1000) / 1000,
    },
  };
}

/** Place a scene's labels in declaration order (each sees the previous
 *  placements as occupied). Returns placements + typed failures. */
export function placeSceneLabels(
  labels: readonly LabelSpec[],
  boundsOf: (label: LabelSpec) => { targetBounds: Bounds; anchorPoint?: Vec2; occupied: Bounds[] },
  board: { width: number; height: number },
  style: ArtDirectionSpec,
  measurer?: TextMeasurer,
): { placements: LabelPlacement[]; failures: { code: string; message: string }[] } {
  const placements: LabelPlacement[] = [];
  const failures: { code: string; message: string }[] = [];
  for (const label of labels) {
    // An explicit `at` wins (the contracts law: explicit positions still
    // pass the safe-area gate) — scored like any candidate, just placed.
    if (label.at !== undefined) {
      const size = measureLabel(label, style, measurer);
      const box: Bounds = { x: label.at[0], y: label.at[1], width: size.width, height: size.height };
      const safe = textSafeBounds(board);
      if (box.x < safe.x || box.y < safe.y ||
          box.x + box.width > safe.x + safe.width ||
          box.y + box.height > safe.y + safe.height) {
        failures.push({ code: "TYPO-010", message: `label "${label.id}" explicit at ${JSON.stringify(label.at)} leaves the 5% title-safe area` });
        continue;
      }
      placements.push({
        labelId: label.id,
        side: "top-left",
        position: [box.x, box.y],
        bounds: box,
        score: 0,
      });
      continue;
    }
    const { targetBounds, anchorPoint, occupied } = boundsOf(label);
    const result = placeLabel({
      label,
      targetBounds,
      anchorPoint,
      occupied,
      placedLabels: placements.map((p) => p.bounds),
      board,
      style,
      ...(measurer !== undefined ? { measurer } : {}),
    });
    if (result.ok) placements.push(result.placement);
    else failures.push({ code: result.code, message: result.message });
  }
  return { placements, failures };
}

/** The "no permanent caption bar" law check: a scene whose labels ALL sit
 *  in the bottom band across its duration flags as a review finding. */
export function captionBarFinding(
  placements: readonly LabelPlacement[],
  board: { width: number; height: number },
): { code: string; message: string } | undefined {
  const bottomBand = board.height * 0.78;
  const inBand = placements.filter((p) => p.bounds.y > bottomBand);
  if (placements.length >= 3 && inBand.length === placements.length) {
    return {
      code: "TYPO-020",
      message: `all ${placements.length} labels sit in the bottom caption band — the slide-deck pattern the sprint forbids`,
    };
  }
  return undefined;
}
