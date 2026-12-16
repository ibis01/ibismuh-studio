// W2 — the Whiteboard semantic beat compiler (the reconciliation §9 W2).
//
// The fill law (timing.ts scheduleScene) schedules every drawable in
// PLACEMENT order across the narration window — nothing knows WHAT the
// narrator is saying while a stroke lands. This module is the semantic
// layer the reconciliation ordered: the narration is split into sentences,
// each sentence is classified (setup / subject / action / support /
// emphasis) from cue rules, the scene's placements are matched to the
// sentence that introduces them, and the match compiles into plain
// `AnimationEvent[]` — the doc's existing rows, ZERO grammar growth.
//
// Laws this module keeps:
//   - COMPILE-ONLY (decision §10.1): beats are a planning artifact. They
//     never ride the doc, never reach the validator, never grow the S87
//     grammar — they exist long enough to become events and die.
//   - THE PRECEDENCE LAW (timing.ts:57-58): explicit events are SENIOR.
//     Compiled work only fills what the author's events have not claimed,
//     with the exact claimed-key grammar the fill law uses.
//   - ORDER IS SENIOR TO MATCHING: a placement is never scheduled before
//     an earlier-ordered placement. The author's/planner's `order` field
//     is semantic intent; the beat layer aligns TIMING to the narration
//     within that constraint (monotonic assignment), it does not overrule.
//   - EVERY BEAT HAS AN ACTION: a placement joins a beat only when it
//     carries unclaimed drawable work; a beat with no work never exists.
//   - THE FILL LAW IS THE FALLBACK: no usable beat plan → the caller gets
//     scheduleScene's output byte-for-byte. A beat plan that degenerates
//     (no matches, no drawables, no sentences) never renders differently
//     from today.
//   - PURE AND DETERMINISTIC: same scene + duration + tags + geometry →
//     the same events, byte-for-byte (the S64 law extends here). No clock,
//     no randomness, no fs.
//
// The timing envelope reuses the house constants (LEAD_IN_MS, HOLD_END_MS,
// PATH_GAP_MS, the stroke clamps, the text char model) — ONE scheduler's
// arithmetic, two entry shapes (design §1's law: never a second
// implementation of the schedule math).
import {
  HOLD_END_MS,
  LEAD_IN_MS,
  MAX_PATH_MS,
  MIN_PATH_MS,
  MS_PER_CHAR,
  PATH_CONTOUR_GAP_MS,
  PATH_GAP_MS,
  TEXT_CHARS_BY_ID,
  TEXT_IDS_BY_ASSET,
  WB03B_PRESENTATION_HOLD_MS,
  anchorEnvelope,
  boundTextLeadIn,
  eventClaimKey,
  sceneHoldMs,
  scheduleScene,
  tracedSplitForScene,
  type AssetGeometry,
  type WordAnchors,
} from "./timing";
import { WB_TRACED_FADE_MS } from "./trace-budget";
// Slice A — the primitives live in the kernel; the re-export above serves
// consumers, this import serves THIS module's own internal uses.
import {
  splitSentences,
  words,
  classifySentence,
  EMPHASIS_RE,
  SETUP_RE,
  SUBJECT_RE,
  ACTION_RE,
  type BeatPurpose,
} from "../render-kernel/text";
import { totalLength } from "./svg";
import { placementKey } from "./storyboard";
import type { AnimationEvent, WhiteboardAssetPlacement, WhiteboardScene } from "./storyboard";
// The quality-law layer (spec step 5) — type-only import (no runtime cycle).
import type { WhiteboardQualityLaws } from "./quality-profile";
// WB-03B-S — the CAPACITY-AWARE SEMANTIC SCHEDULER (the planning-stage
// extension of THIS compiler: the §3 per-guide capacity estimate, the §4
// ordered timing negotiation, the §5 frame observability classes and the
// §6 typed feasibility contract). ONE LUT (the §5 law's own), ONE clock —
// this module only widens the window arithmetic it already owns; schedules
// without the capacityAwareScheduling law compile byte-for-byte below.
import {
  auditSchedule,
  estimateGuideCapacity,
  negotiateWindow,
  requiredClockMs as requiredClockFromDemand,
  type CapacityItem,
  type NegotiationStep,
  type ScheduleFeasibilityReport,
  type SchedulingConflict,
} from "./schedule-capacity";
import { strokeVelocityRoleOf, type StrokeVelocityRole } from "./timing";


// ---------------------------------------------------------------------------
// The beat — the planning artifact (never persisted; compiles to events)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sentence segmentation + classification — Slice A moved these to the NEUTRAL
// kernel (render-kernel/text.ts): graphics, characters, advertisement and
// podcast were importing them FROM this whiteboard module. This module
// re-exports the exact same functions (byte-identical behavior — one source,
// the kernel) so every whiteboard-internal consumer and pin is untouched.
// ---------------------------------------------------------------------------

export {
  splitSentences,
  words,
  classifySentence,
  EMPHASIS_RE,
  SETUP_RE,
  SUBJECT_RE,
  ACTION_RE,
} from "../render-kernel/text";
export type { BeatPurpose } from "../render-kernel/text";

/** One semantic beat: a narration sentence, the window it owns inside the
 *  scene's clock, and the placements the narrator introduces during it.
 *  `assetIds` are in placement order (the order-monotonic law). */
export interface WhiteboardBeat {
  /** Stable id: `beat-<sentence index + 1>` — cited by the pins. */
  id: string;
  purpose: BeatPurpose;
  /** 0-based index of the beat's sentence in splitSentences(narration). */
  sentence: number;
  /** The sentence itself (trimmed). */
  phrase: string;
  /** Placements assigned to this beat, in placement order. `assetIds` are
   *  the LIBRARY asset ids (an asset placed twice may appear twice — its
   *  geometry/text lookups ride this list); `placementKeys` are the
   *  matching PLACEMENT identities (Phase B) — same order, same length —
   *  the addressing the camera director and the beat compiler ride. */
  assetIds: string[];
  /** Phase B — the placements' identity keys, in the same order. */
  placementKeys: string[];
  /** The beat's window inside the scene clock (ms). Windows are
   *  word-proportional slices of the draw span; for any clock the
   *  estimator can produce (≥ 4 s) the last window ends at
   *  durationMs − HOLD_END_MS exactly like the fill law's draw budget. */
  startMs: number;
  endMs: number;
  /** S147 — the rhetorical lens (additive, optional; derived in planBeats).
   *  Absent on old plans; nothing render-path consumes `rhetorical` yet. */
  rhetorical?: RhetoricalPurpose;
  /** What the hand does on screen during this beat. */
  action?: BeatAction;
  /** The emphasis level — high beats may fire their mark. */
  emphasis?: BeatEmphasis;
  /** The fx-* asset that punctuates this beat: compileBeats orders its
   *  items LAST (the mark lands after the claim — the W4 law). Absent ⇒
   *  the compiled events are byte-identical to the pre-S147 order. */
  markAssetId?: string;
}

// ---------------------------------------------------------------------------
// Sentence segmentation — the one split the LLM beat normalization shares
// (llm-planner.ts imports this — one source). THE FUNCTIONS LIVE IN THE
// KERNEL (render-kernel/text.ts) and are re-exported above.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The cue rules — sentence classification + asset mention matching
// ---------------------------------------------------------------------------
// Slice A: the four structural cue regexes and the classifier moved to
// render-kernel/text.ts (re-exported above). classifyRhetorical below
// reuses the SAME cue family — the kernel exports the regexes for it.

// ---------------------------------------------------------------------------
// S147 — the rhetorical layer (the 2026-11-16 layer-upgrade directive's §2):
// the beat gains its RHETORICAL purpose (what the sentence does in the
// argument), its ACTION (what the hand does on screen), and its EMPHASIS
// level — all ADDITIVE optional fields, derived deterministically, compiled
// into the existing AnimationEvent grammar (no second timeline grammar).
// The STRUCTURAL classifier above is UNTOUCHED — the K1 rig director consumes
// it ("one classifier, two consumers") and its outputs stay byte-identical.
// ---------------------------------------------------------------------------

/** Why the sentence exists in the ARGUMENT — the directive's §2 taxonomy.
 *  A second lens on the same sentence: derived from the same cue family as
 *  the structural purpose plus the comparison/evidence/conclusion cues.
 *  Old plans absent the field (the tolerant-read law); nothing consumes it
 *  for rendering yet — the editor and the LLM planner read it. */
export type RhetoricalPurpose =
  | "setup"
  | "claim"
  | "mechanism"
  | "comparison"
  | "evidence"
  | "conclusion";

