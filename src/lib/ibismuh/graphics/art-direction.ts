// GFX-SPRINT-03 — the professional ART DIRECTION system (WP-02).
//
// ONE reusable theme law for every benchmark and every user production:
// a theme governs palettes, semantic colors, typography, stroke widths,
// radii, background treatments, motion character and transition behavior —
// and EVERY visual the film shows rides it (illustrations, labels, charts,
// connectors). Changing background colors alone is the recorded defect the
// sprint exists to kill: the theme here is a TOTAL design contract.
//
// The three house directions (the sprint's §5):
//   editorial     — refined typography, strong contrast, restrained accents,
//                   professional information hierarchy (TED-Ed / Vox law).
//   illustrated   — warm harmonious palettes, environmental storytelling,
//                   expressive object animation (Kurzgesagt law, original art).
//   cinematic     — deep navy surfaces, controlled luminous accents,
//                   technical precision, subtle depth grids (Apple keynote
//                   product-explainer law).
//
// PURE — no fs, no DOM, no clock, no randomness (the S64 law). Authoring-
// side only: builders compose SCENES through this module; the engine core
// (compose/frame/render) never imports it — zero engine behavior change.
// WCAG contrast: the relative-luminance law (WCAG 2.x definitions) lives
// HERE so every theme pairing is CHECKED, not eyeballed.
import type { GraphicsElement, GraphicsScene } from "./types";

// ---------------------------------------------------------------------------
// Color space — hex in, luminance out (WCAG 2.x relative luminance)
// ---------------------------------------------------------------------------

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** #rrggbb → linear-light channel triple (the WCAG sRGB transfer). Pure. */
function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG 2.x relative luminance of a #rrggbb color. Returns null for junk
 *  (callers decide — the tolerance law). Pure. */
