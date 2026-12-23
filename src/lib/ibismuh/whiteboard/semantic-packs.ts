// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the knowledge packs).
//
// WHAT THIS IS: the versioned semantic asset registry's DECLARATION side
// (the mandate's Phase B): what each educational entity MEANS, which words
// claim it, which library asset (or honest primitive) draws it, where its
// semantic anchors sit, and which acts (continuity groups) a topic's
// propositions route into.
//
// THE DATA-NOT-CODE LAW: a pack is DATA. The compiler (semantic-beat-
// compiler.ts) is topic-agnostic — the photosynthesis pack is a fixture
// of knowledge, not a storyboard hardcoded into the planner. The mandate's
// §16 law: "Do not hardcode this storyboard into the general planner. It
// is a benchmark fixture, not the production algorithm." Timing, beats,
// relationships and the final summary all derive from the NARRATION at
// compile time; the pack only declares vocabulary, anchors and the act
// taxonomy.
//
// THE RESOLUTION HONESTY LAW: every entity declares its honest drawing
// strategy — a library asset when one exists, a deterministic diagram
// primitive (a labeled particle) when the subject is a molecular species
// or an anatomical region the sketch library does not ship, or an
// annotation on a carrier asset (labelEmphasis) when the concept lives
// INSIDE another drawing ("chlorophyll" inside "the leaf"). An entity with
// none of these resolves UNRESOLVED and the quality gate refuses the
// production — nothing silently substitutes an unrelated icon (the
// mandate's asset-security law).
//
// GENERALIZATION LAW: at least one pack (human digestion) was authored
// AFTER the asset vocabulary was frozen, on a topic the initial packs
// never touched — it resolves primarily through diagram primitives and
// generic assets, proving the pipeline is not tuned to its fixtures
// (the mandate's §17 requirement).
//
// PURE: no fs, no clock, no randomness. Every regex here is built once at
// module load; matching is deterministic.

import type {
  SemanticActSpec,
  SemanticConnectionBinding,
  SemanticEntitySpec,
  SemanticPackContract,
} from "./semantic-contracts";

// The pack contract (SemanticPackContract — semantic-contracts.ts) is the
// ONE declaration; this module re-exports the act shape for its own rows.
export type { SemanticActSpec };

/** The pack type the compiler consumes (one contract, one writer). */
export type SemanticPack = SemanticPackContract;

/** Anchor-binding shorthand for the pack declarations. */
export type ConnectionBinding = SemanticConnectionBinding;

// ---------------------------------------------------------------------------
// Shared anchor helpers
// ---------------------------------------------------------------------------

/** A plant with independently addressable roots, stem and leaves (the
 *  mandate's Phase B worked example). Anchors are viewBox fractions of the
 *  plant-pot asset. */
const PLANT_ANCHORS: SemanticEntitySpec["anchors"] = [
  { name: "roots", x: 0.5, y: 0.94, accepts: ["flows-to", "enters"] },
  { name: "stem", x: 0.5, y: 0.62, accepts: ["flows-to", "connects"] },
  { name: "leaves", x: 0.54, y: 0.3, accepts: ["enters", "exits", "contains"] },
  { name: "center", x: 0.5, y: 0.5, accepts: ["contains", "depends-on"] },
];

// ---------------------------------------------------------------------------
// The photosynthesis pack — the benchmark fixture (v1)
// ---------------------------------------------------------------------------