const CONCLUSION_RE = /\b(in short|in summary|the takeaway|bottom line|ultimately|the point is|never forget|remember this|the whole point|that's why|that is why|in the end|the key insight|the lesson|remember the)\b/i;
const COMPARISON_RE = /\b(better|worse|faster|slower|cheaper|unlike|compared|whereas|instead|rather than|versus|vs\b\.?|more than|less than|the difference)\b/i;
const EVIDENCE_RE = /\b(percent|study|studies|research|survey|measured|statistics|twice|half|double|triple|times)\b|%|\breported\b/i;

/** The rhetorical classifier — PURE, deterministic, same cue-family laws as
 *  classifySentence (checked in order; the last sentence IS the conclusion
 *  slot — the grammar's close card already owns it). */
export function classifyRhetorical(sentence: string, index: number, total: number): RhetoricalPurpose {
  if (total >= 2 && index === total - 1) return "conclusion";
  if (CONCLUSION_RE.test(sentence)) return "conclusion";
  if (COMPARISON_RE.test(sentence)) return "comparison";
  if (EVIDENCE_RE.test(sentence)) return "evidence";
  // The claim outranks the mechanism — the structural classifier's own
  // precedence (subject before action): "The heart IS a pump" is a claim
  // even though it carries the verb-noun "pump".
  if (SUBJECT_RE.test(sentence)) return "claim";
  if (ACTION_RE.test(sentence)) return "mechanism";
  if (SETUP_RE.test(sentence) || index === 0) return "setup";
  return "claim";
}

/** The hand's emphasis level on this beat (the directive's §2 `emphasis`).
 *  High rides the structural emphasis purpose (the cue family that already
 *  owns exclamation + stakes phrases); low is reserved for the editor. */
export type BeatEmphasis = "low" | "normal" | "high";

export function beatEmphasisOf(purpose: BeatPurpose): BeatEmphasis {
  return purpose === "emphasis" ? "high" : "normal";
}

/** What the hand DOES on screen during this beat (the directive's §2
 *  `action`). Derived, never authored: draw/write/hold from the beat's
 *  contents, the mark verbs (underline/circle/crossout) from a placed
 *  fx-* effect on a HIGH-emphasis beat, reveal for a non-mark effect. */
export type BeatAction =
  | "draw"
  | "write"
  | "underline"
  | "circle"
  | "crossout"
  | "reveal"
  | "hold";

/** The effects pack's frozen id prefix (S142) — the mark-capable assets. */
const FX_PREFIX = "fx-";

// ---------------------------------------------------------------------------
// The PREMIUM TIMING LAWS (the VideoScribe/Doodly-standards spec, step 5):
// budgeted micro-pauses at meaningful points, the minor-prop fast reveal,
// and the rhetorical accent policy. Every law is OFF unless the project's
// quality profile enables it — absent laws ⇒ byte-identical compile (the
// additive-absent law, the same contract D4/WB-P2-E ride).
// ---------------------------------------------------------------------------

/** The micro-pause length (the spec: "one or two clear comprehension
 *  moments", 180–260ms reads as a breath, never a freeze). */
export const MICRO_PAUSE_MS = 240;
/** The floor the OTHER between-item gaps may compress to (never a jumble). */
export const MICRO_PAUSE_GAP_FLOOR = 60;
/** The scene-level budget: at most TWO comprehension moments per scene. */
export const MICRO_PAUSE_MAX_PER_SCENE = 2;
/** The minor-prop weight compression (marks/decor draw fast — the window
 *  share shifts to the narration payload). */
export const MINOR_PROP_COMPRESS = 0.55;
/** The minor-prop duration ceiling (a mark never eats the payload's ms). */
export const MINOR_PROP_MAX_MS = 700;

/** The rhetorical accent policy (spec step 7): the spoken claim rides a
 *  check, a mechanism/comparison rides an arrow — chosen ONLY from the
 *  assets the beat already carries (no new ink appears from nowhere),
 *  under the one-accent-per-scene budget the caller tracks. */
export const RHETORICAL_MARK_RULES: readonly { rhetorical: string; prefixes: readonly string[] }[] = [
  { rhetorical: "claim", prefixes: ["fx-tick"] },
  { rhetorical: "conclusion", prefixes: ["fx-tick"] },
  { rhetorical: "mechanism", prefixes: ["arrow-"] },
  { rhetorical: "comparison", prefixes: ["arrow-"] },
];

export function rhetoricalMarkFor(
  rhetorical: string | undefined,
  assetIds: readonly string[]
): string | undefined {
  if (!rhetorical) return undefined;
  for (const rule of RHETORICAL_MARK_RULES) {
    if (rule.rhetorical !== rhetorical) continue;
    for (const prefix of rule.prefixes) {
      const hit = assetIds.find((id) => id.startsWith(prefix));
      if (hit) return hit;
    }
  }
  return undefined;
}

function markActionOf(fxAssetId: string): BeatAction | undefined {
  if (fxAssetId === "fx-underline") return "underline";
  if (fxAssetId === "fx-circle-mark") return "circle";
  // fx-crossout does not exist yet — the action stays in the vocabulary for
  // the editor and the future slice; the other effects punctuate (reveal).
  return "reveal";
}

function beatActionOf(
  assetIds: readonly string[],
  geometry: Map<string, AssetGeometry>,
  markAssetId: string | undefined
): BeatAction {
  if (markAssetId) return markActionOf(markAssetId) ?? "reveal";
  let paths = 0;
  let texts = 0;
  for (const id of assetIds) {
    paths += geometry.get(id)?.paths.size ?? 0;
    texts += TEXT_IDS_BY_ASSET.get(id)?.length ?? 0;
  }
  if (paths === 0 && texts === 0) return "hold";
  if (paths === 0 && texts > 0) return "write";
  return "draw";
}

/** The per-asset metadata the matcher scores beyond tags: the S142 effects'
 *  alts (their phrase vocabulary) and the W3 role. Optional — absent meta
 *  degrades the matcher to today's cue+tag scoring byte-for-byte. */
export interface AssetBeatMeta {
  alts?: readonly string[];
  role?: string;
  /** D4 (genuine-stroke directive) — the authored per-asset drawing-speed
   *  weight; the beat compiler's fill-law arithmetic multiplies the length
   *  weight by it (absent ⇒ ×1 ⇒ byte-identical compile). */
  durWeight?: number;
  /** WB-P2-E — the asset carries the pack's SECONDARY palette: under a
   *  scene accent (WB-P2-A) its strokes render in THE accent, so the
   *  punchline law sinks it LAST on an emphasis beat (absent ⇒ never
   *  sunk ⇒ byte-identical compile). */
  accent?: boolean;
}

/** Concept cue table — WHAT the narrator is mentioning, keyed by the
 *  built-in concept ids. Mirrors the scaffold planner's KEYWORD_PICKS
 *  (whiteboard-planner.ts) semantics: the planner picks the asset FROM the
 *  narration, the beat layer places it AT the narration. */
const ASSET_CUES: ReadonlyMap<string, RegExp> = new Map([
  ["coin", /\b(money|dollar|cost|price|revenue|budget|profit|paid|expensive|cheap|cash|pay)\b/i],
  ["arrow-growth", /\b(grow|growth|increase|rise|trend|boost|scale|higher|compound)\b/i],
  ["bar-chart", /\b(data|chart|stat|percent|metric|measure|number|graph)\b/i],
  ["lightbulb", /\b(idea|innovate|innovation|invent|insight|think|creative)\b/i],
  ["globe", /\b(world|global|internet|country|countries|international|online)\b/i],
  ["clock", /\b(time|deadline|schedule|minute|hour|fast|slow|wait)\b/i],
  ["rocket", /\b(launch|start|begin|first|pilot|ship|release)\b/i],
  ["check-badge", /\b(check|verify|correct|right|proven|safe|quality|benefit|advantage)\b/i],
]);

/** The scaffold-grammar cards: the title owns the opening sentence, the
 *  close card owns the last one — the same grammar the native planner
 *  places them with (first/last placement). */
const CARD_FIRST = new Set(["title-hero"]);
const CARD_LAST = new Set(["close-card"]);

/** Tag-token stopwords: palette noise that would match every sentence. */
const TAG_STOPWORDS = new Set([
  "and", "the", "for", "with", "this", "that", "from", "into",
  "upload", "svg", "icon", "symbol", "concept", "drawing", "illustration",
  "white", "black", "simple", "flat", "line", "art", "outline", "style",
]);

function tagTokens(tags: readonly string[] | undefined): string[] {
  if (!tags) return [];
  const out: string[] = [];
  for (const t of tags) {
    for (const w of t.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length >= 3 && !TAG_STOPWORDS.has(w)) out.push(w);
    }
  }
  return out;
}

/** Score how strongly a sentence introduces an asset: a cue-table hit is
 *  the strongest signal (the planner's own vocabulary), tag overlap is the
 *  generic signal (uploads, the benchmark library), silence scores 0. */
