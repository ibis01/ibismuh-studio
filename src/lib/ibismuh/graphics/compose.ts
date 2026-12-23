// G1.3 — the graphics composer: static skeleton + ONE applier (S120 §5 /
// Part B). The wb-page.ts seam law applied to the graphics grammar:
//
//   the renderer rasterizes frameAt() through THESE artifacts; the editor
//   plays back frameAt() through THE SAME artifacts. One compose, one
//   applier, two callers — there is no second implementation to drift.
//
// The three artifacts, mirroring whiteboard/wb-page.ts exactly:
//   composeGraphicsScene(scene, doc) → the static HTML/SVG skeleton: the
//     background, one <g id="ge-{id}"> per element in doc order, every
//     piece of per-frame-reactive geometry baked into data-* attributes,
//     static attributes carrying the PLACED state (the poster frame — the
//     applier corrects before any capture).
//   graphicsFramePayload(frame) → the frame truth, serialized for the
//     page (frameAt's GraphicsFrameState, verbatim per element).
//   APPLY_GRAPHICS_FRAME_FN → the ONE applier, a set-only DOM function
//     evaluated by renderer (page.evaluate) and editor (iframe eval)
//     alike. NO CSS animation anywhere — every frame applied by JS
//     (the determinism law, wb-page.ts verbatim).
//
// THE REVEAL CHANNEL — one mechanism per element (the G1.2 contract:
// "wipe/grow/draw expose the reveal-progress channel the composer
// interprets per payload"):
//   bar/barChart → the payload's native mechanism, bar LENGTHS, always
//     baked (progress 1 = full bars; any progress-driving motion —
//     wipe enter, grow exit, emphasis re-trace — modulates them).
//   icon → stroke-dash along the path arc length (svg.ts#pathSegments →
//     totalLength — the S64 geometry, reused, never a second parser),
//     always baked.
//   shape → the FIRST progress-driving motion in slot order (enter →
//     exit → emphasis) picks the mechanism: wipe → a baked clip rect
//     reveals left→right; grow → the shape geometry scales from zero;
//     draw → the outline dashes on (fill appears at progress 1 — the
//     fill-after-outline law). No progress-driving motion → none.
//   text kinds / counter / callout → no mechanism (their legal motion
//     sets drive opacity/offset/scale/count only).
//
// RECORDED v1 DECISIONS (receipts to tune; the names are the contract —
// GRAPHICS_COMPOSE_DEFAULTS is the ONE table):
//   - compose-time defaults: sizePx 48, weight 700, ink #111111, icon
//     strokeWidth 4, shape strokeWidth 4, callout size 28, align center,
//     chart box = ½ surface centered on `at` (types.ts' own comments —
//     the validator clamps, the composer defaults).
//   - bar color is the ink (a per-bar palette is a design-doc slice);
//     bar labels carry the payload unit after the label.
//   - text renders explicit \n lines via tspans; auto-wrap is a design
//     slice, not a drive-by. dominant-baseline centers the block on the
//     anchor; align maps to text-anchor (left→start, center→middle,
//     right→end).
//   - an ABSENT payload composes as an empty element (the validator
//     warned; parse never refuses — the Part F law).
//   - group children nest INSIDE the group's <g> (the group's frame
//     transform/opacity composes with each child's — SVG multiplies
//     subtree opacity for free). Children ride the group's children-array
//     order; an element claimed by two groups lives in the LAST claim
//     (validator dedupes within one group only — recorded semantics).
//   - no camera: graphics is a peer lane; the W5 camera layer stays the
//     whiteboard's. The doc clock IS the timeline.
//   - the applier is IDEMPOTENT BY CONSTRUCTION: every write is an
//     absolute set on a static node — it creates no elements, reads no
//     layout (the W1 getBBox lesson), touches no wall clock, draws no
//     randomness. Full DOM idempotence rides the G1.10 benchmark's
//     frame-hash pin; the unit pins hold the construction laws.
//
// SECURITY (the hostile-icon pin): icon path data is sanitized with
// svg.ts#sanitizeSvg FIRST (payload markup stripped from the d string
// itself), then HTML-attribute-escaped (the hard gate — an escaped value
// cannot break out of its attribute context, ever). Validation counted
// commands on the raw d; the rendered path is the sanitized remainder —
// the budget was an upper bound, sanitize only removes hostile junk.
//
// PURE — no fs, no DOM execution, no clock, no randomness (the S64 law):
// this module builds STRINGS; the DOM owns execution. Leaf-module law:
// imports the grammar (types.ts), the frame truth (frame.ts), the metric
// seam's font-stack constant (layout.ts — the drawn family, Phase 7) and
// two whiteboard siblings (svg) — never the reverse.
// Slice A — kernel-owned shared primitives (never a whiteboard import).
import {
  sanitizeSvg,
  pathSegments,
  totalLength,
} from "../render-kernel/svg";
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "./types";
import type { GraphicsFrameState } from "./frame";
import { GRAPHICS_MOTION_SEMANTICS } from "./frame";
// Phase 7 — the drawn font stack rides layout.ts's ONE constant (the
// metric seam names what the boxes must model; a second stack string
// here would drift from the receipt's family). Same bytes on write —
// the constant IS the literal this rule always carried.
import { GRAPHICS_TEXT_FONT_STACK, measureTextWidth, textMetricsInstalled } from "./layout";

// ---------------------------------------------------------------------------
// The compose-time defaults — ONE table, cited by the skeleton and the pins
// ---------------------------------------------------------------------------

export const GRAPHICS_COMPOSE_DEFAULTS = {
  /** Text font size when the payload omits sizePx (types.ts comment). */
  sizePx: 48,
  /** Text weight when the payload omits weight (types.ts comment). */
  weight: 700,
  /** The default ink — text fill, bar fill, icon stroke, shape stroke. */
  ink: "#111111",
  /** Icon stroke width when the payload omits it. */
  iconStrokeWidth: 4,
  /** Shape stroke width when the payload omits it. */
  shapeStrokeWidth: 4,
  /** Callout bubble text size (callouts are annotations, not headlines). */
  calloutSizePx: 28,
  /** Chart box = this fraction of the surface, centered on `at`. */
  chartBoxFraction: 0.5,
  /** Bar label font size — GFX-A08 (sprint 01): 26px at 1080p (the
   * readability correction; the v1 20px measured below every target). */
  barLabelSizePx: 26,
  /** Gap between the chart baseline and its labels. */
  barLabelGapPx: 24,
  /** Bar thickness as a fraction of its slot. */
  barSlotFill: 0.6,
  /** Text line height multiplier. */
  textLineHeight: 1.25,
  /** Shape defaults when the payload omits the dimension. */
  shapeW: 240,
  shapeH: 240,
  shapeR: 120,
  lineW: 320,
  /** Callout bubble padding / minimum width / char-width estimate. */
  bubblePadPx: 16,
  bubbleMinW: 140,
  bubbleCharW: 0.6,
  bubbleLineHeight: 1.3,
  /** Callout tail dot radius. */
  tailDotR: 4,
} as const;

