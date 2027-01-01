// Keynote Slides (render mode "slides") — vertical-native kinetic-typography
// explainers, the "designed slide" format popular on Shorts/Reels.
//
// Instead of AI storyboard art + camera moves, every scene becomes ONE
// designed slide: huge headline typography on a clean studio background,
// accent-colored keywords, badge pills ("TIP"/"NEWS"), data counters
// ("27.4 W"), comparison bars, dark spec cards, numbered step cards, price
// chips and minimal line icons — one idea per beat, timed by the scene's
// narration WAV. The geometry is 9:16 from the start (1080x1920), so nothing
// is ever center-cropped from a landscape master.
//
// Pipeline contract (mirrors music.ts / motion.ts boundaries):
//   1. planSlides()      — one SlideSpec per scene: an LLM designs the deck
//                          from the script; a deterministic heuristic planner
//                          fills in when the LLM is unavailable or malformed.
//                          Specs persist as slides.json next to the scenes so
//                          re-renders never re-bill the deck design.
//   2. slideHtml()       — pure spec → HTML composer (no I/O, unit-tested).
//   3. ensureSlideImages() — Playwright + the bundled Chromium screenshot the
//                          HTML at 2160x3840 (2x supersample, same trick the
//                          Ken Burns graph uses) into slide-NN.png files.
//   4. render.ts         — feeds each PNG through the same zoompan/segment/
//                          transitions/loudnorm pipeline as the other modes.
//
// The visual language is tuned against the reference format: near-white
// radial studio backdrop, near-black ink, one accent per slide, one focal
// element per beat, no clutter. Sound stays in the existing audiomix engine.
//
// Brand kit (per-video): an accent hex recolors EVERY slide's highlight
// system at composer level (CSS custom properties — no deck re-design, no
// re-billing, instant preview of a rebrand), and an uploaded logo gets a
// small corner badge on every slide when enabled. A single slide's design
// can also be re-rolled (fresh LLM take) without touching the rest of the
// deck — see rerollSlideSpec().

import fs from "fs";
import path from "path";
import type { Scene } from "./types";
import { videoDir } from "./ai";
import { aiCall } from "./budget";
import { chatComplete } from "./providers/chat";
import { parseJsonLoose } from "./ai";
import * as storage from "./storage";
import { FOCAL_CENTER, zoompanForShot, OUTPUT_SIZES, type MotionScenePlan, type MotionSettings } from "./motion";
// S165 — the ONE engine launch-args source: the slides engine's private
// chromium args copy rides the shared constant, so the srgb/font-hinting
// render-farm determinism flags reach the slide rasterizer too.
import { WB_CHROMIUM_LAUNCH_ARGS } from "./render-kernel/chromium";

// The brand-kit leaf (Phase Six extraction): ONE authority for the accent
// sanitizer + readable-ink law, shared with the client-safe playbook adapters.
import { storyCaptionLayout } from "./story-caption-style";
import { sanitizeBrandAccent, readableInk } from "./slides-brand";
export { sanitizeBrandAccent, readableInk };

// ---------------------------------------------------------------------------
// Catalogs
// ---------------------------------------------------------------------------

export const SLIDE_LAYOUTS = [
  "statement", // big type only — kicker badge + headline (+ accent/highlight/strike)
  "icon", // headline + minimal line pictogram + small-caps footer
  "photo", // headline + rounded scene-art card (falls back to icon when no art)
  "counter", // huge number + unit + small-caps sub-caption (+ optional bars)
  "bars", // comparison bars + title + source note
  "card", // dark spec card — stacked big/small line pairs
  "steps", // white numbered step card under a small-caps header
  "price", // yellow price chip + footer (+ optional icon)
] as const;

export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const SLIDE_ACCENTS = ["yellow", "green", "red", "blue", "mono"] as const;
export type SlideAccent = (typeof SLIDE_ACCENTS)[number];

// ---------------------------------------------------------------------------
// Brand kit — accent override + corner logo badge (composer-level)
// ---------------------------------------------------------------------------

/** Per-video brand overrides applied when the slide HTML is composed. */
export interface SlideBrand {
  /** #rrggbb — replaces every catalog accent (mono/ink stays ink). */
  accentHex: string | null;
  /** Absolute file:// URL of the uploaded logo — badge shown when set. */
  logoUrl: string | null;
}

/** :root custom properties that recolor the accent system (empty → catalog). */
export function brandCssVars(brand: SlideBrand | null): string {
  if (!brand?.accentHex) return "";
  return `:root{--brand:${brand.accentHex};--brand-ink:${readableInk(brand.accentHex)};}`;
}

/** The video's uploaded logo STORAGE KEY (any supported ext), null when absent.
 *  Stage 4a (T-4.0): storage-backed — the logo is a persistent per-video
 *  object, so it must live in the bucket under s3, not on the web pod's disk. */
export async function brandLogoKey(videoId: string): Promise<string | null> {
  for (const ext of ["png", "webp", "svg"]) {
    const key = `${videoId}/brand-logo.${ext}`;
    if (await storage.exists(key)) return key;
  }
  return null;
}

export async function hasBrandLogo(videoId: string): Promise<boolean> {
  return (await brandLogoKey(videoId)) !== null;
}

/** Resolve a video row's brand fields into the composer shape (null = catalog).
 *  The logo is materialized to a local path for the browser's file:// URL
 *  (no-op locally, etag-pinned cache copy under s3). */
export async function slideBrandFor(
  videoId: string,
  brandAccent: string | null,
  brandLogoOn: boolean | null
): Promise<SlideBrand | null> {
  const accentHex = sanitizeBrandAccent(brandAccent);
  const logoKey = brandLogoOn === false ? null : await brandLogoKey(videoId);
  const logoPath = logoKey ? await storage.materialize(logoKey).catch(() => null) : null;
  if (!accentHex && !logoPath) return null;
  return {
    accentHex,
    logoUrl: logoPath ? `file://${logoPath}` : null,
  };
}

export const SLIDE_ICONS = [
  "laptop", "phone", "chip", "gamepad", "calendar", "battery", "flame",
  "clock", "cart", "cloud", "bolt", "chart", "dollar", "box", "lock", "wifi",
] as const;
export type SlideIcon = (typeof SLIDE_ICONS)[number];

export interface SlideBar {
  label: string; // small-caps row label ("TYPICAL LAPTOP ASLEEP")
  valueText: string; // right-aligned value ("UNDER 2 W")
  weight: number; // 0..1 relative fill
  highlight?: boolean; // the row the slide is about (accent fill)
}

export interface SlideSpec {
  layout: SlideLayout;
  accent: SlideAccent;
  badge: string | null; // pill above the headline ("TIP", "NEWS", "HOT")
  headline: string; // the big text (the visual)
  accentWord: string | null; // a word inside headline to color/highlight
  highlight: boolean; // paint accentWord (or whole headline) with the accent box
  strike: boolean; // red strikethrough — the "correction gag"
  footer: string | null; // small-caps caption under the focal element
  icon: SlideIcon | null; // icon layout pictogram
  number: string | null; // counter big value ("27.4", "29,239,000,000")
  unit: string | null; // counter unit ("W", "%", "×")
  subLabel: string | null; // counter small-caps line under the number
  bars: SlideBar[]; // bars rows (also allowed on "counter")
  cardTitle: string | null; // dark card small-caps header
  cardLines: { big: string; small: string | null }[]; // dark card rows
  steps: { label: string; n: string }[]; // numbered steps
  priceLabel: string | null; // "From"
  priceValue: string | null; // "$2,599"
  source: string | null; // citation line ("Source: Notebookcheck, 2020")
  useImage: boolean; // photo layout: embed the scene's storyboard art
}

// ---------------------------------------------------------------------------
// Sanitizer — every spec that reaches the renderer comes from here
// ---------------------------------------------------------------------------

const clampStr = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > 0 ? s.slice(0, max) : null;
};

const clampNumText = (v: unknown): string | null => {
  const s = clampStr(v, 14);
  return s && /^[-+]?[$€£]?[\d.,]+\s*[%×xX]?$/.test(s) ? s : null;
};

/** Coerce arbitrary LLM/JSON data into a valid SlideSpec (never throws). */
export function sanitizeSlideSpec(raw: unknown): SlideSpec {
  const r = (raw ?? {}) as Record<string, unknown>;
  const layout = (SLIDE_LAYOUTS as readonly string[]).includes(String(r.layout))
    ? (r.layout as SlideLayout)
    : "statement";
  const accent = (SLIDE_ACCENTS as readonly string[]).includes(String(r.accent))
    ? (r.accent as SlideAccent)
    : "yellow";
  const icon = (SLIDE_ICONS as readonly string[]).includes(String(r.icon))
    ? (r.icon as SlideIcon)
    : null;

  const headline = clampStr(r.headline, 120) ?? "Next slide";
  const accentWordRaw = clampStr(r.accentWord, 40);
  // The accent word must actually appear in the headline, else the template
  // can't wrap it — drop it instead of rendering a highlight around nothing.
  const accentWord =
    accentWordRaw && headline.toLowerCase().includes(accentWordRaw.toLowerCase())
      ? accentWordRaw
      : null;

  const bars = Array.isArray(r.bars)
    ? r.bars
        .map((b) => {
          const row = (b ?? {}) as Record<string, unknown>;
          const weight = Number(row.weight);
          return {
            label: clampStr(row.label, 28) ?? "",
            valueText: clampStr(row.valueText, 14) ?? "",
            weight: Number.isFinite(weight) ? Math.min(1, Math.max(0.04, weight)) : 0.5,
            highlight: row.highlight === true,
          };
        })
        .filter((b) => b.label.length > 0)
        .slice(0, 4)
    : [];

  const cardLines = Array.isArray(r.cardLines)
    ? r.cardLines
        .map((l) => {
          const row = (l ?? {}) as Record<string, unknown>;
          return {
            big: clampStr(row.big, 44) ?? "",
            small: clampStr(row.small, 64),
          };
        })
        .filter((l) => l.big.length > 0)
        .slice(0, 6)
    : [];

  const steps = Array.isArray(r.steps)
    ? r.steps
        .map((s, i) => {
          const row = (s ?? {}) as Record<string, unknown>;
          return {
            label: clampStr(row.label, 32) ?? "",
            n: clampStr(row.n, 3) ?? String(i + 1).padStart(2, "0"),
          };
        })
        .filter((s) => s.label.length > 0)
        .slice(0, 5)
    : [];

  return {
    layout,
    accent,
    badge: clampStr(r.badge, 12)?.toUpperCase() ?? null,
    headline,
    accentWord,
    highlight: r.highlight === true,
    strike: r.strike === true,
    footer: clampStr(r.footer, 48),
    icon,
    number: clampNumText(r.number),
    unit: clampStr(r.unit, 8),
    subLabel: clampStr(r.subLabel, 64),
    bars,
    cardTitle: clampStr(r.cardTitle, 48),
    cardLines,
    steps,
    priceLabel: clampStr(r.priceLabel, 24),
    priceValue: clampStr(r.priceValue, 14),
    source: clampStr(r.source, 80),
    useImage: r.useImage === true,
  };
}

