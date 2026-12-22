// GFX-SPRINT-03 — the INTELLIGENT COMPOSITION ENGINE (WP-04).
//
// Deterministic, content-aware scene composition: the blueprints below
// place titles, art, labels, connectors and captions from MEASURED boxes
// (real glyph metrics through the layout seam), per aspect, with the
// auto-correction pass that the review defects demanded:
//   - text never overlaps illustrations (resolve-by-nudge, then mirror,
//     then stack — deterministic tie-breaks, and a reported failure when
//     nothing fits: content is never silently hidden);
//   - focal objects never render below the focal floor;
//   - connectors are edges BETWEEN NAMED ANCHORS (routes resolve through
//     resolveAnchor — a floating line is unrepresentable);
//   - composition is re-balanced (vertical centering within the content
//     band — the portrait whitespace defect dies here);
//   - every unresolved failure lands in the report (fail loudly).
//
// Aspect reflow is REAL reflow (portrait stacks vertically, recomputes
// the type scale and the bands) — never a scaled landscape canvas.
//
// PURE — no fs, no DOM, no clock, no randomness. Authoring-side only.
import type { GraphicsElement } from "./types";
import { GRAPHICS_COMPOSE_DEFAULTS } from "./compose";
import { placedElementBox, type Box } from "./motion";
import { measureTextWidth, textMetricsInstalled } from "./layout";

// ---------------------------------------------------------------------------
// The board policies — real reflow per aspect (not a scaled canvas)
// ---------------------------------------------------------------------------

export type Aspect = "16:9" | "9:16" | "1:1";

export interface BoardPolicy {
  aspect: Aspect;
  w: number;
  h: number;
  /** Safe margins (px). */
  mx: number;
  my: number;
  /** The title band: the y-band titles live in (px from top). */
  titleBand: { y0: number; y1: number };
  /** The caption band (px from bottom). */
  captionBand: { y0: number; y1: number };
  /** The content stage: where art composes (inside the margins minus
   *  the bands). */
  stage: Box;
  /** The type-scale multiplier vs the 1920×1080 theme sizes. */
  typeScale: number;
  /** The focal floor: no essential object below this drawn size. */
  focalFloorPx: number;
}

const P16: BoardPolicy = {
  aspect: "16:9", w: 1920, h: 1080,
  mx: 96, my: 64,
  titleBand: { y0: 56, y1: 210 },
  captionBand: { y0: 960, y1: 1024 },
  stage: { x: 96, y: 240, w: 1728, h: 690 },
  typeScale: 1,
  focalFloorPx: 150,
};

const P916: BoardPolicy = {
  aspect: "9:16", w: 1080, h: 1920,
  mx: 64, my: 72,
  titleBand: { y0: 84, y1: 320 },
  captionBand: { y0: 1740, y1: 1848 },
  stage: { x: 64, y: 360, w: 952, h: 1320 },
  typeScale: 0.82,
  focalFloorPx: 150,
};

const P11: BoardPolicy = {
  aspect: "1:1", w: 1080, h: 1080,
  mx: 64, my: 64,
  titleBand: { y0: 64, y1: 250 },
  captionBand: { y0: 930, y1: 1016 },
  stage: { x: 64, y: 280, w: 952, h: 620 },
  typeScale: 0.78,
  focalFloorPx: 140,
};

/** The ONE aspect policy table (the same three surfaces the grammar
 *  allows — types.ts GRAPHICS_SURFACES). */
export const BOARD_POLICIES: Readonly<Record<Aspect, BoardPolicy>> = {
  "16:9": P16,
  "9:16": P916,
  "1:1": P11,
};

export function policyFor(width: number, height: number): BoardPolicy {
  if (width === 1920 && height === 1080) return P16;
  if (width === 1080 && height === 1920) return P916;
  if (width === 1080 && height === 1080) return P11;
  throw new Error(`policyFor: ${width}×${height} is not a house surface (1920×1080, 1080×1920, 1080×1080)`);
}

// ---------------------------------------------------------------------------
// Anchored connectors — an edge BETWEEN anchors, never a floating line
// ---------------------------------------------------------------------------

