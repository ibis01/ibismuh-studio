#!/usr/bin/env node
// graphics design-system suite — Phase C slice 1 (semantic components +
// animation recipes).
//
// The audit's Phase C names three deliverables for the motion-graphics
// lane; this battery pins the first two:
//
//   1. RECIPES   — the animation choreography registry: the baseline IS
//                  the native table (byte-identity, exhaustive), every
//                  override rides the compatibility rows, unknown ids
//                  throw, every span fits the estimator floor and the
//                  exit clock, determinism.
//   2. COMPONENTS— the semantic component registry: the self-check
//                  refuses every defect by name, the expansion is the ONE
//                  seam constructor (deterministic, named parts, native
//                  motions, required content), validator-clean at doc
//                  level, placements on every house surface.
//   3. NATIVE    — the quote archetype adoption: a REAL quoted span
//                  scaffolds the big-quote component; quote-free
//                  narrations scaffold byte-identically (no derived ids
//                  anywhere); determinism.
//   4. LLM LANE  — the component channel: a component proposal expands
//                  through the EXISTING police (parts die individually,
//                  drops are named), unknown/junk/ambiguous proposals die,
//                  component-less proposals ride untouched; the prompt
//                  teaches the vocabulary (source pin).
//   5. WIRING    — the check chain and CI carry the battery (source pins).
//   6. PHASE 7   — the real font metrics at the seam: the committed advance
//                  table (pinned hash + committed faces), the provider's
//                  measured widths (deterministic, ≠ the ratio estimate),
//                  the layout receipt's honest metricSource label both ways,
//                  and byte-identical ratio behavior on uninstall.
//
// Run: npm run test:graphics-design   (pure — no DB, no DOM; CI step)

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  GRAPHICS_CHAR_W_RATIO,
  GRAPHICS_LINE_H_RATIO,
  measureTextWidth,
  estimateBox,
  setTextMetricsProvider,
} from "../src/lib/ibismuh/graphics/layout";
import { computeRecipeFingerprint, GRAPHICS_RECIPE_VERSION } from "../src/lib/ibismuh/graphics/recipes-fingerprint";
import { parseGraphicsDoc, validateGraphicsDoc, writeGraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { solveGraphicsLayout } from "../src/lib/ibismuh/graphics/layout";

import {
  assertComponentRegistry,
  componentNames,
  expandComponent,
  GRAPHICS_COMPONENT_IDS,
  GRAPHICS_COMPONENTS,
  resolveComponent,
  type ComponentSpec,
} from "../src/lib/ibismuh/graphics/components";
import {
  assertRecipeRegistry,
  GRAPHICS_RECIPE_IDS,
  GRAPHICS_RECIPES,
  recipeEnterFor,
  recipeExitFor,
  recipeNames,
  resolveRecipe,
  type GraphicsRecipe,
} from "../src/lib/ibismuh/graphics/recipes";
import {
  DEFAULT_SIZE_PX,
  nativeEnterFor,
  nativeExitFor,
} from "../src/lib/ibismuh/graphics/native-defaults";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
// Phase 7 — the real font metrics + the layout receipt (appended suite below).
import {
  activeLayoutReceipt,
  GRAPHICS_TEXT_FONT_STACK,
} from "../src/lib/ibismuh/graphics/layout";
import { installGraphicsFontMetrics } from "../src/lib/ibismuh/graphics/font-metrics";
import {
  GRAPHICS_ADVANCE_TABLE,
  GRAPHICS_ADVANCE_TABLE_JSON,
  GRAPHICS_ADVANCE_TABLE_SHA256,
} from "../src/lib/ibismuh/graphics/font-advances";
import { graphicsQcMatrix } from "../src/lib/ibismuh/graphics/qc";
import { applyDocRecipe, applySceneRecipe } from "../src/lib/ibismuh/graphics/recipes";
import { effectiveRecipe } from "../src/lib/ibismuh/graphics/recipe-ids";
import {
  GRAPHICS_ELEMENT_KINDS,
  legalMotions,
  validateGraphicsDoc,
  validGraphicsId,
} from "../src/lib/ibismuh/graphics/types";
import {
  composeGraphicsDoc,
  normalizeGraphicsProposals,
} from "../src/lib/ibismuh/graphics/llm-planner";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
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

function throws(fn: () => void, match: RegExp, msg?: string): void {
  let err: unknown = null;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  ok(err instanceof Error && match.test(err.message), msg ?? `expected a throw matching ${match}, got: ${String(err)}`);
}

// --- fixtures -----------------------------------------------------------------

const KINDS = GRAPHICS_ELEMENT_KINDS.filter((k) => k !== "sprite") as Exclude<
  (typeof GRAPHICS_ELEMENT_KINDS)[number],
  "sprite"
>[];
const ESTIMATOR_FLOOR_MS = 4000;

/** Every component expansion, at the default content the registry's
 *  intent describes. */
const FULL_CONTENT = {
  "stat-card": { counter: { from: 0, to: 87, unit: "%" }, sub: "conversion lift", iconId: "arrow-up" },
  "kicker-card": { text: "Section two", sub: "the market forces" },
  "big-quote": { text: "The board saved us hours every week", sub: "a operations lead" },
  "cta-banner": { text: "Start your first workflow", sub: "free while in beta" },
  "icon-caption": { sub: "the setup takes minutes", iconId: "bolt" },
  comparison: { text: "Solar versus diesel", items: ["solar pays back in four years", "diesel burns fuel every day"] },
  "before-after": { text: "The workshop changed", items: ["paper ledgers everywhere", "one shared dashboard"] },
  "process-steps": { text: "The compost cycle", items: ["collect the greens", "layer with the browns", "turn the pile weekly"] },
  "timeline-card": { text: "The railway era", items: ["1890 the first line opens", "1922 the junction lands", "1965 the rails electrify"] },
  checklist: { text: "Launch readiness", items: ["the narration measured", "the assets placed", "the QC matrix green"] },
  ranking: { text: "The busiest lines", items: ["the red line", "the loop", "the coastal express"] },
  "title-opener": { text: "How compound interest works", sub: "the eighth wonder, explained" },
  "closing-summary": { text: "Start with one system", sub: "the rest compounds" },
} as const;

// --- 1. RECIPES ---------------------------------------------------------------

suiteStart("recipes — the choreography registry");

await test("the shipped registry validates clean (self-check at load + explicit)", () => {
  assertRecipeRegistry(); // throws on any defect
  ok(GRAPHICS_RECIPE_IDS.length >= 5, `the registry is seeded (${GRAPHICS_RECIPE_IDS.length} recipes)`);
  eq(recipeNames(), GRAPHICS_RECIPE_IDS, "recipeNames IS the closed vocabulary, in order");
  for (const id of GRAPHICS_RECIPE_IDS) {
    ok(resolveRecipe(id) !== null, `${id} resolves`);
    ok(GRAPHICS_RECIPES[id].label.length > 0 && GRAPHICS_RECIPES[id].intent.length > 0, `${id} carries its label + intent`);
  }
  eq(resolveRecipe("no-such-recipe"), null, "an unknown id resolves to null (the tolerant READ)");
});

await test("the identity law: the baseline IS the native table — exhaustively", () => {
  const sceneMss = [4000, 4375, 6500, 12_000];
  for (const kind of KINDS) {
    for (let order = 0; order <= 8; order++) {
      eq(
        recipeEnterFor(kind, order, "house-baseline"),
        nativeEnterFor(kind, order),
        `enter ${kind}#${order}: baseline === native`,
      );
      for (const sceneMs of sceneMss) {
        for (let count = 1; count <= 4; count++) {
          eq(
            recipeExitFor(kind, order, sceneMs, count, "house-baseline"),
            nativeExitFor(kind, order, sceneMs, count),
            `exit ${kind}#${order}@${sceneMs}/${count}: baseline === native`,
          );
        }
      }
    }
  }
});

await test("unknown recipe ids throw a NAMED error at the compile seam (fail-closed)", () => {
  throws(() => recipeEnterFor("bullet", 0, "no-such-recipe" as never), /unknown recipe id/);
  throws(() => recipeExitFor("bullet", 0, 4000, 1, "no-such-recipe" as never), /unknown recipe id/);
});

await test("every override rides its compatibility row, the closed ease table, and legal spans", () => {
  for (const id of GRAPHICS_RECIPE_IDS) {
    const recipe = GRAPHICS_RECIPES[id];
    for (const slot of ["enter", "exit"] as const) {
      const map = recipe[slot] as Record<string, { kind: string; durationMs: number; delayMs: number; delayStepMs?: number; ease: string }>;
      for (const kind of Object.keys(map)) {
        const spec = map[kind];
        if (spec === undefined) continue;
        ok(
          legalMotions(kind as never).includes(spec.kind as never),
          `${id}/${slot}/${kind}: "${spec.kind}" rides the compatibility row`,
        );
        ok(spec.durationMs > 0 && spec.delayMs >= 0, `${id}/${slot}/${kind}: positive duration, non-negative delay`);
        ok(spec.delayStepMs === undefined || spec.delayStepMs >= 0, `${id}/${slot}/${kind}: non-negative stagger step`);
      }
    }
  }
});

await test("every recipe's enter fits the estimator floor at the planner's per-kind orders", () => {
  for (const id of GRAPHICS_RECIPE_IDS) {
    for (const kind of KINDS) {
      for (let order = 0; order <= 5; order++) {
        const motion = recipeEnterFor(kind, order, id);
        ok(
          motion.delayMs + motion.durationMs <= ESTIMATOR_FLOOR_MS,
          `${id}/${kind}#${order}: ${motion.delayMs}+${motion.durationMs} fits the ${ESTIMATOR_FLOOR_MS}ms floor`,
        );
        ok(Number.isFinite(motion.delayMs) && Number.isFinite(motion.durationMs), `${id}/${kind}#${order}: finite spans`);
      }
    }
  }
});

await test("every recipe's exit completes before the scene tail for any clock ≥ the floor", () => {
  for (const id of GRAPHICS_RECIPE_IDS) {
    for (const kind of KINDS) {
      for (let order = 0; order <= 5; order++) {
        for (const sceneMs of [4000, 6500, 12_000]) {
          const motion = recipeExitFor(kind, order, sceneMs, 3, id);
          ok(
            motion.delayMs + motion.durationMs <= sceneMs,
            `${id}/${kind}#${order}@${sceneMs}: the exit fits the clock`,
          );
        }
      }
    }
  }
});

await test("the variants DANCE — the named recipes actually differ from the baseline where they say they do", () => {
  eq(recipeEnterFor("subhead", 0, "count-up-spotlight").delayMs, 900, "the spotlight's context waits for the count");
  eq(recipeEnterFor("bullet", 2, "cascade-list").kind, "rise", "the cascade's bullets rise");
  eq(recipeEnterFor("bullet", 2, "cascade-list").delayMs, 400 + 150 * 2, "the cascade rides the kinetic stagger");
  eq(recipeEnterFor("barChart", 1, "chart-grow").delayMs, 300 + 220, "the chart's bars grow in sequence");
  eq(recipeEnterFor("headline", 0, "quiet-card").kind, "fade", "the quiet deck fades");
  eq(recipeExitFor("subhead", 0, 4000, 1, "count-up-spotlight").delayMs, 4000 - 760 - 320, "the exit override is TAIL-ANCHORED (end-before)");
  eq(recipeEnterFor("counter", 0, "count-up-spotlight"), nativeEnterFor("counter", 0), "the counter keeps the native count/expo-out (the delta is a delta)");
});

await test("recipes compile deterministically", () => {
  for (const id of GRAPHICS_RECIPE_IDS) {
    for (const kind of KINDS) {
      eq(
        JSON.stringify(recipeEnterFor(kind, 3, id)),
        JSON.stringify(recipeEnterFor(kind, 3, id)),
        `${id}/${kind}: same compile twice`,
      );
    }
  }
});

await test("the self-check refuses injected defects by name", () => {
  const baselineWithOverride: GraphicsRecipe[] = [
    { id: "house-baseline", label: "x", intent: "x", enter: { headline: { kind: "fade", durationMs: 400, delayMs: 0, ease: "linear" } }, exit: {} },
  ];
  throws(() => assertRecipeRegistry(baselineWithOverride), /ZERO overrides/);
  const illegalMotion: GraphicsRecipe[] = [
    { id: "count-up-spotlight", label: "x", intent: "x", enter: { headline: { kind: "draw", durationMs: 400, delayMs: 0, ease: "linear" } }, exit: {} },
  ];
  throws(() => assertRecipeRegistry(illegalMotion), /outside the compatibility row/);
  const badEase: GraphicsRecipe[] = [
    { id: "count-up-spotlight", label: "x", intent: "x", enter: { headline: { kind: "fade", durationMs: 400, delayMs: 0, ease: "not-a-curve" } }, exit: {} },
  ];
  throws(() => assertRecipeRegistry(badEase), /outside the closed table/);
  const outside: GraphicsRecipe[] = [
    { id: "made-up-recipe" as never, label: "x", intent: "x", enter: {}, exit: {} },
  ];
  throws(() => assertRecipeRegistry(outside), /outside the closed vocabulary/);
  const negativeDelay: GraphicsRecipe[] = [
    { id: "quiet-card", label: "x", intent: "x", enter: { headline: { kind: "fade", durationMs: 400, delayMs: -5, ease: "linear" } }, exit: {} },
  ];
  throws(() => assertRecipeRegistry(negativeDelay), /negative delay/);
});

// --- 2. COMPONENTS ------------------------------------------------------------

suiteStart("components — the semantic component registry");

await test("the shipped registry validates clean (self-check at load + explicit)", () => {
  assertComponentRegistry(); // throws on any defect
  ok(GRAPHICS_COMPONENT_IDS.length >= 5, `the registry is seeded (${GRAPHICS_COMPONENT_IDS.length} components)`);
  eq(componentNames(), GRAPHICS_COMPONENT_IDS, "componentNames IS the closed vocabulary, in order");
  for (const id of GRAPHICS_COMPONENT_IDS) {
    ok(resolveComponent(id) !== null, `${id} resolves`);
    const spec = GRAPHICS_COMPONENTS[id];
    ok(spec.parts.length >= 2, `${id} composes at least two primitives`);
    for (const part of spec.parts) {
      ok(validGraphicsId(`${id}-${part.id}`), `${id}: the derived id "${id}-${part.id}" passes the charset law`);
    }
  }
  eq(resolveComponent("no-such-card"), null, "an unknown id resolves to null (the tolerant READ)");
});

await test("the self-check refuses injected defects by name", () => {
  const dupePart: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [
      { id: "value", kind: "counter", dx: 0, dy: 0, slot: "counter" },
      { id: "value", kind: "counter", dx: 0, dy: 10, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(dupePart), /twice/);
  const badKind: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [
      { id: "value", kind: "banana" as never, dx: 0, dy: 0, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(badKind), /unknown element kind/);
  const offFrame: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 3000, y: 470 }, parts: [
      { id: "value", kind: "counter", dx: 0, dy: 0, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(offFrame), /off the 16:9 reference frame/);
  const nonFinite: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [
      { id: "value", kind: "counter", dx: Number.NaN, dy: 0, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(nonFinite), /non-finite offset/);
  const charset: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [
      { id: "va--lue", kind: "counter", dx: 0, dy: 0, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(charset), /charset-illegal element id/);
  const empty: ComponentSpec[] = [
    { id: "stat-card", label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [] },
  ];
  throws(() => assertComponentRegistry(empty), /declares no parts/);
  const outside: ComponentSpec[] = [
    { id: "made-up-card" as never, label: "x", intent: "x", planKind: "statistic", anchor: { x: 960, y: 470 }, parts: [
      { id: "value", kind: "counter", dx: 0, dy: 0, slot: "counter" },
    ] },
  ];
  throws(() => assertComponentRegistry(outside), /outside the closed vocabulary/);
});

await test("the expansion is the ONE seam constructor: deterministic, named, native motions", () => {
  const a = expandComponent("stat-card", FULL_CONTENT["stat-card"], { width: 1920, height: 1080 });
  const b = expandComponent("stat-card", FULL_CONTENT["stat-card"], { width: 1920, height: 1080 });
  eq(JSON.stringify(a), JSON.stringify(b), "same content + surface → byte-identical parts");
  eq(a.map((el) => el.id), ["stat-card-accent", "stat-card-value", "stat-card-label"], "every part named <componentId>-<partId>, spec order");
  for (const el of a) {
    eq(el.enter, nativeEnterFor(el.kind, 0), `${el.id}: the enter rides the native table (legality by construction)`);
    eq(el.exit, undefined, `${el.id}: the expansion sets NO exit (the staged pass owns exits — one writer)`);
  }
  eq(a[1].counter, { from: 0, to: 87, unit: "%" }, "the counter rides the caller's number verbatim");
  eq(a[2].text?.sizePx, DEFAULT_SIZE_PX.subhead, "the label rides the default size table");
});

await test("optional slots omit their part; present ids stay stable", () => {
  const bare = expandComponent("stat-card", { counter: { from: 0, to: 12 } }, {});
  eq(bare.map((el) => el.id), ["stat-card-value"], "no icon, no sub → only the value part");
  const quoted = expandComponent("big-quote", { text: "It just works" }, {});
  eq(quoted.map((el) => el.id), ["big-quote-quote"], "no attribution → the quote alone (no invented source)");
  const withAttr = expandComponent("big-quote", { text: "It just works", sub: "the operations lead" }, {});
  eq(withAttr.map((el) => el.id), ["big-quote-quote", "big-quote-attribution"], "the attribution part rides its stable id");
});

await test("the content law: required slots refuse BY NAME; unknown ids throw", () => {
  throws(() => expandComponent("no-such-card", {}), /unknown component id/);
  throws(() => expandComponent("stat-card", {}), /stat-card requires a positive counter/);
  throws(() => expandComponent("stat-card", { counter: { from: 0, to: -4 } }), /positive counter/);
  throws(() => expandComponent("big-quote", {}), /big-quote requires text content/);
  throws(() => expandComponent("cta-banner", { sub: "only a support line" }), /cta-banner requires text content/);
  throws(() => expandComponent("kicker-card", { sub: "only a kicker" }), /kicker-card requires text content/);
  throws(() => expandComponent("icon-caption", { sub: "a caption with no mark" }), /icon-caption requires a registered icon id/);
  throws(() => expandComponent("icon-caption", { sub: "a caption", iconId: "not-in-the-library" }), /is not in the graphics icon library/);
});

await test("the expansion remaps onto EVERY house surface (the S68 law) and stays in-board", () => {
  for (const id of GRAPHICS_COMPONENT_IDS) {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]] as const) {
      const parts = expandComponent(id, FULL_CONTENT[id], { width: w, height: h });
      ok(parts.length >= 1, `${id}@${w}x${h}: served`);
      for (const el of parts) {
        ok(Number.isFinite(el.at.x) && Number.isFinite(el.at.y) && Number.isFinite(el.at.scale), `${id}@${w}x${h}/${el.id}: finite placement`);
        ok(el.at.x >= 0 && el.at.x <= w && el.at.y >= 0 && el.at.y <= h, `${id}@${w}x${h}/${el.id}: in-board (${el.at.x}, ${el.at.y})`);
        ok(el.at.scale > 0, `${id}@${w}x${h}/${el.id}: positive scale`);
      }
    }
  }
  // The remap law holds: the 9:16 surface scales x by 1080/1920 and the
  // ink (scale) by the WIDTH ratio.
  const tall = expandComponent("stat-card", FULL_CONTENT["stat-card"], { width: 1080, height: 1920 });
  eq(tall[1].at.x, Math.round((960 + 0) * (1080 / 1920)), "the 9:16 x rides the axis ratio");
  eq(tall[1].at.scale, 2.5 * (1080 / 1920), "the ink follows the WIDTH ratio (exact IEEE multiply, the S68 law)");
});

await test("every component expansion validates at DOC level (the one validator gate)", () => {
  for (const id of GRAPHICS_COMPONENT_IDS) {
    const parts = expandComponent(id, FULL_CONTENT[id], { width: 1920, height: 1080 });
    const doc = {
      version: 1,
      title: `design system — ${id}`,
      width: 1920,
      height: 1080,
      fps: 24,
      scenes: [{ id: "scene-1", narration: "the design system scene", background: "#ffffff", elements: parts }],
    };
    const r = validateGraphicsDoc(doc);
    ok(r.doc !== null && r.errors.length === 0, `${id}: the doc-level gate passes clean — ${r.errors.join(" | ")}`);
  }
});

await test("the planKind vocabulary maps onto the lane-plan families", () => {
  eq(GRAPHICS_COMPONENTS["stat-card"].planKind, "statistic");
  eq(GRAPHICS_COMPONENTS["kicker-card"].planKind, "headline");
  eq(GRAPHICS_COMPONENTS["big-quote"].planKind, "quote");
  eq(GRAPHICS_COMPONENTS["cta-banner"].planKind, "cta");
  eq(GRAPHICS_COMPONENTS["icon-caption"].planKind, "icon-group");
  eq(GRAPHICS_COMPONENTS["comparison"].planKind, "comparison");
  eq(GRAPHICS_COMPONENTS["before-after"].planKind, "comparison");
  eq(GRAPHICS_COMPONENTS["process-steps"].planKind, "timeline");
  eq(GRAPHICS_COMPONENTS["timeline-card"].planKind, "timeline");
  eq(GRAPHICS_COMPONENTS["ranking"].planKind, "timeline");
  eq(GRAPHICS_COMPONENTS["checklist"].planKind, "icon-group");
  eq(GRAPHICS_COMPONENTS["title-opener"].planKind, "headline");
  eq(GRAPHICS_COMPONENTS["closing-summary"].planKind, "headline");
});

// --- WS8 growth pins ----------------------------------------------------------

suiteStart("ws8 growth — the item slot, the band, the planKinds");

await test("the registries ride the plan's band (13 components, 11 recipes)", () => {
  ok(GRAPHICS_COMPONENT_IDS.length >= 13, `the component registry grew to the plan's menu band (${GRAPHICS_COMPONENT_IDS.length})`);
  ok(GRAPHICS_RECIPE_IDS.length >= 11, `the recipe registry grew to the plan's menu band (${GRAPHICS_RECIPE_IDS.length})`);
  for (const id of ["comparison", "before-after", "process-steps", "timeline-card", "checklist", "ranking", "title-opener", "closing-summary"]) {
    ok(resolveComponent(id) !== null, `${id} resolves`);
  }
  for (const id of ["comparison-bars", "timeline-steps", "process-steps", "icon-group-entrance", "final-summary", "problem-solution"]) {
    ok(resolveRecipe(id) !== null, `${id} resolves`);
  }
});

await test("an items part omits when its index is absent (the stable-id law)", () => {
  const partial = expandComponent("comparison", { text: "Solar versus diesel", items: ["solar wins"] }, { width: 1920, height: 1080 });
  eq(partial.map((el) => el.id), ["comparison-topic", "comparison-left"], "the right side omits; the left keeps its id");
  const none = expandComponent("comparison", { text: "Solar versus diesel" }, { width: 1920, height: 1080 });
  eq(none.map((el) => el.id), ["comparison-topic"], "no items → headline only");
});

await test("a present-but-junk item refuses BY NAME (never a placeholder)", () => {
  throws(() => expandComponent("checklist", { text: "Launch readiness", items: ["measured", "   "] }), /non-readable item at index 1/);
});

await test("list items ride the capLine law (60 chars)", () => {
  const parts = expandComponent("ranking", {
    text: "The busiest lines",
    items: ["x".repeat(80), "the loop", "the coastal express"],
  }, { width: 1920, height: 1080 });
  const first = parts.find((el) => el.id === "ranking-first");
  ok(first !== undefined && first.text !== undefined);
  ok(first.text.text.length <= 61, `the long item was capped with the ellipsis law (${first.text.text.length} = capLine(60) + …)`);
});

await test("the new list cards validate at DOC level with their full content", () => {
  for (const id of ["comparison", "before-after", "process-steps", "timeline-card", "checklist", "ranking", "title-opener", "closing-summary"]) {
    const parts = expandComponent(id, FULL_CONTENT[id], { width: 1920, height: 1080 });
    const doc = {
      version: 1,
      title: `ws8 — ${id}`,
      width: 1920,
      height: 1080,
      fps: 24,
      scenes: [{ id: "scene-1", narration: "the ws8 growth scene", background: "#ffffff", elements: parts }],
    };
    const r = validateGraphicsDoc(doc);
    ok(r.doc !== null && r.errors.length === 0, `${id}: the doc-level gate passes clean — ${r.errors.join(" | ")}`);
  }
});

await test("the new recipes compile legally across kinds and orders (the gate rides at EVERY use)", () => {
  const sceneMss = [4000, 6500, 12_000];
  for (const id of ["comparison-bars", "timeline-steps", "process-steps", "icon-group-entrance", "final-summary", "problem-solution"]) {
    for (const kind of KINDS) {
      for (let order = 0; order <= 4; order++) {
        const enter = recipeEnterFor(kind, order, id);
        ok(Number.isFinite(enter.delayMs) && enter.durationMs > 0, `${id}/${kind}#${order}: the enter compiles finite`);
      }
      for (const sceneMs of sceneMss) {
        const exit = recipeExitFor(kind, 0, sceneMs, 2, id);
        ok(Number.isFinite(exit.delayMs) && exit.durationMs > 0, `${id}/${kind}@${sceneMs}: the exit compiles finite`);
      }
    }
  }
});

// --- 3. NATIVE LANE -----------------------------------------------------------

suiteStart("native lane — the quote archetype adopts the design system");

const QUOTE_STORY = [
  { index: 1, title: "The opener", narration: "Growth follows the trend." },
  { index: 2, title: "The testimony", narration: 'Our ops lead told the team: "the board saved us hours every single week" and the metrics agreed.' },
  { index: 3, title: "The data", narration: "Compared with last year, 42 percent versus 87 percent share." },
  { index: 4, title: "The close", narration: "See the difference yourself." },
];

await test("a REAL quoted span scaffolds the big-quote component (named parts, no invention)", () => {
  const doc = scaffoldGraphicsDoc({ scenes: QUOTE_STORY, topic: "Design system" });
  const scene = doc.scenes[1];
  ok(scene !== undefined, "the quote scene served");
  eq(
    scene.elements.map((el) => el.id),
    ["big-quote-quote", "big-quote-attribution"],
    "the scene carries the component's named parts",
  );
  const quote = scene.elements[0];
  ok(quote?.text?.text.includes("the board saved us hours"), `the quote text is the story's own span: "${quote?.text?.text}"`);
  ok(quote?.text?.text.length <= 120 + 1, "the quote rides the cap");
  const attribution = scene.elements[1];
  ok(
    attribution?.text?.text.includes("the board saved us hours") === false,
    "the attribution is NOT the quote itself",
  );
  ok(
    attribution?.text?.text.includes("and the metrics agreed") === true,
    `the attribution is the story's tail: "${attribution?.text?.text}"`,
  );
  for (const el of scene.elements) {
    ok(el.exit !== undefined, `${el.id}: the staged pass owned the exit`);
  }
});

await test("the attribution omits itself when the quote ends the narration (no invented source)", () => {
  const doc = scaffoldGraphicsDoc({
    scenes: [
      { index: 1, title: "The opener", narration: "The trend." },
      { index: 2, title: "The testimony", narration: 'As the team put it: "it just works"' },
      { index: 3, title: "The close", narration: "Try it today." },
    ],
    topic: "Design system",
  });
  const scene = doc.scenes[1];
  eq(scene?.elements.map((el) => el.id), ["big-quote-quote"], "the quote alone; no attribution part");
});

await test("quote-free narrations scaffold WITHOUT any component-derived id (the additive-seam law)", () => {
  const PINNED_STORIES: { index: number; title: string; narration: string }[][] = [
    [
      { index: 1, title: "The Growth Engine", narration: "Every product grows through three forces: reach, retention, and revenue." },
      { index: 2, title: "The conversion lift", narration: "Teams see conversion climb to 87 percent within the first quarter." },
      { index: 3, title: "Why teams switch", narration: "First, the setup takes minutes. Next, the workflow runs itself. Finally, the results compound every week." },
      { index: 4, title: "The market data", narration: "Compared with last year, 42 percent versus 87 percent share." },
      { index: 5, title: "Start today", narration: "Check your first workflow now and see the difference yourself." },
    ],
    [
      { index: 1, title: "The opener", narration: "the setup takes minutes" },
      { index: 2, title: "Why teams switch", narration: "First, the setup takes minutes. Next, the workflow runs itself. Finally, the results compound." },
      { index: 3, title: "The chart", narration: "Compared with last year, 42 percent versus 87 percent share." },
      { index: 4, title: "Start today", narration: "see the difference yourself" },
    ],
  ];
  for (const scenes of PINNED_STORIES) {
    const doc = scaffoldGraphicsDoc({ scenes, topic: "pins" });
    for (const scene of doc.scenes) {
      for (const el of scene.elements) {
        for (const componentId of GRAPHICS_COMPONENT_IDS) {
          ok(!el.id.startsWith(`${componentId}-`), `${scene.id}/${el.id}: no component-derived id in a quote-free scaffold`);
        }
      }
    }
  }
});

await test("the archetype order IS the policy: data scenes stay data scenes even with a quote", () => {
  const doc = scaffoldGraphicsDoc({
    scenes: [
      { index: 1, title: "The opener", narration: "The trend." },
      { index: 2, title: "The data", narration: 'The chart compared the "runners" — 42 percent versus 87 percent share.' },
      { index: 3, title: "The close", narration: "Try it today." },
    ],
    topic: "order",
  });
  const scene = doc.scenes[1];
  ok(scene?.elements.some((el) => el.kind === "barChart"), "the chart archetype won (data cues outrank quotes)");
  for (const el of scene?.elements ?? []) {
    ok(!el.id.startsWith("big-quote-"), "no quote parts on a chart scene");
  }
});

await test("the quote scaffold validates at doc level and is deterministic", () => {
  const a = scaffoldGraphicsDoc({ scenes: QUOTE_STORY, topic: "Design system" });
  const r = validateGraphicsDoc(JSON.parse(JSON.stringify(a)));
  ok(r.doc !== null && r.errors.length === 0, `the quote scaffold validates clean — ${r.errors.join(" | ")}`);
  const b = scaffoldGraphicsDoc({ scenes: QUOTE_STORY, topic: "Design system" });
  eq(JSON.stringify(b), JSON.stringify(a), "the determinism law");
});

// --- 4. LLM LANE --------------------------------------------------------------

suiteStart("llm lane — the component channel rides the existing police");

const STORY = [
  { index: 1, title: "The opener", narration: "Growth follows the trend." },
  { index: 2, title: "The number", narration: "Teams see conversion climb to 87 percent within the first quarter." },
  { index: 3, title: "The close", narration: "See the difference yourself." },
];
const CTX = { scenes: STORY, width: 1920, height: 1080 };

await test("a component proposal expands through the police into named, legal elements", () => {
  const raw = [
    { scene: 2, elements: [
      { component: "stat-card", text: "", sub: "conversion lift", from: 0, to: 87, unit: "%", iconId: "arrow-up" },
    ] },
  ];
  const { served, fallback, dropped } = normalizeGraphicsProposals(raw, CTX);
  eq(fallback, [1, 3], "the unserved scenes fall back");
  ok(dropped.length === 0, `no drops — ${JSON.stringify(dropped)}`);
  const els = served.get(2)?.elements ?? [];
  eq(els.map((el) => el.id), ["stat-card-accent", "stat-card-value", "stat-card-label"], "the parts rode the police into elements");
  eq(els[1]?.counter, { from: 0, to: 87, unit: "%" }, "the counter payload survived");
  // The police's motion default: the native kind/duration/delay with the
  // house ease floor ("measured-out") — the existing behavior for EVERY
  // proposal, component parts included (the police is ONE gate).
  const base = nativeEnterFor("counter", 0);
  eq(els[1]?.enter, { kind: base.kind, durationMs: base.durationMs, delayMs: base.delayMs, ease: "measured-out" }, "the enter rides the native table through the police");
  const doc = composeGraphicsDoc(scaffoldGraphicsDoc({ scenes: STORY, topic: "llm lane" }), STORY, served);
  const r = validateGraphicsDoc(JSON.parse(JSON.stringify(doc)));
  ok(r.doc !== null && r.errors.length === 0, `the composed doc validates clean — ${r.errors.join(" | ")}`);
});

await test("the channel is fail-closed: unknown, ambiguous, and content-missing proposals die NAMED", () => {
  const raw = [
    { scene: 2, elements: [
      { component: "no-such-card", text: "x" },
      { component: "stat-card", kind: "counter", from: 0, to: 5 },
      { component: "big-quote" },
    ] },
  ];
  const { served, dropped } = normalizeGraphicsProposals(raw, CTX);
  eq(served.size, 0, "every proposal died — the scene falls back");
  eq(dropped.length, 3, `three named drops — ${JSON.stringify(dropped)}`);
  ok(dropped.some((d) => /unknown component/.test(d.reason)), "the unknown id is named");
  ok(dropped.some((d) => /not both/.test(d.reason)), "the ambiguity is named");
  ok(dropped.some((d) => /big-quote requires text/.test(d.reason)), "the content miss is named");
});

await test("per-element degradation holds in the component's own scene; invalid content kills the whole expansion (named)", () => {
  // An illegal SIBLING dies alone; the component's parts live.
  const raw = [
    { scene: 2, elements: [
      { component: "stat-card", from: 0, to: 87, unit: "%", sub: "context" },
      { kind: "banana" },
    ] },
  ];
  const { served, dropped } = normalizeGraphicsProposals(raw, CTX);
  const els = served.get(2)?.elements ?? [];
  eq(els.map((el) => el.id), ["stat-card-value", "stat-card-label"], "the optional accent omitted itself, the parts lived; the junk sibling died");
  eq(dropped.length, 1, "one named drop");
  ok(dropped[0]?.reason.includes("closed"), `the junk sibling's drop is named: ${dropped[0]?.reason}`);

  // An INVALID iconId (given but unregistered) kills the whole expansion
  // — the caller asked for something that does not exist, and the refusal
  // is named (the drop surfaces in the report, never silent).
  const bad = [
    { scene: 2, elements: [
      { component: "stat-card", from: 0, to: 87, iconId: "ghost-icon" },
    ] },
  ];
  const badResult = normalizeGraphicsProposals(bad, CTX);
  eq(badResult.served.size, 0, "the expansion died");
  ok(badResult.dropped[0]?.reason.includes("ghost-icon") && badResult.dropped[0]?.reason.includes("not in the graphics icon library"), `the invalid icon is named: ${badResult.dropped[0]?.reason}`);
});

await test("component-less proposals normalize exactly as before (the additive-seam law)", () => {
  const raw = [
    { scene: 2, elements: [
      { kind: "counter", from: 0, to: 87, unit: "%" },
      { kind: "icon", iconId: "bolt" },
    ] },
  ];
  const a = normalizeGraphicsProposals(structuredClone(raw), CTX);
  const b = normalizeGraphicsProposals(structuredClone(raw), CTX);
  eq(JSON.stringify([...a.served.entries()]), JSON.stringify([...b.served.entries()]), "deterministic without the field");
  eq(a.dropped, [], "no drops");
  const els = a.served.get(2)?.elements ?? [];
  eq(els[0]?.id, "counter-1", "the id law runs as before");
});

// --- 5. WIRING ----------------------------------------------------------------

suiteStart("wiring — the battery rides the check chain and CI (source pins)");

await test("the prompt teaches the component vocabulary (source pin, the S157 pattern)", () => {
  const src = fs.readFileSync("src/lib/ibismuh/graphics/llm-planner.ts", "utf8");
  ok(src.includes("SEMANTIC COMPONENTS (preferred for whole-card moments)"), "the prompt names the component lane");
  ok(src.includes("componentNames().join"), "the vocabulary rides the ONE registry (no second list in the prompt)");
  ok(src.includes("import {\n  componentNames,"), "the channel imports the registry");
});

// --- 6. VOCABULARY (Phase C slice 2) -------------------------------------------

suiteStart("vocabulary — the icon wave rides the one-source law");

await test("the library holds the audit band and every icon passes the path laws", async () => {
  const { GRAPHICS_ICON_LIBRARY } = await import("../src/lib/ibismuh/graphics/planner");
  const { countPathCommands } = await import("../src/lib/ibismuh/whiteboard/svg");
  const ids = Object.keys(GRAPHICS_ICON_LIBRARY);
  ok(ids.length >= 180 && ids.length <= 210, `the library holds the production band (${ids.length} icons)`);
  for (const [id, icon] of Object.entries(GRAPHICS_ICON_LIBRARY)) {
    ok(icon.paths.length >= 1 && icon.paths.length <= 16, `${id}: ${icon.paths.length} paths`);
    ok(icon.tags.length >= 1, `${id}: tagged`);
    for (const d of icon.paths) {
      const mCount = (d.match(/M/g) ?? []).length;
      ok(mCount === 1 && d.trimStart().startsWith("M"), `${id}: every path is ONE stroke (one M)`);
      const cmds = countPathCommands(d);
      ok(cmds >= 2, `${id}: a path parses to ${cmds} commands`);
      ok(cmds <= 64, `${id}: path within the readable-command band (${cmds})`);
      for (const n of d.match(/-?\d+(\.\d+)?/g) ?? []) {
        const v = parseFloat(n);
        ok(v >= -2 && v <= 26, `${id}: coordinate ${v} on the 24 grid`);
      }
    }
  }
});

await test("the mention rules stay first-hit-wins: no later rule claims an earlier rule's word", async () => {
  const { ICON_KEYWORD_PICKS } = await import("../src/lib/ibismuh/graphics/planner");
  ok(ICON_KEYWORD_PICKS.length >= 180, `the rule table grew with the library (${ICON_KEYWORD_PICKS.length} rules)`);
  const head = ICON_KEYWORD_PICKS.slice(0, 136);
  const tail = ICON_KEYWORD_PICKS.slice(136);
  ok(tail.length >= 45, `the wave appended its rules after the established table (${tail.length} tail rules)`);
  for (let ti = 0; ti < tail.length; ti++) {
    const rule = tail[ti];
    const source = rule.re.source;
    const words = source.replace(/\\b/g, "").split("|").map((w) => w.replace(/[()]/g, "").trim()).filter((w) => w.length >= 2);
    for (const w of words) {
      for (let hi = 0; hi < head.length + ti; hi++) {
        const other = ICON_KEYWORD_PICKS[hi];
        if (other === undefined) continue;
        let hit = false;
        try {
          hit = other.re.test(w);
        } catch {
          hit = false;
        }
        ok(!hit, `tail rule ${ti + 1} (${rule.iconId}) word "${w}" already claimed by ${other.iconId} — the pick would never fire`);
      }
    }
  }
});

await test("the wave's icons resolve and the dead-end law holds for every rule", async () => {
  const { GRAPHICS_ICON_LIBRARY, ICON_KEYWORD_PICKS, FALLBACK_ICON_CYCLE } = await import("../src/lib/ibismuh/graphics/planner");
  const NEW_IDS = ["snowflake", "fog", "storm-cloud", "moon", "rainbow", "umbrella", "bread", "apple", "cheese", "cup", "bowl", "bottle", "plate", "cutlery", "cat", "dog", "bird", "fish", "butterfly", "soccer-ball", "basketball", "medal", "trophy", "music-note", "drum", "guitar", "credit-card", "money-bag", "coins-stack", "saw", "shovel", "wheelbarrow", "ladder", "stopwatch", "alarm-clock", "flower", "mushroom", "cactus", "paper-plane", "life-ring", "helmet", "chair", "bed", "door", "stairs", "keyboard", "satellite", "antenna", "first-aid-kit", "windmill"];
  for (const id of NEW_IDS) {
    ok(GRAPHICS_ICON_LIBRARY[id] !== undefined, `the wave's icon "${id}" registered`);
  }
  const libIds = new Set(Object.keys(GRAPHICS_ICON_LIBRARY));
  for (const rule of ICON_KEYWORD_PICKS) {
    ok(libIds.has(rule.iconId), `rule → ${rule.iconId}: the dead-end law`);
  }
  for (const id of FALLBACK_ICON_CYCLE) {
    ok(libIds.has(id), `fallback → ${id}: the dead-end law`);
  }
});

await test("the icon picks stay honest: first-hit-wins keeps the established narrations' picks identical", async () => {
  const { iconForScene } = await import("../src/lib/ibismuh/graphics/planner");
  eq(iconForScene("Every product grows through three forces: reach, retention, and revenue.", 0), "chart-up", "the growth narration still rides its established pick (revenue → chart-up)");
  eq(iconForScene("The smart farm works as one system.", 1), "farmer", "the farm narration still rides the farmer");
  eq(iconForScene("Check your first workflow now and see the difference yourself.", 4), "check", "the check narration still rides the check");
});

await test("the catalog rides the wave: graphics rows match the library, the band holds", async () => {
  const { GRAPHICS_ICON_LIBRARY } = await import("../src/lib/ibismuh/graphics/planner");
  const { builtinCatalogManifest } = await import("../src/lib/ibismuh/catalog/manifest");
  const manifest = builtinCatalogManifest();
  const gRows = manifest.assets.filter((a) => a.lane === "graphics");
  eq(gRows.length, Object.keys(GRAPHICS_ICON_LIBRARY).length, "every icon has a row, no extras");
  const total = manifest.assets.length;
  // S-PAK-5 (the productization milestone) lifted the band's ceiling from
  // 400 — same intent as test-catalog.mts's band (browse-ability, not a
  // wall): one number, one law, both batteries name the lift.
  ok(total >= 250 && total <= 440, `the total rides the production band (${total})`);
});

await test("the check chain and CI carry the battery", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
  ok(typeof pkg.scripts["test:graphics-design"] === "string", "package.json carries test:graphics-design");
  ok(pkg.scripts.check?.includes("test:graphics-design"), "the check chain carries the battery");
  const ci = fs.readFileSync(".github/workflows/ci.yml", "utf8");
  ok(ci.includes("npm run test:graphics-design"), "CI carries the battery step");
});

// ---------------------------------------------------------------------------
// The RECIPE PERSISTENCE SEAM (the re-audit's step 4)
// ---------------------------------------------------------------------------

suiteStart("recipe persistence — validated fields, inheritance, baseline preserved");

const PERSIST_STORY = [
  { index: 1, title: "The opener", narration: "A quiet line." },
  { index: 2, title: "The build", narration: "The list builds: one, two, three." },
  { index: 3, title: "Growth", narration: "Revenue climbed 42% versus 30." },
];

await test("the validator judges the recipe fields: real ids ride, junk refuses, absent stays absent", () => {
  const base = scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "Persistence" });
  const noRecipe = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  eq((noRecipe as { recipe?: string }).recipe, undefined, "an absent recipe stays absent (byte-identical legacy)");
  const rNone = validateGraphicsDoc(noRecipe);
  ok(rNone.doc !== null, "the recipe-less doc validates");
  const stamped = { ...noRecipe, recipe: "cascade-list" };
  const rOk = validateGraphicsDoc(stamped);
  ok(rOk.doc !== null && rOk.doc.recipe === "cascade-list", "a real recipe id rides the doc");
  const junk = { ...noRecipe, recipe: "not-a-recipe" };
  const rJunk = validateGraphicsDoc(junk);
  ok(rJunk.doc === null && rJunk.errors.some((e) => /not one of the closed recipes/.test(e)), `a junk doc recipe refuses: ${rJunk.errors.join(" | ")}`);
  const sceneJunk = JSON.parse(JSON.stringify(base)) as { scenes: Record<string, unknown>[] };
  sceneJunk.scenes[1].recipe = "nope";
  const rSceneJunk = validateGraphicsDoc(sceneJunk);
  ok(rSceneJunk.doc === null && rSceneJunk.errors.some((e) => /not one of the closed recipes/.test(e)), `a junk scene recipe refuses: ${rSceneJunk.errors.join(" | ")}`);
  const sceneOk = JSON.parse(JSON.stringify(base)) as { scenes: Record<string, unknown>[] };
  sceneOk.scenes[1].recipe = "quiet-card";
  const rSceneOk = validateGraphicsDoc(sceneOk);
  ok(rSceneOk.doc !== null && rSceneOk.doc.scenes[1]?.recipe === "quiet-card", "a real scene recipe rides the scene");
});

