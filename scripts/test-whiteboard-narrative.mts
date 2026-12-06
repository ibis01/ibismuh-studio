#!/usr/bin/env node
// whiteboard visual narrative suite — WB-P1 (the P2 receipt's three named gaps).
//
// The P2 closing receipt (docs/audits/wb-p2-after-receipt.md) named the NEXT
// honest gaps and this suite pins their closures:
//
//   §5.1  THE AUDIENCE ENSEMBLE — the planner now reads people-language and
//         boards DISTINCT figures from S-PAK-3 (pose diversity is the law: a
//         group of the same pose is one figure stamped). The narration's own
//         count cue sizes the cast. People-free boards are byte-identical.
//   §5.2  THE DIRECTOR'S SEMANTIC MARK CHOICE — the emotion marks are chosen
//         by narration evidence (worry → sweat, success → tick, speech →
//         bubble), hung AT the cast (the WB-P2-F attach law), with the
//         decision's evidence recorded in the doc's meta (re-derivable,
//         engine-ignored).
//   §5.3  THE HONEST DATA COUNTER — the digit-baked "24" counter is never
//         planner-picked; the counter lane boards the BLANK display and
//         draws the narration's OWN numeral as hand-digit placements
//         attached to the display's interior. No numeral in the evidence
//         sentence → the honest empty readout.
//
// Run: npm run test:whiteboard-narrative   (pure — no DB, no DOM; CI step)

import {
  WB_ENSEMBLE_CAST_COUNT,
  buildGeneratedCards,
  parseWhiteboardDoc,
  scaffoldWhiteboardProject,
  serializeWhiteboardDoc,
} from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import {
  WB_COUNTER_CUE_RE,
  WB_ENSEMBLE_RULES,
  WB_MARK_RULES,
  chooseSceneCounter,
  chooseSceneEnsemble,
  chooseSceneMark,
  directorRecordsForProject,
} from "../src/lib/ibismuh/whiteboard/mark-director";
import {
  composeLlmScaffold,
  isPlannerReservedAssetId,
  normalizeLlmScenePlans,
} from "../src/lib/ibismuh/whiteboard/llm-planner";
import { isDirectorLaneAssetId } from "../src/lib/ibismuh/whiteboard/mark-director";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { parseWhiteboardDocMeta } from "../src/lib/ibismuh/playbooks/provenance";
import { buildGeometry, estimateProjectFrames, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import type { AssetGeometry } from "../src/lib/ibismuh/whiteboard/timing";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
}

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? `assertion failed in "${suite}"`);
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a} (in "${suite}")`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    failures.push(`${suite} — ${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.log(`  ✗ ${name}`);
  }
}

// --- fixtures -----------------------------------------------------------------

const VIDEO = "cmwi2xgbm0007qaga69fp6zzh"; // a cuid-shaped id (the charset law's real shape)
const cards = buildGeneratedCards({ videoId: VIDEO, topic: "Growth", lastNarration: "Start with one check." });
const LIB = loadLibrary(cards);

const rich = (narrations: string[]) =>
  scaffoldWhiteboardProject({
    scenes: narrations.map((n, i) => ({ index: i + 1, title: `Beat ${i + 1}`, narration: n })),
    topic: "Growth",
    generatedAssets: cards,
  });

/** Synthetic geometry for the wire pins: one stroke per asset id. */
function unitGeo(ids: string[]): Map<string, AssetGeometry> {
  return buildGeometry(ids.map((id) => ({ id, paths: [{ id: "p1", d: "M 0 0 L 100 0" }] })));
}

const v = (p: unknown) => validateWhiteboardProject(p, LIB.libraryIndex);

// --- 1. LIBRARY ---------------------------------------------------------------

suiteStart("library — the honest counter's parts");

await test("loadLibrary passes with the new pack (the W3 gate runs at load)", () => {
  // loadLibrary already ran above; a failing built-in would have thrown.
  ok(LIB.assets.get("counter-display-blank"), "the blank display is registered");
  for (let d = 0; d <= 9; d++) ok(LIB.assets.get(`wb-digit-${d}`), `wb-digit-${d} is registered`);
  ok(LIB.assets.get("counter-display"), "the original counter stays in the library (hand-authored docs render it)");
  eq(LIB.warnings.filter((w) => w.assetId.startsWith("wb-digit-") || w.assetId === "counter-display-blank").length, 0, "no validator warnings on the new assets");
});

await test("the blank display carries the interior headAnchor (digits never float)", () => {
  const blank = LIB.assets.get("counter-display-blank");
  if (!blank) throw new Error("the blank display exists");
  eq(blank.headAnchor, { x: 80, y: 50 }, "the attach law resolves digits INTO the display box");
});

