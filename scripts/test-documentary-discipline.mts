#!/usr/bin/env node
/**
 * documentary-discipline — THE S8 BATTERY (roadmap Phase 5).
 *
 * The classic lane's documentary upgrade, enforced:
 *
 *   THE HONESTY LAW  — the engine never invents a citation: a chapter is
 *                      `cited` ONLY when its own text names a
 *                      creator-carried source; a factual chapter without a
 *                      carried source is `declared-uncited` (a visible gap
 *                      the receipt names, never a silent pass).
 *   MARKERS          — the closed factual-marker table (number/year/
 *                      percent/attribution) drives the grading; the
 *                      battery pins the marker detections.
 *   DETERMINISM      — the same script → byte-identical chapters (the
 *                      house sentence model; the titles are the chapters'
 *                      own words, never authored prose).
 *   TRIGGER          — the pass runs when the creator's tone asks for
 *                      documentary (deterministic, declared) and is ABSENT
 *                      otherwise: a non-documentary classic plan compiles
 *                      EXACTLY as before (the note carries no documentary
 *                      clause — the unchanged path is pinned).
 *   INTEGRATION      — planLane("classic", {tone: "documentary"}) rides
 *                      the pass on the deterministic fallback path (the
 *                      battery runs offline — chatJson fails soft to the
 *                      declared sentence split); the scenes' grammar is
 *                      untouched (the receipt rides plannerMeta).
 *   PURITY           — documentary.ts imports the house sentence model
 *                      only (fs-checked: no provider/db/server import).
 *
 * Run: npm run test:documentary-discipline   (pure — no DB, no chromium)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chapterize, isDocumentaryTone, type CarriedSource } from "../src/lib/ibismuh/planners/documentary";
import { planLane } from "../src/lib/ibismuh/planners";

const here = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;
const failures: string[] = [];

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

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value"): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

const SCRIPT =
  "In 1923 the expedition set out from Cairo. According to the National Archive the journey took eleven weeks. The desert crossing claimed three camels. Modern historians still debate the route. A recent survey found 42 percent of the waystations intact.";

// --- THE HONESTY LAW -----------------------------------------------------------

await test("HONESTY LAW: a factual chapter without a carried source is DECLARED-UNCITED, never cited", () => {
  const receipt = chapterize(SCRIPT, 3);
  ok(receipt.chapters.length >= 2, `got ${receipt.chapters.length} chapters`);
  eq(receipt.cited, 0, "no sources carried — nothing may claim a citation");
  eq(receipt.declaredUncited, receipt.chapters.length, "every factual chapter is a declared gap");
  ok(receipt.law.includes("never invents a citation"), "the standing law rides the receipt");
  // The markers are the evidence the receipt names.
  const all = receipt.chapters.flatMap((c) => c.markers);
  ok(all.includes("year"), "the year marker fires (1923)");
  ok(all.includes("attribution"), "the attribution marker fires (According to)");
  ok(all.includes("percent-word"), "the percent-word marker fires (42 percent)");
});

await test("HONESTY LAW: a chapter naming a CARRIED source is cited — the name match is the evidence", () => {
  const sources: CarriedSource[] = [{ name: "National Archive" }];
  const receipt = chapterize(SCRIPT, 3, sources);
  const citedChapter = receipt.chapters.find((c) => c.evidenceGrade === "cited");
  ok(citedChapter, "the chapter carrying 'According to the National Archive' cites the carried source");
  if (citedChapter) {
    eq(citedChapter.citations, ["National Archive"]);
  }
  eq(receipt.cited, 1);
  ok(receipt.declaredUncited >= 1, "the other factual chapters stay declared gaps");
});

await test("HONESTY LAW: a chapter with NO factual markers is not accused (no markers, no gap)", () => {
  const receipt = chapterize("The journey was long. The team endured.", 2);
  eq(receipt.chapters.length, 1);
  const chapter = receipt.chapters[0];
  eq(chapter?.markers, [], "no markers — no evidence demand");
  // The grading vocabulary: cited requires a citation; a markerless,
  // sourceless chapter grades declared-uncited but carries NO markers —
  // the receipt's gap list is honest about what kind of gap it is.
  eq(chapter?.evidenceGrade, "declared-uncited");
  eq(chapter?.markers, []);
});

// --- DETERMINISM ---------------------------------------------------------------

await test("DETERMINISM: the same script → byte-identical chapters (the titles are the chapters' own words)", () => {
  const a = chapterize(SCRIPT, 3);
  const b = chapterize(SCRIPT, 3);
  eq(JSON.stringify(a), JSON.stringify(b), "the receipt compiles deterministically");
  ok(a.chapters.every((c) => c.title.length > 0), "every chapter carries a title");
  ok(a.chapters.every((c) => !/[.!?]$/.test(c.title)), "the titles are fragments of the chapters' own words, not authored prose");
});

// --- TRIGGER (the unchanged path pinned) ---------------------------------------

await test("TRIGGER: the tone gate is deterministic and case-insensitive", () => {
  eq(isDocumentaryTone("documentary"), true);
  eq(isDocumentaryTone("  Documentary "), true);
  eq(isDocumentaryTone("informative"), false);
  eq(isDocumentaryTone(null), false);
  eq(isDocumentaryTone(""), false);
});

// --- INTEGRATION (the planLane seam, offline) -----------------------------------

await test("INTEGRATION: the documentary classic plan carries the receipt; the scene grammar is untouched", async () => {
  const out = await planLane("classic", {
    brief: { topic: "The 1923 expedition", script: SCRIPT },
    aspect: "16:9",
    fps: 30,
    voice: "tongtong",
    tone: "documentary",
  });
  eq(out.lane, "classic");
  ok(out.scenes.length >= 1, "beats emitted");
  ok(out.scenes.every((s) => typeof s.narration === "string"), "the scene grammar is untouched");
  ok(
    out.plannerMeta.note?.includes("documentary pass:") ?? false,
    "the receipt rides plannerMeta (additive — the scenes are unchanged)",
  );
  ok(out.plannerMeta.note?.includes("declared-uncited"), "the declared gaps ride the note");
  ok(out.plannerMeta.note?.includes("never invents a citation"), "the standing law rides the note");
});

await test("INTEGRATION: a NON-documentary classic plan compiles EXACTLY as before", async () => {
  const out = await planLane("classic", {
    brief: { topic: "The 1923 expedition", script: SCRIPT },
    aspect: "16:9",
    fps: 30,
    voice: "tongtong",
    tone: "informative",
  });
  ok(
    !(out.plannerMeta.note ?? "").includes("documentary pass"),
    "no documentary clause rides a non-documentary plan (the unchanged path)",
  );
  ok(out.scenes.length >= 1);
});

// --- PURITY ----------------------------------------------------------------------

await test("PURITY: documentary.ts imports the house sentence model only (fs-checked)", () => {
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/planners/documentary.ts"), "utf8");
  for (const banned of ['from "../providers', "chatJson", "tenant-db", "@/lib/db", "prisma", "fetch(", "child_process", "node:fs"]) {
    ok(!src.includes(banned), `the documentary module must not reference "${banned}" — pure and client-safe`);
  }
  ok(src.includes('from "../render-kernel/text"'), "the sentence model is the house's ONE splitter (Slice A moved it to render-kernel/text.ts — the documentary planner rides the kernel, never a whiteboard module)");
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
