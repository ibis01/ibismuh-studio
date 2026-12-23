// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the Semantic Beat Compiler).
//
// WHAT THIS IS: the mandate's Phase A — proposition-level visual planning.
// The keyword rule table (whiteboard-planner.ts) picks ICONS; this compiler
// plans MEANING: it segments the narration into sentences, extracts the
// entities, processes, relationships and learning objectives each sentence
// carries, resolves references to previously introduced entities, builds a
// validated dependency graph, selects each proposition's representation,
// associates every essential proposition with visual requirements, assigns
// timing windows from measured (or honestly-estimated) narration, and
// compiles the whole graph into beats the story graph, the composition
// director and the quality gate consume.
//
// LAWS (pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · PURE — same narration + pack → the same plan, byte-for-byte. No
//     clock, no randomness, no fs, no network.
//   · TOPIC-AGNOSTIC — the compiler never names a topic. Packs (semantic-
//     packs.ts) are DATA; the generic planner handles unknown narrations
//     with a concept lexicon. The photosynthesis benchmark storyboard is a
//     COMPILE-TIME DERIVATION of its narration, never a hardcoded row.
//   · PROPOSITION COVERAGE — every meaningful sentence produces a beat
//     with visual requirements; an entire explanation never collapses
//     into one generic keyword asset (the failure that motivated this
//     module — see the negative regression in the test battery).
//   · ENTITY REUSE — a repeated concept references the SAME entity node;
//     the planner never re-boards duplicate icons for one concept.
//   · FAIL-CLOSED VALIDATION — dangling references and dependency cycles
//     refuse compilation with named diagnostics; the gate (semantic-
//     quality-gate.ts) is the render-time consumer of the same laws.
//   · HONEST TIMING — measured/provider spans are used verbatim; absent
//     measurement is labeled `estimated` and never presented as aligned.
//
// The beats compile into the EXISTING WhiteboardProject grammar downstream
// (semantic-scaffold.ts) — this module never invents a second timeline.

import { splitSentences, estimateNarrationMs, words } from "../render-kernel/text";
import { entityMatcher, matchSemanticPack, SEMANTIC_PACKS, type SemanticActSpec, type SemanticPack } from "./semantic-packs";
import {
  type SemanticEntityAnchor,
  type NarrationSpan,
  type NarrationTimingSource,
  type RelationshipKind,
  type SemanticAct,
  type SemanticBeat,
  type StoryGraphEntity,
  type VisualRelationship,
  type VisualRequirement,
  type SemanticPlan,
} from "./semantic-contracts";

// ---------------------------------------------------------------------------
// Narration segmentation
// ---------------------------------------------------------------------------

/** One segmented narration unit: a sentence (the kernel's own split), with
 *  its word span inside the full narration (the timing proportion's base). */
export interface NarrationSentence {
  index: number;
  text: string;
  wordCount: number;
  /** Word offset of this sentence inside words(narration). */
  wordOffset: number;
}

/** Segment the narration into sentences with word spans. The kernel's
 *  splitSentences is the ONE splitter; word offsets ride the kernel's
 *  own tokenization (words()). PURE. */