await test("every digit asset is stroke-only, charset-legal, and single-M per path", () => {
  for (let d = 0; d <= 9; d++) {
    const extracted = LIB.extracted.get(`wb-digit-${d}`);
    if (!extracted) throw new Error(`wb-digit-${d} extracted`);
    ok(extracted.rejected.length === 0, `wb-digit-${d}: no rejected paths (${JSON.stringify(extracted.rejected)})`);
    for (const path of extracted.paths) {
      ok((path.strokeWidth ?? 0) >= 3 && (path.strokeWidth ?? 0) <= 7, `wb-digit-${d}/${path.id}: width in range`);
      ok(/^d\d[a-z0-9-]*$/.test(path.id), `wb-digit-${d}/${path.id}: id carries the digit and is charset-legal`);
      const mCount = (path.d.match(/M /g) ?? []).length;
      eq(mCount, 1, `wb-digit-${d}/${path.id}: ONE stroke (single M)`);
      ok(path.fill === undefined || path.fill === "none", `wb-digit-${d}/${path.id}: stroke-only (no pure fill on a digit)`);
    }
  }
});

// --- 2. §5.2 THE MARK DIRECTOR ------------------------------------------------

suiteStart("§5.2 — the semantic mark choice");

await test("worry evidence picks the sweat drop; success the tick; speech the bubble", () => {
  eq(chooseSceneMark("The launch is at risk and everyone is nervous.")?.assetId, "fx-sweat-drop");
  eq(chooseSceneMark("The migration finally succeeded.")?.assetId, "fx-tick");
  eq(chooseSceneMark("She explains how the loop closes.")?.assetId, "fx-speech-bubble");
});

await test("first-hit-wins: the rule table's order decides (the pick convention)", () => {
  // "risk" (sweat) rides before "succeeds" (tick) in the ordered table.
  eq(chooseSceneMark("The risky rollout finally succeeded.")?.assetId, "fx-sweat-drop");
});

await test("no evidence → null (the honest absence — no mark is a decision too)", () => {
  eq(chooseSceneMark("Growth follows the trend."), null);
});

await test("determinism: the same narration decides the same mark", () => {
  const a = chooseSceneMark("The pressure mounts before the launch.");
  const b = chooseSceneMark("The pressure mounts before the launch.");
  eq(a, b);
});

await test("every mark rule names a registered library asset", () => {
  for (const rule of WB_MARK_RULES) ok(LIB.assets.get(rule.assetId), `${rule.assetId} is registered`);
});

// --- 2b. §5.2 THE SPEECH-VERB BATTERY (WB-P5) ---------------------------------
//
// The regression this battery pins: the speech rule wrote its inflections as
// a CHARACTER CLASS — `say[s|ing]?` (the chars s, |, i, n, g) — where the
// alternation `(s|ing)` was meant. A class consumes ONE character, so every
// progressive form ("saying", "telling", "speaking", "explaining", ...) could
// never match: after the stem, `\b` demanded a boundary the remaining "ng"
// (or "ing") does not provide. The bubble only rode past-tense luck ("said",
// "told", "spoke"). The fix is the alternation group; this battery pins the
// full inflection table so the class-shape bug can never return silently.

/** The required coverage table (each entry: the narration and the token it
 *  must evidence). The carrier sentences stay natural; the pin is the TOKEN
 *  match landing fx-speech-bubble. */
const SPEECH_VERB_FIXTURES: [string, string][] = [
  // the prompt's required table — say/says/said/saying
  ["say", "What does the ledger say about March?"],
  ["says", "The meter says the tank is full."],
  ["said", "She said the shipment lands Friday."],
  ["saying", "He kept saying the numbers aloud."],
  // tell/tells/told/telling
  ["tell", "Let me tell the whole story."],
  ["tells", "The graph tells the story clearly."],
  ["told", "He told the crew to rest."],
  ["telling", "She is telling the story to the room."],
  // speak/speaks/spoke/speaking
  ["speak", "May I speak at the podium?"],
  ["speaks", "She speaks plainly about the deadline."],
  ["spoke", "He spoke for ten minutes."],
  ["speaking", "She is speaking at the summit."],
  // explain/explains/explained/explaining
  ["explain", "Let me explain how the loop closes."],
  ["explains", "She explains the diagram step by step."],
  ["explained", "He explained the delay to the client."],
  ["explaining", "She is explaining the whole diagram."],
];

suiteStart("§5.2b — the speech-verb inflection battery (the [s|ing] regression)");

await test("every required speech-verb inflection earns the bubble", () => {
  for (const [token, narration] of SPEECH_VERB_FIXTURES) {
    eq(chooseSceneMark(narration)?.assetId, "fx-speech-bubble", token);
    eq(chooseSceneMark(narration)?.evidence, token.toLowerCase(), `evidence is the token (${token})`);
  }
});

await test("the extended speech families carry their progressive forms too", () => {
  for (const narration of [
    "She is asking for the numbers.",
    "He is answering every question.",
    "The mayor is announcing the plan.",
    "The judge is declaring the results.",
    "She is mentioning the constraint again.",
    "The report is revealing the gap.",
    "He is confessing the mistake.",
    "The crowd is shouting the score.",
  ]) {
    eq(chooseSceneMark(narration)?.assetId, "fx-speech-bubble", narration);
  }
});

