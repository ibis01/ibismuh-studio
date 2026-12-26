// test-story-duration-planner.mts — THE KB-01 BEAT-BUDGET BATTERY.
//
// The story lane's scene count follows the narration's estimated speaking
// time — never a fixed quota. This battery pins the duration laws offline
// (no DB, no network, no provider):
//
//   A. THE BUDGET LAW     — targetCompositionCount: ~7–10 compositions at
//                          60–90s, ~20–25 at 300s (the KB-01 brief's pins),
//                          proportional above, monotone in between.
//   B. THE SPLITTER LAW   — splitNarrationBeats: the deterministic split
//                          lands on the budget, covers the script EXACTLY
//                          once in order (no drop, no duplication), never
//                          cuts mid-atom, prefers paragraph boundaries and
//                          temporal-cue seams, and rebalances both ways
//                          (merge-down / split-up). Same script → same
//                          plan, byte for byte.
//   C. THE VALIDATOR LAW  — validateLlmStory (the KB-01R range protocol):
//                          ordered, consecutive, non-overlapping sentence
//                          ranges covering every atom exactly once, inside
//                          the SAME budget; gaps, overlaps, reordering,
//                          unknown indices and malformed plans are REFUSED
//                          WITH A REASON (never silently truncated); the
//                          narration is reconstructed FROM THE SOURCE; the
//                          deterministic splitter serves as the declared
//                          fallback.
//   D. THE PLANNER SEAM   — planStory end-to-end (offline): creator scenes
//                          win as-is; a script-only brief plans inside the
//                          budget through the declared deterministic path;
//                          stable ids, declared estimates, the unchanged
//                          kenburns camera, and a clean admission verdict.
//
// Run: npm run test:story-duration   (pure — CI step)

import assert from "node:assert/strict";
import {
  estimateNarrationMs,
  collapse,
  planLane,
  planStory,
  type PlannerInput,
} from "../src/lib/ibismuh/planners/index";
import {
  atomizeNarration,
  compositionBand,
  splitNarrationBeats,
  targetCompositionCount,
  validateLlmStory,
} from "../src/lib/ibismuh/planners/story";
import { validateLaneScenes } from "../src/lib/ibismuh/lane-payload";

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------- the fixtures (deterministic six-word sentences, 2680ms each) ----------

const WORDS_A = ["The", "A", "Every", "One", "Each", "That", "Some"];
const WORDS_B = ["caravan", "merchant", "traveler", "guard", "scribe", "navigator", "hunter"];
const WORDS_C = ["walks", "rides", "counts", "maps", "guards", "measures", "records"];
const WORDS_D = ["the", "a", "every", "one", "each", "that", "some"];
const WORDS_E = ["valley", "plateau", "market", "harbor", "oasis", "ridge", "courtyard"];
const WORDS_F = ["slowly", "steadily", "boldly", "calmly", "eagerly", "quietly", "briskly"];

/** One six-word declarative sentence — estimateNarrationMs = 6·380 + 400 = 2680ms. */
function sentence(i: number): string {
  return `${WORDS_A[i % 7]} ${WORDS_B[i % 7]} ${WORDS_C[i % 7]} ${WORDS_D[i % 5]} ${WORDS_E[i % 7]} ${WORDS_F[i % 7]}.`;
}

/** n sentences split into paragraphs of `per` (blank-line separated). */
function scriptOf(n: number, per: number): string {
  const paragraphs: string[] = [];
  for (let start = 0; start < n; start += per) {
    const parts: string[] = [];
    for (let i = start; i < Math.min(start + per, n); i++) parts.push(sentence(i));
    paragraphs.push(parts.join(" "));
  }
  return paragraphs.join("\n\n");
}

const SENTENCE_MS = estimateNarrationMs(sentence(0));
assert.equal(SENTENCE_MS, 2680, "fixture sentences must estimate to 2680ms");

// 60s: 22 sentences ≈ 58.96s → target 7 · 90s: 33 ≈ 88.44s → target 10 ·
// 300s: 112 ≈ 300.16s → target 25.
const SCRIPT_60 = scriptOf(22, 10);
const SCRIPT_90 = scriptOf(33, 10);
const SCRIPT_300 = scriptOf(112, 10);