// ---------------------------------------------------------------------------
// Deterministic fallback planner — no LLM required
// ---------------------------------------------------------------------------

/** First number (with optional unit) found in free prose, e.g. "27.4 watts". */
const UNIT_WORDS: Record<string, string> = {
  percent: "%", "%": "%", watt: "W", watts: "W", w: "W",
  dollar: "$", dollars: "$", usd: "$", hour: "h", hours: "h", hrs: "h",
  minute: "min", minutes: "min", min: "min", second: "s", seconds: "s",
  day: "d", days: "d", year: "yr", years: "yr", yrs: "yr",
  gb: "GB", gigabyte: "GB", gigabytes: "GB", tb: "TB", mb: "MB",
  kg: "kg", km: "km", miles: "mi", times: "×", x: "×",
};

export function extractNumber(text: string): { number: string; unit: string | null } | null {
  // "$2,599" | "27.4 W" | "8x" | "12 percent" — number, optional symbol, optional unit word
  const m = text.match(
    /[$€£]?\d[\d,]*(?:\.\d+)?(?:\s*(?:%|×|x)\b|\s*(percent|watts?|dollars?|hours?|hrs?|minutes?|mins?|seconds?|days?|years?|yrs?|gigabytes?|gb|tb|mb|kg|km|miles?)\b)?/i
  );
  if (!m) return null;
  const rawNum = m[0].trim();
  let number = rawNum;
  let unit: string | null = null;
  const unitMatch = rawNum.match(/(?:%|×|x)$/i);
  if (unitMatch) {
    unit = unitMatch[0] === "x" || unitMatch[0] === "X" ? "×" : unitMatch[0];
    number = rawNum.slice(0, rawNum.length - unitMatch[0].length).trim();
  } else {
    const word = m[1]?.toLowerCase();
    if (word) {
      unit = UNIT_WORDS[word] ?? null;
      number = rawNum.replace(new RegExp(`\\s*${m[1]}$`, "i"), "").trim();
    }
  }
  if (!/[\d]/.test(number)) return null;
  return { number, unit };
}

const QUESTION_RE = /\?\s*$/;
const SHORT_WORDS = 7;

/**
 * Heuristic deck design when the LLM is unavailable. Reads the scene's own
 * caption/narration: numbers become counters, comparisons become bars,
 * questions and punchy captions become statements, art (when present)
 * becomes a photo card.
 */
export function fallbackSlideForScene(
  scene: Scene,
  opts: { hasImage: boolean; topic?: string | null }
): SlideSpec {
  const text = `${scene.caption} ${scene.narration}`;
  const num = extractNumber(text);
  const caption = scene.caption?.trim() || scene.title?.trim() || "Next slide";

  // Two numbers + a comparative word → comparison bars.
  const comparative = /\b(versus|vs\.?|more than|less than|faster|slower|cheaper|hotter|compared|times)\b/i.test(text);
  if (num && comparative) {
    const n2 = extractNumber(text.replace(num.number, "")) ?? { number: "1", unit: num.unit };
    const a = parseFloat(num.number.replace(/[^0-9.]/g, "")) || 1;
    const b = parseFloat(n2.number.replace(/[^0-9.]/g, "")) || 1;
    const hi = Math.max(a, b);
    return sanitizeSlideSpec({
      layout: "counter",
      accent: "red",
      headline: caption,
      number: num.number,
      unit: num.unit,
      subLabel: scene.title,
      bars: [
        { label: "THIS", valueText: num.number + (num.unit ?? ""), weight: a / hi, highlight: true },
        { label: "TYPICAL", valueText: n2.number + (n2.unit ?? ""), weight: b / hi },
      ],
      footer: null,
    });
  }

  if (num) {
    return sanitizeSlideSpec({
      layout: "counter",
      accent: "blue",
      headline: caption,
      number: num.number,
      unit: num.unit,
      subLabel: scene.title,
      footer: null,
      source: null,
    });
  }

  if (opts.hasImage) {
    return sanitizeSlideSpec({
      layout: "photo",
      accent: scene.rehook ? "red" : "yellow",
      badge: scene.rehook ? "WAIT" : null,
      headline: caption,
      accentWord: null,
      footer: null,
      useImage: true,
    });
  }

  const statement = QUESTION_RE.test(caption) || caption.split(/\s+/).length <= SHORT_WORDS;
  return sanitizeSlideSpec({
    layout: statement ? "statement" : "icon",
    accent: scene.rehook ? "red" : "yellow",
    badge: scene.rehook ? "WAIT" : null,
    headline: caption,
    accentWord: null,
    footer: statement ? null : scene.title,
    icon: statement ? null : "bolt",
  });
}

// ---------------------------------------------------------------------------
// LLM deck planner (with cache + fallback)
// ---------------------------------------------------------------------------

export interface SlidePlanContext {
  topic: string | null;
  niche: string | null;
  tone: string | null;
}

const PLAN_SYSTEM =
  "You are an art director for keynote-style vertical explainer shorts (clean white studio background, huge typography, one idea per slide — the Apple-keynote-meets-Shorts format). You turn a narrated scene script into a slide deck where the TYPE IS THE VISUAL. You always respond with STRICT JSON only — no markdown, no commentary.";

const PLAN_RULES = `LAYOUT CATALOG (pick per scene):
- "statement": pure typography — kicker badge + huge headline. For questions, punchlines, pivots ("How?", "The catch?", "On sale").
- "icon": headline + one minimal line pictogram (icon id) + small-caps footer. For object-level facts ("gaming." + gamepad).
- "photo": headline + the scene's existing art in a rounded card (useImage: true). Only when the scene has rich visual art worth showing.
- "counter": HUGE number + unit + small-caps sub-caption, optional comparison bars. For stats ("0.0 W", "27.4 W", "8×").
- "bars": 2-3 horizontal comparison bars (label, valueText, weight 0..1, highlight on THE row the scene is about) + source note. Only with genuinely comparable numbers.
- "card": dark rounded spec card — cardTitle + 2-5 cardLines each {big, small}. For spec sheets / stacked facts.
- "steps": numbered white card — 2-4 steps {label, n}. For how-to sequences.
- "price": yellow price chip — priceLabel ("From") + priceValue ("$2,599"). For costs.

HARD RULES:
- headline: MAX 6 words, match the scene's narration meaning, sentence case, a period is allowed for punch.
- ONE idea per slide — the slide must make sense while the narration for that scene plays.
- Extract REAL numbers from the narration (never invent). counter.number: digits/commas/decimal only (max 14 chars); unit separate ("W", "%", "GB", "×").
- accent (one per slide): yellow = tips/highlights, green = wins/savings/positive, red = warnings/costs/heat/danger, blue = facts/tech/neutral data, mono = stark statements.
- badge ("TIP","NEWS","HOT","WAIT","NEW") ONLY when the narration is literally a tip/news flash/alert — most slides have no badge.
- accentWord: one word from the headline to color or highlight-box. Use with highlight:true for the yellow-marker look.
- strike:true ONLY for a correction gag (state something, then strike it).
- footer: small-caps label under the visual (max 4 words) — the subject ("WINDOWS LAPTOP") or a context line.
- source: only when the narration cites a study/publication ("Source: Notebookcheck, 2020").
- Vary layouts across the deck — never 5 counters in a row. statement/icon carry the narrative beats; data layouts carry the evidence.

Return a STRICT JSON array with EXACTLY one object per scene, in order, keys:
layout, accent, badge, headline, accentWord, highlight, strike, footer, icon, number, unit, subLabel, bars, cardTitle, cardLines, steps, priceLabel, priceValue, source, useImage
Use null/[]/false for unused keys. No extra keys, no commentary.`;

function scenesBrief(scenes: Scene[]): string {
  return scenes
    .map(
      (s) =>
        `Scene ${s.index} — title: "${s.title}" | caption: "${s.caption}" | narration: "${s.narration}"${
          s.rehook ? " [REHOOK — pattern-interrupt beat]" : ""
        }`
    )
    .join("\n");
}

/** slides.json — the persisted deck (re-renders reuse it verbatim). */
export function slidesJsonPath(videoId: string): string {
  return path.join(videoDir(videoId), "slides.json");
}

