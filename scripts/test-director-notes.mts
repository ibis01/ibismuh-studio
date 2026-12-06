#!/usr/bin/env node
// WB-M6 (master plan Phase 6, workstream C) — the director-notes battery.
//
// The AI Director's film-sense duties, deterministic and honest:
//
//   §1  THE PER-SCENE VISUAL PURPOSE — which lane leads and what it is
//       FOR; the lane vocabulary rides the ONE families the planners and
//       the director already speak (wb-title-, char-, fx-,
//       counter-display-blank / wb-digit-, hand-, the library); placement
//       order decides; the hand never leads; an empty board reports an
//       honest null.
//   §2  THE REPETITION GUARD — the film-sense law: a run of ≥3 consecutive
//       scenes led by the SAME asset earns a note (2 is a rhythm, not a
//       pattern); consecutive scenes boarding the SAME asset multiset earn
//       the same-picture note; broken runs and empty boards break honestly;
//       the evidence names the real ids and scene numbers.
//   §3  DETERMINISM — same doc, byte-equal notes (the derived-notes law:
//       nothing stored, nothing mutated, every read re-derives).
//   §4  THE WIRE — the battery is registered (package.json script + check
//       chain + CI step — the Task 24 drift guard repeats); the studio
//       renders the ONE notes source.
//
// Run: npm run test:director-notes   (pure — no DB, no DOM; CI step)

import { readFileSync } from "node:fs";

import { repetitionNotes, sceneLaneFamily, scenePurpose, REPETITION_RUN_THRESHOLD } from "../src/lib/ibismuh/whiteboard/director-notes";
import type { WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";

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
    const message = err instanceof Error ? err.message : String(err);
    failures.push(`[${suite}] ${name}: ${message}`);
    console.log(`  ✗ ${name} — ${message}`);
  }
}

const mkScene = (id: string, assetIds: string[], over: Partial<WhiteboardScene> = {}): WhiteboardScene =>
  ({
    id,
    narration: "",
    background: "#ffffff",
    placements: assetIds.map((assetId, i) => ({
      assetId,
      placement: { x: 100 + i * 150, y: 100, scale: 1, rotateDeg: 0 },
      order: i,
    })),
    animations: [],
    camera: [],
    ...over,
  }) as WhiteboardScene;

// --- §1 THE PER-SCENE VISUAL PURPOSE -----------------------------------------

suiteStart("§1 the per-scene visual purpose");

await test("the lane families classify the ONE vocabulary", () => {
  eq(sceneLaneFamily("wb-title-abc123"), "title");
  eq(sceneLaneFamily("char-maya"), "cast");
  eq(sceneLaneFamily("fx-happy"), "mark");
  eq(sceneLaneFamily("counter-display-blank"), "counter");
  eq(sceneLaneFamily("wb-digit-4"), "counter");
  eq(sceneLaneFamily("hand-right"), "hand");
  eq(sceneLaneFamily("heart-circulation"), "library");
});

await test("the first meaningful placement leads (placement order; the hand never leads)", () => {
  const scene = mkScene("s1", ["hand-right", "char-maya", "wb-title-x"]);
  const p = scenePurpose(scene, 0);
  if (!p) throw Error("the purpose derives");
  eq(p.leads, "cast", "the hand is structural — the cast leads");
  eq(p.assetId, "char-maya");
  ok(p.purpose.includes("cast"), "the purpose line names the lead");
});

await test("each family's purpose line is the lane's job", () => {
  const cases: [string, string, string][] = [
    ["wb-title-x", "title", "establishes the scene's claim"],
    ["char-maya", "cast", "tells it through the cast"],
    ["fx-happy", "mark", "underlines the emotional beat"],
    ["counter-display-blank", "counter", "makes the number concrete"],
    ["heart-circulation", "library", "carries the narration's picture"],
  ];
  for (const [assetId, family, phrase] of cases) {
    const p = scenePurpose(mkScene("s", [assetId]), 0);
    if (!p) throw Error(`no purpose for ${assetId}`);
    eq(p.leads, family);
    ok(p.purpose.includes(phrase), `the ${family} line carries its job: ${p.purpose}`);
  }
});

await test("an empty board reports an honest null", () => {
  eq(scenePurpose(mkScene("s", []), 0), null, "nothing boarded, nothing claimed");
  eq(scenePurpose(mkScene("s", ["hand-right"]), 0), null, "a hand alone is not a picture");
});

// --- §2 THE REPETITION GUARD ---------------------------------------------------

suiteStart("§2 the repetition guard — the film-sense law");