function mentionScore(
  sentenceTokens: string[],
  sentence: string,
  assetId: string,
  tags: readonly string[] | undefined,
  meta?: AssetBeatMeta
): number {
  let score = 0;
  const cue = ASSET_CUES.get(assetId);
  if (cue && cue.test(sentence)) score += 2;
  const tokens = new Set(sentenceTokens);
  for (const t of tagTokens(tags)) if (tokens.has(t)) score += 1;
  // S147 — the S142 recorded follow-up: score the asset's ALTS (the
  // effects' phrase vocabulary) into the candidate ranking, and give the
  // emphasis role its edge — but ONLY on an emphasis-class sentence, so
  // the marks sprinkle instead of wallpapering every board.
  const lower = sentence.toLowerCase();
  for (const alt of meta?.alts ?? []) {
    if (alt && lower.includes(alt.toLowerCase())) score += 2;
  }
  if (meta?.role === "emphasis" && EMPHASIS_RE.test(sentence)) score += 2;
  return score;
}

// ---------------------------------------------------------------------------
// planBeats — narration → beats (windows + assignments)
// ---------------------------------------------------------------------------

/** Floor per-sentence weight: a three-word beat still gets a readable
 *  slice of the draw span (4 words ≈ 1.5 s of narration at the house
 *  2.6-wps pace). */
const MIN_BEAT_WORDS = 4;

/** The draw span's floor — the same envelope the fill law applies
 *  (timing.ts:102: `Math.max(1200, …)`), so a beat plan and the fill law
 *  agree on where drawing can live inside ANY scene clock. */
const MIN_DRAW_SPAN_MS = 1200;

/** R1 — the opening-stroke threshold (ANCHORS world). A board that sits
 *  EMPTY past this many scene-milliseconds reads as dead air AND the QC
 *  frozen-frames lens fails runs of the ~2.3s class on exactly those
 *  stretches (the 265s rich-render receipt: frozen at scene-local 4.7s
 *  and 7.4s where every placement had bound to a later sentence's SPOKEN
 *  window). The first work-carrying beat that would open later than this
 *  pulls its first placement forward to the opening sentence's window.
 *  Chosen UNDER the lens's run class and ABOVE the W2 pins' estimator
 *  openings (the pinned "coin → the money sentence" case opens at
 *  ~2.08s — semantic binding survives). */
export const OPENING_STROKE_MAX_MS = 2200;

/** R1 — the estimator-world twin. The SAME dead-air shape receipts in the
 *  estimator world too (the re-render's 174.4s freeze: an ASR word-count
 *  mismatch on spoken numbers degraded the scene to the estimator, whose
 *  word-proportional windows pushed the first asset ~8.9s deep). The
 *  threshold is deliberately LENIENT: the W2 pins freeze the estimator's
 *  semantic binding ("the coin WAITS for its sentence" at 3.75s), so the
 *  guarantee fires only on waits that are unambiguously dead air. A blind
 *  score can tighten this later — the operator call is recorded in the
 *  R-plan's decision points. */
export const OPENING_STROKE_ESTIMATOR_MAX_MS = 4000;

export interface PlanBeatsOptions {
  durationMs: number;
  /** The scene's geometry — which placements still carry unclaimed
   *  drawable work (a fully-claimed placement never joins a beat: the
   *  precedence law decides, not the matcher). */
  geometry: Map<string, AssetGeometry>;
  /** Per-asset library tags (id → tags). Optional: absent tags degrade the
   *  matcher to the cue table + the cards + deterministic grouping — the
   *  plan still compiles, just with less vocabulary. */
  assetTags?: ReadonlyMap<string, readonly string[]>;
  /** W4: the captions lane's per-word spoken spans — an INPUT, never a
   *  doc field. When the anchor count matches the narration's word
   *  tokenization, each sentence's window IS its words' spoken span (the
   *  strokes land on the clock the VO actually spoke); a mismatch
   *  degrades to the word-proportional estimator byte-for-byte. */
  anchors?: WordAnchors;
  /** S147 — per-asset alts + role (the matcher's extended vocabulary).
   *  Absent ⇒ byte-identical scoring (tags + cue table only). */
  assetMeta?: ReadonlyMap<string, AssetBeatMeta>;
  /** The quality laws (spec step 5): absent ⇒ byte-identical planning
   *  (the rhetorical accent policy stays off). */
  laws?: WhiteboardQualityLaws;
}

/** The exact claimed-key grammar the fill law uses (timing.ts — Phase B:
 *  placement-scoped, the legacy key IS the assetId). WB-P5 Phase 4: the
 *  strings build through eventClaimKey (the ONE grammar — no second copy
 *  to drift). Deliberate SUBSET: the beat layer's unclaimed-work question
 *  only consults draw_path/write_text claims (reveal_color claims gate the
 *  fill law's fade dedup in scheduleScene, not the beat compiler's work
 *  selection — behavior preserved byte-for-byte). */
function claimedKeys(scene: WhiteboardScene): Set<string> {
  const claimed = new Set<string>();
  for (const e of scene.animations) {
    if (e.type !== "draw_path" && e.type !== "write_text") continue;
    const ck = eventClaimKey(e);
    if (ck) claimed.add(ck);
  }
  return claimed;
}

/** Whether a PLACEMENT still carries drawable work the beat layer may
 *  schedule (unclaimed paths or texts) — Phase B: per placement INSTANCE,
 *  so two placements of one asset claim their instances separately. */
function hasUnclaimedWork(
  pl: WhiteboardAssetPlacement,
  geometry: Map<string, AssetGeometry>,
  claimed: Set<string>
): boolean {
  const key = placementKey(pl);
  const geo = geometry.get(pl.assetId);
  if (geo) {
    for (const pathId of geo.paths.keys()) {
      if (!claimed.has(`${key}::${pathId}`)) return true;
    }
  }
  const texts = TEXT_IDS_BY_ASSET.get(pl.assetId) ?? [];
  for (const textId of texts) {
    if (!claimed.has(`${key}::text:${textId}`)) return true;
  }
  return false;
}

/**
 * Plan the scene's beats. PURE. Returns [] when the plan degenerates —
 * no sentences, no unclaimed drawables, a clock too short to beat — and
 * the caller falls back to the fill law (the fallback-renders law).
 *
 * Assignment: placements are visited in ORDER (the fill law's own sort:
 * the `order` field, ties by array position — stable, deterministic).
 * Each placement joins the best-scoring sentence at or AFTER the previous
 * placement's sentence (the order-monotonic law): title text draws with
 * the opening sentence, the coin draws when the narrator says "money",
 * labels ride the sentence that names them — but never ahead of an
 * earlier-ordered placement. Unmatched placements stay grouped at the
 * cursor.
 */
/** E-contract — the SENTENCE WINDOW LAW, extracted verbatim from
 *  planBeats so the caption lane rides the SAME derivation (one timeline —
 *  never a second implementation of the clock). Per sentence of
 *  `splitSentences(narration)`: aligned anchors → the sentence's words'
 *  spoken spans; absent/mismatched/degenerate anchors → word-proportional
 *  slices across the fill law's envelope ([LEAD_IN, duration − HOLD]),
 *  byte-for-byte the W2/W4 behavior. PURE + deterministic. */
export function sentenceWindows(
  narration: string,
  durationMs: number,
  anchors?: WordAnchors
): { windows: { startMs: number; endMs: number }[]; anchored: boolean } {
  const sentences = splitSentences(narration);
  if (sentences.length === 0 || !(durationMs > 0)) return { windows: [], anchored: false };
  const narrationWords = sentences.map((s) => words(s));
  const flatWordCount = narrationWords.reduce((a, w) => a + w.length, 0);
  const env = anchorEnvelope(anchors, durationMs);
  const sortedWords = anchors && env ? [...anchors.byWord].sort((a, b) => a.index - b.index) : null;
  let windows: { startMs: number; endMs: number }[] | null = null;
  let anchored = false;
  if (sortedWords && sortedWords.length === flatWordCount) {
    const candidate: { startMs: number; endMs: number }[] = [];
    let off = 0;
    let sane = true;
    for (const toks of narrationWords) {
      const first = sortedWords[off];
      const last = sortedWords[off + toks.length - 1];
      off += toks.length;
      if (!first || !last || last.endMs <= first.startMs) {
        sane = false;
        break;
      }
      candidate.push({ startMs: Math.round(first.startMs), endMs: Math.round(last.endMs) });
    }
    for (let i = 1; sane && i < candidate.length; i++) {
      if (candidate[i].startMs < candidate[i - 1].endMs) sane = false;
    }
    if (sane) {
      windows = candidate;
      anchored = true;
    }
  }
  if (!windows) {
    const weights = sentences.map((s) => Math.max(words(s).length, MIN_BEAT_WORDS));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const drawSpan = Math.max(MIN_DRAW_SPAN_MS, durationMs - LEAD_IN_MS - HOLD_END_MS);
    let t = LEAD_IN_MS;
    windows = weights.map((w) => {
      const start = t;
      t += (w / totalWeight) * drawSpan;
      return { startMs: Math.round(start), endMs: Math.round(t) };
    });
  }
  return { windows, anchored };
}

