// story.ts — the story-lane planner (scene story + bible + continuity).
//
// Creator-authored scenes win as-is; otherwise the script is ATOMIZED into
// indexed sentence ranges (KB-01R) and split into DURATION-AWARE visual
// compositions: the LLM drafts them against the same budget when a provider
// answers, and a deterministic sentence grouping is the declared fallback.
// The narration guarantee (KB-01R): the model returns ORDERED, CONSECUTIVE,
// NON-OVERLAPPING sentence RANGES plus visual intents — never narration
// text — and the planner reconstructs each scene's narration directly from
// the script's own atoms, so omissions, duplicates, overlaps, reordering,
// unknown indices and invented text are REFUSED with a named reason into
// the declared fallback. The scene count follows the narration's estimated
// speaking time (KB-01) — never a fixed quota: ~7–10 compositions for a
// 60–90s script, ~20–25 for a five-minute script, proportionally more for
// longer narrations, with a justified, declared exception for short/sparse
// scripts. Paragraph boundaries are preserved by the atomizer (the RAW
// script is atomized — collapse() would flatten them away) and ride as the
// strongest seams. The bible palette is chosen deterministically from the
// topic hash over a fixed warm table, and adjacent scenes get an honest,
// light continuity pass (location keyword overlap + wardrobe anchoring).

import type { ContinuityIssue, LaneScene, PlannerOutput, StoryBible } from "../planner-types";
import { LANE_REGISTRY } from "../studio-lanes";
import { chatJson } from "../providers/llm";
import {
  asString,
  clampInt,
  collapse,
  estimateNarrationMs,
  firstWords,
  kenburnsPose,
  sceneShell,
  splitSentences,
  stableHash,
  type PlannerInput,
} from "./index";

const LANE = LANE_REGISTRY.story;

// KB-01R — the adversarial battery's ONLY seam: the provider transport.
// Production never sets this; the default transport is the real chatJson
// gateway call. Tests drive planStory (the actual planner entry point)
// while stubbing ONLY the transport, so every refusal law is exercised
// end-to-end through the planner itself. Callers must clear the override
// in a finally block.
let llmTransportOverride: ((system: string, user: string) => Promise<unknown>) | null = null;

export function setStoryLlmTransportForTests(
  transport: ((system: string, user: string) => Promise<unknown>) | null,
): void {
  llmTransportOverride = transport;
}

const WARM_PALETTE: readonly string[] = [
  "#c77b4a",
  "#e8b64c",
  "#8a5a33",
  "#f2e3c6",
  "#d98f3e",
  "#b5651d",
  "#7a9e7e",
  "#5b4a3f",
  "#e6c79c",
  "#a34a2a",
];

// ---------- the duration budget (KB-01) ----------
//
// ONE estimator sizes the budget AND the scenes: estimateNarrationMs (the
// shared planner estimator, ~380ms/word + 400ms punctuation pause) measures
// the whole script for the budget and each scene for its declared clock —
// the two-clock law holds because both hands read the same instrument.
//
// Pins (the KB-01 brief): a 60–90s script plans ~7–10 compositions and a
// 300s script ~20–25, interpolated in between; above five minutes the
// budget stays proportional (~one composition per 12s of narration) so a
// long documentary is never crushed back into a handful of oversized
// scenes.

/** The target composition count for an estimated narration span (ms). */
export function targetCompositionCount(totalMs: number): number {
  const sec = Math.max(0, totalMs / 1000);
  if (sec <= 90) return clampInt(Math.round(sec / 9), 4, 10);
  if (sec <= 300) return clampInt(Math.round(10 + (sec - 90) / 14), 10, 25);
  // Above the 300s pin the budget stays proportional (~one composition per
  // 12s) but never drops back under the pin's own target — no cliff at the
  // boundary: a 301s script plans ~25 compositions, a 312s script 26.
  return Math.max(25, Math.round(sec / 12));
}

