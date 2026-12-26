// test-story-protocol.mts — THE KB-01R NARRATION-COMPLETENESS BATTERY.
//
// The story planner's narration guarantee, proven END-TO-END through the
// ACTUAL planner entry point (planStory) with ONLY the provider transport
// stubbed (setStoryLlmTransportForTests — production never sets it; the
// override is always cleared in a finally block):
//
//   P1  the accepted path — an ordered, consecutive range plan is ACCEPTED;
//       the delivered narration is the script's own words (reconstructed
//       from the atoms), the visual intents ride, the note names the budget.
//   P2  an omission (a sentence gap) is refused — the declared fallback
//       still covers the script exactly once.
//   P3  a duplicate range is refused; coverage survives via the fallback.
//   P4  an overlap is refused; coverage survives.
//   P5  a reordered plan is refused; coverage survives.
//   P6  an unknown sentence index is refused; coverage survives.
//   P7  INVENTED TEXT cannot reach the plan — the answer's narration
//       fields are ignored; the delivered narration is source-exact.
//   P8  paragraph boundaries survive atomization (seam flags) and the
//       numbered atoms reach the prompt (the model plans over the same
//       source the planner reconstructs from).
//   P9  malformed provider responses (null, junk text, arrays, non-object
//       rows, fractional indices) are refused with a named reason into the
//       deterministic fallback; coverage survives every refusal.
//   P10 the justified sparse-script exception end-to-end: a two-sentence
//       script accepts a 2-composition plan and refuses over-shredding.
//
// Pure — no DB, no network, no provider. Rides `npm run test` (the CI
// "Typecheck · Lint · Unit" step), so the KB-01R planner tests execute in
// CI on every push.
//
// Run: node --import tsx scripts/test-story-protocol.mts

import assert from "node:assert/strict";
import {
  planStory,
  type PlannerInput,
} from "../src/lib/ibismuh/planners/index";
import { validateLaneScenes } from "../src/lib/ibismuh/lane-payload";
import {
  atomizeNarration,
  setStoryLlmTransportForTests,
} from "../src/lib/ibismuh/planners/story";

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

// ---------- the fixtures (the six-word deterministic sentences) ----------

const WORDS_A = ["The", "A", "Every", "One", "Each", "That", "Some"];
const WORDS_B = ["caravan", "merchant", "traveler", "guard", "scribe", "navigator", "hunter"];
const WORDS_C = ["walks", "rides", "counts", "maps", "guards", "measures", "records"];
const WORDS_D = ["the", "a", "every", "one", "each", "that", "some"];
const WORDS_E = ["valley", "plateau", "market", "harbor", "oasis", "ridge", "courtyard"];
const WORDS_F = ["slowly", "steadily", "boldly", "calmly", "eagerly", "quietly", "briskly"];

function sentence(i: number): string {
  return `${WORDS_A[i % 7]} ${WORDS_B[i % 7]} ${WORDS_C[i % 7]} ${WORDS_D[i % 5]} ${WORDS_E[i % 7]} ${WORDS_F[i % 7]}.`;
}

/** 24 sentences in 3 paragraphs of 8 (paragraph seams at atoms 8 and 16). */
const SCRIPT = (() => {
  const paragraphs: string[] = [];
  for (let start = 0; start < 24; start += 8) {
    const parts: string[] = [];
    for (let i = start; i < start + 8; i++) parts.push(sentence(i));
    paragraphs.push(parts.join(" "));
  }
  return paragraphs.join("\n\n");
})();

/** The sparse fixture: three atoms in one paragraph. */
const SPARSE = "The plane lifts. The wing holds.";

const SEVEN_ATOM_MINUTE = Array.from({ length: 7 }, (_, i) =>
  `This sentence ${i + 1} explains the lesson context with clear examples and careful transitions so viewers can follow each important idea from beginning to end.`
).join(" ");

const ATOMS = atomizeNarration(SCRIPT);
const strip = (s: string): string => s.replace(/\s+/g, "");

// 24 six-word sentences ≈ 64.3s → target 7 → band [7,10] (24 atoms ≥ 10,
// no collapse). 24/7 = per 3 + rem 3 → sizes 4,4,4,3,3,3,3.
const SCENE_COUNT = 7;

/** A valid consecutive 7-scene range plan over the 24 atoms, with bends. */
function plan(bend?: (scenes: Record<string, unknown>[]) => void): Record<string, unknown> {
  const per = Math.floor(ATOMS.length / SCENE_COUNT);
  const rem = ATOMS.length % SCENE_COUNT;
  const scenes: Record<string, unknown>[] = [];
  let cursor = 0;
  for (let i = 0; i < SCENE_COUNT; i++) {
    const size = per + (i < rem ? 1 : 0);
    scenes.push({ first: cursor, last: cursor + size - 1, visualIntent: `ridge board ${i}` });
    cursor += size;
  }
  if (bend) bend(scenes);
  return { scenes };
}