export const PHOTOSYNTHESIS_PACK: SemanticPack = {
  id: "photosynthesis-v1",
  topic: "How photosynthesis works",
  category: "biology",
  primaryEntityId: "plant",
  matchSignature: [
    "photosynthesis", "plant", "sunlight", "water", "carbon dioxide",
    "chlorophyll", "glucose", "oxygen", "roots", "leaves",
  ],
  matchThreshold: 0.6,
  connections: [
    { from: "sunlight", kind: "enters", to: "plant", toAnchor: "leaves" },
    { from: "water", kind: "enters", to: "plant", toAnchor: "roots" },
    { from: "water", kind: "flows-to", to: "plant", toAnchor: "leaves" },
    { from: "carbon-dioxide", kind: "enters", to: "plant", toAnchor: "leaves" },
    { from: "chlorophyll", kind: "connects", to: "sunlight", fromAnchor: "leaves" },
    { from: "sunlight", kind: "causes", to: "glucose" },
    { from: "water", kind: "transforms", to: "glucose" },
    { from: "carbon-dioxide", kind: "transforms", to: "glucose" },
    { from: "plant", kind: "exits", to: "oxygen", fromAnchor: "leaves" },
    { from: "roots", kind: "flows-to", to: "plant", toAnchor: "stem" },
    { from: "chlorophyll", kind: "contains", to: "plant", fromAnchor: "leaves" },
  ],
  entities: [
    {
      id: "plant",
      name: "Plant",
      forms: ["plant", "plants", "it"],
      concepts: ["plant", "organism"],
      assetId: "plant-pot",
      anchors: PLANT_ANCHORS,
      parts: [
        { id: "roots", role: "roots", anchor: "roots" },
        { id: "stem", role: "stem", anchor: "stem" },
        { id: "leaves", role: "leaves", anchor: "leaves" },
        { id: "soil", role: "soil", anchor: "roots" },
      ],
      scaleHint: 1,
    },
    {
      id: "sunlight",
      name: "Sunlight",
      forms: ["sunlight", "sun", "light", "light energy", "solar energy"],
      concepts: ["energy", "input", "light"],
      assetId: "sun-nature",
    },
    {
      id: "water",
      name: "Water",
      forms: ["water", "h2o"],
      concepts: ["water", "input", "transport"],
      assetId: "droplet",
      anchors: [{ name: "center", x: 0.5, y: 0.5, accepts: ["flows-to", "enters"] }],
    },
    {
      id: "carbon-dioxide",
      name: "Carbon dioxide",
      forms: ["carbon dioxide", "co2"],
      concepts: ["gas", "input", "intake"],
      primitive: "labeled-particle",
      primitiveLabel: "CO2",
    },
    {
      id: "oxygen",
      name: "Oxygen",
      forms: ["oxygen", "o2"],
      concepts: ["gas", "output", "release"],
      primitive: "labeled-particle",
      primitiveLabel: "O2",
    },
    {
      id: "chlorophyll",
      name: "Chlorophyll",
      forms: ["chlorophyll", "chloroplast"],
      concepts: ["leaf", "chlorophyll", "capture"],
      assetId: "leaf-single",
      labelEmphasis: true,
      partOf: "plant",
    },
    {
      id: "glucose",
      name: "Glucose",
      forms: ["glucose", "sugar", "food"],
      concepts: ["food", "output", "glucose"],
      primitive: "labeled-particle",
      primitiveLabel: "glucose",
    },
    {
      id: "roots",
      name: "Roots",
      forms: ["root", "roots"],
      concepts: ["water", "transport", "roots"],
      partOf: "plant",
    },
  ],
  acts: [
    {
      key: "intro",
      title: "How photosynthesis works",
      representation: "illustration",
      learningObjective: "Name the process and the organism that performs it.",
      conceptTags: ["photosynthesis", "plant", "organism"],
    },
    {
      key: "inputs",
      title: "The inputs",
      representation: "process",
      learningObjective: "Identify sunlight, water and carbon dioxide as the inputs the plant takes in.",
      conceptTags: ["input", "energy", "water", "gas", "intake", "transport", "roots"],
    },
    {
      key: "leaf-detail",
      title: "Inside the leaf",
      representation: "diagram",
      learningObjective: "Explain that chlorophyll in the leaves captures the light energy.",
      conceptTags: ["leaf", "chlorophyll", "capture"],
    },
    {
      key: "production",
      title: "Making food",
      representation: "equation",
      learningObjective: "Explain that light energy combines water and carbon dioxide into glucose and releases oxygen.",
      conceptTags: ["transform", "food", "glucose", "output", "combine", "release"],
    },
    {
      key: "summary",
      title: "The whole process",
      representation: "summary",
      learningObjective: "Summarize the chain: sunlight in, water up, carbon dioxide in, glucose made, oxygen out.",
      conceptTags: ["summary", "recap", "process"],
    },
  ],
  essentialConcepts: [
    "photosynthesis", "plant", "energy", "water", "gas", "leaf", "chlorophyll",
    "food", "output", "transport",
  ],
  summaryEntities: ["sunlight", "water", "carbon-dioxide", "glucose", "oxygen"],
};

// ---------------------------------------------------------------------------
// The water-cycle pack
// ---------------------------------------------------------------------------