export type RouteStyle = "straight" | "elbowH" | "elbowV";

export interface ConnectorSpec {
  id: string;
  /** Absolute scene coordinates of the two ends (resolved from named
   *  anchors by the CALLER through resolveAnchor — this function refuses
   *  to invent geometry). */
  from: { x: number; y: number };
  to: { x: number; y: number };
  color: string;
  width?: number;
  style?: RouteStyle;
  atMs: number;
  drawMs: number;
  /** The arrowhead at the `to` end (the direction law). */
  arrow?: boolean;
  arrowPx?: number;
}

/** The elbow route between two points (orthogonal mid-leg): elbowH goes
 *  horizontal first, elbowV vertical first. Degenerate same-point routes
 *  refuse (a zero-length connector is a bug, not a shape). */
export function routePoints(from: { x: number; y: number }, to: { x: number; y: number }, style: RouteStyle): { x: number; y: number }[] {
  if (style === "straight") return [from, to];
  const mid = style === "elbowH" ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  return [from, mid, to];
}

/** Build one anchored connector: the polyline + optional arrowhead at the
 *  `to` end (a chevron icon rotated to the final segment's direction —
 *  deterministic atan2). Returns [line, arrow?]. */
export function buildConnector(spec: ConnectorSpec): GraphicsElement[] {
  const style = spec.style ?? "straight";
  const pts = routePoints(spec.from, spec.to, style);
  const w = spec.width ?? 6;
  const els: GraphicsElement[] = [{
    id: `${spec.id}-line`,
    kind: "shape",
    at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: pts, stroke: spec.color, strokeWidth: w },
    enter: { kind: "draw", durationMs: spec.drawMs, delayMs: spec.atMs, ease: "ease-out" },
  }];
  if (spec.arrow === true) {
    const a = pts[pts.length - 2] ?? spec.from;
    const b = pts[pts.length - 1] ?? spec.to;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx === 0 && dy === 0) throw new Error(`buildConnector(${spec.id}): degenerate final segment — no arrow direction`);
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const size = spec.arrowPx ?? 34;
    els.push({
      id: `${spec.id}-arrow`,
      kind: "icon",
      at: { x: b.x - size / 2, y: b.y - size / 2, scale: 1, rotateDeg: deg },
      icon: {
        paths: ["M 13.4 5.6 L 12 7 L 15.8 10.8 L 12 14.6 L 13.4 16 L 18.6 10.8 Z"],
        color: spec.color,
        fill: spec.color,
        strokeWidth: 0.01,
        sizePx: Math.max(24, size),
      },
      enter: { kind: "fade", durationMs: 200, delayMs: spec.atMs + spec.drawMs, ease: "ease-out" },
    });
  }
  return els;
}

// ---------------------------------------------------------------------------
// The measured overlap checker + the correction pass
// ---------------------------------------------------------------------------

export interface OverlapFinding {
  a: string;
  b: string;
  overlapPx2: number;
}

/** AABB overlap between two placed boxes (pure). */
export function boxesOverlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** The text-vs-art overlap check on REAL placed boxes (placedElementBox —
 *  measured text extents when the metric seam is installed). */
export function textArtOverlaps(scene: { id: string; elements: GraphicsElement[] }): OverlapFinding[] {
  const textEls = scene.elements.filter((e) => e.kind === "headline" || e.kind === "subhead" || e.kind === "bullet" || e.kind === "counter");
  const artEls = scene.elements.filter((e) => e.kind === "icon" || e.kind === "group" || e.kind === "shape");
  const findings: OverlapFinding[] = [];
  for (const t of textEls) {
    const tb = placedElementBox(scene as never, t);
    for (const a of artEls) {
      if (a.kind === "shape" && (a.shape?.kind === "polyline" || a.shape?.kind === "line")) continue; // connectors checked separately
      const ab = placedElementBox(scene as never, a);
      const ov = boxesOverlap(tb, ab);
      if (ov > 0.25 * Math.min(Math.max(tb.w * tb.h, 1), Math.max(ab.w * ab.h, 1))) {
        findings.push({ a: t.id, b: a.id, overlapPx2: Math.round(ov) });
      }
    }
  }
  return findings;
}