await test("the inheritance law: scene override wins, then the doc, then the baseline", () => {
  eq(effectiveRecipe({}, {}), "house-baseline", "absent everywhere → the identity recipe");
  eq(effectiveRecipe({ recipe: "chart-grow" }, {}), "chart-grow", "the doc choice inherits");
  eq(effectiveRecipe({ recipe: "chart-grow" }, { recipe: "quiet-card" }), "quiet-card", "the scene override wins");
  // Junk never resolves (the validator refuses it upstream — this is the
  // belt for in-memory states only).
  eq(effectiveRecipe({ recipe: "junk" }, {}), "house-baseline", "junk falls back to the baseline, never a crash");
});

await test("the scaffold compiles and CITES: recipeId present stamps + recompiles; absent is byte-identical", () => {
  const plain = scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "Persistence" });
  const plainAgain = scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "Persistence" });
  eq(JSON.stringify(plain), JSON.stringify(plainAgain), "the absent-recipe scaffold is deterministic");
  eq((plain as { recipe?: string }).recipe, undefined, "no recipe → no citation");
  const withRecipe = scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "Persistence", recipeId: "cascade-list" });
  eq(withRecipe.recipe, "cascade-list", "the doc cites the recipe it compiled");
  // The recipe's bullet override rides the list scene's bullets.
  const listScene = withRecipe.scenes[1];
  const bullets = listScene.elements.filter((e) => e.kind === "bullet");
  ok(bullets.length > 0, "the list scene carries bullets");
  for (const [i, b] of bullets.entries()) {
    eq(b.enter, recipeEnterFor("bullet", i, "cascade-list"), `bullet ${i}: the enter compiled under the recipe`);
    eq(b.enter, recipeEnterFor("bullet", i, "cascade-list"), `bullet ${i}: the citation and the bytes agree`);
  }
  const plainBullets = plain.scenes[1].elements.filter((e) => e.kind === "bullet");
  ok(JSON.stringify(bullets[0]?.enter) !== JSON.stringify(plainBullets[0]?.enter), "the recipe's override differs from the native default (cascade-list's bullet rises)");
  // The exit slot recompiles too (the recipe's tail anchors).
  const r = validateGraphicsDoc(withRecipe);
  ok(r.doc !== null, `the recipe scaffold validates clean: ${r.errors.join(" | ")}`);
  throws(
    () => scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "t", recipeId: "ghost-recipe" }),
    /unknown recipe id/,
    "an unknown recipe id throws named at the planner seam"
  );
});