export const WATER_CYCLE_PACK: SemanticPack = {
  id: "water-cycle-v1",
  topic: "The water cycle",
  category: "earth-science",
  primaryEntityId: "water",
  matchSignature: [
    "evaporation", "condensation", "precipitation", "collection", "water",
    "vapor", "cloud", "rain", "cycle", "sun",
  ],
  matchThreshold: 0.5,
  connections: [
    { from: "sun", kind: "causes", to: "vapor" },
    { from: "water", kind: "transforms", to: "vapor" },
    { from: "vapor", kind: "flows-to", to: "cloud" },
    { from: "cloud", kind: "transforms", to: "rain" },
    { from: "rain", kind: "flows-to", to: "ground" },
    { from: "ground", kind: "contains", to: "water" },
  ],
  entities: [
    {
      id: "sun",
      name: "Sun",
      forms: ["sun", "sunlight", "heat", "solar"],
      concepts: ["energy", "driver"],
      assetId: "sun-nature",
    },
    {
      id: "water",
      name: "Water",
      forms: ["water", "ocean", "sea", "lake", "river"],
      concepts: ["water", "collection"],
      assetId: "droplet",
    },
    {
      id: "vapor",
      name: "Water vapor",
      forms: ["vapor", "vapour", "steam"],
      concepts: ["gas", "evaporation"],
      primitive: "labeled-particle",
      primitiveLabel: "vapor",
    },
    {
      id: "cloud",
      name: "Cloud",
      forms: ["cloud", "clouds", "condensation"],
      concepts: ["cloud", "condensation"],
      assetId: "wb6-cloud",
    },
    {
      id: "rain",
      name: "Rain",
      forms: ["rain", "rainfall", "precipitation", "snow"],
      concepts: ["rain", "precipitation"],
      assetId: "wb6-rain",
    },
    {
      id: "ground",
      name: "Ground",
      forms: ["ground", "land", "soil", "collection", "river", "lake"],
      concepts: ["collection", "ground"],
      assetId: "ground-line",
    },
  ],
  acts: [
    {
      key: "evaporation",
      title: "Evaporation",
      representation: "process",
      learningObjective: "Explain that the sun's heat turns water into vapor.",
      conceptTags: ["energy", "driver", "evaporation", "gas"],
    },
    {
      key: "condensation",
      title: "Condensation",
      representation: "process",
      learningObjective: "Explain that rising vapor condenses into clouds.",
      conceptTags: ["cloud", "condensation"],
    },
    {
      key: "precipitation",
      title: "Precipitation",
      representation: "process",
      learningObjective: "Explain that clouds release water as rain.",
      conceptTags: ["rain", "precipitation"],
    },
    {
      key: "collection",
      title: "Collection",
      representation: "process",
      learningObjective: "Explain that water collects back in rivers, lakes and seas.",
      conceptTags: ["collection", "ground", "water"],
    },
    {
      key: "summary",
      title: "The cycle",
      representation: "summary",
      learningObjective: "Summarize the continuous cycle: evaporation, condensation, precipitation, collection.",
      conceptTags: ["summary", "recap", "cycle"],
    },
  ],
  essentialConcepts: ["energy", "water", "evaporation", "condensation", "precipitation", "collection"],
  summaryEntities: ["sun", "water", "vapor", "cloud", "rain"],
};

// ---------------------------------------------------------------------------
// The solar-power pack
// ---------------------------------------------------------------------------

