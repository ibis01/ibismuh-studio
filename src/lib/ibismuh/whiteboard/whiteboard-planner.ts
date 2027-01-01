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
import { planHeroComposition } from "./composition";
import { beatSceneEvents } from "./beat-plan";
import { FLOW_PREFIX } from "./process-diagram";
import { windSubject } from "../wind-subject";
import { windDiagram } from "./wind-diagram";
import crypto from "node:crypto";
import type { WhiteboardAsset } from "./assets";
import { WB_COMPOUND_INDEX, expandCompound, type WhiteboardCompoundSpec } from "./compounds";
import { applyWhiteboardProfile } from "./profiles";
import type { WhiteboardAssetPlacement, WhiteboardProject, WhiteboardScene, WhiteboardProductionIntent } from "./storyboard";
import { WB_BUDGETS, derivePlacementId, placementKey } from "./storyboard";
import type { Placement } from "./svg";
import { measureGlyphWidth, wrapGlyphLines } from "./text-draw";
import { parseWhiteboardDocMeta, type WhiteboardDocMeta } from "../playbooks/provenance";
// WB-P1 — the visual narrative director: the semantic mark choice (§5.2),
// the audience ensemble (§5.1) and the honest data counter's evidence
// extraction (§5.3). Pure functions; the planner is their ONE writer.
import { chooseSceneCounter, chooseSceneEnsemble, chooseSceneMark, sentenceContaining } from "./mark-director";
// WB-P1 — the clock-fit seam: the estimator rides the scheduler's OWN cost
// model (one implementation), so an authored clock always fits the ink.
import { HOLD_END_MS, estimateNarrationMs, estimateSceneInkWindowMs, sceneWorkCount, type AssetGeometry } from "./timing";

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
/** G16 — the per-scene keyword chip's asset-id prefix. Ids follow the
 * `wb-kw-<videoId>-<sceneIndex>` convention; the planner-reserved law
 * keeps them out of the LLM catalog (they are captions, not concepts). */
export const WB_KW_PREFIX = "wb-kw-";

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
  // P6 — the ellipsis is THREE PERIODS, not U+2026: the committed glyph
  // table (95 glyphs) covers '.' but not '…', so a trimmed line silently
  // failed measureGlyphWidth (NaN) and the close card lost glyph mode —
  // its takeaway rode as a handless marker wipe (the acceptance render's
  // write_text ×2 receipt). ASCII dots keep the hand on the text.
  return `${sp > 0 ? cut.slice(0, sp) : cut}...`;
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

/** G16 — build the per-scene KEYWORD chips: the scene's own title, written
 *  by the hand as a one-line caption under the scene's primary concept.
 *  Four audit rounds asked for the same thing ("give text a job per scene:
 *  '60–100 BPM', '4 CHAMBERS' — text carries none of the load today"):
 *  the scribe genre anchors every narration beat with a written keyword.
 *  The scene title IS the keyword (the storyboard authors it). Glyph mode
 *  when the committed table covers it; uncovered charset → no chip (the
 *  honest skip, not a wiped fake). One chip per distinct title — a
 *  repeated title reads as a stamp, not a lesson. PURE. */
