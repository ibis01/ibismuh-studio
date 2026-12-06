#!/usr/bin/env node
// opening intelligence suite — WB-P5 Phase 2 (the master plan's workstream B).
//
// The opening is the release's weakest editorial layer (the plan's own
// finding: two monolithic prompts produced paragraphs, and every default
// opener the industry mocks could slip through). This suite pins the
// machinery that makes the opening DELIBERATE:
//
//   1. THE STRATEGY TABLE — one row per editorial approach (the master
//      plan's B3 list), each with its building blocks and instructions;
//      the picker reads only signals the platform actually carries, with
//      the creator override senior and an honest fallback.
//   2. THE CLICHÉ DETECTOR — the banned-default openers (the plan's B4
//      list + close variants) detected deterministically, with near-miss
//      sentences staying clean (never a mark merely because a word
//      appeared — the house evidence law, applied to prose).
//   3. THE STRUCTURED REVIEW — the editorial checklist as a verdict:
//      hook strength (the hook panel's own scorer, reused), title
//      promise, spoken naturalness, duration fit; strong/needs-work/weak
//      with reasons; determinism pinned.
//   4. THE WIRE — the plan is injected into BOTH generators (classic +
//      story), the classic validator REJECTS banned openers (retryable),
//      the story package CARRIES the review receipt, the job body and the
//      re-roll route both build the plan (the mirror law), and the route +
//      CI wiring exist. Source pins, the test-unit way.

import {
  OPENING_STRATEGIES,
  OPENING_SYSTEM_RULES,
  detectOpeningCliches,
  openingPromptBlock,
  planOpeningStrategy,
} from "../src/lib/ibismuh/opening-intelligence";
import { extractOpening, reviewOpening } from "../src/lib/ibismuh/opening-review";
import fs from "fs";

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

const src = (p: string) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

// --- 1. THE STRATEGY TABLE ----------------------------------------------------

suiteStart("1. the strategy table — the master plan's B3 rows");

await test("all nine editorial approaches exist with blocks and instructions", () => {
  const ids = OPENING_STRATEGIES.map((s) => s.id);
  for (const id of [
    "documentary",
    "educational",
    "whiteboard",
    "story",
    "advertisement",
    "podcast",
    "islamic-history",
    "presentation",
    "social",
    "generic",
  ]) {
    const s = OPENING_STRATEGIES.find((x) => x.id === id);
    if (!s) throw new Error(`strategy ${id} is missing`);
    ok(s.blocks.length >= 2, `${id}: carries its building blocks`);
    ok(s.blocks[0] === "hook", `${id}: every opening starts at the hook`);
    ok(s.instructions.length > 60, `${id}: carries real instructions`);
    ok(s.why.length > 20, `${id}: carries its why (the decision record)`);
  }
  eq(new Set(ids).size, ids.length, "strategy ids are unique");
});

await test("the islamic-history row keeps the sacred-content law (curiosity without sensationalizing)", () => {
  const s = OPENING_STRATEGIES.find((x) => x.id === "islamic-history");
  if (!s) throw new Error("the islamic-history strategy is missing");
  ok(/never sensationalize/i.test(s.instructions), "never sensationalize is explicit");
  ok(/verified information/i.test(s.instructions), "verified-information-only is explicit");
});

// --- 2. THE PICKER ------------------------------------------------------------

suiteStart("2. the picker — signals the platform actually carries");

await test("the creator override is senior to every signal", () => {
  const p = planOpeningStrategy({
    topic: "t",
    format: "story",
    renderMode: "whiteboard",
    contentPolicy: "islamic-history",
    strategyOverride: "podcast",
  });
  eq(p.strategy.id, "podcast");
  eq(p.pickedBy, "creator override");
});

await test("policy pins islamic-history; render mode pins whiteboard; format pins story/educational", () => {
  eq(planOpeningStrategy({ topic: "t", contentPolicy: "islamic-history" }).strategy.id, "islamic-history");
  eq(planOpeningStrategy({ topic: "t", renderMode: "whiteboard" }).strategy.id, "whiteboard");
  eq(planOpeningStrategy({ topic: "t", format: "story" }).strategy.id, "story");
  eq(planOpeningStrategy({ topic: "t", format: "script" }).strategy.id, "educational");
});

await test("an unknown format degrades honestly to the generic row (labeled)", () => {
  const p = planOpeningStrategy({ topic: "t", format: "hologram" });
  eq(p.strategy.id, "generic");
  ok(/unknown format/i.test(p.pickedBy), "the pick record says the fallback fired");
});