// ---------------------------------------------------------------------------
// Escaping + formatting (module-private, pure)
// ---------------------------------------------------------------------------

/** HTML-escape for text content AND attribute values — the hard gate that
 *  keeps author strings (payload text, icon path data) inside their
 *  context. Applied AFTER sanitizeSvg on icon paths (sanitize first —
 *  strips the payload markup; escape second — nothing breaks out). */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Deterministic number → attribute string (6 decimals, no -0, no
 *  exponent noise). The applier recomputes FROM these baked values, so
 *  what the skeleton says is what the frame math uses. */
function fmt(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

/** The counter's rendered string — exported so the pins and any future
 *  surface share ONE formatter. decimals defaults to 0, unit rides after. */
export function formatCounter(value: number, decimals?: number, unit?: string): string {
  return value.toFixed(decimals ?? 0) + (unit ?? "");
}

// ---------------------------------------------------------------------------
// The reveal mechanism — ONE per element (module-private)
// ---------------------------------------------------------------------------

type RevealMechanism = "bar" | "dash" | "grow" | "wipe";

/** GFX-A05 (sprint 01) — the polyline's arc length: the sum of the vertex
 *  segment lengths (pure; the dash mechanism's data-len unit). */
function polylineLength(pts: { x: number; y: number }[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    if (prev === undefined || curr === undefined) continue;
    len += Math.hypot(curr.x - prev.x, curr.y - prev.y);
  }
  return len;
}

const SHAPE_PROGRESS_MECHANISM: Partial<Record<string, "wipe" | "grow" | "dash">> = {
  wipe: "wipe",
  grow: "grow",
  draw: "dash",
};

/** Shapes pick the mechanism from the FIRST progress-driving motion in
 *  slot order (enter → exit → emphasis); bars/icons carry their native
 *  mechanism always; everything else none. */
function revealMechanism(el: GraphicsElement): RevealMechanism | null {
  if (el.kind === "bar" || el.kind === "barChart") return "bar";
  if (el.kind === "icon") return "dash";
  if (el.kind === "shape") {
    for (const m of [el.enter, el.exit, el.emphasis]) {
      if (m === undefined) continue;
      const mech = SHAPE_PROGRESS_MECHANISM[m.kind];
      if (mech !== undefined) return mech;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Element renderers (module-private, pure) — each returns the INNER content
// of the element's <g>; the wrapper carries the frame-driven transform +
// opacity (poster = the placed state).
// ---------------------------------------------------------------------------

interface TextOpts {
  lines: string[];
  sizePx: number;
  weight: number;
  color: string;
  align: "left" | "center" | "right";
  extraAttrs?: string;
  /** Pre-formatted single-line content (the counter's poster value). */
  content?: string;
}

/** The shared text block: tspans per line, block centered on the anchor
 *  (dominant-baseline middle), align → text-anchor. */
function textBlock(o: TextOpts): string {
  const anchor = o.align === "left" ? "start" : o.align === "right" ? "end" : "middle";
  const lh = o.sizePx * GRAPHICS_COMPOSE_DEFAULTS.textLineHeight;
  const n = o.lines.length;
  const tspans = o.content !== undefined && n === 1
    ? esc(o.content)
    : o.lines
        .map((line, i) => `<tspan x="0" y="${fmt((i - (n - 1) / 2) * lh)}">${esc(line)}</tspan>`)
        .join("");
  return (
    `<text text-anchor="${anchor}" dominant-baseline="middle"` +
    ` font-size="${fmt(o.sizePx)}" font-weight="${o.weight}" fill="${o.color}"` +
    ` xml:space="preserve"${o.extraAttrs ?? ""}>${tspans}</text>`
  );
}

function textInner(el: GraphicsElement): string {
  const p = el.text;
  if (p === undefined) return ""; // absent payload → empty element (validator warned)
  return textBlock({
    lines: p.text.split("\n"),
    sizePx: p.sizePx ?? GRAPHICS_COMPOSE_DEFAULTS.sizePx,
    weight: p.weight ?? GRAPHICS_COMPOSE_DEFAULTS.weight,
    color: p.color ?? GRAPHICS_COMPOSE_DEFAULTS.ink,
    align: p.align ?? "center",
  });
}

function counterInner(el: GraphicsElement): string {
  const p = el.counter;
  if (p === undefined) return "";
  const d = p.decimals ?? 0;
  // S162 — the opus counter craft: the poster IS the final string (sized
  // from the final value — no reflow on landing) and the text carries
  // tabular numerals so same-length counting never re-measures glyphs
  // (the glyph-jitter kill; GRAPHICS_MOTION_SEMANTICS.counterTabularNums
  // is the named flag — the pins cite it). Style attr, not the SVG2
  // presentation attribute — the style form is honored by every chromium
  // the renderer runs.
  const tabular = GRAPHICS_MOTION_SEMANTICS.counterTabularNums
    ? ` style="font-variant-numeric:tabular-nums"`
    : "";
  return textBlock({
    lines: [""],
    // GFX-A08 (sprint 01) — opt-in drawn size (hero stats); absent = the
    // v1 compose default.
    sizePx: p.sizePx ?? GRAPHICS_COMPOSE_DEFAULTS.sizePx,
    weight: GRAPHICS_COMPOSE_DEFAULTS.weight,
    color: p.color ?? GRAPHICS_COMPOSE_DEFAULTS.ink,
    align: "center",
    extraAttrs: ` data-counter="1" data-decimals="${d}" data-unit="${esc(p.unit ?? "")}"${tabular}`,
    content: formatCounter(p.to, p.decimals, p.unit), // poster = the final value
  });
}

function barInner(el: GraphicsElement, doc: GraphicsDoc): string {
  const p = el.bar;
  if (p === undefined) return "";
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  const boxW = doc.width * D.chartBoxFraction;
  const boxH = doc.height * D.chartBoxFraction;
  // GFX-A02 (sprint 01) — LOCAL geometry: the chart box CENTERS on the
  // element's placement (layout.ts estimateBox's law); the group transform
  // carries the placement. The v1 bake wrote absolute coords INSIDE the
  // already-translated group, landing every chart at 2x its placement
  // (recorded correction — the baseline render is the evidence).
  const left = -boxW / 2;
  const top = -boxH / 2;
  // scaleMax: the payload ceiling, else the data max (all-zero data → 1,
  // so zero-length bars stay honest instead of dividing by zero).
  const dataMax = Math.max(...p.data.map((r) => r.value), 0);
  const scaleMax = p.max !== undefined && p.max > 0 ? p.max : dataMax > 0 ? dataMax : 1;
  const ink = p.labelColor ?? GRAPHICS_COMPOSE_DEFAULTS.ink;
  const n = p.data.length;
  const palette = p.palette ?? [];
  const fillFor = (i: number): string =>
    p.data[i]?.color ?? palette[i % Math.max(palette.length, 1)] ?? ink;
  const parts: string[] = [];
  // GFX-SPRINT-03 (data storytelling) — the value-label decimals law: the
  // payload's declared decimals ride the showValues labels (absent = the
  // v1 integer form, byte-identical).
  const vDec = p.valueDecimals ?? 0;
  if (p.horizontal === true) {
    const slotH = boxH / n;
    const barH = slotH * D.barSlotFill;
    // GFX-A03 — opt-in baseline axis at the value origin.
    if (p.axis === true) {
      parts.push(
        `<line x1="${fmt(left)}" y1="${fmt(top)}" x2="${fmt(left)}" y2="${fmt(top + boxH)}"` +
          ` stroke="${ink}" stroke-width="3"/>`,
      );
    }
    // GFX-SPRINT-03 — opt-in gridlines across the value axis (faint, under
    // the bars): n lines split the box evenly; each carries its scale tick
    // share so the chart SHOWS the scale it uses.
    if (p.gridlines !== undefined && p.gridlines > 0) {
      const gl = Math.min(8, Math.max(0, Math.round(p.gridlines)));
      for (let g = 1; g <= gl; g++) {
        const gx = left + (boxW * g) / (gl + 1);
        parts.push(
          `<line x1="${fmt(gx)}" y1="${fmt(top)}" x2="${fmt(gx)}" y2="${fmt(top + boxH)}"` +
            ` stroke="${ink}" stroke-width="1.5" opacity="0.18"/>`,
        );
      }
    }
    for (let i = 0; i < n; i++) {
      const row = p.data[i];
      if (row === undefined) continue;
      const len = (row.value / scaleMax) * boxW;
      const cy = top + i * slotH + slotH / 2;
      parts.push(
        `<rect x="${fmt(left)}" y="${fmt(cy - barH / 2)}" width="${fmt(len)}" height="${fmt(barH)}"` +
          ` fill="${fillFor(i)}" data-len="${fmt(len)}" data-axis="h"/>`,
      );
      // GFX-A03/A11 — under showValues the unit rides the VALUE and the
      // category label drops it (the professional form); otherwise the v1
      // "label + unit" category behavior is unchanged.
      const labelText = p.showValues === true ? row.label : row.label + (p.unit ? " " + p.unit : "");
      parts.push(
        `<text x="${fmt(left - 12)}" y="${fmt(cy)}" text-anchor="end" dominant-baseline="middle"` +
          ` font-size="${D.barLabelSizePx}" fill="${ink}" xml:space="preserve">${esc(labelText)}</text>`,
      );
      if (p.showValues === true) {
        parts.push(
          `<text x="${fmt(left + len + 14)}" y="${fmt(cy)}" text-anchor="start" dominant-baseline="middle"` +
            ` font-size="${D.barLabelSizePx}" fill="${ink}" xml:space="preserve">${esc(formatCounter(row.value, vDec, p.unit))}</text>`,
        );
      }
    }
  } else {
    const slotW = boxW / n;
    const barW = slotW * D.barSlotFill;
    const baseline = top + boxH;
    if (p.axis === true) {
      parts.push(
        `<line x1="${fmt(left)}" y1="${fmt(baseline)}" x2="${fmt(left + boxW)}" y2="${fmt(baseline)}"` +
          ` stroke="${ink}" stroke-width="3"/>`,
      );
    }
    // GFX-SPRINT-03 — opt-in gridlines across the value axis (faint).
    if (p.gridlines !== undefined && p.gridlines > 0) {
      const gl = Math.min(8, Math.max(0, Math.round(p.gridlines)));
      for (let g = 1; g <= gl; g++) {
        const gy = baseline - (boxH * g) / (gl + 1);
        parts.push(
          `<line x1="${fmt(left)}" y1="${fmt(gy)}" x2="${fmt(left + boxW)}" y2="${fmt(gy)}"` +
            ` stroke="${ink}" stroke-width="1.5" opacity="0.18"/>`,
        );
      }
    }
    for (let i = 0; i < n; i++) {
      const row = p.data[i];
      if (row === undefined) continue;
      const len = (row.value / scaleMax) * boxH;
      const x = left + i * slotW + (slotW - barW) / 2;
      parts.push(
        `<rect x="${fmt(x)}" y="${fmt(baseline - len)}" width="${fmt(barW)}" height="${fmt(len)}"` +
          ` fill="${fillFor(i)}" data-len="${fmt(len)}" data-axis="v" data-base="${fmt(baseline)}"/>`,
      );
      const labelText = p.showValues === true ? row.label : row.label + (p.unit ? " " + p.unit : "");
      parts.push(
        `<text x="${fmt(left + i * slotW + slotW / 2)}" y="${fmt(baseline + D.barLabelGapPx)}"` +
          ` text-anchor="middle" font-size="${D.barLabelSizePx}" fill="${ink}" xml:space="preserve">` +
          `${esc(labelText)}</text>`,
      );
      if (p.showValues === true) {
        parts.push(
          `<text x="${fmt(left + i * slotW + slotW / 2)}" y="${fmt(baseline - len - 16)}"` +
            ` text-anchor="middle" font-size="${D.barLabelSizePx}" fill="${ink}" xml:space="preserve">` +
            `${esc(formatCounter(row.value, vDec, p.unit))}</text>`,
        );
      }
    }
  }
  return parts.join("\n");
}

function iconInner(el: GraphicsElement): string {
  const p = el.icon;
  if (p === undefined) return "";
  const color = p.color ?? GRAPHICS_COMPOSE_DEFAULTS.ink;
  const sw = p.strokeWidth ?? GRAPHICS_COMPOSE_DEFAULTS.iconStrokeWidth;
  // GFX-SPRINT-03 (illustrations) — opt-in path FILL. Absent = the v1
  // fill="none" (byte-identical); layered art fills its silhouette layers.
  const fill = p.fill ?? "none";
  // GFX-A01 (sprint 01) — opt-in normalization: the library's 24-unit
  // design box scales to the payload's drawn box via a per-PATH transform
  // (paths stay the applier's direct children; the :scope queries are
  // untouched). The authored strokeWidth is in 24-box units — the SAME
  // relative weight renders at every size. Absent sizePx = the raw path
  // units, byte-identical to v1.
  const norm = p.sizePx !== undefined ? ` transform="scale(${fmt(p.sizePx / 24)})"` : "";
  // sanitize FIRST (svg.ts strips payload markup from the d string), then
  // escape (nothing breaks the attribute context). The data-len rides the
  // SANITIZED path — what renders is what measures.
  return p.paths
    .map((d) => {
      const clean = sanitizeSvg(d);
      const len = totalLength(pathSegments(clean));
      return (
        `<path d="${esc(clean)}"${norm} fill="${fill}" stroke="${color}" stroke-width="${fmt(sw)}"` +
        ` stroke-linecap="round" stroke-linejoin="round"` +
        ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"/>`
      );
    })
    .join("\n");
}

function calloutInner(el: GraphicsElement): string {
  const p = el.callout;
  if (p === undefined) return "";
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  const sizePx = D.calloutSizePx;
  const ink = D.ink;
  const lines = p.text.split("\n");
  // GFX-A09 (sprint 01) — measured bubble width when the real glyph table
  // is installed; provider-less runs keep the v1 char-count estimate
  // byte-identically (the seam's fallback law).
  const w = textMetricsInstalled()
    ? Math.max(...lines.map((l) => measureTextWidth(l, sizePx, 700)), 0) + D.bubblePadPx * 2 > D.bubbleMinW
      ? Math.max(...lines.map((l) => measureTextWidth(l, sizePx, 700))) + D.bubblePadPx * 2
      : D.bubbleMinW
    : Math.max(Math.max(...lines.map((l) => l.length), 1) * sizePx * D.bubbleCharW + D.bubblePadPx * 2, D.bubbleMinW);
  const h = lines.length * sizePx * D.bubbleLineHeight + D.bubblePadPx * 2;
  const parts: string[] = [];
  // GFX-SPRINT-03 (art direction) — the themed bubble: payload colors win;
  // absent = the v1 white bubble + default ink (byte-identical).
  const bubbleFill = p.bubbleColor ?? "#ffffff";
  const bubbleInk = p.textColor ?? ink;
  if (p.pointsAt !== undefined) {
    // Tail from the bubble's bottom edge to the target — LOCAL coords (the
    // group carries `at`; exact when rotate 0 / scale 1, the authored case).
    const dx = p.pointsAt.x - el.at.x;
    const dy = p.pointsAt.y - el.at.y;
    parts.push(`<line x1="0" y1="${fmt(h / 2)}" x2="${fmt(dx)}" y2="${fmt(dy)}" stroke="${bubbleInk}" stroke-width="2"/>`);
    parts.push(`<circle cx="${fmt(dx)}" cy="${fmt(dy)}" r="${D.tailDotR}" fill="${bubbleInk}"/>`);
  }
  parts.push(
    `<rect x="${fmt(-w / 2)}" y="${fmt(-h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="12"` +
      ` fill="${bubbleFill}" stroke="${bubbleInk}" stroke-width="2"/>`,
  );
  parts.push(
    textBlock({
      lines,
      sizePx,
      weight: D.weight,
      color: bubbleInk,
      align: "center",
    }),
  );
  return parts.join("\n");
}

function shapeInner(el: GraphicsElement): string {
  const p = el.shape;
  if (p === undefined) return "";
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  // GFX-05B — the FILL-ONLY law: an UNAUTHORED stroke renders as NO stroke
  // (SVG's natural absence), never the ink fallback. The v1 default inked
  // every fill-only silhouette (hills, clouds, canopies) with a 4px dark
  // contour — the Phase-4 "distant objects are fill-only" style law was
  // unreachable through this composer. An AUTHORED stroke still renders
  // exactly as declared (strokeWidth default unchanged for that case).
  const strokeAttr =
    p.stroke !== undefined
      ? ` stroke="${p.stroke}" stroke-width="${fmt(p.strokeWidth ?? D.shapeStrokeWidth)}"`
      : "";
  const fill = p.fill ?? "none";
  const mech = revealMechanism(el);
  const base = `${strokeAttr} data-shape="${p.kind}"`;
  let attrs = "";
  if (mech === "dash") {
    attrs += ` data-fill="1"`; // fill-after-outline: the applier flips it at progress 1
  }
  if (mech === "grow") {
    attrs += ` data-grow="1"`; // the applier recomputes the geometry from the baked dims
  }
  // Full dims ALWAYS baked (data-w/h/r) — the grow branch recomputes from
  // them; the poster attributes carry the placed geometry.
  switch (p.kind) {
    case "rect": {
      const w = p.w ?? D.shapeW;
      const h = p.h ?? D.shapeH;
      attrs += ` data-w="${fmt(w)}" data-h="${fmt(h)}"`;
      if (mech === "dash") {
        const len = 2 * (w + h);
        attrs += ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"`;
      }
      if (mech === "wipe") {
        attrs += ` clip-path="url(#ge-${el.id}--wipe)"`;
      }
      // GFX-SPRINT-03 (art direction) — the linear-gradient fill (the
      // background treatments). Present => WINS over the flat fill. The
      // defs ride INSIDE the element group (unique id, one owner; the
      // applier never touches defs — set-only DOM law). Absent => the v1
      // flat fill, byte-identical.
      let defs = "";
      let paint = fill;
      if (p.gradient !== undefined) {
        const ang = ((p.gradient.angleDeg ?? 90) * Math.PI) / 180;
        const x2 = fmt(Math.cos(ang) / 2 + 0.5);
        const y2 = fmt(Math.sin(ang) / 2 + 0.5);
        defs =
          `<defs><linearGradient id="ge-${el.id}--grad" x1="${fmt(1 - Number(x2))}" y1="${fmt(1 - Number(y2))}" x2="${x2}" y2="${y2}">` +
          `<stop offset="0" stop-color="${p.gradient.from}"/><stop offset="1" stop-color="${p.gradient.to}"/>` +
          `</linearGradient></defs>`;
        paint = `url(#ge-${el.id}--grad)`;
      }
      return defs +
        `<rect x="${fmt(-w / 2)}" y="${fmt(-h / 2)}" width="${fmt(w)}" height="${fmt(h)}"` +
        ` fill="${paint}"${base}${attrs}/>`;
    }
    case "line": {
      const w = p.w ?? D.lineW;
      const h = p.h ?? 0;
      attrs += ` data-w="${fmt(w)}" data-h="${fmt(h)}"`;
      if (mech === "dash") {
        const len = Math.hypot(w, h);
        attrs += ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"`;
      }
      return `<line x1="${fmt(-w / 2)}" y1="${fmt(-h / 2)}" x2="${fmt(w / 2)}" y2="${fmt(h / 2)}"` +
        ` fill="none"${base}${attrs}/>`;
    }
    case "circle": {
      const r = p.r ?? D.shapeR;
      attrs += ` data-r="${fmt(r)}"`;
      if (mech === "dash") {
        const len = 2 * Math.PI * r;
        attrs += ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"`;
      }
      if (mech === "wipe") {
        attrs += ` clip-path="url(#ge-${el.id}--wipe)"`;
      }
      return `<circle cx="0" cy="0" r="${fmt(r)}" fill="${fill}"${base}${attrs}/>`;
    }
    case "polyline": {
      // GFX-A05 (sprint 01) — the open path: waveforms, connectors, custom
      // diagrams. Mechanisms: draw (dash along the arc length), wipe (the
      // bbox clip), grow (vertices scale from zero — data-pts is the
      // applier's truth). No fill-after-outline on an open path.
      const pts = p.points ?? [];
      if (pts.length < 2) return ""; // validator refuses < 2; defensive
      if (mech === "dash") {
        const len = polylineLength(pts);
        attrs += ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"`;
      }
      if (mech === "grow") {
        attrs += ` data-grow="1" data-pts="${pts.map((pt) => `${fmt(pt.x)},${fmt(pt.y)}`).join(";")}"`;
      }
      if (mech === "wipe") {
        attrs += ` clip-path="url(#ge-${el.id}--wipe)"`;
      }
      return `<polyline points="${pts.map((pt) => `${fmt(pt.x)},${fmt(pt.y)}`).join(" ")}"` +
        ` fill="none"${base}${attrs}/>`;
    }
    case "path": {
      // GFX-04 §2 — the typed silhouette: filled polygons with exact
      // Bézier geometry, serialized from the validated command tuples (a
      // canonical d string is BUILT here, never parsed from markup).
      // Mechanisms: draw (dash along the control-polygon length), wipe
      // (the hull-bbox clip). The fill wins by default — a silhouette
      // without its fill is not the art.
      const cmds = p.commands ?? [];
      if (cmds.length === 0) return ""; // validator refuses empty; defensive
      const d = cmds.map((c) => {
        if (c.cmd === "Z") return "Z";
        return `${c.cmd} ${c.coords.map((v) => fmt(v)).join(" ")}`;
      }).join(" ");
      const len = pathControlLength(cmds);
      if (mech === "dash") {
        attrs += ` stroke-dasharray="${fmt(len)}" data-len="${fmt(len)}"`;
      }
      if (mech === "wipe") {
        attrs += ` clip-path="url(#ge-${el.id}--wipe)"`;
      }
      const fill = p.fill ?? "none";
      return `<path d="${d}"${fill !== "none" ? ` fill="${fill}"` : ` fill="none"`}${base}${attrs}/>`;
    }
  }
}

/** The control-polygon length of a typed path (the dash-reveal oracle —
 *  slightly longer than the true curve, so the draw finishes cleanly). */
function pathControlLength(cmds: { cmd: string; coords: number[] }[]): number {
  let x = 0, y = 0, len = 0;
  for (const c of cmds) {
    if (c.cmd === "Z") continue;
    const px = c.coords[c.coords.length - 2] ?? x;
    const py = c.coords[c.coords.length - 1] ?? y;
    len += Math.hypot(px - x, py - y);
    x = px; y = py;
  }
  return len;
}

/** The wipe mechanism's clip — baked INSIDE the group so the applier's
 *  :scope query finds it and the element's user space owns the coords. */
function wipeClip(el: GraphicsElement): string {
  const p = el.shape;
  if (p === undefined) return "";
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  let x: number;
  let y: number;
  let w: number;
  let h: number;
  switch (p.kind) {
    case "rect": {
      w = p.w ?? D.shapeW;
      h = p.h ?? D.shapeH;
      x = -w / 2;
      y = -h / 2;
      break;
    }
    case "line": {
      w = p.w ?? D.lineW;
      h = (p.h ?? 0) + (p.strokeWidth ?? D.shapeStrokeWidth) + 8;
      x = -w / 2;
      y = -h / 2;
      break;
    }
    case "circle": {
      const r = p.r ?? D.shapeR;
      x = -r;
      y = -r;
      w = 2 * r;
      h = 2 * r;
      break;
    }
    case "polyline": {
      // The clip lives in local coordinates before rotation. A horizontal
      // or vertical centreline has zero area, but its painted stroke does not.
      // Include joins (SVG default miter limit 4) and keep the wipe local.
      const pts = p.points ?? [];
      if (pts.length < 2) return "";
      const pad = (p.strokeWidth ?? D.shapeStrokeWidth) * (pts.length > 2 ? 2 : 0.5);
      const xs = pts.map((pt) => pt.x);
      const ys = pts.map((pt) => pt.y);
      x = Math.min(...xs) - pad;
      y = Math.min(...ys) - pad;
      w = Math.max(...xs) + pad - x;
      h = Math.max(...ys) + pad - y;
      break;
    }
    case "path": {
      // GFX-04 §2 — the hull clip: every command coordinate (controls
      // included) + the stroke pad, local before rotation.
      const cmds = p.commands ?? [];
      if (cmds.length === 0) return "";
      const pad = (p.strokeWidth ?? D.shapeStrokeWidth) * 0.5;
      const xs: number[] = [], ys: number[] = [];
      for (const c of cmds) {
        for (let i = 0; i + 1 < c.coords.length; i += 2) {
          xs.push(c.coords[i]);
          ys.push(c.coords[i + 1]);
        }
      }
      if (xs.length === 0) return "";
      x = Math.min(...xs) - pad;
      y = Math.min(...ys) - pad;
      w = Math.max(...xs) + pad - x;
      h = Math.max(...ys) + pad - y;
      break;
    }
  }
  return (
    `<clipPath id="ge-${el.id}--wipe"><rect x="${fmt(x)}" y="${fmt(y)}"` +
    ` width="${fmt(w)}" height="${fmt(h)}" data-w="${fmt(w)}"/></clipPath>`
  );
}

function elementInner(el: GraphicsElement, doc: GraphicsDoc, ctx?: ComposeCtx): string {
  switch (el.kind) {
    case "headline":
    case "subhead":
    case "bullet":
      return textInner(el);
    case "counter":
      return counterInner(el);
    case "bar":
    case "barChart":
      return barInner(el, doc);
    case "icon":
      return iconInner(el);
    case "callout":
      return calloutInner(el);
    case "shape":
      return shapeInner(el);
    case "group":
      return ""; // unreachable — elementNode short-circuits groups; children ride the assembly pass
    case "sprite":
      return spriteInner(el, ctx);
  }
}

// ---------------------------------------------------------------------------
// S126 — the sprite element (the import lane's runtime seat)
// ---------------------------------------------------------------------------

/** The compose pass's sprite context: the RESOLVED asset bytes (data URIs —
 *  one entry per frame: sheet = [strip], sequence = [f0..fN], built by the
 *  caller through the import store — the whiteboard loadVideoLibrary
 *  one-seam law) + the missing keys recorded during the pass (the renderer
 *  refuses fail-closed on a non-empty set). */
export interface ComposeCtx {
  spriteAssets?: Map<string, string[]>;
  missingAssets?: Set<string>;
}

/** The sprite's inner markup — layout "sheet": one nested <svg viewBox>
 *  window over the strip (the applier moves the window); layout
 *  "sequence": stacked <image> nodes, frame 0 visible (the applier
 *  display-toggles — the mouth-swap discipline). Missing/short frame lists
 *  emit NOTHING and record the key (the renderer refuses; the editor
 *  surfaces). */
function spriteInner(el: GraphicsElement, ctx?: ComposeCtx): string {
  const p = el.sprite;
  if (p === undefined) return "";
  const uris = ctx?.spriteAssets?.get(p.assetKey);
  const needed = p.layout === "sheet" ? 1 : p.frames;
  if (!uris || uris.length < needed) {
    ctx?.missingAssets?.add(p.assetKey);
    return "";
  }
  const halfW = p.frameW / 2;
  const halfH = p.frameH / 2;
  if (p.layout === "sheet") {
    // The horizontal-strip law (v1 — grids are a design-doc slice): the
    // sheet's natural width is frames × frameW; the nested svg's viewBox
    // is the WINDOW the applier slides.
    return (
      `<svg x="${fmt(-halfW)}" y="${fmt(-halfH)}" width="${fmt(p.frameW)}" height="${fmt(p.frameH)}"` +
      ` viewBox="0 0 ${fmt(p.frameW)} ${fmt(p.frameH)}" data-sprite="sheet" data-fw="${fmt(p.frameW)}" data-fh="${fmt(p.frameH)}"` +
      ` preserveAspectRatio="xMinYMin slice"><image href="${uris[0]}" width="${fmt(p.frameW * p.frames)}" height="${fmt(p.frameH)}"/></svg>`
    );
  }
  const images: string[] = [];
  for (let i = 0; i < p.frames; i++) {
    images.push(
      `<image data-frame="${i}" href="${uris[i]}" x="${fmt(-halfW)}" y="${fmt(-halfH)}" width="${fmt(p.frameW)}" height="${fmt(p.frameH)}"` +
        (i === 0 ? "" : ` display="none"`) + `/>`
    );
  }
  return images.join("\n");
}

/** The element wrapper: the frame engine (applier) owns transform +
 *  opacity; the poster carries the placed state. Groups receive their
 *  children's nodes as the body (the assembly pass below builds them). */
function elementNode(el: GraphicsElement, doc: GraphicsDoc, childrenBody = "", ctx?: ComposeCtx): string {
  const transform =
    `translate(${fmt(el.at.x)} ${fmt(el.at.y)}) rotate(${fmt(el.at.rotateDeg)}) scale(${fmt(el.at.scale)})`;
  const opacity = fmt(el.opacity ?? 1);
  const clip = el.kind === "shape" && revealMechanism(el) === "wipe" ? wipeClip(el) : "";
  const inner = el.kind === "group" ? childrenBody : elementInner(el, doc, ctx);
  const body = clip !== "" ? `${clip}\n${inner}` : inner;
  return `<g id="ge-${el.id}" transform="${transform}" opacity="${opacity}">${body}</g>`;
}

// ---------------------------------------------------------------------------
// The placed state + the group claims (S124 — the element editor's truths)
// ---------------------------------------------------------------------------

/** The group-claim map for one scene — child id → the group id that renders
 *  it. ONE claim truth: the composer's emission pass AND the element
 *  editor's z-order/hit-test laws read THIS map (S124; the inline loop it
 *  replaces was byte-identical — the G1.3 suite pins the skeleton bytes). */
export function graphicsGroupClaims(scene: GraphicsScene): Map<string, string> {
  const claims = new Map<string, string>();
  for (const el of scene.elements) {
    if (el.kind === "group" && el.group !== undefined) {
      for (const child of el.group.children) claims.set(child, el.id);
    }
  }
  return claims;
}

/** The PLACED frame state — the doc's resting truth for one scene: every
 *  element at its placement (at), base opacity, full reveal. This is the
 *  state the skeleton poster bakes (elementNode carries the placed
 *  transform/opacity; the reveal mechanisms bake progress 1), exported so
 *  the element editor plays EXACTLY the poster state through the ONE
 *  applier while editing (S124: edit-mode preview == the poster, pinned).
 *  NOT an animation-time state — frameAt owns motion; this owns rest.
 *  counterValue stays ABSENT: the applier only rewrites counter text when
 *  the field is present, so the poster's baked end value holds. */
export function placedGraphicsFrame(scene: GraphicsScene): GraphicsFrameState {
  return {
    sceneId: scene.id,
    sceneTMs: 0,
    elements: scene.elements.map((el) => ({
      id: el.id,
      opacity: el.opacity ?? 1,
      x: el.at.x,
      y: el.at.y,
      scale: el.at.scale,
      rotateDeg: el.at.rotateDeg,
      progress: 1,
    })),
  };
}

// ---------------------------------------------------------------------------
// The skeleton
// ---------------------------------------------------------------------------

export interface ComposedGraphicsScene {
  html: string;
  /** S126 — the sprite asset keys the compose could NOT resolve (absent
   *  map entry or a short frame list). Absent = an empty array on callers
   *  that pass no context (byte-shape stability for existing consumers). */
  missingAssets: string[];
}

/** The static skeleton for one scene — the poster frame. PURE: same
 *  (scene, doc, ctx) → byte-identical html (pinned). The renderer feeds it
 *  to page.setContent; the editor to an iframe srcdoc — one compose, two
 *  callers (the wb-page.ts seam law). Sprite bytes ride the ctx (the
 *  import store resolves them — the ONE seam); a compose with no ctx is
 *  byte-identical to the pre-S126 shape for spriteless docs. */
export function composeGraphicsScene(
  scene: GraphicsScene,
  doc: GraphicsDoc,
  opts?: { spriteAssets?: Map<string, string[]> }
): ComposedGraphicsScene {
  const ctx: ComposeCtx = {
    spriteAssets: opts?.spriteAssets,
    missingAssets: new Set<string>(),
  };
  // Group nesting — children ride the group's children-array order inside
  // the group's <g>; an element claimed by two groups lives in the LAST
  // claim (recorded v1 semantics). The claim map is the exported ONE truth
  // (S124): the element editor's laws read the same map.
  const claims = graphicsGroupClaims(scene);
  const emitted = new Set<string>();
  // GFX-04 §4 — the SCREEN-space split: top-level text with
  // space === "screen" draws in a separate sibling group AFTER the camera
  // group, so captions hold their screen size and band under any camera
  // move. GFX-05B — shapes marked space:"screen" ride the same group (a
  // label's leader line holds its label under any camera move). Legacy
  // docs (no screen text) keep the byte path unchanged —
  // parts === worldParts and no gscreen group is emitted.
  const isScreenText = (el: GraphicsElement): boolean =>
    ((el.kind === "headline" || el.kind === "subhead" || el.kind === "bullet") && el.text?.space === "screen") ||
    (el.kind === "shape" && el.shape?.space === "screen");
  const screenParts: string[] = [];
  const worldParts: string[] = [];
  for (const el of scene.elements) {
    if (el.kind === "group") {
      const inner = (el.group?.children ?? [])
        .map((cid) => scene.elements.find((c) => c.id === cid))
        .filter((c): c is GraphicsElement => c !== undefined && !emitted.has(c.id));
      for (const c of inner) emitted.add(c.id);
      const body = inner.map((c) => elementNode(c, doc, "", ctx)).join("\n");
      worldParts.push(elementNode(el, doc, body, ctx));
      continue;
    }
    if (claims.has(el.id) || emitted.has(el.id)) continue; // lives inside its group
    if (isScreenText(el)) {
      screenParts.push(elementNode(el, doc, "", ctx));
      continue;
    }
    worldParts.push(elementNode(el, doc, "", ctx));
  }
  const parts = worldParts;
  const screenGroup = screenParts.length > 0 ? `<g id="gscreen">${screenParts.join("\n")}</g>` : "";
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:${scene.background};overflow:hidden}
svg{display:block}
text{font-family:${GRAPHICS_TEXT_FONT_STACK}}
</style></head><body>
<svg id="board" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}" xmlns="http://www.w3.org/2000/svg">
<rect x="0" y="0" width="${doc.width}" height="${doc.height}" fill="${scene.background}"/>
${scene.camera !== undefined ? `<g id="gcam">${parts.join("\n")}</g>` : parts.join("\n")}${screenGroup}
</svg></body></html>`;
  return { html, missingAssets: [...(ctx.missingAssets ?? new Set<string>())].sort() };
}

// ---------------------------------------------------------------------------
// The payload + the ONE applier
// ---------------------------------------------------------------------------

/** S165 — the applier's EFFECTIVE input shape: everything the ONE applier
 *  actually reads (the elements' channels + the camera). sceneTMs/sceneId
 *  ride graphicsFramePayload as provenance, but the applier never reads
 *  them — its writes are absolute sets from these fields alone (the
 *  idempotence law), so equal shape ⇒ equal DOM ⇒ equal pixels. The dedup
 *  scan keys frames on THIS: a hold's clock advances; its picture does
 *  not. Key order stable; byte-identical for equal frames. */
function frameApplierShape(frame: GraphicsFrameState) {
  return {
    ...(frame.camera !== undefined ? { camera: frame.camera } : {}),
    elements: frame.elements.map((e) => ({
      id: e.id,
      opacity: e.opacity,
      x: e.x,
      y: e.y,
      scale: e.scale,
      rotateDeg: e.rotateDeg,
      progress: e.progress,
      ...(e.counterValue !== undefined ? { counterValue: e.counterValue } : {}),
      ...(e.frameIndex !== undefined ? { frameIndex: e.frameIndex } : {}),
    })),
  };
}

/** The frame truth serialized for the page — frameAt's state, verbatim,
 *  in doc order (the applier's provenance fields FIRST, then the shape it
 *  reads). Key order stable; byte-identical for equal frames. */
export function graphicsFramePayload(frame: GraphicsFrameState): string {
  return JSON.stringify({
    sceneId: frame.sceneId,
    sceneTMs: frame.sceneTMs,
    ...frameApplierShape(frame),
  });
}

/** S165 — the dedup scan's key: the applier's effective input alone (see
 *  frameApplierShape). Deliberately NOT graphicsFramePayload — the payload
 *  carries the advancing scene clock, and a hold would never key equal. */
export function graphicsFrameApplierKey(frame: GraphicsFrameState): string {
  return JSON.stringify(frameApplierShape(frame));
}

/** The ONE applier — shared by the renderer (page.evaluate) and the editor
 *  (iframe eval). IDEMPOTENT BY CONSTRUCTION: every write is an absolute
 *  set on a static skeleton node (apply twice ≡ once); it creates no
 *  elements, reads no layout, touches no wall clock, draws no randomness.
 *  Mechanism queries are :scope-scoped to the element's OWN content so a
 *  group's pass never overwrites a child's reveal state. */
export const APPLY_GRAPHICS_FRAME_FN = `(payloadJson) => {
  const p = JSON.parse(payloadJson);
  for (const el of p.elements) {
    const g = document.getElementById("ge-" + el.id);
    if (!g) continue;
    g.setAttribute("transform", "translate(" + el.x + " " + el.y + ") rotate(" + el.rotateDeg + ") scale(" + el.scale + ")");
    g.setAttribute("opacity", String(el.opacity));
    const prog = el.progress;
    // Bars — the data reveal: each bar's length rides the progress channel.
    for (const rect of g.querySelectorAll(":scope > rect[data-len][data-axis]")) {
      const len = Number(rect.dataset.len) * prog;
      if (rect.dataset.axis === "v") {
        rect.setAttribute("height", String(len));
        rect.setAttribute("y", String(Number(rect.dataset.base) - len));
      } else {
        rect.setAttribute("width", String(len));
      }
    }
    // Counter — the tweened value, formatted by the baked decimals/unit.
    const counter = g.querySelector(":scope > text[data-counter]");
    if (counter && el.counterValue !== undefined) {
      counter.textContent = Number(el.counterValue).toFixed(Number(counter.dataset.decimals || "0")) + (counter.dataset.unit || "");
    }
    // Stroke draw — icons and drawn shapes reveal along their arc length
    // (data-len without data-axis: bars carry the axis, draw does not).
    for (const s of g.querySelectorAll(":scope > [data-len]:not([data-axis])")) {
      const L = Number(s.dataset.len);
      // A zero-length dash with a round cap still paints a dot before entry.
      s.setAttribute("visibility", prog > 0 ? "visible" : "hidden");
      s.setAttribute("stroke-dashoffset", String(L * (1 - prog)));
    }
    // Shape geometry grow + the fill-after-outline flip.
    const shape = g.querySelector(":scope > [data-shape]");
    if (shape) {
      if (shape.hasAttribute("data-grow")) {
        const k = prog;
        const kind = shape.getAttribute("data-shape");
        if (kind === "rect") {
          const w = Number(shape.dataset.w) * k;
          const h = Number(shape.dataset.h) * k;
          shape.setAttribute("width", String(w));
          shape.setAttribute("height", String(h));
          shape.setAttribute("x", String(-w / 2));
          shape.setAttribute("y", String(-h / 2));
        } else if (kind === "circle") {
          shape.setAttribute("r", String(Number(shape.dataset.r) * k));
        } else if (kind === "polyline") {
          // GFX-A05 — vertices scale from zero (the baked data-pts is the
          // truth; the poster attribute carries the placed geometry).
          const pts = String(shape.dataset.pts || "").split(";").filter(Boolean);
          shape.setAttribute(
            "points",
            pts.map((pair) => {
              const xy = pair.split(",");
              return (Number(xy[0]) * k) + "," + (Number(xy[1]) * k);
            }).join(" "),
          );
        } else {
          const w = Number(shape.dataset.w) * k;
          const h = Number(shape.dataset.h) * k;
          shape.setAttribute("x1", String(-w / 2));
          shape.setAttribute("y1", String(-h / 2));
          shape.setAttribute("x2", String(w / 2));
          shape.setAttribute("y2", String(h / 2));
        }
      }
      if (shape.hasAttribute("data-fill")) {
        shape.setAttribute("fill-opacity", prog >= 1 ? "1" : "0");
      }
    }
    // Wipe — the baked clip rect's width rides progress.
    const clipRect = g.querySelector(":scope > clipPath rect[data-w]");
    if (clipRect) clipRect.setAttribute("width", String(Number(clipRect.dataset.w) * prog));
    // S126 — the sprite's frame channel: the sheet's viewBox window slides
    // (x = index × frameW); the sequence's stacked images display-toggle
    // (the mouth-swap discipline). Both are absolute sets — idempotent.
    if (el.frameIndex !== undefined) {
      const sheet = g.querySelector(":scope > svg[data-sprite='sheet']");
      if (sheet) {
        const fw = Number(sheet.getAttribute("data-fw"));
        const fh = Number(sheet.getAttribute("data-fh"));
        sheet.setAttribute("viewBox", String(el.frameIndex * fw) + " 0 " + fw + " " + fh);
      }
      for (const img of g.querySelectorAll(":scope > image[data-frame]")) {
        img.setAttribute("display", Number(img.getAttribute("data-frame")) === el.frameIndex ? "" : "none");
      }
    }
  }
  // S130 — the camera: one world→screen transform about the board's
  // center, read as ATTRIBUTES (never layout — the applier's idempotency
  // law holds). Absolute set; absent camera leaves the group untouched.
  if (p.camera) {
    const gc = document.getElementById("gcam");
    if (gc) {
      const board = document.getElementById("board");
      const cx = Number(board.getAttribute("width")) / 2;
      const cy = Number(board.getAttribute("height")) / 2;
      gc.setAttribute(
        "transform",
        "translate(" + cx + " " + cy + ") scale(" + p.camera.zoom + ")" +
        " translate(" + (-cx) + " " + (-cy) + ")" +
        " translate(" + p.camera.tx + " " + p.camera.ty + ")"
      );
    }
  }
  return true;
}`;