export function planBeats(
  scene: WhiteboardScene,
  opts: PlanBeatsOptions
): WhiteboardBeat[] {
  const sentences = splitSentences(scene.narration);
  if (sentences.length === 0) return [];
  if (!(opts.durationMs > 0)) return [];

  const claimed = claimedKeys(scene);
  const placements = [...scene.placements]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .filter((pl) => hasUnclaimedWork(pl, opts.geometry, claimed));
  if (placements.length === 0) return [];

  const sentenceTokens = sentences.map((s) => words(s));

  // Assign every work-carrying placement to a sentence (order-monotonic,
  // best mention wins; ties → the earliest sentence). Phase B — buckets
  // hold the placement PAIRS (identity key + assetId), so two instances
  // of one asset can join different beats.
  const bySentence = new Map<number, { key: string; assetId: string }[]>();
  let cursor = 0;
  for (const pl of placements) {
    let target: number;
    if (CARD_FIRST.has(pl.assetId)) {
      target = 0;
    } else if (CARD_LAST.has(pl.assetId)) {
      target = sentences.length - 1;
    } else {
      target = cursor;
      let best = 0;
      for (let i = cursor; i < sentences.length; i++) {
        const score = mentionScore(
          sentenceTokens[i],
          sentences[i],
          pl.assetId,
          opts.assetTags?.get(pl.assetId),
          opts.assetMeta?.get(pl.assetId)
        );
        if (score > best) {
          best = score;
          target = i;
        }
      }
    }
    target = Math.min(Math.max(target, cursor), sentences.length - 1);
    const bucket = bySentence.get(target) ?? [];
    bucket.push({ key: placementKey(pl), assetId: pl.assetId });
    bySentence.set(target, bucket);
    cursor = Math.max(cursor, target);
  }
  if (bySentence.size === 0) return [];

  // W4 — the windows ride the ONE sentence-window law (E-contract:
  // extracted verbatim into sentenceWindows — the caption lane consumes the
  // SAME derivation; the W2/W4 pins hold the bytes).
  const windowed = sentenceWindows(scene.narration, opts.durationMs, opts.anchors);
  const windows = windowed.windows;
  const anchored = windowed.anchored;

  const beats: WhiteboardBeat[] = [];
  // The rhetorical accent budget (spec step 7): at most ONE rhetorical
  // mark per scene, and only when the law is on (absent laws ⇒ the
  // S147 narration-evidence rule alone — byte-identical).
  let rhetoricalAccentUsed = false;
  for (const [sentence, pairs] of bySentence) {
    const window = windows[sentence];
    const purpose = classifySentence(sentences[sentence], sentence);
    const assetIds = pairs.map((p2) => p2.assetId);
    // S147 — the additive fields. The mark: the FIRST fx-* asset assigned to
    // a HIGH-emphasis beat (deterministic; a mark on a normal beat draws in
    // order — the sprinkle law). The action rides the mark when one fires.
    const emphasis = beatEmphasisOf(purpose);
    let markAssetId =
      emphasis === "high"
        ? assetIds.find((id) => id.startsWith(FX_PREFIX))
        : undefined;
    // The rhetorical accent policy (spec step 7): when the narration's
    // RHETORICAL role calls for a cue and no evidence mark fired, the beat
    // rides the rhetorical table (claim/conclusion → check,
    // mechanism/comparison → arrow) — still ONLY from assets the beat
    // already carries, still under the one-per-scene accent budget.
    if (markAssetId === undefined && opts.laws?.rhetoricalAccents && !rhetoricalAccentUsed) {
      const mark = rhetoricalMarkFor(
        classifyRhetorical(sentences[sentence], sentence, sentences.length),
        assetIds
      );
      if (mark) {
        markAssetId = mark;
        rhetoricalAccentUsed = true;
      }
    }
    beats.push({
      id: `beat-${sentence + 1}`,
      purpose,
      sentence,
      phrase: sentences[sentence],
      assetIds,
      placementKeys: pairs.map((p2) => p2.key),
      startMs: window.startMs,
      endMs: window.endMs,
      rhetorical: classifyRhetorical(sentences[sentence], sentence, sentences.length),
      action: beatActionOf(assetIds, opts.geometry, markAssetId),
      emphasis,
      markAssetId,
    });
  }
  beats.sort((a, b) => a.sentence - b.sentence);

  // R1 — the opening-stroke guarantee (see the two thresholds): when the
  // earliest asset-carrying beat opens past its world's threshold, its
  // FIRST placement (draw order) pulls forward to sentence 0's window; the
  // rest of its mentions keep their sentence. A closer-card-only scene
  // stays put — pulling a close card to the opening would invert the
  // closer's design. Deterministic.
  const firstBeat = beats[0];
  const closerOnly =
    firstBeat.sentence === sentences.length - 1 &&
    beats.length === 1 &&
    firstBeat.assetIds.every((id) => CARD_LAST.has(id));
  const openingMax = anchored ? OPENING_STROKE_MAX_MS : OPENING_STROKE_ESTIMATOR_MAX_MS;
  if (firstBeat.sentence > 0 && firstBeat.startMs > openingMax && !closerOnly) {
    const moved = firstBeat.assetIds.shift();
    const movedKey = firstBeat.placementKeys.shift();
    if (firstBeat.assetIds.length === 0) beats.shift();
    if (moved) {
      const purpose = classifySentence(sentences[0], 0);
      const emphasis = beatEmphasisOf(purpose);
      const markAssetId =
        emphasis === "high" && moved.startsWith(FX_PREFIX) ? moved : undefined;
      beats.unshift({
        id: "beat-1",
        purpose,
        sentence: 0,
        phrase: sentences[0],
        assetIds: [moved],
        placementKeys: movedKey ? [movedKey] : [moved],
        startMs: windows[0].startMs,
        endMs: windows[0].endMs,
        rhetorical: classifyRhetorical(sentences[0], 0, sentences.length),
        action: beatActionOf([moved], opts.geometry, markAssetId),
        emphasis,
        markAssetId,
      });
    }
  }
  return beats;
}

// ---------------------------------------------------------------------------
// compileBeats — beats → AnimationEvent[] (the doc's existing grammar)
// ---------------------------------------------------------------------------

/** The next work-carrying beat's window start (the borrow's right edge). */
function nextStartOf(beats: WhiteboardBeat[], bi: number, afterMs: number): number | undefined {
  return beats
    .slice(bi + 1)
    .map((b2) => b2.startMs)
    .find((s) => s > afterMs);
}

/** Compile a beat plan into the scene's event list: the author's explicit
 * events pass through untouched (senior — the precedence law), every beat
 * fills its window with the unclaimed drawables of its placements, using
 * the fill law's own arithmetic (weight = scaled stroke length / text
 * char count; per-item clamps; the stroke gap; a uniform fit factor).
 * An item never outlasts the scene clock. PURE.
 */
export function compileBeats(
  beats: WhiteboardBeat[],
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  traced?: { allowed?: ReadonlyMap<string, ReadonlySet<string>>; remainder?: readonly string[] },
  // D4 (genuine-stroke directive) — the authored per-asset speed weights
  // (assetId → durWeight). Absent map ⇒ ×1 ⇒ byte-identical compile (the
  // additive-absent law).
  durWeights?: ReadonlyMap<string, number>,
  // WB-P2-E — the accent-carrier set (assets whose strokes ride the pack's
  // SECONDARY palette). Absent set ⇒ no sinking ⇒ byte-identical compile
  // (the additive-absent law).
  accentAssets?: ReadonlySet<string>,
  // The quality laws (spec step 5): absent ⇒ byte-identical compile (the
  // micro-pause + minor-prop laws stay off).
  laws?: WhiteboardQualityLaws,
  // The minor-prop set (spec step 5 — the fast reveal): assets that
  // punctuate rather than carry the payload (fx marks, emphasis-role
  // strokes). Built by the caller from the SAME assetMeta map everything
  // else reads. Absent ⇒ no compression ⇒ byte-identical compile.
  minorAssets?: ReadonlySet<string>
): AnimationEvent[] {
  return compileBeatsWithReport(beats, scene, durationMs, geometry, traced, durWeights, accentAssets, laws, minorAssets).events;
}
/** WB-03B-S — the capacity scheduler's options (the beat compiler's
 *  additive tail parameters). Absent ⇒ the house defaults (fps 24, no
 *  clock-extension authorization). */
export interface CapacityScheduleOptions {
  /** The production fps — the §5 observability floors are frame-derived
   *  (at 24 fps one frame ≈ 41.67 ms). The renderer and the preview pass
   *  project.fps; omitted rides the house production default. */
  fps?: number;
  /** §4 option 6's authorization: the caller MAY extend the scene clock to
   *  `sceneRequiredClockMs`'s number and re-plan. When true, an
   *  over-capacity window rides the REQUIRED (natural) span — the caller
   *  re-derives the clock and re-plans. When false, the window's fill
   *  compresses to complete the artwork and EVERY stroke past its declared
   *  limits is typed into the feasibility report (never silent). */
  clockExtensionAuthorized?: boolean;
}