// --- 3. THE CLICHÉ DETECTOR ---------------------------------------------------

suiteStart("3. the cliché detector — the banned defaults, precisely");

await test("every banned default from the plan's B4 list is detected", () => {
  const hits = (t: string) => detectOpeningCliches(t).map((c) => c.label);
  ok(hits("Have you ever wondered why some channels explode?").includes("have-you-ever-wondered"));
  ok(hits("In today's video, we break down compound interest.").includes("in-todays-video"));
  ok(hits("Welcome back to another video!").includes("welcome-back"));
  ok(hits("In this video, we are going to unpack the ledger.").includes("in-this-video"));
  ok(hits("Today, we will be discussing the silk trade.").includes("today-we-discuss"));
  ok(hits("Since the dawn of time, humans have traded.").includes("since-the-dawn"));
});

await test("close variants are caught too (case, punctuation, contraction shapes)", () => {
  const hits = (t: string) => detectOpeningCliches(t).map((c) => c.label);
  ok(hits("HAVE YOU EVER ASKED yourself why bread is round?").includes("have-you-ever-wondered"));
  ok(hits("In todays video we start big.").includes("in-todays-video"));
  ok(hits("Welcome to my channel where numbers talk.").includes("welcome-back"));
  ok(hits("In this episode I'll show you the vault.").includes("in-this-video"));
  ok(hits("Today we'll be talking about debt.").includes("today-we-discuss"));
});

await test("near-miss sentences stay CLEAN (the evidence law applies to prose)", () => {
  eq(detectOpeningCliches("In this video essay, the archive speaks for itself."), []);
  eq(detectOpeningCliches("The video of today's launch answers a question nobody asked aloud."), []);
  eq(detectOpeningCliches("Ever wondered is not the question; the question is who paid."), []);
  eq(detectOpeningCliches("Mansa Musa walked into Cairo in 1324 with a caravan the city had never seen."), []);
});

// --- 4. THE STRUCTURED REVIEW -------------------------------------------------

suiteStart("4. the structured review — the editorial checklist as a verdict");

const STRONG_OPENING =
  "Mansa Musa walked into Cairo in 1324 with a caravan the city had never seen — and spent so much gold that the market crashed for a decade. That single journey rewrote how three continents priced money. By the end of this video you will know exactly how one man's treasury moved the medieval world.";

await test("a specific, cliché-free, promise-bearing opening reads STRONG", () => {
  const r = reviewOpening(STRONG_OPENING, { title: "The Cairo Gold Crash", targetWords: 700 });
  eq(r.verdict, "strong");
  eq(r.cliches, []);
  eq(r.durationFit?.fit, true);
  ok(r.reasons[0].includes("passes the editorial checklist"), "the clean bill names the checklist");
});

await test("a banned default opener reads WEAK with the label in the reasons", () => {
  const r = reviewOpening(
    "In today's video, we are going to talk about compound interest.",
    { title: "The History of Gold" }
  );
  eq(r.cliches.length, 1, "the banned default caught");
  eq(r.cliches[0].label, "in-todays-video");
  eq(r.verdict, "weak");
  ok(r.reasons.some((x) => x.includes("clichéd default opener")), "the reason names the cliché");
});

await test("a missing title promise and thin length are named, deterministically", () => {
  const r1 = reviewOpening("Gold is shiny and people like it a lot.", { title: "How Mansa Musa Broke Cairo's Market" });
  ok(r1.titlePromise && !r1.titlePromise.delivers, "the promise gap is caught");
  ok(r1.reasons.some((x) => x.includes("never appear in the opening")), "the reason names the gap");
  const a = reviewOpening(STRONG_OPENING, { title: "T", targetWords: 450 });
  const b = reviewOpening(STRONG_OPENING, { title: "T", targetWords: 450 });
  eq(JSON.stringify(a), JSON.stringify(b), "the review is deterministic");
});

await test("duration fit: the opening budget rides the target's ~12% at half/double tolerance", () => {
  const thin = reviewOpening("Gold is heavy.", { targetWords: 700 });
  eq(thin.durationFit?.fit, false, "14 words vs ~84 budget: thin");
  ok(thin.durationFit !== null && thin.durationFit.note.includes("thin"), "the note says thin (the blocks are missing)");
  const heavy = reviewOpening(
    Array.from({ length: 4 }, () => STRONG_OPENING).join(" "),
    { targetWords: 700 }
  );
  eq(heavy.durationFit?.fit, false, "3x the opening eats the body");
  ok(heavy.durationFit !== null && heavy.durationFit.note.includes("heavy"), "the note says heavy");
});