await test("punctuation never blocks the evidence (quotes, commas, dashes)", () => {
  eq(chooseSceneMark(`She said, "Wait — the gate is open."`)?.assetId, "fx-speech-bubble");
  eq(chooseSceneMark("He said. Then he left the room.")?.assetId, "fx-speech-bubble");
  eq(chooseSceneMark("She was explaining—the whole thing—without notes.")?.assetId, "fx-speech-bubble");
});

await test("a negative statement still carries its evidence (the token decides, not the sentiment)", () => {
  eq(chooseSceneMark("Nobody said a word.")?.assetId, "fx-speech-bubble");
  eq(chooseSceneMark("He never explained the delay.")?.assetId, "fx-speech-bubble");
});

await test("noun ambiguity is a DOCUMENTED trade-off: 'saying' as a noun still evidences (the mark law gates at the boarded figure)", () => {
  // The deterministic engine is token-evidence-based; a POS tagger would be a
  // second brain. The attach law already gates marks at boarded figures (a
  // figureless scene never carries the bubble), so the residual risk is a
  // bubble at a figure in a scene that names a saying — a documented,
  // deliberate cost of the zero-AI law.
  eq(chooseSceneMark("The old saying holds: measure twice.")?.assetId, "fx-speech-bubble");
});

await test("no-evidence narration stays honest (null), including near-miss words", () => {
  eq(chooseSceneMark("Growth follows the trend."), null);
  eq(chooseSceneMark("The speech was long and the crowd stayed quiet."), null, "the NOUN 'speech' is not verb evidence");
  eq(chooseSceneMark("The verdict was final."), null);
});

await test("an authored fx placement without narration evidence records its own provenance", () => {
  const p = rich([
    "Growth follows the trend.",
    "Growth follows the trend again, with charts.",
    "The close stands.",
  ]);
  p.scenes[1] = {
    ...p.scenes[1],
    placements: [
      ...p.scenes[1].placements,
      { assetId: "fx-tick", placement: { x: 0.5, y: 0.5, scale: 1, rotateDeg: 0 } },
    ],
  };
  const records = directorRecordsForProject(p.scenes);
  const m = records.marks.find((x) => x.sceneId === "scene-2");
  if (!m) throw new Error("scene-2 carries a mark record");
  eq(m.mark, "fx-tick", "the record names the authored mark");
  eq(m.why, "the mark rode an authored placement", "the record says the mark was authored");
  eq(m.evidence, "", "no narration evidence is claimed for an authored mark");
});

await test("the decision record captures a progressive evidence word after the fix", () => {
  const p = rich([
    "Growth follows the trend.",
    "She is explaining the whole diagram.",
    "The close stands.",
  ]);
  const records = directorRecordsForProject(p.scenes);
  const m = records.marks.find((x) => x.sceneId === "scene-2");
  if (!m) throw new Error("scene-2 carries a mark record");
  eq(m.mark, "fx-speech-bubble", "the progressive form earns the bubble");
  eq(m.evidence, "explaining", "the record carries the matched token");
  eq(JSON.stringify(records), JSON.stringify(directorRecordsForProject(p.scenes)), "records re-derive identically (determinism)");
});

// --- 3. §5.1 THE ENSEMBLE -----------------------------------------------------

suiteStart("§5.1 — the audience ensemble");

await test("people-language earns a pose-DIVERSE cast (never one figure stamped)", () => {
  const team = chooseSceneEnsemble("The team ships the product every week.");
  if (!team) throw new Error("team narration earns a cast");
  eq(new Set(team.figures).size, team.figures.length, "the cast poses are DISTINCT");
  eq(team?.figures.length, 3, "the working-group cast rides three figures");
  const family = chooseSceneEnsemble("A family saves together.");
  eq(family?.figures, ["char-family-hands"], "the family register draws as its composed asset");
});

await test("the cast count rides the narration's own cue, sentence-scoped", () => {
  eq(WB_ENSEMBLE_CAST_COUNT("Two customers renew every quarter.", 0, 3), 2, "the 'two' words cast two");
  eq(WB_ENSEMBLE_CAST_COUNT("Three team members ship it.", 0, 3), 3, "'three' casts three");
  eq(WB_ENSEMBLE_CAST_COUNT("Customers renew every quarter.", 0, 3), 3, "no cue rides the natural cast");
  // Sentence-scoped: the count in a LATER sentence never shrinks this cast.
  eq(WB_ENSEMBLE_CAST_COUNT("Customers renew every quarter. Two of them churn.", 0, 3), 3);
  eq(WB_ENSEMBLE_CAST_COUNT("A family saves together.", 0, 1), 1, "the composed family rides its own count");
});