/** The same compile, returning the §6 feasibility report alongside the
 *  events when the capacityAwareScheduling law rides (null otherwise —
 *  the legacy schedules keep their own audit paths). PURE. */
export function compileBeatsWithReport(
  beats: WhiteboardBeat[],
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  traced?: { allowed?: ReadonlyMap<string, ReadonlySet<string>>; remainder?: readonly string[] },
  durWeights?: ReadonlyMap<string, number>,
  accentAssets?: ReadonlySet<string>,
  laws?: WhiteboardQualityLaws,
  minorAssets?: ReadonlySet<string>,
  capacityOptions?: CapacityScheduleOptions,
  anchors?: WordAnchors,
  // WB-03B-S — the asset metadata map (the velocity role reads the asset's
  // own role — the SAME derivation the ink front rides, the lockstep law).
  assetMeta?: ReadonlyMap<string, AssetBeatMeta>
): { events: AnimationEvent[]; feasibility: ScheduleFeasibilityReport | null } {
  const events: AnimationEvent[] = [...scene.animations];
  const claimed = claimedKeys(scene);
  // WB-03B-S — the capacity branch's per-compile state (the §6 report's
  // per-beat negotiation receipts + the guide→sentence anchors).
  const capacityState: {
    beats: Array<{ sentence: number; beatId: string; phrase: string; windowStartMs: number; negotiation: NegotiationStep[]; conflicts: SchedulingConflict[]; requiredMs: number; scheduledMs: number }>;
    guideSentences: Map<string, number>;
  } = { beats: [], guideSentences: new Map() };
  // The placement scale per instance key (the §3 screen-space rows; the
  // camera transform is per-frame and measured in the render receipts).
  const scaleByKey = new Map<string, number>();
  // The capacity branch's previous beat end (the one-hand overlap guard).
  let prevCapacityBeatEnd = 0;

  for (let bi = 0; bi < beats.length; bi++) {
    const beat = beats[bi];
    interface Item {
      kind: "path" | "text";
      assetId: string;
      /** Phase B — the placement instance the item belongs to. */
      key: string;
      id: string;
      weight: number;
    }
    const items: Item[] = [];
    // Phase B — items are collected PER PLACEMENT INSTANCE (the beat's
    // placementKeys): two instances of one asset each fill their own
    // stroke set under their own keys; the legacy key IS the assetId.
    for (const key of beat.placementKeys) {
      const pl = scene.placements.find((p2) => placementKey(p2) === key);
      const assetId = pl?.assetId ?? key;
      const scale = pl?.placement.scale ?? 1;
      scaleByKey.set(key, scale);
      const geo = geometry.get(assetId);
      if (geo) {
        // P0 — the traced cap: over-cap paths never enter any beat's fill
        // (they would schedule past the scene clock); they ride the
        // completion-boundary fade below instead.
        const allowedSet = traced?.allowed?.get(key) ?? traced?.allowed?.get(assetId);
        for (const [pathId, segs] of geo.paths) {
          if (claimed.has(`${key}::${pathId}`)) continue;
          if (allowedSet && !allowedSet.has(pathId)) continue;
          // D4 — the authored per-asset speed weight rides the ONE weight
          // law the fill law uses (absent → ×1 → byte-identical).
          const durW = durWeights?.get(assetId) ?? 1;
          // The minor-prop fast reveal (spec step 5): a minor item's window
          // share compresses (the payload's share grows). The beat's own
          // MARK never compresses — the punctuation must still land AFTER
          // the claim, at a readable size.
          const minor = laws?.minorPropFastReveal && minorAssets?.has(assetId) === true && assetId !== beat.markAssetId;
          items.push({ kind: "path", assetId, key, id: pathId, weight: Math.max(120, totalLength(segs) * scale) * durW * (minor ? MINOR_PROP_COMPRESS : 1) });
        }
      }
      const texts = TEXT_IDS_BY_ASSET.get(assetId) ?? [];
      for (const textId of texts) {
        if (claimed.has(`${key}::text:${textId}`)) continue;
        const chars = TEXT_CHARS_BY_ID.get(`${assetId}::${textId}`) ?? 12;
        items.push({ kind: "text", assetId, key, id: textId, weight: 40 * chars });
      }
    }
    if (items.length === 0) continue; // the every-beat-has-an-action law

    // S147 — the emphasis mark fires LAST: the labeled item lands, THEN the
    // mark punctuates it (the W4 law — emphasis fires after the spoken
    // claim). Stable sort: only mark-asset items move; absent markAssetId
    // leaves the order byte-identical to the pre-S147 compile.
    //
    // WB-P2-E — the punchline law: on an EMPHASIS beat, the scene's accent
    // element (an accent-carrier asset under the scene's accent, WB-P2-A)
    // draws after the regular ink but BEFORE the fx mark — the beat's order
    // reads: the claim, the accent that colors it, the mark that punctuates
    // it. Absent accent set, absent scene accent, or no accent-carrier in
    // the beat ⇒ the sink is a no-op (byte-identical compile).
    const sinkRank = (assetId: string): number =>
      assetId === beat.markAssetId
        ? 2
        : beat.emphasis === "high" &&
            scene.accent !== undefined &&
            accentAssets?.has(assetId) === true
          ? 1
          : 0;
    if (beat.markAssetId || (beat.emphasis === "high" && scene.accent !== undefined && accentAssets !== undefined)) {
      items.sort((a, b) => sinkRank(a.assetId) - sinkRank(b.assetId));
    }

    // ------------------------------------------------------------------
    // WB-03B-S — THE CAPACITY-AWARE SEMANTIC SCHEDULER (law-gated; the
    // additive branch). Runs AFTER the S147/WB-P2-E sink sort so the mark
    // ordering law holds on both paths. The beat window's fill comes from
    // the guides' CAPACITY — the §5 LUT's own natural times + the §4
    // negotiation's pen-up economics — instead of the weight-fit + 30 ms
    // floor compression, and the beat's outcome joins the §6 feasibility
    // contract. The legacy arithmetic below is UNTOUCHED: schedules
    // without the capacityAwareScheduling law compile byte-for-byte.
    // ------------------------------------------------------------------
    if (laws?.capacityAwareScheduling === true && laws.naturalVelocity === true) {
      const fps = capacityOptions?.fps ?? 24;
      // The §3 capacity rows. Texts keep the text law (a browser-text wipe
      // is a mask reveal, not a pen move — the same carve-out the render's
      // progress law makes). The velocity role rides the SAME derivation
      // the ink front consumes (the lockstep law — one role source).
      const capItems: CapacityItem[] = [];
      for (const w of items) {
        if (w.kind === "path") {
          const segs = geometry.get(w.assetId)?.paths.get(w.id);
          const guideMeta = geometry.get(w.assetId)?.guides?.get(w.id);
          const role = strokeVelocityRoleOf(w.id, assetMeta?.get(w.assetId)?.role);
          const velRole: StrokeVelocityRole = role === "fill" && !laws.fillSweeps ? "outline" : role;
          const cap = segs ? estimateGuideCapacity(segs, velRole, scaleByKey.get(w.key) ?? 1) : undefined;
          capItems.push({
            kind: "path",
            assetId: w.assetId,
            key: w.key,
            id: w.id,
            legacyMs: MIN_PATH_MS,
            ...(segs ? { segs } : {}),
            ...(cap ? { capacity: cap } : {}),
            essential: guideMeta?.essential ?? false,
          });
        } else {
          const chars = TEXT_CHARS_BY_ID.get(`${w.assetId}::${w.id}`) ?? 12;
          capItems.push({ kind: "text", assetId: w.assetId, key: w.key, id: w.id, legacyMs: Math.max(500, chars * MS_PER_CHAR), essential: false });
        }
      }
      // The window: the beat's own slice + THE REDISTRIBUTION (the existing
      // borrow law — §4's options 3/4 — now gated on the capacity demand
      // instead of the legacy floor span). The narration anchor stays the
      // beat's START (the sync law — untouched); the borrow extends the
      // fill into the free draw span up to the next beat's start or the
      // presentation hold's edge.
      let windowMs = Math.max(120, Math.min(beat.endMs, durationMs) - beat.startMs);
      const effectiveHold = laws.handExit ? Math.max(sceneHoldMs(scene), WB03B_PRESENTATION_HOLD_MS) : sceneHoldMs(scene);
      const drawEnd = Math.max(beat.startMs + 120, durationMs - effectiveHold);
      const naturalSum0 = capItems.reduce((a, it) => a + (it.kind === "path" ? it.capacity?.naturalMs ?? it.legacyMs : it.legacyMs), 0);
      if (naturalSum0 > windowMs) {
        const nextStart = beats
          .slice(bi + 1)
          .map((b2) => b2.startMs)
          .find((s) => s > beat.startMs);
        windowMs = Math.max(windowMs, Math.min(nextStart ?? drawEnd, drawEnd) - beat.startMs);
      }
      // THE ONE-HAND LAW (the overlap guard): a beat whose predecessor
      // overflowed past this beat's window start starts when the pen is
      // actually FREE — two draws may never overlap in time (the hand is
      // one). The start stays ≥ the beat's narration anchor (the sync law).
      const beatStart = Math.max(beat.startMs, prevCapacityBeatEnd, 400);
      if (beatStart > beat.startMs) {
        windowMs = Math.max(120, Math.min(nextStartOf(beats, bi, beat.startMs) ?? drawEnd, drawEnd) - beatStart);
      }
      // THE NEGOTIATION (§4, ordered): merge continuous guides → eliminate
      // pen-ups → (the borrow above: redistribute + slack) → pauses →
      // authorized extension → typed conflict.
      const neg = negotiateWindow(capItems, {
        windowMs,
        fps,
        holdMs: effectiveHold,
        clockExtensionAuthorized: capacityOptions?.clockExtensionAuthorized === true,
      });
      let tCap = beatStart;
      for (let i = 0; i < capItems.length; i++) {
        const it = capItems[i];
        // Never outlast the scene clock (the hold is the window's own edge
        // — the same last-resort net the legacy path rides).
        const startMs = Math.min(Math.round(tCap), Math.max(0, durationMs - 120));
        const dur = Math.max(1, Math.min(neg.durationsMs[i], Math.max(1, durationMs - startMs)));
        const addr = it.key === it.assetId ? {} : { placementId: it.key };
        if (it.kind === "path") {
          events.push({ type: "draw_path", assetId: it.assetId, ...addr, pathId: it.id, startMs, durationMs: dur });
          claimed.add(`${it.key}::${it.id}`);
          capacityState.guideSentences.set(`${it.key}::${it.id}`, beat.sentence);
        } else {
          events.push({ type: "write_text", assetId: it.assetId, ...addr, textId: it.id, startMs, durationMs: dur });
          claimed.add(`${it.key}::text:${it.id}`);
        }
        tCap += dur + (i < capItems.length - 1 ? neg.gapsMs[i] : 0);
      }
      capacityState.beats.push({
        sentence: beat.sentence,
        beatId: beat.id,
        phrase: beat.phrase,
        windowStartMs: beat.startMs,
        negotiation: neg.negotiation,
        conflicts: neg.conflicts,
        requiredMs: neg.requiredMs,
        scheduledMs: neg.scheduledMs,
      });
      prevCapacityBeatEnd = tCap;
      continue;
    }

    // The fill law's arithmetic, scoped to the beat window — the ONE
    // scheduler's numbers (the P6 pace law rides here EXACTLY as it rides
    // timing.ts's scheduleScene: the contour lift flows within an element,
    // the element beat travels between them, the compression floor rides
    // 0.42 and the absolute floor 96ms).
    const baseGapAfter: number[] = [];
    for (let i = 0; i + 1 < items.length; i++) {
      const w = items[i];
      const next = items[i + 1];
      baseGapAfter.push(
        w.kind === "path" && next.kind === "path" && next.assetId === w.assetId
          ? PATH_CONTOUR_GAP_MS
          : PATH_GAP_MS
      );
    }
    const gapsSum = baseGapAfter.reduce((a, g) => a + g, 0);
    const avail = Math.max(120, beat.endMs - beat.startMs - gapsSum);
    const totalWeight = items.reduce((a, w) => a + w.weight, 0);
    let rawSum = 0;
    const raw = items.map((w) => {
      const ideal = (w.weight / totalWeight) * avail;
      const d =
        w.kind === "path"
          ? Math.max(MIN_PATH_MS, Math.min(MAX_PATH_MS, ideal))
          : Math.max(500, (TEXT_CHARS_BY_ID.get(`${w.assetId}::${w.id}`) ?? 12) * MS_PER_CHAR);
      rawSum += d;
      return d;
    });
    const f = rawSum > 0 ? Math.min(2.8, Math.max(0.42, avail / rawSum)) : 1;
    // P0-B — the beat window rides the SAME text lead-in bound as the fill
    // law (one law, two windows: the fill law's whole-window and the
    // beat's slice). Pre-text paths compress, the payload re-fills, the
    // window's span end is preserved. A no-op without text — the W4 hard
    // pin's intent (paths-only windows compile byte-identically) restated
    // at this arithmetic and pinned in the unit battery. The model's gap
    // rides the beat's ACTUAL mean pre-text lift (the per-item law made
    // the lifts heterogeneous).
    const firstTextIdx = items.findIndex((w) => w.kind === "text");
    const preTextGapMean =
      firstTextIdx > 0
        ? baseGapAfter.slice(0, firstTextIdx).reduce((a, g) => a + g, 0) / firstTextIdx
        : PATH_GAP_MS;
    const durs = boundTextLeadIn(
      items.map((w) => w.kind),
      items.map((_, i) => Math.max(96, Math.round(raw[i] * f))),
      preTextGapMean,
      beat.startMs,
      beat.endMs
    );
    // The minor-prop duration ceiling (spec step 5): a minor item never
    // eats the payload's ms even after the fit factor stretched it.
    if (laws?.minorPropFastReveal && minorAssets) {
      for (let i = 0; i < items.length; i++) {
        const w = items[i];
        if (w.assetId !== beat.markAssetId && minorAssets.has(w.assetId)) {
          durs[i] = Math.min(durs[i], MINOR_PROP_MAX_MS);
        }
      }
    }
    // The MICRO-PAUSE law (spec step 5): at most MICRO_PAUSE_MAX_PER_SCENE
    // comprehension moments per scene, placed at MEANINGFUL points (before
    // the beat's key label, before its punctuation mark) — never after
    // every stroke. The time is borrowed from the beat's OTHER between-item
    // gaps (compressed to a readable floor), so the window's span is
    // preserved byte-exactly. Laws off (or too few items) ⇒ the legacy
    // constant gap everywhere.
    const betweenGaps = items.length - 1;
    const pauseAfter = new Set<number>();
    let scenePauseBudget = laws?.microPauses === true ? MICRO_PAUSE_MAX_PER_SCENE : 0;
    if (scenePauseBudget > 0 && betweenGaps >= 2) {
      const firstText = items.findIndex((w) => w.kind === "text");
      if (firstText > 0 && firstText < items.length) {
        pauseAfter.add(firstText - 1); // the pre-label breath
        scenePauseBudget--;
      }
      const markIdx = beat.markAssetId ? items.findIndex((w) => w.assetId === beat.markAssetId) : -1;
      if (scenePauseBudget > 0 && markIdx > 0) {
        pauseAfter.add(markIdx - 1); // the claim lands, then the mark
        scenePauseBudget--;
      }
    }
    const gapAfter: number[] = [...baseGapAfter];
    if (pauseAfter.size > 0 && betweenGaps > pauseAfter.size) {
      const baseSum = baseGapAfter.reduce((a, g) => a + g, 0);
      const compressed = (baseSum - MICRO_PAUSE_MS * pauseAfter.size) / (betweenGaps - pauseAfter.size);
      if (compressed >= MICRO_PAUSE_GAP_FLOOR) {
        for (let i = 0; i < betweenGaps; i++) {
          gapAfter[i] = pauseAfter.has(i) ? MICRO_PAUSE_MS : compressed;
        }
      }
    }
    // The COMPLETION law (the P6 dropped-content receipt): a beat whose
    // floored content cannot fit its own window compresses to FIT — strokes
    // draw faster, the floors yield — because content that silently lands
    // past the scene clock is never rendered at all. The old clamp bounded
    // event DURATIONS but not STARTS, so one overflowing beat marched every
    // later event past the final frame and the renderer dropped it (the
    // acceptance render's closer lost its icons while its close card was
    // still "writing" at the cut). Completeness outranks feel.
    let windowMs = Math.max(120, Math.min(beat.endMs, durationMs) - beat.startMs);
    // WB-03B-R WP4/WP5 — the CAPACITY REDISTRIBUTION (existing policies only).
    // A registered-ink placement carries hundreds of certified guides; riding
    // ONE sentence window, the completion law crushed every stroke to its
    // 30 ms floor — sub-frame at 24 fps (the §5 velocity law became invisible:
    // the effective velocity ran ~100× past its own ceiling) — and stranded
    // ~48% of the scene as an inactive tail (the §11 complaint). The window
    // now borrows the FREE draw span up to the next beat's start (or the
    // presentation hold's edge), so the strokes ride the largest window the
    // floor policy allows. The narration anchor is the beat's START (the
    // sync law — untouched); captions ride sentenceWindows directly (their
    // own derivation — untouched); later beats' windows bound the borrow, so
    // no overlap can occur. Gated on the naturalVelocity law: schedules
    // without the WB-03B tiers stay byte-identical (the additive-absent law).
    if (laws?.naturalVelocity) {
      const effectiveHold = laws.handExit
        ? Math.max(sceneHoldMs(scene), WB03B_PRESENTATION_HOLD_MS)
        : sceneHoldMs(scene);
      const drawEnd = Math.max(beat.startMs + 120, durationMs - effectiveHold);
      const floorSpan =
        items.reduce((a, w) => a + (w.kind === "path" ? MIN_PATH_MS : 500), 0) +
        baseGapAfter.reduce((a, g) => a + g, 0);
      if (floorSpan > windowMs) {
        const nextStart = beats
          .slice(bi + 1)
          .map((b2) => b2.startMs)
          .find((s) => s > beat.startMs);
        windowMs = Math.max(windowMs, Math.min(nextStart ?? drawEnd, drawEnd) - beat.startMs);
      }
    }
    const fitDurs = [...durs];
    let span = fitDurs.reduce((a, d) => a + d, 0) + gapAfter.reduce((a, g) => a + g, 0);
    if (span > windowMs) {
      const scale = windowMs / span;
      for (let i = 0; i < fitDurs.length; i++) fitDurs[i] = Math.max(30, Math.round(fitDurs[i] * scale));
      for (let i = 0; i < gapAfter.length; i++) gapAfter[i] = Math.max(18, Math.round(gapAfter[i] * scale));
      // The rounding residual shaves the last gap (never below zero).
      span = fitDurs.reduce((a, d) => a + d, 0) + gapAfter.reduce((a, g) => a + g, 0);
      if (span > windowMs && gapAfter.length > 0) {
        gapAfter[gapAfter.length - 1] = Math.max(0, gapAfter[gapAfter.length - 1] - (span - windowMs));
      }
    }
    let t = beat.startMs;
    for (let i = 0; i < items.length; i++) {
      const w = items[i];
      // Never outlast the scene clock (the hold is the window's own edge).
      // The completion law above keeps every beat inside its window, so the
      // start clamp below is the last-resort net: an event may overlap its
      // neighbor at the edge, but it can never START past the final frame.
      const startMs = Math.min(Math.round(t), Math.max(0, durationMs - 120));
      const dur = Math.max(30, Math.min(fitDurs[i], Math.max(30, durationMs - startMs)));
      // Phase B — the emitted event carries the placement address ONLY
      // when it differs from the assetId (every legacy compile stays
      // byte-identical on the wire).
      const addr = w.key === w.assetId ? {} : { placementId: w.key };
      if (w.kind === "path") {
        events.push({ type: "draw_path", assetId: w.assetId, ...addr, pathId: w.id, startMs, durationMs: dur });
        claimed.add(`${w.key}::${w.id}`);
      } else {
        events.push({ type: "write_text", assetId: w.assetId, ...addr, textId: w.id, startMs, durationMs: dur });
        claimed.add(`${w.key}::text:${w.id}`);
      }
      t += dur + (i < items.length - 1 ? gapAfter[i] : 0);
    }
  }
  // P0 — the completion-boundary fade: the over-cap remainder of traced
  // placements reveals through the EXISTING reveal_color grammar when the
  // last drawn stroke finishes (never outlasting the scene clock). Explicit
  // author events stay senior — an already-claimed remainder path is not
  // faded twice. Absent traced opts → byte-identical compile.
  const fadeKeys = (traced?.remainder ?? []).filter((k) => !claimed.has(k));
  if (fadeKeys.length > 0) {
    let maxEnd = 0;
    for (const e of events) {
      if (e.type === "draw_path" || e.type === "write_text") {
        maxEnd = Math.max(maxEnd, e.startMs + e.durationMs);
      }
    }
    const fadeStart = Math.max(0, Math.min(maxEnd, durationMs - WB_TRACED_FADE_MS));
    // Phase B — the remainder keys are placement-scoped; resolve each back
    // to its asset through the scene's placements (the legacy key IS the
    // assetId).
    const keyToAsset = new Map(scene.placements.map((pl) => [placementKey(pl), pl.assetId]));
    for (const key of fadeKeys) {
      const sep = key.indexOf("::");
      const instanceKey = key.slice(0, sep);
      const assetId = keyToAsset.get(instanceKey) ?? instanceKey;
      events.push({
        type: "reveal_color",
        assetId,
        ...(instanceKey === assetId ? {} : { placementId: instanceKey }),
        pathId: key.slice(sep + 2),
        startMs: Math.round(fadeStart),
        durationMs: WB_TRACED_FADE_MS,
      });
    }
  }
  events.sort((a, b) => a.startMs - b.startMs);
  // WB-03B-S — the §6 FEASIBILITY CONTRACT: one audit walk over the
  // compiled schedule (the SAME engine the receipts and the legacy audits
  // ride — never a second measurement), with the per-beat negotiation
  // receipts attached to their conflicts.
  if (laws?.capacityAwareScheduling === true && laws.naturalVelocity === true) {
    const fps = capacityOptions?.fps ?? 24;
    const effectiveHold = laws.handExit ? Math.max(sceneHoldMs(scene), WB03B_PRESENTATION_HOLD_MS) : sceneHoldMs(scene);
    const win = sentenceWindows(scene.narration, durationMs, anchors);
    const narrationSpan = win.windows.length > 0 ? win.windows[win.windows.length - 1].endMs : 0;
    const drawEvents = events.filter((e): e is Extract<AnimationEvent, { type: "draw_path" }> => e.type === "draw_path");
    drawEvents.sort((a, b) => a.startMs - b.startMs);
    const guideMetaOf = (assetId: string, pathId: string) => {
      const meta = geometry.get(assetId)?.guides?.get(pathId);
      return meta ? { objectId: meta.objectId, essential: meta.essential, dependencies: meta.dependencies } : null;
    };
    // The SAME role derivation the compile rode (the lockstep law — the
    // audit measures the motion the ink front actually rides).
    const roleOf = (assetId: string, pathId: string): StrokeVelocityRole => {
      const role = strokeVelocityRoleOf(pathId, assetMeta?.get(assetId)?.role);
      return role === "fill" && !laws.fillSweeps ? "outline" : role;
    };
    const report = auditSchedule(drawEvents, geometry, {
      fps,
      durationMs,
      placementScaleOf: (key) => scaleByKey.get(key) ?? 1,
      guideMetaOf,
      roleOf,
      beatOf: (key, _assetId, pathId) => capacityState.guideSentences.get(`${key}::${pathId}`) ?? null,
      beatPhrases: new Map(capacityState.beats.map((b) => [b.sentence, { beatId: b.beatId, phrase: b.phrase, startMs: b.windowStartMs }])),
      holdMs: effectiveHold,
      narrationSpanMs: narrationSpan,
    });
    // The conflicts' negotiation logs ride the beat that raised them.
    const beatOfGuide = (claimKey: string): number | null => {
      const pathId = claimKey.includes("::") ? claimKey.slice(claimKey.indexOf("::") + 2) : claimKey;
      return capacityState.guideSentences.get(claimKey) ?? capacityState.guideSentences.get(pathId) ?? null;
    };
    for (const conflict of report.conflicts) {
      if (conflict.negotiation.length > 0) continue;
      const sentence = conflict.affectedGuides.map(beatOfGuide).find((s) => s !== null);
      const beatRow = sentence !== undefined && sentence !== null ? capacityState.beats.find((b) => b.sentence === sentence) : undefined;
      if (beatRow) conflict.negotiation = beatRow.negotiation;
    }
    return { events, feasibility: report };
  }
  return { events, feasibility: null };
}

