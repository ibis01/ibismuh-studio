// Unlimited-SVG reconstruction lane — DETERMINISTIC NORMALIZATION
// (master prompt §6 normalize.ts / §7.2).
//
// What this module does to a RAW model output document, in one fixed order,
// all PURE (string → string), all deterministic for the same input + version:
//
//   0. strip BOM/comments/prolog/doctype; REFUSE exotic markup (CDATA, PI)
//   1. balance check — a mismatched tag tree fails the candidate (fail-closed)
//   2. THE FINITENESS GATE — every numeric token in d/transform/points/numeric
//      attrs must be finite; the recorded Phase-1 gap (the path parser
//      silently degrading "NaN") dies HERE, BEFORE the engine ever parses
//   3. collect gradient stops; flatten paint-server references (gradient fill
//      → first stop color, warned); clip-path/mask/filter attributes and
//      non-bakeable transforms are LEFT for the classifier's honest verdict
//   4. supported shapes → paths (rect/circle/ellipse/line/polyline/polygon)
//   5. materialize inherited presentation attributes onto every path
//      (model SVGs hang fill/stroke on <g>; the engine reads per-path attrs;
//      engine-owned properties like stroke-dasharray are intentionally
//      DROPPED — the dash-reveal law owns them)
//   6. transforms: translate-only chains are BAKED into path coordinates
//      (exact for pure translate); scale/rotate/skew/matrix leave the
//      element for the classifier's "unsupported" verdict — never silently
//      mis-rendered geometry
//   7. compound paths: stroke-only compounds SPLIT into one single-subpath
//      path per stroke (the checkTeleport law would refuse them whole);
//      fill-carrying compounds are RETIRED to compound-review (splitting a
//      donut would turn its hole solid — an author decision, not a default)
//   8. ID namespacing + reference rewriting (cross-candidate collision law)
//   9. canonical numeric formatting on every rewritten d (2 dp, -0 → 0)
//
// Laws this module does NOT implement: security admission (the wall does),
// classification (classify.ts does), budget rejection (the wall + pipeline
// do). This module prepares; it never weakens.
import { RECONSTRUCTION_NORMALIZER_VERSION } from "./contract";

export interface CompoundReviewEntry {
  id: string;
  d: string;
  fill?: string;
  groupId?: string;
  reason: string;
}

export interface DroppedEntry {
  id: string;
  reason: string;
}

export interface NormalizeOk {
  ok: true;
  svg: string;
  warnings: string[];
  compoundReview: CompoundReviewEntry[];
  dropped: DroppedEntry[];
}

export interface NormalizeErr {
  ok: false;
  errors: string[];
}

export type NormalizeResult = NormalizeOk | NormalizeErr;

// ---------------------------------------------------------------------------
// Path-data tokenization (self-contained — svg.ts's parser is authoritative
// for the engine; the normalizer needs its own canonical serializer, and the
// two meet at the wall where the REAL grammar judges the result).
// ---------------------------------------------------------------------------

const CMD_SPLIT = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;

interface RawCmd {
  c: string;
  a: number[];
}

function tokenizeD(d: string): { cmds: RawCmd[] } | { error: string } {
  const cmds: RawCmd[] = [];
  for (const m of d.matchAll(CMD_SPLIT)) {
    const c = m[1];
    const args = m[2].trim().length === 0 ? [] : m[2].trim().split(/[\s,]+/).map(Number);
    if (args.some((n) => !Number.isFinite(n))) {
      return { error: `non-finite number in path data near "${c}"` };
    }
    cmds.push({ c, a: args });
  }
  return { cmds };
}

/** Canonical number: 2 dp, -0 → 0 (viewBox-space geometry is human-scale;
 *  2 dp is sub-pixel at every render size). */
function fmtNum(n: number): string {
  if (Object.is(n, -0)) return "0";
  const r = Math.round(n * 100) / 100;
  return String(r);
}

/** Canonical form of a d attribute: same commands, canonical numbers, single
 *  spaces. Relative/absolute structure is PRESERVED (the wall's grammar
 *  judges it; determinism only needs stable bytes). Null on finiteness
 *  trouble — callers treat null as fail-closed. */
export function canonicalizeD(d: string): string | null {
  const t = tokenizeD(d);
  if ("error" in t) return null;
  return t.cmds.map((cmd) => (cmd.a.length === 0 ? cmd.c : `${cmd.c}${cmd.a.map(fmtNum).join(" ")}`)).join(" ");
}