await test("the persistence helpers recompile + stamp; the doc apply owns the choice", () => {
  const base = scaffoldGraphicsDoc({ scenes: PERSIST_STORY, topic: "Persistence" });
  // The scene apply: recompile + stamp the scene.
  const sceneApplied = applySceneRecipe(base.scenes[1], "quiet-card");
  eq(sceneApplied.recipe, "quiet-card", "the scene cites its recipe");
  const quietHeadline = sceneApplied.elements.find((e) => e.kind === "headline");
  ok(quietHeadline !== undefined && quietHeadline.enter.kind === "fade", "the quiet-card headline fades (the recipe's override)");
  const r1 = validateGraphicsDoc({ ...base, scenes: base.scenes.map((s, i) => (i === 1 ? sceneApplied : s)) });
  ok(r1.doc !== null, "the scene-applied doc validates");
  // The doc apply: stamp + recompile ALL + clear scene stamps.
  const sceneStamped = JSON.parse(JSON.stringify(base)) as typeof base;
  sceneStamped.scenes[0].recipe = "problem-solution";
  const docApplied = applyDocRecipe(sceneStamped, "cascade-list");
  eq(docApplied.recipe, "cascade-list", "the doc cites the recipe");
  ok(docApplied.scenes.every((s) => s.recipe === undefined), "the stale scene citations cleared (one choice, no forks)");
  const listBullets = docApplied.scenes[1].elements.filter((e) => e.kind === "bullet");
  for (const [i, b] of listBullets.entries()) {
    eq(b.enter, recipeEnterFor("bullet", i, "cascade-list"), `bullet ${i}: recompiled under the doc-wide recipe`);
  }
  const r2 = validateGraphicsDoc(docApplied);
  ok(r2.doc !== null, "the doc-applied doc validates");
  // Determinism.
  eq(
    JSON.stringify(applyDocRecipe(sceneStamped, "cascade-list")),
    JSON.stringify(docApplied),
    "deterministic: same input → the same bytes"
  );
});

