#!/usr/bin/env node
// director-recommend — the ADR 0003 recommendation laws (Gate D).
//
// The recommendation is PURE and advisory-by-construction:
//   1. PURITY         — the module imports the lane registry and types only:
//                       no provider/LLM/DB import may appear (fs-checked),
//                       because a recommendation that calls a provider is a
//                       metered side effect, not advice.
//   2. REGISTRY-DRIVEN — every scoreboard point cites a DECLARED capability;
//                       no lane id is special-cased anywhere in the module.
//   3. FULL REGISTRY  — all six lanes ride every result; ranking reorders,
//                       never removes.
//   4. HONEST COSTS   — every recommendation carries the registry's provider
//                       slice (requiresProvider == the "-provider" caps).
//   5. DECLARED FALLBACK — zero signals yield the no-recommendation note,
//                       never a fake ranking.
//   6. TIE IS NOT ADVICE — hasDifferentiatedRecommendation requires a strict
//                       top-score lead; a tie returns false.
//
// Run: npm run test:director-recommend   (pure — no DB, no DOM; CI step)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  hasDifferentiatedRecommendation,
  recommendLanes,
  type RecommendationResult,
} from "../src/lib/ibismuh/director/recommend";
import { LANE_CONTRACTS, LANE_ORDER } from "../src/lib/ibismuh/lane-contracts";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? "assertion failed");
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a}`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function lanes(result: RecommendationResult) {
  return result.recommendations.map((r) => r.lane);
}

function topScore(result: RecommendationResult) {
  return result.recommendations[0].score;
}

await test("PURITY: the module imports the registry and types only (fs-checked)", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/director/recommend.ts"), "utf8");
  for (const banned of ["../llm", "./llm", "providers/", "tenant-db", "@/lib/db", "fetch(", "prisma"]) {
    ok(!src.includes(banned), `recommend.ts must not reference "${banned}" — a recommendation that calls out is a side effect, not advice`);
  }
  ok(src.includes('from "../lane-contracts"'), "the module must read the lane registry");
});

await test("FULL REGISTRY: every result carries all eight lanes, ranked best-first, scores bounded", () => {
  for (const brief of [
    {},
    { hasCastCharacter: true },
    { preferNoImageCosts: true },
    { aspect: "16:9" as const },
    { aspect: "9:16" as const },
    { hasCastCharacter: true, preferNoImageCosts: true, aspect: "1:1" as const },
  ]) {
    const r = recommendLanes(brief);
    eq(lanes(r).sort(), [...LANE_ORDER].sort(), `brief ${JSON.stringify(brief)}: all lanes present`);
    for (const rec of r.recommendations) {
      ok(rec.score >= 0 && rec.score <= 100, "scores stay in 0..100");
      ok(rec.reasons.every((x) => x.length > 0), "every reason is non-empty");
    }
    for (let i = 1; i < r.recommendations.length; i++) {
      ok(r.recommendations[i - 1].score >= r.recommendations[i].score, "ranked best-first");
    }
  }
});

await test("HONEST COSTS: requiresProvider equals the registry slice on every recommendation", () => {
  const r = recommendLanes({ hasCastCharacter: true, aspect: "9:16" });
  for (const rec of r.recommendations) {
    const slice = [...LANE_CONTRACTS[rec.lane].capabilities.filter((cap) => cap.endsWith("-provider"))].sort();
    eq([...rec.requiresProvider].sort(), slice, `lane ${rec.lane} must state its declared provider slice`);
  }
});

await test("cast signal: the native-rig lane leads and the reason cites the declaration", () => {
  const r = recommendLanes({ hasCastCharacter: true });
  eq(r.notes, [], "a real signal produces no fallback note");
  eq(lanes(r)[0], "character");
  ok(topScore(r) >= 40, "the rig capability earns its declared weight");
  ok(/native-rig/.test(r.recommendations[0].reasons[0]), "the reason cites the declared capability");
  for (const rec of r.recommendations.slice(1)) {
    ok(rec.reasons.some((x) => /no native-rig declaration/.test(x)), "non-rig lanes state the storyboard-art truth");
  }
});

await test("image-cost signal: image-free lanes lead; image-provider lanes state the metered truth", () => {
  const r = recommendLanes({ preferNoImageCosts: true });
  const imageFree = lanes(r).slice(0, 5).sort();
  eq(imageFree, ["advertisement", "graphics2d", "podcast", "slides", "whiteboard"], "the five declared image-free lanes lead (S4: advertisement; S5: podcast — each joins by its own declaration)");
  for (const rec of r.recommendations) {
    if (rec.lane === "classic" || rec.lane === "story" || rec.lane === "character") {
      ok(rec.reasons.some((x) => /requires an image provider/.test(x)), `${rec.lane} must state its metered image cost`);
    }
  }
});

await test("aspect signal: geometry truth decides — 16:9 excludes the 9:16-pinned deck lane", () => {
  const r = recommendLanes({ aspect: "16:9" });
  const slides = r.recommendations.find((x) => x.lane === "slides");
  ok(slides, "slides present");
  if (slides) {
    eq(slides.aspectSupported, false);
    eq(slides.score, 0);
    ok(/cannot render 16:9/.test(slides.reasons[0] ?? ""), "the reason cites the declared geometry");
  }
  const nine = recommendLanes({ aspect: "9:16" });
  for (const rec of nine.recommendations) {
    eq(rec.aspectSupported, true, "every lane declares 9:16 support — none excluded");
    ok(rec.score >= 20);
  }
});

await test("combined signals compose additively and stay explainable", () => {
  const r = recommendLanes({ hasCastCharacter: true, aspect: "16:9" });
  eq(lanes(r)[0], "character", "rig + geometry put the rig lane first");
  eq(r.recommendations[0].score, 60, "castRig 40 + aspectFit 20");
  ok(r.recommendations[0].reasons.length === 2, "both points are cited");
});

await test("DECLARED FALLBACK: no signals yield the note, zero scores, registry order", () => {
  const r = recommendLanes({});
  ok(r.notes.length >= 1, "the no-recommendation answer is declared, never faked");
  for (const rec of r.recommendations) eq(rec.score, 0);
  eq(lanes(r), [...LANE_ORDER], "no signal — the ranking does not reorder the registry");
  eq(hasDifferentiatedRecommendation(r), false, "a tie at zero is NOT advice");
});

await test("TIE IS NOT ADVICE: the guard requires a strict top-score lead", () => {
  eq(hasDifferentiatedRecommendation(recommendLanes({ hasCastCharacter: true })), true, "a real signal with a single winner differentiates");
  eq(hasDifferentiatedRecommendation(recommendLanes({ aspect: "9:16" })), false, "9:16 excludes nothing — all tie at 20");
  eq(hasDifferentiatedRecommendation(recommendLanes({ aspect: "16:9" })), false, "16:9 demotes slides but seven lanes tie at the top — a tie is not advice");
  eq(hasDifferentiatedRecommendation(recommendLanes({ hasCastCharacter: true, aspect: "16:9" })), true, "cast + geometry produce a single winner (60)");
  eq(hasDifferentiatedRecommendation(recommendLanes({ preferNoImageCosts: true })), false, "five image-free lanes tie at the top — not a single winner");
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