/** Expand a d string to ABSOLUTE commands in the M/L/C/Q/A/Z set (H/V/S/T
 *  folded, implicit linetos made explicit). Exact arithmetic — the translate
 *  bake's foundation. Null on arity trouble (fail-closed). */
function absolutizeD(d: string): { c: string; a: number[] }[] | null {
  const t = tokenizeD(d);
  if ("error" in t) return null;
  const out: { c: string; a: number[] }[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  let cubic: { x: number; y: number } | null = null;
  let quad: { x: number; y: number } | null = null;
  for (const { c, a } of t.cmds) {
    const upper = c.toUpperCase();
    const rel = c !== upper && c !== "z" && c !== "Z";
    switch (upper) {
      case "M": {
        if (a.length < 2 || a.length % 2 !== 0) return null;
        for (let i = 0; i < a.length; i += 2) {
          const ax = rel && out.length > 0 ? x + a[i] : a[i];
          const ay = rel && out.length > 0 ? y + a[i + 1] : a[i + 1];
          x = ax; y = ay;
          if (i === 0) {
            sx = ax; sy = ay;
            out.push({ c: "M", a: [ax, ay] });
            cubic = null; quad = null;
          } else {
            out.push({ c: "L", a: [ax, ay] });
          }
        }
        break;
      }
      case "L": {
        if (a.length < 2 || a.length % 2 !== 0) return null;
        for (let i = 0; i < a.length; i += 2) {
          x = rel ? x + a[i] : a[i];
          y = rel ? y + a[i + 1] : a[i + 1];
          out.push({ c: "L", a: [x, y] });
        }
        break;
      }
      case "H": {
        for (const n of a) {
          x = rel ? x + n : n;
          out.push({ c: "L", a: [x, y] });
        }
        break;
      }
      case "V": {
        for (const n of a) {
          y = rel ? y + n : n;
          out.push({ c: "L", a: [x, y] });
        }
        break;
      }
      case "C": {
        if (a.length < 6 || a.length % 6 !== 0) return null;
        for (let i = 0; i < a.length; i += 6) {
          const x1 = rel ? x + a[i] : a[i];
          const y1 = rel ? y + a[i + 1] : a[i + 1];
          const x2 = rel ? x + a[i + 2] : a[i + 2];
          const y2 = rel ? y + a[i + 3] : a[i + 3];
          x = rel ? x + a[i + 4] : a[i + 4];
          y = rel ? y + a[i + 5] : a[i + 5];
          out.push({ c: "C", a: [x1, y1, x2, y2, x, y] });
          cubic = { x: x2, y: y2 };
        }
        break;
      }
      case "S": {
        if (a.length < 4 || a.length % 4 !== 0) return null;
        for (let i = 0; i < a.length; i += 4) {
          const x2 = rel ? x + a[i] : a[i];
          const y2 = rel ? y + a[i + 1] : a[i + 1];
          const ax = rel ? x + a[i + 2] : a[i + 2];
          const ay = rel ? y + a[i + 3] : a[i + 3];
          const x1 = cubic ? 2 * x - cubic.x : x;
          const y1 = cubic ? 2 * y - cubic.y : y;
          out.push({ c: "C", a: [x1, y1, x2, y2, ax, ay] });
          x = ax; y = ay;
          cubic = { x: x2, y: y2 };
        }
        break;
      }
      case "Q": {
        if (a.length < 4 || a.length % 4 !== 0) return null;
        for (let i = 0; i < a.length; i += 4) {
          const x1 = rel ? x + a[i] : a[i];
          const y1 = rel ? y + a[i + 1] : a[i + 1];
          x = rel ? x + a[i + 2] : a[i + 2];
          y = rel ? y + a[i + 3] : a[i + 3];
          out.push({ c: "Q", a: [x1, y1, x, y] });
          quad = { x: x1, y: y1 };
          cubic = null;
        }
        break;
      }
      case "T": {
        if (a.length < 2 || a.length % 2 !== 0) return null;
        for (let i = 0; i < a.length; i += 2) {
          const x1 = quad ? 2 * x - quad.x : x;
          const y1 = quad ? 2 * y - quad.y : y;
          x = rel ? x + a[i] : a[i];
          y = rel ? y + a[i + 1] : a[i + 1];
          out.push({ c: "Q", a: [x1, y1, x, y] });
          quad = { x: x1, y: y1 };
          cubic = null;
        }
        break;
      }
      case "A": {
        if (a.length < 7 || a.length % 7 !== 0) return null;
        for (let i = 0; i < a.length; i += 7) {
          const rx = a[i], ry = a[i + 1], rot = a[i + 2], laf = a[i + 3], sf = a[i + 4];
          x = rel ? x + a[i + 5] : a[i + 5];
          y = rel ? y + a[i + 6] : a[i + 6];
          out.push({ c: "A", a: [rx, ry, rot, laf, sf, x, y] });
        }
        cubic = null; quad = null;
        break;
      }
      case "Z": {
        out.push({ c: "Z", a: [] });
        x = sx; y = sy;
        cubic = null; quad = null;
        break;
      }
      default:
        return null;
    }
  }
  return out;
}

/** Serialize absolute commands back to a d string (canonical numbers). */
function serializeAbs(cmds: { c: string; a: number[] }[]): string {
  return cmds.map((cmd) => (cmd.a.length === 0 ? cmd.c : `${cmd.c}${cmd.a.map(fmtNum).join(" ")}`)).join(" ");
}

/** Bake a pure translate into a d string. Null when d carries anything the
 *  bake law refuses (fail-closed, never approximate). */
function bakeTranslateIntoD(d: string, tx: number, ty: number): string | null {
  if (tx === 0 && ty === 0) return canonicalizeD(d);
  const abs = absolutizeD(d);
  if (!abs) return null;
  const shifted = abs.map((cmd) => {
    switch (cmd.c) {
      case "M": case "L":
        return { c: cmd.c, a: [cmd.a[0] + tx, cmd.a[1] + ty] };
      case "C":
        return {
          c: "C",
          a: [cmd.a[0] + tx, cmd.a[1] + ty, cmd.a[2] + tx, cmd.a[3] + ty, cmd.a[4] + tx, cmd.a[5] + ty],
        };
      case "Q":
        return { c: "Q", a: [cmd.a[0] + tx, cmd.a[1] + ty, cmd.a[2] + tx, cmd.a[3] + ty] };
      case "A":
        return { c: "A", a: [cmd.a[0], cmd.a[1], cmd.a[2], cmd.a[3], cmd.a[4], cmd.a[5] + tx, cmd.a[6] + ty] };
      default:
        return cmd;
    }
  });
  return serializeAbs(shifted);
}

/** Split a compound d into its single-subpath d strings (each starts at its
 *  own M/m — relative commands after the M stay subpath-local). */
export function splitCompoundD(d: string): string[] {
  const t = tokenizeD(d);
  if ("error" in t) return [d];
  const subpaths: RawCmd[][] = [];
  let current: RawCmd[] = [];
  for (const cmd of t.cmds) {
    if ((cmd.c === "M" || cmd.c === "m") && current.length > 0) {
      subpaths.push(current);
      current = [];
    }
    current.push(cmd);
  }
  if (current.length > 0) subpaths.push(current);
  return subpaths.map((cmds) =>
    cmds.map((cmd) => (cmd.a.length === 0 ? cmd.c : `${cmd.c}${cmd.a.map(fmtNum).join(" ")}`)).join(" ")
  );
}

// ---------------------------------------------------------------------------
// The SVG walker: balanced tag stream with spans, inherited presentation
// attrs, ancestor translate and defs context. Shared with classify.ts
// (ONE walk, ONE law).
// ---------------------------------------------------------------------------

export interface WalkedElement {
  tag: string;
  /** Span of the OPEN tag alone (attribute surgery on containers). */
  start: number;
  openEnd: number;
  /** Full span of the element (open … close; self-closing = the open span). */
  end: number;
  attrs: Record<string, string>;
  /** Presentation attributes AFTER inheritance + style (the effective values). */
  effective: Record<string, string>;
  /** Nearest ancestor <g id> (raw, pre-namespacing). */
  groupId?: string;
  /** True when inside defs/clipPath/mask/pattern (never drawn directly). */
  inDefs: boolean;
  /** True when the ancestor-or-self transform chain is translate-only. */
  bakeableTransform: boolean;
  /** The accumulated translate of the ancestor-or-self chain. */
  translate: { x: number; y: number };
}

const PRESENTATION_ATTRS = [
  "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "opacity", "fill-opacity", "stroke-opacity", "font-family", "font-size", "text-anchor",
] as const;

const TAG_RE = /<(\/)?([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))*)\s*(\/?)>/g;

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of raw.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs[m[1]] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return attrs;
}