export const SOLAR_POWER_PACK: SemanticPack = {
  id: "solar-power-v1",
  topic: "How solar power works",
  category: "physics",
  primaryEntityId: "panel",
  matchSignature: [
    "solar", "panel", "panels", "sunlight", "inverter", "electricity",
    "battery", "grid", "home", "energy", "cell",
  ],
  matchThreshold: 0.5,
  connections: [
    { from: "sun", kind: "enters", to: "panel" },
    { from: "panel", kind: "transforms", to: "current" },
    { from: "current", kind: "flows-to", to: "inverter" },
    { from: "inverter", kind: "flows-to", to: "grid" },
    { from: "grid", kind: "flows-to", to: "home" },
  ],
  entities: [
    {
      id: "sun",
      name: "Sun",
      forms: ["sun", "sunlight", "solar energy"],
      concepts: ["energy", "input"],
      assetId: "wb6-sun",
    },
    {
      id: "panel",
      name: "Solar panel",
      forms: ["panel", "panels", "cell", "cells", "module"],
      concepts: ["panel", "capture"],
      assetId: "wb6-panel",
    },
    {
      id: "inverter",
      name: "Inverter",
      forms: ["inverter", "convert"],
      concepts: ["inverter", "conversion"],
      assetId: "wb6-inverter",
    },
    {
      id: "current",
      name: "Electric current",
      forms: ["electricity", "current", "power", "dc", "ac"],
      concepts: ["electricity", "output"],
      assetId: "wb6-electron-flow",
    },
    {
      id: "grid",
      name: "Grid",
      forms: ["grid", "pylon", "network"],
      concepts: ["grid", "distribution"],
      assetId: "wb6-pylon",
    },
    {
      id: "home",
      name: "Home",
      forms: ["home", "house", "building"],
      concepts: ["home", "consumption"],
      assetId: "wb6-home",
    },
  ],
  acts: [
    {
      key: "capture",
      title: "Capturing sunlight",
      representation: "process",
      learningObjective: "Explain that panels convert sunlight into electrical energy.",
      conceptTags: ["energy", "input", "panel", "capture"],
    },
    {
      key: "conversion",
      title: "Converting the current",
      representation: "process",
      learningObjective: "Explain that the inverter converts the panel's output into usable electricity.",
      conceptTags: ["inverter", "conversion", "electricity"],
    },
    {
      key: "distribution",
      title: "Powering the home",
      representation: "process",
      learningObjective: "Explain how electricity reaches the home through the grid.",
      conceptTags: ["grid", "distribution", "home", "consumption"],
    },
    {
      key: "summary",
      title: "The system",
      representation: "summary",
      learningObjective: "Summarize the energy conversion chain from sunlight to the home.",
      conceptTags: ["summary", "recap", "system"],
    },
  ],
  essentialConcepts: ["energy", "panel", "inverter", "electricity", "grid", "home"],
  summaryEntities: ["sun", "panel", "inverter", "current", "home"],
};

// ---------------------------------------------------------------------------
// The electrical-circuit pack
// ---------------------------------------------------------------------------

export const ELECTRICAL_CIRCUIT_PACK: SemanticPack = {
  id: "electrical-circuit-v1",
  topic: "Simple electrical circuits",
  category: "physics",
  primaryEntityId: "current",
  matchSignature: [
    "circuit", "battery", "wire", "wires", "bulb", "switch", "current",
    "electron", "closed", "open", "flow",
  ],
  matchThreshold: 0.5,
  connections: [
    { from: "cell", kind: "connects", to: "wires" },
    { from: "wires", kind: "connects", to: "bulb" },
    { from: "current", kind: "flows-to", to: "bulb" },
    { from: "switch", kind: "connects", to: "current" },
    { from: "cell", kind: "causes", to: "current" },
  ],
  entities: [
    {
      id: "cell",
      name: "Battery",
      forms: ["battery", "batteries", "cell", "cells"],
      concepts: ["battery", "source"],
      assetId: "wb6-cell",
    },
    {
      id: "wires",
      name: "Wires",
      forms: ["wire", "wires", "cable", "cables"],
      concepts: ["wires", "connection"],
      assetId: "wb6-cable",
    },
    {
      id: "bulb",
      name: "Bulb",
      forms: ["bulb", "bulbs", "lamp", "light"],
      concepts: ["bulb", "load"],
      assetId: "wb6-bulb",
    },
    {
      id: "switch",
      name: "Switch",
      forms: ["switch", "open", "closed"],
      concepts: ["switch", "control"],
      assetId: "wb6-circuit-open",
    },
    {
      id: "current",
      name: "Current",
      forms: ["current", "electron", "electrons", "electricity"],
      concepts: ["current", "flow"],
      assetId: "wb6-electron-flow",
    },
  ],
  acts: [
    {
      key: "components",
      title: "The components",
      representation: "diagram",
      learningObjective: "Identify the battery, wires, bulb and switch as the circuit's components.",
      conceptTags: ["battery", "source", "wires", "connection", "bulb", "load", "switch", "control"],
    },
    {
      key: "flow",
      title: "Current flows",
      representation: "process",
      learningObjective: "Explain that a closed loop lets current flow from the battery through the bulb.",
      conceptTags: ["current", "flow", "closed"],
    },
    {
      key: "open",
      title: "Breaking the loop",
      representation: "comparison",
      learningObjective: "Explain that an open switch breaks the loop and stops the current.",
      conceptTags: ["switch", "control", "open"],
    },
    {
      key: "summary",
      title: "The loop",
      representation: "summary",
      learningObjective: "Summarize the complete circuit loop and its parts.",
      conceptTags: ["summary", "recap", "loop"],
    },
  ],
  essentialConcepts: ["battery", "wires", "bulb", "switch", "current"],
  summaryEntities: ["cell", "wires", "bulb", "switch", "current"],
};