/**
 * The acceptance band a drafted scene plan must land in. Below the band a
 * draft is under-composed (the six-oversized-scenes failure KB-01 removes),
 * above it the plan is shredded past meaning — both fall back to the
 * deterministic splitter, DECLARED, never silently truncated.
 *
 * The optional atom count carries the JUSTIFIED short/sparse-script
 * exception (KB-01R): a plan cannot shred the script past its own atoms —
 * the band collapses to what the source physically supports (never under
 * 1). A full script keeps the strict duration band; a sparse script is
 * never forced to invent compositions it has no sentences for.
 */
export function compositionBand(totalMs: number, atomCount?: number): { min: number; max: number } {
  const sec = Math.max(0, totalMs / 1000);
  const target = targetCompositionCount(totalMs);
  // KB-01's production bands are deliberately narrow: a normal minute-long
  // lesson needs 7–10 visual beats, while a five-minute lesson needs 20–25.
  // Outside those pins, keep a small target±1 tolerance instead of allowing
  // the old, under-composed six-scene loophole back into the validator.
  let min: number;
  let max: number;
  if (sec >= 55 && sec <= 90) {
    min = 7;
    max = 10;
  } else if (sec >= 240 && sec <= 360) {
    min = 20;
    max = 25;
  } else {
    min = Math.max(1, target - 1);
    max = Math.max(min, target + 1);
  }
  if (atomCount !== undefined) {
    if (atomCount < min) {
      // A genuinely sparse source is allowed to use fewer compositions; it
      // must never be forced to invent scenes just to satisfy a duration band.
      min = 1;
      max = Math.max(1, atomCount);
    } else {
      max = Math.max(1, Math.min(max, atomCount));
      min = Math.min(min, max);
    }
  }
  return { min, max };
}

interface SceneDraft {
  narration: string;
  visualIntent: string;
}

interface LlmBible {
  characters: Array<{ name: string; description: string; wardrobe: string }>;
  locations: Array<{ name: string; description: string }>;
}