function parseStyleDecls(style: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const decl of style.split(";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    decls[decl.slice(0, idx).trim()] = decl.slice(idx + 1).trim();
  }
  return decls;
}

/** Subtrees the walker skips whole: hostile/animated subtrees the sanitizer
 *  strips anyway, and non-rendered containers whose contents the engine must
 *  never index (the defs family; gradients are collected separately). */
const SKIP_SUBTREES = new Set([
  "script", "foreignObject", "iframe", "embed", "object", "image", "use", "style",
  "animate", "animateTransform", "animateMotion", "set",
  "defs", "clipPath", "mask", "pattern", "linearGradient", "radialGradient", "filter", "marker", "symbol",
]);

export function walkSvgElements(svg: string): WalkedElement[] {
  const elements: WalkedElement[] = [];
  const stack: { tag: string; effective: Record<string, string>; groupId?: string; inDefs: boolean; bakeable: boolean; translate: { x: number; y: number }; el: WalkedElement | null }[] = [];
  let skipTag: string | null = null;
  let skipDepth = 0;
  for (const m of svg.matchAll(TAG_RE)) {
    const at = m.index;
    if (at === undefined) continue;
    const closing = m[1] === "/";
    const tag = m[2];
    const attrs = parseAttrs(m[3] ?? "");
    const selfClosing = m[4] === "/";
    if (skipTag !== null) {
      if (!closing && tag === skipTag && !selfClosing) skipDepth++;
      else if (closing && tag === skipTag) {
        skipDepth--;
        if (skipDepth === 0) skipTag = null;
      }
      continue;
    }
    if (SKIP_SUBTREES.has(tag) && !closing) {
      if (!selfClosing) {
        skipTag = tag;
        skipDepth = 1;
      }
      continue;
    }
    if (closing) {
      const open = stack.pop();
      if (open?.el && open.el.end === -1) open.el.end = at + m[0].length;
      continue;
    }
    const parent = stack[stack.length - 1];
    // Effective presentation map: inherited → own attrs → own style decls.
    const effective: Record<string, string> = { ...(parent?.effective ?? {}) };
    for (const key of PRESENTATION_ATTRS) {
      if (attrs[key] !== undefined) effective[key] = attrs[key];
    }
    if (attrs.style !== undefined) {
      for (const [k, v] of Object.entries(parseStyleDecls(attrs.style))) {
        if ((PRESENTATION_ATTRS as readonly string[]).includes(k)) effective[k] = v;
      }
    }
    // Transform chain: translate-only ancestors accumulate; anything else
    // poisons the subtree (the bake law — never silently mis-render).
    const translate = { ...(parent?.translate ?? { x: 0, y: 0 }) };
    let bakeable = parent ? parent.bakeable : true;
    const tf = attrs["transform"];
    if (tf !== undefined) {
      for (const t of tf.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
        const fn = t[1];
        const args = t[2].trim().length === 0 ? [] : t[2].trim().split(/[\s,]+/).map(Number);
        if (args.some((n) => !Number.isFinite(n))) { bakeable = false; continue; }
        if (fn === "translate" && (args.length === 1 || args.length === 2)) {
          translate.x += args[0];
          translate.y += args[1] ?? 0;
        } else if (fn === "matrix" && args.length === 6 && args[0] === 1 && args[1] === 0 && args[2] === 0 && args[3] === 1) {
          // The identity-scale matrix shape: a pure translate in disguise.
          translate.x += args[4];
          translate.y += args[5];
        } else {
          bakeable = false;
        }
      }
    }
    const el: WalkedElement = {
      tag,
      start: at,
      openEnd: at + m[0].length,
      end: -1,
      attrs,
      effective,
      groupId: tag === "g" ? attrs.id : parent?.groupId,
      inDefs: parent ? parent.inDefs : false,
      bakeableTransform: bakeable,
      translate: { x: translate.x, y: translate.y },
    };
    elements.push(el);
    stack.push({ tag, effective, groupId: el.groupId, inDefs: el.inDefs, bakeable, translate, el });
    if (selfClosing) {
      el.end = el.openEnd;
      stack.pop();
    }
  }
  return elements;
}

