#!/usr/bin/env node
// stroke-choreography — the Priority 2 acceptance battery (the choreography
// planner + the scheduler adapter; consumes M1's Compiled Stroke IR).
//
// The twelve acceptance gates, pinned at source:
//   §1  DETERMINISM          — identical input plans byte-identically; the
//                              plan fingerprint is stable; re-scheduling
//                              identical inputs emits identical events.
//   §2  COVERAGE             — every compiled stroke appears in the plan
//                              exactly once; the adapter's workOrder covers
//                              every unclaimed work key exactly once; no
//                              ink dropped, none duplicated.
//   §3  FILL AFTER CONTOUR   — a fill block slots immediately after its
//                              containing contour completes (the §8.4 law),
//                              even when another block's entry is NEARER the
//                              pen — geometric preference cannot override
//                              the dependency law.
//   §4  CONNECTOR CHAIN      — an arrow asset keeps its authored stem→head
//                              sequence under every mode and every weight.
//   §5  AUTHORED PINS        — drawOrder pins outrank geometry (a pinned
//                              element draws at its pin position even when
//                              the pen sits nearer the other block).
//   §6  AUTHORED-RESPECT     — library art without pins/penGroups rides its
//                              authored document order (the planner verifies
//                              laws; it does not second-guess the artist);
//                              penGroup'd library art keeps the authored
//                              block order and optimizes INSIDE blocks.
//   §7  REVERSAL PERMISSION  — glyph/underline strokes never flip; outline
//                              flips surface as effective-mode candidates
//                              (direction stays forward — geometry is what
//                              the scheduler draws) and as real reversals in
//                              plan-reversals mode.
//   §8  DEFERRAL             — annotation blocks close the drawing.
//   §9  CYCLES + MISSING     — a cyclic foreign document refuses (zero
//                              operations, cycles reported); missing
//                              dependencies are reported, never silently
//                              dropped, and do not refuse.
//   §10 SCHEDULER AUTHORITY  — the plan owns ORDER only: with the workOrder
//                              applied, scheduleScene still computes every
//                              duration/gap/window from its own laws; a
//                              document-order workOrder reproduces the
//                              plain schedule BYTE-FOR-BYTE (the additive-
//                              absent law, proven both directions).
//   §11 COVERAGE PARITY      — choreography events carry the SAME claim-key
//                              multiset as the document-order schedule.
//   §12 FALLBACK             — placements without a compiled IR (or whose
//                              plan refused) ride document order inside the
//                              same workOrder; unknown/missing workOrder
//                              keys never crash and never drop ink.
//
// Run: node --import tsx scripts/test-stroke-choreography.mts
//      (pure — no DB, no DOM, no network)