export async function planStory(input: PlannerInput): Promise<PlannerOutput> {
  const brief = input.brief;
  let llmPass: "full" | "skipped" = "skipped";
  let note = "deterministic duration-aware scene split (declared)";
  let drafts: SceneDraft[] | null = null;
  let llmBible: LlmBible | null = null;

  const creatorScenes = (brief.scenes ?? []).filter((s) => collapse(s.narration).length > 0);
  if (creatorScenes.length > 0) {
    drafts = creatorScenes.map((s) => ({
      narration: collapse(s.narration),
      visualIntent: collapse(s.visualIntent ?? ""),
    }));
    note = `creator-authored scenes used as-is (${drafts.length} scenes); llm pass not required`;
  } else {
    const scriptRaw = brief.script ?? brief.topic ?? "";
    const script = collapse(scriptRaw);
    if (script.length > 0) {
      // The script is atomized BEFORE planning (KB-01R): numbered sentences
      // with their estimated clocks and paragraph-seam flags. The atomizer
      // reads the RAW script — collapse() would flatten the blank lines
      // that carry the paragraph boundaries, and paragraphs are the
      // strongest seams the script itself declares.
      const atoms = atomizeNarration(scriptRaw);
      const scriptMs = estimateNarrationMs(script);
      const target = targetCompositionCount(scriptMs);
      const band = compositionBand(scriptMs, atoms.length);
      const atomList = atoms.map((a) => `${a.index}: ${a.text}`).join("\n");
      const system = [
        `You are the story-lane planner for Ibismuh Studio.`,
        `The script arrives atomized into numbered sentences (index: text). Split it into about ${target} visual compositions (between ${band.min} and ${band.max}), sized to the narration's natural sentence boundaries and shifts of subject, action or setting.`,
        `Reply with ONLY JSON (no prose, no fences):`,
        `{"scenes":[{"first":0,"last":2,"visualIntent":"..."}],"characters":[{"name":"...","description":"...","wardrobe":"..."}],"locations":[{"name":"...","description":"..."}]}`,
        `Each scene names an INCLUSIVE first..last range of sentence indices. The ranges must be ordered, consecutive and non-overlapping, and together cover every sentence exactly once — 0 through the last index. Nothing dropped, nothing duplicated, nothing reordered, nothing outside the script.`,
        `Do NOT write narration text: the planner reconstructs each scene's narration directly from the script's own sentences — the answer never paraphrases or invents script words.`,
        `visualIntent is an image prompt (subject, setting, mood, lighting) for the scene's sentences; location names the setting for continuity.`,
      ].join(" ");
      const user = [
        brief.topic ? `Topic: ${brief.topic}` : "",
        input.tone ? `Tone: ${input.tone}` : "",
        brief.characterName ? `Lead character: ${brief.characterName}` : "",
        brief.characterDescription ? `Character description: ${brief.characterDescription}` : "",
        `Script sentences (index: text):\n${atomList}`,
      ]
        .filter(Boolean)
        .join("\n");
      const raw = llmTransportOverride
        ? await llmTransportOverride(system, user)
        : await chatJson<unknown>(system, user);
      const validated = validateLlmStory(raw, band, atoms);
      if (validated.ok) {
        drafts = validated.scenes;
        llmBible = validated.bible;
        llmPass = "full";
        note = `llm scene plan accepted (${drafts.length} scenes, budget ${band.min}-${band.max}, narration reconstructed from ${atoms.length} script sentences)`;
      } else {
        note = `llm scene plan rejected: ${validated.reason} — deterministic duration-aware split (declared)`;
      }
    }
    if (drafts === null) {
      drafts = deterministicScenes(scriptRaw);
    }
  }

  const scenes: LaneScene[] = drafts.map((d, i) => ({
    ...sceneShell(i, d.narration, d.visualIntent || `editorial illustration: ${firstWords(d.narration, 12)}`),
    // Preserve the deterministic planner's established camera contract. The
    // shot-aware plan is used when a Visual Director pass supplied concrete
    // briefs; creator-authored and offline fallback scenes remain unchanged.
    camera: llmPass === "full" ? kenburnsPose(i, `${d.visualIntent} ${d.narration}`, input.aspect) : kenburnsPose(i),
  }));

  return {
    lane: "story",
    scenes,
    storyBible: buildBible(input, llmBible),
    continuity: buildContinuity(scenes, brief.characterName),
    fallback: {
      mode: "kenburns",
      reason: "no footage or rig guarantee at plan time — Smart Motion kenburns is the lane's declared default",
    },
    plannerMeta: { planner: LANE.planner, llmPass, note },
  };
}

/**
 * The LLM plan validator (KB-01 + KB-01R): structural validity inside the
 * SAME duration budget the deterministic splitter follows, and the
 * narration-completeness law — the answer names ordered, consecutive,
 * non-overlapping SENTENCE RANGES over the atomized script and together
 * they cover every atom exactly once. Omissions, duplicates, overlaps,
 * reordering, unknown indices and invented text are refused WITH A NAMED
 * REASON; each scene's narration is reconstructed directly from the
 * source's atoms. No silent truncation — every refusal names its reason so
 * the declared fallback note can carry it.
 */