const strip = (s: string): string => s.replace(/\s+/g, "");

// ---------- A. the budget law ----------

await test("A1 the KB-01 pins: 60s → 7, 90s → 10, 300s → 25 compositions", () => {
  assert.equal(targetCompositionCount(estimateNarrationMs(SCRIPT_60)), 7);
  assert.equal(targetCompositionCount(estimateNarrationMs(SCRIPT_90)), 10);
  assert.equal(targetCompositionCount(estimateNarrationMs(SCRIPT_300)), 25);
  assert.equal(targetCompositionCount(60000), 7);
  assert.equal(targetCompositionCount(90000), 10);
  assert.equal(targetCompositionCount(300000), 25);
});

await test("A2 the budget is monotone and stays proportional above five minutes", () => {
  const t = (sec: number) => targetCompositionCount(sec * 1000);
  assert.ok(t(30) <= t(60) && t(60) <= t(90), `monotone below 90s: ${t(30)}, ${t(60)}, ${t(90)}`);
  assert.ok(t(90) <= t(150) && t(150) <= t(300), `monotone 90s→300s: ${t(90)}, ${t(150)}, ${t(300)}`);
  assert.ok(t(150) >= 10 && t(150) <= 25, `150s interpolates inside the band: ${t(150)}`);
  assert.equal(t(600), 50, "600s → ~one composition per 12s of narration");
  assert.ok(t(3600) > 100, "an hour-long narration is never crushed into a handful of scenes");
});

await test("A3 the acceptance band brackets the target and never goes under 1", () => {
  const band300 = compositionBand(300000);
  assert.deepEqual(band300, { min: 20, max: 25 });
  const band60 = compositionBand(60000);
  assert.deepEqual(band60, { min: 7, max: 10 });
  assert.ok(compositionBand(1200).min >= 1, "even a tiny script keeps a ≥1 floor");
});

await test("A4 adversarial normal one-minute two-scene plan is refused", () => {
  const atoms = atomizeNarration(SCRIPT_60);
  const band = compositionBand(60000, atoms.length);
  const v = validateLlmStory(rangeAnswer(atoms.length, 2), band, atoms);
  assert.equal(v.ok, false, "two oversized scenes must not pass a normal one-minute budget");
  if (!v.ok) assert.match(v.reason, /under the duration budget/);
});

// ---------- B. the splitter law ----------

await test("B1 the 60s script splits into the 7–10 composition window", () => {
  const beats = splitNarrationBeats(SCRIPT_60);
  assert.ok(beats.length >= 7 && beats.length <= 10, `got ${beats.length}`);
});

await test("B2 the 90s script splits into the 7–10 composition window", () => {
  const beats = splitNarrationBeats(SCRIPT_90);
  assert.ok(beats.length >= 7 && beats.length <= 10, `got ${beats.length}`);
});

await test("B3 the five-minute script splits into the 20–25 composition window", () => {
  const beats = splitNarrationBeats(SCRIPT_300);
  assert.ok(beats.length >= 20 && beats.length <= 25, `got ${beats.length}`);
});

await test("B4 complete narration coverage, in order, exactly once (all three scripts)", () => {
  for (const script of [SCRIPT_60, SCRIPT_90, SCRIPT_300]) {
    const beats = splitNarrationBeats(script);
    const joined = beats.map(strip).join("");
    assert.equal(joined, strip(script), "the atoms joined in order re-cover the script byte-exactly (whitespace aside)");
    assert.ok(strip(beats[0]).length > 0 && strip(script).startsWith(strip(beats[0])), "the first composition is the script's prefix");
  }
});

await test("B5 no composition cuts mid-atom: every scene ends on a sentence boundary", () => {
  for (const script of [SCRIPT_60, SCRIPT_90, SCRIPT_300]) {
    for (const beat of splitNarrationBeats(script)) {
      assert.match(beat, /[.!?]$/, `a composition ends mid-sentence: "${beat.slice(-40)}"`);
    }
  }
});

