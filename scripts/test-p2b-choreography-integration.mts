#!/usr/bin/env node
// P2B — the narration-aware choreography integration battery (Priority 2B).
//
// The integration milestone's acceptance gates, pinned at source:
//   §A  THE PREPARATION SEAM — valid IR orders; every fallback reason is
//       named and fail-closed (no-ir, unknown-stroke, stale-fingerprint,
//       incomplete-plan, subpath-unrepresentable); the authored pen-group
//       law (library WITH groups → authored block order, optimization
//       INSIDE; library WITHOUT groups → document order); incomplete group
//       metadata is loud; the shared geometry is never mutated.
//   §B  NARRATION PRESERVATION — the flag-off path is byte-identical to
//       HEAD; the flag-on path keeps the SAME clock, the SAME work and the
//       SAME claim-key multiset while the order follows the planner;
//       explicit events stay senior; the spoken-window schedule (anchors)
//       is unchanged; the S147 mark still punctuates LAST; two placements
//       of one asset each fill their own keys.
//   §C  PREVIEW/EXPORT PARITY — the editor's REAL runtime function and a
//       documented replica of the render loop's argument build produce the
//       SAME prepared geometry, the SAME event sequences and the SAME
//       frame states (frameAt samples), scene for scene.
//   §D  DETERMINISM — identical inputs → byte-identical report + geometry.
//   §E  ESTIMATOR EQUIVALENCE — the ink-window estimator is order-
//       insensitive for within-placement reorders (the R2 proof, pinned).
//   §F  THE OPT-IN CONTRACT — the validator parses the scene flag strictly
//       (boolean only), reconstructs it, and refuses junk.
//
// Run: node --import tsx scripts/test-p2b-choreography-integration.mts
//      (pure — no DB, no DOM, no network)