function plannerInput(script: string): PlannerInput {
  return {
    brief: { topic: "How a caravan crosses the ridge", script } as PlannerInput["brief"],
    aspect: "16:9",
    fps: 30,
    voice: "v1",
    tone: "informative",
  };
}

/** Drive planStory with a stubbed transport; the override is cleared in a
 *  finally block no matter how the test ends. */
async function driven(
  answer: unknown,
  script: string = SCRIPT,
  onPrompt?: (system: string, user: string) => void,
): Promise<Awaited<ReturnType<typeof planStory>>> {
  let captured: { system: string; user: string } | null = null;
  setStoryLlmTransportForTests(async (system, user) => {
    captured = { system, user };
    return answer;
  });
  try {
    const out = await planStory(plannerInput(script));
    if (onPrompt && captured !== null) onPrompt(captured.system, captured.user);
    return out;
  } finally {
    setStoryLlmTransportForTests(null);
  }
}

const coverageExact = (narrations: string[], script: string = SCRIPT): void => {
  assert.equal(narrations.map(strip).join(""), strip(script), "the plan covers the script exactly once (whitespace aside)");
};

// ---------- P1 — the accepted path ----------

await test("P1 an ordered, consecutive range plan is accepted end-to-end", async () => {
  const out = await driven(plan());
  assert.equal(out.plannerMeta.llmPass, "full", JSON.stringify(out.plannerMeta));
  assert.match(
    out.plannerMeta.note ?? "",
    /llm scene plan accepted \(7 scenes, budget 7-10, narration reconstructed from 24 script sentences\)/,
    JSON.stringify(out.plannerMeta),
  );
  assert.deepEqual(out.scenes.map((s) => s.id), ["s1", "s2", "s3", "s4", "s5", "s6", "s7"], "stable scene identity");
  coverageExact(out.scenes.map((s) => s.narration));
  for (const [i, scene] of out.scenes.entries()) {
    assert.equal(scene.visualIntent, `ridge board ${i}`, "the answer's visual intents ride");
    assert.match(scene.narration, /[.!?]$/, "every composition ends on a sentence boundary");
  }
  assert.equal(validateLaneScenes("story", out.scenes).ok, true, "the plan passes the admission law");
});

// ---------- P2–P6 — the adversarial refusals; the fallback covers exactly ----------

await test("P2 an omission (a sentence gap) is refused; the fallback covers the script exactly once", async () => {
  const out = await driven(plan((s) => { s[2].first = 12; s[2].last = 13; }));
  assert.equal(out.plannerMeta.llmPass, "skipped", JSON.stringify(out.plannerMeta));
  assert.match(out.plannerMeta.note ?? "", /skips sentences 8-11 — the narration would be missing/);
  assert.match(out.plannerMeta.note ?? "", /deterministic duration-aware split \(declared\)$/);
  coverageExact(out.scenes.map((s) => s.narration));
});

await test("P3 a duplicate range is refused; coverage survives", async () => {
  const out = await driven(plan((s) => { s[1].first = 0; s[1].last = s[0].last as number; }));
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.match(out.plannerMeta.note ?? "", /reorders or overlaps/);
  coverageExact(out.scenes.map((s) => s.narration));
});

await test("P4 an overlap is refused; coverage survives", async () => {
  const out = await driven(plan((s) => { s[1].first = 2; }));
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.match(out.plannerMeta.note ?? "", /reorders or overlaps/);
  coverageExact(out.scenes.map((s) => s.narration));
});

await test("P5 a reordered plan is refused; coverage survives", async () => {
  const out = await driven(plan((s) => { const a = s[0]; s[0] = s[1]; s[1] = a; }));
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.match(out.plannerMeta.note ?? "", /(skips sentences|reorders or overlaps)/);
  coverageExact(out.scenes.map((s) => s.narration));
});

await test("P6 an unknown sentence index is refused; coverage survives", async () => {
  const out = await driven(plan((s) => { s[6].last = 99; }));
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.match(out.plannerMeta.note ?? "", /unknown sentence index — the script has 24 sentences/);
  coverageExact(out.scenes.map((s) => s.narration));
});

// ---------- P7 — invented text cannot reach the plan ----------

await test("P7 INVENTED TEXT cannot reach the plan: the answer's narration fields are ignored", async () => {
  const out = await driven(plan((s) => {
    for (const row of s) row.narration = "INVENTED WORDS THAT NEVER APPEARED IN ANY SCRIPT";
  }));
  assert.equal(out.plannerMeta.llmPass, "full", "the ranges themselves are valid — the plan is accepted");
  for (const scene of out.scenes) {
    assert.ok(!scene.narration.includes("INVENTED"), "no invented words in the delivered narration");
    assert.ok(!scene.visualIntent.includes("INVENTED"), "no invented words ride the visual intents");
  }
  coverageExact(out.scenes.map((s) => s.narration));
});

// ---------- P8 — paragraph boundaries survive atomization ----------