export function loadSlideDeck(videoId: string): SlideSpec[] | null {
  try {
    const raw = JSON.parse(fs.readFileSync(slidesJsonPath(videoId), "utf8")) as unknown;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    return raw.map(sanitizeSlideSpec);
  } catch {
    return null;
  }
}

/**
 * Design (or load the cached) slide deck for a video. Never throws — any
 * LLM failure falls back to the deterministic planner per scene, so a
 * missing/misconfigured chat provider degrades instead of blocking renders.
 */
export async function planSlides(
  videoId: string,
  scenes: Scene[],
  ctx: SlidePlanContext,
  opts: { force?: boolean } = {}
): Promise<{ specs: SlideSpec[]; source: "cache" | "llm" | "fallback" }> {
  if (!opts.force) {
    const cached = loadSlideDeck(videoId);
    // Previews render the FIRST N scenes — a longer cached deck slices fine.
    if (cached && cached.length >= scenes.length)
      return { specs: cached.slice(0, scenes.length), source: "cache" };
  }

  const imageByIndex = new Set(
    scenes.filter((s) => fs.existsSync(path.join(videoDir(videoId), `scene-${String(s.index).padStart(2, "0")}.png`))).map((s) => s.index)
  );

  try {
    const raw = await aiCall("llm", "slide deck design", () =>
      chatComplete({
        system: PLAN_SYSTEM,
        user: `Topic: "${ctx.topic ?? ""}"
Niche: ${ctx.niche ?? "general"}
Tone: ${ctx.tone ?? "informative"}

${PLAN_RULES}

SCENES:
${scenesBrief(scenes)}`,
      })
    );
    const parsed = parseJsonLoose(raw);
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray((parsed as { slides?: unknown[] })?.slides) ? (parsed as { slides: unknown[] }).slides : null);
    if (arr && arr.length === scenes.length) {
      const specs = arr.map((s, i) => {
        const spec = sanitizeSlideSpec(s);
        // The LLM cannot know which scenes have art on disk — reconcile.
        if (spec.layout === "photo") spec.useImage = imageByIndex.has(scenes[i].index);
        return spec;
      });
      fs.mkdirSync(videoDir(videoId), { recursive: true });
      fs.writeFileSync(slidesJsonPath(videoId), JSON.stringify(specs, null, 2));
      return { specs, source: "llm" };
    }
  } catch {
    // fall through to the deterministic planner
  }

  const specs = scenes.map((s) =>
    fallbackSlideForScene(s, { hasImage: imageByIndex.has(s.index), topic: ctx.topic })
  );
  fs.mkdirSync(videoDir(videoId), { recursive: true });
  fs.writeFileSync(slidesJsonPath(videoId), JSON.stringify(specs, null, 2));
  return { specs, source: "fallback" };
}

// ---------------------------------------------------------------------------
// Per-slide re-roll — fresh design for ONE scene (Scene Studio)
// ---------------------------------------------------------------------------

export interface SlideRerollResult {
  spec: SlideSpec;
  source: "llm" | "fallback";
}

const _sceneImageName = (index: number) =>
  `scene-${String(index).padStart(2, "0")}.png`;

/**
 * Design ONE slide fresh, without touching the rest of the deck. The LLM gets
 * the scene brief plus the previous design (explicitly told to differ), so a
 * re-roll is a genuinely new take — not the same spec re-served. Falls back
 * to the deterministic planner with a rotated accent when the LLM is
 * unavailable, so the button always yields a visible change. Never throws.
 */
export async function rerollSlideSpec(
  scene: Scene,
  ctx: SlidePlanContext,
  previous: SlideSpec | null,
  opts: { hasImage: boolean } = { hasImage: false }
): Promise<SlideRerollResult> {
  const previousBrief = previous
    ? `PREVIOUS DESIGN for this scene (you are replacing it — give a FRESH take: a different layout or different accent/highlight treatment, still true to the narration): layout=${previous.layout}, accent=${previous.accent}, badge=${previous.badge ?? "none"}, headline="${previous.headline}"\n`
    : "";
  try {
    const raw = await aiCall("llm", "single slide redesign", () =>
      chatComplete({
        system: PLAN_SYSTEM,
        user: `Topic: "${ctx.topic ?? ""}"
Niche: ${ctx.niche ?? "general"}
Tone: ${ctx.tone ?? "informative"}

${PLAN_RULES}
${previousBrief}
Design EXACTLY ONE slide for the scene below. Return a STRICT JSON object (NOT an array) with exactly these keys:
layout, accent, badge, headline, accentWord, highlight, strike, footer, icon, number, unit, subLabel, bars, cardTitle, cardLines, steps, priceLabel, priceValue, source, useImage
Use null/[]/false for unused keys. No extra keys, no commentary.

SCENE:
${scenesBrief([scene])}`,
      })
    );
    const parsed = parseJsonLoose(raw);
    const obj = Array.isArray(parsed) ? parsed[0] : parsed;
    if (obj && typeof obj === "object") {
      const spec = sanitizeSlideSpec(obj);
      // The LLM cannot see the disk — reconcile photo art availability.
      if (spec.layout === "photo") spec.useImage = opts.hasImage;
      return { spec, source: "llm" };
    }
  } catch {
    // fall through to the deterministic planner
  }

  const spec = fallbackSlideForScene(scene, { hasImage: opts.hasImage, topic: ctx.topic });
  // Rotate the accent off the previous one so even the no-LLM path differs.
  const rotate: SlideAccent[] = ["yellow", "blue", "green", "red", "mono"];
  const prevIdx = previous ? rotate.indexOf(previous.accent) : -1;
  spec.accent = rotate[(prevIdx + 1 + rotate.length) % rotate.length];
  return { spec, source: "fallback" };
}

/**
 * Persist one re-designed slide back into slides.json (array is aligned with
 * the video's scene order, mirroring planSlides/render.ts). Returns the full
 * updated deck, or null when no deck exists yet (call planSlides first).
 */
export function saveSlideSpecAt(
  videoId: string,
  deckPosition: number,
  spec: SlideSpec
): SlideSpec[] | null {
  const deck = loadSlideDeck(videoId);
  if (!deck || deckPosition < 0 || deckPosition >= deck.length) return null;
  deck[deckPosition] = spec;
  fs.mkdirSync(videoDir(videoId), { recursive: true });
  fs.writeFileSync(slidesJsonPath(videoId), JSON.stringify(deck, null, 2));
  return deck;
}

// ---------------------------------------------------------------------------
// HTML composer (pure — unit-tested)
// ---------------------------------------------------------------------------

const ACCENT_HEX: Record<SlideAccent, string> = {
  yellow: "#FFC918",
  green: "#00A64F",
  red: "#FF3B30",
  blue: "#0A7CFF",
  mono: "#0D0D0F",
};

/** Headline size by text length — huge type is the whole point of the format. */
export function headlineFontPx(len: number): number {
  if (len <= 10) return 176;
  if (len <= 20) return 148;
  if (len <= 36) return 118;
  if (len <= 60) return 96;
  return 80;
}

const FONT_STACK =
  "'Carlito','Liberation Sans','Noto Sans SC',sans-serif";