/** Balance check: every open tag closed, every close tag matched. Fail-closed
 *  on the first mismatch with a readable location. */
export function balanceCheck(svg: string): { ok: true } | { ok: false; error: string } {
  const stack: string[] = [];
  for (const m of svg.matchAll(TAG_RE)) {
    const closing = m[1] === "/";
    const tag = m[2];
    const selfClosing = m[4] === "/";
    if (closing) {
      const open = stack.pop();
      if (open !== tag) return { ok: false, error: `unbalanced markup: </${tag}> closes <${open ?? "nothing"}>` };
    } else if (!selfClosing) {
      stack.push(tag);
    }
  }
  if (stack.length > 0) return { ok: false, error: `unbalanced markup: <${stack[stack.length - 1]}> is never closed` };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// The normalizer proper.
// ---------------------------------------------------------------------------

function slugifyId(raw: string): string {
  const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/g, "");
  return slug || "el";
}

function validReconId(id: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/.test(id) && !id.includes("--") && !id.includes("::");
}

function escapeAttr(v: string): string {
  return v.replace(/"/g, "&quot;");
}

function shapeToPathD(tag: string, attrs: Record<string, string>): string | null {
  const num = (k: string, def = 0): number | null => {
    const v = attrs[k];
    if (v === undefined) return def;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  switch (tag) {
    case "rect": {
      const x = num("x"), y = num("y"), w = num("width"), h = num("height");
      if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) return null;
      let rx = num("rx", 0) ?? 0;
      let ry = num("ry", 0) ?? 0;
      if (rx === 0 && attrs.ry !== undefined) rx = ry;
      if (ry === 0 && attrs.rx !== undefined) ry = rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (rx > 0 && ry > 0) {
        return (
          `M ${fmtNum(x + rx)} ${fmtNum(y)} L ${fmtNum(x + w - rx)} ${fmtNum(y)} ` +
          `A ${fmtNum(rx)} ${fmtNum(ry)} 0 0 1 ${fmtNum(x + w)} ${fmtNum(y + ry)} ` +
          `L ${fmtNum(x + w)} ${fmtNum(y + h - ry)} ` +
          `A ${fmtNum(rx)} ${fmtNum(ry)} 0 0 1 ${fmtNum(x + w - rx)} ${fmtNum(y + h)} ` +
          `L ${fmtNum(x + rx)} ${fmtNum(y + h)} ` +
          `A ${fmtNum(rx)} ${fmtNum(ry)} 0 0 1 ${fmtNum(x)} ${fmtNum(y + h - ry)} ` +
          `L ${fmtNum(x)} ${fmtNum(y + ry)} ` +
          `A ${fmtNum(rx)} ${fmtNum(ry)} 0 0 1 ${fmtNum(x + rx)} ${fmtNum(y)} Z`
        );
      }
      return `M ${fmtNum(x)} ${fmtNum(y)} L ${fmtNum(x + w)} ${fmtNum(y)} L ${fmtNum(x + w)} ${fmtNum(y + h)} L ${fmtNum(x)} ${fmtNum(y + h)} Z`;
    }
    case "circle":
    case "ellipse": {
      const cx = num("cx"), cy = num("cy");
      const rx = tag === "circle" ? num("r") : num("rx");
      const ry = tag === "circle" ? num("r") : num("ry");
      if (cx === null || cy === null || rx === null || ry === null || rx <= 0 || ry <= 0) return null;
      return (
        `M ${fmtNum(cx - rx)} ${fmtNum(cy)} ` +
        `A ${fmtNum(rx)} ${fmtNum(ry)} 0 1 0 ${fmtNum(cx + rx)} ${fmtNum(cy)} ` +
        `A ${fmtNum(rx)} ${fmtNum(ry)} 0 1 0 ${fmtNum(cx - rx)} ${fmtNum(cy)} Z`
      );
    }
    case "line": {
      const x1 = num("x1"), y1 = num("y1"), x2 = num("x2"), y2 = num("y2");
      if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
      return `M ${fmtNum(x1)} ${fmtNum(y1)} L ${fmtNum(x2)} ${fmtNum(y2)}`;
    }
    case "polyline":
    case "polygon": {
      const pts = (attrs.points ?? "").trim().split(/[\s,]+/).map(Number);
      if (pts.length < 4 || pts.length % 2 !== 0 || pts.some((n) => !Number.isFinite(n))) return null;
      const pairs: string[] = [];
      for (let i = 0; i < pts.length; i += 2) pairs.push(`${fmtNum(pts[i])} ${fmtNum(pts[i + 1])}`);
      return `M ${pairs[0]} L ${pairs.slice(1).join(" L ")}${tag === "polygon" ? " Z" : ""}`;
    }
    default:
      return null;
  }
}

function collectGradientStops(svg: string): Map<string, string> {
  const stops = new Map<string, string>();
  for (const grad of svg.matchAll(/<(linearGradient|radialGradient)\b[^>]*>/gi)) {
    const at = grad.index;
    if (at === undefined) continue;
    const id = /\sid="([^"]+)"/.exec(grad[0])?.[1];
    if (!id || stops.has(id)) continue;
    const closeIdx = svg.toLowerCase().indexOf(`</${grad[1].toLowerCase()}>`, at + grad[0].length);
    const body = svg.slice(at + grad[0].length, closeIdx === -1 ? undefined : closeIdx);
    const stop = /<stop\b[^>]*>/i.exec(body)?.[0];
    const color = stop ? /\sstop-color\s*=\s*("([^"]*)"|'([^']*)')/i.exec(stop) : null;
    stops.set(id, color?.[2] ?? color?.[3] ?? "#000000");
  }
  return stops;
}