export function validateLlmStory(
  raw: unknown,
  band: { min: number; max: number },
  atoms: readonly NarrationAtom[],
): { ok: true; scenes: SceneDraft[]; bible: LlmBible } | { ok: false; reason: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "the answer is not a JSON object" };
  }
  const doc = raw as Record<string, unknown>;
  // No cap-slice and no silent row-dropping: a non-object row is itself a
  // named refusal, and an out-of-band count is REFUSED (never truncated
  // into a silently losing plan).
  const rows = Array.isArray(doc.scenes) ? doc.scenes : [];
  for (const [i, row] of rows.entries()) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      return { ok: false, reason: `scene ${i + 1} is not an object` };
    }
  }
  const typed = rows as Record<string, unknown>[];
  if (typed.length < band.min) {
    return { ok: false, reason: `only ${typed.length} scene(s) — under the duration budget (min ${band.min})` };
  }
  if (typed.length > band.max) {
    return { ok: false, reason: `${typed.length} scenes — over the duration budget (max ${band.max})` };
  }
  const scenes: SceneDraft[] = [];
  let cursor = 0;
  for (const [i, row] of typed.entries()) {
    const first = row.first;
    const last = row.last;
    if (
      typeof first !== "number" || !Number.isInteger(first) ||
      typeof last !== "number" || !Number.isInteger(last) ||
      first > last
    ) {
      return { ok: false, reason: `scene ${i + 1} names a malformed sentence range (first=${JSON.stringify(first)}, last=${JSON.stringify(last)})` };
    }
    if (first < 0 || last >= atoms.length) {
      return { ok: false, reason: `scene ${i + 1} names an unknown sentence index — the script has ${atoms.length} sentences` };
    }
    if (first < cursor) {
      return { ok: false, reason: `scene ${i + 1} reorders or overlaps the sentence ranges — the next range must open at sentence ${cursor}` };
    }
    if (first > cursor) {
      return { ok: false, reason: `scene ${i + 1} skips sentences ${cursor}-${first - 1} — the narration would be missing` };
    }
    const visualIntent = asString(row.visualIntent);
    if (visualIntent === null || collapse(visualIntent).length === 0) {
      return { ok: false, reason: `scene ${i + 1} carries no visual intent` };
    }
    // THE NARRATION IS THE SOURCE'S OWN WORDS: reconstructed from the
    // script's atoms, never read from the answer — an invented narration
    // field cannot reach the plan.
    scenes.push({
      narration: collapse(atoms.slice(first, last + 1).map((a) => a.text).join(" ")),
      visualIntent: collapse(visualIntent),
    });
    cursor = last + 1;
  }
  if (cursor !== atoms.length) {
    return { ok: false, reason: `the plan stops at sentence ${cursor - 1} — sentences ${cursor}-${atoms.length - 1} are uncovered (missing narration)` };
  }
  const characters = (Array.isArray(doc.characters) ? doc.characters : [])
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x))
    .slice(0, 4)
    .map((c) => ({ name: asString(c.name), description: asString(c.description) ?? "", wardrobe: asString(c.wardrobe) ?? "" }))
    .filter((c): c is { name: string; description: string; wardrobe: string } => c.name !== null)
    .map((c) => ({ name: c.name, description: c.description, wardrobe: c.wardrobe }));
  const locations = (Array.isArray(doc.locations) ? doc.locations : [])
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x))
    .slice(0, 6)
    .map((l) => ({ name: asString(l.name), description: asString(l.description) ?? "" }))
    .filter((l): l is { name: string; description: string } => l.name !== null)
    .map((l) => ({ name: l.name, description: l.description }));
  return { ok: true, scenes, bible: { characters, locations } };
}

function buildBible(input: PlannerInput, llmBible: LlmBible | null): StoryBible {
  const brief = input.brief;
  const characters: StoryBible["characters"] = [];
  if (brief.characterName) {
    characters.push({
      id: "c1",
      name: brief.characterName,
      description: collapse(brief.characterDescription ?? "") || "story host",
      wardrobe: "signature outfit, consistent across scenes",
    });
  }
  for (const c of llmBible?.characters ?? []) {
    if (characters.some((k) => k.name.toLowerCase() === c.name.toLowerCase())) continue;
    characters.push({
      id: `c${characters.length + 1}`,
      name: c.name,
      description: c.description || "supporting character",
      wardrobe: c.wardrobe || "unspecified (verify consistency)",
    });
  }
  const locations = (llmBible?.locations ?? []).map((l, i) => ({
    id: `l${i + 1}`,
    name: l.name,
    description: l.description,
  }));
  const start = stableHash(brief.topic || "ibismuh") % WARM_PALETTE.length;
  const palette: string[] = [];
  for (let i = 0; i < 5; i++) palette.push(WARM_PALETTE[(start + i) % WARM_PALETTE.length]);
  return { characters, locations, palette, style: "cinematic editorial" };
}

// ---------- continuity (light, honest, adjacent-scene comparison) ----------

