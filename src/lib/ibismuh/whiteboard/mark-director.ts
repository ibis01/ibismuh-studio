// WB-P1 — the VISUAL NARRATIVE director: the semantic mark choice, the
// audience ensemble, and the honest data counter's evidence extraction.
//
// The P2 receipt's named next gaps (docs/audits/wb-p2-after-receipt.md,
// "What remains honest"):
//
//   §5.2  "the director's by-feeling mark choice" — the emotion marks
//         (fx-sweat-drop / fx-tick / fx-speech-bubble) existed only as
//         hand-authored evidence-script placements; the PLANNER never chose
//         one, and nothing recorded WHY a mark fits a beat. This module is
//         the semantic choice + the DECISION RECORD: every mark the
//         director places carries the narration evidence that earned it
//         (the matched words), in a deterministic, pure, re-derivable form.
//
//   §5.1  "the audience ENSEMBLE" — the corpus boards concepts, but a scene
//         about people ("the team ships it") drew nobody. The ensemble lane
//         reads people-language and boards DISTINCT figures from S-PAK-3 —
//         a pose-diverse group, never one figure stamped three times.
//
//   §5.3  "the counter's data wiring" — the diegetic counter hard-codes
//         the digits "24" (a made-up number on every board that picked it).
//         The honest counter reads the narration's OWN numeral and draws
//         THAT; no numeral in the evidence sentence → an honest empty
//         readout (never a made-up reading).
//
// LAWS (the house additive discipline):
//   - PURE + DETERMINISTIC: same narration → same decisions, byte-for-byte
//     (the planner's determinism law extends to the director).
//   - First-hit-wins over ordered rule tables (the KEYWORD_PICKS
//     convention) — behavior is predictable and battery-pinnable.
//   - Marks hang AT a character (the WB-P2-F ATTACH law): the planner
//     consults the director ONLY for scenes that boarded a figure.
//   - Nothing here mutates anything; the functions RETURN decisions and
//     the planner (the one scaffold writer) emits placements from them.
//   - The engine never reads the decision records — they ride the doc's
//     bookkeeping meta (like the playbook block) so humans and tools can
//     audit every mark's provenance after the fact.

// ---------------------------------------------------------------------------
// §5.2 — the semantic mark rules.
//
// Ordered, first-hit-wins. Each rule names the mark AND the feeling family
// it evidences. The tables are deliberately small: a mark chosen on thin
// evidence reads as decoration, not direction (the honest-degrade law).
// ---------------------------------------------------------------------------

/** One mark rule: the narration evidence regex, the mark asset, and the
 *  human-readable reason family (the decision record's vocabulary). */
export interface WhiteboardMarkRule {
  re: RegExp;
  assetId: "fx-sweat-drop" | "fx-tick" | "fx-speech-bubble";
  why: string;
}

export const WB_MARK_RULES: WhiteboardMarkRule[] = [
  {
    re: /\b(worr(y|ies|ied)|anxious|anxiety|nervous|stress(ed|ful)?|afraid|scared|fear|risk(y)?|pressure|overwhelm(ed|ing)?|panic|dread|danger)\b/i,
    assetId: "fx-sweat-drop",
    why: "the beat carries worry or pressure — the sweat drop marks the strain at the figure",
  },
  {
    re: /\b(succeed|success|succeeded|correct|solve[d]?|solved|achieve[d]?|accomplish|complete[d]?|done|right|win[s]?|won|nailed|mastered|passed|works? now|finally)\b/i,
    assetId: "fx-tick",
    why: "the beat lands a success or completion — the tick marks the got-it-right moment",
  },
  {
    // WB-P5 FIX (2026-12-06): the inflections were written as a CHARACTER
    // CLASS — `say[s|ing]?` matches "say" plus at most ONE char of {s,|,i,n,g}
    // — so every progressive form ("saying", "telling", "speaking",
    // "explaining", ...) never matched: after the stem, \b demanded a
    // boundary the remaining "ing"/"ng" does not provide. The alternation
    // GROUP `(s|ing)` is the intended shape; the speech-verb battery in
    // scripts/test-whiteboard-narrative.mts (§5.2b) pins the full table.
    // The e-drop verbs (announce → announcing, declare → declaring) get
    // explicit stem forms — "announcing" does not CONTAIN "announce".
    re: /\b(say(s|ing)?|said|tell(s|ing)?|told|explain(s|ing)?|explained|speak(s|ing)?|spoke|ask(s|ing)?|asked|answer(s|ing|ed)?|announc(e[sd]?|ing)|declar(e[sd]?|ing)|state(s|d)?|mention(s|ing|ed)?|reveal(s|ing|ed)?|confess(es|ing|ed)?|shout(s|ing)?)\b/i,
    assetId: "fx-speech-bubble",
    why: "the beat is someone speaking — the bubble marks the voice at the figure",
  },
];

