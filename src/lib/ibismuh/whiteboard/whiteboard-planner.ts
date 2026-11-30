// S67 — the Whiteboard native scaffold planner (E9 Phase A / E5 phase 1).
//
// The ZERO-AI starter: builds a valid WhiteboardProject from the video's
// story scenes — narration copied per scene, asset picks from a deterministic
// keyword→library-tag rule table, placements from a per-scene-kind grid, and
// EMPTY animation arrays (timing.ts's scheduleScene fills the draw schedule
// at render/playback with the length-weighted fill law — the schedule is an
// ENGINE contract, never a planner's second implementation).
//
// The whiteboard module stays a leaf: this planner imports shared whiteboard
// modules + the story Scene type only — never Director, never generation
// APIs (the design §1 laws 1 and 5: native scaffold is $0 work).
import crypto from "node:crypto";
import type { WhiteboardAsset } from "./assets";
import { WB_COMPOUND_INDEX, expandCompound, type WhiteboardCompoundSpec } from "./compounds";
import { applyWhiteboardProfile } from "./profiles";
import type { WhiteboardAssetPlacement, WhiteboardProject, WhiteboardScene } from "./storyboard";
import { WB_BUDGETS, derivePlacementId } from "./storyboard";
import type { Placement } from "./svg";
import { measureGlyphWidth, wrapGlyphLines } from "./text-draw";

/** The minimal story-scene shape the planner consumes (parseScenes' Scene). */
export interface ScaffoldSceneInput {
  index: number;
  title: string;
  narration: string;
}

// ---------------------------------------------------------------------------
// S137 — the generated per-video cards (title + close) and the rich scaffold.
//
// The built-in structural cards carry BENCHMARK text ("How Your Heart
// Works", "60-100 beats every minute") — scaffolding any other topic wrote
// another video's words onto the board (the rendered receipt that caught
// it: a habits video whose opener read "How You…"). The fix: the scaffold
// synthesizes the two cards from THIS video's topic and stores them as
// per-video upload assets (the S69 store — manifest + object, one merge at
// load). The card ids embed the video id, so the loader's per-asset text
// registries (`${assetId}::${textId}` keys) can never collide across
// videos, and the LLM planner's reserved-id law recognizes the prefix.
//
// The rich layout rides the same switch: boards get the topic title card,
// a large primary concept AND a supporting asset per scene (the one-tiny-
// icon board the first receipt rendered is what "sparse" means in
// practice), with the paper tone alternating per scene. Without generated
// assets the planner is BYTE-IDENTICAL to its previous output — the
// additive law, pinned by the existing S67 suite and the new guard.
// ---------------------------------------------------------------------------

/** The synthesized title card's asset-id prefix (per-video ids follow). */
export const WB_GENERATED_TITLE_PREFIX = "wb-title-";
/** The synthesized close card's asset-id prefix. */
export const WB_GENERATED_CLOSE_PREFIX = "wb-close-";

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/** Escape a topic-derived string for safe embedding in the card's SVG
 *  markup (the topic is untrusted input like any other). */
function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
}

/** Wrap a topic into 1–3 balanced card lines (≤ 15 / 19 / 24 chars per
 *  line by tier, word-boundary splits, ellipsis on the hard tail).
 *  Deterministic and pure. */
export function wrapTitleLines(topic: string): string[] {
  const t = topic.trim().replace(/\s+/g, " ");
  if (!t) return [];
  if (t.length <= 15) return [t];
  const words = t.split(" ");
  let best: [string, string] | null = null;
  let bestMax = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const l = words.slice(0, i).join(" ");
    const r = words.slice(i).join(" ");
    if (l.length > 19 || r.length > 19) continue;
    const m = Math.max(l.length, r.length);
    if (m < bestMax) {
      bestMax = m;
      best = [l, r];
    }
  }
  if (best) return best;
  // Greedy fill to at most 3 lines of ≤ 24; leftover words ride the third
  // line as a trimmed ellipsis tail (never a mid-word slice).
  const lines: string[] = [];
  let cur = "";
  let leftoverFrom = -1; // index of the first unconsumed word (-1 = none)
  for (let wi = 0; wi < words.length; wi++) {
    const next = cur ? `${cur} ${words[wi]}` : words[wi];
    if (cur && next.length > 24) {
      lines.push(cur);
      cur = words[wi];
      if (lines.length === 3) {
        leftoverFrom = wi;
        break;
      }
    } else {
      cur = next;
      if (cur.length >= 24) {
        lines.push(cur);
        cur = "";
        if (lines.length === 3) {
          leftoverFrom = wi + 1;
          break;
        }
      }
    }
  }
  if (leftoverFrom >= 0) {
    return [lines[0], lines[1], trimEllipsis(words.slice(leftoverFrom).join(" "), 22)];
  }
  if (cur) lines.push(cur);
  if (lines.length > 0 && lines.length <= 3) {
    const lastIdx = lines.length - 1;
    if (lines[lastIdx].length > 22) lines[lastIdx] = trimEllipsis(lines[lastIdx], 22);
    return lines;
  }
  // Degenerate topic (one giant word): hard two-line trim with an ellipsis.
  return [t.slice(0, 19), trimEllipsis(t.slice(19), 19)];
}