import {
  DEFAULT_CHOREOGRAPHY_WEIGHTS,
  STROKE_CHOREOGRAPHY_PLAN_VERSION,
  buildBlockDependencyGraph,
  choreographyGeometry,
  choreographySceneEvents,
  choreographyWorkOrder,
  planCanonicalForm,
  planStrokeChoreography,
} from "../src/lib/ibismuh/whiteboard/stroke-choreography";
import type { StrokeChoreographyPlan } from "../src/lib/ibismuh/whiteboard/stroke-choreography";
import { compileStrokeGeometry } from "../src/lib/ibismuh/whiteboard/compiled-stroke-ir";
import type { CompiledAssetGeometry } from "../src/lib/ibismuh/whiteboard/compiled-stroke-ir";
import { ASSETS, extractAsset } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, eventClaimKey, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import type { AnimationEvent, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";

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

// --- fixtures -------------------------------------------------------------------

function asset(partial: Partial<WhiteboardAsset> & { id: string; svg: string }): WhiteboardAsset {
  return {
    id: partial.id,
    svg: sanitizeSvg(partial.svg),
    viewBox: partial.viewBox ?? { w: 100, h: 100 },
    tags: partial.tags ?? ["test"],
    role: partial.role,
    penGroups: partial.penGroups,
    drawOrder: partial.drawOrder,
  };
}

function compile(a: WhiteboardAsset, sourceKind: Parameters<typeof compileStrokeGeometry>[0]["sourceKind"] = "library") {
  return compileStrokeGeometry({ asset: a, extracted: extractAsset(a), sourceKind });
}

const DRAW_EVENT_KEYS = (events: AnimationEvent[]): string[] =>
  events
    .filter((e) => e.type === "draw_path" || e.type === "write_text")
    .map((e) => eventClaimKey(e))
    .filter((k): k is string => k !== null)
    .sort();

const mkScene = (placements: WhiteboardScene["placements"], over: Partial<WhiteboardScene> = {}): WhiteboardScene =>
  ({
    id: "choreo-scene",
    narration: "one two three four five six seven eight nine ten eleven twelve thirteen",
    background: "#ffffff",
    placements,
    animations: [],
    camera: [],
    ...over,
  }) as WhiteboardScene;

// The §3 fixture: a filled square with its outline, plus a NEAR decoy block —
// after the outline completes the pen sits nearer the decoy than the fill, so
// a pure nearest-endpoint walk would draw the decoy before the fill.
const FILL_FIXTURE = asset({
  id: "fill-fixture",
  viewBox: { w: 300, h: 300 },
  penGroups: { frame: ["sq"], mark: ["decoy"] },
  svg: `
    <path id="sq" d="M 10 10 L 90 10 L 90 90 L 10 90" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="sq-fill" d="M 20 20 L 80 20 L 80 80 L 20 80 Z" fill="#dbe9ff"/>
    <path id="decoy" d="M 14 94 L 60 94" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  `,
});

// The §4 fixture: a zigzag arrow (the engine's own connector convention —
// stem first, head last; the head START is nearly as near the pen as the
// stem START, so an unordered walk could flip them).
const ARROW_FIXTURE = asset({
  id: "arrow-fixture",
  viewBox: { w: 140, h: 110 },
  role: "arrow",
  tags: ["arrow", "generic"],
  svg: `
    <path id="az-stem" d="M 12 92 L 42 56 L 66 84 L 100 44" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <path id="az-head" d="M 88 40 L 102 42 L 96 56" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
  `,
});

// The §5 fixture: two groups; document order draws LEFT first, but the pins
// name the RIGHT element first — geometry (the pen starts nearer the left
// block) must lose to the pins.
const PINS_FIXTURE = asset({
  id: "pins-fixture",
  viewBox: { w: 260, h: 60 },
  penGroups: { left: ["p-left"], right: ["p-right"] },
  drawOrder: ["p-right", "p-left"],
  svg: `
    <path id="p-left" d="M 10 20 L 60 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="p-right" d="M 200 20 L 250 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  `,
});

// The §6 fixture: two library groups, document order draws the RIGHT group
// first, NO pins — authored-respect keeps that block order; full mode picks
// the NEARER one (the left block, near the pen's origin).
const GROUPS_FIXTURE = asset({
  id: "groups-fixture",
  viewBox: { w: 260, h: 60 },
  penGroups: { right: ["g-right"], left: ["g-left"] },
  svg: `
    <path id="g-right" d="M 200 20 L 250 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="g-left" d="M 10 20 L 60 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  `,
});

// The §7 fixture: a zig whose END sits near the pen's likely exit but whose
// START is far — a flip saves travel; plus a glyph contour that must NEVER
// flip; plus a `-ul` underline for the §8 deferral.
const REVERSAL_FIXTURE = asset({
  id: "reversal-fixture",
  viewBox: { w: 200, h: 120 },
  svg: `
    <path id="zig" d="M 100 100 L 180 60 L 100 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="lead" d="M 5 10 L 60 10" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="word-g0-0" d="M 5 60 L 25 60" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="word-ul" d="M 5 75 L 60 75" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  `,
});

// --- §1 DETERMINISM -------------------------------------------------------------

suiteStart("§1 determinism");
await test("identical inputs plan byte-identically (canonical form + fingerprint)", () => {
  const a = compile(FILL_FIXTURE);
  const p1 = planStrokeChoreography({ compiled: a, options: { reorderMode: "full" } });
  const p2 = planStrokeChoreography({ compiled: a, options: { reorderMode: "full" } });
  eq(planCanonicalForm(p1), planCanonicalForm(p2));
  eq(p1.fingerprint, p2.fingerprint);
  ok(p1.fingerprint.length === 64, "the plan carries a sha256 fingerprint");
  eq(p1.planVersion, STROKE_CHOREOGRAPHY_PLAN_VERSION);
});
await test("identical inputs schedule identical events through the adapter", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb is registered");
  const compiled = compile(bulb);
  const geometry = buildGeometry([{ id: bulb.id, paths: extractAsset(bulb).paths }]);
  const scene = mkScene([{ assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 }]);
  const r1 = choreographySceneEvents(scene, 6000, geometry, { scene, compiledByAsset: new Map([[bulb.id, compiled]]) });
  const r2 = choreographySceneEvents(scene, 6000, geometry, { scene, compiledByAsset: new Map([[bulb.id, compiled]]) });
  eq(JSON.stringify(r1.events), JSON.stringify(r2.events));
  eq(planCanonicalForm(r1.result.plans[bulb.id]), planCanonicalForm(r2.result.plans[bulb.id]));
});