// ---------------------------------------------------------------------------
// beatSceneEvents — the seam the render and the editor preview share
// ---------------------------------------------------------------------------

/**
 * The W2 scheduling entry point, consumed by BOTH the renderer
 * (render.ts) and the editor preview (wb-canvas.tsx) — the one-source
 * law: same inputs, same beats, same frames on both surfaces.
 *
 * Plan → compile; a degenerate plan (no beats, no compiled work beyond
 * the author's events) falls back to `scheduleScene` BYTE-FOR-BYTE — the
 * fallback-renders law. When the plan is usable, explicit events stay
 * senior inside compileBeats and the compiled fills ride the narration's
 * windows.
 */
export function beatSceneEvents(
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  assetTags?: ReadonlyMap<string, readonly string[]>,
  anchors?: WordAnchors,
  assetMeta?: ReadonlyMap<string, AssetBeatMeta>,
  // The quality laws (spec step 5): absent ⇒ byte-identical event plan
  // (the premium timing/accent laws stay off).
  laws?: WhiteboardQualityLaws,
  // WB-03B-S — the capacity scheduler's options (fps for the observability
  // floors; the §4 option-6 authorization). Absent ⇒ house defaults.
  capacityOptions?: CapacityScheduleOptions
): AnimationEvent[] {
  const { events, feasibility } = beatSceneEventsWithReport(scene, durationMs, geometry, assetTags, anchors, assetMeta, laws, capacityOptions);
  if (feasibility) CHOREOGRAPHY_REPORTS.set(events, feasibility);
  return events;
}