function trimEllipsis(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${sp > 0 ? cut.slice(0, sp) : cut}…`;
}

const KEY_PHRASE_STOPWORDS = new Set([
  "the", "a", "an", "of", "to", "for", "and", "or", "but", "your", "you", "why",
  "how", "what", "when", "where", "who", "is", "are", "was", "were", "be", "been",
  "in", "on", "with", "that", "this", "it", "its", "by", "from", "at", "as", "into",
]);

/** The close card's big line: the topic's first ≤ 3 significant words
 *  (stopwords stripped, first letter capitalized, ≤ 18 chars). */
export function keyPhrase(topic: string): string {
  const words = topic.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const significant = words.filter(
    (w) => !KEY_PHRASE_STOPWORDS.has(w.toLowerCase().replace(/[^a-z0-9']/g, ""))
  );
  const pick = (significant.length >= 2 ? significant : words).slice(0, 3).join(" ");
  const phrase = pick.length > 18 ? trimEllipsis(pick, 18) : pick;
  return phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : "";
}

/** The close card's small line: the story's final sentence (the promise),
 *  trimmed to 34 chars at a word boundary; a neutral fallback otherwise. */
export function closeNoteLine(lastNarration: string): string {
  const sentence =
    lastNarration
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .pop() ?? "";
  const clean = sentence.replace(/[.!?]+$/, "").trim();
  if (!clean) return "the one thing to remember";
  if (clean.length <= 34) return clean;
  return trimEllipsis(clean, 34);
}

/** Build the per-video generated cards. EMPTY when the topic is blank (the
 *  scaffold then falls back to the built-in cards — a graceful degrade, not
 *  a broken board). PURE: same inputs → byte-identical SVG strings. */
export function buildGeneratedCards(input: {
  videoId: string;
  topic: string;
  lastNarration?: string;
}): WhiteboardAsset[] {
  const topic = (input.topic ?? "").trim();
  if (!topic) return [];
  const cards: WhiteboardAsset[] = [];

  const title = buildTitleCard(input.videoId, topic);
  if (title) cards.push(title);
  const close = buildCloseCard(input.videoId, topic, input.lastNarration ?? "");
  if (close) cards.push(close);
  return cards;
}

function buildTitleCard(videoId: string, topic: string): WhiteboardAsset | null {
  // S139 — the card law: text WRAPS ON MEASURED Caveat advances (the glyph
  // table is the one metric), the size walks down until the whole topic
  // fits three lines, and the card opts into glyph mode so the pen DRAWS
  // every letterform. Uncovered characters or an unmeasurable topic fall
  // back to the S137 naive wrap + marker wipe (the honest-degrade law).
  const BOX_W = 760; // the 840-wide card minus its 40-unit margins
  const sizes = [84, 72, 64, 56, 50];
  for (const font of sizes) {
    const wrap = wrapGlyphLines(topic, BOX_W, font);
    if (!wrap.covered || wrap.lines.length === 0 || wrap.lines.length > 3) continue;
    if (wrap.lines.some((l) => !Number.isFinite(measureGlyphWidth(l, font)))) continue;
    const ys = wrap.lines.length === 1 ? [150] : wrap.lines.length === 2 ? [122, 216] : [96, 176, 256];
    const texts = wrap.lines
      .map(
        (line, i) =>
          `<text id="tb-line${i + 1}" x="40" y="${ys[i]}" font-size="${font}" fill="#1d3557" font-weight="bold">${escapeXml(line)}</text>`
      )
      .join("");
    const lastW = measureGlyphWidth(wrap.lines[wrap.lines.length - 1], font);
    const w = Math.round(Number.isFinite(lastW) ? lastW : 0);
    const uy = ys[ys.length - 1] + 24;
    const underline =
      wrap.lines.length < 3 && w > 40
        ? `<path id="tb-underline" d="M 40 ${uy} C ${40 + Math.round(w * 0.3)} ${uy - 8}, ${40 + Math.round(w * 0.7)} ${uy + 8}, ${40 + Math.min(760, w)} ${uy - 4}" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>`
        : "";
    return {
      id: `${WB_GENERATED_TITLE_PREFIX}${videoId}`,
      viewBox: { w: 840, h: 300 },
      tags: ["generic", "title"],
      svg: texts + underline,
      textMode: "glyph",
    };
  }
  // The measured route failed (uncovered chars, or nothing fits 3 lines) —
  // the S137 fallback stays byte-for-byte (naive wrap + marker wipe).
  const lines = wrapTitleLines(topic);
  if (lines.length === 0) return null;
  const font = lines.length === 1 ? 84 : lines.length === 2 ? 64 : 50;
  const ys = lines.length === 1 ? [150] : lines.length === 2 ? [122, 216] : [96, 176, 256];
  const texts = lines
    .map(
      (line, i) =>
        `<text id="tb-line${i + 1}" x="40" y="${ys[i]}" font-family="DejaVu Sans, sans-serif" font-size="${font}" fill="#1d3557" font-weight="bold">${escapeXml(line)}</text>`
    )
    .join("");
  const lastLen = lines[lines.length - 1].length;
  const w = Math.round(lastLen * font * 0.62);
  const uy = ys[ys.length - 1] + 24;
  const underline =
    lines.length < 3 && w > 40
      ? `<path id="tb-underline" d="M 40 ${uy} C ${40 + Math.round(w * 0.3)} ${uy - 8}, ${40 + Math.round(w * 0.7)} ${uy + 8}, ${40 + Math.min(720, w)} ${uy - 4}" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>`
      : "";
  return {
    id: `${WB_GENERATED_TITLE_PREFIX}${videoId}`,
    viewBox: { w: 840, h: 300 },
    tags: ["generic", "title"],
    svg: texts + underline,
  };
}

function buildCloseCard(videoId: string, topic: string, lastNarration: string): WhiteboardAsset | null {
  const big = keyPhrase(topic);
  if (!big) return null;
  const small = closeNoteLine(lastNarration);
  const bigFont = big.length <= 12 ? 88 : 68;
  const smallFont = small.length <= 26 ? 36 : 30;
  // S139 — glyph mode when the committed table covers BOTH strings and
  // they measure inside the box (the honest fallback keeps the wipe).
  const bigFits = Number.isFinite(measureGlyphWidth(big, bigFont)) && (measureGlyphWidth(big, bigFont) ?? 0) < 700;
  const smallFits = Number.isFinite(measureGlyphWidth(small, smallFont)) && (measureGlyphWidth(small, smallFont) ?? 0) < 700;
  const glyphMode = bigFits && smallFits;
  return {
    id: `${WB_GENERATED_CLOSE_PREFIX}${videoId}`,
    viewBox: { w: 840, h: 260 },
    tags: ["generic", "close"],
    ...(glyphMode ? { textMode: "glyph" as const } : {}),
    svg:
      `<path id="cl-box" d="M 28 28 L 28 216 L 740 216 L 740 28 Z" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>` +
      `<text id="cl-big" x="52" y="116" font-size="${bigFont}" fill="#1d3557" font-weight="bold">${escapeXml(big)}</text>` +
      `<text id="cl-small" x="52" y="182" font-size="${smallFont}" fill="#457b9d">${escapeXml(small)}</text>`,
  };
}

// ---------------------------------------------------------------------------
// The rule table — deterministic keyword → library-tag matching (E5 phase 1).
// Ordered: first hit wins. Tags mirror assets.ts; the fallback cycle rotates
// through the concept set so a scene with no cue still gets a varied board.
// ---------------------------------------------------------------------------

/** Exported for the catalog integrity suite: every pick must name a
 *  registered library asset (the dead-end law). */
export const KEYWORD_PICKS: { re: RegExp; assetId: string }[] = [
  { re: /\b(money|dollar|cost|price|revenue|budget|profit|paid|expensive|cheap)\b/i, assetId: "coin" },
  { re: /\b(grow|growth|increase|rise|trend|boost|scale|higher)\b/i, assetId: "arrow-growth" },
  { re: /\b(data|chart|stat|percent|metric|measure|number|graph)\b/i, assetId: "bar-chart" },
  { re: /\b(idea|innovate|innovation|invent|insight|think|creative)\b/i, assetId: "lightbulb" },
  { re: /\b(world|global|internet|country|countries|international|online)\b/i, assetId: "globe" },
  { re: /\b(time|deadline|schedule|minute|hour|fast|slow|wait)\b/i, assetId: "clock" },
  { re: /\b(launch|start|begin|first|pilot|ship|release)\b/i, assetId: "rocket" },
  { re: /\b(check|verify|correct|right|proven|safe|quality|benefit|advantage)\b/i, assetId: "check-badge" },
  // S-PAK — the production pack's concepts. Appended AFTER the starter
  // rules: first-hit-wins keeps every existing pick identical, and the new
  // rules use words the starter table does not claim (no overlap).
  { re: /\b(doctor|medicine|medical|treatment|patient|pill|vaccine|clinic)\b/i, assetId: "medical-cross" },
  { re: /\b(heartbeat|pulse|cardio|heart rate|vitals|fitness)\b/i, assetId: "heartbeat-line" },
  { re: /\b(school|classroom|lesson|student|teach|learn|education)\b/i, assetId: "blackboard-wb" },
  { re: /\b(graduat|diploma|certificate|degree|award|credential)\b/i, assetId: "certificate" },
  { re: /\b(calendar|date|month|appointment|agenda)\b/i, assetId: "calendar-page" },
  { re: /\b(abacus|math|arithmetic|sum|count|counting)\b/i, assetId: "abacus" },
  { re: /\b(apple|fruit|healthy eating|orchard)\b/i, assetId: "apple" },
  { re: /\b(backpack|rucksack|school bag|luggage)\b/i, assetId: "backpack-wb" },
  { re: /\b(briefcase|business|office|career|job|profession)\b/i, assetId: "briefcase-wb" },
  { re: /\b(presentation|pitch|report|meeting|seminar)\b/i, assetId: "presentation-board" },
  { re: /\b(partnership|agreement|deal|handshake|collaboration|contract)\b/i, assetId: "handshake-arms" },
  { re: /\b(piggy|savings|save money|thrift|nest egg)\b/i, assetId: "piggy-bank-wb" },
  { re: /\b(funds|wealth|cash bag|capital|investment)\b/i, assetId: "money-bag" },
  { re: /\b(computer|laptop|software|digital|technology|pc)\b/i, assetId: "computer-screen" },
  { re: /\b(phone|smartphone|mobile|cellphone|call)\b/i, assetId: "smartphone-wb" },
  { re: /\b(wifi|wireless|signal|bandwidth|network)\b/i, assetId: "wifi-waves" },
  { re: /\b(robot|automation|artificial intelligence|machine|bot)\b/i, assetId: "robot-head" },
  { re: /\b(cloud|hosting|server|backup|saas)\b/i, assetId: "cloud-server" },
  { re: /\b(gear|cog|engine|motor|mechanism|machinery)\b/i, assetId: "gear-cog" },
  { re: /\b(magnifier|magnifying|search|research|inspect|examine)\b/i, assetId: "magnifier" },
  { re: /\b(key|access|unlock|password|secret)\b/i, assetId: "key-wb" },
  { re: /\b(magnet|attract|pull|draw in|engagement)\b/i, assetId: "magnet" },
  { re: /\b(compass|direction|navigate|guidance|orient)\b/i, assetId: "compass" },
  { re: /\b(target|goal|aim|bullseye|objective|focus)\b/i, assetId: "target-wb" },
  { re: /\b(tree|forest|oak|wood|park)\b/i, assetId: "tree-oak" },
  { re: /\b(leaf|leaves|nature|eco|green|organic)\b/i, assetId: "leaf-single" },
  { re: /\b(mountain|hill|peak|summit|climb)\b/i, assetId: "mountain-peaks" },
  { re: /\b(water|droplet|rain|irrigation|liquid)\b/i, assetId: "droplet" },
  { re: /\b(recycle|environment|sustainable|renewal|circular)\b/i, assetId: "recycle-arrows" },
  { re: /\b(sun|sunlight|solar|daytime|shine)\b/i, assetId: "sun-nature" },
  { re: /\b(barn|farm|ranch|granary)\b/i, assetId: "barn" },
  { re: /\b(corn|maize|crop|grain|harvest)\b/i, assetId: "corn-cob" },
  { re: /\b(tractor|plow|farm machine)\b/i, assetId: "tractor-wb" },
  { re: /\b(egg|chicken|hen|poultry)\b/i, assetId: "chicken-egg" },
  { re: /\b(watering can|watering|irrigate|garden care)\b/i, assetId: "water-can" },
  { re: /\b(sprout|seedling|seed|sapling|germinate)\b/i, assetId: "sprout" },
  { re: /\b(trophy|trophy win|award cup|champion|victory|success)\b/i, assetId: "cup-trophy" },
  { re: /\b(email|mail|envelope|letter|message|contact)\b/i, assetId: "envelope-mail" },
  { re: /\b(home|house|family|residence|living|property)\b/i, assetId: "home-house" },
  { re: /\b(bell|alert|notification|reminder|ring|alarm)\b/i, assetId: "bell-ring" },
  { re: /\b(cycle|loop|repeat|iterate|rotation)\b/i, assetId: "arrow-loop" },
  { re: /\b(compare|comparison|versus|fair|balance|justice)\b/i, assetId: "balance-scale-wb" },
  { re: /\b(bulb|lightbulb glow|bright idea)\b/i, assetId: "lightbulb-wb" },
  // S-PAK-2 — the mass-production wave's concepts. Appended AFTER the
  // starter + S-PAK rules: first-hit-wins keeps every existing pick
  // identical (the additive law — the pinned S67/S137 narrations resolve
  // exactly as before), and the new rules use words the earlier tables do
  // not claim (audited against every rule above).
  { re: /\b(umbrella|rainy day|shelter)\b/i, assetId: "umbrella" },
  { re: /\b(snow|winter|freeze|frost)\b/i, assetId: "snowflake" },
  { re: /\b(lightning|thunder|storm|bolt)\b/i, assetId: "lightning-bolt" },
  { re: /\brainbow\b/i, assetId: "rainbow" },
  { re: /\b(downpour|drizzle|pouring)\b/i, assetId: "cloud-rain" },
  { re: /\b(thermometer|temperature|degrees|celsius|fahrenheit)\b/i, assetId: "thermometer" },
  { re: /\b(airplane|plane|fly|flying|flight|airport|travel)\b/i, assetId: "airplane" },
  { re: /\b(sail|sailing|boat|voyage)\b/i, assetId: "sailboat" },
  { re: /\b(train|railway|locomotive)\b/i, assetId: "train-engine" },
  { re: /\b(suitcase|packing|trip|journey|vacation|holiday)\b/i, assetId: "suitcase-travel" },
  { re: /\b(map|route|itinerary)\b/i, assetId: "map-scroll" },
  { re: /\b(passport|visa|border|immigration)\b/i, assetId: "passport-book" },
  { re: /\b(balloon|float|drift)\b/i, assetId: "hot-air-balloon" },
  { re: /\b(road|highway|street|milestone)\b/i, assetId: "road-sign" },
  { re: /\b(coffee|espresso|cafe|caffeine|tea)\b/i, assetId: "coffee-cup" },
  { re: /\b(bread|bakery|bake|loaf)\b/i, assetId: "bread-loaf" },
  { re: /\b(carrot|vegetable|veggies)\b/i, assetId: "carrot" },
  { re: /\b(cake|birthday|anniversary|celebrat)\b/i, assetId: "birthday-cake" },
  { re: /\b(fish|fishing|seafood)\b/i, assetId: "fish-catch" },
  { re: /\b(ice cream|dessert|gelato)\b/i, assetId: "ice-cream" },
  { re: /\b(soccer|football)\b/i, assetId: "soccer-ball" },
  { re: /\b(medal|podium)\b/i, assetId: "medal-prize" },
  { re: /\b(dumbbell|weights|gym|workout|exercise|training)\b/i, assetId: "dumbbell-weights" },
  { re: /\b(whistle|coach|referee)\b/i, assetId: "whistle-coach" },
  { re: /\b(bike|bicycle|cycling|ride)\b/i, assetId: "bicycle" },
  { re: /\b(guitar|acoustic)\b/i, assetId: "guitar" },
  { re: /\b(drum|percussion|rhythm)\b/i, assetId: "drum" },
  { re: /\b(music|song|melody|tune|singing)\b/i, assetId: "music-note" },
  { re: /\bpiano\b/i, assetId: "piano-keys" },
  { re: /\b(microphone|mic|podcast|vocal)\b/i, assetId: "microphone-stage" },
  { re: /\b(microscope|biology|cells)\b/i, assetId: "microscope" },
  { re: /\b(telescope|astronomy|galaxy|stars?)\b/i, assetId: "telescope" },
  { re: /\b(test tubes|beaker|chemistry)\b/i, assetId: "test-tubes" },
  { re: /\b(planet|orbit|universe|cosmos)\b/i, assetId: "planet-orbit" },
  { re: /\b(wallet|purse)\b/i, assetId: "wallet-purse" },
  { re: /\b(credit|debit)\b/i, assetId: "credit-card" },
  { re: /\b(vault|locker)\b/i, assetId: "safe-vault" },
  { re: /\b(receipt|invoice|billing|refund)\b/i, assetId: "receipt-paper" },
  { re: /\b(calculator|calculat)\b/i, assetId: "calculator" },
  { re: /\b(megaphone|announce|announcement|broadcast|loud)\b/i, assetId: "megaphone-shout" },
  { re: /\b(chat|conversation|dialogue|talk|discuss)\b/i, assetId: "chat-bubbles" },
  { re: /\b(pin|pinned|bookmark)\b/i, assetId: "pushpin-mark" },
  { re: /\b(gift|gifts|donation)\b/i, assetId: "gift-box" },
  { re: /\b(puzzle|solution|solve)\b/i, assetId: "puzzle-piece" },
  { re: /\b(crown|royal|leader|leadership)\b/i, assetId: "crown-royal" },
  { re: /\b(anchor|grounded|stability|stable)\b/i, assetId: "anchor-steady" },
  { re: /\b(paint|painting|brush|artwork|artist)\b/i, assetId: "brush-paint" },
  { re: /\b(camera|photo|photograph|picture|snapshot)\b/i, assetId: "camera-photo" },
  { re: /\b(glasses|spectacles|eyeglasses)\b/i, assetId: "glasses-read" },
  { re: /\bladder\b/i, assetId: "ladder-up" },
];

/** The no-cue fallback cycle (deterministic by scene position): the starter
 *  eight first (legacy boards stay byte-shaped), then a diverse S-PAK
 *  rotation so a long video's iconless scenes spread across domains. */
/** Exported for the catalog integrity suite (the dead-end law). */
export const FALLBACK_CYCLE = [
  "lightbulb",
  "bar-chart",
  "rocket",
  "globe",
  "clock",
  "coin",
  "check-badge",
  "arrow-growth",
  "medical-cross",
  "briefcase-wb",
  "computer-screen",
  "tree-oak",
  "droplet",
  "cup-trophy",
  "wifi-waves",
  "sprout",
] as const;

// S137 — the rich layout's scene-space slots (1920×1080 reference; remapped
// by remapPlacement like every other constant). The primary concept reads
// LARGE (the one-tiny-icon board was the sparse receipt); the supporting
// asset alternates sides by scene parity so consecutive boards don't look
// stamped from one die.
const GEN_TITLE_PLACEMENT: Placement = { x: 430, y: 96, scale: 1.3, rotateDeg: 0 };
const GEN_CLOSE_PLACEMENT: Placement = { x: 430, y: 100, scale: 1.3, rotateDeg: 0 };
const RICH_OPENER_PRIMARY: Placement = { x: 620, y: 460, scale: 2.6, rotateDeg: 0 };
const RICH_OPENER_SUPPORT: Placement = { x: 1230, y: 600, scale: 2.0, rotateDeg: 0 };
// G7 — the composition constants grew. The frame audit's dominant reading
// (three rounds, independently): "comically small icons floating in a
// vast white field" — the primary filled ~25% of frame height, the accent
// ~12%. The pre-G7 scales were authored for a hand-authored demo, not for
// the planner's auto-composed boards. The new sizes put the primary at
// ~56-60% of frame height and the support/accent at ~35-28%, with the
// slots pulled toward the board's center mass so the camera director's
// union framing lands at meaningful zoom on clustered content.
const RICH_PRIMARY: Placement = { x: 760, y: 300, scale: 3.2, rotateDeg: 0 };
const RICH_SUPPORT_LEFT: Placement = { x: 280, y: 620, scale: 2.2, rotateDeg: 0 };
const RICH_SUPPORT_RIGHT: Placement = { x: 1440, y: 560, scale: 2.2, rotateDeg: 0 };
// G4 — the accent slots: a third element for plain rich scenes, seated in
// the bottom corner OPPOSITE the scene's support pick (the primary's
// upper-center mass, the support's side slot, and the accent's far corner
// triangulate the board — the frame audit's #2 defect was 1-2 icons
// floating in an 80%-empty canvas).
const RICH_ACCENT_LEFT: Placement = { x: 300, y: 660, scale: 1.5, rotateDeg: 0 };
const RICH_ACCENT_RIGHT: Placement = { x: 1440, y: 660, scale: 1.5, rotateDeg: 0 };
const RICH_CLOSER_PRIMARY: Placement = { x: 560, y: 540, scale: 1.9, rotateDeg: 0 };

/** The concept library grid: a 320px board sits left-of-center; the
 *  title/close cards span the top when their scene kind calls for them.
 *  S68: the constants are 16:9 scene-space and are PROPORTIONALLY remapped
 *  to the project's real dimensions (9:16 / 1:1 scaffolds place sensibly —
 *  the 16:9 numbers stay the exact defaults). */
const CONCEPT_PLACEMENT: Placement = { x: 800, y: 420, scale: 1.6, rotateDeg: 0 };
const TITLE_PLACEMENT: Placement = { x: 460, y: 120, scale: 1.25, rotateDeg: 0 };
const CLOSE_PLACEMENT: Placement = { x: 460, y: 380, scale: 1.25, rotateDeg: 0 };
/** A second concept under the close card (the last scene still teaches). */
const CLOSE_CONCEPT_PLACEMENT: Placement = { x: 820, y: 560, scale: 1.4, rotateDeg: 0 };

/** Remap a 16:9 scene-space placement onto (width × height). Positions
 *  scale by axis; the scale factor keeps the 1920-wide reference size for
 *  16:9 and shrinks/grows with board width for other aspects (assets must
 *  stay on a 1080-tall board: their pixel size follows the WIDTH ratio so a
 *  9:16 board at 1080 wide draws the same asset size it would at 1080 wide
 *  in 16:9 — vertical space is what changes, not ink size). */
function remapPlacement(pl: Placement, width: number, height: number): Placement {
  const fx = width / 1920;
  const fy = height / 1080;
  return { x: Math.round(pl.x * fx), y: Math.round(pl.y * fy), scale: pl.scale * fx, rotateDeg: pl.rotateDeg };
}

// ---------------------------------------------------------------------------
// Phase B slice 3 — the composition lane (compound asset graphs).
//
// A compound is a NAMED COMPOSITION of registered primitives
// (compounds.ts): "smart-farm-system" = barn + sun + tractor + corn +
// sprout. The narration can NAME one; the planner expands it at the seam —
// the doc carries primitive placements only (the one-syntax law), each part
// a named instance the whole engine already speaks. The rules below are
// consulted BEFORE the primitive table for the rich path's MIDDLE scenes
// only, and every rule is a multi-word phrase the primitive table cannot
// claim — so every existing pick is byte-identical in behavior (the battery
// pins: plain "farm" still picks the barn).
// ---------------------------------------------------------------------------

export const WB_COMPOUND_PICKS: { re: RegExp; compoundId: string }[] = [
  { re: /\bsmart[- ]?farm( system)?\b/i, compoundId: "smart-farm-system" },
  { re: /\bmoney (flow|cycle|system)\b|\bgrowth (cycle|engine)\b/i, compoundId: "money-growth-cycle" },
  { re: /\bonline (class|classroom|course|lesson|school)\b|\bvirtual classroom\b|\be-?learning\b/i, compoundId: "online-classroom" },
  { re: /\bwater (cycle|harvest|system)\b|\brain harvest\b/i, compoundId: "water-harvest-cycle" },
];

/** The composition slot: parts spread ±400-ish scene-space units around it
 *  at scale 1 (the specs' offsets are authored for this reference). */
const RICH_COMPOUND: Placement = { x: 960, y: 500, scale: 1.0, rotateDeg: 0 };

/** The scene's compound pick: the first compound phrase whose composition
 *  isn't the previous scene's board (the anti-repeat carry). Deterministic.
 *  Exported for the compound battery. */
export function pickCompoundForScene(text: string, prevPrimary: string): WhiteboardCompoundSpec | null {
  for (const { re, compoundId } of WB_COMPOUND_PICKS) {
    if (re.test(text) && compoundId !== prevPrimary) {
      const spec = WB_COMPOUND_INDEX.get(compoundId);
      if (spec) return spec;
    }
  }
  return null;
}

/** The anti-repeat carry set: the previous scene's primary (primitive or
 *  compound id) PLUS a compound's parts (the board just showed them — the
 *  next scene picks a genuinely different cast). */
function carryExclude(prevPrimary: string, prevCompound: WhiteboardCompoundSpec | null): ReadonlySet<string> | undefined {
  if (!prevPrimary) return undefined;
  const s = new Set<string>([prevPrimary]);
  if (prevCompound) for (const p of prevCompound.parts) s.add(p.assetId);
  return s;
}

function pickForScene(narration: string, position: number, exclude?: ReadonlySet<string>): string {
  return resolvePick(narration, position, exclude).assetId;
}

/** A resolved pick PLUS the rule that fired: the count lane needs the
 *  matched keyword's regex to scope its cue to the sentence that actually
 *  introduced the concept (multiPickCue). rule = null for fallback-cycle
 *  picks — a no-cue board has no narration evidence to repeat from. */
export interface ResolvedPick {
  assetId: string;
  rule: RegExp | null;
}

function resolvePick(narration: string, position: number, exclude?: ReadonlySet<string>): ResolvedPick {
  for (const { re, assetId } of KEYWORD_PICKS) {
    if (re.test(narration) && !exclude?.has(assetId)) return { assetId, rule: re };
  }
  for (let k = 0; k < FALLBACK_CYCLE.length; k++) {
    const cand = FALLBACK_CYCLE[(position + k) % FALLBACK_CYCLE.length];
    if (!exclude?.has(cand)) return { assetId: cand, rule: null };
  }
  return { assetId: FALLBACK_CYCLE[position % FALLBACK_CYCLE.length], rule: null };
}

// ---------------------------------------------------------------------------
// Phase B slice 2 — the count lane (multi-pick layouts).
//
// The narration can NUMBER a concept ("two coins", "three doors", "both
// sides", "revenue doubled") — and until now the planner still boarded ONE
// instance. The engine has supported repeated placement since slice 1
// (placement identity); the rich scaffold's middle scenes now read the count
// and board the SAME asset twice under explicit placement ids (both named —
// events in a multi-instance scene must address their instance, so a named
// pair keeps the scaffold editable and the fail-closed law can never bite a
// blind edit). The twin rides the scene's parity support slot and the
// support pick steps aside: the count IS the scene's second concept — you
// don't annotate "growth" onto a two-coin counting lesson.
//
// The laws that keep this additive:
//   - the cue is SENTENCE-SCOPED to the rule hit (multiPickCue) — a stray
//     "two months later" never duplicates a board;
//   - fallback-cycle picks never repeat (no rule, no evidence);
//   - opener/closer scenes never repeat (the cards own those boards);
//   - the LEGACY path (no generated cards) never repeats — byte-identical
//     to its pinned contract (the S137 additive law);
//   - a cue-less rich scene emits NO placementId fields — byte-identical.
// ---------------------------------------------------------------------------

/** The count vocabulary: the small plural counts a whiteboard can teach
 *  honestly, as WORDS. Deliberately absent: bare numerals ("Beat 2", "step
 *  3" number anything — the sandbox receipt: a fixture title "Beat 2"
 *  twin-boarded its concept), "one" (singular), "several"/"many" (vague —
 *  no honest instance count). */
const MULTI_PICK_CUE_RE = /\b(two|three|both|pair|couple|twin|double|doubled|twice)\b/i;

/** The count law: TRUE when the narration names a small plural count IN THE
 *  SAME SENTENCE that introduced the pick's concept (the rule regex's own
 *  match position scopes the sentence). Deterministic and pure.
 *  Exported for the multipick battery. */
export function multiPickCue(narration: string, rule: RegExp): boolean {
  const hit = rule.exec(narration);
  if (!hit || typeof hit.index !== "number") return false;
  let start = 0;
  for (const sentence of narration.split(/(?<=[.!?])\s+/)) {
    const end = start + sentence.length + 1; // + the sentence separator
    if (hit.index < end) return MULTI_PICK_CUE_RE.test(sentence);
    start = end;
  }
  return false;
}

/** The supporting pick: the NEXT distinct rule-table hit on the narration
 *  (a scene that talks about money AND growth gets the coin AND the growth
 *  arrow), else the fallback cycle at an offset from the primary so no-cue
 *  scenes still pair two different concepts. Deterministic. */
function supportForScene(narration: string, position: number, exclude: ReadonlySet<string>): string {
  for (const { re, assetId } of KEYWORD_PICKS) {
    if (re.test(narration) && !exclude.has(assetId)) return assetId;
  }
  for (let k = 0; k < FALLBACK_CYCLE.length; k++) {
    const cand = FALLBACK_CYCLE[(position + 3 + k) % FALLBACK_CYCLE.length];
    if (!exclude.has(cand)) return cand;
  }
  return FALLBACK_CYCLE[(position + 3) % FALLBACK_CYCLE.length];
}

// G4 — the accent picks: the DECORATIVE third concept for plain rich
// scenes. Not another keyword concept (the primary+support pair already
// carry the semantics) — a connective/emblematic flourish the narration's
// OWN language selects: flow language earns the arrow, energy language the
// spark, rhythm language the pulse. Null when everything is excluded (the
// accent never forces a repeat — a scene short on distinct art skips it
// honestly rather than boarding the same icon twice).
const ACCENT_PICKS: { re: RegExp; assetId: string }[] = [
  { re: /\b(send|sends|sent|flow|flows?|return|returns?|connect|links?|leads? to|carry|carries|deliver)\b/i, assetId: "arrow-curve" },
  { re: /\b(spark|idea|ideas|energy|fire[sd]?|burst|flash|sudden|insight|inspire)\b/i, assetId: "spark" },
  { re: /\b(beat|beats|rhythm|pulse|wave|cycle|cycles|repeats?|pattern|regular)\b/i, assetId: "ecg-pulse" },
  { re: /\b(goal|target|aim|result|success|complete|completed|done|win|achieve)\b/i, assetId: "check-badge" },
  { re: /\b(time|clock|minute|hour|day|year|always|never|every)\b/i, assetId: "clock" },
];
const ACCENT_FALLBACK_CYCLE = ["arrow-curve", "spark", "ecg-pulse", "check-badge", "clock"];
function accentForScene(narration: string, position: number, exclude: ReadonlySet<string>): string | null {
  for (const { re, assetId } of ACCENT_PICKS) {
    if (re.test(narration) && !exclude.has(assetId)) return assetId;
  }
  for (let k = 0; k < ACCENT_FALLBACK_CYCLE.length; k++) {
    const cand = ACCENT_FALLBACK_CYCLE[(position + 2 + k) % ACCENT_FALLBACK_CYCLE.length];
    if (!exclude.has(cand)) return cand;
  }
  return null;
}

/**
 * Build the starter project. PURE and DETERMINISTIC: same scenes → the same
 * project JSON byte-for-byte (the determinism law extends to the planner).
 * The caller has already enforced the scene-count wall (≤
 * WB_BUDGETS.scenesPerProject) — this function refuses beyond it rather
 * than silently truncating (a silent truncation would read as success).
 *
 * S68 — `width`/`height`/`fps` are OPTIONAL and default to the house
 * 1920×1080@24 (existing callers unchanged); placements remap
 * proportionally and the default camera key centers on the real board.
 */
export function scaffoldWhiteboardProject(input: {
  scenes: ScaffoldSceneInput[];
  topic: string;
  width?: number;
  height?: number;
  fps?: number;
  /** S137 — the per-video generated cards (buildGeneratedCards' output).
   *  Absent/empty = the LEGACY path, byte-identical to the previous
   *  planner (built-in cards, one concept per scene, white paper). The
   *  scaffold route always passes the synthesized cards when a topic
   *  exists — the rich path is the product default, the legacy path is
   *  the pinned fallback. */
  generatedAssets?: WhiteboardAsset[];
  /** P5 — the production profile: the recipe bakes onto the scaffolded
   *  project (hand, sfx, papers, board defaults). Absent = the classic
   *  house shape, byte-identical to the pre-P5 scaffold (the fallback
   *  law). Unknown ids apply nothing (the applier reports it). */
  profileId?: string;
}): WhiteboardProject {
  if (input.scenes.length === 0) {
    throw new Error("whiteboard scaffold needs at least one story scene");
  }
  if (input.scenes.length > WB_BUDGETS.scenesPerProject) {
    throw new Error(
      `whiteboard scaffold: ${input.scenes.length} scenes exceeds the ${WB_BUDGETS.scenesPerProject}-scene project budget — trim the story first`
    );
  }

  // Same clamp grammar as the validator (the one gate every doc passes):
  // out-of-band numbers fall back to the house defaults rather than
  // producing a project the validator would bend behind the planner's back.
  const width =
    typeof input.width === "number" && input.width >= 320 && input.width <= 3840
      ? Math.round(input.width)
      : 1920;
  const height =
    typeof input.height === "number" && input.height >= 320 && input.height <= 3840
      ? Math.round(input.height)
      : 1080;
  const fps =
    typeof input.fps === "number" && input.fps >= 12 && input.fps <= 60
      ? Math.round(input.fps)
      : 24;
  const remap = (pl: Placement) => remapPlacement(pl, width, height);

  // S137 — resolve the generated cards (rich path) vs the built-ins (legacy).
  const genTitleId =
    (input.generatedAssets ?? []).find((a) => a.id.startsWith(WB_GENERATED_TITLE_PREFIX))?.id ?? null;
  const genCloseId =
    (input.generatedAssets ?? []).find((a) => a.id.startsWith(WB_GENERATED_CLOSE_PREFIX))?.id ?? null;
  // The anti-repeat carry: the previous scene's primary pick (rich path) —
  // a primitive assetId OR a compound id (with its parts riding the carry).
  let prevPrimary = "";
  let prevCompound: WhiteboardCompoundSpec | null = null;

  const scenes: WhiteboardScene[] = input.scenes.map((s, i) => {
    const isFirst = i === 0;
    const isLast = i === input.scenes.length - 1 && input.scenes.length > 1;
    const placements: WhiteboardAssetPlacement[] = [];

    if (genTitleId !== null) {
      // ---- S137 rich path: the topic's own cards, a LARGE primary and a
      // supporting concept per scene, alternating paper tones. The
      // anti-repeat exclusion keeps the previous scene's primary off this
      // board (the bar-chart×3/rocket×3 repetition the receipt caught).
      const richText = `${s.title} ${s.narration}`;
      const compoundSpec = pickCompoundForScene(richText, prevPrimary);
      const carry = carryExclude(prevPrimary, prevCompound);
      const resolved = resolvePick(richText, i, carry);
      const primary = resolved.assetId;
      const support = supportForScene(richText, i, new Set([primary, ...(carry ?? [])]));
      let rodeCompound: WhiteboardCompoundSpec | null = null;
      if (isFirst) {
        placements.push({ assetId: genTitleId, placement: remap(GEN_TITLE_PLACEMENT), order: 0 });
        placements.push({ assetId: primary, placement: remap(RICH_OPENER_PRIMARY), order: 1 });
        placements.push({ assetId: support, placement: remap(RICH_OPENER_SUPPORT), order: 2 });
      } else if (isLast && genCloseId) {
        placements.push({ assetId: genCloseId, placement: remap(GEN_CLOSE_PLACEMENT), order: 0 });
        placements.push({ assetId: primary, placement: remap(RICH_CLOSER_PRIMARY), order: 1 });
        placements.push({ assetId: support, placement: remap(RICH_OPENER_SUPPORT), order: 2 });
      } else if (compoundSpec) {
        // ---- Phase B slice 3, the composition lane: the narration names a
        // COMPOUND — expand its parts at the planner seam (the doc carries
        // primitives only; the parts are named placements the whole engine
        // already speaks). The composition IS the scene's content — the
        // support pick steps aside, exactly like the count lane's twin.
        // The re-audit's P0 closure: the expansion is INSTANCED (the first
        // instance keeps the legacy part names) and every part carries its
        // group mark — scaffolded compositions are group-aware for free.
        rodeCompound = compoundSpec;
        placements.push(...expandCompound(compoundSpec, remap(RICH_COMPOUND), 0, compoundSpec.id));
      } else if (resolved.rule !== null && multiPickCue(richText, resolved.rule)) {
        // ---- Phase B slice 2, the count lane: the narration NUMBERS this
        // concept — board it twice under explicit placement ids (both named;
        // derivePlacementId mints the pair's second key off the first), the
        // twin rides the parity support slot, and the support pick steps
        // aside (the count is the scene's second concept).
        placements.push({
          assetId: primary,
          placementId: primary,
          placement: remap(RICH_PRIMARY),
          order: 0,
        });
        placements.push({
          assetId: primary,
          placementId: derivePlacementId({ placements }, primary) ?? primary,
          placement: remap(i % 2 === 1 ? RICH_SUPPORT_LEFT : RICH_SUPPORT_RIGHT),
          order: 1,
        });
      } else {
        placements.push({ assetId: primary, placement: remap(RICH_PRIMARY), order: 0 });
        placements.push({
          assetId: support,
          placement: remap(i % 2 === 1 ? RICH_SUPPORT_LEFT : RICH_SUPPORT_RIGHT),
          order: 1,
        });
        // G4 — the accent: a third, decorative element seated in the bottom
        // corner opposite the support pick, chosen by the narration's own
        // connective/emblematic language (flow → arrow, energy → spark,
        // rhythm → pulse). Skips honestly when no distinct art remains.
        const accent = accentForScene(richText, i, new Set([primary, support, ...(carry ?? [])]));
        if (accent !== null) {
          placements.push({
            assetId: accent,
            placement: remap(i % 2 === 1 ? RICH_ACCENT_RIGHT : RICH_ACCENT_LEFT),
            order: 2,
          });
        }
      }
      prevPrimary = rodeCompound ? rodeCompound.id : primary;
      prevCompound = rodeCompound;
      return {
        id: `scene-${s.index}`,
        narration: s.narration,
        background: i % 2 === 1 ? "#f8f5ee" : "#ffffff",
        placements,
        animations: [], // scheduleScene's fill law owns the draw schedule
        // G6 — cameraless BY DESIGN: the pre-G6 static center key was a
        // pre-director artifact that SUPPRESSED the render-time camera
        // director (author keys are senior in effectiveCameraKeys, so the
        // planner's placeholder key froze every scaffolded render at
        // full-frame). The director now owns scaffolded framing: multi-beat
        // scenes get beat-to-beat travels, single-beat scenes get one
        // content framing, geometry-less scenes keep the drift fallback.
        camera: [],
      };
    }

    if (isFirst) {
      // The opener: the hero title card up top, the lead concept below.
      placements.push({ assetId: "title-hero", placement: remap(TITLE_PLACEMENT), order: 0 });
      placements.push({
        assetId: pickForScene(`${s.title} ${s.narration}`, i),
        placement: remap(CONCEPT_PLACEMENT),
        order: 1,
      });
    } else if (isLast) {
      placements.push({ assetId: "close-card", placement: remap(CLOSE_PLACEMENT), order: 0 });
      placements.push({
        assetId: pickForScene(`${s.title} ${s.narration}`, i),
        placement: remap(CLOSE_CONCEPT_PLACEMENT),
        order: 1,
      });
    } else {
      placements.push({
        assetId: pickForScene(`${s.title} ${s.narration}`, i),
        placement: remap(CONCEPT_PLACEMENT),
        order: 0,
      });
    }

    return {
      id: `scene-${s.index}`,
      narration: s.narration,
      background: "#ffffff",
      placements,
      animations: [], // scheduleScene's fill law owns the draw schedule
      // G6 — cameraless here too (the legacy path's placeholder key had the
      // same director-suppressing effect; see the rich branch's note).
      camera: [],
    };
  });

  return applyWhiteboardProfile(
    {
      title: input.topic ? `Whiteboard — ${input.topic}`.slice(0, 120) : "Whiteboard",
      width,
      height,
      fps,
      hand: { style: "marker", scale: 1 },
      scenes,
    },
    input.profileId ?? null
  ).project;
}

// ---------------------------------------------------------------------------
// The doc revision stamp — the advisory concurrency token (design §2.1).
// Stored INSIDE the doc (a `rev` key beside the project), bumped on every
// accepted PUT; a save whose rev mismatches the stored one gets a 409 with
// the server's current doc. LWW remains the final law; rev is UX.
// ---------------------------------------------------------------------------

export interface WhiteboardDoc {
  rev: number;
  project: WhiteboardProject;
}

// ---------------------------------------------------------------------------
// W-repair — the engine-lane scene repair. A whiteboard scene's pixels come
// from the ENGINE DOC (placements), never a scene-NN.png, so the S115 repair
// ladder's image-lane paths (editSceneImage / generateSceneImage) cannot
// serve it. This seam re-picks ONE scene's concept placements deterministically
// from the repair instruction: same instruction → same board (the determinism
// law), different instruction → a visibly different board. The concept picks
// are the SAME rule table the scaffold uses, so a repair speaks the planner's
// vocabulary; title/close cards and user-imported art stay untouched (the
// narration and its measured timing are untouched by construction — the
// repair changes WHAT is drawn, never WHAT is said).
// ---------------------------------------------------------------------------

/** The concept ids a repair may rotate through (the scaffold's own picks). */
const WB_CONCEPT_IDS: ReadonlySet<string> = new Set<string>([
  ...FALLBACK_CYCLE,
  ...KEYWORD_PICKS.map((k) => k.assetId),
]);

/** The board furniture a repair must never move (generated + legacy cards). */
function isWbCardAsset(id: string): boolean {
  return (
    id.startsWith(WB_GENERATED_TITLE_PREFIX) ||
    id.startsWith(WB_GENERATED_CLOSE_PREFIX) ||
    id === "title-hero" ||
    id === "close-card"
  );
}

export function repairWhiteboardSceneDoc(input: {
  doc: WhiteboardDoc;
  sceneIndex: number;
  instruction: string;
}): WhiteboardDoc {
  const instruction = input.instruction.trim();
  const scene = input.doc.project.scenes.find((s) => s.id === `scene-${input.sceneIndex}`);
  if (!scene)
    throw new Error(
      `the whiteboard project carries no "scene-${input.sceneIndex}" — the scaffold names engine scenes scene-<index>; re-scaffold from the storyboard first`
    );

  // The repair nonce: a digest-derived cycle offset. Deterministic on the
  // instruction, yet decorrelated from the scene position so two different
  // instructions on the same scene reliably rotate the cycle differently.
  const digest = crypto.createHash("sha256").update(instruction, "utf8").digest();
  const nonce = (digest[0] ?? 0) % FALLBACK_CYCLE.length;
  // The instruction can NAME a concept the narration didn't ("draw a bigger
  // chart" → bar-chart) — first keyword hit wins for the primary slot.
  const keywordPick =
    KEYWORD_PICKS.find(({ re }) => re.test(instruction))?.assetId ?? null;

  const position = Math.max(0, input.sceneIndex - 1);
  const taken = new Set<string>();
  // Phase B slice 2 — the count law in the repair lane: repeated instances
  // (a count-lane twin pair) repair as ONE concept. The pair swaps to the
  // same asset and KEEPS its placement ids (they are addresses, not labels —
  // renaming would orphan every event that targets them), so a repair
  // changes WHAT is drawn, never HOW MANY.
  const swapFor = new Map<string, string>();
  let changed = false;
  let conceptSeen = 0;

  const placements = scene.placements.map((p) => {
    if (!WB_CONCEPT_IDS.has(p.assetId) || isWbCardAsset(p.assetId)) return p;
    const memo = swapFor.get(p.assetId);
    if (memo !== undefined) return { ...p, assetId: memo };
    const slot = conceptSeen++;
    const exclude = new Set(taken);
    exclude.add(p.assetId); // the repair must VISIBLY change the board
    let nextId: string | null =
      slot === 0 && keywordPick !== null && !exclude.has(keywordPick) ? keywordPick : null;
    if (nextId === null) {
      for (let k = 0; k < FALLBACK_CYCLE.length; k++) {
        const cand =
          FALLBACK_CYCLE[(position + nonce + slot * 3 + k) % FALLBACK_CYCLE.length];
        if (!exclude.has(cand)) {
          nextId = cand;
          break;
        }
      }
    }
    if (nextId === null) nextId = p.assetId; // degenerate single-concept cycle — keep
    swapFor.set(p.assetId, nextId);
    taken.add(nextId);
    if (nextId !== p.assetId) changed = true;
    return { ...p, assetId: nextId };
  });

  if (!changed) {
    throw new Error(
      "the repair picked the same board — rephrase the instruction (name a concept: coin, growth, chart, lightbulb, globe, clock, rocket, badge)"
    );
  }

  return {
    rev: input.doc.rev + 1,
    project: {
      ...input.doc.project,
      scenes: input.doc.project.scenes.map((s) =>
        s.id === scene.id ? { ...scene, placements } : s
      ),
    },
  };
}

/** Read the doc column (tolerant parse discipline: null on invalid — never
 *  throw on untrusted JSON; the house law for every doc column). */
export function parseWhiteboardDoc(raw: string | null | undefined): WhiteboardDoc | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const rec = parsed as Record<string, unknown>;
  const rev = rec.rev;
  if (typeof rev !== "number" || !Number.isInteger(rev) || rev < 1) return null;
  // A doc without a project body is corrupt (a truncated write), not an
  // empty one — null reads as "no project", which is the honest state.
  if (typeof rec.project !== "object" || rec.project === null) return null;
  return { rev, project: rec.project as WhiteboardProject };
}

/** Serialize doc + rev for storage (stable key order the house writes). */
export function serializeWhiteboardDoc(doc: WhiteboardDoc): string {
  return JSON.stringify({ rev: doc.rev, project: doc.project });
}