const STOPWORDS = new Set([
  "the", "and", "with", "from", "that", "this", "into", "over", "under", "then",
  "when", "while", "their", "they", "have", "will", "your", "scene", "setting",
  "editorial", "illustration", "lighting", "mood", "shows", "frame",
]);

function keywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return new Set(words);
}

function buildContinuity(scenes: LaneScene[], characterName?: string): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (let i = 0; i < scenes.length - 1; i++) {
    const a = keywords(scenes[i].visualIntent);
    const b = keywords(scenes[i + 1].visualIntent);
    const shared = [...a].filter((w) => b.has(w));
    if (shared.length === 0) {
      issues.push({
        sceneRef: scenes[i + 1].id,
        kind: "location",
        severity: "info",
        message: `scene ${scenes[i].id} → ${scenes[i + 1].id} setting change; verify continuity`,
      });
    }
  }
  if (characterName && scenes.length > 0) {
    const wardrobeMentioned = scenes.some((s) =>
      /wear|outfit|wardrobe|jacket|coat|dress|shirt|suit|hat|uniform/i.test(`${s.narration} ${s.visualIntent}`),
    );
    if (!wardrobeMentioned) {
      issues.push({
        sceneRef: scenes[0].id,
        kind: "wardrobe",
        severity: "info",
        message: `no scene anchors ${characterName}'s wardrobe — add a wardrobe cue for visual consistency`,
      });
    }
  }
  return issues;
}

// ---------- the deterministic duration-aware splitter (KB-01) ----------

/** Temporal/subject-shift cues that mark a preferred seam BEFORE a
 *  sentence (a closed, honest list — the receipt names the rule). */
const SEAM_CUES: readonly string[] = [
  "then", "now", "suddenly", "meanwhile", "later", "finally", "next",
  "however", "afterward", "afterwards", "eventually", "instead",
  "someday", "today", "tonight", "yesterday", "soon",
];

function startsWithCue(text: string): boolean {
  const words = text
    .toLowerCase()
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w.replace(/[^a-z]/g, ""));
  return words.some((w) => SEAM_CUES.includes(w));
}

/** One narration atom: an unbreakable span with its estimated speaking
 *  time and its strong-seam flag (a paragraph boundary opens a new
 *  subject/setting — the strongest seam the script itself declares). */
interface BeatAtom {
  text: string;
  ms: number;
  seam: boolean;
}

function beatAtoms(script: string): BeatAtom[] {
  const paragraphs = script
    .split(/\n{2,}/)
    .map((p) => collapse(p))
    .filter((p) => p.length > 0);
  const atoms: BeatAtom[] = [];
  for (const [pi, paragraph] of paragraphs.entries()) {
    const sentences = splitSentences(paragraph);
    for (const [si, s] of sentences.entries()) {
      atoms.push({ text: s, ms: estimateNarrationMs(s), seam: pi > 0 && si === 0 });
    }
  }
  // A script with almost no sentence punctuation still deserves beats —
  // the classic lane's proven clause fallback, with the punctuation KEPT
  // (coverage is byte-exact after whitespace normalization).
  if (atoms.length < 2) {
    const clauses: BeatAtom[] = [];
    for (const atom of atoms) {
      for (const part of atom.text.match(/[^,;:]+[,;:]?/g) ?? [atom.text]) {
        const text = part.trim();
        if (text.length > 0) clauses.push({ text, ms: estimateNarrationMs(text), seam: false });
      }
    }
    if (clauses.length > atoms.length) return clauses;
  }
  return atoms;
}

/** The indexed view of the atomized script (KB-01R): the planner's shared
 *  source of truth. The LLM protocol names SENTENCE RANGES over these atoms
 *  and every scene's narration is reconstructed from them — the delivered
 *  narration is the script's own words, covered exactly once. Paragraph
 *  boundaries ride as seam flags (the strongest declared seams). */
export interface NarrationAtom {
  index: number;
  text: string;
  ms: number;
  seam: boolean;
}

/** Atomize a RAW script (uncollapsed — paragraph blank lines must survive)
 *  into indexed, ordered atoms. Same script → same atoms, byte for byte. */