// WP5 (Issue #120 defect 1) — the PARALLEL CHOREOGRAPHY REPORT MAP (the
// issue's own suggested shape): the typed §6 feasibility report travels
// with the events array its compile produced, WITHOUT changing the
// one-source call shape the W2/W4 source pins hold (render.ts and
// wb-canvas.tsx keep calling beatSceneEvents literally). WeakMap keyed by
// the array itself — no global mutable state, no leak (the entry dies with
// the array), and symbol/JSON surfaces never see it (the frame payload and
// the tracks are untouched). Consumers read it via choreographyReportOf.
const CHOREOGRAPHY_REPORTS = new WeakMap<object, ScheduleFeasibilityReport>();

/**
 * The typed §6 feasibility report for an events array `beatSceneEvents`
 * produced (WP5, Issue #120). Null = the capacity law did not ride this
 * compile (or a fallback path compiled the plan — no scheduler execution).
 * The production renderer feeds this to capabilityEvidenceForScene so a
 * refused window is never counted as "executed" in the receipt.
 */
export function choreographyReportOf(events: AnimationEvent[]): ScheduleFeasibilityReport | null {
  return CHOREOGRAPHY_REPORTS.get(events) ?? null;
}

/**
 * The same seam, returning the §6 feasibility report alongside the events
 * when the capacityAwareScheduling law rides (null otherwise). The ONE
 * entry the capacity-aware renderer, the capacity-aware preview and the
 * benchmark receipts share — preview ≡ export by construction.
 */