export function relativeLuminance(hex: string): number | null {
  if (!HEX6.test(hex)) return null;
  const r = srgbToLinear(parseInt(hex.slice(1, 3), 16));
  const g = srgbToLinear(parseInt(hex.slice(3, 5), 16));
  const b = srgbToLinear(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio (L1+0.05)/(L2+0.05), ≥ 1. null on junk input. */
export function contrastRatio(fg: string, bg: string): number | null {
  const lf = relativeLuminance(fg);
  const lb = relativeLuminance(bg);
  if (lf === null || lb === null) return null;
  const hi = Math.max(lf, lb);
  const lo = Math.min(lf, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** The readable-pair law (Phase 8): body/label text ≥ 4.5:1 (WCAG AA for
 *  normal text); display/headline text ≥ 3:1 (AA large text). Returns the
 *  measured ratio so findings carry numbers, not adjectives. */
export function readablePair(fg: string, bg: string, role: "body" | "display"): { ratio: number; pass: boolean } | null {
  const ratio = contrastRatio(fg, bg);
  if (ratio === null) return null;
  return { ratio, pass: role === "body" ? ratio >= 4.5 : ratio >= 3 };
}

// ---------------------------------------------------------------------------
// The theme contract
// ---------------------------------------------------------------------------

/** The typography roles (Phase 8) — sizes for the 1920×1080 board; the
 *  portrait/square reflow scales them by the aspect policy (see
 *  composition.ts). Every size ≥ the 26px chart-label floor. */
export interface ArtTypography {
  displayPx: number;
  sectionPx: number;
  bodyPx: number;
  labelPx: number;
  captionPx: number;
  counterPx: number;
  weightDisplay: number;
  weightSection: number;
  weightBody: number;
}

export interface ArtPalette {
  bg: string;
  bgAlt: string;
  bgDeep: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accent2: string;
  good: string;
  warn: string;
  /** The subtle depth-grid stroke (cinematic law) — unused on flat themes. */
  grid: string;
  /** Illustration-specific semantic fills (the art law: recurring objects
   *  keep the SAME colors film-wide — the consistency rule). */
  art: {
    sun: string; sky: string; panel: string; cell: string; wire: string;
    dc: string; ac: string; house: string; leaf: string; ground: string;
    envelope: string; road: string; machine: string; vehicle: string;
    paper: string;
  };
}

export interface ArtMotion {
  /** The default enter duration multiplier (the theme's pacing voice). */
  enterMs: number;
  /** The stagger step between related entrances. */
  staggerMs: number;
  /** The settle overshoot amplitude for pop-family entrances (0..0.25). */
  overshoot: number;
}

export type BackgroundTreatment =
  | { kind: "flat"; color: string }
  | { kind: "gradient"; from: string; to: string; angleDeg: number };

export interface ArtTheme {
  id: "editorial" | "illustrated" | "cinematic";
  label: string;
  palette: ArtPalette;
  type: ArtTypography;
  stroke: { icon: number; shape: number; connector: number; art: number };
  /** The illustration corner-radius voice (bubbled cards, panels). */
  radius: number;
  background: BackgroundTreatment;
  motion: ArtMotion;
  /** The default native-transition boundary spec for the theme's films. */
  transition: { type: "crossfade" | "wiperight" | "wipeleft" | "slideleft" | "slideup"; frames: number };
}

// ---------------------------------------------------------------------------
// The three house themes — total design contracts, not palettes
// ---------------------------------------------------------------------------

export const EDITORIAL: ArtTheme = {
  id: "editorial",
  label: "Editorial — refined, high-contrast, restrained",
  palette: {
    bg: "#f7f4ee", bgAlt: "#efe9df", bgDeep: "#1a1c22",
    ink: "#14161c", inkSoft: "#4c5464",
    accent: "#c2410c", accent2: "#0f766e",
    good: "#15803d", warn: "#b45309",
    grid: "#d8d2c6",
    art: {
      sun: "#f59e0b", sky: "#dbeafe", panel: "#1e3a5f", cell: "#3b82f6",
      wire: "#57534e", dc: "#c2410c", ac: "#0f766e", house: "#57534e",
      leaf: "#4d7c0f", ground: "#e7e5e4", envelope: "#fbbf24",
      road: "#44403c", machine: "#78716c", vehicle: "#c2410c",
      paper: "#fefcf9",
    },
  },
  type: {
    displayPx: 88, sectionPx: 58, bodyPx: 40, labelPx: 30, captionPx: 28,
    counterPx: 132, weightDisplay: 800, weightSection: 700, weightBody: 500,
  },
  stroke: { icon: 2, shape: 5, connector: 4, art: 1.6 },
  radius: 14,
  background: { kind: "flat", color: "#f7f4ee" },
  motion: { enterMs: 550, staggerMs: 160, overshoot: 0.06 },
  transition: { type: "crossfade", frames: 12 },
};

export const ILLUSTRATED: ArtTheme = {
  id: "illustrated",
  label: "Illustrated Educational — warm, harmonious, environmental",
  palette: {
    bg: "#fdf6e9", bgAlt: "#fbead0", bgDeep: "#3d2f1e",
    ink: "#3d2f1e", inkSoft: "#7c6a54",
    // GFX-SPRINT-03 QA fix — the accent is display-text ink too: 2.79:1
    // failed the audit; this burnt orange passes at 4.38:1 on cream.
    accent: "#bf5312", accent2: "#2a7f62",
    good: "#2a7f62", warn: "#d97706",
    grid: "#eaddc7",
    art: {
      sun: "#f5b301", sky: "#cfe8f7", panel: "#2b4a6f", cell: "#4f8fd9",
      wire: "#8a5a2b", dc: "#e8752a", ac: "#2a7f62", house: "#8a5a2b",
      leaf: "#7fb069", ground: "#e5c99a", envelope: "#f2c14e",
      road: "#5c5247", machine: "#a3703f", vehicle: "#d95d39",
      paper: "#fffaf0",
    },
  },
  type: {
    displayPx: 84, sectionPx: 56, bodyPx: 40, labelPx: 30, captionPx: 28,
    counterPx: 128, weightDisplay: 800, weightSection: 700, weightBody: 500,
  },
  stroke: { icon: 2, shape: 6, connector: 5, art: 1.8 },
  radius: 18,
  background: { kind: "gradient", from: "#fdf6e9", to: "#fbead0", angleDeg: 120 },
  motion: { enterMs: 620, staggerMs: 220, overshoot: 0.1 },
  transition: { type: "wiperight", frames: 12 },
};

export const CINEMATIC: ArtTheme = {
  id: "cinematic",
  label: "Cinematic Technology — deep navy, luminous, precise",
  palette: {
    bg: "#0b1530", bgAlt: "#101d3f", bgDeep: "#060d20",
    ink: "#e6edff", inkSoft: "#8fa3c8",
    accent: "#22d3ee", accent2: "#8b5cf6",
    good: "#4ade80", warn: "#fbbf24",
    grid: "#1c2c55",
    art: {
      sun: "#fbbf24", sky: "#16234a", panel: "#1e3a8a", cell: "#38bdf8",
      wire: "#64748b", dc: "#22d3ee", ac: "#4ade80", house: "#94a3b8",
      leaf: "#34d399", ground: "#101d3f", envelope: "#fbbf24",
      road: "#334155", machine: "#64748b", vehicle: "#f97316",
      paper: "#f1f5f9",
    },
  },
  type: {
    displayPx: 86, sectionPx: 56, bodyPx: 38, labelPx: 30, captionPx: 28,
    counterPx: 130, weightDisplay: 800, weightSection: 700, weightBody: 500,
  },
  stroke: { icon: 2, shape: 5, connector: 4, art: 1.5 },
  radius: 12,
  background: { kind: "gradient", from: "#0b1530", to: "#101d3f", angleDeg: 135 },
  motion: { enterMs: 560, staggerMs: 180, overshoot: 0.07 },
  transition: { type: "crossfade", frames: 12 },
};

/** The closed theme registry — the ONE table (every consumer cites it). */
export const ART_THEMES: Readonly<Record<ArtTheme["id"], ArtTheme>> = {
  editorial: EDITORIAL,
  illustrated: ILLUSTRATED,
  cinematic: CINEMATIC,
};

// ---------------------------------------------------------------------------
// Background treatment — the theme's scene background as engine elements
// ---------------------------------------------------------------------------

/** The scene background elements for one theme: the base (flat color or a
 *  full-bleed gradient rect — the additive shape gradient) plus the
 *  cinematic depth grid (subtle rule lines under the content). The scene's
 *  `background` field stays the BASE color (the engine paints it first);
 *  the gradient rect rides above it, under everything else. */
export function themeBackgroundElements(
  theme: ArtTheme,
  doc: { width: number; height: number },
): GraphicsElement[] {
  const els: GraphicsElement[] = [];
  if (theme.background.kind === "gradient") {
    els.push({
      id: "bg-grad",
      kind: "shape",
      at: { x: doc.width / 2, y: doc.height / 2, scale: 1, rotateDeg: 0 },
      shape: {
        kind: "rect", w: doc.width, h: doc.height,
        stroke: theme.background.from, strokeWidth: 0,
        gradient: { from: theme.background.from, to: theme.background.to, angleDeg: theme.background.angleDeg },
      },
      enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    });
  }
  if (theme.id === "cinematic") {
    // The subtle depth grid — the technical-precision voice, as ONE
    // polyline (the elementsPerScene wall is precious: a background may
    // never cost the budget a scene's cast needs). The rules are vertical
    // lines every 160px; the segments joining them trace at y = −12, OFF
    // the board — the camera can never reveal them (zoom ≥ 1 is the
    // world→screen law), so the rules render as clean verticals.
    const pts: { x: number; y: number }[] = [];
    const offY = -12;
    let x = 160;
    let down = true;
    while (x < 1920) {
      pts.push({ x, y: down ? 1080 : 0 });
      pts.push({ x, y: down ? 0 : 1080 });
      pts.push({ x, y: offY });
      x += 160;
      down = !down;
      pts.push({ x, y: offY });
    }
    els.push({
      id: "bg-grid",
      kind: "shape",
      at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
      shape: { kind: "polyline", points: pts, stroke: theme.palette.grid, strokeWidth: 1.5 },
      enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
      opacity: 0.3,
    });
  }
  return els;
}

/** The theme's scene factory — background color + treatment elements + the
 *  theme id, ONE law so no scene hand-rolls its background. `dims` rides
 *  the doc surface (the gradient rect must cover THE board — portrait and
 *  square are real surfaces, never a scaled landscape canvas). */
export function themedScene(
  theme: ArtTheme,
  spec: Omit<GraphicsScene, "background" | "elements"> & { elements: GraphicsElement[] },
  dims?: { width: number; height: number },
): GraphicsScene {
  const bgEls = themeBackgroundElements(theme, dims ?? { width: 1920, height: 1080 });
  return {
    ...spec,
    background: theme.palette.bg,
    elements: [...bgEls, ...spec.elements],
  };
}

// ---------------------------------------------------------------------------
// The themed element vocabulary — the ONE voice every film speaks
// ---------------------------------------------------------------------------

/** A themed headline. Text anchors CENTER (the compose text law). */
export function themeHeadline(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  opts?: { sizePx?: number; color?: string; delayMs?: number; align?: "left" | "center" | "right" },
): GraphicsElement {
  return {
    id, kind: "headline",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    text: {
      text, sizePx: opts?.sizePx ?? theme.type.displayPx,
      weight: theme.type.weightDisplay,
      color: opts?.color ?? theme.palette.ink,
      align: opts?.align ?? "center",
    },
    enter: { kind: "rise", durationMs: theme.motion.enterMs, delayMs: opts?.delayMs ?? 0, ease: "ease-out" },
  };
}

/** A themed section heading. */
export function themeSection(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  opts?: { sizePx?: number; color?: string; delayMs?: number; align?: "left" | "center" | "right" },
): GraphicsElement {
  return {
    id, kind: "headline",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    text: {
      text, sizePx: opts?.sizePx ?? theme.type.sectionPx,
      weight: theme.type.weightSection,
      color: opts?.color ?? theme.palette.ink,
      align: opts?.align ?? "center",
    },
    enter: { kind: "rise", durationMs: theme.motion.enterMs, delayMs: opts?.delayMs ?? 0, ease: "ease-out" },
  };
}

/** A themed body/subhead line (the supporting explanation role). */
export function themeBody(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  opts?: { sizePx?: number; color?: string; delayMs?: number; align?: "left" | "center" | "right" },
): GraphicsElement {
  return {
    id, kind: "subhead",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    text: {
      text, sizePx: opts?.sizePx ?? theme.type.bodyPx,
      weight: theme.type.weightBody,
      color: opts?.color ?? theme.palette.inkSoft,
      align: opts?.align ?? "center",
    },
    enter: { kind: "fade", durationMs: theme.motion.enterMs * 0.8, delayMs: opts?.delayMs ?? 0, ease: "ease-out" },
  };
}

/** A themed diagram label (small, attached to art). */
export function themeLabel(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  opts?: { color?: string; delayMs?: number; sizePx?: number },
): GraphicsElement {
  return {
    id, kind: "subhead",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    text: {
      text, sizePx: opts?.sizePx ?? theme.type.labelPx,
      weight: 700,
      color: opts?.color ?? theme.palette.ink,
      align: "center",
    },
    enter: { kind: "fade", durationMs: 360, delayMs: opts?.delayMs ?? 0, ease: "ease-out" },
  };
}

/** A themed caption (source attribution, disclosures). Always ≥ captionPx
 *  with the AA-checked inkSoft ink. */
export function themeCaption(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  opts?: { delayMs?: number },
): GraphicsElement {
  return {
    id, kind: "subhead",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    text: {
      text, sizePx: theme.type.captionPx,
      weight: theme.type.weightBody,
      color: theme.palette.inkSoft,
      align: "center",
    },
    enter: { kind: "fade", durationMs: 420, delayMs: opts?.delayMs ?? 0, ease: "ease-out" },
  };
}

/** A themed accent rule (the editorial device: a short bar under titles). */
export function themeRule(
  theme: ArtTheme,
  id: string,
  at: { x: number; y: number },
  w: number,
  color?: string,
  delayMs = 0,
): GraphicsElement {
  return {
    id, kind: "shape",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    shape: { kind: "line", w, stroke: color ?? theme.palette.accent, strokeWidth: theme.stroke.shape },
    enter: { kind: "wipe", durationMs: 480, delayMs, ease: "ease-out" },
  };
}

/** A themed callout — bubble colors ride the theme so the cinematic dark
 *  surface gets a dark bubble, the light themes a light one (the recorded
 *  "purple caption on navy" defect dies here: inkSoft-on-bg is CHECKED by
 *  the contrast battery). */
export function themeCallout(
  theme: ArtTheme,
  id: string,
  text: string,
  at: { x: number; y: number },
  pointsAt: { x: number; y: number },
  delayMs = 0,
): GraphicsElement {
  const dark = theme.id === "cinematic";
  return {
    id, kind: "callout",
    at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    callout: {
      text, pointsAt,
      ...(dark ? { bubbleColor: theme.palette.bgAlt, textColor: theme.palette.ink } : {}),
    },
    enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" },
  };
}

// ---------------------------------------------------------------------------
// The theme verification sweep — every pairing the themes ship must pass
// ---------------------------------------------------------------------------

export interface ThemeContrastFinding {
  theme: ArtTheme["id"];
  pair: string;
  role: "body" | "display";
  ratio: number;
  pass: boolean;
}

/** Check every reader-facing pairing each theme ships. Pure. */
export function auditThemeContrast(): ThemeContrastFinding[] {
  const out: ThemeContrastFinding[] = [];
  for (const theme of Object.values(ART_THEMES)) {
    const pairs: [string, string, string, "body" | "display"][] = [
      ["ink-on-bg", theme.palette.ink, theme.palette.bg, "body"],
      ["inkSoft-on-bg", theme.palette.inkSoft, theme.palette.bg, "body"],
      ["accent-on-bg", theme.palette.accent, theme.palette.bg, "display"],
      ["ink-on-bgAlt", theme.palette.ink, theme.palette.bgAlt, "body"],
      ["ink-on-bubble", theme.palette.ink, theme.id === "cinematic" ? theme.palette.bgAlt : "#ffffff", "body"],
    ];
    for (const [pair, fg, bg, role] of pairs) {
      const r = readablePair(fg, bg, role);
      if (r !== null) out.push({ theme: theme.id, pair, role, ratio: Math.round(r.ratio * 100) / 100, pass: r.pass });
    }
  }
  return out;
}