await test("spoken naturalness: a breath-hazard sentence is flagged", () => {
  const long = "It is a story about money and power and distance and time and the strange ways they bend together when one man decides to carry his entire treasury across a desert and spend it in a city that cannot absorb it quickly enough to keep its prices steady.";
  const r = reviewOpening(long, {});
  eq(r.longSentences.length, 1);
  ok(r.longSentences[0].words > 34, "the sentence exceeds the spoken ceiling");
});

// --- 5. THE STANDING-OPENING EXTRACTION ---------------------------------------

suiteStart("5. extractOpening — one extraction for every lane");

await test("story videos read scene 1's narration (with its scene id)", () => {
  const e = extractOpening({
    format: "story",
    script: null,
    scenes: JSON.stringify([{ id: "s1", narration: "The caravan left before dawn." }, { id: "s2", narration: "Second." }]),
  });
  eq(e.opening, "The caravan left before dawn.");
  eq(e.mode, "story");
  eq(e.sceneId, "s1");
});

await test("classic videos read the first paragraph; junk scenes degrade to empty", () => {
  const e = extractOpening({ format: "script", script: "First paragraph here.\n\nSecond one.", scenes: null });
  eq(e.opening, "First paragraph here.");
  eq(e.mode, "classic");
  const junk = extractOpening({ format: "story", script: null, scenes: "not json" });
  eq(junk.opening, "", "junk scenes → the honest empty read");
});

// --- 6. THE WIRE (source pins, the test-unit way) -----------------------------

suiteStart("6. the wire — the plan rides BOTH generators, the mirror law holds");

await test("the classic generator injects the plan and REJECTS banned openers (the retryable gate)", () => {
  const ai = src("../src/lib/ibismuh/ai.ts");
  ok(ai.includes("openingPromptBlock(opts.openingPlan)"), "the plan block rides the user prompt");
  ok(ai.includes("detectOpeningCliches(firstParagraph)"), "the validator scans the first paragraph");
  ok(/banned default opener.*retrying/s.test(ai), "the rejection is retryable");
  ok(ai.includes('type OpeningPlan'), "the option is typed from the leaf");
});

await test("the story generator injects the plan and CARRIES the review receipt", () => {
  const story = src("../src/lib/ibismuh/story.ts");
  ok(story.includes("openingPromptBlock(opts.openingPlan)"), "the plan block rides the user prompt");
  ok(story.includes("openingReview?:"), "the package carries the opening review");
  ok(story.includes("banned default opener"), "the cliché hit is logged loudly");
});

await test("the job body AND the re-roll route both build the plan (the mirror law)", () => {
  const job = src("../src/lib/ibismuh/script-job.ts");
  ok(job.includes("planOpeningStrategy({"), "the job builds the plan");
  ok(job.includes("openingPlan,"), "both generator calls receive it");
  const reroll = src("../src/app/api/videos/[id]/script/route.ts");
  ok(reroll.includes("planOpeningStrategy({"), "the re-roll builds the plan too");
});

await test("the opening route + CI step + registration exist", () => {
  ok(fs.existsSync(new URL("../src/app/api/videos/[id]/script/opening/route.ts", import.meta.url)), "the route exists");
  const pkg = JSON.parse(src("../package.json"));
  ok(pkg.scripts["test:opening-intelligence"], "the npm script is registered");
  ok(pkg.scripts.check.includes("npm run test:opening-intelligence"), "the check chain includes it");
  const ci = src("../.github/workflows/ci.yml");
  ok(ci.includes("npm run test:opening-intelligence"), "CI gates it");
});

await test("the OPENING LAW names the five banned defaults and the blocks-not-template rule", () => {
  for (const phrase of [
    "Have you ever wondered",
    "In today's video",
    "Welcome back to another video",
    "In this video, we are going to",
    "Today, we will be discussing",
    "NOT a mandatory five-sentence template",
  ]) {
    ok(OPENING_SYSTEM_RULES.includes(phrase), `the law names: ${phrase}`);
  }
});

await test("the plan block carries the strategy's label, blocks and instructions", () => {
  const plan = planOpeningStrategy({ topic: "t", renderMode: "whiteboard" });
  const block = openingPromptBlock(plan);
  ok(block.includes("Whiteboard explainer"), "the label rides");
  ok(block.includes("hook → promise → transition"), "the blocks ride in order");
  ok(block.includes("progressively unpack"), "the instructions ride");
});

// --- report -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