// --- 6. PHASE 6 — MEASURED TYPOGRAPHY, THE ONE METRIC TABLE, THE RECIPE
//        FINGERPRINT, THE DATA PROVENANCE ------------------------------------

suiteStart("phase 6 — measured typography and the single-source metric law");

await test("the one metric table: the restatement is gone, the exports are the law", () => {
  const here6 = path.dirname(fileURLToPath(import.meta.url));
  const layoutSrc = fs.readFileSync(path.resolve(here6, "../src/lib/ibismuh/graphics/layout.ts"), "utf8");
  const repairSrc = fs.readFileSync(path.resolve(here6, "../src/lib/ibismuh/graphics/repair.ts"), "utf8");
  ok(layoutSrc.includes("export const GRAPHICS_CHAR_W_RATIO"), "layout exports the ratio law");
  ok(!/const CHAR_W_RATIO = 0\.55/.test(repairSrc), "repair.ts no longer restates the char ratio");
  ok(repairSrc.includes("const CHAR_W_RATIO = GRAPHICS_CHAR_W_RATIO"), "repair rides layout's table");
  eq(GRAPHICS_CHAR_W_RATIO, 0.55, "the law's value is pinned");
  eq(GRAPHICS_LINE_H_RATIO, 1.4, "the line-height law is pinned");
});