export function segmentNarration(narration: string): NarrationSentence[] {
  const text = narration.replace(/\s+/g, " ").trim();
  const sentences = splitSentences(text);
  const all = words(text);
  let cursor = 0;
  const out: NarrationSentence[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i].trim();
    if (!sentence) continue;
    const wc = words(sentence).length || 1;
    out.push({ index: out.length, text: sentence, wordCount: wc, wordOffset: cursor });
    cursor += wc;
  }
  // Degenerate guard: the sentence splitter returned nothing usable.
  if (out.length === 0 && text) {
    out.push({ index: 0, text, wordCount: Math.max(1, all.length), wordOffset: 0 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Relation patterns — the verb classes (deterministic, ordered first-win)
// ---------------------------------------------------------------------------

/** One verb class: the relationship kind it extracts and the concept tag
 *  it stamps the proposition with. Checked in order; first match wins. */
const RELATION_PATTERNS: readonly { re: RegExp; kind: RelationshipKind; tag: string }[] = [
  { re: /\b(?:takes? in|absorbs?|sucks? up|draws? up|intakes?)\b/i, kind: "enters", tag: "intake" },
  { re: /\b(?:enters?|comes? into|sneaks? into)\b/i, kind: "enters", tag: "intake" },
  { re: /\b(?:travels?|moves?|flows?|rises?|climbs?|goes up|passes? through)\b/i, kind: "flows-to", tag: "transport" },
  { re: /\b(?:releases?|gives? off|emits?|lets? out|sends? out|puff out)\b/i, kind: "exits", tag: "release" },
  { re: /\b(?:exits?|leaves? the)\b/i, kind: "exits", tag: "release" },
  { re: /\b(?:powers?|drives?|enables?|allows|fuels?|kickstarts?)\b/i, kind: "causes", tag: "causation" },
  { re: /\b(?:captures?|catches?|traps?|soaks? up)\b/i, kind: "connects", tag: "capture" },
  { re: /\b(?:combines?|joins?|mixes?)\b/i, kind: "transforms", tag: "transform" },
  { re: /\b(?:transforms?|converts?|turns? into|changes? into|becomes?)\b/i, kind: "transforms", tag: "transform" },
  { re: /\b(?:makes?|produces?|creates?|generates?|forms?)\b/i, kind: "transforms", tag: "transform" },
  { re: /\b(?:evaporat(?:es?|ion))\b/i, kind: "transforms", tag: "evaporation" },
  { re: /\b(?:condensat(?:es?|ion))\b/i, kind: "transforms", tag: "condensation" },
  { re: /\b(?:depends? on|needs?|requires?)\b/i, kind: "depends-on", tag: "dependency" },
  { re: /\b(?:part of|belongs to)\b/i, kind: "part-of", tag: "structure" },
  { re: /\b(?:compared? to|unlike|versus|whereas)\b/i, kind: "compares", tag: "comparison" },
  { re: /\b(?:contains?|includes?|has|holds?)\b/i, kind: "contains", tag: "structure" },
];

function relationKindsOf(sentence: string): { kind: RelationshipKind; tag: string }[] {
  const out: { kind: RelationshipKind; tag: string }[] = [];
  for (const p of RELATION_PATTERNS) {
    if (p.re.test(sentence)) out.push({ kind: p.kind, tag: p.tag });
  }
  return out;
}

const RECAP_RE = /\b(?:in short|in summary|summar|the takeaway|to recap|all together|put it all|whole process|that is|that's)\b/i;

// ---------------------------------------------------------------------------
// Entity mention extraction + reference resolution
// ---------------------------------------------------------------------------

/** One entity mention inside one sentence. */
export interface EntityMention {
  entityId: string;
  sentenceIndex: number;
  /** How the mention resolved (explicit word, pronoun, part, or recap). */
  via: "word" | "pronoun" | "part";
  /** The matched word form (traceability). */
  matched: string;
  /** The character offset of the mention inside the sentence (the
   *  grammatical-subject anchor: the LAST mention before a verb is the
   *  sentence's head subject). */
  matchIndex: number;
}

/** Resolve the entity mentions of one sentence. Deterministic coreference:
 *  "it/its" → the pack's protagonist; "them/they" → the previous
 *  sentences' entity set; unmatched forms fall through. PURE. */
export function resolveMentions(
  sentence: NarrationSentence,
  pack: SemanticPack | null,
  genericEntities: readonly GenericEntitySpec[],
  previousSentenceEntities: string[]
): EntityMention[] {
  const mentions: EntityMention[] = [];
  const specs: { id: string; re: RegExp | null; via: EntityMention["via"] }[] = [];
  if (pack) {
    for (const spec of pack.entities) {
      const re = entityMatcher(spec);
      if (re) specs.push({ id: spec.id, re, via: "word" });
    }
  } else {
    for (const g of genericEntities) {
      const re = wordListRegex(g.forms);
      if (re) specs.push({ id: g.id, re, via: "word" });
    }
  }
  const seen = new Set<string>();
  for (const s of specs) {
    const m = s.re?.exec(sentence.text);
    if (m) {
      mentions.push({ entityId: s.id, sentenceIndex: sentence.index, via: s.via, matched: m[0].toLowerCase(), matchIndex: m.index });
      seen.add(s.id);
    }
  }
  // Pronoun resolution (pack mode only — generic narration rarely earns it
  // and an unresolved pronoun is the honest outcome there).
  if (pack) {
    const itMatch = /\b(?:it|its)\b/i.exec(sentence.text);
    if (itMatch && !seen.has(pack.primaryEntityId)) {
      mentions.push({ entityId: pack.primaryEntityId, sentenceIndex: sentence.index, via: "pronoun", matched: "it", matchIndex: itMatch.index });
      seen.add(pack.primaryEntityId);
    }
    const themMatch = /\b(?:them|they|these)\b/i.exec(sentence.text);
    if (themMatch) {
      for (const id of previousSentenceEntities) {
        if (!seen.has(id)) {
          mentions.push({ entityId: id, sentenceIndex: sentence.index, via: "pronoun", matched: "them", matchIndex: themMatch.index });
          seen.add(id);
        }
      }
    }
  }
  // Mentions return in TEXT ORDER (pronouns ride at their real positions);
  // the subject resolution and the flow-source scan depend on the order.
  mentions.sort((a, b) => a.matchIndex - b.matchIndex);
  return mentions;
}

// ---------------------------------------------------------------------------
// The generic concept lexicon (unknown topics — the honest fallback)
// ---------------------------------------------------------------------------

/** One generic entity: a common educational concept → library asset.
 *  Deliberately COMPACT: the generic planner is the fallback lane, not a
 *  second rule table to maintain. */
export interface GenericEntitySpec {
  id: string;
  name: string;
  forms: string[];
  assetId: string;
  concepts: string[];
}

const GENERIC_ENTITY_TABLE: readonly GenericEntitySpec[] = [
  { id: "money", name: "Money", forms: ["money", "dollar", "cost", "price", "budget"], assetId: "coin", concepts: ["money"] },
  { id: "growth", name: "Growth", forms: ["growth", "growing", "increase", "rise"], assetId: "arrow-growth", concepts: ["growth"] },
  { id: "data", name: "Data", forms: ["data", "chart", "statistic", "percent", "number"], assetId: "bar-chart", concepts: ["data"] },
  { id: "idea", name: "Idea", forms: ["idea", "innovation", "invent", "insight"], assetId: "lightbulb", concepts: ["idea"] },
  { id: "world", name: "World", forms: ["world", "global", "internet", "country"], assetId: "globe", concepts: ["world"] },
  { id: "time", name: "Time", forms: ["time", "deadline", "minute", "hour", "fast", "slow"], assetId: "clock", concepts: ["time"] },
  { id: "computer", name: "Computer", forms: ["computer", "laptop", "software", "digital"], assetId: "computer-screen", concepts: ["computer"] },
  { id: "phone", name: "Phone", forms: ["phone", "smartphone", "mobile"], assetId: "smartphone-wb", concepts: ["phone"] },
  { id: "robot", name: "Robot", forms: ["robot", "automation", "artificial intelligence", "machine"], assetId: "robot-head", concepts: ["robot"] },
  { id: "cloud-server", name: "Cloud", forms: ["cloud", "hosting", "server", "backup"], assetId: "cloud-server", concepts: ["cloud"] },
  { id: "network", name: "Network", forms: ["wifi", "wireless", "signal", "network", "bandwidth"], assetId: "wifi-waves", concepts: ["network"] },
  { id: "mechanism", name: "Mechanism", forms: ["gear", "engine", "motor", "mechanism"], assetId: "gear-cog", concepts: ["mechanism"] },
  { id: "research", name: "Research", forms: ["search", "research", "inspect", "examine", "study"], assetId: "magnifier", concepts: ["research"] },
  { id: "goal", name: "Goal", forms: ["target", "goal", "objective", "aim"], assetId: "target-wb", concepts: ["goal"] },
  { id: "tree", name: "Tree", forms: ["tree", "forest", "wood"], assetId: "tree-oak", concepts: ["tree"] },
  { id: "water", name: "Water", forms: ["water", "droplet", "liquid"], assetId: "droplet", concepts: ["water"] },
  { id: "sun", name: "Sun", forms: ["sun", "sunlight", "shine"], assetId: "sun-nature", concepts: ["energy"] },
  { id: "home", name: "Home", forms: ["home", "house", "family"], assetId: "home-house", concepts: ["home"] },
  { id: "cycle", name: "Cycle", forms: ["cycle", "loop", "repeat"], assetId: "arrow-loop", concepts: ["cycle"] },
  { id: "book", name: "Book", forms: ["book", "read", "chapter"], assetId: "open-book", concepts: ["book"] },
  { id: "school", name: "School", forms: ["school", "classroom", "lesson", "student"], assetId: "blackboard-wb", concepts: ["school"] },
  { id: "heart", name: "Heart", forms: ["heart", "cardio"], assetId: "heart-anatomy", concepts: ["heart"] },
  { id: "lungs", name: "Lungs", forms: ["lung", "lungs", "breath", "breathing"], assetId: "lungs-pair", concepts: ["lungs"] },
  { id: "energy-spark", name: "Energy", forms: ["energy", "power", "spark"], assetId: "spark", concepts: ["energy"] },
  { id: "check", name: "Check", forms: ["check", "verify", "correct", "proven", "safe"], assetId: "check-badge", concepts: ["check"] },
  { id: "rocket", name: "Launch", forms: ["launch", "start", "begin", "pilot"], assetId: "rocket", concepts: ["launch"] },
  { id: "team", name: "Team", forms: ["team", "partner", "collaborat", "handshake"], assetId: "handshake-arms", concepts: ["team"] },
  { id: "alert", name: "Alert", forms: ["alert", "warning", "risk", "danger"], assetId: "warning-triangle", concepts: ["alert"] },
];

function wordListRegex(forms: string[]): RegExp | null {
  const cleaned = forms
    .map((f) => f.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .filter((f) => f.length > 0);
  if (cleaned.length === 0) return null;
  return new RegExp(`\\b(?:${cleaned.join("|")})\\b`, "i");
}

export const GENERIC_ENTITIES: readonly GenericEntitySpec[] = GENERIC_ENTITY_TABLE;

// ---------------------------------------------------------------------------
// Act (scene) assignment
// ---------------------------------------------------------------------------

function actTagsOf(mentions: EntityMention[], relations: { kind: RelationshipKind; tag: string }[], pack: SemanticPack | null, genericEntities: readonly GenericEntitySpec[]): string[] {
  const tags = new Set<string>();
  const conceptOf = (entityId: string): string[] => {
    if (pack) return pack.entities.find((e) => e.id === entityId)?.concepts ?? [];
    return genericEntities.find((e) => e.id === entityId)?.concepts ?? [];
  };
  // Pronoun-resolved mentions are REFERENCES, not topical signals — they
  // do not route the act (the "them" of a combining clause would
  // otherwise drag the production act back to the inputs act).
  for (const m of mentions) {
    if (m.via === "pronoun") continue;
    for (const c of conceptOf(m.entityId)) tags.add(c);
  }
  for (const r of relations) tags.add(r.tag);
  return [...tags];
}

/** Best-match act selection: the act with the most tag overlap wins; ties
 *  go to the EARLIEST act (deterministic). Recap/conclusion clauses route
 *  to the final act when it is a summary (the mandate's coherent close). */
function selectAct(
  tags: string[],
  acts: SemanticActSpec[],
  isFinalSentence: boolean,
  isRecap: boolean,
  mentionCount: number,
  hasRelation: boolean
): SemanticActSpec | null {
  if (acts.length === 0) return null;
  const last = acts[acts.length - 1];
  if (last.representation === "summary" && (isFinalSentence || isRecap)) return last;
  let best = acts[0];
  let bestOverlap = -1;
  for (const act of acts) {
    const overlap = act.conceptTags.filter((t) => tags.includes(t)).length;
    if (overlap > bestOverlap) {
      best = act;
      bestOverlap = overlap;
    }
  }
  // A clause that names ONLY known entities with no relation and no act
  // affinity rides the intro act (an entity-reintroduction, not new work).
  if (bestOverlap === 0 && mentionCount > 0 && !hasRelation) return acts[0];
  return best;
}

// ---------------------------------------------------------------------------
// The compiler
// ---------------------------------------------------------------------------

export interface CompileSemanticPlanInput {
  /** The approved narration (scene-format: one narration blob, or per-scene
   *  texts joined — the compiler segments on sentence boundaries). */
  narration: string;
  /** The topic (the pack matcher's secondary signal; optional). */
  topic?: string;
  /** Measured/provider narration spans (sentence level preferred). When
   *  absent the compiler estimates and LABELS the windows degraded. */
  narrationSpans?: NarrationSpan[];
  /** Force a pack (tests, benchmarks); absent = match by narration. */
  packId?: string;
  /** Suppressed diagnostics below this count stay warnings (reserved). */
  maxBeats?: number;
}

export interface CompileSemanticPlanOutput {
  plan: SemanticPlan;
  /** The pack used (null = generic planner). */
  pack: SemanticPack | null;
}

interface BeatDraft {
  sentenceIndex: number;
  text: string;
  mentions: EntityMention[];
  relations: { kind: RelationshipKind; tag: string }[];
  actKey: string;
  tags: string[];
  isRecap: boolean;
}

/** Compile the narration into a validated semantic plan. Throws NEVER:
 *  every failure lands in `plan.diagnostics` + `plan.unresolvedEntities`
 *  (the quality gate refuses on them — one refusal surface, not two). */
export function compileSemanticPlan(input: CompileSemanticPlanInput): CompileSemanticPlanOutput {
  const diagnostics: string[] = [];
  const sentences = segmentNarration(input.narration);
  if (sentences.length === 0) {
    return {
      pack: null,
      plan: emptyPlan(input, diagnostics, "empty narration"),
    };
  }

  // 1. Pack matching (the topic nudges, the narration decides).
  const pack =
    (input.packId ? SEMANTIC_PACKS.find((p) => p.id === input.packId) ?? null : null) ??
    matchSemanticPack(input.narration + (input.topic ? " " + input.topic : ""));

  const genericEntities = GENERIC_ENTITIES;

  // 2. Sentence walk: mentions + relations + act routing.
  const drafts: BeatDraft[] = [];
  let prevEntities: string[] = [];
  let prev2Entities: string[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    // "them/they" spans the previous TWO sentences (the inputs list sits
    // one sentence before the combining clause that refers to it).
    const mentions = resolveMentions(s, pack, genericEntities, [...new Set([...prev2Entities, ...prevEntities])]);
    const relations = relationKindsOf(s.text);
    const tags = actTagsOf(mentions, relations, pack, genericEntities);
    const isFinal = i === sentences.length - 1;
    const isRecap =
      (RECAP_RE.test(s.text) && mentions.length > 0) ||
      (mentions.length >= 2 && relations.length === 0 && i >= Math.floor(sentences.length * 2 / 3));
    const acts: SemanticActSpec[] = pack
      ? pack.acts
      : genericActs(sentences.length);
    const act = selectAct(tags, acts, isFinal, isRecap, mentions.length, relations.length > 0);
    drafts.push({
      sentenceIndex: i,
      text: s.text,
      mentions,
      relations,
      actKey: act?.key ?? acts[0]?.key ?? "act-001",
      tags,
      isRecap,
    });
    prev2Entities = prevEntities;
    prevEntities = mentions.map((m) => m.entityId);
  }

  // 3. Act instantiation (order of first appearance — deterministic).
  const acts: SemanticActSpec[] = pack ? pack.acts : genericActs(sentences.length);
  const usedKeys: string[] = [];
  for (const d of drafts) {
    if (!usedKeys.includes(d.actKey)) usedKeys.push(d.actKey);
  }
  const actByKey = new Map(acts.map((a) => [a.key, a]));
  const semanticActs: SemanticAct[] = usedKeys.map((key, i) => {
    const spec = actByKey.get(key) ?? acts[0];
    return {
      id: `act-${String(i + 1).padStart(3, "0")}`,
      title: spec.title,
      representation: spec.representation,
      learningObjective: spec.learningObjective,
      conceptTags: spec.conceptTags,
      startMs: 0,
      endMs: 0,
    };
  });
  const draftActId = new Map<string, string>();
  usedKeys.forEach((key, i) => draftActId.set(key, semanticActs[i].id));

  // 4. Entity registry: introduction order = first mention order.
  interface EntityRec {
    id: string;
    name: string;
    assetId: string | null;
    resolution: "exact" | "alias" | "concept" | "composition" | "primitive" | "unresolved";
    introducedBeat: string;
    lastBeat: string | null;
    beats: string[];
    scenes: string[];
    concepts: string[];
    anchors: SemanticEntityAnchor[];
    parts: { id: string; role: string; assetId?: string; anchor?: string; scale?: number }[];
    labelEmphasis: boolean;
    partOf: string | null;
    primitiveLabel: string | null;
  }
  const entities = new Map<string, EntityRec>();
  const mentionEntityIds = new Set<string>();
  for (const d of drafts) for (const m of d.mentions) mentionEntityIds.add(m.entityId);
  // Pack entities that relationships or parts will reference join the
  // universe too (the protagonist + partOf parents).
  if (pack) {
    for (const spec of pack.entities) {
      if (spec.id === pack.primaryEntityId || spec.partOf !== undefined) mentionEntityIds.add(spec.id);
    }
  }

  const resolveParticipant = (entityId: string): string | null => {
    // THE PART-PARENT LAW: a PURE ANCHOR PART ("the roots" — no asset, no
    // primitive, no annotation) participates AS its parent (the parent is
    // registered on demand — "the roots" boards the plant); a DRAWABLE
    // part ("chlorophyll" — carrier asset + annotation) participates as
    // itself.
    const spec = pack?.entities.find((e) => e.id === entityId);
    const drawable =
      spec !== undefined &&
      (spec.assetId !== undefined || spec.primitive !== undefined || spec.labelEmphasis === true);
    if (spec?.partOf && pack && !drawable) {
      const parentSpec = pack.entities.find((e) => e.id === spec.partOf);
      if (parentSpec && (mentionEntityIds.has(spec.partOf) || entities.has(spec.partOf) || pack.primaryEntityId === spec.partOf)) {
        return spec.partOf;
      }
    }
    if (mentionEntityIds.has(entityId)) return entityId;
    return entityId;
  };

  // THE SUBJECT-NEVER-MISSES LAW: the pack protagonist joins the FIRST
  // beat even when the opening line is a question or names only the topic
  // — the organism the video is about appears on the opening board (the
  // G9 topic-anchor law, generalized).
  if (pack && drafts.length > 0) {
    const first = drafts[0];
    const hasPrimary = first.mentions.some((m) => resolveParticipant(m.entityId) === pack.primaryEntityId);
    if (!hasPrimary) {
      // Seed the mention list; the registry walk below will register it.
      first.mentions = [
        { entityId: pack.primaryEntityId, sentenceIndex: 0, via: "pronoun", matched: first.text.slice(0, 12), matchIndex: -1 },
        ...first.mentions,
      ];
    }
  }

  let beatCounter = 0;
  const beatEntityOrder: string[] = [];
  for (const d of drafts) {
    beatCounter++;
    const beatId = `beat-${String(beatCounter).padStart(3, "0")}`;
    for (const m of d.mentions) {
      const target = resolveParticipant(m.entityId);
      if (!target) continue;
      if (!mentionEntityIds.has(target)) mentionEntityIds.add(target);
      // THE PART-NODE LAW: a partOf mention ("the roots") registers its
      // own graph node (addressable, no board presence of its own) so the
      // relationships that attach AT it validate — while the beat's
      // participants stay the resolved parent.
      if (m.entityId !== target && !entities.has(m.entityId)) {
        const rawSpec = pack?.entities.find((e) => e.id === m.entityId);
        entities.set(m.entityId, {
          id: m.entityId,
          name: rawSpec?.name ?? m.entityId,
          assetId: rawSpec?.assetId ?? null,
          resolution: rawSpec?.partOf ? "composition" : rawSpec?.primitive ? "primitive" : rawSpec?.assetId ? "exact" : "unresolved",
          introducedBeat: beatId,
          lastBeat: beatId,
          beats: [beatId],
          scenes: [draftActId.get(d.actKey) ?? semanticActs[0]?.id ?? "act-001"],
          concepts: rawSpec?.concepts ?? [],
          anchors: rawSpec?.anchors ?? [],
          parts: rawSpec?.parts ?? [],
          labelEmphasis: rawSpec?.labelEmphasis === true,
          partOf: rawSpec?.partOf ?? null,
          primitiveLabel: rawSpec?.primitiveLabel ?? null,
        });
        beatEntityOrder.push(m.entityId);
      }
      if (!entities.has(target)) {
        beatEntityOrder.push(target);
        const spec = pack
          ? pack.entities.find((e) => e.id === target)
          : undefined;
        const g = genericEntities.find((e) => e.id === target);
        entities.set(target, {
          id: target,
          name: spec?.name ?? g?.name ?? target,
          assetId: spec?.assetId ?? g?.assetId ?? null,
          resolution: spec?.labelEmphasis
            ? "composition"
            : spec?.primitive
              ? "primitive"
              : spec?.assetId || g?.assetId
                ? "exact"
                : spec?.partOf
                  ? "composition"
                  : "unresolved",
          introducedBeat: beatId,
          lastBeat: beatId,
          beats: [beatId],
          scenes: [draftActId.get(d.actKey) ?? semanticActs[0]?.id ?? "act-001"],
          concepts: spec?.concepts ?? g?.concepts ?? [],
          anchors: spec?.anchors ?? [],
          parts: spec?.parts ?? [],
          labelEmphasis: spec?.labelEmphasis === true,
          partOf: spec?.partOf ?? null,
          primitiveLabel: spec?.primitiveLabel ?? null,
        });
      } else {
        const rec = entities.get(target);
        if (!rec) continue;
        rec.lastBeat = beatId;
        if (!rec.beats.includes(beatId)) rec.beats.push(beatId);
        const sceneId = draftActId.get(d.actKey) ?? "";
        if (sceneId && !rec.scenes.includes(sceneId)) rec.scenes.push(sceneId);
      }
    }
  }

  // Unresolved entities (fail-closed downstream).
  const unresolvedEntities: string[] = [];
  for (const rec of entities.values()) {
    if (rec.resolution === "unresolved") unresolvedEntities.push(rec.id);
  }

  // 5. Relationships (per draft; endpoints validated).
  //
  // THE GRAMMATICAL ANCHOR LAW: a sentence's relations ride VERB POSITIONS,
  // not scan order. The head subject = the LAST entity mention before the
  // first relation verb (the closest noun to the verb — "the plant
  // combines", not "Using light energy"). Each verb's objects = the entity
  // mentions AFTER it (excluding the head subject). Direction rules:
  //   enters / flows-to with an object  → object → subject (X enters Y)
  //   flows-to with "from X"            → X → primary (water up FROM the roots)
  //   enters with no object             → subject → primary (CO2 enters)
  //   exits / releases                  → subject → object (the plant releases O2)
  //   causes / connects / transforms / contains / depends-on / compares
  //                                     → subject → object
  // A subject-only relation pairs per kind (enters/flows-to/exits) against
  // the pack protagonist; the rest are dropped (no honest target).
  const relationships: VisualRelationship[] = [];
  let relCounter = 0;
  const bindingOf = (from: string, kind: RelationshipKind, to: string) =>
    pack?.connections.find((c) => c.from === from && c.kind === kind && c.to === to) ?? null;
  const anchorOfEntity = (entityId: string, preferred?: string): string | undefined => {
    const rec = entities.get(entityId);
    if (!rec) return undefined;
    if (preferred && rec.anchors.some((a) => a.name === preferred)) return preferred;
    if (rec.partOf) {
      // THE PARENT-ANCHOR LAW (bind side): a part's anchor lives on the
      // parent asset — the part named "roots" binds at the plant's roots
      // anchor, never at an arbitrary coordinate.
      const parent = entities.get(rec.partOf);
      if (parent) {
        if (preferred && parent.anchors.some((a) => a.name === preferred)) return preferred;
        const byPartId = parent.anchors.find((a) => a.name === rec.id);
        return byPartId?.name ?? parent.anchors[0]?.name;
      }
    }
    return rec.anchors[0]?.name;
  };
  const pushRel = (from: string, kind: RelationshipKind, to: string, evidence: string): boolean => {
    if (!from || !to || from === to) return false;
    if (!entities.has(from) || !entities.has(to)) {
      diagnostics.push(`relationship endpoint unknown: ${from} -${kind}-> ${to} (${evidence.slice(0, 40)})`);
      return false;
    }
    const binding = bindingOf(from, kind, to) ?? bindingOf(to, kind, from);
    relCounter++;
    relationships.push({
      id: `rel-${String(relCounter).padStart(3, "0")}`,
      from,
      kind,
      to,
      evidence,
      fromAnchor: anchorOfEntity(from, binding?.fromAnchor),
      toAnchor: anchorOfEntity(to, binding?.toAnchor),
    });
    return true;
  };
  for (const d of drafts) {
    const text = d.text;
    const orderedMentions = d.mentions;
    // The resolved entity of a mention (part mentions resolve to parents).
    const resolvedOf = (m: EntityMention): string | null => {
      const r = resolveParticipant(m.entityId);
      return r && entities.has(r) ? r : null;
    };
    // Find the verb positions (first-win per pattern, ordered by index).
    const verbs: { index: number; kind: RelationshipKind; tag: string; end: number }[] = [];
    for (const p of RELATION_PATTERNS) {
      const m = p.re.exec(text);
      if (m) verbs.push({ index: m.index, kind: p.kind, tag: p.tag, end: m.index + m[0].length });
    }
    verbs.sort((a, b) => a.index - b.index);
    if (verbs.length === 0) continue;
    // The head subject: the last resolved mention before the FIRST verb.
    let subject: string | null = null;
    for (const m of orderedMentions) {
      if (m.matchIndex >= verbs[0].index) break;
      const r = resolvedOf(m);
      if (r) subject = r;
    }
    if (!subject) continue;
    const primaryId = pack?.primaryEntityId ?? null;
    for (const verb of verbs) {
      // The objects: resolved mentions after this verb (deduped, subject
      // excluded), in text order.
      const objects: string[] = [];
      for (const m of orderedMentions) {
        if (m.matchIndex < verb.end) continue;
        const r = resolvedOf(m);
        if (r && r !== subject && !objects.includes(r)) objects.push(r);
      }
      const postVerbText = text.slice(verb.end, verb.end + 60);
      switch (verb.kind) {
        case "enters":
        case "flows-to": {
          // "from X" movement: X is the source (water up FROM the roots).
          const fromMatch = /\bfrom\s+(?:the\s+)?([a-z ]{3,24}?)(?:\bto\b|[,.]|$)/i.exec(postVerbText);
          if (fromMatch) {
            const sourceText = fromMatch[1].trim();
            const sourceMention = orderedMentions.find(
              (m) => m.matched && sourceText.startsWith(m.matched.split(" ")[0])
            );
            const sourceEntity = sourceMention?.entityId;
            if (sourceEntity && entities.has(sourceEntity)) {
              pushRel(sourceEntity, "flows-to", primaryId && entities.has(primaryId) ? primaryId : subject, text);
              break;
            }
          }
          if (objects.length > 0) {
            for (const obj of objects) {
              if (verb.kind === "enters") pushRel(obj, "enters", subject, text);
              else pushRel(subject, "flows-to", obj, text);
            }
          } else if (primaryId && entities.has(primaryId) && primaryId !== subject) {
            pushRel(subject, verb.kind, primaryId, text);
          }
          break;
        }
        case "exits": {
          if (objects.length > 0) {
            for (const obj of objects) pushRel(subject, "exits", obj, text);
          } else if (primaryId && entities.has(primaryId) && primaryId !== subject) {
            pushRel(primaryId, "exits", subject, text);
          }
          break;
        }
        case "causes":
        case "connects":
        case "transforms":
        case "contains":
        case "depends-on":
        case "compares":
        case "part-of": {
          for (const obj of objects) {
            const pushed = pushRel(subject, verb.kind, obj, text);
            // THE DECLARED-PRODUCTION LAW: when a sentence transforms (or
            // causes) toward an OUTPUT, the pack's declared edges into
            // that output bind too — the combine clause that names glucose
            // with the inputs present boards the honest chemistry
            // (water + CO2 → glucose, powered by light), not one generic
            // "makes" arrow.
            if (pushed && (verb.kind === "transforms" || verb.kind === "causes") && pack) {
              const participants = new Set(
                orderedMentions.map((m) => resolvedOf(m)).filter((x): x is string => Boolean(x))
              );
              for (const declared of pack.connections) {
                if (declared.to !== obj) continue;
                if (declared.kind !== "transforms" && declared.kind !== "causes") continue;
                if (!participants.has(declared.from)) continue;
                if (declared.from === subject) continue;
                pushRel(declared.from, declared.kind, declared.to, text);
              }
            }
          }
          break;
        }
        default:
          break;
      }
    }
  }
  // Deduplicate identical (from,kind,to) pairs — a repeated concept is the
  // SAME entity (the reuse law); the edge list stays a graph, not a log.
  const seenRel = new Set<string>();
  const relationshipsDeduped = relationships.filter((r) => {
    const key = `${r.from}|${r.kind}|${r.to}`;
    if (seenRel.has(key)) return false;
    seenRel.add(key);
    return true;
  });

  // 6. Timing windows (the honest-clock law).
  const spans = input.narrationSpans?.filter((s) => s.endMs > s.startMs) ?? [];
  const timingSource: NarrationTimingSource =
    spans.length > 0
      ? spans[0].timingSource
      : "estimated";
  let spansForBeats: NarrationSpan[];
  if (spans.length === sentences.length) {
    spansForBeats = spans;
  } else {
    // Estimate: the kernel's own narration model, distributed by word
    // share (ONE estimator, never a second words-per-second table).
    const total = estimateNarrationMs(input.narration);
    const totalWords = sentences.reduce((a, s) => a + s.wordCount, 0) || 1;
    let cursor = 0;
    spansForBeats = sentences.map((s) => {
      const share = s.wordCount / totalWords;
      const dur = Math.max(600, Math.round(total * share));
      const span: NarrationSpan = {
        id: `span-${String(s.index + 1).padStart(3, "0")}`,
        text: s.text,
        startMs: cursor,
        endMs: cursor + dur,
        timingSource: "estimated",
      };
      cursor += dur;
      return span;
    });
    if (spansForBeats.length > 0) {
      spansForBeats[spansForBeats.length - 1].endMs = Math.max(spansForBeats[spansForBeats.length - 1].endMs, total);
    }
    if (spans.length > 0) {
      diagnostics.push(
        `narration spans (${spans.length}) do not cover the sentence count (${sentences.length}) — windows re-estimated`
      );
    }
  }

  // 7. Beats: propositions + requirements + dependencies.
  const beats: SemanticBeat[] = [];
  const introductionBeat = new Map<string, string>();
  const actsBeats = new Map<string, SemanticBeat[]>();
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    const beatId = `beat-${String(i + 1).padStart(3, "0")}`;
    const span = spansForBeats[i];
    const sceneId = draftActId.get(d.actKey) ?? semanticActs[0]?.id ?? "act-001";
    const act = semanticActs.find((a) => a.id === sceneId) ?? semanticActs[0];
    const participants = d.mentions.map((m) => resolveParticipant(m.entityId)).filter((x): x is string => Boolean(x));
    const uniqueParticipants = [...new Set(participants)].filter((id) => entities.has(id));

    // Requirements: introduce every NEW participant; re-mentions ride the
    // continuity law (the entity must be VISIBLE — carried or re-placed).
    const requirements: VisualRequirement[] = [];
    let vrCounter = 0;
    const newEntities: string[] = [];
    for (const id of uniqueParticipants) {
      if (!introductionBeat.has(id)) {
        newEntities.push(id);
        introductionBeat.set(id, beatId);
        requirements.push({
          id: `vr-${beatId}-${++vrCounter}`,
          entityIds: [id],
          action: "draw-outline",
          kind: "asset",
        });
        const rec = entities.get(id);
        if (rec?.labelEmphasis) {
          requirements.push({
            id: `vr-${beatId}-${++vrCounter}`,
            entityIds: [id],
            action: "write-label",
            kind: "label",
          });
          requirements.push({
            id: `vr-${beatId}-${++vrCounter}`,
            entityIds: [id],
            action: "highlight",
            kind: "label",
          });
        }
      } else {
        requirements.push({
          id: `vr-${beatId}-${++vrCounter}`,
          entityIds: [id],
          action: "emphasize",
          kind: "asset",
        });
      }
    }
    // Flow connections: the beat's own relationships.
    const beatRels = relationshipsDeduped.filter((r) => r.evidence === d.text);
    for (const r of beatRels) {
      requirements.push({
        id: `vr-${beatId}-${++vrCounter}`,
        entityIds: [r.from, r.to],
        action: "draw-arrow",
        kind: "flow-connection",
        relationship: r,
      });
    }
    // Summary beats demand the closing board.
    if (act?.representation === "summary") {
      requirements.push({
        id: `vr-${beatId}-${++vrCounter}`,
        entityIds: pack ? pack.summaryEntities.filter((id) => entities.has(id)) : uniqueParticipants,
        action: "reveal",
        kind: "summary",
      });
    }

    // Learning objective (act objective + the proposition's own work).
    const objective = act
      ? act.learningObjective
      : "Introduce and connect the narration's concepts.";

    // Importance: essential when the proposition carries an essential
    // concept, introduces an entity, or expresses a relation (the gate's
    // coverage set). Pure recap-only clauses stay supporting.
    const essential = uniqueParticipants.length > 0 &&
      (newEntities.length > 0 ||
        beatRels.length > 0 ||
        (pack
          ? uniqueParticipants.some((id) =>
              (entities.get(id)?.concepts ?? []).some((c) => pack.essentialConcepts.includes(c))
            )
          : true));

    beats.push({
      id: beatId,
      sceneId,
      narrationSpanIds: [span.id],
      narrationText: d.text,
      startMs: span.startMs,
      endMs: span.endMs,
      concepts: d.tags,
      entities: uniqueParticipants,
      learningObjective: objective,
      relationships: beatRels,
      visualRequirements: requirements,
      representation: act?.representation ?? "illustration",
      importance: essential ? "essential" : "supporting",
      continuityGroupId: sceneId,
      dependencies: [],
    });
    const list = actsBeats.get(sceneId) ?? [];
    list.push(beats[beats.length - 1]);
    actsBeats.set(sceneId, list);
  }

  // Dependencies: each beat depends on the beats that introduced its
  // referenced entities (acyclic by construction — introduction order is
  // narration order — but validated explicitly).
  for (const beat of beats) {
    for (const entityId of beat.entities) {
      const intro = introductionBeat.get(entityId);
      if (intro && intro !== beat.id && !beat.dependencies.includes(intro)) {
        beat.dependencies.push(intro);
      }
    }
  }
  // Validate: a dependency must reference an EARLIER beat (the graph is a
  // DAG over narration order); a forward reference is a dangling one.
  for (const beat of beats) {
    for (const dep of beat.dependencies) {
      const depBeat = beats.find((b) => b.id === dep);
      if (!depBeat) {
        diagnostics.push(`${beat.id} depends on unknown beat ${dep}`);
      } else if (depBeat.startMs > beat.endMs) {
        diagnostics.push(`${beat.id} depends on LATER beat ${dep} — reference resolution failure`);
      }
    }
  }
  // Cycle check (defensive — the narration-order construction cannot
  // cycle, but the law is explicit).
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (id: string): boolean => {
    if (visited.has(id)) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const beat = beats.find((b) => b.id === id);
    for (const dep of beat?.dependencies ?? []) {
      if (!visit(dep)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    return true;
  };
  for (const beat of beats) {
    if (!visit(beat.id)) diagnostics.push(`dependency cycle detected at ${beat.id}`);
  }

  // Act windows = the union of their beats' narration windows.
  for (const act of semanticActs) {
    const list = actsBeats.get(act.id) ?? [];
    act.startMs = list.length > 0 ? Math.min(...list.map((b) => b.startMs)) : 0;
    act.endMs = list.length > 0 ? Math.max(...list.map((b) => b.endMs)) : 0;
  }

  if (beats.length > (input.maxBeats ?? 96)) {
    diagnostics.push(`beat count ${beats.length} exceeds the compile budget`);
  }

  return {
    pack,
    plan: {
      packId: pack?.id ?? null,
      topic: input.topic ?? pack?.topic ?? "",
      timingSource,
      narrationSpans: spansForBeats,
      acts: semanticActs,
      beats,
      graph: {
        entities: beatEntityOrder.flatMap((id) => {
          const rec = entities.get(id);
          if (!rec) return [];
          return [{
            id: rec.id,
            name: rec.name,
            specId: rec.id,
            assetId: rec.assetId,
            resolution: rec.resolution,
            introducedAtBeat: rec.introducedBeat,
            lastReferencedAtBeat: rec.lastBeat,
            beats: [...rec.beats],
            scenes: [...rec.scenes],
            parts: rec.parts.map((p) => ({ ...p })),
            anchors: rec.anchors.map((a) => ({ ...a, accepts: [...a.accepts] })),
            concepts: [...rec.concepts],
            ...(rec.labelEmphasis ? { labelEmphasis: true } : {}),
            ...(rec.partOf ? { partOf: rec.partOf } : {}),
            ...(rec.primitiveLabel ? { primitive: true, primitiveLabel: rec.primitiveLabel } : {}),
          } as StoryGraphEntity];
        }),
        edges: [],
        visibleOn: {},
      },
      unresolvedEntities,
      diagnostics,
    },
  };
}

/** The generic act taxonomy for unknown topics: intro → development →
 *  summary. Deterministic, narration-length aware. */
function genericActs(sentenceCount: number): SemanticActSpec[] {
  if (sentenceCount <= 2) {
    return [
      { key: "intro", title: "The topic", representation: "illustration", learningObjective: "Introduce the topic's core concepts.", conceptTags: ["*"] },
    ];
  }
  return [
    { key: "intro", title: "The topic", representation: "illustration", learningObjective: "Introduce the topic's core concepts.", conceptTags: ["*"] },
    { key: "development", title: "How it works", representation: "process", learningObjective: "Connect the concepts the narration develops.", conceptTags: ["*"] },
    { key: "summary", title: "Summary", representation: "summary", learningObjective: "Summarize the connections on one board.", conceptTags: ["summary", "recap"] },
  ];
}

function emptyPlan(
  input: CompileSemanticPlanInput,
  diagnostics: string[],
  reason: string
): SemanticPlan {
  diagnostics.push(`compile refused: ${reason}`);
  return {
    packId: null,
    topic: input.topic ?? "",
    timingSource: "estimated",
    narrationSpans: [],
    acts: [],
    beats: [],
    graph: { entities: [], edges: [], visibleOn: {} },
    unresolvedEntities: [],
    diagnostics,
  };
}