await test("no people-language → no cast (the honest absence)", () => {
  eq(chooseSceneEnsemble("Growth follows the trend."), null);
  eq(chooseSceneEnsemble("Revenue doubled in the chart's shadow."), null);
});

await test("every ensemble figure is a registered character", () => {
  for (const rule of WB_ENSEMBLE_RULES)
    for (const figure of rule.figures) ok(LIB.assets.get(figure), `${figure} is registered`);
});

// --- 4. §5.3 THE HONEST COUNTER ----------------------------------------------

suiteStart("§5.3 — the data counter's evidence");

await test("the cue vocabulary is the CONCRETE-readout register (bare 'data' refused)", () => {
  ok(WB_COUNTER_CUE_RE.test("The dashboard reads 1,200 signups."), "dashboard is a cue");
  ok(WB_COUNTER_CUE_RE.test("our metrics improved"), "metrics is a cue");
  ok(!WB_COUNTER_CUE_RE.test("the data backs the decision"), "bare 'data' is NOT a cue (conceptual sentences are not readout beats)");
  ok(!WB_COUNTER_CUE_RE.test("a number of reasons"), "bare 'number' is NOT a cue");
});

await test("the numeral must ride the CUE'S sentence (a stray figure never writes a digit)", () => {
  eq(chooseSceneCounter("The dashboard reads 1,200 signups.")?.digits, "1200", "the separator strips");
  eq(
    chooseSceneCounter("The dashboard tells the story. 42 percent arrived last quarter.")?.digits,
    null,
    "the numeral in the NEXT sentence is refused"
  );
  eq(chooseSceneCounter("The dashboard tells the story.")?.digits, null, "no numeral → the honest empty readout");
  eq(chooseSceneCounter("Growth follows the trend."), null, "no cue → the lane never fires");
});

await test("the drawn value is honest: separators stripped, determinism, and the TITLE GLUE trap closed", () => {
  const a = chooseSceneCounter("The score hits 9990.");
  const b = chooseSceneCounter("The score hits 9990.");
  eq(a, b);
  eq(a?.digits, "9990");
  eq(a?.numeral, "9990", "the record carries the numeral as written");
  // The count lane's documented trap: a fixture title's numeral numbers
  // nothing. The richText glues "Beat 2" into the evidence sentence — the
  // numeral may only FOLLOW the cue (the readout the evidence introduces).
  eq(chooseSceneCounter("Beat 2 The dashboard reads 1,200 signups.")?.digits, "1200", "the title's own numeral is refused, the narration's readout lands");
  eq(chooseSceneCounter("Beat 2 The dashboard tells the story.")?.digits, null, "a title-glued numeral alone never writes a digit");
});

// --- 5. THE WIRE --------------------------------------------------------------

suiteStart("the wire — the scaffold emits the lanes");

await test("a people narration boards the primary PLUS the cast (the support steps aside)", () => {
  const p = rich([
    "Growth follows the trend.",
    "The team ships the product every week.",
    "The close stands.",
  ]);
  const mid = p.scenes[1];
  const ids = mid.placements.map((pl) => pl.assetId);
  eq(ids.filter((id) => id.startsWith("char-")).length, 3, "the three-figure cast boarded");
  eq(new Set(ids.filter((id) => id.startsWith("char-"))).size, 3, "distinct poses");
  ok(!ids.includes("counter-display"), "the digit-baked counter is never planner-picked (the honesty law)");
  const r = v(p);
  ok(r.project !== null, `the ensemble scaffold validates clean: ${r.errors.join(" · ")}`);
});

await test("a counted cast sizes to the narration's cue", () => {
  const p = rich([
    "Growth follows the trend.",
    "Two customers renew every quarter.",
    "The close stands.",
  ]);
  const cast = p.scenes[1].placements.map((pl) => pl.assetId).filter((id) => id.startsWith("char-"));
  eq(cast.length, 2, "the 'two' words cast two figures");
});

await test("the mark hangs AT the cast with the attach law (never floating)", () => {
  const p = rich([
    "Growth follows the trend.",
    "The launch is at risk and the team feels the pressure.",
    "The close stands.",
  ]);
  const mid = p.scenes[1];
  const mark = mid.placements.find((pl) => pl.assetId === "fx-sweat-drop");
  if (!mark) throw new Error("the worry mark boarded");
  const figure = mid.placements.find((pl) => pl.assetId.startsWith("char-"));
  if (!figure) throw new Error("the cast boarded");
  eq(mark.attach?.to, figure.placementId ?? figure.assetId, "the mark attaches to the FIRST figure");
  ok(
    (mark.order ?? 0) > (figure.order ?? 0) &&
      (mark.order ?? 0) <= (figure.order ?? 0) + 1,
    "the mark draws RIGHT AFTER its figure (the hand never parks on the mark at settle)"
  );
  const r = v(p);
  ok(r.project !== null, `the mark scaffold validates clean: ${r.errors.join(" · ")}`);
});