// ---------------------------------------------------------------------------
// The compound-interest pack
// ---------------------------------------------------------------------------

export const COMPOUND_INTEREST_PACK: SemanticPack = {
  id: "compound-interest-v1",
  topic: "How compound interest works",
  category: "mathematics",
  primaryEntityId: "balance",
  matchSignature: [
    "compound", "interest", "principal", "balance", "rate", "percent",
    "growth", "years", "investment", "savings", "formula",
  ],
  matchThreshold: 0.5,
  connections: [
    { from: "interest", kind: "causes", to: "balance" },
    { from: "balance", kind: "depends-on", to: "time" },
    { from: "principal", kind: "part-of", to: "savings" },
  ],
  entities: [
    {
      id: "principal",
      name: "Principal",
      forms: ["principal", "deposit", "initial"],
      concepts: ["principal", "money"],
      assetId: "coin",
    },
    {
      id: "interest",
      name: "Interest",
      forms: ["interest", "percent", "rate"],
      concepts: ["interest", "rate"],
      assetId: "arrow-growth",
    },
    {
      id: "balance",
      name: "Balance",
      forms: ["balance", "total", "amount", "value"],
      concepts: ["balance", "growth"],
      assetId: "chart-line-up",
    },
    {
      id: "time",
      name: "Time",
      forms: ["year", "years", "time", "period"],
      concepts: ["time", "period"],
      assetId: "clock-face",
    },
    {
      id: "savings",
      name: "Savings",
      forms: ["savings", "investment", "money", "account"],
      concepts: ["savings", "money"],
      assetId: "piggy-bank-wb",
    },
  ],
  acts: [
    {
      key: "principal",
      title: "The principal",
      representation: "illustration",
      learningObjective: "Identify the principal as the starting amount.",
      conceptTags: ["principal", "money", "savings"],
    },
    {
      key: "growth",
      title: "Interest on interest",
      representation: "graph",
      learningObjective: "Explain that interest is added to the balance, so the balance itself earns interest.",
      conceptTags: ["interest", "rate", "balance", "growth", "time", "period"],
    },
    {
      key: "summary",
      title: "The curve",
      representation: "summary",
      learningObjective: "Summarize why the balance curve steepens over time.",
      conceptTags: ["summary", "recap", "curve"],
    },
  ],
  essentialConcepts: ["principal", "money", "interest", "balance", "growth"],
  summaryEntities: ["principal", "interest", "balance", "time"],
};

// ---------------------------------------------------------------------------
// The human-digestion pack — the GENERALIZATION fixture.
//
// Authored AFTER the asset vocabulary froze, on a topic the other packs
// never touch: the digestive tract has NO dedicated library asset, so the
// pipeline must resolve it through diagram primitives and generic assets
// (the mandate's resolution order, exercised honestly).
// ---------------------------------------------------------------------------