export function beatSceneEventsWithReport(
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  assetTags?: ReadonlyMap<string, readonly string[]>,
  anchors?: WordAnchors,
  assetMeta?: ReadonlyMap<string, AssetBeatMeta>,
  laws?: WhiteboardQualityLaws,
  capacityOptions?: CapacityScheduleOptions
): { events: AnimationEvent[]; feasibility: ScheduleFeasibilityReport | null } {
  // P0 — the traced-placement cap split, computed ONCE here (the same pure
  // derivation the renderer's setup and the editor's setup read for the
  // fade pre-hide — one source, both surfaces).
  const split = tracedSplitForScene(scene, geometry, assetTags, durationMs, anchors);
  const traced = split ? { allowed: split.allowed, remainder: split.remainder } : undefined;
  // D4 — the authored speed weights flow to BOTH compile paths from the
  // ONE assetMeta map the renderer and the editor build (absent → no map).
  let durWeights: Map<string, number> | undefined;
  // WB-P2-E — the accent-carrier set from the SAME map (the punchline
  // law's supply side; absent → no set → byte-identical compile).
  let accentAssets: Set<string> | undefined;
  if (assetMeta) {
    for (const [id, m] of assetMeta) {
      if (typeof m?.durWeight === "number" && Number.isFinite(m.durWeight) && m.durWeight !== 1) {
        (durWeights ??= new Map()).set(id, m.durWeight);
      }
      if (m?.accent === true) (accentAssets ??= new Set()).add(id);
    }
  }
  const fallback = () => scheduleScene(scene, durationMs, geometry, anchors, { ...traced, durWeights });
  if (!(durationMs > 0)) return { events: fallback(), feasibility: null };
  // The minor-prop set (spec step 5): fx marks + emphasis-role assets —
  // punctuation, not payload. Built from the SAME assetMeta map (absent
  // meta or law ⇒ no set ⇒ no compression).
  let minorAssets: Set<string> | undefined;
  if (laws?.minorPropFastReveal && assetMeta) {
    for (const [id, m] of assetMeta) {
      if (id.startsWith("fx-") || m?.role === "emphasis") (minorAssets ??= new Set()).add(id);
    }
  }
  const beats = planBeats(scene, { durationMs, geometry, assetTags, anchors, assetMeta, laws });
  if (beats.length === 0) return { events: fallback(), feasibility: null };
  const compiled = compileBeatsWithReport(beats, scene, durationMs, geometry, traced, durWeights, accentAssets, laws, minorAssets, capacityOptions, anchors, assetMeta);
  // A usable plan always adds the unclaimed work; an empty list here is
  // the degenerate corner (nothing drawable at all) — the fill law's
  // output would be identical, so either path agrees. Take the fallback
  // for one-source consistency.
  if (compiled.events.length === 0) return { events: fallback(), feasibility: null };
  return compiled;
}

// ---------------------------------------------------------------------------
// sceneRequiredClockMs — §4 option 6's number (the authorized extension)
// ---------------------------------------------------------------------------

/**
 * The scene clock the capacity-aware production REQUIRES (WB-03B-S §4
 * option 6): the lead-in + the ordered draw demand (Σ natural motion
 * durations + the negotiated pen-up economics over the FULL item order) +
 * the presentation hold. The caller sets `scene.durationMs` to THIS when
 * it authorizes the natural duration, then re-plans — the scheduler itself
 * never moves an authored clock (the authored-timing law). Returns null
 * when the capacity law does not ride (legacy callers are untouched).
 * PURE.
 */
export function sceneRequiredClockMs(
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  assetTags?: ReadonlyMap<string, readonly string[]>,
  anchors?: WordAnchors,
  assetMeta?: ReadonlyMap<string, AssetBeatMeta>,
  laws?: WhiteboardQualityLaws,
  // WP5 (Issue #120 defect 3) — the required clock's observability floors
  // ride the PROJECT's fps (the same CapacityScheduleOptions the live
  // compile honors), not a hardcoded 24 — at non-24 fps the floors and
  // the required clock diverged from production.
  capacityOptions?: CapacityScheduleOptions
): { requiredClockMs: number; naturalDemandMs: number; travelMs: number; holdMs: number } | null {
  if (!laws?.capacityAwareScheduling || !laws.naturalVelocity) return null;
  if (!(durationMs > 0)) return null;
  const beats = planBeats(scene, { durationMs, geometry, assetTags, anchors, assetMeta, laws });
  if (beats.length === 0) return null;
  const fps = capacityOptions?.fps ?? 24;
  // The item set is duration-independent (the matcher scores mention
  // strength, not the clock) — the SHORT clock's plan names the same work
  // the extended clock would schedule.
  const allItems: CapacityItem[] = [];
  const claimed = claimedKeys(scene);
  for (const beat of beats) {
    for (const key of beat.placementKeys) {
      const pl = scene.placements.find((p2) => placementKey(p2) === key);
      const assetId = pl?.assetId ?? key;
      const scale = pl?.placement.scale ?? 1;
      const geo = geometry.get(assetId);
      if (!geo) continue;
      for (const [pathId, segs] of geo.paths) {
        if (!claimed.has(`${key}::${pathId}`)) {
          const guideMeta = geo.guides?.get(pathId);
          const role = strokeVelocityRoleOf(pathId, assetMeta?.get(assetId)?.role);
          const velRole: StrokeVelocityRole = role === "fill" && !laws.fillSweeps ? "outline" : role;
          allItems.push({
            kind: "path",
            assetId,
            key,
            id: pathId,
            legacyMs: MIN_PATH_MS,
            segs,
            capacity: estimateGuideCapacity(segs, velRole, scale),
            essential: guideMeta?.essential ?? false,
          });
        }
      }
      const texts = TEXT_IDS_BY_ASSET.get(assetId) ?? [];
      for (const textId of texts) {
        if (!claimed.has(`${key}::text:${textId}`)) {
          const chars = TEXT_CHARS_BY_ID.get(`${assetId}::${textId}`) ?? 12;
          allItems.push({ kind: "text", assetId, key, id: textId, legacyMs: Math.max(500, chars * MS_PER_CHAR), essential: false });
        }
      }
    }
  }
  if (allItems.length === 0) return null;
  // The ordered demand: Σ natural + the negotiated pen-up economics over
  // the FULL item order (cross-beat junctions included — the same contact
  // rule the compile rides).
  const neg = negotiateWindow(allItems, {
    windowMs: Number.MAX_SAFE_INTEGER,
    fps,
    holdMs: 0,
    clockExtensionAuthorized: true,
  });
  const effectiveHold = laws.handExit ? Math.max(sceneHoldMs(scene), WB03B_PRESENTATION_HOLD_MS) : sceneHoldMs(scene);
  const travelMs = neg.gapsMs.reduce((a, g) => a + g, 0);
  return {
    requiredClockMs: requiredClockFromDemand({ requiredMs: neg.requiredMs }, effectiveHold),
    naturalDemandMs: neg.requiredMs,
    travelMs,
    holdMs: effectiveHold,
  };
}