await test("a cast with no feeling evidence carries NO mark (the honest absence)", () => {
  const p = rich([
    "Growth follows the trend.",
    "The team ships the product every week.",
    "The close stands.",
  ]);
  const fx = p.scenes[1].placements.filter((pl) => pl.assetId.startsWith("fx-"));
  eq(fx.length, 0, "no mark without evidence");
});

await test("the counter lane boards the BLANK display plus the narration's own digits", () => {
  const p = rich([
    "Growth follows the trend.",
    "The dashboard reads 1,200 signups.",
    "The close stands.",
  ]);
  const mid = p.scenes[1];
  const ids = mid.placements.map((pl) => pl.assetId);
  ok(ids.includes("counter-display-blank"), "the blank display boarded");
  eq(ids.filter((id) => id === "wb-digit-1").length, 1, "digit 1 boarded");
  eq(ids.filter((id) => id === "wb-digit-2").length, 1, "digit 2 boarded");
  eq(ids.filter((id) => id === "wb-digit-0").length, 2, "BOTH zeros boarded");
  const keys = mid.placements.map((pl) => pl.placementId ?? pl.assetId);
  eq(new Set(keys).size, keys.length, "the repeated zero carries the derived instance id (unique keys)");
  const digits = mid.placements.filter((pl) => pl.assetId.startsWith("wb-digit-"));
  for (const d of digits) eq(d.attach?.to, "counter-display-blank", "every digit attaches to the display");
  const r = v(p);
  ok(r.project !== null, `the counter scaffold validates clean: ${r.errors.join(" · ")}`);
  // The engine schedules the digits (they are ordinary placements).
  const events = scheduleScene(p.scenes[1], 8000, unitGeo(["counter-display-blank", ...Array.from({ length: 10 }, (_, d) => `wb-digit-${d}`)]));
  ok(events.length > 0, "the fill law schedules the counter scene");
});

await test("a counter cue without a numeral boards the honest EMPTY readout", () => {
  const p = rich([
    "Growth follows the trend.",
    "The dashboard tells the story.",
    "The close stands.",
  ]);
  const ids = p.scenes[1].placements.map((pl) => pl.assetId);
  ok(ids.includes("counter-display-blank"), "the blank display boarded");
  eq(ids.filter((id) => id.startsWith("wb-digit-")).length, 0, "no digits — never a made-up reading");
});

await test("the opener and closer never board the narrative lanes", () => {
  const p = rich([
    "The team gathers at the dashboard.",
    "Growth follows the trend.",
    "The team gathers at the dashboard again.",
  ]);
  const openerIds = p.scenes[0].placements.map((pl) => pl.assetId);
  const closerIds = p.scenes[2].placements.map((pl) => pl.assetId);
  ok(!openerIds.some((id) => id.startsWith("char-") || id.startsWith("wb-digit-")), "the opener stays card-shaped");
  ok(!closerIds.some((id) => id.startsWith("char-") || id.startsWith("wb-digit-")), "the closer stays card-shaped");
});

await test("the honesty corpus: the planner NEVER picks the digit-baked counter", () => {
  const narrations = [
    "The dashboard reads 42.",
    "Our metrics doubled overnight.",
    "The scoreboard says 87 to 24.",
    "The counter on the machine spins.",
    "Growth follows the trend, with data.",
    "The statistics favor the bold.",
  ];
  for (const narration of narrations) {
    const p = rich(["Growth follows the trend.", narration, "The close stands."]);
    for (const s of p.scenes)
      for (const pl of s.placements)
        ok(pl.assetId !== "counter-display", `the 24-counter never boards (${narration})`);
  }
});

// --- 6. BYTE-IDENTITY ---------------------------------------------------------

suiteStart("A2 — the director seam through the LLM lane (WB-P5)");

await test("the reserved-id law covers the director's lanes (compose keeps, catalog never offers, model refused)", () => {
  for (const id of ["char-explain", "char-family-hands", "fx-sweat-drop", "fx-speech-bubble", "counter-display-blank", "wb-digit-7"])
    ok(isDirectorLaneAssetId(id), `${id} is a director-lane asset`);
  ok(!isDirectorLaneAssetId("counter-display"), "the digit-baked counter is NOT a lane (it is never placed by anyone)");
  ok(!isDirectorLaneAssetId("coin-stack"), "a plain concept is not a lane");
  for (const id of ["char-explain", "fx-tick", "wb-digit-3", "counter-display-blank", "counter-display", "title-hero", "close-card", "hand-marker", "wb-title-x", "wb-kw-x"])
    ok(isPlannerReservedAssetId(id), `${id} is reserved to the planner`);
  ok(!isPlannerReservedAssetId("coin-stack"), "a plain concept stays pickable");
});