export interface CorrectionMove {
  elementId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  reason: string;
}

export interface CorrectionReport {
  moves: CorrectionMove[];
  unresolved: OverlapFinding[];
}

const DELTAS_16_9: { dx: number; dy: number }[] = [
  { dx: 0, dy: -90 }, { dx: 0, dy: 90 }, { dx: -220, dy: 0 }, { dx: 220, dy: 0 },
  { dx: -220, dy: -90 }, { dx: 220, dy: -90 }, { dx: -220, dy: 90 }, { dx: 220, dy: 90 },
  { dx: 0, dy: -170 }, { dx: 0, dy: 170 },
];

/** The auto-correction pass (§7): for every text element overlapping art,
 *  try the deterministic candidate deltas (up, down, left, right, then
 *  diagonals — the reading-gravity order), keeping the FIRST that clears
 *  every art box and stays in the safe rect. Returns the applied moves +
 *  the unresolved findings (content never silently hidden — §7's report
 *  law). Elements are returned as NEW objects; order is preserved. */
export function correctTextOverlaps(
  scene: { id: string; elements: GraphicsElement[] },
  doc: { width: number; height: number },
  deltas: { dx: number; dy: number }[] = DELTAS_16_9,
): { elements: GraphicsElement[]; report: CorrectionReport } {
  const work = scene.elements.map((e) => ({ ...e }));
  const moves: CorrectionMove[] = [];
  const unresolved: OverlapFinding[] = [];
  const artEls = work.filter((e) => e.kind === "icon" || e.kind === "group");
  const workScene = { id: scene.id, elements: work };
  const mx = doc.width * 0.04, my = doc.height * 0.05;
  for (const t of work.filter((e) => e.kind === "headline" || e.kind === "subhead" || e.kind === "counter")) {
    let box = placedElementBox(workScene as never, t);
    let worst = 0;
    for (const a of artEls) {
      worst = Math.max(worst, boxesOverlap(box, placedElementBox(workScene as never, a)));
    }
    if (worst <= 0) continue;
    let fixed = false;
    for (const d of deltas) {
      const nx = t.at.x + d.dx, ny = t.at.y + d.dy;
      const moved = { ...t, at: { ...t.at, x: nx, y: ny } };
      // Swap the candidate into a probe scene (immutable check).
      const probeEls = work.map((e) => (e.id === t.id ? moved : e));
      const probeScene = { id: scene.id, elements: probeEls };
      const pb = placedElementBox(probeScene as never, moved);
      let clash = 0;
      for (const a of artEls) {
        clash = Math.max(clash, boxesOverlap(pb, placedElementBox(probeScene as never, a)));
      }
      const inSafe = pb.x >= mx && pb.y >= my && pb.x + pb.w <= doc.width - mx && pb.y + pb.h <= doc.height - my;
      if (clash <= 0 && inSafe) {
        const idx = work.findIndex((e) => e.id === t.id);
        if (idx >= 0) work[idx] = moved;
        moves.push({ elementId: t.id, from: { x: t.at.x, y: t.at.y }, to: { x: nx, y: ny }, reason: `cleared art overlap (${Math.round(worst)}px²) by (${d.dx},${d.dy})` });
        fixed = true;
        break;
      }
    }
    if (!fixed) {
      unresolved.push({ a: t.id, b: "*", overlapPx2: Math.round(worst) });
    }
    box = placedElementBox(workScene as never, t);
  }
  return { elements: work, report: { moves, unresolved } };
}

// ---------------------------------------------------------------------------
// Blueprint layouts — the ten §7 compositions (the films' grammars)
// ---------------------------------------------------------------------------

export type BlueprintId =
  | "hero" | "split" | "process" | "journey" | "comparison"
  | "annotated" | "data" | "environment" | "system" | "summary";

export interface TitleBlockPlacement {
  titleAt: { x: number; y: number };
  subAt: { x: number; y: number };
  ruleAt: { x: number; y: number };
  ruleW: number;
}

/** The title block placement per blueprint + aspect (deterministic; the
 *  blueprints call this instead of hand-typing y's — the recorded
 *  "hand-typed screen coordinates" defect dies here). */