await test("B6 the split is deterministic: same script → same plan, byte for byte", () => {
  for (const script of [SCRIPT_60, SCRIPT_90, SCRIPT_300]) {
    assert.deepEqual(splitNarrationBeats(script), splitNarrationBeats(script));
  }
});

await test("B7 a one-sentence script plans exactly one honest composition", () => {
  const script = "The plane flies.";
  assert.deepEqual(splitNarrationBeats(script), [script], "no invented scenes, no dropped narration");
});

await test("B8 a two-sentence script splits at the sentence boundary", () => {
  const beats = splitNarrationBeats("The plane flies. Lift holds it up.");
  assert.equal(beats.length, 2);
  assert.equal(strip(beats.map((b) => b).join(" ")), strip("The plane flies. Lift holds it up."));
});

await test("B9 paragraph boundaries are preferred seams: paragraphs stay whole when the budget allows", () => {
  // 8 paragraphs × 3 sentences (8.04s each) ≈ 64.3s → target 7 < 8 paragraphs:
  // the walk closes every paragraph seam (8 groups) and the merge-down joins
  // the leanest adjacent pair — every paragraph's sentences stay contiguous.
  const script = scriptOf(24, 3);
  const beats = splitNarrationBeats(script);
  assert.equal(beats.length, 7, `got ${beats.length}`);
  const paragraphs = script.split(/\n{2,}/).map(strip);
  // Every paragraph must appear VERBATIM inside exactly one composition.
  for (const p of paragraphs) {
    const hosts = beats.filter((b) => strip(b).includes(p));
    assert.equal(hosts.length, 1, "a paragraph is never split across compositions when the budget allows");
  }
});

await test("B10 the rebalance splits the heaviest multi-sentence scene while under target", () => {
  // 5 paragraphs × 6 sentences (16.08s each) ≈ 80.4s → target 9 > 5 paragraphs:
  // the split-up path divides the heaviest scenes at their time-midpoints.
  const script = scriptOf(30, 6);
  const beats = splitNarrationBeats(script);
  assert.equal(beats.length, 9, `got ${beats.length}`);
  assert.equal(beats.map(strip).join(""), strip(script), "coverage survives the rebalance");
});

await test("B11 temporal cues are preferred seams: the cue sentence OPENS its composition", () => {
  // 14 six-word sentences ≈ 37.5s → target 4, window 9.38s. Cues at atoms
  // 3 and 10 land inside the mostly-spent band, so the walk closes EARLY
  // at those seams: compositions open on the cue sentences.
  const atoms: string[] = [];
  for (let i = 0; i < 14; i++) {
    const base = sentence(i);
    if (i === 3) atoms.push(`Then ${base.split(" ").slice(1).join(" ")}`);
    else if (i === 10) atoms.push(`Suddenly ${base.split(" ").slice(1).join(" ")}`);
    else atoms.push(base);
  }
  const script = atoms.join(" ");
  const beats = splitNarrationBeats(script);
  assert.equal(beats.length, 4, `got ${beats.length}`);
  assert.match(beats[1], /^Then /, "the 'Then' sentence opens its composition");
  assert.match(beats[3], /^Suddenly /, "the 'Suddenly' sentence opens its composition");
  assert.equal(beats.map(strip).join(""), strip(script), "coverage holds across the cue seams");
});

await test("B12 the cue seams genuinely change the cut points (not a coincidence)", () => {
  // The same 14 sentences WITHOUT cues close at plain spent boundaries —
  // a different grouping than B11's cue-driven plan.
  const plain: string[] = [];
  for (let i = 0; i < 14; i++) plain.push(sentence(i));
  const cueScript = plain
    .map((s, i) => (i === 3 ? `Then ${s.split(" ").slice(1).join(" ")}` : i === 10 ? `Suddenly ${s.split(" ").slice(1).join(" ")}` : s))
    .join(" ");
  const plainScript = plain.join(" ");
  const withCues = splitNarrationBeats(cueScript);
  const withoutCues = splitNarrationBeats(plainScript);
  assert.equal(withCues.map(strip).join(""), strip(cueScript), "the cue plan covers its own script");
  assert.equal(withoutCues.map(strip).join(""), strip(plainScript), "the plain plan covers its own script");
  assert.notDeepEqual(
    withCues,
    withoutCues,
    "the cue seams move the cut points (a different grouping for the same atoms)",
  );
});