await test("the measured-type seam: provider-less runs stay byte-deterministic (the default law)", () => {
  // No provider installed → the ratio model: measureTextWidth is exactly
  // length × size × 0.55 (the PER-CHARACTER estimator the pre-Phase-6
  // estimateBox rode — the seam's fallback is pinned to THAT law, not to
  // a one-glyph box), and estimateBox matches the declared estimate.
  eq(measureTextWidth("hello", 40), "hello".length * 40 * 0.55, "provider-less width rides the ratio model (per character)");
  const el = {
    kind: "heading",
    at: { x: 320, y: 180, scale: 1 },
    text: { text: "Hello world", sizePx: 48 },
  } as never;
  const doc = {
    version: 1,
    width: 1920,
    height: 1080,
    aspect: "16:9",
    scenes: [],
    elements: [el],
  } as never;
  // Provider installed → the real measurement widens the box; then
  // UNINSTALLED again — the process must come back byte-identical.
  const before = JSON.stringify(estimateBox(el, doc));
  setTextMetricsProvider({ measure: (t, size) => t.length * size * 0.9, lineHeightRatio: 1.5 });
  const withProvider = estimateBox(el, doc);
  setTextMetricsProvider(null);
  const after = JSON.stringify(estimateBox(el, doc));
  ok(after === before, "uninstalling the provider restores the ratio model exactly");
  ok(withProvider.x1 - withProvider.x0 > 0.55 * 48 * 11, "the measured box is wider than the ratio box (the seam bites)");
});

