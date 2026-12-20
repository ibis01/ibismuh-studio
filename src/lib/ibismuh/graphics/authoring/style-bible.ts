// GFX-SPRINT-05 — the style bible / art-direction compiler (Phase 5).
//
// ONE visual identity for a production: the semantic palette tokens, the
// typography hierarchy, the light direction, the stroke and shadow laws.
// Every asset and every scene resolves its colors THROUGH the bible —
// nothing hand-picks a hex outside a token (WP-05A: all scenes inherit a
// consistent visual identity).
//
// The Phase-5 token set (verbatim):
//   outline #142D4E · solarSurface #2864A8 · vegetation #319C95 ·
//   sunlight #FFC857 · chargeAccent #E87861 · building #F7E9CF ·
//   sky #A8D8EA
//
// Controlled lighter/darker variants are DERIVED from the base tokens by
// pure channel math (+ − × ÷ and Math.round — the determinism laws), never
// authored by hand. Light comes from UPPER LEFT (the shared shade-side
// law), matching lightDirection (−0.7, −0.7).
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { ValidationSeverity } from "./validation";
import type { ArtDirectionSpec, TypographySpec } from "./contracts";

export interface StyleIssue {
  code: string;
  severity: ValidationSeverity;
  path: string;
  message: string;
}

/** The Phase-5 semantic palette — ONE source. */
export const DEFAULT_PALETTE: Readonly<Record<string, string>> = {
  outline: "#142D4E",
  solarSurface: "#2864A8",
  vegetation: "#319C95",
  sunlight: "#FFC857",
  chargeAccent: "#E87861",
  building: "#F7E9CF",
  sky: "#A8D8EA",
};

export type PaletteToken = keyof typeof DEFAULT_PALETTE | (string & {});

const DEFAULT_TYPOGRAPHY: TypographySpec = {
  primaryTitlePx: 72,
  secondaryTitlePx: 52,
  technicalLabelPx: 36,
  captionPx: 28,
  labelInk: "#142D4E",
  family: "bundled-house-sans",
};

/** The Phase-5 design defaults at 1920×1080. */
export function defaultArtDirection(): ArtDirectionSpec {
  return {
    version: 1,
    palette: { ...DEFAULT_PALETTE },
    typography: { ...DEFAULT_TYPOGRAPHY },
    strokeScale: 1,
    lightDirection: [-0.7, -0.7],
    perspective: "oblique",
    shadowOpacity: 0.16,
    spacingUnit: 8,
    safeMarginPx: 64,
  };
}