await test("the LLM compose keeps the director's cast, mark and digits STRUCTURAL (the model's picks never replace them)", () => {
  const scenesIn = [
    { index: 1, title: "Beat 1", narration: "Growth follows the trend." },
    { index: 2, title: "Beat 2", narration: "The team is explaining the whole rollout plan." },
    { index: 3, title: "Beat 3", narration: "The dashboard reads 1,200 signups." },
    { index: 4, title: "Beat 4", narration: "The close stands." },
  ];
  const native = scaffoldWhiteboardProject({ scenes: scenesIn, topic: "Growth", generatedAssets: cards });
  const castScene = native.scenes[1];
  const counterScene = native.scenes[2];
  const castPlacements = castScene.placements.filter((p) => isDirectorLaneAssetId(p.assetId));
  const counterPlacements = counterScene.placements.filter((p) => isDirectorLaneAssetId(p.assetId));
  ok(castPlacements.some((p) => p.assetId.startsWith("char-")), "the native base boarded a cast");
  ok(castPlacements.some((p) => p.assetId === "fx-speech-bubble"), "the progressive 'explaining' earns the bubble");
  ok(counterPlacements.some((p) => p.assetId === "counter-display-blank"), "the honest counter boarded");
  ok(counterPlacements.some((p) => p.assetId.startsWith("wb-digit-")), "the narration's digits boarded");
  // Synthetic SERVED plans (already normalized — the compose receives
  // normalization's output): the model's concepts must compose ALONGSIDE
  // the director's lanes, never over them.
  // Two REAL catalog concepts (the validator runs over the composed
  // project), distinct per scene — scene 3 carries scene 2's ink, and the
  // carried-ink law refuses a re-placement of the same asset.
  const [conceptA, conceptB] = [...LIB.assets.keys()]
    .filter((id) => !isDirectorLaneAssetId(id) && !isPlannerReservedAssetId(id))
    .slice(0, 2);
  const served = new Map([
    [2, { sceneIndex: 2, picks: [{ assetId: conceptA, x: 0.3, y: 0.4, scale: 1, rotateDeg: 0 }] }],
    [3, { sceneIndex: 3, picks: [{ assetId: conceptB, x: 0.3, y: 0.4, scale: 1, rotateDeg: 0 }] }],
  ]);
  const composed = composeLlmScaffold(native, scenesIn, served);
  for (const [scene, before] of [
    [composed.scenes[1], castPlacements],
    [composed.scenes[2], counterPlacements],
  ] as const) {
    for (const d of before) {
      const kept = scene.placements.find(
        (p) =>
          p.assetId === d.assetId &&
          p.placementId === d.placementId &&
          JSON.stringify(p.attach) === JSON.stringify(d.attach) &&
          p.order === d.order
      );
      ok(kept, `the director placement ${d.assetId} survived verbatim (attach + order intact)`);
    }
    ok(
      scene.placements.some((p) => p.assetId === conceptA || p.assetId === conceptB),
      "the model's concept composed alongside"
    );
    eq(scene.placements.filter((p) => isDirectorLaneAssetId(p.assetId)).length, before.length, "no lane duplicated");
  }
  const r = v(composed);
  ok(r.project !== null, `the composed scaffold validates clean: ${r.errors.join(" · ")}`);
});

await test("normalization REFUSES the model's picks of the director's lanes (end-to-end, with reasons)", () => {
  const scenesIn = [
    { index: 1, title: "Beat 1", narration: "The team is explaining the dashboard and it reads 1,200 signups." },
  ];
  const norm = normalizeLlmScenePlans(
    [
      {
        scene: 1,
        assets: [
          { assetId: "char-explain", x: 0.5, y: 0.5, scale: 1 },
          { assetId: "fx-speech-bubble", x: 0.5, y: 0.3, scale: 1 },
          { assetId: "counter-display", x: 0.2, y: 0.6, scale: 1 },
          { assetId: "wb-digit-2", x: 0.4, y: 0.6, scale: 1 },
          { assetId: "coin-stack", x: 0.7, y: 0.5, scale: 1 },
        ],
      },
    ],
    {
      scenes: scenesIn,
      catalogIds: new Set(["char-explain", "fx-speech-bubble", "counter-display", "wb-digit-2", "coin-stack"]),
      width: 1920,
      height: 1080,
    }
  );
  const picked = norm.served.get(1)?.picks.map((p) => p.assetId) ?? [];
  eq(picked, ["coin-stack"], "only the plain concept survived");
  for (const id of ["char-explain", "fx-speech-bubble", "counter-display", "wb-digit-2"]) {
    const d = norm.dropped.find((x) => x.assetId === id);
    ok(d, `${id} was dropped`);
    ok(d && /reserved for the engine/.test(d.reason), `${id}: the reason names the reservation law`);
  }
});