export const HUMAN_DIGESTION_PACK: SemanticPack = {
  id: "human-digestion-v1",
  topic: "How digestion works",
  category: "biology",
  primaryEntityId: "food",
  matchSignature: [
    "digestion", "digestive", "mouth", "stomach", "intestine", "intestines",
    "nutrient", "nutrients", "enzyme", "food", "chewing", "swallow",
  ],
  matchThreshold: 0.5,
  connections: [
    { from: "food", kind: "flows-to", to: "mouth" },
    { from: "mouth", kind: "transforms", to: "food" },
    { from: "food", kind: "flows-to", to: "stomach" },
    { from: "stomach", kind: "transforms", to: "food" },
    { from: "food", kind: "flows-to", to: "intestines" },
    { from: "intestines", kind: "transforms", to: "nutrients" },
    { from: "saliva", kind: "causes", to: "food" },
  ],
  entities: [
    {
      id: "food",
      name: "Food",
      forms: ["food", "bite", "meal", "apple"],
      concepts: ["food", "input"],
      assetId: "apple",
    },
    {
      id: "mouth",
      name: "Mouth",
      forms: ["mouth", "chewing", "chew", "teeth", "tongue"],
      concepts: ["mouth", "stage"],
      primitive: "labeled-particle",
      primitiveLabel: "mouth",
    },
    {
      id: "stomach",
      name: "Stomach",
      forms: ["stomach", "acid", "gastric"],
      concepts: ["stomach", "stage"],
      primitive: "labeled-particle",
      primitiveLabel: "stomach",
    },
    {
      id: "intestines",
      name: "Intestines",
      forms: ["intestine", "intestines", "gut", "bowel"],
      concepts: ["intestines", "stage"],
      primitive: "labeled-particle",
      primitiveLabel: "intestines",
    },
    {
      id: "nutrients",
      name: "Nutrients",
      forms: ["nutrient", "nutrients", "energy"],
      concepts: ["nutrients", "output"],
      primitive: "labeled-particle",
      primitiveLabel: "nutrients",
    },
    {
      id: "saliva",
      name: "Saliva",
      forms: ["saliva", "spit", "enzyme", "enzymes"],
      concepts: ["saliva", "process"],
      assetId: "droplet",
    },
  ],
  acts: [
    {
      key: "mouth",
      title: "In the mouth",
      representation: "process",
      learningObjective: "Explain that chewing and saliva break food down mechanically and chemically.",
      conceptTags: ["mouth", "stage", "saliva", "process", "food"],
    },
    {
      key: "stomach",
      title: "In the stomach",
      representation: "process",
      learningObjective: "Explain that the stomach mixes food with acid.",
      conceptTags: ["stomach", "stage", "acid"],
    },
    {
      key: "intestines",
      title: "Into the blood",
      representation: "process",
      learningObjective: "Explain that the intestines absorb nutrients into the blood.",
      conceptTags: ["intestines", "stage", "nutrients", "output"],
    },
    {
      key: "summary",
      title: "The journey",
      representation: "summary",
      learningObjective: "Summarize the digestive journey from mouth to nutrients.",
      conceptTags: ["summary", "recap", "journey"],
    },
  ],
  essentialConcepts: ["food", "mouth", "stomach", "intestines", "nutrients"],
  summaryEntities: ["food", "mouth", "stomach", "intestines", "nutrients"],
};

// ---------------------------------------------------------------------------
// The pack registry + matcher
// ---------------------------------------------------------------------------

/** The registry (compile order = priority order for ties). */
export const SEMANTIC_PACKS: readonly SemanticPack[] = [
  PHOTOSYNTHESIS_PACK,
  WATER_CYCLE_PACK,
  SOLAR_POWER_PACK,
  ELECTRICAL_CIRCUIT_PACK,
  COMPOUND_INTEREST_PACK,
  HUMAN_DIGESTION_PACK,
];

function wordFormsRegex(forms: string[]): RegExp | null {
  const cleaned = forms
    .map((f) => f.trim().toLowerCase())
    .filter((f) => f.length > 0)
    .map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (cleaned.length === 0) return null;
  return new RegExp(`\\b(?:${cleaned.join("|")})\\b`, "i");
}

/** The per-entity mention matcher (built once, deterministic). */
export function entityMatcher(spec: SemanticEntitySpec): RegExp | null {
  return wordFormsRegex(spec.forms);
}

/** Score a text against every pack; the best score above its threshold
 *  wins (≥ 3 absolute signature hits required). Null = generic planning. */
export function matchSemanticPack(text: string): SemanticPack | null {
  const lower = text.toLowerCase();
  let best: SemanticPack | null = null;
  let bestScore = 0;
  for (const pack of SEMANTIC_PACKS) {
    const hits = pack.matchSignature.filter((sig) => new RegExp(`\\b${sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower));
    if (hits.length < 3) continue;
    const score = hits.length / pack.matchSignature.length;
    if (score >= pack.matchThreshold && score > bestScore) {
      best = pack;
      bestScore = score;
    }
  }
  return best;
}