/** The finiteness gate: every numeric token in d / points / transform and
 *  every numeric attribute must be FINITE. Non-finite ⇒ the candidate fails
 *  with the element named — the parser's silent-degradation law can never be
 *  reached from this lane (the recorded Phase-1 gap, closed fail-closed). */
function gateFiniteness(svg: string): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const NUMERIC_ATTRS = [
    "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2",
    "fx", "fy", "offset", "stroke-width", "opacity", "fill-opacity", "stroke-opacity", "font-size",
  ];
  for (const m of svg.matchAll(TAG_RE)) {
    const attrs = parseAttrs(m[3] ?? "");
    const id = attrs.id ?? m[2];
    if (attrs.d !== undefined) {
      const t = tokenizeD(attrs.d);
      if ("error" in t) errors.push(`element "${id}": ${t.error}`);
    }
    if (attrs.points !== undefined) {
      const pts = attrs.points.trim().split(/[\s,]+/).map(Number);
      if (pts.some((n) => !Number.isFinite(n))) errors.push(`element "${id}": non-finite number in points`);
    }
    if (attrs.transform !== undefined) {
      for (const t of attrs.transform.matchAll(/[\w]+\s*\(([^)]*)\)/g)) {
        const args = t[1].trim().split(/[\s,]+/).map(Number);
        if (args.some((n) => !Number.isFinite(n))) errors.push(`element "${id}": non-finite number in transform`);
      }
    }
    for (const key of NUMERIC_ATTRS) {
      if (attrs[key] === undefined) continue;
      if (!Number.isFinite(Number(attrs[key]))) errors.push(`element "${id}": attribute ${key}="${attrs[key]}" is not a finite number`);
    }
    if (errors.length >= 8) break; // name the first few; the candidate fails regardless
  }
  return { ok: errors.length === 0, errors };
}