// ---------------------------------------------------------------------------
// Pure hex channel math (the controlled-variant law)
// ---------------------------------------------------------------------------

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (m === null) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function toHex(rgb: readonly [number, number, number]): string {
  const c = (v: number): string => {
    const clamped = Math.max(0, Math.min(255, Math.round(v)));
    return clamped.toString(16).padStart(2, "0");
  };
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

/** Linear mix of two hex colors (t = 0 → a, t = 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (pa === null || pb === null) return a;
  const out: [number, number, number] = [
    pa[0] + (pb[0] - pa[0]) * t,
    pa[1] + (pb[1] - pa[1]) * t,
    pa[2] + (pb[2] - pa[2]) * t,
  ];
  return toHex(out);
}

/** A controlled LIGHTER variant: the base pulled toward white by t. */
export function lighten(hex: string, t: number): string {
  return mixHex(hex, "#ffffff", t);
}

/** A controlled DARKER variant: the base pulled toward the outline ink by
 *  t (shades stay in the palette's family — never toward pure black). */
export function darken(hex: string, t: number, outlineInk = DEFAULT_PALETTE.outline): string {
  return mixHex(hex, outlineInk, t);
}

// ---------------------------------------------------------------------------
// Token resolution
// ---------------------------------------------------------------------------

/** Resolve "@token" references or literal #rrggbb through the bible.
 *  Unknown tokens return the outline ink (visible, never a crash). */
export function resolveColor(style: ArtDirectionSpec, tokenOrHex: string): string {
  if (tokenOrHex.startsWith("@")) {
    const token = tokenOrHex.slice(1);
    const base = style.palette[token];
    if (base !== undefined) return base.toLowerCase();
    return DEFAULT_PALETTE.outline.toLowerCase();
  }
  return tokenOrHex.toLowerCase();
}

/** Resolve + shade: "@token:light:0.25" → the token pulled toward white by
 *  0.25; "@token:dark:0.3" → pulled toward the outline ink. The controlled
 *  variant grammar asset layers use. */
export function resolveShade(style: ArtDirectionSpec, ref: string): string {
  const parts = ref.split(":");
  const base = resolveColor(style, parts[0]);
  if (parts.length < 3) return base;
  const t = Number(parts[2]);
  if (!Number.isFinite(t) || t <= 0) return base;
  if (parts[1] === "light") return lighten(base, Math.min(1, t));
  if (parts[1] === "dark") return darken(base, Math.min(1, t), resolveColor(style, "@outline"));
  return base;
}

// ---------------------------------------------------------------------------
// Validation (the WP-05A consistency gate)
// ---------------------------------------------------------------------------

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function validateArtDirection(style: ArtDirectionSpec): StyleIssue[] {
  const issues: StyleIssue[] = [];
  const err = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "error", path, message });
  };
  const warn = (code: string, path: string, message: string): void => {
    issues.push({ code, severity: "warning", path, message });
  };
  if (style.version !== 1) {
    err("STYLE-001", "version", `style version ${String(style.version)} is not 1`);
  }
  for (const [token, value] of Object.entries(style.palette)) {
    if (!HEX_RE.test(value)) {
      err("STYLE-002", `palette.${token}`, `"${value}" is not #rrggbb`);
    }
  }
  for (const key of ["primaryTitlePx", "secondaryTitlePx", "technicalLabelPx", "captionPx"] as const) {
    const v = style.typography[key];
    if (!Number.isFinite(v) || v < 12 || v > 288) {
      err("STYLE-003", `typography.${key}`, `${String(v)} leaves the readable size band [12, 288]`);
    }
  }
  if (!HEX_RE.test(style.typography.labelInk)) {
    err("STYLE-004", "typography.labelInk", "label ink must be #rrggbb");
  }
  if (!Number.isFinite(style.strokeScale) || style.strokeScale <= 0 || style.strokeScale > 8) {
    err("STYLE-005", "strokeScale", "strokeScale must be finite in (0, 8]");
  }
  const [lx, ly] = style.lightDirection;
  if (!Number.isFinite(lx) || !Number.isFinite(ly) || (lx === 0 && ly === 0)) {
    err("STYLE-006", "lightDirection", "lightDirection must be a finite non-zero vector");
  }
  // The upper-left law (Phase 5) — a warning, not a refusal: a scene may
  // deliberately vary, but the PRODUCTION default must flag.
  if (!(lx < 0 && ly < 0)) {
    warn("STYLE-007", "lightDirection", "light does not come from the upper left — the production default is (−, −)");
  }
  if (!Number.isFinite(style.shadowOpacity) || style.shadowOpacity < 0 || style.shadowOpacity > 1) {
    err("STYLE-008", "shadowOpacity", "shadowOpacity must be in [0, 1]");
  } else if (style.shadowOpacity < 0.12 || style.shadowOpacity > 0.22) {
    warn("STYLE-009", "shadowOpacity", `${style.shadowOpacity} leaves the Phase-5 design band [0.12, 0.22]`);
  }
  if (!Number.isFinite(style.spacingUnit) || style.spacingUnit <= 0) {
    err("STYLE-010", "spacingUnit", "spacingUnit must be finite > 0");
  }
  if (!Number.isFinite(style.safeMarginPx) || style.safeMarginPx < 0) {
    err("STYLE-011", "safeMarginPx", "safeMarginPx must be finite ≥ 0");
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Stroke + spacing helpers (the shared illustration grammar)
// ---------------------------------------------------------------------------

/** Outer contour stroke width at 1920×1080 (Phase 5: ~3–5 px), scaled by
 *  the style's strokeScale. */
export function outerStroke(style: ArtDirectionSpec): number {
  return 4 * style.strokeScale;
}

/** Internal detail stroke width (Phase 5: ~1.5–3 px). */
export function innerStroke(style: ArtDirectionSpec): number {
  return 2 * style.strokeScale;
}

/** Snap a length to the spacing grid (the 8 px unit law, design-level). */
export function snapSpacing(style: ArtDirectionSpec, v: number): number {
  const unit = style.spacingUnit;
  return Math.round(v / unit) * unit;
}