const BASE_CSS = `
* { margin:0; padding:0; box-sizing:border-box; }
html,body { width:1080px; height:1920px; overflow:hidden; }
body {
  font-family:${FONT_STACK};
  color:#0D0D0F;
  background:
    radial-gradient(120% 90% at 50% 42%, #ffffff 0%, #f7f7f8 55%, #e9e9ec 100%);
  display:flex; flex-direction:column; align-items:center; justify-content:center;
  position:relative;
}
.stage { width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:0 90px; position:relative; }
.badge {
  display:inline-block; background:var(--brand, ${ACCENT_HEX.yellow}); color:var(--brand-ink, #0D0D0F);
  font-weight:700; font-size:34px; letter-spacing:0.12em;
  padding:14px 40px; border-radius:999px; margin-bottom:56px;
}
.headline {
  font-weight:700; letter-spacing:-0.025em; line-height:1.04;
  text-align:center; text-wrap:balance;
}
.headline .accent { padding:2px 22px; border-radius:14px; }
.hl-yellow .accent, .hl .accent { background:var(--brand, ${ACCENT_HEX.yellow}); color:var(--brand-ink, #0D0D0F); }
.strike { text-decoration:line-through; text-decoration-color:${ACCENT_HEX.red}; text-decoration-thickness:14px; }
.brand-badge {
  position:absolute; top:54px; right:64px; height:76px; max-width:300px;
  object-fit:contain; object-position:right center;
}
.footer {
  font-size:30px; font-weight:600; letter-spacing:0.22em; text-transform:uppercase;
  color:#8B8B92; text-align:center; margin-top:48px;
}
.source {
  position:absolute; bottom:110px; left:0; right:0; text-align:center;
  font-size:26px; color:#A0A0A6; letter-spacing:0.02em;
}
.icon-wrap { margin-top:64px; }
.icon-wrap svg { width:440px; height:440px; display:block; margin:0 auto; }
.photo-card {
  margin-top:64px; width:880px; border-radius:48px; overflow:hidden;
  box-shadow:0 40px 90px rgba(13,13,15,0.14);
}
.photo-card img { width:100%; height:660px; object-fit:cover; display:block; }
.num { font-size:300px; font-weight:700; letter-spacing:-0.04em; line-height:0.95; text-align:center; font-variant-numeric:tabular-nums; }
.num .unit { font-size:96px; font-weight:600; color:#8B8B92; letter-spacing:0; margin-left:18px; }
.sub { font-size:34px; font-weight:600; letter-spacing:0.2em; text-transform:uppercase; color:#8B8B92; margin-top:56px; text-align:center; }
.bars { width:100%; max-width:860px; margin-top:88px; display:flex; flex-direction:column; gap:44px; }
.bar-row .bar-head { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:16px; }
.bar-row .bar-label { font-size:28px; font-weight:600; letter-spacing:0.16em; text-transform:uppercase; color:#8B8B92; }
.bar-row .bar-value { font-size:38px; font-weight:700; letter-spacing:0.02em; }
.bar-track { height:30px; border-radius:999px; background:#E6E6EA; overflow:hidden; }
.bar-fill { height:100%; border-radius:999px; background:#0D0D0F; }
.bar-fill.hot { background:var(--brand, ${ACCENT_HEX.red}); }
.spec-card {
  background:#101014; color:#fff; border-radius:56px; padding:88px 80px;
  width:100%; max-width:900px; display:flex; flex-direction:column; gap:56px; margin-top:72px;
}
.spec-card .card-title { font-size:30px; font-weight:600; letter-spacing:0.2em; text-transform:uppercase; color:#8E8E96; text-align:center; margin-bottom:8px; }
.spec-line .big { font-size:50px; font-weight:700; text-align:center; letter-spacing:-0.01em; }
.spec-line .small { font-size:32px; color:#9A9AA2; text-align:center; margin-top:10px; font-weight:400; }
.steps-card {
  background:#fff; border-radius:56px; padding:24px 64px; width:100%; max-width:900px;
  box-shadow:0 30px 80px rgba(13,13,15,0.10); margin-top:72px;
}
.step-row { display:flex; justify-content:space-between; align-items:center; padding:44px 8px; border-bottom:2px solid #EEEEF1; }
.step-row:last-child { border-bottom:none; }
.step-row .label { font-size:42px; font-weight:700; letter-spacing:-0.01em; }
.step-row .n { font-size:32px; color:#B4B4BA; font-weight:600; font-variant-numeric:tabular-nums; }
.price-chip {
  background:var(--brand, ${ACCENT_HEX.yellow}); border-radius:48px; padding:48px 88px;
  display:flex; flex-direction:column; align-items:center; margin-top:56px;
  box-shadow:0 30px 80px color-mix(in srgb, var(--brand, ${ACCENT_HEX.yellow}) 35%, transparent);
}
.price-chip .from { font-size:36px; font-weight:600; color:var(--brand-ink, #0D0D0F); opacity:0.75; }
.price-chip .value { font-size:104px; font-weight:700; letter-spacing:-0.02em; color:var(--brand-ink, #0D0D0F); line-height:1.05; }
`;

// SL01B is the explicit authored landscape contract. The legacy portrait
// HTML/CSS is untouched; the same DOM animation targets reflow at native
// geometry rather than a rotated or stretched portrait raster.
export type AuthoredSlideAspect = "9:16" | "16:9";
export const AUTHORED_LANDSCAPE_LAYOUT_VERSION = 1;
export function authoredSlideGeometry(aspect: AuthoredSlideAspect = "9:16"): {width:1080|1920;height:1080|1920} {
  if (aspect === "16:9") return {width:1920,height:1080};
  if (aspect === "9:16") return {width:1080,height:1920};
  throw new Error("Unsupported authored slide aspect");
}
const AUTHORED_LANDSCAPE_CSS = `
html,body { width:1920px; height:1080px; }
.stage { display:grid; grid-template-columns:minmax(0,0.82fr) minmax(0,1.18fr); align-items:center; justify-content:center; gap:96px; padding:100px 120px 144px; }
body[data-layout="statement"] .stage { display:flex; padding:96px 160px; gap:0; }
body[data-layout="statement"] .headline { max-width:1520px; text-align:center; }
.landscape-intro { width:100%; min-width:0; display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:24px; }
.landscape-intro .headline { width:100%; text-align:left; overflow-wrap:anywhere; text-wrap:balance; }
.headline [data-w] { max-width:100%; overflow-wrap:anywhere; }
.landscape-intro .badge { margin-bottom:8px; font-size:28px; padding:12px 32px; }
.landscape-intro .footer { margin-top:12px; text-align:left; font-size:25px; }
.landscape-intro .num { max-width:100%; font-size:138px; line-height:1.05; text-align:left; overflow-wrap:anywhere; }
.landscape-intro .num .unit { font-size:50px; margin-left:12px; }
.landscape-intro .sub { margin-top:0; font-size:28px; line-height:1.25; text-align:left; color:#56565E; }
.steps-card { margin:0; max-width:none; padding:24px 56px; border-radius:40px; min-width:0; }
.step-row { gap:30px; padding:32px 8px; min-width:0; }
.step-row .label { font-size:38px; min-width:0; overflow-wrap:anywhere; }
.step-row .n { font-size:30px; flex:none; }
.bars { margin:0; max-width:none; min-width:0; gap:38px; background:#fff; border-radius:40px; padding:66px 64px; box-shadow:0 24px 64px rgba(13,13,15,.10); }
.bar-row .bar-head { gap:24px; margin-bottom:14px; min-width:0; }
.bar-row .bar-label { font-size:27px; min-width:0; overflow-wrap:anywhere; color:#56565E; }
.bar-row .bar-value { font-size:36px; flex:none; }
.bar-track { height:32px; }
.source { left:120px; right:120px; bottom:48px; font-size:28px; color:#56565E; line-height:1.25; overflow-wrap:anywhere; }
`;

// SL01C: a verified image occupies a real composition slot; it is never
// a replacement background or a stretched portrait screenshot. Legacy
// photo layouts and no-image authored decks keep their original HTML.
export type AuthoredSlideImageFit = "contain" | "cover";
export interface AuthoredSlideImagePresentation { fit: AuthoredSlideImageFit; width:number; height:number }
export const AUTHORED_IMAGE_LAYOUT_VERSION = 1;
const AUTHORED_IMAGE_CSS = `
body[data-authored-image] .stage { display:flex; align-items:center; justify-content:center; gap:30px; padding:96px 90px 132px; }
body[data-authored-image] .headline { max-width:900px; overflow-wrap:anywhere; }
body[data-authored-image] .headline [data-w] { max-width:100%; overflow-wrap:anywhere; }
body[data-authored-image] .badge { margin:0; }
body[data-authored-image] .footer { margin:0; font-size:28px; color:#56565E; }
body[data-authored-image] .photo-card { width:900px; height:1050px; max-width:100%; min-width:0; flex:none; margin:0; padding:18px; background:#E9EDF1; border-radius:34px; }
body[data-authored-image] .photo-card img { display:block; width:100%; height:100%; object-position:50% 50%; }
body[data-authored-image] .photo-card[data-fit="contain"] img { object-fit:contain; }
body[data-authored-image] .photo-card[data-fit="cover"] img { object-fit:cover; }
body[data-authored-image] .source { bottom:48px; left:90px; right:90px; font-size:28px; line-height:1.25; color:#56565E; overflow-wrap:anywhere; }
body[data-authored-image][data-layout="steps"] .photo-card { height:640px; }
body[data-authored-image] .image-steps-text { width:100%; min-width:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:22px; }
body[data-authored-image] .steps-card { width:100%; max-width:none; margin:0; padding:18px 42px; border-radius:34px; min-width:0; }
body[data-authored-image] .step-row { gap:24px; padding:25px 4px; min-width:0; }
body[data-authored-image] .step-row .label { font-size:36px; min-width:0; overflow-wrap:anywhere; }
body[data-authored-image] .step-row .n { font-size:28px; flex:none; }
body[data-authored-image][data-aspect="16:9"] .stage { display:grid; grid-template-columns:minmax(0,0.76fr) minmax(0,1.24fr); gap:84px; padding:86px 120px 130px; }
body[data-authored-image][data-aspect="16:9"] .image-intro { width:100%; min-width:0; display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:28px; }
body[data-authored-image][data-aspect="16:9"] .headline { width:100%; text-align:left; }
body[data-authored-image][data-aspect="16:9"] .photo-card { width:100%; height:720px; }
body[data-authored-image][data-aspect="16:9"] .source { left:120px; right:120px; }
body[data-authored-image][data-aspect="16:9"][data-layout="steps"] .stage { grid-template-columns:minmax(0,1.02fr) minmax(0,0.98fr); gap:76px; }
body[data-authored-image][data-aspect="16:9"][data-layout="steps"] .photo-card { height:740px; }
body[data-authored-image][data-aspect="16:9"] .image-steps-text { align-items:flex-start; gap:26px; }
body[data-authored-image][data-aspect="16:9"] .step-row { padding:22px 4px; }
`;