// ---------- C. the validator law (the KB-01R range protocol) ----------

const ATOMS_60 = atomizeNarration(SCRIPT_60);
const ATOMS_300 = atomizeNarration(SCRIPT_300);

/** The validator's reconstruction of one scene: the atoms' own text. */
const collapseOf = (atoms: { text: string }[]): string => collapse(atoms.map((a) => a.text).join(" "));

/** A well-formed consecutive range plan: `sceneCount` ordered, contiguous,
 *  non-overlapping ranges covering ALL atoms exactly once, with the
 *  protocol's visual intents and the bible rows. `bend` corrupts a copy
 *  for the adversarial refusals. */
function rangeAnswer(
  atomsCount: number,
  sceneCount: number,
  bend?: (scenes: Record<string, unknown>[]) => void,
): Record<string, unknown> {
  const per = Math.floor(atomsCount / sceneCount);
  const rem = atomsCount % sceneCount;
  const scenes: Record<string, unknown>[] = [];
  let cursor = 0;
  for (let i = 0; i < sceneCount; i++) {
    const size = per + (i < rem ? 1 : 0);
    scenes.push({ first: cursor, last: cursor + size - 1, visualIntent: `board ${i}` });
    cursor += size;
  }
  if (bend) bend(scenes);
  return {
    scenes,
    characters: [{ name: "The Guide", description: "seasoned traveler", wardrobe: "travel cloak" }],
    locations: [{ name: "The Ridge", description: "high wind-swept rocks" }],
  };
}

await test("C1 malformed answers are refused with a named reason (no throw)", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  for (const raw of [null, "hello", 42, [1, 2, 3], {}, { scenes: "junk" }, { scenes: [1, "x", {}] }]) {
    const v = validateLlmStory(raw, band, ATOMS_300);
    assert.equal(v.ok, false, `raw ${JSON.stringify(raw).slice(0, 40)} must be refused`);
    if (!v.ok) assert.ok(v.reason.length > 0, "every refusal names its reason");
  }
});

await test("C2 an under-budget plan is refused, never padded", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  const v = validateLlmStory(rangeAnswer(ATOMS_300.length, band.min - 1), band, ATOMS_300);
  assert.equal(v.ok, false);
  if (!v.ok) assert.match(v.reason, /under the duration budget/);
});

await test("C3 an over-budget plan is REFUSED, never silently truncated", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  const v = validateLlmStory(rangeAnswer(ATOMS_300.length, band.max + 1), band, ATOMS_300);
  assert.equal(v.ok, false, "the no-truncation law: an over-band plan is a refusal, not a clipped plan");
  if (!v.ok) assert.match(v.reason, /over the duration budget/);
});

await test("C4 the range law's refusals, each NAMED: gap, overlap, reorder, unknown, inverted, non-integer, junk row, no intent, uncovered tail", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  const N = ATOMS_300.length;
  const refused = (answer: Record<string, unknown>, pattern: RegExp, label: string): void => {
    const v = validateLlmStory(answer, band, ATOMS_300);
    assert.equal(v.ok, false, `${label} must be refused`);
    if (!v.ok) assert.match(v.reason, pattern, `${label}: ${v.reason}`);
  };
  // A 22-scene plan rides INSIDE the 300s band [20,31] — every corruption
  // below is caught by the RANGE law, not the count law.
  refused(rangeAnswer(N, 22, (s) => { s[1].first = 10; }), /skips sentences .*missing/, "gap");
  refused(rangeAnswer(N, 22, (s) => { s[1].first = 2; }), /reorders or overlaps/, "overlap");
  refused(
    rangeAnswer(N, 22, (s) => { const a = s[0]; s[0] = s[1]; s[1] = a; }),
    /(skips sentences|reorders or overlaps)/,
    "reorder",
  );
  refused(rangeAnswer(N, 22, (s) => { s[21].last = N + 3; }), /unknown sentence index/, "unknown index");
  refused(
    rangeAnswer(N, 22, (s) => { s[10].first = 60; s[10].last = 50; }),
    /malformed sentence range/,
    "inverted",
  );
  refused(rangeAnswer(N, 22, (s) => { s[4].first = 20.5; }), /malformed sentence range/, "non-integer index");
  refused(rangeAnswer(N, 22, (s) => { s[2] = "junk"; }), /scene 3 is not an object/, "junk row");
  refused(rangeAnswer(N, 22, (s) => { delete s[3].visualIntent; }), /no visual intent/, "missing intent");
  refused(rangeAnswer(N, 22, (s) => { s[21].last = N - 4; }), /uncovered \(missing narration\)/, "uncovered tail");
});