await test("unsupported-language narration degrades HONESTLY (no director lanes, no invented marks)", () => {
  const zh = scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "开场", narration: "每一个团队每周都在成长。" },
      { index: 2, title: "结论", narration: "成长永不止步。" },
    ],
    topic: "Growth",
    generatedAssets: cards,
  });
  for (const s of zh.scenes) {
    for (const pl of s.placements) {
      ok(!isDirectorLaneAssetId(pl.assetId), `scene ${s.id}: no director lane on a narration the rule tables cannot read (${pl.assetId})`);
    }
  }
  // The fallback cycle still teaches (the honest native primary), and the
  // board validates clean — degraded, never invented.
  ok(zh.scenes[0].placements.length > 0, "the fallback primary still boarded");
  const r = v(zh);
  ok(r.project !== null, `the degraded scaffold validates clean: ${r.errors.join(" · ")}`);
  eq(JSON.stringify(zh), JSON.stringify(scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "开场", narration: "每一个团队每周都在成长。" },
      { index: 2, title: "结论", narration: "成长永不止步。" },
    ],
    topic: "Growth",
    generatedAssets: cards,
  })), "the degradation is deterministic");
});

// --- 6b. BYTE-IDENTITY ---------------------------------------------------------

suiteStart("byte-identity — cue-free boards keep the pinned shape");

await test("a people-free, counter-free story emits NO narrative-lane fields", () => {
  const p = rich([
    "Growth follows the trend.",
    "Growth follows the trend again, with charts.",
    "Revenue compounds and the trend holds steady.",
    "The close stands.",
  ]);
  for (const s of p.scenes) {
    for (const pl of s.placements) {
      eq(pl.placementId, undefined, `scene ${s.id}: no placementId on a cue-free board`);
      eq(pl.attach, undefined, `scene ${s.id}/${pl.assetId}: no attach on a cue-free board`);
      ok(!pl.assetId.startsWith("char-"), `scene ${s.id}: no cast on a cue-free board`);
      ok(!pl.assetId.startsWith("wb-digit-"), `scene ${s.id}: no digits on a cue-free board`);
      ok(pl.assetId !== "counter-display-blank", `scene ${s.id}: no counter on a cue-free board`);
    }
  }
  eq(p.scenes[1].placements.length, 3, "the cue-free middle keeps primary + support + the G4 accent");
  // Determinism: the same story scaffolds byte-identically.
  const again = rich([
    "Growth follows the trend.",
    "Growth follows the trend again, with charts.",
    "Revenue compounds and the trend holds steady.",
    "The close stands.",
  ]);
  eq(JSON.stringify(p), JSON.stringify(again), "same story → byte-identical scaffold");
});

await test("the doc round-trips through parse/serialize with the lanes aboard", () => {
  const p = rich([
    "Growth follows the trend.",
    "The dashboard reads 1,200 signups and the team celebrates.",
    "The close stands.",
  ]);
  const doc = { rev: 1, project: p };
  const parsed = parseWhiteboardDoc(serializeWhiteboardDoc(doc));
  if (!parsed) throw new Error("the doc parses back");
  eq(JSON.stringify(parsed.project), JSON.stringify(p), "the wire is stable through the round-trip");
});

// --- 7. THE RECORDS -----------------------------------------------------------

suiteStart("the records — the director's audit trail");

await test("the decision records re-derive from the doc (marks, ensembles, counters)", () => {
  const p = rich([
    "Growth follows the trend.",
    "The launch is at risk and the team feels the pressure.",
    "The dashboard reads 1,200 signups.",
    "The close stands.",
  ]);
  const records = directorRecordsForProject(p.scenes);
  const mark = records.marks.find((m) => m.sceneId === "scene-2");
  if (!mark) throw new Error("scene-2 carries a mark record");
  eq(mark.mark, "fx-sweat-drop", "the record names the landed mark");
  ok(mark.evidence.length > 0, "the record carries the evidence word");
  const ensemble = records.ensembles.find((e) => e.sceneId === "scene-2");
  if (!ensemble) throw new Error("scene-2 carries an ensemble record");
  eq(ensemble.castCount, 3, "the record carries the delivered cast");
  const counter = records.counters.find((c) => c.sceneId === "scene-3");
  if (!counter) throw new Error("scene-3 carries a counter record");
  eq(counter.digits, "1200", "the record carries the honest digits");
  // Determinism: the records re-derive identically.
  eq(JSON.stringify(directorRecordsForProject(p.scenes)), JSON.stringify(records), "records re-derive identically");
});

await test("the records round-trip through the tolerant meta parser", () => {
  const p = rich([
    "Growth follows the trend.",
    "The team ships it and the dashboard reads 1200.",
    "The close stands.",
  ]);
  const records = directorRecordsForProject(p.scenes);
  const meta = parseWhiteboardDocMeta({
    director: {
      marks: records.marks,
      ensembles: records.ensembles,
      counters: records.counters,
    },
  });
  if (!meta) throw new Error("the meta parses");
  eq(meta.director?.marks, records.marks, "the marks round-trip");
  eq(meta.director?.ensembles, records.ensembles, "the ensembles round-trip");
  eq(meta.director?.counters, records.counters, "the counters round-trip");
  // Junk entries drop individually; junk blocks drop whole.
  const junk = parseWhiteboardDocMeta({ director: { marks: [{ sceneId: "scene-1" }] } });
  eq(junk, null, "a junk-only director block drops whole (no playable meta survives)");
});