// SL01E2 reserves a true lower-third for the existing Story caption card.
// This CSS is appended only for explicit V5 authored captioned layouts.
export const AUTHORED_CAPTION_LAYOUT_VERSION=1;
function authoredCaptionCss(aspect:AuthoredSlideAspect,hasSource:boolean):string {
  const {width,height}=authoredSlideGeometry(aspect),panel=storyCaptionLayout(width,height);
  // Allow the kinetic rise/scale and a separate source line *above* the
  // caption band; neither the photo nor a source credit may be obscured.
  const landscape=aspect==="16:9";
  const stageHeight=panel.boxY-(hasSource?(landscape?94:128):(landscape?38:52));
  const creditTop=stageHeight+(landscape?6:12);
  return `
body[data-authored-captions] { justify-content:flex-start; }
body[data-authored-captions] .stage { height:${stageHeight}px; flex:none; padding:58px 90px 62px; }
body[data-authored-captions] .headline { max-width:100%; overflow-wrap:anywhere; }
body[data-authored-captions] .headline [data-w] { max-width:100%; overflow-wrap:anywhere; }
body[data-authored-captions] .badge { margin-bottom:26px; }
body[data-authored-captions] .footer { margin-top:24px; }
body[data-authored-captions] .source { top:${creditTop}px; bottom:auto; left:90px; right:90px; font-size:${landscape?24:26}px; color:#56565E; line-height:1.2; overflow-wrap:anywhere; }
body[data-authored-captions]:not([data-aspect="16:9"]) .num { font-size:200px; max-width:100%; overflow-wrap:anywhere; }
body[data-authored-captions]:not([data-aspect="16:9"]) .sub { margin-top:24px; font-size:28px; }
body[data-authored-captions]:not([data-aspect="16:9"]) .bars { margin-top:40px; gap:26px; }
body[data-authored-captions]:not([data-aspect="16:9"]) .steps-card { margin-top:30px; padding:20px 42px; }
body[data-authored-captions]:not([data-aspect="16:9"]) .step-row { padding:24px 8px; gap:24px; }
body[data-authored-captions]:not([data-aspect="16:9"]) .step-row .label { font-size:36px; min-width:0; overflow-wrap:anywhere; }
body[data-authored-captions] .step-row .n,.bar-value { flex:none; }
body[data-authored-captions][data-aspect="16:9"] .stage { padding:42px 120px 58px; gap:72px; }
body[data-authored-captions][data-aspect="16:9"][data-layout="statement"] .stage { gap:0; }
body[data-authored-captions][data-aspect="16:9"] .steps-card { padding:16px 42px; }
body[data-authored-captions][data-aspect="16:9"] .step-row { padding:22px 8px; }
body[data-authored-captions][data-aspect="16:9"] .bars { gap:28px; padding:42px 48px; }
body[data-authored-captions][data-aspect="16:9"] .source { left:120px; right:120px; }
body[data-authored-captions][data-authored-image] .stage { padding:36px 90px 60px; gap:22px; }
body[data-authored-captions][data-authored-image] .footer,body[data-authored-captions][data-authored-image] .badge { margin:0; }
body[data-authored-captions][data-authored-image]:not([data-aspect="16:9"]) .photo-card { max-height:800px !important; }
body[data-authored-captions][data-authored-image][data-layout="steps"]:not([data-aspect="16:9"]) .photo-card { max-height:420px !important; }
body[data-authored-captions][data-authored-image][data-layout="steps"]:not([data-aspect="16:9"]) .image-steps-text { gap:16px; }
body[data-authored-captions][data-authored-image][data-layout="steps"]:not([data-aspect="16:9"]) .steps-card { margin:0; padding:14px 34px; }
body[data-authored-captions][data-authored-image][data-layout="steps"]:not([data-aspect="16:9"]) .step-row { padding:16px 4px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"] .stage { padding:42px 120px 58px; gap:68px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"] .photo-card { max-height:520px !important; }
body[data-authored-captions][data-authored-image][data-layout="steps"][data-aspect="16:9"] .image-steps-text { gap:18px; }
body[data-authored-captions][data-authored-image][data-layout="steps"][data-aspect="16:9"] .step-row { padding:14px 4px; }
`;
}

/** Minimal inline stroke pictograms (no assets, scale-free, print-crisp). */
const ICON_PATHS: Record<SlideIcon, string> = {
  laptop: `<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M2 19h20"/>`,
  phone: `<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>`,
  chip: `<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>`,
  gamepad: `<path d="M6 9h4M8 7v4"/><circle cx="16.5" cy="8.5" r="0.8"/><circle cx="18.5" cy="11" r="0.8"/><path d="M17.5 5h-11a4.5 4.5 0 0 0-4.4 5.4l.9 4.5A3 3 0 0 0 8 16l1.5-2h5L16 16a3 3 0 0 0 5-1.1l.9-4.5A4.5 4.5 0 0 0 17.5 5Z" transform="translate(0 3)"/>`,
  calendar: `<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 2.5V6M16 2.5V6"/><rect x="7" y="13.5" width="4" height="4" rx="1" fill="currentColor" stroke="none"/>`,
  battery: `<rect x="2.5" y="8" width="17" height="9" rx="2.5"/><path d="M22 11v3"/><rect x="5" y="10.5" width="8" height="4" rx="1" fill="currentColor" stroke="none"/>`,
  flame: `<path d="M12 3s5.5 4.2 5.5 9a5.5 5.5 0 0 1-11 0c0-2 1-3.8 2-5 0 1.5.7 2.5 1.8 2.8C10 8 10.5 5 12 3Z"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>`,
  cart: `<path d="M3 4h2.5l2.2 11.5a2 2 0 0 0 2 1.5h7.8a2 2 0 0 0 2-1.6L21 8H6"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>`,
  cloud: `<path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 10 3.8 3.8 0 0 1 17.5 18Z"/>`,
  bolt: `<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5Z"/>`,
  chart: `<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7.5" y="12" width="3.5" height="5" rx="1" fill="currentColor" stroke="none"/><rect x="13" y="8" width="3.5" height="9" rx="1" fill="currentColor" stroke="none"/>`,
  dollar: `<circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 8.8c-.6-1-1.7-1.4-3-1.4-1.6 0-2.8.8-2.8 2.1 0 2.9 5.8 1.5 5.8 4.4 0 1.3-1.2 2.1-3 2.1-1.4 0-2.6-.5-3.2-1.5"/>`,
  box: `<path d="m12 2.5 8.5 4.6v9.8L12 21.5l-8.5-4.6V7.1Z"/><path d="M3.5 7.1 12 11.7l8.5-4.6M12 11.7v9.8"/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>`,
  wifi: `<path d="M2.5 9.5a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0M9.5 16.4a4.3 4.3 0 0 1 5 0"/><circle cx="12" cy="19.3" r="1.2" fill="currentColor" stroke="none"/>`,
};