await test("C5 a valid in-band plan is accepted: narration reconstructed FROM THE SOURCE", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  const answer = rangeAnswer(ATOMS_300.length, 22);
  (answer.scenes as Record<string, unknown>[])[7].narration = "INVENTED WORDS THAT WERE NEVER IN THE SCRIPT";
  const v = validateLlmStory(answer, band, ATOMS_300);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? "" : v.reason));
  if (v.ok) {
    assert.equal(v.scenes.length, 22);
    // The answer's invented narration field is IGNORED — the reconstruction
    // is the atoms' own text.
    assert.equal(v.scenes[0].narration, collapseOf(ATOMS_300.slice(0, 6)));
    assert.equal(v.scenes[7].narration, collapseOf(ATOMS_300.slice(37, 42)));
    assert.equal(v.bible.characters.length, 1);
    assert.equal(v.bible.locations.length, 1);
    // The full-coverage law at the validator: the reconstructed narrations
    // re-cover the script exactly once (whitespace aside).
    assert.equal(v.scenes.map((s) => strip(s.narration)).join(""), strip(SCRIPT_300));
  }
});

await test("C6 the band edges are accepted (min and max)", () => {
  const band = compositionBand(300000, ATOMS_300.length);
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_300.length, band.min), band, ATOMS_300).ok, true);
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_300.length, band.max), band, ATOMS_300).ok, true);
});

await test("C7 the validator rides the SAME budget the splitter follows", () => {
  // A 60s script's production band [7,10]: the two-oversized-scene plan cannot
  // masquerade as valid, while the budget target itself is accepted.
  const band = compositionBand(estimateNarrationMs(SCRIPT_60), ATOMS_60.length);
  assert.deepEqual(band, { min: 7, max: 10 }, JSON.stringify(band));
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_60.length, 1), band, ATOMS_60).ok, false, "one oversized scene for a 60s script is refused");
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_60.length, 2), band, ATOMS_60).ok, false, "two oversized scenes for a 60s script are refused");
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_60.length, 7), band, ATOMS_60).ok, true, "the 7-composition target is accepted");
  assert.equal(validateLlmStory(rangeAnswer(ATOMS_60.length, 14), band, ATOMS_60).ok, false, "over the 60s band is refused");
});

await test("C8 the JUSTIFIED sparse-script exception: the band collapses to the atoms", () => {
  // Three atoms: the naive target (4) cannot be forced — the band collapses
  // to what the source supports ([1,3]), a 2-scene plan is accepted, and a
  // 4-scene over-shred is refused.
  const sparse = "The plane lifts. The air accelerates. The wing holds.";
  const atoms = atomizeNarration(sparse);
  const band = compositionBand(estimateNarrationMs(sparse), atoms.length);
  assert.deepEqual(band, { min: 1, max: 3 }, JSON.stringify(band));
  assert.equal(validateLlmStory(rangeAnswer(atoms.length, 2), band, atoms).ok, true, "a sparse script may plan fewer compositions");
  assert.equal(validateLlmStory(rangeAnswer(atoms.length, 4), band, atoms).ok, false, "more scenes than atoms is refused");
});

// ---------- D. the planner seam (offline end-to-end) ----------