/** Rewrite every id under the candidate's namespace + rewrite internal
 *  references (url(#…), href="#…"). Charset-safe (WB_ID_RE law), unique,
 *  collision-free across candidates. */
function namespaceIds(svg: string, seed: string, warnings: string[]): string {
  const prefix = `r${seed.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase() || "e00000"}`;
  const renames = new Map<string, string>();
  const used = new Set<string>();
  let out = svg.replace(/\sid="([^"]+)"/g, (full, oldId: string) => {
    if (renames.has(oldId)) return ` id="${renames.get(oldId)}"`;
    const slug = slugifyId(oldId);
    let candidate = `${prefix}-${slug}`;
    let n = 2;
    while (used.has(candidate) || !validReconId(candidate)) {
      candidate = `${prefix}-${slug}${n}`;
      n += 1;
      if (n > 500) {
        candidate = `${prefix}-x${used.size + 1}`;
        break;
      }
    }
    used.add(candidate);
    renames.set(oldId, candidate);
    return ` id="${candidate}"`;
  });
  out = out.replace(/url\(#([^)]+)\)/g, (full, ref: string) => (renames.has(ref) ? `url(#${renames.get(ref)})` : full));
  out = out.replace(/((?:xlink:)?href)\s*=\s*"#([^"]+)"/g, (full, attr: string, ref: string) =>
    renames.has(ref) ? `${attr}="#${renames.get(ref)}"` : full
  );
  if (renames.size > 0) warnings.push(`${renames.size} id(s) namespaced under "${prefix}-*" (cross-candidate collision law)`);
  return out;
}

function serializePathAttrs(eff: Record<string, string>, id: string): string {
  const parts: string[] = [` id="${escapeAttr(id)}"`];
  for (const key of PRESENTATION_ATTRS) {
    const v = eff[key];
    if (v !== undefined) parts.push(` ${key}="${escapeAttr(v)}"`);
  }
  return parts.join("");
}

export interface NormalizeOptions {
  /** Seed for the ID namespace (the candidate id, or the raw-output hash). */
  idSeed: string;
}

export function normalizerVersion(): string {
  return RECONSTRUCTION_NORMALIZER_VERSION;
}