function iconSvg(icon: SlideIcon, accent: SlideAccent, brand: SlideBrand | null = null): string {
  // Brand kit: every accent-colored pictogram follows the brand accent; the
  // mono/ink default stays ink. Red keeps the flame's heat semantics ONLY
  // when no brand is set.
  const semantic = icon === "flame" ? ACCENT_HEX.red : icon === "bolt" ? ACCENT_HEX.yellow : "#0D0D0F";
  const stroke = brand?.accentHex && accent !== "mono" ? brand.accentHex : semantic;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[icon]}</svg>`;
}

/** Escape text for HTML interpolation (headlines are user/LLM text). */
export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Wrap the accent word in its span (or highlight the whole headline). */
export function renderHeadline(spec: SlideSpec, brand: SlideBrand | null = null): string {
  const h = esc(spec.headline);
  const cls = spec.highlight ? "hl" : "";
  // Brand kit: the accent color collapses to the brand hex (mono stays ink).
  const accentHex =
    brand?.accentHex && spec.accent !== "mono" ? brand.accentHex : ACCENT_HEX[spec.accent];
  if (spec.accentWord) {
    const _target = spec.accentWord.toLowerCase();
    // Find the word in the ALREADY-ESCAPED headline (escapes never create or
    // destroy the plain words, so a case-insensitive indexOf is safe here).
    const idx = h.toLowerCase().indexOf(esc(spec.accentWord).toLowerCase());
    if (idx >= 0) {
      const wordEsc = h.slice(idx, idx + spec.accentWord.length);
      const color = spec.highlight ? "" : `color:${accentHex};`;
      return h.replace(
        wordEsc,
        `<span class="accent ${cls}" style="${color}">${wordEsc}</span>`
      );
    }
  }
  if (spec.highlight) {
    const ink = brand?.accentHex ? readableInk(brand.accentHex) : spec.accent === "yellow" || spec.accent === "mono" ? "#0D0D0F" : "#fff";
    return `<span class="accent" style="background:${accentHex};color:${ink}">${h}</span>`;
  }
  return h;
}

/** S153 — the kinetic composer's headline: EVERY word wrapped in an
 *  indexed span (the applier's per-word animation targets). Same accent
 *  semantics as renderHeadline (first case-insensitive match wins; the
 *  whole-headline box wraps the word spans, so the box lands with the
 *  slide and the words stagger inside it). Each word is escaped
 *  INDIVIDUALLY — escapes never cross word boundaries, so the rendered
 *  words are byte-identical to the static composer's. */
export function renderHeadlineKinetic(spec: SlideSpec, brand: SlideBrand | null = null): string {
  const accentHex =
    brand?.accentHex && spec.accent !== "mono" ? brand.accentHex : ACCENT_HEX[spec.accent];
  const words = spec.headline.split(/\s+/).filter(Boolean);
  const accentLower = spec.accentWord?.toLowerCase() ?? null;
  let accentTaken = false;
  const ink = brand?.accentHex ? readableInk(brand.accentHex) : spec.accent === "yellow" || spec.accent === "mono" ? "#0D0D0F" : "#fff";
  const spans = words.map((w, i) => {
    const e = esc(w);
    const isAccent = accentLower !== null && !accentTaken && w.toLowerCase() === accentLower;
    if (isAccent) accentTaken = true;
    let inner: string;
    if (isAccent && spec.highlight) {
      inner = `<span class="accent hl" style="background:${accentHex};color:${ink}">${e}</span>`;
    } else if (isAccent) {
      inner = `<span class="accent" style="color:${accentHex}">${e}</span>`;
    } else {
      inner = e;
    }
    return `<span data-w="${i}">${inner}</span>`;
  });
  if (spec.highlight && !spec.accentWord) {
    return `<span class="accent" style="background:${accentHex};color:${ink}">${spans.join(" ")}</span>`;
  }
  return spans.join(" ");
}

function barsHtml(spec: SlideSpec, kinetic = false): string {
  if (!spec.bars.length) return "";
  return `<div class="bars"${kinetic ? ' data-k="focal"' : ""}>${spec.bars
    .map(
      (b) => `<div class="bar-row">
        <div class="bar-head"><span class="bar-label">${esc(b.label)}</span><span class="bar-value">${esc(b.valueText)}</span></div>
        <div class="bar-track"><div class="bar-fill${b.highlight ? " hot" : ""}"${kinetic ? ' data-k="bar"' : ""} style="width:${Math.round(b.weight * 100)}%"></div></div>
      </div>`
    )
    .join("")}</div>`;
}

/** spec → complete standalone HTML document at 1080x1920. `kinetic` (S153)
 *  adds the applier's animation targets (indexed word spans, `data-k`
 *  hooks, the inline-block rule) — purely additive: the default output is
 *  BYTE-IDENTICAL to the pre-S153 composer (the static PNG path's pinned
 *  contract). */
export const DIAGRAM_FOCUS_PROOF = "diagram-focus-v1" as const;
export type DiagramFocusProof = typeof DIAGRAM_FOCUS_PROOF;
// Match the complete authored landscape photo scope to outrank the normal
// landscape split selectors. Captioned and steps recipes are refused.
const DIAGRAM_FOCUS_CSS = `
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] { background:#101f38; color:#f1f7ff; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] .stage { display:flex; flex-direction:column; justify-content:center; align-items:center; gap:20px; padding:32px 80px; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] .image-intro { display:flex; flex-direction:column; width:100%; max-width:100%; min-width:0; height:112px; flex:0 0 auto; align-items:center; justify-content:center; gap:0; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] .headline { max-width:1440px; width:100%; min-width:0; text-align:center; font-size:76px !important; line-height:1.04; white-space:nowrap; overflow-wrap:normal; text-wrap:nowrap; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] .photo-card { width:1344px; max-width:1344px; min-width:0; height:840px; flex:0 0 auto; margin:0; padding:0; border-radius:0; box-shadow:none; background:transparent; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"] .photo-card[data-fit="contain"] img { display:block; width:100%; height:100%; object-fit:contain; object-position:50% 50%; }
`;
export function assertDiagramFocusProof(profile:DiagramFocusProof,spec:SlideSpec,aspect:AuthoredSlideAspect,image?:AuthoredSlideImagePresentation,captions=false,brand?:SlideBrand|null):void {
  if(profile!==DIAGRAM_FOCUS_PROOF||aspect!=="16:9"||spec.layout!=="photo"||!spec.useImage||!image||image.fit!=="contain"||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||captions||brand||spec.headline.length>44||spec.badge||spec.footer||spec.source||spec.accentWord||spec.highlight||spec.strike)throw new Error("Diagram focus proof requires a concise clean verified landscape contain-photo");
}
/** Explicit private editorial-photo proof roles; not persisted or supplied by routes. */
export type PhotoEditorialProof="portrait-detail-v1"|"landscape-detail-v1"|"portrait-feature-v2"|"landscape-feature-v2";
const PHOTO_EDITORIAL_CSS=`
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial] { background:#101f38; color:#f1f7ff; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial] .photo-card { margin:0; padding:0; border-radius:0; box-shadow:none; background:transparent; min-width:0; flex:none; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial] .headline { color:#f1f7ff; line-height:1.08; overflow-wrap:normal; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .stage { display:grid; grid-template-columns:710px minmax(0,1fr); grid-template-rows:924px; gap:64px; padding:42px 100px; align-content:center; align-items:center; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .photo-card { grid-column:1; grid-row:1; width:710px; max-width:710px; height:924px; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .image-intro { grid-column:2; grid-row:1; width:100%; align-items:flex-start; justify-content:center; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .headline { font-size:80px !important; max-width:900px; text-align:left; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .stage { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:24px 80px; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .image-intro { width:100%; max-width:100%; height:112px; flex:0 0 auto; align-items:center; justify-content:center; gap:0; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .headline { font-size:76px !important; max-width:1440px; text-align:center; white-space:nowrap; text-wrap:nowrap; }
body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .photo-card { width:1360px; max-width:1360px; height:864px; }
`;
// Separate caption-safe proof geometry: do not reuse the silent 924/864px cards.
const CAPTIONED_PHOTO_EDITORIAL_CSS = `
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial] { background:#f7f7f8; color:#101f38; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial] .headline { color:#101f38; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .stage { grid-template-columns:600px minmax(0,1fr); grid-template-rows:700px; gap:64px; padding:24px 100px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .photo-card { width:600px; max-width:600px; height:700px; max-height:700px !important; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="portrait-detail-v1"] .headline { font-size:72px !important; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .stage { gap:16px; padding:12px 80px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .image-intro { height:84px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .headline { font-size:68px !important; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial][data-photo-editorial="landscape-detail-v1"] .photo-card { width:1200px; max-width:1200px; height:640px; max-height:640px !important; }
`;
// New opt-in recipe; light lower band remains untouched for caption QC.
// Existing V9/V10/V11 recipes retain byte-identical HTML/CSS.
const PHOTO_FEATURE_CSS = `
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial$="feature-v2"] .stage { background:#0d1a2d; height:792px; display:grid; grid-template-rows:720px; gap:48px; padding:24px 64px; align-items:center; align-content:center; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="portrait-feature-v2"] .stage { grid-template-columns:minmax(0,1fr) 640px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="landscape-feature-v2"] .stage { grid-template-columns:minmax(0,1fr) 1216px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial$="feature-v2"] .image-intro { grid-column:1; grid-row:1; width:100%; min-width:0; align-items:flex-start; justify-content:center; gap:0; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial$="feature-v2"] .headline { color:#f3f8ff; width:100%; max-width:100%; text-align:left; white-space:normal; text-wrap:balance; overflow-wrap:anywhere; line-height:1.08; letter-spacing:-1px; border-left:12px solid #ffb15b; padding-left:24px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial$="feature-v2"] .headline [data-w] { color:inherit !important; max-width:100%; overflow-wrap:anywhere; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial$="feature-v2"] .photo-card { grid-column:2; grid-row:1; height:720px; max-height:720px !important; padding:0; background:transparent; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="portrait-feature-v2"] .photo-card { width:640px; max-width:640px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="landscape-feature-v2"] .photo-card { width:1216px; max-width:1216px; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="portrait-feature-v2"] .headline { font-size:104px !important; }
body[data-authored-captions][data-authored-image][data-aspect="16:9"][data-layout="photo"][data-photo-editorial="landscape-feature-v2"] .headline { font-size:72px !important; }
`;
export function assertPhotoEditorialProof(role:PhotoEditorialProof,spec:SlideSpec,aspect:AuthoredSlideAspect,image?:AuthoredSlideImagePresentation,captions=false,brand?:SlideBrand|null){
 if(!image||!["portrait-detail-v1","landscape-detail-v1","portrait-feature-v2","landscape-feature-v2"].includes(role))throw Error("Unknown editorial photo role");
 // Captioned editorial proof has its own reserved-band CSS and diagnostics.
 if((role==="portrait-feature-v2"||role==="landscape-feature-v2")&&(!captions||spec.headline.trim().split(/\s+/).some(word=>word.length>12)))throw Error("Feature layout requires captioned output and concise words");
 if(captions&&aspect!=="16:9")throw Error("Captioned editorial proof requires landscape output");
 assertDiagramFocusProof("diagram-focus-v1",spec,aspect,image,false,brand);
 const ratio=image.width/image.height;
 if((role==="portrait-detail-v1"||role==="portrait-feature-v2")?(ratio<0.70||ratio>0.80):(ratio<1.4||ratio>1.8))throw Error("Photo aspect outside reviewed editorial role");
}
// Explicit proof recipe: no visual changes to earlier native decks. Horizontal
// nodes show an ordered relationship, not an unrelated decorative animation.
export const GUIDED_FLOW_CSS = `
/* The established caption decoder requires a light, clear lower band in gaps. */
body[data-guided-flow] { background:#f7f7f8; color:#f1f7ff; }
body[data-guided-flow][data-authored-captions][data-aspect="16:9"] .stage { background:#101f38; display:flex; flex-direction:column; align-items:stretch; justify-content:flex-start; padding:58px 100px 36px; gap:48px; }
body[data-guided-flow] .headline { color:#f1f7ff; font-size:76px !important; line-height:1.09; width:100%; max-width:none; text-align:left; }
body[data-guided-flow] .headline [data-w] { color:inherit !important; }
.guided-flow { display:flex; width:100%; gap:24px; align-items:center; height:480px; }
.guided-flow-node { flex:1 1 0; min-width:0; height:440px; background:#203653; color:#f1f7ff; border:5px solid #8ca7c2; border-radius:28px; padding:32px 24px; display:flex; flex-direction:column; justify-content:space-between; align-items:flex-start; }
.guided-flow-node[data-state="active"] { background:#fff1dc; color:#14253d; border-color:#f9a544; }
.guided-flow-node[data-state="complete"] { background:#d1f3eb; color:#14253d; border-color:#5bb9aa; }
.guided-flow-number { font-size:52px; font-weight:700; font-variant-numeric:tabular-nums; line-height:1.2; }
.guided-flow-label { font-size:48px; font-weight:700; line-height:1.14; overflow-wrap:anywhere; max-width:100%; }
.guided-flow-status { font-size:30px; font-weight:700; line-height:1.1; text-transform:uppercase; }
.guided-flow-arrow { flex:0 0 72px; text-align:center; color:#f1f7ff; font-size:56px; line-height:1.2; }
`;
export function assertGuidedFlowProof(spec:SlideSpec,aspect:AuthoredSlideAspect,captions:boolean,brand?:SlideBrand|null){
 if(aspect!=="16:9"||!captions||brand||spec.layout!=="steps"||spec.useImage||spec.headline.length>44||spec.badge||spec.footer||spec.source||spec.strike||spec.steps.length<2||spec.steps.length>4||spec.steps.some(s=>!s.label.trim()||s.label.length>32))throw Error("Guided flow requires a concise captioned landscape process with two to four steps");
}
export function slideHtml(
  spec: SlideSpec,
  imageUrl: string | null = null,
  brand: SlideBrand | null = null,
  kinetic = false,
  aspect: AuthoredSlideAspect = "9:16",
  authoredImage?: AuthoredSlideImagePresentation,
  authoredCaptions=false,
  diagramFocus?:DiagramFocusProof,
  photoEditorial?:PhotoEditorialProof,
  guidedFlow=false
): string {
  if(guidedFlow){if(imageUrl||authoredImage||diagramFocus||photoEditorial||!kinetic)throw Error("Conflicting guided flow proof");assertGuidedFlowProof(spec,aspect,authoredCaptions,brand);}
  if(photoEditorial!==undefined){if(diagramFocus!==undefined)throw Error("Conflicting photo proof roles");assertPhotoEditorialProof(photoEditorial,spec,aspect,authoredImage,authoredCaptions,brand);}
  if(diagramFocus!==undefined)assertDiagramFocusProof(diagramFocus,spec,aspect,authoredImage,authoredCaptions,brand);
  authoredSlideGeometry(aspect);
  const landscape = aspect === "16:9";
  const captionCss=authoredCaptions?authoredCaptionCss(aspect,!!spec.source):"";
  const captionAttr=authoredCaptions?' data-authored-captions="v5"':"";
  if (authoredImage) {
    if (!spec.useImage || !["photo","steps"].includes(spec.layout) || !imageUrl || !/^data:image\/(?:png|jpeg|webp);base64,/.test(imageUrl) || brand?.logoUrl || !["contain","cover"].includes(authoredImage.fit) || !Number.isInteger(authoredImage.width) || authoredImage.width < 1 || !Number.isInteger(authoredImage.height) || authoredImage.height < 1) throw new Error("Invalid verified authored slide image");
  } else if (landscape && (!["statement","steps","bars"].includes(spec.layout) || spec.useImage || imageUrl || brand?.logoUrl)) throw new Error("Unsupported authored landscape slide layout");
  const ka = (name: string): string => (kinetic ? ` data-k="${name}"` : "");
  const badge = spec.badge ? `<div class="badge"${ka("badge")}>${esc(spec.badge)}</div>` : "";
  const footer = spec.footer ? `<div class="footer"${ka("footer")}>${esc(spec.footer)}</div>` : "";
  const source = spec.source ? `<div class="source"${ka("source")}>${esc(spec.source)}</div>` : "";
  const logo = brand?.logoUrl ? `<img class="brand-badge" src="${esc(brand.logoUrl)}" alt=""/>` : "";
  const headlinePx = authoredImage ? Math.min(spec.layout === "steps" ? 82 : 108, Math.max(56, Math.round(headlineFontPx(spec.headline.length)*0.72))) : landscape && spec.layout !== "statement" ? Math.min(106, Math.max(65, Math.round(headlineFontPx(spec.headline.length) * 0.78))) : headlineFontPx(spec.headline.length);
  const headlineStyle = `font-size:${headlinePx}px;`;
  const headline = `<div class="headline${spec.strike ? " strike" : ""}" style="${headlineStyle}">${kinetic ? renderHeadlineKinetic(spec, brand) : renderHeadline(spec, brand)}</div>`;

  let focal = "";
  let landscapeNumber = "";
  let landscapeBars = "";
  if (spec.layout === "icon" && spec.icon) {
    focal = `<div class="icon-wrap"${ka("focal")}>${iconSvg(spec.icon, spec.accent, brand)}</div>`;
  } else if (spec.layout === "photo" && imageUrl) {
    focal = `<div class="photo-card"${ka("focal")}><img src="${esc(imageUrl)}"/></div>`;
  } else if ((spec.layout === "counter" || spec.layout === "bars") && spec.number) {
    const num = esc(spec.number);
    const captionNumChars=spec.number.length+Math.floor(Math.max(0,spec.number.split(".")[0].length-1)/3);
    const captionNumStyle=authoredCaptions&&!landscape?` style="font-size:${Math.min(192,Math.max(52,Math.floor(1390/captionNumChars)))}px"`:"";
    focal = `<div class="num"${captionNumStyle}${ka("focal")}>${kinetic ? `<span data-k="counter-value">${num}</span>` : num}${spec.unit ? `<span class="unit">${esc(spec.unit)}</span>` : ""}</div>
      ${spec.subLabel ? `<div class="sub"${ka("focal")}>${esc(spec.subLabel)}</div>` : ""}
      ${barsHtml(spec, kinetic)}`;
    if (landscape) {
      // Fit large validated maximum values inside the left column, keeping
      // actual digits and the source text instead of truncating labels.
      const displayChars = spec.number.length + Math.floor(Math.max(0, spec.number.split(".")[0].length - 1) / 3);
      const numberPx = Math.min(138, Math.max(52, Math.floor(850 / displayChars)));
      landscapeNumber = `<div class="num" style="font-size:${numberPx}px"${ka("focal")}>${kinetic ? `<span data-k="counter-value">${num}</span>` : num}${spec.unit ? `<span class="unit">${esc(spec.unit)}</span>` : ""}</div>${spec.subLabel ? `<div class="sub"${ka("focal")}>${esc(spec.subLabel)}</div>` : ""}`;
      landscapeBars = barsHtml(spec, kinetic);
    }
  } else if (spec.layout === "card" && spec.cardLines.length) {
    focal = `<div class="spec-card"${ka("focal")}>
      ${spec.cardTitle ? `<div class="card-title">${esc(spec.cardTitle)}</div>` : ""}
      ${spec.cardLines.map((l) => `<div class="spec-line"${ka("row")}><div class="big">${esc(l.big)}</div>${l.small ? `<div class="small">${esc(l.small)}</div>` : ""}</div>`).join("")}
    </div>`;
  } else if (spec.layout === "steps" && spec.steps.length) {
    focal = `<div class="steps-card"${ka("focal")}>${spec.steps
      .map((s) => `<div class="step-row"${ka("row")}><span class="label">${esc(s.label)}</span><span class="n">${esc(s.n)}</span></div>`)
      .join("")}</div>`;
  } else if (spec.layout === "price" && spec.priceValue) {
    focal = `<div class="price-chip"${ka("focal")}>
      ${spec.priceLabel ? `<div class="from">${esc(spec.priceLabel)}</div>` : ""}
      <div class="value">${esc(spec.priceValue)}</div>
    </div>
    ${spec.icon ? `<div class="icon-wrap" style="margin-top:72px"${ka("focal")}>${iconSvg(spec.icon, spec.accent, brand)}</div>` : ""}`;
  }

  // Layouts whose focal element is missing degrade to a statement slide —
  // a beat must never render as just a floating label.
  const effective = focal ? spec.layout : "statement";

  const kineticCss = kinetic
    ? `<style>.headline [data-w]{display:inline-block;will-change:opacity,transform}</style>`
    : "";

  if(guidedFlow){
    const nodes=spec.steps.map((step,i)=>`${i?'<div class="guided-flow-arrow" aria-hidden="true">→</div>':""}<div class="guided-flow-node" data-flow-node data-state="upcoming"><div class="guided-flow-number">${String(i+1).padStart(2,"0")}</div><div class="guided-flow-label">${esc(step.label)}</div><div class="guided-flow-status">Next</div></div>`).join("");
    return `<!doctype html><html><head><meta charset="utf-8"><style>${brandCssVars(brand)}${BASE_CSS}${AUTHORED_LANDSCAPE_CSS}${captionCss}${GUIDED_FLOW_CSS}</style>${kineticCss}</head><body data-layout="steps" data-aspect="16:9"${captionAttr} data-guided-flow="guided-flow-v1"><div class="stage">${headline}<div class="guided-flow">${nodes}</div></div></body></html>`;
  }
  if (authoredImage) {
    if (effective !== spec.layout) throw new Error("Authored image layout has incomplete content");
    // Contained portrait images receive a deliberate source-aware slot,
    // reducing matte for wide product photos without using cover/cropping.
    const containHeight = !landscape && authoredImage.fit === "contain" ? Math.round(Math.min(spec.layout === "steps" ? 640 : 1050, Math.max(spec.layout === "steps" ? 420 : 550, 864 * authoredImage.height / authoredImage.width + 36))) : null;
    const photo = `<div class="photo-card" data-fit="${authoredImage.fit}"${containHeight === null ? "" : ` style="height:${containHeight}px"`}${ka("focal")}><img src="${esc(imageUrl ?? "")}" alt=""/></div>`;
    const composition = spec.layout === "steps" ? `${photo}<div class="image-steps-text">${badge}${headline}${focal}${footer}</div>` : landscape ? `<div class="image-intro">${badge}${headline}${footer}</div>${photo}` : `${badge}${headline}${photo}${footer}`;
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>${brandCssVars(brand)}${BASE_CSS}${landscape ? AUTHORED_LANDSCAPE_CSS : ""}${AUTHORED_IMAGE_CSS}${captionCss}${diagramFocus?DIAGRAM_FOCUS_CSS:""}${photoEditorial?PHOTO_EDITORIAL_CSS:""}${photoEditorial&&authoredCaptions?CAPTIONED_PHOTO_EDITORIAL_CSS:""}${photoEditorial==="portrait-feature-v2"||photoEditorial==="landscape-feature-v2"?PHOTO_FEATURE_CSS:""}</style>${kineticCss}</head>
<body data-layout="${effective}" data-aspect="${aspect}" data-authored-image="v3"${captionAttr}${diagramFocus?` data-diagram-focus="${diagramFocus}"`:""}${photoEditorial?` data-photo-editorial="${photoEditorial}"`:""}><div class="stage">${composition}</div>${source}</body></html>`;
  }
  if (landscape) {
    const composition = effective === "statement" ? `${badge}${headline}${footer}` : `<div class="landscape-intro">${badge}${headline}${effective === "bars" ? landscapeNumber : ""}${footer}</div>${effective === "bars" ? landscapeBars : focal}`;
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>${brandCssVars(brand)}${BASE_CSS}${AUTHORED_LANDSCAPE_CSS}${captionCss}</style>${kineticCss}</head>
<body data-layout="${effective}" data-aspect="16:9"${captionAttr}><div class="stage">${composition}</div>${source}</body></html>`;
  }
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>${brandCssVars(brand)}${BASE_CSS}${captionCss}</style>${kineticCss}</head>
<body data-layout="${effective}"${captionAttr}>
${logo}
<div class="stage">
  ${badge}
  ${headline}
  ${focal}
  ${footer}
</div>
${source}
</body></html>`;
}

// ---------------------------------------------------------------------------
// PNG renderer (Playwright + bundled Chromium)
// ---------------------------------------------------------------------------

const SLIDE_VIEWPORT = { width: 1080, height: 1920 };
const SLIDE_SCALE = 2; // 2160x3840 — matches the Ken Burns supersample canvas

export function slidePngPath(videoId: string, sceneIndex: number): string {
  return path.join(videoDir(videoId), `slide-${String(sceneIndex).padStart(2, "0")}.png`);
}

/** The rendered slide PNG (what viewers actually see), null before a render. */
export function readSlideImage(videoId: string, sceneIndex: number): Buffer | null {
  try {
    return fs.readFileSync(slidePngPath(videoId, sceneIndex));
  } catch {
    return null;
  }
}

/** Delete every cached slide PNG — brand/art changes re-screenshot at render. */
export async function invalidateSlidePngs(videoId: string): Promise<void> {
  // Storage seam (T-3.7 / Stage 4a T-4.0): driver-correct wipe of the cached
  // slide PNGs — works under the s3 driver and decrements the org quota.
  const keys = await storage.list(videoId).catch(() => [] as string[]);
  const stale = keys.filter((k) => /\/slide-\d{2}\.png$/.test(k));
  await Promise.all(stale.map((k) => storage.remove(k).catch(() => {})));
}

/**
 * Screenshot the deck. One browser for the whole batch (launch is ~300 ms);
 * each slide is an isolated page so a broken spec can't poison the rest.
 * Items pair each spec with its scene (PNG cache key = scene index, matching
 * the scene-NN.png art naming). Returns the list of written PNG paths.
 * `brand` recolors accents + stamps the logo badge into every composed HTML.
 *
 * The HTML is written to a temp file next to the art and OPENED via file://
 * (page.goto) instead of setContent: Chromium blocks file:// subresources on
 * about:blank pages, which silently blanked the brand logo AND the photo-
 * layout scene art. file → file image loads are allowed.
 */
export async function renderSlidePngs(
  videoId: string,
  items: { scene: Scene; spec: SlideSpec }[],
  opts: {
    force?: boolean;
    brand?: SlideBrand | null;
    onProgress?: (done: number, total: number, label: string) => void;
  } = {}
): Promise<string[]> {
  const { chromium } = await import("playwright");
  // S165 — the shared launch set (container pair + the srgb/font-hinting
  // determinism flags); the private copy is retired.
  const browser = await chromium.launch({ args: [...WB_CHROMIUM_LAUNCH_ARGS] });
  const written: string[] = [];
  const tmpHtml = path.join(videoDir(videoId), `slide-tmp-${Date.now()}.html`);
  try {
    const context = await browser.newContext({
      viewport: SLIDE_VIEWPORT,
      deviceScaleFactor: SLIDE_SCALE,
    });
    for (const [i, { scene, spec }] of items.entries()) {
      opts.onProgress?.(i, items.length, `Designing slide ${i + 1} of ${items.length}`);
      const outPath = slidePngPath(videoId, scene.index);
      // Cache: slide-NN.png is keyed by scene index — reuse unless forced.
      if (!opts.force && fs.existsSync(outPath) && fs.statSync(outPath).size > 10_000) {
        written.push(outPath);
        continue;
      }
      const imageUrl = spec.useImage
        ? `file://${path.join(videoDir(videoId), `scene-${String(scene.index).padStart(2, "0")}.png`)}`
        : null;
      fs.mkdirSync(videoDir(videoId), { recursive: true });
      fs.writeFileSync(tmpHtml, slideHtml(spec, imageUrl, opts.brand ?? null));
      const page = await context.newPage();
      await page.goto(`file://${tmpHtml}`, { waitUntil: "load" });
      await page.waitForTimeout(30); // font shaping settle
      await page.screenshot({ path: outPath, clip: { x: 0, y: 0, width: 1080, height: 1920 } });
      await page.close();
      written.push(outPath);
    }
  } finally {
    fs.rmSync(tmpHtml, { force: true });
    await browser.close();
  }
  return written;
}

// ---------------------------------------------------------------------------
// Slide motion — gentle push-ins, rehooks get the punch
// ---------------------------------------------------------------------------

/**
 * Camera plan for one slide: a slow center push (the format's signature
 * breathing motion). Rehook beats open with a punch; the user's intensity
 * is halved — slides already carry visual energy through their cuts.
 * Zoom-only: pans have zero travel room at z=1 on a full-bleed slide.
 */
export function slideMotionPlan(scene: Scene, settings: MotionSettings): MotionScenePlan {
  const off = settings.mode === "off";
  const amp = Math.max(0.02, (settings.intensity / 100) * 0.5);
  if (off) {
    return { sceneType: "standard", move: "Static hold", shots: [{ kind: "hold", zStart: 1, zEnd: 1, focal: FOCAL_CENTER, travel: 0, sec: 99 }], staticImage: true };
  }
  if (scene.rehook) {
    return { sceneType: "standard", move: "Punch-in", shots: [{ kind: "punch", zStart: 1, zEnd: 1 + amp * 1.4, focal: FOCAL_CENTER, travel: 0, sec: 99 }], staticImage: false };
  }
  const zoomOut = scene.index % 3 === 0; // every third beat breathes the other way
  return {
    sceneType: "standard",
    move: zoomOut ? "Slow pull-back" : "Gentle push",
    shots: [{ kind: zoomOut ? "zoom-out" : "zoom-in", zStart: zoomOut ? 1 + amp : 1, zEnd: zoomOut ? 1 : 1 + amp, focal: FOCAL_CENTER, travel: 0, sec: 99 }],
    staticImage: false,
  };
}

// ---------------------------------------------------------------------------
// Segment filter graph (single-frame input)
// ---------------------------------------------------------------------------

/**
 * Visual filter graph for one slide segment. The PNG enters ONCE (no
 * `-loop 1`): each shot branch takes the still and lets zoompan `d` emit
 * exactly its share of frames. This is the canonical stills-zoompan shape —
 * it also sidesteps a teardown deadlock this ffmpeg build hits when the
 * 2160x3840 PNG is decoded through the looped-image demuxer. The shot math
 * (zoom easing, focal anchoring, punch attack) is motion.ts's own builder.
 */
export function slideSegmentGraph(opts: {
  dur: number;
  plan: MotionScenePlan;
  settings: MotionSettings;
  fps: number;
}): string {
  const out = OUTPUT_SIZES["9:16"].out;
  // 1.5x supersample (not the Ken Burns 2x): slides only push <= 7% zoom on
  // vector-crisp PNGs — 1620x2880 keeps text clean while zoompan (which is
  // single-threaded and cost-dominated by input area) runs ~2x faster.
  const work: [number, number] = [1620, 2880];
  const { plan } = opts;
  const [W, H] = work;
  const [_ow, _oh] = out;
  const fps = opts.fps;
  const totalFrames = Math.max(Math.round(opts.dur * fps), 2);
  const shotCount = Math.max(1, plan.shots.length);

  // Split the frame budget across shots (slides normally ship exactly one).
  const per = Math.max(Math.floor(totalFrames / shotCount), 2);
  const frames = Array.from({ length: shotCount }, (_, i) =>
    i === shotCount - 1 ? Math.max(totalFrames - per * (shotCount - 1), 2) : per
  );

  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv444p`;
  if (shotCount === 1) {
    const zp = zoompanForShot(plan.shots[0], frames[0], opts.settings, work, out, fps, frames[0]);
    return `[0:v]${cover},${zp},format=yuv420p[v]`;
  }

  const parts: string[] = [`[0:v]${cover},split=${shotCount}${plan.shots.map((_, i) => `[s${i}]`).join("")}`];
  plan.shots.forEach((shot, i) => {
    const zp = zoompanForShot(shot, frames[i], opts.settings, work, out, fps, frames[i]);
    parts.push(`[s${i}]${zp},format=yuv420p[v${i}]`);
  });
  parts.push(`${plan.shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shotCount}:v=1:a=0[v]`);
  return parts.join(";");
}