function plannerInput(brief: Partial<PlannerInput["brief"]>): PlannerInput {
  return {
    brief: { topic: "How a caravan crosses the ridge", ...brief } as PlannerInput["brief"],
    aspect: "16:9",
    fps: 30,
    voice: "v1",
    tone: "informative",
  };
}

await test("D1 creator-authored scenes win as-is (script ignored)", async () => {
  const out = await planStory(
    plannerInput({
      script: SCRIPT_60,
      scenes: [
        { narration: "The gate opens at dawn.", visualIntent: "a stone gate under torchlight" },
        { narration: "The caravan files through.", visualIntent: "camels in a narrow pass" },
        { narration: "The ridge appears ahead.", visualIntent: "a blue ridgeline at noon" },
      ],
    }),
  );
  assert.equal(out.scenes.length, 3, `got ${out.scenes.length}`);
  assert.equal(out.scenes[0].narration, "The gate opens at dawn.");
  assert.equal(out.scenes[2].visualIntent, "a blue ridgeline at noon");
  assert.deepEqual(out.scenes.map((s) => s.id), ["s1", "s2", "s3"], "stable scene identity");
  assert.match(out.plannerMeta.note, /creator-authored scenes used as-is \(3 scenes\)/);
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.equal(validateLaneScenes("story", out.scenes).ok, true);
});

await test("D2 creator scenes keep their declared estimates (estimate in, estimate out)", async () => {
  const out = await planStory(
    plannerInput({
      scenes: [{ narration: "One two three four five.", visualIntent: "a counter board" }],
    }),
  );
  assert.equal(out.scenes[0].estimatedDurationMs, estimateNarrationMs("One two three four five."));
});

await test("D3 a script-only brief plans inside the budget through the declared deterministic path", async () => {
  const out = await planStory(plannerInput({ script: SCRIPT_60 }));
  assert.equal(out.plannerMeta.llmPass, "skipped", "offline: the provider pass is skipped and declared");
  // The note ends in the DECLARED fallback tail regardless of why the LLM
  // pass fell away (unavailable provider or a named rejection before it).
  assert.match(out.plannerMeta.note ?? "", /deterministic duration-aware split \(declared\)$/);
  assert.ok(out.scenes.length >= 7 && out.scenes.length <= 10, `got ${out.scenes.length}`);
  assert.deepEqual(
    out.scenes.map((s) => s.id),
    out.scenes.map((_, i) => `s${i + 1}`),
    "stable scene identity s1..sN",
  );
  for (const scene of out.scenes) {
    assert.ok(scene.estimatedDurationMs > 0, "every scene declares its estimate");
    assert.match(scene.narration, /[.!?]$/, "no mid-sentence cuts");
  }
  assert.equal(
    out.scenes.map((s) => strip(s.narration)).join(""),
    strip(SCRIPT_60),
    "the plan covers the script exactly once",
  );
  assert.equal(validateLaneScenes("story", out.scenes).ok, true, "the plan passes the admission law");
});

await test("D4 the declared estimate stays the estimate: the planner never fabricates measured narration", async () => {
  const out = await planStory(plannerInput({ script: SCRIPT_60 }));
  for (const scene of out.scenes) {
    assert.equal(scene.estimatedDurationMs, estimateNarrationMs(scene.narration), "the scene clock IS the shared estimator's verdict");
    assert.equal(scene.camera !== undefined, true, "the kenburns camera rides (KB-03 owns any change)");
  }
  // The camera law is untouched: alternating zoom-in / zoom-out from the
  // shared kenburnsPose generator.
  assert.deepEqual(out.scenes[0].camera?.start, { x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  assert.deepEqual(out.scenes[1].camera?.start, { x: 0, y: 0, w: 1, h: 1 });
});

await test("D5 the planLane dispatch keeps routing story (the seam is unchanged)", async () => {
  const out = await planLane("story", plannerInput({ script: SCRIPT_60 }));
  assert.equal(out.lane, "story");
  assert.ok(out.scenes.length >= 1, "a script-only brief plans real compositions");
  assert.equal(out.fallback.mode, "kenburns", "the declared fallback decision rides");
});

console.log(`\nstory-duration: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