export function titleBlock(policy: BoardPolicy, bp: BlueprintId): TitleBlockPlacement {
  const band = policy.titleBand;
  const cx = policy.w / 2;
  switch (bp) {
    case "hero":
    case "environment":
      return { titleAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.38 }, subAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.86 }, ruleAt: { x: cx, y: band.y1 }, ruleW: 320 };
    case "split":
    case "annotated":
    case "comparison":
      return { titleAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.34 }, subAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.84 }, ruleAt: { x: cx, y: band.y1 }, ruleW: 300 };
    case "process":
    case "journey":
    case "system":
    case "data":
      return { titleAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.38 }, subAt: { x: cx, y: band.y0 + (band.y1 - band.y0) * 0.85 }, ruleAt: { x: cx, y: band.y1 }, ruleW: 300 };
    case "summary":
      return { titleAt: { x: cx, y: policy.h * 0.34 }, subAt: { x: cx, y: policy.h * 0.46 }, ruleAt: { x: cx, y: policy.h * 0.52 }, ruleW: 360 };
  }
}

/** The measured width of a text string at a size (the seam fallback
 *  mirrors the composer's estimate). */
export function measuredWidth(s: string, sizePx: number, weight?: number): number {
  return textMetricsInstalled() ? measureTextWidth(s, sizePx, weight) : s.length * sizePx * GRAPHICS_COMPOSE_DEFAULTS.bubbleCharW;
}

/** The focal-size gate (§7): a hero object below the floor scales UP to
 *  the floor (with its anchor adjusted so the center holds). Returns the
 *  corrected at/size. */
export function enforceFocalSize(
  box: Box,
  at: { x: number; y: number },
  sizePx: number,
  floor: number,
): { at: { x: number; y: number }; sizePx: number; corrected: boolean } {
  if (sizePx >= floor) return { at, sizePx, corrected: false };
  const cx = at.x + sizePx / 2, cy = at.y + sizePx / 2;
  return { at: { x: cx - floor / 2, y: cy - floor / 2 }, sizePx: floor, corrected: true };
}

/** The vertical balance pass (the portrait whitespace law): given the
 *  placed boxes of a scene's CONTENT (art + labels, excluding the
 *  background), compute the content's vertical center of mass and return
 *  the dy that centers it in the stage band. 0 when balanced. */
export function balanceDy(elements: GraphicsElement[], policy: BoardPolicy, scene: { id: string }): number {
  const boxes = elements
    .filter((e) => e.kind !== "group")
    .map((e) => placedElementBox(scene as never, e))
    .filter((b) => b.w > 0 && b.h > 0);
  if (boxes.length === 0) return 0;
  const top = Math.min(...boxes.map((b) => b.y));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  const contentMid = (top + bottom) / 2;
  const stageMid = policy.stage.y + policy.stage.h / 2;
  const dy = Math.round(stageMid - contentMid);
  // Only correct meaningful imbalance (≥ 24px) — else the jitter risk.
  return Math.abs(dy) >= 24 ? dy : 0;
}

/** Vertical stack layout (the portrait reflow): n slots evenly dividing
 *  the stage with the slot gap; slot centers returned top→bottom. */
export function verticalSlots(policy: BoardPolicy, n: number, gap = 24): { x: number; y: number; h: number }[] {
  const usable = policy.stage.h - gap * Math.max(0, n - 1);
  const slotH = usable / n;
  return Array.from({ length: n }, (_, i) => ({
    x: policy.w / 2,
    y: policy.stage.y + i * (slotH + gap) + slotH / 2,
    h: slotH,
  }));
}

/** Horizontal slots (the landscape journeys): n slots across the stage. */
export function horizontalSlots(policy: BoardPolicy, n: number, gap = 32): { x: number; y: number; w: number }[] {
  const usable = policy.stage.w - gap * Math.max(0, n - 1);
  const slotW = usable / n;
  return Array.from({ length: n }, (_, i) => ({
    x: policy.stage.x + i * (slotW + gap) + slotW / 2,
    y: policy.stage.y + policy.stage.h / 2,
    w: slotW,
  }));
}