const LEAF_LEAVE_AS_IS = new Set(["text", "tspan", "title", "desc", "metadata"]);
const CONTAINER_TAGS = new Set(["svg", "g", "a", "switch"]);

/** The deterministic normalization pass (§7.2). PURE and sync — the same
 *  input + seed + version ⇒ byte-identical output (the battery pins it). */
export function normalizeReconstructedSvg(raw: string, opts: NormalizeOptions): NormalizeResult {
  const warnings: string[] = [];
  const compoundReview: CompoundReviewEntry[] = [];
  const dropped: DroppedEntry[] = [];

  // 0 — strip wrapper noise; refuse exotic markup.
  let text = raw
    .replace(/^\uFEFF/, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  if (/<!\[CDATA|<!ENTITY/i.test(text)) {
    return { ok: false, errors: ["the document carries CDATA/ENTITY markup — unsupported"] };
  }

  // 1 — balance (fail-closed BEFORE any rewrite).
  const balanced = balanceCheck(text);
  if (!balanced.ok) return { ok: false, errors: [balanced.error] };

  // 2 — THE FINITENESS GATE.
  const finite = gateFiniteness(text);
  if (!finite.ok) return { ok: false, errors: finite.errors };

  // viewBox synthesis: the wall's sniff REQUIRES a viewBox; model documents
  // often carry only width/height. Synthesize deterministically (warned).
  const rootOpen = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (rootOpen && !/\sviewBox\s*=/i.test(rootOpen)) {
    const w = Number(/\swidth\s*=\s*["']?([\d.]+)/i.exec(rootOpen)?.[1]);
    const h = Number(/\sheight\s*=\s*["']?([\d.]+)/i.exec(rootOpen)?.[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      text = text.replace(rootOpen, rootOpen.replace(/>$/, ` viewBox="0 0 ${fmtNum(w)} ${fmtNum(h)}">`));
      warnings.push(`synthesized viewBox="0 0 ${fmtNum(w)} ${fmtNum(h)}" from the root width/height`);
    }
  }

  // 3 — gradient stops for the flatten law.
  const gradientStops = collectGradientStops(text);

  // 4/5/6/7 — one rewrite pass over the walker.
  const walked = walkSvgElements(text);
  const rewrites: { start: number; end: number; replacement: string }[] = [];

  for (const el of walked) {
    if (el.inDefs) continue;
    if (LEAF_LEAVE_AS_IS.has(el.tag)) {
      // <text> family: bake translate-only chains into x/y (the engine reads
      // raw x/y) and STRIP the baked transform attribute (otherwise the
      // engine would shift twice); a non-bakeable ancestor retires the text
      // honestly.
      if (el.tag !== "text") continue;
      if (!el.bakeableTransform) {
        rewrites.push({ start: el.start, end: el.end === -1 ? el.start : el.end, replacement: "" });
        dropped.push({ id: el.attrs.id ?? `text@${el.start}`, reason: "text under a non-translate transform — the engine cannot place it honestly" });
        continue;
      }
      const tagText = text.slice(el.start, el.end === -1 ? el.start : el.end);
      const shifted = tagText
        .replace(/\stransform\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, "")
        .replace(/\sx\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, (full, v: string) => {
          const n = Number(v.replace(/["']/g, ""));
          return Number.isFinite(n) ? ` x="${fmtNum(n + el.translate.x)}"` : full;
        })
        .replace(/\sy\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, (full, v: string) => {
          const n = Number(v.replace(/["']/g, ""));
          return Number.isFinite(n) ? ` y="${fmtNum(n + el.translate.y)}"` : full;
        });
      if (shifted !== tagText) rewrites.push({ start: el.start, end: el.end === -1 ? el.start : el.end, replacement: shifted });
      continue;
    }

    // Containers: when the translate chain baked below them, their OWN
    // transform attribute must GO — otherwise the engine (and Chromium)
    // would shift the already-baked geometry a second time.
    if (CONTAINER_TAGS.has(el.tag)) {
      if (el.bakeableTransform && el.attrs.transform !== undefined) {
        const openTag = text.slice(el.start, el.openEnd);
        const stripped = openTag.replace(/\stransform\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, "");
        if (stripped !== openTag) rewrites.push({ start: el.start, end: el.openEnd, replacement: stripped });
      }
      continue;
    }

    const id = el.attrs.id ?? `el@${el.start}`;
    const eff = { ...el.effective };
    // The caps law: a path that declares a stroke MUST carry a usable
    // stroke-width. Model SVGs often inherit nothing usable — default to
    // the corpus's marker width, warned (never silently).
    if (eff.stroke !== undefined && eff.stroke !== "none" && eff["stroke-width"] === undefined) {
      eff["stroke-width"] = "4";
      warnings.push(`element "${id}": stroke declared without a usable stroke-width — defaulted to the corpus marker width 4`);
    }

    // 6a — non-bakeable transform chain: leave untouched; the classifier
    // marks it unsupported (never silently mis-rendered).
    if (!el.bakeableTransform) continue;

    // clip-path / mask / filter attrs: the engine cannot ride them.
    const clipish = ["clip-path", "mask", "filter"].filter((k) => el.attrs[k] !== undefined);
    if (clipish.length > 0) {
      warnings.push(`element "${id}" carries ${clipish.join("/")} — unsupported, the classifier retires it`);
      continue;
    }

    // 4 — shapes → paths.
    let d: string | null;
    if (el.tag === "path") {
      d = el.attrs.d ?? null;
      if (d === null) {
        dropped.push({ id, reason: "path element without d" });
        continue;
      }
    } else {
      d = shapeToPathD(el.tag, el.attrs);
      if (d === null) {
        dropped.push({ id, reason: `unsupported <${el.tag}> shape (missing or degenerate geometry)` });
        continue;
      }
    }

    // 3 — paint servers: gradient → first stop (warned); any other url()
    // reference → left for the classifier's unsupported verdict. The
    // flattened values are written back into the SERIALIZED attr map below
    // (a flatten that never reaches the bytes is a lie).
    let fill = eff.fill;
    let stroke = eff.stroke;
    for (const [key, val] of [["fill", fill], ["stroke", stroke]] as const) {
      const urlRef = /^url\(#([^)]+)\)$/.exec(val ?? "");
      if (!urlRef) continue;
      const stop = gradientStops.get(urlRef[1]);
      if (stop) {
        if (key === "fill") fill = stop;
        else stroke = stop;
        warnings.push(`element "${id}": ${key} gradient url(#${urlRef[1]}) flattened to its first stop ${stop}`);
      } else {
        warnings.push(`element "${id}": ${key} references a non-gradient paint server url(#${urlRef[1]}) — unsupported, the classifier retires it`);
      }
    }
    const effOut = {
      ...eff,
      ...(fill !== eff.fill ? { fill } : {}),
      ...(stroke !== eff.stroke ? { stroke } : {}),
    };

    // 6b — bake the accumulated translate.
    const baked = bakeTranslateIntoD(d, el.translate.x, el.translate.y);
    if (baked === null) {
      dropped.push({ id, reason: "path data could not be baked exactly (arity/finiteness)" });
      continue;
    }

    // 7 — compound handling (the checkTeleport law, made passable).
    const subpaths = splitCompoundD(baked);
    if (subpaths.length > 1) {
      const fillCarrying = fill !== undefined && fill !== "none";
      if (fillCarrying) {
        compoundReview.push({
          id,
          d: baked,
          fill,
          groupId: el.groupId,
          reason: "fill-carrying compound path — splitting would turn enclosed holes solid; needs an author decision",
        });
        // Retired: REMOVED from the candidate document (the teleport law
        // would refuse the whole candidate otherwise); retained above for review.
        rewrites.push({ start: el.start, end: el.end === -1 ? el.start : el.end, replacement: "" });
        continue;
      }
      const base = slugifyId(id);
      const parts: string[] = [];
      for (let i = 0; i < subpaths.length; i++) {
        parts.push(`<path${serializePathAttrs(effOut, `${base}-s${i + 1}`)} d="${subpaths[i]}"/>`);
      }
      rewrites.push({ start: el.start, end: el.end === -1 ? el.start : el.end, replacement: parts.join("") });
      continue;
    }

    // Single-subpath path: rewrite canonically with materialized attrs.
    const attrsStr = serializePathAttrs(effOut, id);
    rewrites.push({
      start: el.start,
      end: el.end === -1 ? el.start : el.end,
      replacement: `<path${attrsStr} d="${baked}"/>`,
    });
  }

  // Apply rewrites back-to-front (spans stay valid; spans never overlap —
  // containers and leave-as-is elements are never rewritten).
  rewrites.sort((a, b) => b.start - a.start);
  let out = text;
  for (const r of rewrites) out = out.slice(0, r.start) + r.replacement + out.slice(r.end);

  // 8 — ID namespacing + reference rewriting (split ids participate too).
  out = namespaceIds(out, opts.idSeed, warnings);

  return { ok: true, svg: out, warnings, compoundReview, dropped };
}