await test("the clock-fit law (opt-in): the narrative scenes' clocks fit their ink", () => {
  const NARRATIONS = [
    "Growth follows the trend.",
    "The team ships it and the dashboard reads 1200.",
    "The close stands.",
  ];
  // Without the opt-in: no authored clock (byte-identity for legacy callers).
  const plain = rich(NARRATIONS);
  for (const s of plain.scenes) eq(s.durationMs, undefined, "no authored clock without the opt-in");
  // With the opt-in: the narrative middle's clock exceeds the narration
  // estimate (the estimator is the scheduler's OWN cost model — the fill
  // factor lands at 1 and the schedule completes before the cut).
  const geo = buildGeometry([...LIB.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const fitted = scaffoldWhiteboardProject({
    scenes: NARRATIONS.map((n, i) => ({ index: i + 1, title: `Beat ${i + 1}`, narration: n })),
    topic: "Growth",
    generatedAssets: cards,
    fitSceneClockToInk: true,
    geometry: geo,
  });
  const mid = fitted.scenes[1];
  ok(typeof mid.durationMs === "number" && mid.durationMs > 0, "the narrative scene's clock is authored");
  const narrationMs = (1000 / 2.6) * NARRATIONS[1].trim().split(/\s+/).filter(Boolean).length;
  if (!(typeof mid.durationMs === "number" && mid.durationMs > narrationMs))
    throw new Error(`the clock fits the ink (${mid.durationMs}ms vs narration ~${Math.round(narrationMs)}ms)`);
  // Determinism: the fitted scaffold is byte-identical on repeat.
  const again = scaffoldWhiteboardProject({
    scenes: NARRATIONS.map((n, i) => ({ index: i + 1, title: `Beat ${i + 1}`, narration: n })),
    topic: "Growth",
    generatedAssets: cards,
    fitSceneClockToInk: true,
    geometry: geo,
  });
  eq(JSON.stringify(fitted), JSON.stringify(again), "the fitted scaffold is deterministic");
});

await test("the beat-overflow law (WB-P3): the render clock never truncates the ink", () => {
  // An UNFITTED scaffold (a legacy caller's shape: no authored clocks) with
  // a simulated SHORT VO — the Phase 1 finding's exact truncation shape.
  const unfit = scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "Beat 1", narration: "Growth follows the trend." },
      { index: 2, title: "Beat 2", narration: "The team ships the work under real pressure every week." },
      { index: 3, title: "Beat 3", narration: "The close stands." },
    ],
    topic: "Growth",
    generatedAssets: cards,
  });
  eq(unfit.scenes[1].durationMs, undefined, "no authored clock (the legacy shape)");
  const geo = buildGeometry([...LIB.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const vo = new Map([["scene-2", 4000], ["scene-1", 3500], ["scene-3", 3000]]);
  const withFloors = estimateProjectFrames(unfit, vo, geo);
  const legacy = estimateProjectFrames(unfit, vo);
  // The law: the ensemble scene's delivered clock exceeds the VO tail (the
  // scheduler's own minimal completing window wins); the legacy caller
  // (no geometry) keeps the byte-identical truncating clock.
  ok(withFloors.sceneMs[1] > 4000 + 350, `the ink floor wins (${withFloors.sceneMs[1]}ms > the VO tail)`);
  ok(legacy.sceneMs[1] <= 4350, `the legacy clock truncates (${legacy.sceneMs[1]}ms — the shape the frames caught)`);
  ok(withFloors.sceneMs[1] > legacy.sceneMs[1], "the floor extends the truncating clock");
  // The floors only EXTEND — no clock shrinks below its legacy delivery.
  withFloors.sceneMs.forEach((ms, i) => ok(ms >= legacy.sceneMs[i], `scene ${i + 1}: the floor never shrinks a clock`));
  // An AUTHORED clock always stands — senior to the floor (the frozen
  // corpus's hand-tuned clocks; the frozen baseline's byte law).
  const fitted = scaffoldWhiteboardProject({
    scenes: unfit.scenes.map((s) => ({ ...s, narration: s.narration })),
    topic: "Growth",
    generatedAssets: cards,
    fitSceneClockToInk: true,
    geometry: geo,
  });
  const fittedFrames = estimateProjectFrames(fitted, vo, geo);
  fitted.scenes.forEach((s, i) => {
    const authored = s.durationMs ?? 0;
    if (authored > 0) eq(fittedFrames.sceneMs[i], Math.round(authored), `scene ${i + 1}: the authored clock stands, senior to the floor`);
  });
});

// --- report -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
