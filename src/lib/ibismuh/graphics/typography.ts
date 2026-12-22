// GFX-SPRINT-03 — the TYPOGRAPHY AND READABILITY system (WP-08).
//
// The professional hierarchy (display → section → body → label → caption)
// is owned by the themes (art-direction.ts); THIS module owns the MEASURED
// side: real glyph-table word wrapping, shrink-to-fit with a floor, safe
// clipping checks. No accidental clipping, no inappropriate compression,
// adequate contrast (the contrast law lives in art-direction.ts and is
// enforced by the battery).
//
// Wrapping rides layout.ts's ONE metric seam (measureTextWidth — the real
// glyph table when installed, the char-ratio fallback otherwise): the same
// numbers the composer draws with are the numbers the wrap plans with.
//
// PURE — no fs, no DOM, no clock, no randomness.
import { measureTextWidth, textMetricsInstalled } from "./layout";

/** Wrap one line to a max width at a size (greedy word fill; a single
 *  word longer than the max stays on its own line — never broken mid-word,
 *  never silently dropped). Deterministic. */
export function wrapText(text: string, maxWidthPx: number, sizePx: number, weight?: number): string[] {
  const width = (s: string) =>
    textMetricsInstalled() ? measureTextWidth(s, sizePx, weight) : s.length * sizePx * 0.6;
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) { out.push(""); continue; }
    let line = "";
    for (const w of words) {
      const candidate = line === "" ? w : `${line} ${w}`;
      if (width(candidate) <= maxWidthPx || line === "") {
        line = candidate;
      } else {
        out.push(line);
        line = w;
      }
    }
    if (line !== "") out.push(line);
  }
  return out;
}

export interface FitTextResult {
  lines: string[];
  sizePx: number;
  shrunk: boolean;
}

/** Shrink-to-fit: the largest size ≥ floorPx whose wrapped height
 *  (lines × size × 1.25) fits maxH and every line fits maxW. Never below
 *  the floor — instead returns the floor result with `fits: false` so the
 *  CALLER (the composition engine) reports the failure and reflows.
 *  Deterministic (linear scan downward in 2px steps from the requested
 *  size — bounded and honest). */
export function fitText(text: string, opts: {
  maxW: number; maxH: number; startPx: number; floorPx: number; weight?: number;
}): FitTextResult & { fits: boolean } {
  const floor = Math.max(12, opts.floorPx);
  let size = Math.max(floor, Math.min(opts.startPx, 288));
  for (; size >= floor; size -= 2) {
    const lines = wrapText(text, opts.maxW, size, opts.weight);
    const h = lines.length * size * 1.25;
    const widest = Math.max(...lines.map((l) =>
      textMetricsInstalled() ? measureTextWidth(l, size, opts.weight) : l.length * size * 0.6), 0);
    if (widest <= opts.maxW && h <= opts.maxH) {
      return { lines, sizePx: size, shrunk: size < opts.startPx, fits: true };
    }
  }
  // The floor: report the honest failure (the caller must reflow or
  // shorten — never render clipped).
  const lines = wrapText(text, opts.maxW, floor, opts.weight);
  return { lines, sizePx: floor, shrunk: true, fits: false };
}

/** The composed box of a wrapped text block (centered on `at` — the
 *  compose text anchor law) so collision checks measure the REAL
 *  multi-line extent. */
export function wrappedTextBox(lines: string[], sizePx: number, weight: number, align: "left" | "center" | "right", at: { x: number; y: number }): { x: number; y: number; w: number; h: number } {
  const width = (s: string) =>
    textMetricsInstalled() ? measureTextWidth(s, sizePx, weight) : s.length * sizePx * 0.6;
  const widest = Math.max(...lines.map(width), 0);
  const h = lines.length * sizePx * 1.25;
  const x = align === "left" ? at.x : align === "right" ? at.x - widest : at.x - widest / 2;
  return { x, y: at.y - h / 2, w: widest, h };
}

/** Render a wrapped text block as ONE text element (lines joined by \n —
 *  the compose text law: \n is the line break). */
export function wrappedTextElement(base: {
  id: string; kind: "headline" | "subhead" | "bullet";
  at: { x: number; y: number };
  lines: string[]; sizePx: number; weight: number; color: string;
  align: "left" | "center" | "right";
  enter: { kind: "fade" | "rise" | "slide" | "pop"; durationMs: number; delayMs: number; ease: "ease-out" | "linear" | "ease-in-out" | "pop" };
}): import("./types").GraphicsElement {
  return {
    id: base.id,
    kind: base.kind,
    at: { x: base.at.x, y: base.at.y, scale: 1, rotateDeg: 0 },
    text: { text: base.lines.join("\n"), sizePx: base.sizePx, weight: base.weight, color: base.color, align: base.align },
    enter: base.enter,
  };
}