await test("a 3-scene same-lead run earns the note; a 2-scene run is a rhythm", () => {
  ok(REPETITION_RUN_THRESHOLD === 3, "the threshold law");
  // Same LEAD, deliberately different shapes (a growing board) — the run
  // detector must fire WITHOUT the shape detector's help.
  const scenes = [
    mkScene("s1", ["heart-circulation"]),
    mkScene("s2", ["heart-circulation", "char-maya"]),
    mkScene("s3", ["heart-circulation", "wb-digit-4"]),
  ];
  const notes = repetitionNotes(scenes);
  eq(notes.length, 1, "the 3-run earns exactly one note");
  eq(notes[0].kind, "same-lead-asset");
  eq(notes[0].sceneIndexes, [0, 1, 2]);
  eq(notes[0].assetIds, ["heart-circulation"]);
  ok(notes[0].message.includes("Scenes 1–3"), "the message names the 1-based scene range");

  const pair = [mkScene("s1", ["heart-circulation"]), mkScene("s2", ["heart-circulation", "char-maya"])];
  eq(repetitionNotes(pair).filter((n) => n.kind === "same-lead-asset").length, 0, "two scenes are a rhythm — no note");
});

await test("a broken run earns nothing (different lead, or an empty board between)", () => {
  const varied = [mkScene("s1", ["heart-circulation"]), mkScene("s2", ["char-maya"]), mkScene("s3", ["heart-circulation"])];
  eq(repetitionNotes(varied), [], "a different lead between breaks the run");
  const gapped = [
    mkScene("s1", ["heart-circulation"]),
    mkScene("s2", []),
    mkScene("s3", ["heart-circulation"]),
    mkScene("s4", ["heart-circulation", "fx-happy"]),
  ];
  eq(repetitionNotes(gapped), [], "an empty board breaks the run honestly (2 scenes after it are a rhythm, different shapes)");
});

await test("consecutive scenes boarding the SAME picture earn the same-shape note", () => {
  const scenes = [
    mkScene("s1", ["heart-circulation", "char-maya"]),
    mkScene("s2", ["char-maya", "heart-circulation"]), // same multiset, different order — still the same picture
    mkScene("s3", ["wb-title-x"]),
  ];
  const notes = repetitionNotes(scenes);
  const shape = notes.filter((n) => n.kind === "same-board-shape");
  eq(shape.length, 1, "one same-picture note");
  eq(shape[0].sceneIndexes, [0, 1]);
  eq(shape[0].assetIds, ["char-maya", "heart-circulation"]);
  ok(shape[0].message.includes("Scenes 1 and 2"), "the message names both scenes");
  ok(shape[0].message.includes("heart-circulation"), "the evidence names the real ids");
});

await test("different shapes earn nothing", () => {
  const scenes = [mkScene("s1", ["heart-circulation"]), mkScene("s2", ["char-maya"]), mkScene("s3", ["wb-title-x"])];
  eq(repetitionNotes(scenes), []);
});

// --- §3 DETERMINISM -------------------------------------------------------------

suiteStart("§3 determinism — the derived-notes law");

await test("same doc, byte-equal notes (nothing stored, every read re-derives)", () => {
  const scenes = [
    mkScene("s1", ["heart-circulation"]),
    mkScene("s2", ["heart-circulation"]),
    mkScene("s3", ["heart-circulation"]),
    mkScene("s4", ["char-maya", "char-maya"]),
    mkScene("s5", ["char-maya", "char-maya"]),
  ];
  eq(JSON.stringify(repetitionNotes(scenes)), JSON.stringify(repetitionNotes(scenes)));
  eq(JSON.stringify(scenePurpose(scenes[0], 0)), JSON.stringify(scenePurpose(scenes[0], 0)));
});

// --- §4 THE WIRE -----------------------------------------------------------------

suiteStart("§4 the wire — registered everywhere the drift could hide");

await test("package.json registers test:director-notes and the check chain runs it", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
  eq(pkg.scripts["test:director-notes"], "node --import tsx scripts/test-director-notes.mts");
  ok(pkg.scripts.check.includes("npm run test:director-notes"), "the check chain includes the battery");
});

await test("CI runs the battery (the Task 24 drift guard)", () => {
  const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  ok(ci.includes("npm run test:director-notes"), "the CI workflow has the director-notes step");
});

await test("the studio renders the ONE notes source", () => {
  const studio = readFileSync(new URL("../src/components/ibismuh/whiteboard/whiteboard-studio.tsx", import.meta.url), "utf8");
  ok(studio.includes("repetitionNotes"), "the studio derives the notes live (nothing stored)");
  ok(studio.includes("scenePurpose"), "the studio shows the scene's purpose line");
});

// --- the verdict -------------------------------------------------------------------

console.log(`\n${"=".repeat(62)}`);
console.log(`director-notes: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log("ALL CHECKS PASS");