await test("the recipe fingerprint: stable across calls, sensitive to version, versioned by contract", () => {
  const f1 = computeRecipeFingerprint();
  const f2 = computeRecipeFingerprint();
  eq(f1, f2, "the stamp is deterministic across calls");
  eq(f1.length, 64, "the stamp is sha256 hex");
  ok(GRAPHICS_RECIPE_VERSION >= 1, `the contract carries a version (${GRAPHICS_RECIPE_VERSION})`);
});

suiteStart("phase 6 — the data provenance fields");

await test("chart and counter payloads carry their sources through the validator intact", () => {
  const docRaw = {
    version: 1,
    title: "Provenance carries",
    width: 1920,
    height: 1080,
    fps: 30,
    scenes: [
      {
        id: "scene-1",
        narration: "Growth in the data.",
        background: "#ffffff",
        durationMs: 8000,
        elements: [
          {
            id: "el-chart-1",
            kind: "barChart",
            at: { x: 960, y: 540, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            bar: {
              data: [
                { label: "2025", value: 12, source: "Annual report, p. 4" },
                { label: "2026", value: 18, source: "Q3 filing" },
              ],
            },
          },
          {
            id: "el-counter-1",
            kind: "counter",
            at: { x: 500, y: 300, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            counter: { from: 0, to: 42, unit: "%", source: "Census 2026" },
          },
        ],
      },
    ],
  };
  const parsed = parseGraphicsDoc(writeGraphicsDoc(docRaw as never));
  if (parsed === null) {
    ok(false, "the provenance doc validates and round-trips");
    return;
  }
  const chartEl = parsed.scenes[0]?.elements.find((e) => e.bar !== undefined);
  const counterEl = parsed.scenes[0]?.elements.find((e) => e.counter !== undefined);
  ok(chartEl?.bar?.data[0]?.source === "Annual report, p. 4", "bar row source carried intact");
  ok(counterEl?.counter?.source === "Census 2026", "counter source carried intact");
});

await test("an oversized citation is dropped with a named warning, never a refusal", () => {
  const docRaw = {
    version: 1,
    title: "Provenance wall",
    width: 1920,
    height: 1080,
    fps: 30,
    scenes: [
      {
        id: "scene-1",
        narration: "Sources must stay honest.",
        background: "#ffffff",
        durationMs: 8000,
        elements: [
          {
            id: "el-counter-1",
            kind: "counter",
            at: { x: 500, y: 300, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            counter: { from: 0, to: 5, source: "x".repeat(201) },
          },
        ],
      },
    ],
    elements: [],
  };
  // The tolerant parse NEVER refuses for provenance: validateGraphicsDoc
  // is the public door, parseGraphicsDoc re-rides it for the shape.
  const res = validateGraphicsDoc(docRaw);
  const doc = res.doc ? parseGraphicsDoc(JSON.stringify(res.doc)) : null;
  const warnings: string[] = res.warnings;
  ok(warnings.some((w) => w.includes("provenance wall")), "the wall announces itself");
  ok(doc !== null, "the doc still parses (provenance is advisory, never load-bearing)");
  const counterEl = doc?.scenes[0]?.elements.find((e) => e.counter !== undefined);
  ok(counterEl?.counter?.source === undefined, "the oversized source did not ride");
});

await test("the layout solver stays provider-less-clean in the battery process (determinism law)", () => {
  const doc = {
    version: 1,
    width: 1920,
    height: 1080,
    aspect: "16:9",
    scenes: [],
    elements: [],
  } as never;
  const r1 = JSON.stringify(solveGraphicsLayout(doc));
  const r2 = JSON.stringify(solveGraphicsLayout(doc));
  eq(r1, r2, "the solver is pure — no provider leaked from earlier tests");
});

// --- 7. PHASE 7 — THE REAL FONT METRICS AND THE LAYOUT RECEIPT ----------------

suiteStart("phase 7 — the committed advance table");

await test("the committed table is the receipt's table: pinned hash, committed faces, full ASCII coverage", () => {
  eq(GRAPHICS_ADVANCE_TABLE.fontId, "liberation-sans-w400-w700", "the graphics face pair is pinned");
  eq(GRAPHICS_ADVANCE_TABLE.family, "Liberation Sans", "the family is the farm's Arial-metrics substitute");
  eq(GRAPHICS_ADVANCE_TABLE.cssStack, GRAPHICS_TEXT_FONT_STACK, "the table's stack IS the seam's stack (one source)");
  eq(GRAPHICS_ADVANCE_TABLE.upem, 2048, "Liberation Sans upem");
  // the battery RECOMPUTES the table's own hash — a hand-edited table
  // cannot land silently (the W4 glyph-table pin, mirrored)
  const digest = createHash("sha256").update(GRAPHICS_ADVANCE_TABLE_JSON).digest("hex");
  eq(digest, GRAPHICS_ADVANCE_TABLE_SHA256, "the table's content hash matches its pin");
  // every face's file is committed and hashes to the table's record —
  // the file↔table consistency the receipt's provenance rides on
  const here7 = path.dirname(fileURLToPath(import.meta.url));
  eq(GRAPHICS_ADVANCE_TABLE.faces.map((f) => f.weightClass), [400, 700], "the drawn weights (chart labels 400, text default 700)");
  for (const face of GRAPHICS_ADVANCE_TABLE.faces) {
    const file = path.resolve(here7, "..", face.fontFile);
    ok(fs.existsSync(file), `${face.fontFile} is committed`);
    const sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    eq(sha, face.fontSha256, `${face.fontFile} hashes to the table's record`);
    let covered = 0;
    for (let c = 0x20; c < 0x7f; c++) {
      const adv = face.advances[String.fromCharCode(c)];
      if (adv === undefined) continue;
      covered += 1;
      ok(Number.isFinite(adv) && adv > 0, `advance for U+${c.toString(16).padStart(4, "0")} is a positive number`);
    }
    eq(covered, 95, `${face.fontFile} covers every printable ASCII char (0x20–0x7E)`);
  }
  ok(
    GRAPHICS_ADVANCE_TABLE.faces[1].advances["m"] !== GRAPHICS_ADVANCE_TABLE.faces[0].advances["m"],
    "the faces are distinct tables (regular ≠ bold) — a weight-blind table would be a bug",
  );
});

suiteStart("phase 7 — the real provider at the seam");

await test("the real provider: measured widths differ from the ratio estimate and are deterministic (the deliverable law)", () => {
  setTextMetricsProvider(null);
  const estimate = measureTextWidth("Revenue growth", 48);
  installGraphicsFontMetrics();
  const real1 = measureTextWidth("Revenue growth", 48, 700);
  const real2 = measureTextWidth("Revenue growth", 48, 700);
  eq(real1, real2, "the same string twice → identical width (pure table math, no clock, no DOM)");
  ok(real1 !== estimate, "the real measurement differs from the 0.55 ratio estimate");
  // the provider's math IS the table's math — recomputed here, char for char
  const bold = GRAPHICS_ADVANCE_TABLE.faces[1];
  const expected = Math.round(
    [..."Revenue growth"].reduce((a, ch) => a + bold.advances[ch] * (48 / GRAPHICS_ADVANCE_TABLE.upem), 0) * 100,
  ) / 100;
  eq(real1, expected, "the measured width is the committed advances, summed at size/upem");
  // the weight resolves the face: bold 'm' is wider than regular 'm'
  ok(measureTextWidth("mmm", 48, 700) > measureTextWidth("mmm", 48, 400), "weight 700 measures the wider bold face");
  // the seam bites through the box estimator; uninstall restores the ratio box exactly
  const el = {
    kind: "heading",
    at: { x: 960, y: 480, scale: 1 },
    text: { text: "Revenue growth", sizePx: 48 },
  } as never;
  const doc = {
    version: 1,
    width: 1920,
    height: 1080,
    aspect: "16:9",
    scenes: [],
    elements: [],
  } as never;
  setTextMetricsProvider(null);
  const ratioBox = JSON.stringify(estimateBox(el, doc));
  installGraphicsFontMetrics();
  const realBox = JSON.stringify(estimateBox(el, doc));
  ok(realBox !== ratioBox, "the installed provider changes the estimated box (the seam bites)");
  setTextMetricsProvider(null);
  eq(JSON.stringify(estimateBox(el, doc)), ratioBox, "uninstalling restores the ratio box exactly");
});

suiteStart("phase 7 — the layout receipt, honestly labeled");

await test("the receipt: metricSource names the model — real-glyph-table installed, ratio-estimate-fallback not", () => {
  setTextMetricsProvider(null);
  const fallback = activeLayoutReceipt({ sizePx: 64, weight: 700 });
  eq(fallback.metricSource, "ratio-estimate-fallback", "provider-less → the declared estimate, NAMED");
  eq(fallback.fallback, true, "the fallback flag is true for the estimate");
  eq(fallback.fontFamily, GRAPHICS_TEXT_FONT_STACK, "the fallback names the drawn stack");
  eq(fallback.fontFile, null, "the fallback has no committed face to name (honest null)");
  eq(fallback.fontSha256, null, "no face → no hash");
  eq(fallback.locale, "en", "the house locale assumption rides");
  eq(fallback.lineHeightPx, Math.round(64 * 1.4 * 100) / 100, "the fallback's line height rides the 1.4 model");
  installGraphicsFontMetrics();
  const real = activeLayoutReceipt({ sizePx: 64, weight: 700 });
  eq(real.metricSource, "real-glyph-table", "installed → the committed table, NAMED");
  eq(real.fallback, false, "the measured receipt is not the fallback");
  eq(real.fontFamily, "Liberation Sans", "the family is the face the farm rasterizes");
  eq(real.fontFile, "public/fonts/liberation/LiberationSans-Bold.ttf", "weight 700 resolves the bold face file");
  ok(/^[0-9a-f]{64}$/.test(real.fontSha256 ?? ""), "the face hash is a sha256 hex record");
  eq(real.lineHeightPx, 80, "the measured line height rides the composer's drawn 1.25 advance");
  const label = activeLayoutReceipt({ sizePx: 20, weight: 400 });
  eq(label.fontFile, "public/fonts/liberation/LiberationSans-Regular.ttf", "weight 400 resolves the regular face file");
  setTextMetricsProvider(null);
});

await test("the solve emits the receipt, and the headline profile rides it", () => {
  const doc = {
    version: 1,
    width: 1920,
    height: 1080,
    aspect: "16:9",
    scenes: [
      {
        id: "scene-1",
        narration: "The year in review.",
        background: "#ffffff",
        durationMs: 8000,
        elements: [
          {
            id: "el-h",
            kind: "headline",
            at: { x: 960, y: 480, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            text: { text: "The year in review", sizePx: 64 },
          },
          {
            id: "el-s",
            kind: "subhead",
            at: { x: 960, y: 620, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            text: { text: "smaller", sizePx: 40, weight: 400 },
          },
        ],
      },
    ],
    elements: [],
  } as never;
  setTextMetricsProvider(null);
  const est = solveGraphicsLayout(doc);
  eq(est.receipt.metricSource, "ratio-estimate-fallback", "the solve says it estimated");
  eq(est.receipt.sizePx, 64, "the headline (the largest drawn text) is the receipt's profile");
  eq(est.receipt.weight, 700, "the headline's drawn weight rides");
  installGraphicsFontMetrics();
  const real = solveGraphicsLayout(doc);
  eq(real.receipt.metricSource, "real-glyph-table", "the solve says it measured");
  eq(real.receipt.fontSha256, GRAPHICS_ADVANCE_TABLE.faces[1].fontSha256, "the receipt's hash is the bold face's hash");
  setTextMetricsProvider(null);
  const again = solveGraphicsLayout(doc);
  eq(JSON.stringify(again), JSON.stringify(est), "uninstalling restores the provider-less solve byte for byte");
});

suiteStart("phase 7 — the receipt survives the QC matrix");

await test("the QC matrix installs the provider and the G1-LAY-1 row names the metric source", () => {
  const doc = {
    version: 1,
    title: "Receipt survives QC",
    width: 1920,
    height: 1080,
    fps: 30,
    scenes: [
      {
        id: "scene-1",
        narration: "The gates judge measured boxes.",
        background: "#ffffff",
        durationMs: 8000,
        elements: [
          {
            id: "el-chart-1",
            kind: "barChart",
            at: { x: 960, y: 540, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            bar: { data: [{ label: "2025", value: 12 }, { label: "2026", value: 18 }] },
          },
          {
            id: "el-counter-1",
            kind: "counter",
            at: { x: 500, y: 300, scale: 1 },
            enter: { kind: "fade", durationMs: 400, delayMs: 0, ease: "measured-out" },
            counter: { from: 0, to: 42, unit: "%" },
          },
        ],
      },
    ],
  };
  const qc = graphicsQcMatrix(doc as never, 0);
  const lay = qc.rows.find((r) => r.id === "G1-LAY-1");
  ok(lay !== undefined, "the layout row ran");
  ok(
    (lay?.detail ?? "").includes("metrics real-glyph-table"),
    `the row names the measured source: ${lay?.detail ?? "(no detail)"}`,
  );
  ok(
    (lay?.detail ?? "").includes("Liberation Sans"),
    "the row names the family the numbers came from",
  );
  setTextMetricsProvider(null);
});

await test("the suite leaves the seam provider-less (the battery's determinism law, restored)", () => {
  setTextMetricsProvider(null);
  eq(measureTextWidth("hello", 40), "hello".length * 40 * 0.55, "the ratio model is restored byte-identically (per character)");
  eq(activeLayoutReceipt().metricSource, "ratio-estimate-fallback", "the receipt says the fallback again");
});

// --- summary ------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