await test("P8 paragraph boundaries survive atomization and the numbered atoms reach the prompt", async () => {
  assert.equal(ATOMS.length, 24, "24 sentences atomized");
  assert.equal(ATOMS[0].seam, false, "the first atom opens no paragraph seam");
  assert.equal(ATOMS[8].seam, true, "atom 8 opens paragraph 2");
  assert.equal(ATOMS[16].seam, true, "atom 16 opens paragraph 3");
  assert.equal(ATOMS[1].seam, false, "inner atoms carry no seam");
  for (const [i, atom] of ATOMS.entries()) {
    assert.equal(atom.index, i, "the atoms are indexed in order");
    assert.ok(atom.text.length > 0, `atom ${i} carries its source text`);
  }
  await driven(plan(), SCRIPT, (system, user) => {
    assert.match(user, new RegExp(`8: ${ATOMS[8].text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "the prompt lists the numbered atom 8");
    assert.match(system, /INCLUSIVE first\.\.last range/, "the prompt names the range protocol");
    assert.match(system, /Do NOT write narration text/, "the prompt forbids narration text");
  });
  // The accepted plan's reconstruction keeps every paragraph's sentences
  // contiguous inside compositions (the seams are honored, not shredded).
  const out = await driven(plan());
  coverageExact(out.scenes.map((s) => s.narration));
});

// ---------- P9 — malformed provider responses, all refused with a name ----------

await test("P9 malformed provider responses are refused with a named reason; coverage survives every refusal", async () => {
  const malformed: Array<[string, unknown, RegExp]> = [
    ["null (the offline provider)", null, /the answer is not a JSON object/],
    ["junk text", "hello, not json at all", /the answer is not a JSON object/],
    ["a bare number", 42, /the answer is not a JSON object/],
    ["a bare array", [1, 2, 3], /the answer is not a JSON object/],
    ["scenes is a string", { scenes: "junk" }, /under the duration budget/],
    ["a non-object row", { scenes: [1, "x", {}] }, /scene 1 is not an object/],
    ["a fractional index", plan((s) => { s[0].first = 0.5; }), /malformed sentence range/],
    ["a missing intent", plan((s) => { delete s[0].visualIntent; }), /no visual intent/],
  ];
  for (const [label, answer, pattern] of malformed) {
    const out = await driven(answer);
    assert.equal(out.plannerMeta.llmPass, "skipped", `${label}: the pass must be declared skipped`);
    assert.match(out.plannerMeta.note ?? "", pattern, `${label}: the refusal must name its reason`);
    assert.match(out.plannerMeta.note ?? "", /deterministic duration-aware split \(declared\)$/, `${label}: the declared fallback tail`);
    coverageExact(out.scenes.map((s) => s.narration), SCRIPT);
    assert.equal(validateLaneScenes("story", out.scenes).ok, true, `${label}: the fallback passes the admission law`);
  }
});

// ---------- P10 — the justified sparse-script exception, end-to-end ----------

await test("P10 the sparse-script exception: a 2-atom script accepts 2 compositions and refuses over-shredding", async () => {
  const okOut = await driven(
    { scenes: [{ first: 0, last: 0, visualIntent: "lift" }, { first: 1, last: 1, visualIntent: "hold" }] },
    SPARSE,
  );
  assert.equal(okOut.plannerMeta.llmPass, "full", JSON.stringify(okOut.plannerMeta));
  assert.equal(okOut.scenes.length, 2, `got ${okOut.scenes.length}`);
  coverageExact(okOut.scenes.map((s) => s.narration), SPARSE);
  const refusedOut = await driven(
    {
      scenes: [
        { first: 0, last: 0, visualIntent: "a" },
        { first: 1, last: 1, visualIntent: "b" },
        { first: 2, last: 2, visualIntent: "c" },
      ],
    },
    SPARSE,
  );
  assert.equal(refusedOut.plannerMeta.llmPass, "skipped", "3 scenes for 2 atoms is refused");
  assert.match(refusedOut.plannerMeta.note ?? "", /over the duration budget/);
  coverageExact(refusedOut.scenes.map((s) => s.narration), SPARSE);
});

await test("P11 a normal one-minute seven-atom entry-point plan rejects two scenes", async () => {
  const atoms = atomizeNarration(SEVEN_ATOM_MINUTE);
  assert.equal(atoms.length, 7);
  const answer = {
    scenes: [
      { first: 0, last: 2, visualIntent: "opening context" },
      { first: 3, last: 6, visualIntent: "closing explanation" },
    ],
  };
  const out = await driven(answer, SEVEN_ATOM_MINUTE);
  assert.equal(out.plannerMeta.llmPass, "skipped");
  assert.match(out.plannerMeta.note ?? "", /under the duration budget/);
  assert.ok(out.scenes.length >= 7, `fallback should preserve the usable seven-atom budget, got ${out.scenes.length}`);
  coverageExact(out.scenes.map((s) => s.narration), SEVEN_ATOM_MINUTE);
});

console.log(`\nstory-protocol: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