export function buildKeywordChips(input: {
  videoId: string;
  scenes: { index: number; title: string }[];
}): WhiteboardAsset[] {
  const chips: WhiteboardAsset[] = [];
  const seen = new Set<string>();
  for (const s of input.scenes) {
    const text = s.title.trim().slice(0, 24);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const font = RICH_KEYWORD_FONT;
    const w = measureGlyphWidth(text, font);
    if (!Number.isFinite(w) || w <= 0) continue;
    chips.push({
      id: `${WB_KW_PREFIX}${input.videoId}-${s.index}`,
      viewBox: { w: Math.ceil(w) + 24, h: 84 },
      tags: ["generic", "keyword"],
      textMode: "glyph",
      svg: `<text id="kw-line" x="12" y="60" font-size="${font}" fill="#1d3557" font-weight="bold">${escapeXml(text)}</text>`,
    });
  }
  return chips;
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
  // G13 — the box HUGS the measured text. The fixed 740-wide box left the
  // short takeaway ("Heart") floating in the left sliver of a mostly-empty
  // red frame (the audit's closing-card reading). The width rides the wider
  // of the two measured lines plus the card's own margins, clamped to the
  // honest bounds; the viewBox follows the ink so placement math stays true.
  const bigW = glyphMode ? measureGlyphWidth(big, bigFont) ?? 0 : big.length * bigFont * 0.62;
  const smallW = glyphMode ? measureGlyphWidth(small, smallFont) ?? 0 : small.length * smallFont * 0.55;
  const boxRight = Math.max(300, Math.min(740, Math.round(Math.max(bigW, smallW)) + 104));
  return {
    id: `${WB_GENERATED_CLOSE_PREFIX}${videoId}`,
    viewBox: { w: Math.min(840, boxRight + 28), h: 260 },
    tags: ["generic", "close"],
    ...(glyphMode ? { textMode: "glyph" as const } : {}),
    svg:
      `<path id="cl-box" d="M 28 28 L 28 216 L ${boxRight} 216 L ${boxRight} 28 Z" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>` +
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
 *  registered library asset (the dead-end law). G9 — `noTwin` marks a
 *  concept the count lane must never double ("four hollow chambers" is ONE
 *  heart with four chambers, not two hearts): the twin branch checks it. */
export const KEYWORD_PICKS: { re: RegExp; assetId: string; noTwin?: boolean }[] = [
  // Resolve specific electrical and water-cycle terms before generic
  // nouns like "sun" or "water". A switch state requires explicit evidence.
  { re: /\b(?:open (?:electrical )?circuit|open switch|switch is open)\b/i, assetId: "wb6-circuit-open", noTwin: true },
  { re: /\b(?:closed (?:electrical )?circuit|closed switch|switch is closed)\b/i, assetId: "wb6-circuit", noTwin: true },
  { re: /\b(?:solar|photovoltaic) panels?\b/i, assetId: "wb6-panel", noTwin: true },
  { re: /\b(?:solar|photovoltaic) cells?\b/i, assetId: "wb6-cell", noTwin: true },
  { re: /\b(?:solar|power) inverters?\b/i, assetId: "wb6-inverter", noTwin: true },
  { re: /\b(?:water evaporates|evaporation)\b/i, assetId: "wb6-evaporation", noTwin: true },
  { re: /\b(?:water vapou?r condenses|cloud formation)\b/i, assetId: "wb6-cloud", noTwin: true },
  { re: /\b(?:rain falls|rainfall)\b/i, assetId: "wb6-rain", noTwin: true },
  // G9 — "coins?" joined the money vocabulary: a narration that SAYS coins
  // wants the coin (the word previously claimed nothing — the count lane's
  // own receipt language worked around it with "cost").
  { re: /\b(money|dollar|cost|price|revenue|budget|profit|paid|expensive|cheap|coins?)\b/i, assetId: "coin" },
  { re: /\b(grow|growth|increase|rise|trend|boost|scale|higher)\b/i, assetId: "arrow-growth" },
  { re: /\b(data|chart|stat|percent|metric|measure|number|graph)\b/i, assetId: "bar-chart" },
  { re: /\b(idea|innovate|innovation|invent|insight|think|creative)\b/i, assetId: "lightbulb" },
  { re: /\b(world|global|internet|country|countries|international|online)\b/i, assetId: "globe" },
  { re: /\b(time|deadline|schedule|minute|hour|fast|slow|wait)\b/i, assetId: "clock" },
  // S-PAK-5 — the transport vocabulary claims its own words (a narration
  // that says "van/delivery/truck" draws the vehicle, not a rocket — the
  // benchmark receipt that caught the miss).
  { re: /\b(van|delivery|truck|shipment|parcel|freight|cargo)\b/i, assetId: "delivery-truck" },
  { re: /\b(train|railway|rail)\b/i, assetId: "train-engine", noTwin: true },
  { re: /\b(station|platform)\b/i, assetId: "rail-station" },
  { re: /\b(crane|construction site|build site)\b/i, assetId: "crane-wb" },
  { re: /\b(bridge)\b/i, assetId: "bridge-span" },
  { re: /\b(tunnel)\b/i, assetId: "tunnel-mouth" },
  { re: /\b(electricity|power grid|pylon)\b/i, assetId: "power-node" },
  { re: /\b(launch|start|begin|first|pilot|ship|release)\b/i, assetId: "rocket" },
  { re: /\b(check|verify|correct|proven|safe|quality|benefit|advantage|right (?:answer|choice|way|thing|decision|call|move|track))\b/i, assetId: "check-badge" },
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
  { re: /\b(paint|paints|painted|painting|brush|artwork|artist)\b/i, assetId: "brush-paint" },
  // G9 (2026-12-01) — the verb trap: "Picture a pump…" is an IMPERATIVE,
  // not a photograph. The camera rule now refuses the verb form (a bare
  // "picture" followed by a determiner/pronoun object) while nouns
  // ("take a picture", "the picture of") still match. Found by the
  // product-path frame audit: the heart explainer boarded TWO cameras for
  // the four-chambers scene because "Picture a pump" fired this rule and
  // "two sides" fired the count lane in the same sentence.
  { re: /\b(camera|photo(graph)?s?|snapshot|pictures?(?!\s+(?:a|an|the|this|that|it|them|yourself|yourselves)\b))\b/i, assetId: "camera-photo" },
  { re: /\b(glasses|spectacles|eyeglasses)\b/i, assetId: "glasses-read" },
  { re: /\bladder\b/i, assetId: "ladder-up" },
  // G9 — the semantic wave, appended AFTER every prior rule (first-hit-wins
  // keeps every existing pick identical; the battery pins this). The
  // round-7 product-path audit graded the heart explainer D precisely
  // because the subject NEVER appeared: bare "heart" had no rule, and the
  // anatomy words fell through to the fallback cycle. `noTwin` on the
  // anatomy pair — a counted chamber sentence boards ONE anatomy drawing.
  { re: /\b(hearts?|chambers?|septum|ventricles?|atria|atrium)\b/i, assetId: "heart-anatomy", noTwin: true },
  { re: /\b(lungs?|breathing|breath|inhale|exhale|oxygen)\b/i, assetId: "lungs-pair", noTwin: true },
  { re: /\b(blood|veins?|arteries?|arterial)\b/i, assetId: "droplet" },
  // The "beat" vocabulary lesson (the S67 pin's own receipt): bare "beats"
  // claims label-speak ("Beat 2") and music alike — only the unambiguous
  // compounds ride the pulse rule.
  { re: /\b(heartbeats?|heart rate|pulse|pulsing|bpm)\b/i, assetId: "ecg-pulse" },
  // P6 — the WEB vocabulary wave, appended AFTER every prior rule (the same
  // additive law the anatomy wave rode: first-hit-wins keeps every existing
  // pick identical; every word here was unclaimed). Found by the P6
  // acceptance render's frame audit: "Your device first asks the domain
  // name system… it translates the name into an address" boarded a ROCKET,
  // a CLOCK and a CHECK-BADGE because no rule claimed a single web word —
  // the fallback cycle stamped generic icons onto a DNS lesson.
  { re: /\b(dns|domain name system|domain names?|hostnames?|lookup|looks? up|translate[sd]?|queries?)\b/i, assetId: "magnifier" },
  { re: /\b(devices?|browsers?|click(?:s|ed|ing)?|links?|laptops?|tabs?)\b/i, assetId: "computer-screen" },
  { re: /\b(websites?|web sites?|webpages?|web pages?)\b/i, assetId: "computer-screen" },
  { re: /\b(routers?|routing|hops?|hopping|packets?)\b/i, assetId: "wifi-waves" },
  { re: /\b(requests?|responses?|replies?|round trip|sends?|sending|receiv(?:e|es|ing)|back and forth)\b/i, assetId: "envelope-mail" },
  { re: /\b(address(?:es)?)\b/i, assetId: "map-scroll" },
  { re: /\b(pages?)\b/i, assetId: "receipt-paper" },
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
// G11 — the slots pulled further toward the center mass. The round-7
// audit's dead-space reading ("content in one small cluster or off to one
// side, 60-80% of the board empty"): the corner seats put the content
// union at near-full-board span, so the director's padded framing landed
// near scale 1.0 and the ink read small and lost. Tighter seats → tighter
// union → the framing zooms and the content fills the frame.
const RICH_SUPPORT_LEFT: Placement = { x: 430, y: 590, scale: 2.2, rotateDeg: 0 };
const RICH_SUPPORT_RIGHT: Placement = { x: 1330, y: 540, scale: 2.2, rotateDeg: 0 };
// G4 — the accent slots: a third element for plain rich scenes, seated in
// the bottom corner OPPOSITE the scene's support pick (the primary's
// upper-center mass, the support's side slot, and the accent's far corner
// triangulate the board — the frame audit's #2 defect was 1-2 icons
// floating in an 80%-empty canvas).
const RICH_ACCENT_LEFT: Placement = { x: 470, y: 730, scale: 1.5, rotateDeg: 0 };
const RICH_ACCENT_RIGHT: Placement = { x: 1310, y: 730, scale: 1.5, rotateDeg: 0 };
// G11 — the count lane's twin seat: ADJACENT to the primary at near-equal
// scale, not the far support corner. A counted concept reads as a PAIR
// ("two coins" side by side); the old far-corner seat read as two
// unrelated icons on a mostly-empty board (the audit's scene-2 reading).
const RICH_TWIN: Placement = { x: 1180, y: 360, scale: 2.9, rotateDeg: 0 };
// G16 — the closer's primary rides the OPENER's visual weight (the last
// scene's concept was 40% smaller than the first's — the scale-drift
// reading across four audit rounds).
const RICH_CLOSER_PRIMARY: Placement = { x: 560, y: 540, scale: 2.6, rotateDeg: 0 };

// ---------------------------------------------------------------------------
// WB-P1 §5.1/§5.3 — the ensemble seats and the digit seats.
//
// The ENSEMBLE seats: the cast spreads INWARD from the scene's support side
// (scene parity picks the side, exactly like the support slots) — a row of
// ADJACENT, near-equal figures (the G11 pair lesson generalized: a group
// reads as a GROUP, never as scattered icons). The slight y stagger is the
// corpus's organic row rhythm; the inward reach keeps the cast inside the
// board's center mass so the camera director's union framing stays tight.
// All 16:9 scene-space, remapped by remapPlacement like every other slot.
//
// The DIGIT seats: derived FROM the counter's own slot at emit time (the
// digits attach to the counter's headAnchor — the display's interior
// center — so the seats ride whatever slot the counter drew at). The
// constants below are the ASSET-UNIT geometry the offsets derive from:
// digit box 40×64, the stride = one digit width + the gap between digits.
// ---------------------------------------------------------------------------
const RICH_ENSEMBLE_LEFT: Placement[] = [
  { x: 430, y: 600, scale: 2.2, rotateDeg: 0 },
  { x: 745, y: 645, scale: 2.2, rotateDeg: 0 },
  { x: 1060, y: 590, scale: 2.0, rotateDeg: 0 },
];
const RICH_ENSEMBLE_RIGHT: Placement[] = [
  { x: 1330, y: 560, scale: 2.2, rotateDeg: 0 },
  { x: 1050, y: 645, scale: 2.2, rotateDeg: 0 },
  { x: 780, y: 585, scale: 2.0, rotateDeg: 0 },
];
/** The hand-digit alphabet's asset geometry (library-pack-4 rides the same
 *  numbers): one digit box is 40×64; the stride between digit top-centers
 *  is width + gap (50 asset units). The attach offsets scale these by the
 *  DIGIT's placed scale, which itself rides the counter's slot scale. */
const WB_DIGIT_ASSET_H = 64;
const WB_DIGIT_STRIDE = 50;
/** The digit's scale relative to its counter's slot scale (0.62 keeps four
 *  digits inside the display's interior at the RICH_PRIMARY slot — the
 *  battery pins the arithmetic). */
const WB_DIGIT_SCALE_RATIO = 0.62;
/** The mark lane's attach offsets, per mark, tuned at the ensemble cast's
 *  scale 2.2 (the P2-F evidence's own numbers — the corpus's proven seats:
 *  the sweat beside the head, the tick over the shoulder, the bubble above
 *  the mouth). */
const WB_MARK_ATTACH: Record<string, { dx: number; dy: number }> = {
  "fx-sweat-drop": { dx: -120, dy: -10 },
  "fx-tick": { dx: 210, dy: -150 },
  "fx-speech-bubble": { dx: 40, dy: -120 },
};
const WB_MARK_SCALE = 1.3;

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
// P1-D (excellence) — the portrait/square authored reflow.
//
// docs/whiteboard/excellence-gap-analysis.md §1 P1-D: the per-axis remap
// above is "only aspect conversion" — on a 9:16 board it drops the
// content block wherever the 16:9 slot ratios land (title scenes ride
// high, ~55% of the board dead below; sparse pairs float in one corner).
// The review's law: portrait needs AUTHORED reflow + utilization rules.
//
// This is the planner-side law (the frozen benchmark is deliberately NOT
// edited — the S146 finding-3 law): planner-authored videos reflow,
// the pinned 16:9 surface stays byte-identical by construction.
//
// The law, per scene (over the REMAPPED anchors):
//   1. UTILIZATION — a sparse block (max axis span under the floor) scales
//      up uniformly around its center, bounded by the cap. Uniform is the
//      safety argument: relative geometry (and so the no-new-overlap
//      property) is preserved exactly; only the block grows.
//   2. GOLDEN RE-SEAT — the block's horizontal center goes to the true
//      center; the vertical center is clamped INTO the golden window
//      [0.382h, 0.618h] (the band classical portrait composition places
//      content around). High title blocks drop to the band's lower edge;
//      low cards rise to its upper edge; in-band blocks stay put.
//   3. 16:9 (and every landscape board) returns the placements untouched —
//      byte-identity for the pinned surface.
// Deterministic, pure, byte-identical on double-run.
// ---------------------------------------------------------------------------

/** The golden window (of board height) the content block's center must
 *  land inside on portrait/square boards. */
export const WB_GOLDEN_LO = 0.382;
export const WB_GOLDEN_HI = 0.618;
/** Utilization: below this max-axis-span fraction of the board, a block
 *  scales up (bounded by the cap) instead of floating in dead space. */
export const WB_UTIL_FLOOR = 0.45;
export const WB_UTIL_CAP = 1.35;

export function reflowPlacementsForAspect(
  placements: WhiteboardAssetPlacement[],
  width: number,
  height: number
): WhiteboardAssetPlacement[] {
  // Landscape boards keep the authored 16:9 remap — the byte-identical
  // surface. Portrait AND square boards reflow (h === w is the square
  // class the review names beside portrait).
  if (height < width || placements.length === 0) return placements;

  const xs = placements.map((p) => p.placement.x);
  const ys = placements.map((p) => p.placement.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const spanX = x1 - x0;
  const spanY = y1 - y0;

  // The utilization scale. A zero-span (single-anchor) block reads as
  // maximally sparse — it takes the cap (the single-subject utilization
  // rule; the anchor's own asset scale rides the same multiplier).
  const current = Math.max(spanX / width, spanY / height);
  const u =
    current >= WB_UTIL_FLOOR
      ? 1
      : Math.min(WB_UTIL_CAP, WB_UTIL_FLOOR / Math.max(current, Number.EPSILON));

  // The golden re-seat: x → true center; y → clamped into the band.
  const targetCy = Math.min(height * WB_GOLDEN_HI, Math.max(height * WB_GOLDEN_LO, cy));

  return placements.map((p) => ({
    ...p,
    placement: {
      ...p.placement,
      x: Math.round(cx + (p.placement.x - cx) * u + (width / 2 - cx)),
      y: Math.round(cy + (p.placement.y - cy) * u + (targetCy - cy)),
      scale: Math.round(p.placement.scale * u * 1000) / 1000,
      rotateDeg: p.placement.rotateDeg,
    },
  }));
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
  // G9 — the circulation composition's phrases (multi-word, as the compound
  // lane's law demands — the primitive table claims the single words).
  { re: /\b(circulatory system|blood (?:flow|circulates?|travels?)|through (?:your |the |a )heart|to the lungs|heart and lungs|lungs and back)\b/i, compoundId: "heart-circulation" },
  // S-PAK-5 — the transport-infrastructure system's phrases (the C2
  // reference composition's narration lane).
  { re: /\b(transport (?:system|network|project)|infrastructure (?:project|plan)|railway (?:system|line|project)|delivery (?:network|system)|from the depot|across the network)\b/i, compoundId: "transport-infrastructure-system" },
];

// G14c/G15c — the composition slot: parts spread around it at the scale the
// placement carries (the specs' offsets multiply). 1.0 was the audit's
// "heart shrunken to a thumbnail, ~120px" — the composition IS the
// scene's content and must read at content size (2.2 puts the heart
// protagonist near the RICH_PRIMARY's visual weight).
const RICH_COMPOUND: Placement = { x: 960, y: 500, scale: 2.2, rotateDeg: 0 };
// G16/G17 — the keyword chip's seat: centered under the primary's mass
// (the chip's own width centers it — the scaffold computes x per chip).
// G17 — the chip LEADS the scene (order 0, before the primary): the audit
// round-11 finding was captions "written too late relative to the scene's
// content" — the genre writes the keyword as the concept is SPOKEN, then
// draws the picture under it. Font 64 at scale 1.3 rides the audit's
// "~1.5× so it's legible at 1080p".
const RICH_KEYWORD_Y = 745;
const RICH_KEYWORD_SCALE = 1.3;
const RICH_KEYWORD_FONT = 64;
// G17 — the compound scene's chip seat: bottom-center, under the
// composition (the audit wanted the caption on the system scene too).
const RICH_COMPOUND_KEYWORD_Y = 930;
const RICH_COMPOUND_KEYWORD_SCALE = 1.2;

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
  /** G9 — the pick's rule refuses a count-lane twin (anatomy). */
  noTwin?: boolean;
}

function resolvePick(narration: string, position: number, exclude?: ReadonlySet<string>): ResolvedPick {
  for (const { re, assetId, noTwin } of KEYWORD_PICKS) {
    if (re.test(narration) && !exclude?.has(assetId)) return { assetId, rule: re, ...(noTwin ? { noTwin } : {}) };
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

/** WB-P1 §5.1 — the ensemble cast count. The narration's own count cue
 *  (sentence-scoped to the ENSEMBLE evidence — the same sentence-scoping
 *  arithmetic the count lane pins) sizes the cast: the "two" words cast
 *  two, "three" casts three, no cue rides the rule's natural cast. The
 *  pack's casts cap at three poses — a bigger crowd rides the full cast
 *  (a representative group is the faceless-minimal register's honest
 *  ceiling; boarding nine figures to match "hundreds of users" would be
 *  dishonest in the other direction). One-figure casts (the composed
 *  family asset) ride their own count regardless. */
export function WB_ENSEMBLE_CAST_COUNT(narration: string, evidenceIndex: number, natural: number): number {
  if (natural <= 1) return natural;
  const sentence = sentenceContaining(narration, evidenceIndex);
  if (!sentence) return natural;
  if (/\bthree\b/i.test(sentence)) return Math.min(3, natural);
  if (MULTI_PICK_CUE_RE.test(sentence)) return Math.min(2, natural);
  return natural;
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
 * G2 (the Real Hand Visual Gate, 2026-12-08) — the scaffolded project's
 * DEFAULT hand scale, re-calibrated by the WB-SPRINT-01B WP3 evidence
 * sweep (docs/wb-sprint-01b/HAND-SCALE-EVIDENCE.md — the WB-03B §7
 * Chromium arithmetic on the registered-ink house fixture, 12
 * draw-midpoint probes per candidate scale). The G2 history: the 0.85
 * experiment (round 8's audit) proved SMALLER reads as a speck with a
 * glitch arm; the gate measured 1.0 under the readability wall on every
 * pose (~131 px painted extent, ~12% of frame height) and calibrated 1.8.
 * The WP3 sweep then re-measured the integrated WB-03B-R photographic
 * hand per scale: at 1.8 the completed-artwork occlusion P95 hits 12.61%
 * — above the §7 proposal's 10% — while the blind 0.65 flip collapses
 * the whole-hand bbox to a 154px median (the G2 "speck" failure mode,
 * outside the 250-300px genre norm). 1.5 is the evidence point:
 * footprint 5.9% (gate 22%), occlusion P95 10.0%, max occlusion outside
 * the approved passes 10.0% (gate 20%), tip error P95 2.00px
 * (scale-blind anchoring), whole-hand bbox median 295px — inside the
 * genre norm, the VLM's genre-canonical verdict ("standard professional
 * scribe hand"; 1.8 reads oversized, 1.4 loses the scribe presence).
 * Every other law is untouched: the screen-space size law (G15) still
 * cancels the camera zoom, authored `hand.scale` still wins per project,
 * profiles still overwrite on apply, and the frozen W1 fixtures
 * hardcode their own hand config (the baselines do not move).
 */
export const WB_HAND_SCALE_DEFAULT = 1.5;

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
  /** WB-P1 — the CLOCK-FIT law (opt-in, the additive law keeps legacy
   *  callers byte-identical): when the library geometry is provided, each
   *  scene's clock is authored to fit its OWN ink at natural draw speed
   *  (the fill law's f lands at 1, the schedule completes, the cut never
   *  truncates a mid-draw stroke). The narrative lanes board ~20 extra
   *  strokes a narration-sized clock cannot carry — the delivered frames
   *  proved the cast half-drawn at the cut. The estimator is the
   *  scheduler's OWN cost model (one implementation). */
  fitSceneClockToInk?: boolean;
  /** A-contract — the density-aware READABLE HOLD (opt-in; default off =
   *  byte-identical scaffolds): a scene whose ink is dense (≥6 drawable
   *  work items) gets a closing hold that grows with its work (the pause
   *  the viewer needs to read the finished board before the cut). The hold
   *  is WRITTEN into the scene (`holdMs` — a recorded authored stage,
   *  never a silent behavior) and the fitted clock grows by the SAME
   *  amount, so the strokes keep their floor pace — the hold is real tail
   *  time, not stolen draw time. */
  readabilityHold?: boolean;
  /** WB-P1 — the library geometry for the clock-fit estimator (the
   *  scaffold route passes buildGeometry(loadLibrary(...).extracted)). */
  geometry?: Map<string, AssetGeometry>;
  /** P6 — the library's asset viewBoxes (the scaffold route passes
   *  loadLibrary(...).libraryIndex.viewBoxByAsset). The chip-seat law
   *  measures the scene's icon boxes against the written caption so the
   *  chip never collides with the art; absent (legacy callers) → the
   *  legacy fixed slot, byte-identical. */
  viewBoxByAsset?: ReadonlyMap<string, { w: number; h: number }>;
  /** WB-01 — the EXPLICIT production intent for this creation (spec §5.2
   *  + §5.5): ABSENT (the default for every existing caller) builds the
   *  byte-identical legacy scaffold — no quality profile, no choreography
   *  stamps. "professional" activates the EXPERIMENTAL professional
   *  creation policy: the premium quality profile is stamped at CREATION
   *  (never inferred at render), every scene carries an EXPLICIT
   *  strokeChoreography: true, and the project records its intent so the
   *  resolver, the receipts and the admission all read the same contract.
   *  The renderer never repairs a missing creation setting — the creation
   *  contract owns it (spec §7.3). "draft"/"legacy" stamp the intent only
   *  (an explicit non-professional choice records itself too). */
  productionIntent?: WhiteboardProductionIntent;
  /** Optional source-directed preparation: all scenes must have an admitted
   * hero and measured library geometry. No positional fallback icons. */
  sourceVisuals?: ReadonlyMap<number, {assetId:string}>;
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

  // WB-P1 — the clock-fit seam (opt-in): the scene clock is authored to
  // fit its OWN ink at natural draw speed — the estimator rides the
  // scheduler's EXACT cost model, so the fill law's factor lands at 1 and
  // the schedule completes at the window's right edge (the cut never
  // truncates a mid-draw stroke). Without the opt-in the narration
  // estimate rides at render time — byte-identical for legacy callers.
  const fitClock = input.fitSceneClockToInk === true && input.geometry !== undefined;
  const fittedGeometry = fitClock ? input.geometry : undefined;
  const fittedClockMs = (placements: WhiteboardAssetPlacement[], narration: string): number | undefined => {
    if (!fittedGeometry) return undefined;
    const draft = { placements, animations: [] } as unknown as WhiteboardScene;
    return Math.max(estimateNarrationMs(narration), estimateSceneInkWindowMs(draft, fittedGeometry));
  };
  // A-contract — the readable-hold seam: the density gauge rides the
  // scheduler's OWN work collection (one implementation), the hold is
  // bounded [450, 1800]ms over the house default, and sparse scenes stay
  // byte-identical. Returns undefined when the option is off or the scene
  // is sparse — the additive-absent law at the scaffold seam.
  const readableHoldFor = (
    placements: WhiteboardAssetPlacement[]
  ): { extraMs: number; holdMs: number } | undefined => {
    if (input.readabilityHold !== true || !fittedGeometry) return undefined;
    const draft = { placements, animations: [] } as unknown as WhiteboardScene;
    const work = sceneWorkCount(draft, fittedGeometry);
    if (work < 6) return undefined;
    const extraMs = Math.min(1800, Math.max(450, Math.round(450 + work * 45)));
    return { extraMs, holdMs: HOLD_END_MS + extraMs };
  };

  // G9 — the topic anchor: the FIRST rule hit on the topic string. A video
  // titled "How Your Heart Works" must DRAW a heart on its opening and
  // closing boards even when the narration's own words never say it (the
  // round-7 audit's headline defect: the subject never appeared). Null
  // when the topic names no concept — the narration pick stands (additive).
  const topicPick = KEYWORD_PICKS.find(({ re }) => re.test(input.topic))?.assetId ?? null;

  // P6 — the chip-seat law's measured boxes: every placed icon's drawn box
  // (placement × asset viewBox), attach riders excluded (they hang ON a
  // host). Empty when the caller passed no viewBoxes — the legacy fixed
  // slots stand, byte-identical.
  const viewBoxOf = (id: string): { w: number; h: number } | null => {
    const vb = input.viewBoxByAsset?.get(id);
    return vb && vb.w > 0 && vb.h > 0 ? { w: vb.w, h: vb.h } : null;
  };
  const iconBoxesFor = (placements: WhiteboardAssetPlacement[]): { x: number; y: number; w: number; h: number }[] => {
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    for (const pl of placements) {
      if (pl.attach) continue;
      const vb = viewBoxOf(pl.assetId);
      if (!vb) continue;
      const sc = pl.placement.scale;
      boxes.push({ x: pl.placement.x, y: pl.placement.y, w: vb.w * sc, h: vb.h * sc });
    }
    return boxes;
  };

  // P6 — the chip seat: below the icon union when the board has room,
  // above it otherwise, the legacy slot only when nothing is measurable.
  // The caption centers on the union's mass so the written keyword reads
  // as the scene's label, not a stray line.
  const seatKeywordChip = (
    chip: WhiteboardAsset,
    boxes: { x: number; y: number; w: number; h: number }[],
    legacy: Placement
  ): Placement => {
    // The chip's drawn size follows the remap law (scale × the WIDTH ratio),
    // so the measured seat computes in the SAME scene space as the boxes.
    const scale = RICH_KEYWORD_SCALE * (width / 1920);
    const cw = chip.viewBox.w * scale;
    const ch = chip.viewBox.h * scale;
    const PAD = 36;
    if (boxes.length === 0) return remap(legacy);
    const bottom = Math.max(...boxes.map((b) => b.y + b.h));
    const top = Math.min(...boxes.map((b) => b.y));
    const massX = boxes.reduce((a, b) => a + b.x + b.w / 2, 0) / boxes.length;
    const clampX = (cx: number): number =>
      Math.round(Math.min(width - 64 - cw, Math.max(64, cx - cw / 2)));
    const belowY = Math.round(bottom + PAD);
    if (belowY + ch <= height - 72) return { x: clampX(massX), y: belowY, scale, rotateDeg: 0 };
    const aboveY = Math.round(top - PAD - ch);
    if (aboveY >= 96) return { x: clampX(massX), y: aboveY, scale, rotateDeg: 0 };
    return remap(legacy);
  };

  // S137 — resolve the generated cards (rich path) vs the built-ins (legacy).
  const genTitleId =
    (input.generatedAssets ?? []).find((a) => a.id.startsWith(WB_GENERATED_TITLE_PREFIX))?.id ?? null;
  const genCloseId =
    (input.generatedAssets ?? []).find((a) => a.id.startsWith(WB_GENERATED_CLOSE_PREFIX))?.id ?? null;
  // The anti-repeat carry: the previous scene's primary pick (rich path) —
  // a primitive assetId OR a compound id (with its parts riding the carry).
  let prevPrimary = "";
  let prevCompound: WhiteboardCompoundSpec | null = null;
  // G12 — the previous rich scene's placements, for the board-policy carry
  // list (narrowed to what the NEXT scene does not re-place — the
  // validator's carried-and-re-placed law).
  let prevRichPlacements: WhiteboardAssetPlacement[] = [];
  // P6 — the whole-video anti-repeat: every primary the video has already
  // boarded joins the exclusion set. The one-scene-deep carry let the SAME
  // briefcase return two scenes later (the acceptance render's closer
  // re-boarded the opener's suitcase-travel). The G9 topic anchor stays
  // senior — earned repetition (the narration names the subject) still rides.
  const usedPrimaries = new Set<string>();

  const scenes: WhiteboardScene[] = input.scenes.map((s, i) => {
    const isFirst = i === 0;
    const isLast = i === input.scenes.length - 1 && input.scenes.length > 1;
    const placements: WhiteboardAssetPlacement[] = [];

    // A source-directed scene is compiled through the existing hero seat,
    // camera and clock-fit laws, not a second renderer. The authenticated
    // coordinator admitted the exact source-derived asset to the library.
    if (input.sourceVisuals) {
      const selected = input.sourceVisuals.get(s.index);
      const box = selected ? viewBoxOf(selected.assetId) : null;
      if (!selected || !box || !fittedGeometry?.has(selected.assetId)) {
        throw new Error(`Whiteboard scene ${s.index}: source-directed visual is missing from the admitted library.`);
      }
      const plan = planHeroComposition({canvasW:width,canvasH:height,assetW:box.w,assetH:box.h});
      placements.push({assetId:selected.assetId,placement:plan.subject,order:0});
      const clock = fittedClockMs(placements,s.narration);
      const hold = readableHoldFor(placements);
      return {
        id:`scene-${s.index}`,narration:s.narration,background:"#ffffff",
        placements,animations:[],camera:[],
        ...(clock!==undefined ? {durationMs:Math.round(clock+(hold?.extraMs??0))}:{}),
        ...(hold?{holdMs:hold.holdMs}:{}),
      };
    }

    // A complete teaching diagram takes the whole subject seat. Do not
    // shrink it into a 120-unit icon slot or add unrelated support icons.
    const subject = windSubject(s.title + " " + s.narration);
    const diagram = input.generatedAssets?.find(a => a.id.startsWith(FLOW_PREFIX) && a.id.endsWith("-"+s.index));
    if ((diagram || subject) && (input.scenes.length === 1 || (!isFirst && !isLast))) {
      const assetId = diagram?.id ?? ("wind-" + subject);
      const box = diagram?.viewBox ?? windDiagram(subject === "rotor" ? "wind" : "delivery").customViewBox;
      const chip = input.generatedAssets?.find(a => a.id.startsWith(WB_KW_PREFIX) && a.id.endsWith("-"+s.index));
      const plan = planHeroComposition({canvasW:width,canvasH:height,assetW:box.w,assetH:box.h,
        ...(chip ? {caption:chip.viewBox} : {})});
      placements.push({assetId,placement:plan.subject,order:0});
      if (chip && plan.caption) placements.push({assetId:chip.id,placement:{...plan.caption,rotateDeg:0},order:1});
      prevPrimary=assetId;
      prevCompound=null;
      prevRichPlacements=placements;
      usedPrimaries.add(assetId);
      const clock=fittedClockMs(placements,s.narration);
      const hold=readableHoldFor(placements);
      const scene: WhiteboardScene = {
        id: "scene-" + s.index, narration: s.narration, background: "#ffffff",
        placements, animations: [], camera: [],
        ...(clock !== undefined ? { durationMs: Math.round(clock + (hold?.extraMs ?? 0)) } : {}),
        ...(hold ? { holdMs: hold.holdMs } : {}),
      };
      // A narrated beat can finish well before the per-path ink estimate for
      // handwritten labels. Preserve speech and reading time without adding
      // a second long hold. Only shorten when every scheduled mark still fits.
      if (diagram && fittedGeometry && scene.durationMs) {
        const tags = new Map(input.generatedAssets?.map(a => [a.id, a.tags]));
        const schedule = (ms: number) => beatSceneEvents(scene, ms, fittedGeometry, tags);
        const events = schedule(scene.durationMs);
        const end = (marks: typeof events) => marks.reduce((t, e) => Math.max(t, e.startMs + e.durationMs), 0);
        const target = Math.ceil(Math.max(estimateNarrationMs(s.narration), end(events) + (scene.holdMs ?? HOLD_END_MS)));
        if (events.length && target < scene.durationMs) {
          const shorter = schedule(target);
          if (shorter.length === events.length && end(shorter) <= target) scene.durationMs = target;
        }
      }
      return scene;
    }

    if (genTitleId !== null) {
      // ---- S137 rich path: the topic's own cards, a LARGE primary and a
      // supporting concept per scene, one paper, a continuous board (G12).
      // The anti-repeat exclusion keeps the previous scene's primary off
      // this board (the bar-chart×3/rocket×3 repetition the receipt
      // caught) — except where the narration itself names the subject
      // (the G9 anchor: earned repetition is not noise).
      const richText = `${s.title} ${s.narration}`;
      // G16 — this scene's keyword chip (absent when the caller passed no
      // chips — additive; the no-chip scaffold is byte-identical).
      const chip =
        (input.generatedAssets ?? []).find(
          (a) => a.id.startsWith(WB_KW_PREFIX) && a.id.endsWith(`-${s.index}`)
        ) ?? null;
      const compoundSpec = pickCompoundForScene(richText, prevPrimary);
      const carryBase = carryExclude(prevPrimary, prevCompound);
      const carry =
        carryBase && carryBase.size > 0
          ? new Set([...carryBase, ...usedPrimaries])
          : usedPrimaries.size > 0
            ? new Set<string>(usedPrimaries)
            : undefined;
      const resolved = resolvePick(richText, i, carry);
      // G9 — the topic anchor rides the opener, the closer, and ANY scene
      // whose narration NAMES the subject: a "How Your Heart Works" video
      // draws a heart on the boards that talk about the heart, even when
      // the anti-repeat carry just drew one (the narration's own word is
      // the authority — the carry exists to stop UNEARNED repetition of
      // generic icons, not to mute the video's subject). The closer echoes
      // the subject unless the previous scene just drew it.
      const topicRule =
        topicPick !== null
          ? KEYWORD_PICKS.find((k) => k.assetId === topicPick && k.re.test(richText)) ?? null
          : null;
      const anchored =
        topicPick !== null && (topicRule !== null || isFirst || (isLast && !carry?.has(topicPick)))
          ? topicPick
          : null;
      const primary = anchored ?? resolved.assetId;
      // The count lane judges the pick that ACTUALLY boarded: the anchor's
      // own rule when it fired (the anchor rides narration evidence too —
      // "the cost of two tickets" twins the topic's coin), else the
      // resolved pick's. The opener/closer anchor (no narration evidence)
      // carries no rule — those branches board before the count lane and
      // never twin, exactly as before.
      const activeRule = anchored !== null ? topicRule?.re ?? null : resolved.rule;
      const activeNoTwin = anchored !== null ? topicRule?.noTwin === true : resolved.noTwin === true;
      const support = supportForScene(richText, i, new Set([primary, ...(carry ?? [])]));
      // WB-P1 — the director's decisions for this scene (pure, ordered
      // before the branch chain so every lane can defer to them).
      const ensembleDec = chooseSceneEnsemble(richText);
      const counterDec = chooseSceneCounter(richText);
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
        // G17 — the compound scene carries its keyword chip too, seated
        // bottom-center under the composition, WRITTEN FIRST (the parts'
        // base order shifts up one).
        rodeCompound = compoundSpec;
        placements.push(...expandCompound(compoundSpec, remap(RICH_COMPOUND), chip !== null ? 1 : 0, compoundSpec.id));
        // G17/P6 — the chip still leads (order 0) but its seat is MEASURED
        // against the composition's real drawn union, not a fixed row: the
        // caption seats below the parts (above when the board is full),
        // bottom-center under the composition's mass.
        if (chip !== null) {
          const boxes = iconBoxesFor(placements);
          placements.push({
            assetId: chip.id,
            placement: seatKeywordChip(chip, boxes, {
              x: 960 - (chip.viewBox.w * RICH_COMPOUND_KEYWORD_SCALE) / 2,
              y: RICH_COMPOUND_KEYWORD_Y,
              scale: RICH_COMPOUND_KEYWORD_SCALE,
              rotateDeg: 0,
            }),
            order: 0,
          });
        }
      } else if (ensembleDec !== null || counterDec !== null) {
        // ------------------------------------------------------------------
        // WB-P1 — the two NARRATIVE lanes (§5.1 ensemble, §5.3 counter).
        //
        // Both lanes share the count lane's shape: the lane's content IS
        // the scene's second mass, so the support pick steps aside; the
        // chip leads when present (the G17 law); the primary (or the
        // counter itself) rides the RICH_PRIMARY slot. The count lane
        // (below) defers to both — a people-count sizes the CAST, a data
        // numeral rides the COUNTER; neither may twin the primary.
        // ------------------------------------------------------------------
        const chipBase = chip !== null ? 1 : 0;
        if (counterDec !== null) {
          // §5.3 — the HONEST data counter: the blank display (never the
          // digit-baked "24" asset — the battery pins that law), with the
          // narration's OWN numeral drawn as hand-digit placements
          // attached to the display's interior center. No numeral in the
          // evidence sentence → the empty readout (honest absence, never
          // a made-up reading).
          placements.push({
            assetId: "counter-display-blank",
            placement: remap(RICH_PRIMARY),
            order: chipBase,
          });
          if (counterDec.digits !== null) {
            const digitScale =
              Math.round(RICH_PRIMARY.scale * WB_DIGIT_SCALE_RATIO * 1000) / 1000;
            const dy = -Math.round((WB_DIGIT_ASSET_H / 2) * digitScale);
            const chars = counterDec.digits.split("");
            chars.forEach((ch, di) => {
              const digitId = `wb-digit-${ch}`;
              const dx = Math.round(
                (di - (chars.length - 1) / 2) * WB_DIGIT_STRIDE * digitScale
              );
              const digitPl: WhiteboardAssetPlacement = {
                assetId: digitId,
                placement: { x: 0, y: 0, scale: digitScale, rotateDeg: 0 },
                order: chipBase + 1 + di,
                attach: { to: "counter-display-blank", dx, dy },
              };
              // A repeated numeral ("77") needs the derived instance id —
              // the placement-identity law (distinct keys per instance).
              const pid = derivePlacementId({ placements }, digitId);
              if (pid !== undefined) digitPl.placementId = pid;
              placements.push(digitPl);
            });
          }
        } else if (ensembleDec !== null) {
          // §5.1 — the audience ENSEMBLE: distinct poses from the
          // character pack, seated as an ADJACENT row spreading inward
          // from the scene's support side. The narration's own count cue
          // (sentence-scoped to the ensemble evidence, the count lane's
          // arithmetic) sizes the cast; no cue rides the rule's natural
          // cast. A cast of the same pose stamped three times is not a
          // group — the rules already cast distinct poses.
          const seats = i % 2 === 1 ? RICH_ENSEMBLE_LEFT : RICH_ENSEMBLE_RIGHT;
          const castCount = WB_ENSEMBLE_CAST_COUNT(
            richText,
            ensembleDec.evidenceIndex,
            ensembleDec.figures.length
          );
          placements.push({ assetId: primary, placement: remap(RICH_PRIMARY), order: chipBase });
          ensembleDec.figures.slice(0, castCount).forEach((figureId, fi) => {
            placements.push({
              assetId: figureId,
              placement: remap(seats[fi]),
              order: chipBase + 1 + fi,
            });
          });
        }
        // P6 — the ensemble/counter chip seats MEASURED (order 0 still
        // leads): below the cast/display union, above when the board is full.
        if (chip !== null) {
          const boxes = iconBoxesFor(placements);
          placements.push({
            assetId: chip.id,
            placement: seatKeywordChip(chip, boxes, {
              x:
                RICH_PRIMARY.x +
                (120 * RICH_PRIMARY.scale) / 2 -
                (chip.viewBox.w * RICH_KEYWORD_SCALE) / 2,
              y: RICH_KEYWORD_Y,
              scale: RICH_KEYWORD_SCALE,
              rotateDeg: 0,
            }),
            order: 0,
          });
        }
      } else if (
        ensembleDec === null &&
        counterDec === null &&
        activeRule !== null && activeNoTwin !== true && multiPickCue(richText, activeRule)
      ) {
        // ---- Phase B slice 2, the count lane: the narration NUMBERS this
        // concept — board it twice under explicit placement ids (both named;
        // derivePlacementId mints the pair's second key off the first), the
        // twin rides the ADJACENT seat (G11 — a pair, not two corners), and
        // the support pick steps aside (the count is the scene's second
        // concept). G9: anatomy rules refuse the twin (noTwin) — "four
        // hollow chambers" is one heart, not two.
        placements.push({
          assetId: primary,
          placementId: primary,
          placement: remap(RICH_PRIMARY),
          order: 0,
        });
        placements.push({
          assetId: primary,
          placementId: derivePlacementId({ placements }, primary) ?? primary,
          placement: remap(RICH_TWIN),
          order: 1,
        });
      } else {
        // G17 — the chip LEADS: order 0 (written as the concept is spoken),
        // then the primary, support, accent. P6 — the seat is MEASURED, not
        // slotted: the icons push first, the caption seats below their real
        // drawn union (above when the board has no room below) — the clock's
        // circle never crosses the written keyword again.
        placements.push({ assetId: primary, placement: remap(RICH_PRIMARY), order: chip !== null ? 1 : 0 });
        const supportSeat = i % 2 === 1 ? RICH_SUPPORT_LEFT : RICH_SUPPORT_RIGHT;
        placements.push({
          assetId: support,
          placement: remap(supportSeat),
          order: chip !== null ? 2 : 1,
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
            order: chip !== null ? 3 : 2,
          });
        }
        if (chip !== null) {
          const boxes = iconBoxesFor(placements);
          placements.push({
            assetId: chip.id,
            placement: seatKeywordChip(chip, boxes, {
              x:
                RICH_PRIMARY.x +
                (120 * RICH_PRIMARY.scale) / 2 -
                (chip.viewBox.w * RICH_KEYWORD_SCALE) / 2,
              y: RICH_KEYWORD_Y,
              scale: RICH_KEYWORD_SCALE,
              rotateDeg: 0,
            }),
            order: 0,
          });
        }
      }
      prevPrimary = rodeCompound ? rodeCompound.id : primary;
      prevCompound = rodeCompound;
      usedPrimaries.add(prevPrimary);
      // WB-P1 §5.2 — the mark lane: the feeling mark hangs AT the cast (the
      // WB-P2-F ATTACH law — marks never float). It fires ONLY when this
      // scene boarded a figure: a mark with nobody to feel it is
      // decoration, not direction. The mark draws RIGHT AFTER the figure
      // it hangs on (the feeling lands with its speaker; the hand then
      // moves on to the rest of the cast — the settle frame never parks
      // the hand ON the mark). The semantic choice and its evidence ride
      // the director's decision records (the scaffold route attaches
      // them — one writer here, re-derivable anywhere).
      const figIdx = placements.findIndex((pl) => pl.assetId.startsWith("char-"));
      if (figIdx !== -1) {
        const mark = chooseSceneMark(richText);
        if (mark !== null) {
          const firstFigure = placements[figIdx];
          const offsets = WB_MARK_ATTACH[mark.assetId] ?? { dx: 0, dy: -140 };
          const figOrder = firstFigure.order ?? figIdx;
          for (let k = figIdx + 1; k < placements.length; k++) {
            const pl = placements[k];
            if ((pl.order ?? 0) > figOrder) pl.order = (pl.order ?? 0) + 1;
          }
          placements.push({
            assetId: mark.assetId,
            placement: { x: 0, y: 0, scale: WB_MARK_SCALE, rotateDeg: 0 },
            order: figOrder + 1,
            attach: { to: placementKey(firstFigure), dx: offsets.dx, dy: offsets.dy },
          });
        }
      }
      // G12/G15b — the continuous carry, NARROWED: the scene inherits the previous
      // board's ink EXCEPT what it re-places (the validator refuses a
      // placement that is both carried and re-placed — the same ink drawn
      // twice is an ambiguity, not a recap). Re-placing the subject (the G9
      // anchor redrawing the heart) simply means the subject redraws fresh;
      // everything else accumulates. The carried ink then FADES OUT over the
      // scene's first 1.6s (G15b): the cut lands on the accumulated board
      // (the G14 carry opening frames it whole), and the old work dissolves
      // as the camera pushes into the new hero — a DELIBERATE exit, never
      // the passive edge-cropping three audit rounds read as "decapitation"
      // ("keep" held the old ink on stage while the tight rest framing
      // sliced it at the viewport's edges). Nothing left to carry → a clean
      // board (the honest spelling, not an empty carryPlacements — empty
      // means ALL).
      const rePlaced = new Set(placements.map((pl) => pl.assetId));
      const carryKeys = prevRichPlacements
        .filter((pp) => !rePlaced.has(pp.assetId))
        .map((pp) => placementKey(pp));
      const boardPolicy =
        isFirst || carryKeys.length === 0
          ? undefined
          : { mode: "continuous" as const, exit: "fade" as const, transitionMs: 1600, carryPlacements: carryKeys };
      // P1-D — the portrait/square authored reflow rides the ASSEMBLED scene
      // block (uniform, relative geometry preserved). The carry list stores
      // the REFLOWED placements so the doc and the carry never disagree.
      // 16:9 scaffolds are byte-identical (the reflow returns the input).
      const reflowed = reflowPlacementsForAspect(placements, width, height);
      // The landscape byte-identity path returns the SAME array — only
      // replace contents when the reflow produced a new one (aliasing guard).
      if (reflowed !== placements) {
        placements.length = 0;
        placements.push(...reflowed);
      }
      prevRichPlacements = placements;
      const fittedClock = fittedClockMs(placements, s.narration);
      const richHold = readableHoldFor(placements);
      return {
        id: `scene-${s.index}`,
        narration: s.narration,
        // G12 — ONE paper for the continuous rich board. The S137 alternation
        // (cream on odd scenes) reads as color-grade flicker once ink carries
        // across the cut (the round-7 audit's finding); a continuous board
        // rides one paper, the way the genre's boards do.
        background: "#ffffff",
        placements,
        animations: [], // scheduleScene's fill law owns the draw schedule
        // A-contract — the readable hold: the clock grows by the hold's own
        // extra (the strokes keep their floor pace), and the hold lands as
        // an explicit authored stage on the scene.
        ...(fittedClock !== undefined ? { durationMs: Math.round(fittedClock + (richHold?.extraMs ?? 0)) } : {}),
        ...(richHold ? { holdMs: richHold.holdMs } : {}),
        ...(boardPolicy ? { board: boardPolicy } : {}),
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

    // P1-D — the legacy path rides the same reflow seam (one law, both
    // planners). 16:9 stays byte-identical by construction.
    const legacyReflowed = reflowPlacementsForAspect(placements, width, height);
    if (legacyReflowed !== placements) {
      placements.length = 0;
      placements.push(...legacyReflowed);
    }
    const legacyFittedClock = fittedClockMs(placements, s.narration);
    const legacyHold = readableHoldFor(placements);

    return {
      id: `scene-${s.index}`,
      narration: s.narration,
      background: "#ffffff",
      placements,
      animations: [], // scheduleScene's fill law owns the draw schedule
      // A-contract — the readable hold rides the legacy path identically
      // (one law, both planner shapes).
      ...(legacyFittedClock !== undefined ? { durationMs: Math.round(legacyFittedClock + (legacyHold?.extraMs ?? 0)) } : {}),
      ...(legacyHold ? { holdMs: legacyHold.holdMs } : {}),
      // G6 — cameraless here too (the legacy path's placeholder key had the
      // same director-suppressing effect; see the rich branch's note).
      camera: [],
    };
  });

  // WB-01 — THE CREATION CONTRACT (spec §7.3): the native creation
  // boundary establishes the EXPLICIT production configuration before the
  // artistic recipe rides. ABSENT intent → the project object below is
  // byte-identical to the pre-WB-01 scaffold (the additive law). The
  // EXPERIMENTAL professional policy (spec §5.5 — an explicit caller
  // request, never a global default) stamps:
  //   qualityProfile "whiteboard-premium-v1" — the execution tier is a
  //     CREATION DECISION recorded in the stored project, never inferred
  //     downstream (spec §5.2);
  //   strokeChoreography: true per scene — explicit, not absent-implicit
  //     (spec §5.4: "resolve explicitly at creation");
  //   productionIntent "professional" — the stamp the resolver, the
  //     validator's professional pairing and the receipts read.
  // applyWhiteboardProfile LAST preserves these stamps untouched (it only
  // writes the artistic recipe fields — hand/sfx/paper/board/accent — and
  // its scene spreads carry the choreography flags through; the profiles
  // battery pins the non-erasure).
  const production: Pick<WhiteboardProject, "productionIntent" | "qualityProfile"> & {
    scenes: WhiteboardScene[];
  } = { scenes };
  const professional = input.productionIntent === "professional";
  if (input.productionIntent !== undefined) {
    production.productionIntent = input.productionIntent;
  }
  if (professional) {
    production.qualityProfile = "whiteboard-premium-v1";
    production.scenes = scenes.map((s) => ({
      ...s,
      ...(s.strokeChoreography === undefined ? { strokeChoreography: true } : {}),
    }));
  }

  return applyWhiteboardProfile(
    {
      title: input.topic ? `Whiteboard — ${input.topic}`.slice(0, 120) : "Whiteboard",
      width,
      height,
      fps,
      // G13→G14a→G2 — the scaffold's hand scale rides WB_HAND_SCALE_DEFAULT
      // (1.8 — the Real Hand Visual Gate's measured readability default;
      // see the const's receipt above). History: the 0.85 experiment read
      // as "a tiny speck … the arm reads as a glitch artifact" and was
      // reverted to 1.0; the gate's rendered pixel evidence then measured
      // 1.0 itself under the readability wall even with the G2 art, and
      // 1.8 is the calibrated raise. A chosen profile's own hand recipe
      // still wins (applyWhiteboardProfile overwrites on apply), and an
      // authored project's hand.scale always rides its own value.
      // G3 — the scaffold's STYLE is "photo": the traced photoreal hand
      // family (photo-hand-art.ts). The owner directive is explicit — the
      // explainer reads with the scribe-genre's photo-real human hand, the
      // one VideoScribe/Doodly composites. The vector families (marker /
      // pencil / chalk) remain fully available via profiles, the studio
      // picker and authored projects; every gate-calibrated law (scale,
      // poses, tip anchor) rides unchanged.
      hand: { style: "photo", scale: WB_HAND_SCALE_DEFAULT },
      ...(input.productionIntent !== undefined
        ? { qualityProfile: production.qualityProfile, productionIntent: production.productionIntent }
        : {}),
      scenes: production.scenes,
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
  /** WB-PLAYBOOKS Phase One — the OPTIONAL playbook/provenance block
   *  (playbooks/provenance.ts). Absent = a legacy project; every doc
   *  without meta parses and serializes byte-identically to its
   *  pre-playbook shape (the additive law). Bookkeeping only — the
   *  engine, scheduler and renderer never read it. */
  meta?: WhiteboardDocMeta;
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
  // WB-PLAYBOOKS Phase One — the OPTIONAL meta block (tolerant: a junk
  // meta is dropped at parse; bookkeeping must never make a readable
  // project unreadable).
  const meta = rec.meta !== undefined ? parseWhiteboardDocMeta(rec.meta) : undefined;
  return {
    rev,
    project: rec.project as WhiteboardProject,
    ...(meta ? { meta } : {}),
  };
}

/** Serialize doc + rev for storage (stable key order the house writes).
 *  Meta rides only when present — docs without it stay byte-identical
 *  to the pre-playbook envelope. */
export function serializeWhiteboardDoc(doc: WhiteboardDoc): string {
  return JSON.stringify({
    rev: doc.rev,
    project: doc.project,
    ...(doc.meta ? { meta: doc.meta } : {}),
  });
}