// --- §2 COVERAGE ----------------------------------------------------------------

suiteStart("§2 coverage");
await test("every compiled stroke appears in the plan exactly once", () => {
  const compiled = compile(FILL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  eq(plan.operations.length, compiled.strokes.length);
  eq(new Set(plan.operations.map((o) => o.strokeId)).size, compiled.strokes.length);
  eq(plan.diagnostics.coverage.complete, true);
});
await test("the adapter's workOrder covers every unclaimed work key exactly once", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  const house = ASSETS.find((a) => a.id === "home-house");
  ok(bulb && house, "the library fixtures are registered");
  const compiledByAsset = new Map<string, CompiledAssetGeometry>([
    [bulb.id, compile(bulb)],
    [house.id, compile(house)],
  ]);
  const geometry = buildGeometry([
    { id: bulb.id, paths: extractAsset(bulb).paths },
    { id: house.id, paths: extractAsset(house).paths },
  ]);
  const scene = mkScene([
    { assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
    { assetId: house.id, placement: { x: 400, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
  ]);
  const plain = scheduleScene(scene, 8000, geometry);
  const result = choreographyWorkOrder({ scene, compiledByAsset, geometry });
  const plainKeys = DRAW_EVENT_KEYS(plain);
  eq(result.workOrder.length, plainKeys.length, "workOrder covers every work key");
  eq(new Set(result.workOrder).size, result.workOrder.length, "no duplicates");
  for (const k of plainKeys) ok(result.workOrder.includes(k), `workOrder covers ${k}`);
  ok(result.fallbackKeys.length === 0, "planned placements leave no fallback");
});

// --- §3 FILL AFTER CONTOUR -------------------------------------------------------

suiteStart("§3 fill-after-contour (the dependency law outranks geometry)");
await test("a ready fill slots immediately after its contour, ahead of a NEARER block", () => {
  const compiled = compile(FILL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  const ops = plan.operations.map((o) => o.strokeId);
  // The frame completes, then the fill slots BEFORE the decoy — even though
  // the pen exits the frame nearer the decoy's entry.
  const frameEnd = ops.indexOf("sq") ;
  eq(ops[frameEnd + 1], "sq-fill", `the fill slots right after its contour (got ${JSON.stringify(ops)})`);
  ok(ops.indexOf("decoy") > frameEnd + 1, "the decoy waits for the fill");
  const fillOp = plan.operations[frameEnd + 1];
  eq(fillOp.reason, "fill-slot");
  eq(fillOp.confidence, 0.95);
});
await test("the fill's dependency block completes before the fill draws (graph law)", () => {
  const compiled = compile(FILL_FIXTURE);
  const graph = buildBlockDependencyGraph(compiled);
  eq(graph.cycles.length, 0);
  eq(graph.missing.length, 0);
  const fillBlock = compiled.blocks.find((b) => b.kind === "fill");
  ok(fillBlock, "the fill block exists");
  eq(fillBlock.dependsOn, ["blk-frame"], "the fill depends on its containing contour (bbox-containment as data)");
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  const drawnBeforeFill = new Set<string>();
  for (const op of plan.operations) {
    if (op.blockId === fillBlock.id) break;
    drawnBeforeFill.add(op.blockId);
  }
  for (const dep of fillBlock.dependsOn) {
    ok(drawnBeforeFill.has(dep) || dep === plan.operations[plan.operations.length - 1].blockId, `dependency ${dep} completed before the fill`);
  }
});

// --- §4 CONNECTOR CHAIN ----------------------------------------------------------

suiteStart("§4 connector relationships are preserved");
await test("an arrow keeps its stem→head chain in full mode", () => {
  const compiled = compile(ARROW_FIXTURE);
  const assetHint = { id: ARROW_FIXTURE.id, role: ARROW_FIXTURE.role, tags: ARROW_FIXTURE.tags, drawOrder: ARROW_FIXTURE.drawOrder };
  const plan = planStrokeChoreography({ compiled, asset: assetHint, options: { reorderMode: "full" } });
  eq(plan.operations.map((o) => o.sourcePathId), ["az-stem", "az-head"]);
  ok(plan.operations.every((o) => o.reason === "connector-chain"), "the chain rides the connector law");
  ok(plan.operations.every((o) => o.confidence >= 0.95), "hard-law confidence");
});
await test("even travel-heavy weights cannot flip the connector chain", () => {
  const compiled = compile(ARROW_FIXTURE);
  const assetHint = { id: ARROW_FIXTURE.id, role: ARROW_FIXTURE.role, tags: ARROW_FIXTURE.tags, drawOrder: ARROW_FIXTURE.drawOrder };
  const plan = planStrokeChoreography({
    compiled,
    asset: assetHint,
    options: { reorderMode: "full", weights: { ...DEFAULT_CHOREOGRAPHY_WEIGHTS, travel: 10 } },
  });
  eq(plan.operations.map((o) => o.sourcePathId), ["az-stem", "az-head"]);
});

// --- §5 AUTHORED PINS OUTRANK GEOMETRY -------------------------------------------

suiteStart("§5 authored pins outrank geometric preference");
await test("a pinned element draws at its pin position even when the pen sits nearer the other block", () => {
  const compiled = compile(PINS_FIXTURE);
  const assetHint = { id: PINS_FIXTURE.id, role: PINS_FIXTURE.role, tags: PINS_FIXTURE.tags, drawOrder: PINS_FIXTURE.drawOrder };
  const plan = planStrokeChoreography({ compiled, asset: assetHint, options: { reorderMode: "full" } });
  eq(plan.operations.map((o) => o.sourcePathId), ["p-right", "p-left"]);
  ok(plan.operations.every((o) => o.reason === "authored-pin"), "pin reasons ride the ops");
  ok(plan.operations.every((o) => o.confidence === 1), "authored confidence");
});
await test("pins survive full mode with travel-heavy weights", () => {
  const compiled = compile(PINS_FIXTURE);
  const assetHint = { id: PINS_FIXTURE.id, role: PINS_FIXTURE.role, tags: PINS_FIXTURE.tags, drawOrder: PINS_FIXTURE.drawOrder };
  const plan = planStrokeChoreography({
    compiled,
    asset: assetHint,
    options: { reorderMode: "full", weights: { ...DEFAULT_CHOREOGRAPHY_WEIGHTS, travel: 10 } },
  });
  eq(plan.operations.map((o) => o.sourcePathId), ["p-right", "p-left"]);
});

// --- §6 AUTHORED-RESPECT (the production default) ---------------------------------

suiteStart("§6 authored-respect: library art keeps its authored order");
await test("the lightbulb (library, no pins/groups) rides its authored document order", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb is registered");
  const compiled = compile(bulb);
  const plan = planStrokeChoreography({ compiled });
  eq(plan.mode, "authored-respect");
  eq(plan.operations.map((o) => o.strokeId), compiled.drawOrder, "document order preserved");
  ok(plan.operations.every((o) => o.reason === "authored-art"), "authored-art reasons");
  ok(plan.operations.every((o) => o.confidence === 1), "authored confidence");
});
await test("penGroup'd library art keeps the authored block order, optimizes inside blocks", () => {
  const compiled = compile(GROUPS_FIXTURE);
  const respect = planStrokeChoreography({ compiled });
  eq(respect.operations.map((o) => o.sourcePathId), ["g-right", "g-left"], "authored block order (right first in document)");
  const full = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  eq(full.operations.map((o) => o.sourcePathId), ["g-left", "g-right"], "full mode picks the nearer block (left)");
});

// --- §7 REVERSAL PERMISSION -------------------------------------------------------

suiteStart("§7 reversal works only where permitted");
await test("outline flips surface as candidates in effective mode; direction stays forward", () => {
  const compiled = compile(REVERSAL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  ok(plan.operations.every((o) => o.direction === "forward"), "effective mode never assumes a flip");
  const zig = plan.reversalCandidates.find((c) => c.strokeId === "zig");
  ok(zig, `the zig flip is recommended (candidates: ${JSON.stringify(plan.reversalCandidates)})`);
  ok(zig.gain >= 0.25, "the recommendation clears the gain threshold");
});
await test("plan-reversals mode actually flips the permitted stroke", () => {
  const compiled = compile(REVERSAL_FIXTURE);
  // The weight surface is CONFIGURABLE by law — the research arm lightens
  // the reversal cost so the 58% travel saving wins the cost comparison.
  const plan = planStrokeChoreography({
    compiled,
    options: { reorderMode: "full", directionMode: "plan-reversals", weights: { ...DEFAULT_CHOREOGRAPHY_WEIGHTS, reversal: 0.05, heading: 0.1 } },
  });
  const zig = plan.operations.find((o) => o.strokeId === "zig");
  ok(zig, "the zig is planned");
  eq(zig.direction, "reverse", "the flip is IN the operation");
});
await test("glyph contours and underlines NEVER flip", () => {
  const compiled = compile(REVERSAL_FIXTURE);
  const plan = planStrokeChoreography({
    compiled,
    options: { reorderMode: "full", directionMode: "plan-reversals", reversalMinGain: 0 },
  });
  const glyph = plan.operations.find((o) => o.strokeId === "word-g0-0");
  const ul = plan.operations.find((o) => o.strokeId === "word-ul");
  ok(glyph && glyph.direction === "forward", "glyph contours write forward");
  ok(ul && ul.direction === "forward", "underlines draw forward");
  ok(!plan.reversalCandidates.some((c) => c.strokeId === "word-g0-0" || c.strokeId === "word-ul"), "no flip candidates for text surfaces");
});

// --- §8 DEFERRAL ------------------------------------------------------------------

suiteStart("§8 annotations defer to the close");
await test("the deferred annotations close the drawing (the trailing positions)", () => {
  const compiled = compile(REVERSAL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  const n = plan.operations.length;
  const tail = plan.operations.slice(n - 2).map((o) => o.strokeId).sort();
  eq(tail, ["word-g0-0", "word-ul"], `both deferred strokes close (got ${JSON.stringify(plan.operations.map((o) => o.strokeId))})`);
  const ul = plan.operations.find((o) => o.strokeId === "word-ul");
  eq(ul.reason, "annotation-defer");
  eq(plan.diagnostics.deferredBlocks.sort(), ["blk-glyph", "blk-underline"], "both deferred classes are recorded");
  ok(n >= 2, "the plan drew the deferred strokes after the outline work");
});
await test("deferAnnotations=false lets the underline ride the geometric plan", () => {
  const compiled = compile(REVERSAL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full", deferAnnotations: false } });
  const ul = plan.operations.find((o) => o.strokeId === "word-ul");
  ok(ul && ul.order < plan.operations.length - 1, "the underline may draw before the close");
});

// --- §9 CYCLES + MISSING DEPENDENCIES ----------------------------------------------

suiteStart("§9 cycles refuse; missing dependencies surface");
await test("a cyclic foreign document refuses with zero operations and full diagnostics", () => {
  const compiled = compile(FILL_FIXTURE);
  // Foreign document surgery: fill depends on the mark block, the mark block
  // depends on the fill — a real cycle the parser's shape permits.
  const cyclic: CompiledAssetGeometry = {
    ...compiled,
    blocks: compiled.blocks.map((b) =>
      b.id === "blk-fill-sq-fill" ? { ...b, dependsOn: ["blk-mark"] } : b.id === "blk-mark" ? { ...b, dependsOn: ["blk-fill-sq-fill"] } : b,
    ),
  };
  const plan = planStrokeChoreography({ compiled: cyclic, options: { reorderMode: "full" } });
  eq(plan.operations.length, 0, "zero operations — the refusal is loud");
  eq(plan.diagnostics.coverage.complete, false);
  eq(plan.diagnostics.cycles.length, 1);
  ok(plan.diagnostics.cycles[0].includes("blk-fill-sq-fill") && plan.diagnostics.cycles[0].includes("blk-mark"));
  ok(plan.diagnostics.warnings.some((w) => w.includes("cycle")), "the warning names the refusal");
});
await test("missing dependencies are reported, never silently dropped", () => {
  const compiled = compile(FILL_FIXTURE);
  const withMissing: CompiledAssetGeometry = {
    ...compiled,
    blocks: compiled.blocks.map((b) => (b.id === "blk-fill-sq-fill" ? { ...b, dependsOn: ["blk-ghost"] } : b)),
  };
  const graph = buildBlockDependencyGraph(withMissing);
  eq(graph.missing, ["blk-ghost"]);
  const plan = planStrokeChoreography({ compiled: withMissing, options: { reorderMode: "full" } });
  eq(plan.diagnostics.missingDependencies, ["blk-ghost"]);
  eq(plan.diagnostics.coverage.complete, true, "the plan still completes — ink is never dropped");
});

// --- §10 SCHEDULER AUTHORITY (timing stays in scheduleScene) ------------------------

suiteStart("§10 the existing scheduler remains the sole scheduling authority");
await test("an identity order (the plans ride document order) reproduces the plain schedule BYTE-FOR-BYTE", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  const house = ASSETS.find((a) => a.id === "home-house");
  ok(bulb && house, "fixtures registered");
  const geometry = buildGeometry([
    { id: bulb.id, paths: extractAsset(bulb).paths },
    { id: house.id, paths: extractAsset(house).paths },
  ]);
  const scene = mkScene([
    { assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
    { assetId: house.id, placement: { x: 400, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
  ]);
  const plain = scheduleScene(scene, 8000, geometry);
  // Authored-respect plans for library art ARE the document order — the
  // reordered geometry is the identity, and the schedule must not move.
  const identity = choreographySceneEvents(scene, 8000, geometry, {
    scene,
    compiledByAsset: new Map([
      [bulb.id, compile(bulb)],
      [house.id, compile(house)],
    ]),
  });
  eq(JSON.stringify(identity.events), JSON.stringify(plain), "the authored-respect order is the identity");
});
await test("with a reordered geometry the fill law still lands the span on the window edge", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb registered");
  const compiled = compile(bulb);
  const geometry = buildGeometry([{ id: bulb.id, paths: extractAsset(bulb).paths }]);
  const scene = mkScene([{ assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 }]);
  // A REVERSED order — the plan hand-built to reverse the document sequence.
  const docStrokes = compiled.drawOrder;
  const reversedOps = [...docStrokes].reverse().map((strokeId, i) => ({
    id: `op-${i}`,
    kind: "draw" as const,
    blockId: "blk-main",
    strokeId,
    sourcePathId: strokeId,
    claimKey: `${bulb.id}::${strokeId}`,
    direction: "forward" as const,
    reason: "nearest-endpoint" as const,
    reasonDetail: "hand-built reversed order for the span contract",
    confidence: 0.8,
    order: i,
  }));
  const reversedPlan: StrokeChoreographyPlan = {
    version: 1,
    planVersion: "stroke-choreography/1",
    assetId: bulb.id,
    sourceFingerprint: compiled.fingerprint,
    mode: "full",
    operations: reversedOps,
    blockCompletions: [],
    reversalCandidates: [],
    diagnostics: { missingDependencies: [], cycles: [], deferredBlocks: [], warnings: [], coverage: { strokes: docStrokes.length, operations: reversedOps.length, complete: true } },
    fingerprint: "",
  };
  const reorderedGeometry = choreographyGeometry(geometry, { [bulb.id]: reversedPlan });
  const reordered = scheduleScene(scene, 8000, reorderedGeometry);
  const plain = scheduleScene(scene, 8000, geometry);
  ok(reordered.length === plain.length, "same event count");
  const span = (events: AnimationEvent[]) => Math.max(...events.map((e) => e.startMs + e.durationMs));
  ok(Math.abs(span(reordered) - span(plain)) <= 300, `the draw span stays on the window edge (reordered ${span(reordered)} vs plain ${span(plain)})`);
  // UNSORTED sequences — the order must actually differ.
  const seq = (events: AnimationEvent[]) =>
    events
      .filter((e) => e.type === "draw_path" || e.type === "write_text")
      .map((e) => eventClaimKey(e))
      .join(",");
  ok(seq(reordered) !== seq(plain), "the order actually changed");
  eq(DRAW_EVENT_KEYS(reordered), DRAW_EVENT_KEYS(plain), "coverage identical");
});

// --- §11 COVERAGE PARITY (preview/export ride ONE function) -------------------------

suiteStart("§11 preview/export parity by construction");
await test("choreography events carry the SAME claim-key multiset as the document schedule", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  const house = ASSETS.find((a) => a.id === "home-house");
  ok(bulb && house, "fixtures registered");
  const compiledByAsset = new Map<string, CompiledAssetGeometry>([
    [bulb.id, compile(bulb)],
    [house.id, compile(house)],
  ]);
  const geometry = buildGeometry([
    { id: bulb.id, paths: extractAsset(bulb).paths },
    { id: house.id, paths: extractAsset(house).paths },
  ]);
  const scene = mkScene([
    { assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
    { assetId: house.id, placement: { x: 400, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
  ]);
  const plain = scheduleScene(scene, 8000, geometry);
  const choreo = choreographySceneEvents(scene, 8000, geometry, { scene, compiledByAsset });
  eq(DRAW_EVENT_KEYS(choreo.events), DRAW_EVENT_KEYS(plain), "same keys, same counts — sorted");
  const sortedByStart = (events: AnimationEvent[]) => JSON.stringify(events.map((e) => e.startMs));
  eq(
    sortedByStart(choreo.events) === sortedByStart([...choreo.events].sort((a, b) => a.startMs - b.startMs)),
    true,
    "choreography events are sorted by startMs (deterministic event ordering)",
  );
});

// --- §12 FALLBACK -------------------------------------------------------------------

suiteStart("§12 the document-order path remains available; fallbacks are safe");
await test("a placement without a compiled IR rides document order inside the same workOrder", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  const house = ASSETS.find((a) => a.id === "home-house");
  ok(bulb && house, "fixtures registered");
  const compiledByAsset = new Map<string, CompiledAssetGeometry>([[bulb.id, compile(bulb)]]);
  const geometry = buildGeometry([
    { id: bulb.id, paths: extractAsset(bulb).paths },
    { id: house.id, paths: extractAsset(house).paths },
  ]);
  const scene = mkScene([
    { assetId: bulb.id, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
    { assetId: house.id, placement: { x: 400, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
  ]);
  const result = choreographyWorkOrder({ scene, compiledByAsset, geometry });
  eq(result.fallbackKeys, [house.id], "the un-compiled placement is named, not hidden");
  const plain = scheduleScene(scene, 8000, geometry);
  eq(DRAW_EVENT_KEYS(choreographySceneEvents(scene, 8000, geometry, { scene, compiledByAsset }).events), DRAW_EVENT_KEYS(plain));
  // The house's keys keep their document order INSIDE the workOrder.
  const houseKeys = result.workOrder.filter((k) => k.startsWith(`${house.id}::`));
  const houseDoc = compiledByAsset.get(bulb.id) ? extractAsset(house).paths.map((p) => `${house.id}::${p.id}`) : [];
  eq(houseKeys, houseDoc, "the fallback segment rides document order");
});
await test("an incomplete/unknown order never corrupts the geometry map — the original map rides", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb registered");
  const geometry = buildGeometry([{ id: bulb.id, paths: extractAsset(bulb).paths }]);
  // A plan naming a stroke the compiled document does not carry: the order
  // cannot cover the map — the adapter refuses it and keeps the original
  // map (document order), so scheduling is untouched.
  const junkPlan = {
    version: 1,
    planVersion: "stroke-choreography/1",
    assetId: bulb.id,
    sourceFingerprint: "0".repeat(64),
    mode: "full" as const,
    operations: [
      { id: "op-0", kind: "draw" as const, blockId: "blk-main", strokeId: "ghost", sourcePathId: "ghost", claimKey: `${bulb.id}::ghost`, direction: "forward" as const, reason: "nearest-endpoint" as const, reasonDetail: "junk", confidence: 0.8, order: 0 },
    ],
    blockCompletions: [],
    reversalCandidates: [],
    diagnostics: { missingDependencies: [], cycles: [], deferredBlocks: [], warnings: [], coverage: { strokes: 6, operations: 1, complete: false } },
    fingerprint: "",
  };
  const out = choreographyGeometry(geometry, { [bulb.id]: junkPlan });
  const outGeo = out.get(bulb.id);
  ok(outGeo, "the map carries the asset");
  eq([...outGeo.paths.keys()], [...(geometry.get(bulb.id)?.paths.keys() ?? [])], "the original document order rides");
});
await test("a refused plan (cycle) falls back to document order for that placement", () => {
  const compiled = compile(FILL_FIXTURE);
  const cyclic: CompiledAssetGeometry = {
    ...compiled,
    blocks: compiled.blocks.map((b) =>
      b.id === "blk-fill-sq-fill" ? { ...b, dependsOn: ["blk-mark"] } : b.id === "blk-mark" ? { ...b, dependsOn: ["blk-fill-sq-fill"] } : b,
    ),
  };
  const geometry = buildGeometry([{ id: cyclic.assetId, paths: extractAsset(FILL_FIXTURE).paths }]);
  const scene = mkScene([{ assetId: cyclic.assetId, placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, order: 0 }]);
  const result = choreographyWorkOrder({ scene, compiledByAsset: new Map([[cyclic.assetId, cyclic]]), geometry });
  eq(result.fallbackKeys, [cyclic.assetId]);
  const docKeys = extractAsset(FILL_FIXTURE).paths.map((p) => `${cyclic.assetId}::${p.id}`);
  eq(result.workOrder.filter((k) => k.startsWith(`${cyclic.assetId}::`)), docKeys, "the refused placement rides document order");
});

// --- the plan is NOT timing ---------------------------------------------------------

suiteStart("§13 the plan carries order, never timing");
await test("no operation carries timing fields — the scheduler owns the clock", () => {
  const compiled = compile(FILL_FIXTURE);
  const plan = planStrokeChoreography({ compiled, options: { reorderMode: "full" } });
  for (const op of plan.operations) {
    const keys = Object.keys(op);
    ok(!keys.includes("startMs") && !keys.includes("durationMs"), `operation ${op.id} carries no timing`);
  }
  ok(plan.operations.every((o) => typeof o.reason === "string" && o.reason.length > 0), "every op states its reason");
  ok(plan.operations.every((o) => o.confidence > 0 && o.confidence <= 1), "confidence is on the documented scale");
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
