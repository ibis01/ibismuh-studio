// WB-04a — the Hershey Roman Simplex centerline family (the second glyph
// table family, per the WB-04a roadmap module plan: glyphs.ts carries the
// Caveat OUTLINE family, glyphs-hershey.ts carries this CENTERLINE family).
//
// What this module is: the typed runtime surface over the GENERATED table —
// glyph lookup with a LOUD missing-glyph refusal, the Latin-script gate,
// and the measured em-normalization constants the layout rides. It never
// parses the raw corpus (the generator is the only corpus reader) and it
// never falls back silently: a character the centerline mode cannot write
// is a typed refusal, never a wipe (the marker wipe remains the LEGACY
// default for assets that did not opt into centerline mode).
//
// Pure module law: no fs, no DOM, no clock, no randomness.

import { HERSHEY_TABLE, HERSHEY_TABLE_SHA256 } from "./glyphs-hershey";
import type { HersheyGlyphRow } from "./glyphs-hershey";

/** The measured em-normalization constants (the generator records them from
 *  the corpus: the flat-bottom caps sit on baseline y=9 in the corpus's
 *  y-down cell, the cap height is 21 units, and the em is the cap height
 *  normalized at the standard 0.70 cap/em ratio → 30 units). The battery
 *  pins all three: they are the layout's ONLY vertical truth. */
export const HERSHEY_BASELINE_Y = HERSHEY_TABLE.baselineY;
export const HERSHEY_CAP_HEIGHT = HERSHEY_TABLE.capHeight;
export const HERSHEY_UPEM = HERSHEY_TABLE.upem;

export type { HersheyGlyphRow };

/** The typed refusal vocabulary for the centerline mode. The codes ride the
 *  engine's refusal conventions (stable machine-readable strings in the
 *  message, a typed class the caller can catch and surface). */
export class HersheyGlyphMissingError extends Error {
  readonly code = "GLYPH_MISSING";
  readonly char: string;
  constructor(char: string) {
    super(
      `GLYPH_MISSING: the Hershey Roman Simplex centerline table has no glyph for ${JSON.stringify(char)} — centerline ("hand") text refuses loudly instead of falling back to a wipe; use a covered character or switch the asset to the outline/marker mode`
    );
    this.name = "HersheyGlyphMissingError";
    this.char = char;
  }
}

export class HersheyUnsupportedScriptError extends Error {
  readonly code = "UNSUPPORTED_SCRIPT";
  readonly sample: string;
  constructor(sample: string) {
    super(
      `UNSUPPORTED_SCRIPT: centerline ("hand") text is Latin-only for this face — the first out-of-range span is ${JSON.stringify(sample.slice(0, 8))} (control characters and scripts beyond the Latin range refuse here; Latin-1 letters fall through to the glyph lookup and refuse as GLYPH_MISSING); the multi-language strategy decision stays with the operator (the recorded T09 open decision), so this refuses loudly instead of rendering a wrong or empty board`
    );
    this.name = "HersheyUnsupportedScriptError";
    this.sample = sample;
  }
}

/** One glyph's strokes in glyph units, y-down relative to the BASELINE
 *  (the cell's measured baseline offset already subtracted), in the
 *  corpus's authored pen-stroke order. */
export interface HersheyGlyph {
  char: string;
  strokes: { x: number; y: number }[][];
  advance: number;
}

/** The glyph for one ASCII character — LOUD refusal on a missing glyph. */
export function hersheyGlyphFor(char: string): HersheyGlyph {
  const row = HERSHEY_TABLE.glyphs.get(char);
  if (!row) throw new HersheyGlyphMissingError(char);
  return {
    char: row.char,
    strokes: row.strokes.map((s) => s.map(([x, y]) => ({ x, y: y - HERSHEY_BASELINE_Y }))),
    advance: row.advance,
  };
}

/** The table's coverage test (no refusal — the callers that need a boolean
 *  probe, e.g. wrap planning, use it; the layout itself still refuses). */
export function hersheyCovers(char: string): boolean {
  return HERSHEY_TABLE.glyphs.has(char);
}

/** The Latin-script gate: printable ASCII (32–126) rides the table; Latin-1
 *  supplement characters (128–255 — é, µ, § …) are LATIN but uncovered by
 *  this face, so they fall through to the glyph lookup and refuse with the
 *  typed GLYPH_MISSING (the precise diagnosis); anything else — control
 *  characters or scripts beyond the Latin range (CJK, Arabic …) — refuses
 *  with UNSUPPORTED_SCRIPT. The operator's recorded open decision (T09)
 *  governs the multi-language strategy; nothing ever degrades silently. */
export function assertLatinScript(text: string): void {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? NaN;
    if (Number.isFinite(code) && code >= 32 && code <= 255) {
      continue; // Latin range (printable ASCII rides the table; 128–255 → glyph lookup)
    }
    throw new HersheyUnsupportedScriptError(text);
  }
}

/** The table identity — provenance riding the runtime surface (the battery
 *  pins the generated content hash; the provenance doc pins the corpus). */
export const HERSHEY_FONT_ID = HERSHEY_TABLE.fontId;
export { HERSHEY_TABLE_SHA256 as HERSHEY_TABLE_CONTENT_SHA256 };