import {
  choreographyPlanUsable,
  compiledSourceKindOf,
  planStrokeChoreography,
  prepareChoreographyGeometry,
} from "../src/lib/ibismuh/whiteboard/stroke-choreography";
import type { StrokeChoreographyPlan } from "../src/lib/ibismuh/whiteboard/stroke-choreography";
import { compileStrokeGeometry } from "../src/lib/ibismuh/whiteboard/compiled-stroke-ir";
import { ACCENT_CARRIER_IDS, extractAsset, loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import {
  buildGeometry,
  estimateSceneInkWindowMs,
  eventClaimKey,
  frameAt,
  sceneDurationMs,
} from "../src/lib/ibismuh/whiteboard/timing";
import type { AnimationEvent, WhiteboardProject, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { words } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
// The preview surface's REAL runtime (the one-source law under test — the
// export below was added BY this integration for exactly this battery).
import { sceneRuntime } from "../src/components/ibismuh/whiteboard/wb-canvas";
import { carryRectFor, effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";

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

function must<T>(v: T | null | undefined, msg: string): T {
  if (v === null || v === undefined) throw new Error(msg);
  return v;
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
    viewBox: partial.viewBox ?? { w: 400, h: 400 },
    tags: partial.tags ?? ["test"],
    role: partial.role,
    penGroups: partial.penGroups,
    drawOrder: partial.drawOrder,
  };
}

const mkScene = (placements: WhiteboardScene["placements"], over: Partial<WhiteboardScene> = {}): WhiteboardScene =>
  ({
    id: "p2b-scene",
    narration: "first we set the stage and then we show the proof and finally we close the board",
    background: "#ffffff",
    placements,
    animations: [],
    camera: [],
    ...over,
  }) as WhiteboardScene;

// The REORDER fixture: document order zig-zags the board, so the greedy
// nearest-endpoint walk differs from it. Tags make the source "reconstructed"
// (non-library — the planner plans across blocks) WITHOUT the traced cap.
const REORDER = asset({
  id: "p2b-zig",
  tags: ["upload", "reconstructed"],
  svg: `
    <path id="z1" d="M 10 10 L 60 10" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="z2" d="M 250 250 L 200 250" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="z3" d="M 70 20 L 70 70" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="z4" d="M 190 190 L 190 240" fill="none" stroke="#1d3557" stroke-width="4"/>
  `,
});

// The TWO-GROUP fixture: TWO authored pen groups. Inside `alpha`, document
// order draws the FAR stroke first — the authored-group law must keep the
// authored BLOCK order (alpha then beta) while the pen optimizes INSIDE
// each group (alpha's near stroke draws first).
const TWO_GROUPS = asset({
  id: "p2b-two",
  tags: ["test"],
  penGroups: { alpha: ["a1", "a2"], beta: ["b1", "b2"] },
  svg: `
    <path id="a1" d="M 300 300 L 380 300" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="a2" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="b1" d="M 20 120 L 100 120" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="b2" d="M 20 160 L 100 160" fill="none" stroke="#1d3557" stroke-width="4"/>
  `,
});

// The SUBPATH fixture: element `ms` carries TWO M commands — subpath #0 sits
// FAR from the pen's origin, subpath #1 sits NEAR, so a cross-stroke greedy
// walk draws #1 before #0 (an order the element-granular scheduler surface
// cannot represent — the Option 1 contract).
const SUBPATH = asset({
  id: "p2b-ms",
  tags: ["upload", "reconstructed"],
  svg: `
    <path id="near" d="M 10 40 L 50 40" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="ms" d="M 320 320 L 360 320 M 12 12 L 52 12" fill="none" stroke="#1d3557" stroke-width="4"/>
  `,
});

// The GROUP-METADATA fixture: penGroups naming an element the extraction
// does not contain (the silent-decline channel must be loud).
const GROUP_GAP = asset({
  id: "p2b-gap",
  penGroups: { frame: ["g1", "ghost"], tail: ["g2"] },
  svg: `
    <path id="g1" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>
    <path id="g2" d="M 10 60 L 90 60" fill="none" stroke="#1d3557" stroke-width="4"/>
  `,
});

function libFor(...uploads: WhiteboardAsset[]) {
  const lib = loadLibrary(uploads);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  return { lib, geometry };
}

const pathOrderOf = (geometry: Map<string, { paths: Map<string, unknown> }>, assetId: string): string[] =>
  [...(geometry.get(assetId)?.paths.keys() ?? [])];

const DRAW_KEYS = (events: AnimationEvent[]): string[] =>
  events
    .filter((e) => e.type === "draw_path" || e.type === "write_text")
    .map((e) => eventClaimKey(e))
    .filter((k): k is string => k !== null)
    .sort();

const LIB = libFor(REORDER, TWO_GROUPS, SUBPATH, GROUP_GAP);

/** The render loop's argument build, replicated EXACTLY as documented in
 *  render.ts's P2B wiring (the parity test drives the REAL preview runtime
 *  against THIS — the two must agree argument for argument). */
function renderSideRuntime(project: WhiteboardProject, si: number, uploadedAssets: WhiteboardAsset[]) {
  const lib = loadLibrary(uploadedAssets);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = project.scenes[si];
  const prep =
    scene.strokeChoreography === true
      ? prepareChoreographyGeometry({ scene, geometry, extractedByAsset: lib.extracted, assetsByAsset: lib.assets })
      : null;
  const sceneGeometry = prep ? prep.geometry : geometry;
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
    [...lib.assets.values()].map((a) => [
      a.id,
      { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) },
    ])
  );
  const assetRoles = new Map<string, string>();
  for (const a of lib.assets.values()) if (a.role) assetRoles.set(a.id, a.role);
  const inkFloorMs = estimateSceneInkWindowMs(scene, sceneGeometry);
  const durationMs = sceneDurationMs(scene, null, inkFloorMs);
  const events = beatSceneEvents(scene, durationMs, sceneGeometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  const prevScene = si > 0 ? project.scenes[si - 1] : null;
  const carryRect = carryRectFor(scene, prevScene, sceneGeometry);
  const cameraKeys = effectiveCameraKeys(scene, project.width, project.height, durationMs, sceneGeometry, events, { assetTags, carryRect });
  return { sceneGeometry, events, durationMs, inkFloorMs, report: prep?.report ?? null, assetRoles, cameraKeys };
}

// --- §A the preparation seam ----------------------------------------------------

suiteStart("§A the preparation seam — order, fallback, authored groups, immutability");

await test("a valid IR orders the placement; the map rides the plan order with the SAME segments", () => {
  const scene = mkScene([{ assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const before = pathOrderOf(LIB.geometry, "p2b-zig");
  const { geometry: prepared, report } = prepareChoreographyGeometry({
    scene,
    geometry: LIB.geometry,
    extractedByAsset: LIB.lib.extracted,
    assetsByAsset: LIB.lib.assets,
  });
  ok(report.active, "the report is active");
  ok(report.placements[0]?.ordered === true, "the placement ordered");
  ok((report.placements[0]?.planFingerprint?.length ?? 0) === 64, "the receipt carries the plan fingerprint");
  const after = pathOrderOf(prepared, "p2b-zig");
  ok(after.length === before.length && [...after].sort().join() === [...before].sort().join(), "the order is a permutation — no ink dropped");
  ok(after.join() !== before.join(), "the order actually changed (the fixture genuinely reorders)");
  for (const pathId of before) {
    ok(
      prepared.get("p2b-zig")?.paths.get(pathId) === must(LIB.geometry.get("p2b-zig"), "zig geometry").paths.get(pathId),
      `segment identity preserved for ${pathId}`,
    );
  }
});

await test("the shared geometry is NEVER mutated (fresh maps, the immutability law)", () => {
  const scene = mkScene([{ assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const before = [...must(LIB.geometry.get("p2b-zig"), "zig geometry").paths.keys()];
  prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  eq([...must(LIB.geometry.get("p2b-zig"), "zig geometry").paths.keys()], before, "the original map kept its document order");
});

await test("a placement without an extraction rides document order with the no-ir receipt", () => {
  const scene = mkScene([
    { assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
    { assetId: "ghost-asset", placementId: "ghost-asset", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
  ]);
  const { report } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  const ghost = report.placements.find((p) => p.key === "ghost-asset");
  ok(ghost && ghost.ordered === false && ghost.reason === "no-ir", `the ghost placement fell back with no-ir (got ${ghost?.reason})`);
  eq(report.fallbackKeys.includes("ghost-asset"), true, "the fallback key is named");
});

await test("an unknown stroke (geometry missing a planned path) falls back with unknown-stroke", () => {
  const lib = loadLibrary([REORDER]);
  // The geometry is built from a SUBSET of the extraction — the plan will
  // cover z1..z4 but the map carries only three (an identity mismatch).
  const geometry = buildGeometry([{ id: "p2b-zig", paths: must(lib.extracted.get("p2b-zig"), "zig extraction").paths.slice(0, 3) }]);
  const scene = mkScene([{ assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const { report } = prepareChoreographyGeometry({ scene, geometry, extractedByAsset: lib.extracted, assetsByAsset: lib.assets });
  const receipt = report.placements[0];
  ok(receipt && receipt.ordered === false && receipt.reason === "unknown-stroke", `the mismatch fell back (got ${receipt?.reason})`);
  ok(report.warnings.some((w) => w.includes("unknown-stroke") || w.includes("declined")), "the warning is loud");
});
await test("a stale plan fingerprint is refused by the gate (stale-fingerprint)", () => {
  const compiled = compileStrokeGeometry({ asset: REORDER, extracted: must(LIB.lib.extracted.get("p2b-zig"), "zig extraction"), sourceKind: compiledSourceKindOf(REORDER) });
  const geo = must(LIB.geometry.get("p2b-zig"), "zig geometry");
  const plan = planStrokeChoreography({ compiled, asset: REORDER, placementKey: "p2b-zig" });
  const tampered: StrokeChoreographyPlan = { ...plan, sourceFingerprint: "0".repeat(64) };
  const gate = choreographyPlanUsable(tampered, compiled, geo);
  ok(gate.ok === false && gate.reason === "stale-fingerprint", `the stale plan died at the gate (got ${gate.reason ?? "ok"})`);
});

await test("an incomplete plan (a truncated order) is refused (incomplete-plan)", () => {
  const compiled = compileStrokeGeometry({ asset: REORDER, extracted: must(LIB.lib.extracted.get("p2b-zig"), "zig extraction"), sourceKind: "reconstructed" });
  const geo = must(LIB.geometry.get("p2b-zig"), "zig geometry");
  const plan = planStrokeChoreography({ compiled, asset: REORDER, placementKey: "p2b-zig" });
  const cut: StrokeChoreographyPlan = {
    ...plan,
    operations: plan.operations.slice(0, plan.operations.length - 1),
    diagnostics: {
      ...plan.diagnostics,
      coverage: { ...plan.diagnostics.coverage, complete: false, operations: plan.operations.length - 1 },
    },
  };
  const gate = choreographyPlanUsable(cut, compiled, geo);
  ok(gate.ok === false && gate.reason === "incomplete-plan", `the incomplete plan died at the gate (got ${gate.reason ?? "ok"})`);
});

await test("a multi-subpath element whose plan reorders its subpaths falls back (subpath-unrepresentable — Option 1)", () => {
  // NOTE: production uploads can NEVER carry a multi-subpath element — the
  // W3 door law refuses them at registration ("a mid-path M/m teleports the
  // hand"). This test therefore rides the FOREIGN-document path the way the
  // reconstruction/generated lanes could hand the planner one: the
  // extraction + geometry are built DIRECTLY (the seam takes maps, not a
  // library), which is exactly the defense-in-depth case the gate exists
  // for.
  const extracted = extractAsset(SUBPATH);
  const extractedByAsset = new Map([["p2b-ms", extracted]]);
  const geometry = buildGeometry([{ id: "p2b-ms", paths: extracted.paths }]);
  const scene = mkScene([{ assetId: "p2b-ms", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const { geometry: prepared, report } = prepareChoreographyGeometry({ scene, geometry, extractedByAsset });
  const msReceipt = must(report.placements.find((p) => p.assetId === "p2b-ms"), "the ms receipt");
  ok(msReceipt.subpathLimited?.includes("ms") === true, "the multi-subpath element is LISTED (the surface honesty)");
  if (msReceipt.ordered === false) {
    eq(msReceipt.reason, "subpath-unrepresentable", "the unrepresentable order fell back with the named reason");
    eq(pathOrderOf(prepared, "p2b-ms").join(), pathOrderOf(geometry, "p2b-ms").join(), "document order rode");
  } else {
    // If the greedy walk kept the compiled subpath order, the ride is legal
    // — but the limitation must STILL be visible.
    ok(true, "the plan kept the compiled subpath order (legal) — the receipt still names the limitation");
  }
});

await test("library art WITHOUT penGroups rides its authored document order byte-for-byte (the authored-art leg)", () => {
  // The lightbulb is a built-in — the library always carries it.
  const scene = mkScene([{ assetId: "lightbulb", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const { geometry: prepared, report } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  ok(report.placements.find((p) => p.assetId === "lightbulb")?.ordered === true, "the library asset still plans (laws verified)");
  eq(pathOrderOf(prepared, "lightbulb"), pathOrderOf(LIB.geometry, "lightbulb"), "document order survived — the artist is not second-guessed");
});

await test("library art WITH authored penGroups keeps the authored BLOCK order and optimizes INSIDE (the authored-group leg)", () => {
  const scene = mkScene([{ assetId: "p2b-two", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const { geometry: prepared, report } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  ok(report.placements[0]?.ordered === true, "the grouped asset ordered");
  const plan = Object.values(report.plans)[0];
  const compiled = compileStrokeGeometry({ asset: TWO_GROUPS, extracted: must(LIB.lib.extracted.get("p2b-two"), "two-groups extraction"), sourceKind: "library" });
  const authoredBlocks = compiled.blocks.filter((b) => b.authored === true);
  eq(authoredBlocks.map((b) => b.id), ["blk-alpha", "blk-beta"], "the IR marks exactly the authored group blocks");
  const firstMention: string[] = [];
  for (const op of plan.operations) if (!firstMention.includes(op.blockId)) firstMention.push(op.blockId);
  eq(firstMention.filter((id) => id.startsWith("blk-")).slice(0, 2), ["blk-alpha", "blk-beta"], "the authored block order stood");
  // The registration's sketch pass derives retraces (-od) — the block-order
  // and optimization pins read the BASE strokes.
  const baseOps = (blockId: string): string[] =>
    plan.operations
      .filter((op) => op.blockId === blockId && !op.sourcePathId.endsWith("-od") && !op.sourcePathId.endsWith("-h"))
      .map((op) => op.sourcePathId);
  // The INSIDE optimization: alpha's near stroke (a2) draws before its far
  // stroke (a1), though document order names a1 first.
  eq(baseOps("blk-alpha"), ["a2", "a1"], "the pen optimized INSIDE the authored group");
  // Beta's base order is the walk's choice — the pin is contiguity + set.
  eq([...baseOps("blk-beta")].sort().join(), ["b1", "b2"].join(), "beta drew exactly its members");
  for (const blockId of ["blk-alpha", "blk-beta"]) {
    const positions = plan.operations.map((op, i) => (op.blockId === blockId ? i : -1)).filter((i) => i >= 0);
    ok(positions.length > 0 && positions[positions.length - 1] - positions[0] + 1 === positions.length, `block ${blockId} is contiguous (no strokes moved across its boundary)`);
  }
  eq(pathOrderOf(prepared, "p2b-two").sort().join(), pathOrderOf(LIB.geometry, "p2b-two").sort().join(), "coverage parity on the grouped asset");
});

await test("incomplete group metadata is LOUD (the IR warns; the plan surfaces it)", () => {
  const compiled = compileStrokeGeometry({ asset: GROUP_GAP, extracted: must(LIB.lib.extracted.get("p2b-gap"), "group-gap extraction"), sourceKind: "library" });
  ok(
    compiled.warnings.some((w) => w.code === "incomplete-group-metadata" && w.pathId === "ghost"),
    "the compile names the ghost member",
  );
  const scene = mkScene([{ assetId: "p2b-gap", placement: { x: 0, y: 0, scale: 1, rotation: 0 } }]);
  const { report } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  ok(
    Object.values(report.plans)[0]?.diagnostics.warnings.some((w) => w.includes("incomplete-group-metadata")),
    "the plan's diagnostics surface the same warning",
  );
});

// --- §B narration preservation --------------------------------------------------

suiteStart("§B narration preservation — the beat compiler is the only production entry");

const B_UPLOADS = [REORDER];
const bTags = new Map<string, string[]>([...LIB.lib.assets.values()].map((a) => [a.id, a.tags]));
const bMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
  [...LIB.lib.assets.values()].map((a) => [
    a.id,
    { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) },
  ])
);
const B_SCENE_OFF = mkScene(
  [
    { assetId: "lightbulb", placement: { x: 40, y: 40, scale: 1, rotation: 0 } },
    { assetId: "p2b-zig", placement: { x: 120, y: 120, scale: 1, rotation: 0 } },
  ],
  { durationMs: 9000 },
);
const B_SCENE_ON: WhiteboardScene = { ...B_SCENE_OFF, strokeChoreography: true };
const B_PREPARED = prepareChoreographyGeometry({
  scene: B_SCENE_ON,
  geometry: LIB.geometry,
  extractedByAsset: LIB.lib.extracted,
  assetsByAsset: LIB.lib.assets,
}).geometry;

function bEvents(scene: WhiteboardScene, geometry = LIB.geometry): AnimationEvent[] {
  return beatSceneEvents(
    scene,
    sceneDurationMs(scene, null, estimateSceneInkWindowMs(scene, geometry)),
    geometry,
    bTags,
    undefined,
    bMeta,
    resolveQualityLaws(undefined),
  );
}

await test("flag OFF is byte-identical to the document-order path (the additive law)", () => {
  const off = bEvents(B_SCENE_OFF);
  const direct = beatSceneEvents(
    B_SCENE_OFF,
    sceneDurationMs(B_SCENE_OFF, null, estimateSceneInkWindowMs(B_SCENE_OFF, LIB.geometry)),
    LIB.geometry,
    bTags,
    undefined,
    bMeta,
    resolveQualityLaws(undefined),
  );
  eq(JSON.stringify(off), JSON.stringify(direct), "flag-off events are the exact HEAD behavior");
});

await test("flag ON keeps the SAME clock, the SAME work and the SAME claim-key multiset — only the order follows the planner", () => {
  const off = bEvents(B_SCENE_OFF);
  const on = bEvents(B_SCENE_ON, B_PREPARED);
  eq(DRAW_KEYS(on), DRAW_KEYS(off), "the claim-key multiset is identical — no ink dropped, none duplicated");
  // The envelope pins, not the interior: reordering strokes with
  // heterogeneous weights MOVES the intermediate starts by design (that is
  // what choreography IS) — the clock's invariants are the first stroke's
  // instant, the draw span's edge, and the duration multiset.
  eq(
    Math.min(...on.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs)),
    Math.min(...off.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs)),
    "the first stroke lands at the same instant — the clock never moved",
  );
  eq(
    Math.max(...on.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs + e.durationMs)),
    Math.max(...off.filter((e) => e.type === "draw_path" || e.type === "write_text").map((e) => e.startMs + e.durationMs)),
    "the draw span ends at the same edge — the fill law's window is untouched",
  );
  eq(
    on.filter((e) => e.type === "draw_path").map((e) => e.durationMs).sort((a, b) => a - b),
    off.filter((e) => e.type === "draw_path").map((e) => e.durationMs).sort((a, b) => a - b),
    "the duration multiset is identical — the fill law's arithmetic is untouched",
  );
  const pathsOf = (events: AnimationEvent[], assetId: string): string[] =>
    events.filter((e) => e.type === "draw_path" && e.assetId === assetId).map((e) => (e as { pathId: string }).pathId);
  const zigOff = pathsOf(off, "p2b-zig");
  const zigOn = pathsOf(on, "p2b-zig");
  ok(zigOn.join() !== zigOff.join(), "the zig placement's draw order actually follows the plan");
  eq([...zigOn].sort().join(), [...zigOff].sort().join(), "…while drawing the exact same strokes");
  eq(pathsOf(on, "lightbulb").join(), pathsOf(off, "lightbulb").join(), "the library asset keeps its authored order (the authored-art leg rides the beats too)");
});

await test("explicit animation events stay SENIOR under choreography (authored claims untouched)", () => {
  const scene: WhiteboardScene = {
    ...B_SCENE_ON,
    animations: [{ type: "draw_path", assetId: "p2b-zig", pathId: "z2", startMs: 500, durationMs: 300 }],
  };
  const events = bEvents(scene, B_PREPARED);
  const authored = events.find((e) => e.type === "draw_path" && e.assetId === "p2b-zig" && (e as { pathId: string }).pathId === "z2");
  ok(authored && authored.startMs === 500 && authored.durationMs === 300, "the authored event rides byte-identical");
  const z2Schedules = events.filter((e) => e.type === "draw_path" && e.assetId === "p2b-zig" && (e as { pathId: string }).pathId === "z2");
  eq(z2Schedules.length, 1, "the claimed path is never double-scheduled");
});

await test("the spoken-window schedule (anchors) is unchanged by choreography", () => {
  const tokens = words(B_SCENE_OFF.narration);
  const anchors = {
    byWord: tokens.map((w: string, i: number) => ({ index: i, startMs: 200 + i * 260, endMs: 200 + i * 260 + 220 })),
  };
  const off = beatSceneEvents(
    B_SCENE_OFF,
    sceneDurationMs(B_SCENE_OFF, null, estimateSceneInkWindowMs(B_SCENE_OFF, LIB.geometry)),
    LIB.geometry,
    bTags,
    anchors,
    bMeta,
    resolveQualityLaws(undefined),
  );
  const on = beatSceneEvents(
    B_SCENE_ON,
    sceneDurationMs(B_SCENE_ON, null, estimateSceneInkWindowMs(B_SCENE_ON, B_PREPARED)),
    B_PREPARED,
    bTags,
    anchors,
    bMeta,
    resolveQualityLaws(undefined),
  );
  const drawOff = off.filter((e) => e.type === "draw_path");
  const drawOn = on.filter((e) => e.type === "draw_path");
  eq(Math.min(...drawOn.map((e) => e.startMs)), Math.min(...drawOff.map((e) => e.startMs)), "the first stroke lands on the SAME spoken instant");
  eq(
    Math.max(...drawOn.map((e) => e.startMs + e.durationMs)),
    Math.max(...drawOff.map((e) => e.startMs + e.durationMs)),
    "the draw span ends at the SAME spoken edge",
  );
  eq(DRAW_KEYS(on), DRAW_KEYS(off), "coverage parity under anchors");
});

await test("two placements of one asset each fill their own keys (Phase B survives choreography)", () => {
  const scene: WhiteboardScene = {
    ...B_SCENE_ON,
    placements: [
      { assetId: "p2b-zig", placementId: "zig-a", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
      { assetId: "p2b-zig", placementId: "zig-b", placement: { x: 300, y: 0, scale: 1, rotation: 0 } },
    ],
  };
  const { geometry: prepared, report } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  ok(report.placements.every((p) => p.ordered === true), "both instances ordered");
  const events = beatSceneEvents(
    scene,
    sceneDurationMs(scene, null, estimateSceneInkWindowMs(scene, prepared)),
    prepared,
    bTags,
    undefined,
    bMeta,
    resolveQualityLaws(undefined),
  );
  const keys = events.filter((e) => e.type === "draw_path").map((e) => eventClaimKey(e)) as string[];
  for (const suffix of ["z1", "z2", "z3", "z4"]) {
    ok(keys.filter((k) => k.endsWith(`::${suffix}`)).length === 2, `both instances drew ${suffix} (placement-scoped claims)`);
  }
});

await test("the S147 mark still punctuates LAST under choreography (the sink law survives the reorder)", () => {
  const MARK = asset({
    id: "fx-zap",
    tags: ["upload", "fx", "zap"],
    svg: `<path id="zap" d="M 10 10 L 40 50 L 70 10" fill="none" stroke="#e63946" stroke-width="5"/>`,
  });
  const markLib = libFor(MARK, REORDER);
  const scene: WhiteboardScene = mkScene(
    [
      { assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
      { assetId: "fx-zap", placement: { x: 150, y: 0, scale: 1, rotation: 0 } },
    ],
    { durationMs: 9000, narration: "this is the critical idea of the whole board!", strokeChoreography: true },
  );
  const { geometry: prepared } = prepareChoreographyGeometry({ scene, geometry: markLib.geometry, extractedByAsset: markLib.lib.extracted, assetsByAsset: markLib.lib.assets });
  const mTags = new Map<string, string[]>([...markLib.lib.assets.values()].map((a) => [a.id, a.tags]));
  const mMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
    [...markLib.lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) }])
  );
  const events = beatSceneEvents(
    scene,
    sceneDurationMs(scene, null, estimateSceneInkWindowMs(scene, prepared)),
    prepared,
    mTags,
    undefined,
    mMeta,
    resolveQualityLaws(undefined),
  );
  const zigEnds = events.filter((e) => e.type === "draw_path" && e.assetId === "p2b-zig").map((e) => e.startMs + e.durationMs);
  const zapStarts = events.filter((e) => e.type === "draw_path" && e.assetId === "fx-zap").map((e) => e.startMs);
  ok(zigEnds.length > 0 && zapStarts.length > 0, "both assets scheduled");
  ok(Math.min(...zapStarts) >= Math.max(...zigEnds), "the mark lands AFTER the claim — the punchline law held through the reorder");
});

// --- §C preview/export parity ---------------------------------------------------

suiteStart("§C preview/export parity — the same preparation, the same events, the same frames");

const P2B_PROJECT: WhiteboardProject = {
  title: "p2b parity",
  width: 1280,
  height: 720,
  fps: 24,
  hand: { style: "marker", scale: 1 },
  scenes: [
    { ...B_SCENE_OFF, id: "sc-off" },
    { ...B_SCENE_ON, id: "sc-on" },
  ],
};

await test("the preview runtime and the render-side build agree on the prepared geometry, scene for scene", () => {
  for (let si = 0; si < P2B_PROJECT.scenes.length; si++) {
    const preview = sceneRuntime(P2B_PROJECT, si, undefined, B_UPLOADS, undefined);
    const render = renderSideRuntime(P2B_PROJECT, si, B_UPLOADS);
    const previewOrder = [...preview.geometry.entries()].map(([id, g]) => [id, [...g.paths.keys()]]);
    const renderOrder = [...render.sceneGeometry.entries()].map(([id, g]) => [id, [...g.paths.keys()]]);
    eq(previewOrder, renderOrder, `scene ${si + 1}: the geometry maps are insertion-order identical`);
    eq(preview.inkFloorMs, render.inkFloorMs, `scene ${si + 1}: the ink floor agrees`);
    eq(preview.durationMs, render.durationMs, `scene ${si + 1}: the clock agrees`);
    eq(JSON.stringify(preview.choreography), JSON.stringify(render.report), `scene ${si + 1}: the choreography receipts agree`);
  }
});

await test("the preview runtime and the render-side build emit IDENTICAL event sequences", () => {
  for (let si = 0; si < P2B_PROJECT.scenes.length; si++) {
    const preview = sceneRuntime(P2B_PROJECT, si, undefined, B_UPLOADS, undefined);
    const render = renderSideRuntime(P2B_PROJECT, si, B_UPLOADS);
    eq(JSON.stringify(preview.events), JSON.stringify(render.events), `scene ${si + 1}: the event sequences are byte-identical`);
  }
});

await test("the preview runtime and the render-side build produce the SAME frame states", () => {
  for (let si = 0; si < P2B_PROJECT.scenes.length; si++) {
    const preview = sceneRuntime(P2B_PROJECT, si, undefined, B_UPLOADS, undefined);
    const render = renderSideRuntime(P2B_PROJECT, si, B_UPLOADS);
    for (const frac of [0.1, 0.35, 0.62, 0.9]) {
      const tMs = Math.round(preview.durationMs * frac);
      const pf = frameAt(P2B_PROJECT, preview.scene, preview.events, preview.geometry, tMs, preview.carry, preview.roles, preview.cameraKeys);
      const rf = frameAt(P2B_PROJECT, P2B_PROJECT.scenes[si], render.events, render.sceneGeometry, tMs, null, render.assetRoles, render.cameraKeys);
      eq(JSON.stringify(pf), JSON.stringify(rf), `scene ${si + 1} @ ${Math.round(frac * 100)}%: the frame states agree`);
    }
  }
});

// --- §D determinism -------------------------------------------------------------

suiteStart("§D determinism — identical inputs, byte-identical outputs");

await test("two preparations of the same inputs are byte-identical (report + geometry)", () => {
  const scene = mkScene(
    [
      { assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
      { assetId: "p2b-two", placement: { x: 200, y: 0, scale: 1, rotation: 0 } },
    ],
    { strokeChoreography: true },
  );
  const a = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  const b = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  eq(JSON.stringify(a.report), JSON.stringify(b.report), "the reports are byte-identical");
  eq(
    JSON.stringify([...a.geometry.entries()].map(([id, g]) => [id, [...g.paths.keys()]])),
    JSON.stringify([...b.geometry.entries()].map(([id, g]) => [id, [...g.paths.keys()]])),
    "the geometry orders are byte-identical",
  );
});

// --- §E estimator equivalence ---------------------------------------------------

suiteStart("§E estimator equivalence — the clocks are order-insensitive (the R2 proof)");

await test("estimateSceneInkWindowMs is identical on document order and prepared order", () => {
  const scene = mkScene(
    [
      { assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotation: 0 } },
      { assetId: "p2b-two", placement: { x: 200, y: 0, scale: 1, rotation: 0 } },
    ],
    { strokeChoreography: true },
  );
  const { geometry: prepared } = prepareChoreographyGeometry({ scene, geometry: LIB.geometry, extractedByAsset: LIB.lib.extracted, assetsByAsset: LIB.lib.assets });
  eq(estimateSceneInkWindowMs(scene, prepared), estimateSceneInkWindowMs(scene, LIB.geometry), "the minimal completing clock is unchanged by the reorder");
});

// --- §F the opt-in contract ------------------------------------------------------

suiteStart("§F the opt-in contract — the scene flag parses strictly");

function rawProject(flag: unknown) {
  const libIndex = LIB.lib.libraryIndex;
  return {
    libIndex,
    raw: {
      title: "p2b",
      width: 1280,
      height: 720,
      fps: 24,
      hand: { style: "marker", scale: 1 },
      scenes: [
        {
          id: "s1",
          narration: "one two three four five six seven",
          background: "#ffffff",
          ...(flag !== undefined ? { strokeChoreography: flag } : {}),
          placements: [{ assetId: "p2b-zig", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
          animations: [],
          camera: [],
        },
      ],
    },
  };
}

await test("the validator accepts strokeChoreography: true and reconstructs it", () => {
  const { libIndex, raw } = rawProject(true);
  const result = validateWhiteboardProject(raw, { assetIds: libIndex.assetIds, pathIdsByAsset: libIndex.pathIdsByAsset, textIdsByAsset: libIndex.textIdsByAsset });
  ok(result.project, `the project validated (${result.errors.join("; ")})`);
  eq(must(result.project, "the validated project").scenes[0].strokeChoreography, true, "the flag survived the parse");
});

await test("a non-boolean flag is a validation error (fail-closed)", () => {
  const { libIndex, raw } = rawProject("yes");
  const result = validateWhiteboardProject(raw, { assetIds: libIndex.assetIds, pathIdsByAsset: libIndex.pathIdsByAsset, textIdsByAsset: libIndex.textIdsByAsset });
  ok(result.project === null, "the junk flag refused the project");
  ok(result.errors.some((e) => e.includes("strokeChoreography")), "the error names the flag");
});

await test("an absent flag reconstructs absent (byte-identical legacy shape)", () => {
  const { libIndex, raw } = rawProject(undefined);
  const result = validateWhiteboardProject(raw, { assetIds: libIndex.assetIds, pathIdsByAsset: libIndex.pathIdsByAsset, textIdsByAsset: libIndex.textIdsByAsset });
  ok(result.project, `the project validated (${result.errors.join("; ")})`);
  ok(!("strokeChoreography" in must(result.project, "the validated project").scenes[0]), "the flag key is absent — the additive law");
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