/** The decision record: WHAT the director chose and the evidence that
 *  earned it. Re-derivable from the doc alone (the same pure functions) —
 *  the doc's meta carries it for humans and tools; the engine ignores it. */
export interface WhiteboardMarkDecision {
  /** The scene the decision belongs to (`scene-<index>`). */
  sceneId: string;
  /** The chosen mark asset, or null when the narration carries no feeling
   *  evidence (the honest absence — no mark is a decision too, and the
   *  record says so). */
  mark: WhiteboardMarkRule["assetId"] | null;
  /** The rule family's reason (the why). */
  why: string;
  /** The matched evidence word(s) from the narration. */
  evidence: string;
}

/** The semantic mark choice for ONE scene's narration. First-hit-wins over
 *  WB_MARK_RULES; null when nothing matches. PURE + deterministic. */
export function chooseSceneMark(narration: string): {
  assetId: WhiteboardMarkRule["assetId"];
  why: string;
  evidence: string;
} | null {
  for (const rule of WB_MARK_RULES) {
    const hit = rule.re.exec(narration);
    if (hit) {
      return { assetId: rule.assetId, why: rule.why, evidence: hit[0].toLowerCase() };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// §5.1 — the ensemble lane's vocabulary.
//
// The people-words that earn a figure cast, the pose cast itself, and the
// count evidence that sizes it. One ordered table, first-hit-wins — the
// same discipline as the primitive pick rules.
// ---------------------------------------------------------------------------

/** One ensemble rule: the people-language regex and the cast it boards
 *  (S-PAK-3 figure ids, DISTINCT poses — the diversity law). The FIRST
 *  figure is the cast's anchor (the mark director attaches to it). */
export interface WhiteboardEnsembleRule {
  re: RegExp;
  figures: string[];
  why: string;
}

/** The pose-diverse casts. Every list draws DIFFERENT figures (a group of
 *  the same pose reads as one figure stamped — the P2-C design language's
 *  own reading). `char-family-hands` is the composed two-figure family
 *  asset (the family register draws AS one asset, the P2 corpus's own
 *  shape); person/boardroom-ish language earns the presenter cast. */
export const WB_ENSEMBLE_RULES: WhiteboardEnsembleRule[] = [
  {
    re: /\b(family|families|parents|mother|father|mom|dad|household)\b/i,
    figures: ["char-family-hands"],
    why: "the beat names a family — the two-figure hands cast draws the register as one asset",
  },
  {
    re: /\b(team|teams|staff|colleagues?|coworkers?|employees?|crew|workforce|boardroom|meeting)\b/i,
    figures: ["char-present", "char-point-right", "char-listen"],
    why: "the beat names a working group — the presenter cast: one presenting, one pointing, one listening",
  },
  {
    re: /\b(audience|crowd|everyone|everybody|viewers?|community|people|persons?|persons\b|users?|customers?|clients?|members?|classmates?|friends?|folks)\b/i,
    figures: ["char-wave", "char-think", "char-point-left"],
    why: "the beat names a group of people — the audience cast: one greeting, one thinking, one pointing",
  },
  {
    re: /\b(child|children|kid|kids|student|students|pupil|pupils|learner|learners)\b/i,
    figures: ["char-child", "char-stand"],
    why: "the beat names learners — the child cast with a neutral adult companion",
  },
  {
    re: /\b(person|someone|somebody|anyone|anybody|nobody|man|woman|guy|girl|boy|human|he|she|they)\b/i,
    figures: ["char-explain", "char-listen"],
    why: "the beat names a person — the explain cast: one explaining, one listening",
  },
];

/** An ensemble decision: the cast to board and the evidence that earned
 *  it. The planner emits the figures at the ensemble slots. */
export interface WhiteboardEnsembleDecision {
  figures: string[];
  why: string;
  evidence: string;
  /** The match index of the evidence in the narration (the planner's
   *  sentence-scoped count cue scopes to THIS sentence). */
  evidenceIndex: number;
}

/** The semantic ensemble choice for ONE scene's narration. First-hit-wins;
 *  null when no people-language. PURE + deterministic. */
export function chooseSceneEnsemble(narration: string): WhiteboardEnsembleDecision | null {
  for (const rule of WB_ENSEMBLE_RULES) {
    const hit = rule.re.exec(narration);
    if (hit) {
      return {
        figures: [...rule.figures],
        why: rule.why,
        evidence: hit[0].toLowerCase(),
        evidenceIndex: hit.index,
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// §5.3 — the data counter's evidence extraction.
//
// The counter displays the narration's OWN numeral. The evidence law is
// the count lane's, made honest for data: the numeral must ride in the
// SAME SENTENCE as the counter-word evidence (a stray "step 3" in a later
// sentence never writes a digit the beat never spoke).
// ---------------------------------------------------------------------------

/** The counter lane's data words — deliberately the CONCRETE-readout
 *  vocabulary only (dashboard/metric/stats/score/gauge/readout/counter).
 *  Bare "data"/"number"/"count" are refused: they appear in conceptual
 *  sentences ("the data backs the decision") that are not readout beats —
 *  boarding a display box on every "data" mention would be noise, not
 *  direction (the honest-degrade law). The narration's numeral still rides
 *  whatever sentence carries the cue. */
export const WB_COUNTER_CUE_RE =
  /\b(dashboard|metric|metrics|stat|stats|statistics|counter|readout|gauge|score|scores)\b/i;

/** The numerals the counter may honestly draw: bare integers, 1–4 digits,
 *  with optional thousands separators (1,200). Deliberately absent:
 *  decimals (a hand-drawn readout of "3.5" reads as an error), negatives
 *  (the digit assets have no minus), ordinals-by-suffix (1st/2nd — list
 *  context, not data), years-in-context is fine but rides the same rule. */
const WB_NUMERAL_RE = /\b(\d{1,3}(?:,\d{3})|\d{1,4})\b/;

/** One counter decision: the digits to draw (or null for the honest empty
 *  readout) and the evidence sentence that carried them. */
export interface WhiteboardCounterDecision {
  /** The digit string, e.g. "1200" (separators stripped), or null when no
   *  numeral rode the evidence sentence. */
  digits: string | null;
  /** The evidence: the matched counter-word (the rule hit). */
  evidence: string;
  /** The numeral itself as written in the narration (the decision
   *  record's receipt), or null. */
  numeral: string | null;
}

/** Split narration into sentences and locate the sentence containing
 *  `index` (the count lane's sentence-scoping arithmetic). Exported for the
 *  planner's ensemble count cue (one sentence-scoping implementation — the
 *  one-implementation law). */
export function sentenceContaining(narration: string, index: number): string | null {
  let start = 0;
  for (const sentence of narration.split(/(?<=[.!?])\s+/)) {
    const end = start + sentence.length + 1; // + the sentence separator
    if (index < end) return sentence;
    start = end;
  }
  return null;
}

/** The semantic counter decision for ONE scene's narration. PURE +
 *  deterministic. No counter-word → null (the lane never fires). The
 *  numeral must ride the cue's OWN sentence AND FOLLOW the cue — the count
 *  lane's documented trap ("a fixture title 'Beat 2' numbers anything")
 *  applies doubled here: the scaffold's richText glues the TITLE into the
 *  first sentence, so a numeral may only deliver the readout the evidence
 *  INTRODUCED ("the dashboard reads 1,200"), never one the title carried.
 *  No qualifying numeral → the honest empty readout (digits null). */
export function chooseSceneCounter(narration: string): WhiteboardCounterDecision | null {
  const hit = WB_COUNTER_CUE_RE.exec(narration);
  if (!hit || typeof hit.index !== "number") return null;
  const evidence = hit[0].toLowerCase();
  const sentence = sentenceContaining(narration, hit.index);
  if (!sentence) return { digits: null, evidence, numeral: null };
  const sentenceStart = narration.indexOf(sentence);
  // The cue's position within its sentence; numerals BEFORE it belong to
  // the title glue (or pre-amble), never to the readout the cue introduces.
  const cueInSentence = hit.index - sentenceStart;
  const numeralHit = WB_NUMERAL_RE.exec(sentence.slice(Math.max(0, cueInSentence + hit[0].length)));
  if (!numeralHit) return { digits: null, evidence, numeral: null };
  return {
    digits: numeralHit[1].replace(/,/g, ""),
    evidence,
    numeral: numeralHit[1],
  };
}

// ---------------------------------------------------------------------------
// WB-P5 A2 — the director's lane vocabulary. The placements the director
// deterministically emits (the ensemble cast, the emotion marks, the honest
// counter and its digits) ride the LLM lane's RESERVED law: the compose
// keeps them structural, the catalog never offers them, and the model's
// picks can neither replace nor duplicate them. The vocabulary lives HERE
// (the director owns it — the one-implementation law); llm-planner's
// isPlannerReservedAssetId consults it.
// ---------------------------------------------------------------------------

/** The asset-id prefixes the director emits. `char-` is the S-PAK-3 cast,
 *  `fx-` the emotion marks, `wb-digit-` the hand-digit alphabet. */
export const WB_DIRECTOR_LANE_PREFIXES: readonly string[] = ["char-", "fx-", "wb-digit-"];

/** The whole-id director assets (no prefix family). */
export const WB_DIRECTOR_LANE_IDS: readonly string[] = ["counter-display-blank"];

/** Whether an asset id belongs to a deterministic director lane. PURE. */
export function isDirectorLaneAssetId(id: string): boolean {
  return (
    WB_DIRECTOR_LANE_IDS.includes(id) ||
    WB_DIRECTOR_LANE_PREFIXES.some((p) => id.startsWith(p))
  );
}

// ---------------------------------------------------------------------------
// The decision records — the director's audit trail.
//
// Everything the director decided for a project, re-derived PURELY from the
// finished doc (the same functions the planner consulted — one truth, one
// writer). The records ride the doc's bookkeeping meta (`meta.director`)
// for humans and tools; the ENGINE never reads them (the meta law — the
// playbook block's own contract). A legacy doc without the records parses
// and serializes byte-identically (the additive law).
// ---------------------------------------------------------------------------

/** The minimal scene shape the records read (the WhiteboardScene subset). */
interface DirectorRecordScene {
  id: string;
  narration: string;
  placements: { assetId: string; attach?: { to: string } }[];
}

/** The full decision record for one project — the meta block's exact
 *  shape (a stable round-trip: the records the route attaches parse back
 *  identically). Marks: the fx-* placement the lane emitted (or null —
 *  the honest absence is recorded too), with the evidence that earned it.
 *  Pure + deterministic; the scaffold route attaches this to
 *  `meta.director` at the doc seam. */
export function directorRecordsForProject(scenes: DirectorRecordScene[]): {
  marks: WhiteboardMarkDecision[];
  ensembles: {
    sceneId: string;
    figures: string[];
    why: string;
    evidence: string;
    castCount: number;
  }[];
  counters: (WhiteboardCounterDecision & { sceneId: string })[];
} {
  const marks: WhiteboardMarkDecision[] = [];
  const ensembles: {
    sceneId: string;
    figures: string[];
    why: string;
    evidence: string;
    castCount: number;
  }[] = [];
  const counters: (WhiteboardCounterDecision & { sceneId: string })[] = [];
  for (const scene of scenes) {
    const markPlacement = scene.placements.find((pl) => pl.assetId.startsWith("fx-"));
    const mark = chooseSceneMark(scene.narration);
    marks.push({
      sceneId: scene.id,
      mark: markPlacement ? (markPlacement.assetId as WhiteboardMarkDecision["mark"]) : null,
      why: mark?.why ?? (markPlacement ? "the mark rode an authored placement" : "no feeling evidence in the narration — no mark"),
      evidence: mark?.evidence ?? "",
    });
    const ensemble = chooseSceneEnsemble(scene.narration);
    if (ensemble !== null) {
      const castCount = scene.placements.filter((pl) => pl.assetId.startsWith("char-")).length;
      ensembles.push({
        sceneId: scene.id,
        figures: ensemble.figures,
        why: ensemble.why,
        evidence: ensemble.evidence,
        castCount,
      });
    }
    const counter = chooseSceneCounter(scene.narration);
    if (counter !== null) counters.push({ ...counter, sceneId: scene.id });
  }
  return { marks, ensembles, counters };
}