export function atomizeNarration(script: string): NarrationAtom[] {
  return beatAtoms(script).map((atom, index) => ({ index, text: atom.text, ms: atom.ms, seam: atom.seam }));
}

/**
 * The duration-aware beat splitter — the story lane's deterministic
 * fallback (KB-01). Sentences are the atoms (natural boundaries);
 * paragraph boundaries and temporal cues are the preferred seams. The walk
 * fills each composition to its share of the script's estimated speaking
 * time, closes at a seam once the window is mostly spent, hard-closes on
 * overflow, and rebalances onto the budget target by merging the leanest
 * adjacent pair or splitting the heaviest multi-atom scene at its
 * time-midpoint — never mid-atom. Same script → same plan (deterministic);
 * the atoms joined in order re-cover the script exactly once (whitespace
 * normalization aside).
 */
export function splitNarrationBeats(script: string): string[] {
  const atoms = beatAtoms(script);
  if (atoms.length === 0) return [];
  const totalMs = atoms.reduce((sum, a) => sum + a.ms, 0);
  const target = Math.min(targetCompositionCount(totalMs), atoms.length);
  if (target <= 1) return [atoms.map((a) => a.text).join(" ")];

  const windowMs = totalMs / target;

  // The walk: one composition at a time. `canClose` keeps ≥1 atom for
  // every scene still to open, so the target stays reachable.
  let groups: string[][] = [];
  let current: string[] = [];
  let currentMs = 0;
  for (let i = 0; i < atoms.length; i++) {
    const atom = atoms[i];
    current.push(atom.text);
    currentMs += atom.ms;
    if (i === atoms.length - 1) break;
    const next = atoms[i + 1];
    const canClose = target - (groups.length + 1) <= atoms.length - (i + 1);
    const seamNow = next.seam || startsWithCue(next.text);
    const spent = currentMs >= windowMs;
    const mostlySpent = currentMs >= windowMs * 0.85;
    const overfull = currentMs >= windowMs * 1.5;
    if (canClose && (overfull || (seamNow ? mostlySpent : spent))) {
      groups.push(current);
      current = [];
      currentMs = 0;
    }
  }
  if (current.length > 0) groups.push(current);

  const groupMs = (group: string[]): number =>
    group.reduce((sum, text) => sum + estimateNarrationMs(text), 0);

  // Rebalance onto the budget target (deterministic): merge the leanest
  // adjacent pair while over target; split the heaviest multi-atom scene
  // at its time-midpoint while under target.
  while (groups.length > target) {
    let best = -1;
    let bestMs = Number.POSITIVE_INFINITY;
    for (let i = 0; i < groups.length - 1; i++) {
      const pairMs = groupMs(groups[i]) + groupMs(groups[i + 1]);
      if (pairMs < bestMs) {
        bestMs = pairMs;
        best = i;
      }
    }
    if (best < 0) break;
    groups = [
      ...groups.slice(0, best),
      [...groups[best], ...groups[best + 1]],
      ...groups.slice(best + 2),
    ];
  }
  while (groups.length < target) {
    let best = -1;
    let bestMs = -1;
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].length < 2) continue;
      const ms = groupMs(groups[i]);
      if (ms > bestMs) {
        bestMs = ms;
        best = i;
      }
    }
    if (best < 0) break;
    const group = groups[best];
    const half = groupMs(group) / 2;
    let acc = 0;
    let cut = 1;
    for (let j = 0; j < group.length - 1; j++) {
      acc += estimateNarrationMs(group[j]);
      if (acc >= half) {
        cut = j + 1;
        break;
      }
    }
    groups = [
      ...groups.slice(0, best),
      group.slice(0, cut),
      group.slice(cut),
      ...groups.slice(best + 1),
    ];
  }

  return groups.map((group) => group.join(" "));
}

function deterministicScenes(script: string): SceneDraft[] {
  const beats = splitNarrationBeats(script);
  if (beats.length === 0) return [];
  return beats.map((narration) => ({ narration, visualIntent: "" }));
}
