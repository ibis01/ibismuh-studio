#!/usr/bin/env node
/**
 * WB-PRODUCTIZATION C3/C4 — the layout diagnostic battery: the pure
 * geometry lens (auditSceneLayout), the label seat planner
 * (chooseLabelSeat), the arrow router (routeArrowAround) and the bounded
 * recipe repair (repairRecipeLayout) — plus the C EXIT GATE: the
 * reference compound applied at all three aspects audits with no
 * critical warning (or names the honest remainder).
 *
 *   npm run test:whiteboard-layout
 *   node --import tsx scripts/test-whiteboard-layout.mts
 */

import assert from "node:assert/strict";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { applySceneRecipe } from "../src/lib/ibismuh/whiteboard/scene-recipes";
import {
  auditSceneLayout,
  DENSITY_COUNT_WARN,
  EMPTY_SPAN_MS,
  MOTION_OVERLAP_MIN_MS,
  overlapFraction,
  rectForPlacement,
  repairRecipeLayout,
  type LayoutWarning,
  type OccupiedRect,
} from "../src/lib/ibismuh/whiteboard/layout";
import {
  chooseLabelSeat,
  routeArrowAround,
  segmentCrossesRect,
} from "../src/lib/ibismuh/whiteboard/label-layout";

let pass = 0;
let fail = 0;
const fails: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    const msg = e instanceof Error ? e.message : String(e);
    fails.push(`${name}: ${msg.split("\n")[0].slice(0, 220)}`);
    console.log(`  ✗ ${name} — ${msg.split("\n")[0].slice(0, 220)}`);
  }
}

process.on("exit", () => {
  if (fail > 0) {
    console.error(`\nwhiteboard-layout: ${pass} passed, ${fail} failed`);
    for (const f of fails) console.error(`  · ${f}`);
  } else {
    console.log(`\nwhiteboard-layout: ${pass} passed, 0 failed`);
  }
});

const rect = (key: string, x0: number, y0: number, x1: number, y1: number): OccupiedRect => ({ key, x0, y0, x1, y1 });

// ---- the geometry primitives ------------------------------------------------

check("rectForPlacement opens the viewBox×scale box AT the placement (the compose law)", () => {
  const vb = new Map([["asset", { w: 100, h: 50 }]]);
  const r = rectForPlacement(vb, { assetId: "asset", placement: { x: 500, y: 400, scale: 2 } });
  assert.equal(r.key, "asset");
  // The renderer composes `translate(x y) rotate scale` over [0, viewBox]
  // content — the box OPENS at (x, y) and extends by viewBox×scale (the
  // 2026-12-07 review's P1-4 root-cause repair: the old center model put
  // the title card 155 units past a band the render never left).
  assert.equal(r.x0, 500);
  assert.equal(r.x1, 700);
  assert.equal(r.y0, 400);
  assert.equal(r.y1, 500);
});

check("overlapFraction: disjoint 0, containment 1, half-slab honest", () => {
  assert.equal(overlapFraction(rect("a", 0, 0, 10, 10), rect("b", 20, 20, 30, 30)), 0);
  assert.equal(overlapFraction(rect("a", 0, 0, 10, 10), rect("b", 2, 2, 8, 8)), 1);
  const half = overlapFraction(rect("a", 0, 0, 10, 10), rect("b", 5, 0, 15, 10));
  assert.ok(Math.abs(half - 0.5) < 1e-9, `half slab → ${half}`);
});

// ---- the audit lens ---------------------------------------------------------

const VB = new Map([
  ["ink", { w: 100, h: 100 }],
  ["small", { w: 40, h: 40 }],
]);

check("the readable-scale lens warns below the floor and criticals far below", () => {
  const scene = {
    placements: [
      { assetId: "ink", placement: { x: 960, y: 540, scale: 0.4 } },
      { assetId: "ink", placementId: "ink-b", placement: { x: 1500, y: 540, scale: 0.15 } },
    ],
  };
  const ws = auditSceneLayout(scene, {
    viewBoxByAsset: VB,
    canvas: { width: 1920, height: 1080 },
    aspect: "16:9",
  });
  const warn = ws.find((w) => w.kind === "below-readable-scale" && w.key === "ink");
  const crit = ws.find((w) => w.kind === "below-readable-scale" && w.key === "ink-b");
  assert.ok(warn && warn.severity === "warning", "0.4 warns");
  assert.ok(crit && crit.severity === "critical", "0.15 criticals");
  assert.equal(warn && warn.kind === "below-readable-scale" ? warn.requiredScale : 0, 0.45);
});

check("the camera-safe lens flags placements past the band (placement + group levels)", () => {
  const scene = {
    placements: [{ assetId: "ink", placement: { x: 1880, y: 540, scale: 1 } }],
    semanticGroups: { crew: { members: ["ink"] } },
  };
  const ws = auditSceneLayout(scene, {
    viewBoxByAsset: VB,
    canvas: { width: 1920, height: 1080 },
    aspect: "16:9",
    groupMembers: new Map([["crew", ["ink"]]]),
  });
  const placementLevel = ws.find((w) => w.kind === "outside-safe-camera" && w.key === "ink");
  const groupLevel = ws.find((w) => w.kind === "outside-safe-camera" && w.key === "crew");
  assert.ok(placementLevel && placementLevel.overflow > 0, "the placement-level warning fires");
  assert.ok(groupLevel && groupLevel.aspect === "16:9", "the group-level warning fires");
  assert.ok(placementLevel && placementLevel.severity === "critical" && groupLevel && groupLevel.severity === "critical", "125 units past the band criticals");
});

check("the collision lens flags overlapping group pairs by severity", () => {
  const scene = {
    placements: [
      { assetId: "ink", placementId: "a1", placement: { x: 500, y: 500, scale: 1 } },
      { assetId: "ink", placementId: "b1", placement: { x: 560, y: 500, scale: 1 } },
      { assetId: "ink", placementId: "c1", placement: { x: 1200, y: 500, scale: 1 } },
      { assetId: "ink", placementId: "d1", placement: { x: 1270, y: 500, scale: 1 } },
    ],
    semanticGroups: {
      alpha: { members: ["a1"] },
      bravo: { members: ["b1"] },
      charlie: { members: ["c1"] },
      delta: { members: ["d1"] },
    },
  };
  const ws = auditSceneLayout(scene, {
    viewBoxByAsset: VB,
    canvas: { width: 1920, height: 1080 },
    aspect: "16:9",
    groupMembers: new Map([
      ["alpha", ["a1"]],
      ["bravo", ["b1"]],
      ["charlie", ["c1"]],
      ["delta", ["d1"]],
    ]),
  });
  const heavy = ws.find((w) => w.kind === "label-collision" && ((w.groupId === "alpha" && w.withGroupId === "bravo") || (w.groupId === "bravo" && w.withGroupId === "alpha")));
  const light = ws.find((w) => w.kind === "label-collision" && ((w.groupId === "charlie" && w.withGroupId === "delta") || (w.groupId === "delta" && w.withGroupId === "charlie")));
  assert.ok(heavy && heavy.severity === "critical", "80% overlap criticals");
  assert.ok(light && light.severity === "warning", "30% overlap warns");
});

check("the audit is deterministic (two runs, identical warnings)", () => {
  const scene = {
    placements: [
      { assetId: "ink", placementId: "x1", placement: { x: 100, y: 100, scale: 0.3 } },
      { assetId: "ink", placementId: "x2", placement: { x: 1900, y: 1000, scale: 1 } },
    ],
    semanticGroups: { g: { members: ["x1", "x2"] } },
  };
  const opts = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9", groupMembers: new Map([["g", ["x1", "x2"]]]) };
  assert.deepEqual(JSON.stringify(auditSceneLayout(scene, opts)), JSON.stringify(auditSceneLayout(scene, opts)));
});

// ---- the label seat planner ---------------------------------------------------

check("chooseLabelSeat prefers right, then falls back in the fixed order", () => {
  const anchor = rect("anchor", 400, 400, 500, 500);
  const seat = chooseLabelSeat({ anchor, size: { w: 120, h: 40 }, occupied: [] });
  assert.ok(seat && seat.direction === "right", `first free seat is right (${seat?.direction})`);
  const blocker = rect("blocker", seat ? seat.rect.x0 - 10 : 0, 380, seat ? seat.rect.x1 + 10 : 0, 480);
  const seat2 = chooseLabelSeat({ anchor, size: { w: 120, h: 40 }, occupied: [blocker] });
  assert.ok(seat2 && seat2.direction === "below", `right blocked → below (${seat2?.direction})`);
});

check("chooseLabelSeat refuses honestly when every seat collides", () => {
  // anchor 500–600 both axes; seat hw 50 / hh 15; gap 12 — every seat box
  // is covered by a dedicated blocker (the geometry is worked out by hand
  // so the refusal is PROVEN, not assumed).
  const anchor = rect("anchor", 500, 500, 600, 600);
  const occupied = [
    rect("r", 615, 530, 705, 570), // right seat x 612–712, y 535–565
    rect("l", 345, 530, 435, 570), // left seat x 338–438
    rect("a", 505, 460, 595, 485), // above seat x 500–600, y 458–488
    rect("b", 505, 615, 595, 640), // below seat y 612–642
    rect("ar", 615, 460, 705, 485), // above-right
    rect("al", 345, 460, 435, 485), // above-left
    rect("br", 615, 615, 705, 640), // below-right
    rect("bl", 345, 615, 435, 640), // below-left
  ];
  const seat = chooseLabelSeat({ anchor, size: { w: 100, h: 30 }, occupied });
  assert.equal(seat, null, "every seat blocked → null (the honest refusal)");
});

check("chooseLabelSeat respects the canvas bounds", () => {
  const anchor = rect("anchor", 1850, 540, 1900, 590);
  const seat = chooseLabelSeat({
    anchor,
    size: { w: 200, h: 40 },
    occupied: [],
    canvas: { width: 1920, height: 1080 },
  });
  assert.ok(seat === null || seat.rect.x1 <= 1920, "the seat never runs past the canvas");
});

// ---- the arrow router ----------------------------------------------------------

check("routeArrowAround passes a clear route straight through", () => {
  const route = routeArrowAround({ x: 100, y: 500 }, { x: 800, y: 500 }, [rect("far", 100, 800, 400, 900)]);
  assert.equal(route.detoured, false);
  assert.equal(route.points.length, 2);
});

check("routeArrowAround detours around the obstacle and names it", () => {
  const obstacle = rect("wall", 400, 450, 500, 550);
  const route = routeArrowAround({ x: 100, y: 500 }, { x: 800, y: 500 }, [obstacle]);
  assert.equal(route.detoured, true);
  assert.equal(route.obstacleId, "wall");
  assert.ok(route.points.length >= 4, "the detour polyline has elbows");
  // the mid-band y is outside the obstacle
  const mid = route.points.find((p) => p.y !== 500);
  assert.ok(mid && (mid.y <= obstacle.y0 - 12 || mid.y >= obstacle.y1 + 12), "the band clears the obstacle");
});

check("segmentCrossesRect is exact at the edges", () => {
  const r = rect("r", 100, 100, 200, 200);
  assert.equal(segmentCrossesRect({ x: 0, y: 150 }, { x: 300, y: 150 }, r), true);
  assert.equal(segmentCrossesRect({ x: 0, y: 50 }, { x: 300, y: 50 }, r), false);
  assert.equal(segmentCrossesRect({ x: 150, y: 150 }, { x: 160, y: 160 }, r), true, "a segment fully inside crosses");
});

// ---- the C-contract lenses: empty spans, density, unrelated motion ----------

const ANIM = (type: string, startMs: number, durationMs: number, assetId = "ink", placementId?: string) =>
  ({ type, assetId, ...(placementId ? { placementId } : {}), startMs, durationMs });

check("the empty-span lens names a dead internal gap and never the trailing hold", () => {
  const scene = {
    placements: [{ assetId: "ink", placement: { x: 960, y: 540, scale: 1 } }],
    animations: [ANIM("draw_path", 400, 600), ANIM("draw_path", 5000, 800)],
    durationMs: 8000,
  };
  const ws = auditSceneLayout(scene, {
    viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9",
  });
  const spans = ws.filter((w) => w.kind === "empty-span") as Extract<LayoutWarning, { kind: "empty-span" }>[];
  assert.equal(spans.length, 1, `one internal gap (got ${JSON.stringify(spans)})`);
  assert.equal(spans[0].startMs, 1000);
  assert.equal(spans[0].endMs, 5000);
  // The trailing 3000ms is the readability hold — deliberately unflagged.
  assert.ok(!spans.some((w) => w.endMs >= 8000), "the trailing hold is not dead air");
  // A continuously-drawn scene stays quiet:
  const busy = auditSceneLayout(
    { placements: scene.placements, animations: [ANIM("draw_path", 400, 7400)], durationMs: 8000 },
    { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" }
  );
  assert.ok(!busy.some((w) => w.kind === "empty-span"), "a busy scene has no dead span");
  // Absent clock/events = the lens stays silent (additive-absent):
  const legacy = auditSceneLayout(
    { placements: scene.placements },
    { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" }
  );
  assert.ok(!legacy.some((w) => w.kind === "empty-span"));
});

check("the empty-span threshold rides EMPTY_SPAN_MS and a fully-empty board reports one span", () => {
  const base = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  const tiny = auditSceneLayout(
    { placements: [], animations: [ANIM("draw_path", 400, 600)], durationMs: 2200 },
    base
  );
  assert.ok(!tiny.some((w) => w.kind === "empty-span"), `a ${2200 - 1000}ms gap is below the ${EMPTY_SPAN_MS} threshold`);
  const blank = auditSceneLayout(
    { placements: [{ assetId: "ink", placement: { x: 960, y: 540, scale: 1 } }], animations: [], durationMs: 4000 },
    base
  );
  const blankSpans = blank.filter((w) => w.kind === "empty-span");
  assert.equal(blankSpans.length, 1, "a scene that never draws reports exactly one span");
});

check("the density lens warns on union coverage and counts, criticals far over", () => {
  const base = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  // A sparse board stays quiet:
  const sparse = auditSceneLayout(
    { placements: [{ assetId: "ink", placement: { x: 900, y: 400, scale: 1 } }] },
    base
  );
  assert.ok(!sparse.some((w) => w.kind === "excessive-density"), "a sparse board is not dense");
  // Coverage: nine 100×100 boxes tile a 300×300 block ≈ 4% — quiet. Many
  // large boxes across the canvas cross the warn bound:
  const many = auditSceneLayout(
    {
      placements: Array.from({ length: DENSITY_COUNT_WARN }, (_, i) => ({
        assetId: "ink",
        placementId: `ink-${i}`,
        placement: { x: (i % 6) * 320 + 20, y: Math.floor(i / 6) * 350 + 20, scale: 3 },
      })),
    },
    base
  );
  const dens = many.filter((w) => w.kind === "excessive-density") as Extract<LayoutWarning, { kind: "excessive-density" }>[];
  assert.equal(dens.length, 1, "one aggregate density warning");
  assert.ok(dens[0].placements >= DENSITY_COUNT_WARN, "the count rides the warning");
  // Count-only critical (small boxes, huge count):
  const countCrit = auditSceneLayout(
    {
      placements: Array.from({ length: 45 }, (_, i) => ({
        assetId: "ink",
        placementId: `pt-${i}`,
        placement: { x: (i % 9) * 200 + 10, y: Math.floor(i / 9) * 60 + 10, scale: 0.05 },
      })),
    },
    base
  );
  const cc = countCrit.filter((w) => w.kind === "excessive-density") as Extract<LayoutWarning, { kind: "excessive-density" }>[];
  assert.equal(cc.length, 1);
  assert.equal(cc[0].severity, "critical", "40+ placements critical");
});

check("the unrelated-motion lens flags cross-group overlaps and spares same-group choreography", () => {
  const base = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  const scene = {
    placements: [
      { assetId: "ink", placementId: "a", placement: { x: 400, y: 400, scale: 1 } },
      { assetId: "ink", placementId: "b", placement: { x: 1200, y: 700, scale: 1 } },
      { assetId: "ink", placementId: "c", placement: { x: 800, y: 200, scale: 1 } },
    ],
    animations: [
      ANIM("move_object", 1000, 800, "ink", "a"),
      ANIM("move_object", 1300, 800, "ink", "b"),
      ANIM("move_object", 2600, 400, "ink", "c"),
    ],
  };
  const unrelated = auditSceneLayout(scene, base);
  const hits = unrelated.filter((w) => w.kind === "unrelated-simultaneous-motion") as Extract<LayoutWarning, { kind: "unrelated-simultaneous-motion" }>[];
  assert.equal(hits.length, 1, `a+b overlap ${1300 + 800 - 1000}ms; c starts after both (got ${JSON.stringify(hits)})`);
  assert.equal(hits[0].keyA, "a");
  assert.equal(hits[0].keyB, "b");
  assert.ok(hits[0].overlapMs > MOTION_OVERLAP_MIN_MS);
  // The SAME pair inside one group is choreography — quiet:
  const grouped = auditSceneLayout(scene, { ...base, groupMembers: new Map([["g1", ["a", "b", "c"]]]) });
  assert.ok(!grouped.some((w) => w.kind === "unrelated-simultaneous-motion"), "one group = one argument");
  // Below the overlap floor: quiet.
  const nearMiss = auditSceneLayout(
    { ...scene, animations: [ANIM("move_object", 1000, 400, "ink", "a"), ANIM("move_object", 1400 + MOTION_OVERLAP_MIN_MS, 400, "ink", "b")] },
    base
  );
  assert.ok(!nearMiss.some((w) => w.kind === "unrelated-simultaneous-motion"), "sequential moves are not simultaneous");
});

// ---- the bounded repair ----------------------------------------------------------

check("repairRecipeLayout moves ONLY the authorized keys (explicit edits never move)", () => {
  const scene = {
    placements: [
      { assetId: "ink", placementId: "recipe-a", placement: { x: 1890, y: 540, scale: 1 } },
      { assetId: "ink", placementId: "user-b", placement: { x: 1890, y: 700, scale: 1 } },
    ],
  };
  const opts = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  const res = repairRecipeLayout(scene, ["recipe-a"], opts);
  assert.ok(res, "the repair runs");
  const movedA = res.scene.placements.find((p) => p.placementId === "recipe-a");
  const movedB = res.scene.placements.find((p) => p.placementId === "user-b");
  assert.ok(movedA && movedA.placement.x < 1890, "the recipe key moved toward center");
  assert.ok(movedB && movedB.placement.x === 1890, "the user's key NEVER moved");
});

check("the repair is deterministic and bounded", () => {
  const mkScene = () => ({
    placements: [
      { assetId: "ink", placementId: "r1", placement: { x: 1900, y: 60, scale: 1 } },
      { assetId: "ink", placementId: "r2", placement: { x: 40, y: 1020, scale: 1 } },
    ],
  });
  const opts = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  const a = repairRecipeLayout(mkScene(), ["r1", "r2"], opts);
  const b = repairRecipeLayout(mkScene(), ["r1", "r2"], opts);
  assert.deepEqual(JSON.stringify(a), JSON.stringify(b), "same inputs → same repair");
  assert.ok(a && a.movedKeys.length > 0);
});

// ---- the C EXIT GATE: the reference compound at three aspects --------------------

check("THE C EXIT GATE — transport-board audits clean (post-repair) at all three aspects", () => {
  const lib = loadLibrary([]);
  const vb = lib.libraryIndex.viewBoxByAsset;
  const aspects: Array<{ id: string; width: number; height: number }> = [
    { id: "16:9", width: 1920, height: 1080 },
    { id: "1:1", width: 1080, height: 1080 },
    { id: "9:16", width: 1080, height: 1920 },
  ];
  const report: string[] = [];
  for (const asp of aspects) {
    const empty = { id: "scene-x", narration: "probe", background: "#ffffff" as const, placements: [], animations: [], camera: [] };
    const res = applySceneRecipe(empty, "transport-board", { x: asp.width / 2, y: asp.height / 2, scale: 1 });
    assert.ok(res, `transport-board applies at ${asp.id}`);
    const groupMembers = new Map(Object.entries(res.scene.semanticGroups ?? {}).map(([gid, meta]) => [gid, meta.members]));
    const opts = { viewBoxByAsset: vb, canvas: { width: asp.width, height: asp.height }, aspect: asp.id, groupMembers };
    const before = auditSceneLayout(res.scene, opts);
    const criticalsBefore = before.filter((w) => w.severity === "critical");
    const repaired = repairRecipeLayout(res.scene, res.addedKeys, opts);
    const afterScene = repaired ? repaired.scene : res.scene;
    const after = auditSceneLayout(afterScene, opts);
    const criticalsAfter = after.filter((w) => w.severity === "critical");
    report.push(
      `${asp.id}: warnings ${before.length}→${after.length}, criticals ${criticalsBefore.length}→${criticalsAfter.length}, moved ${repaired?.movedKeys.length ?? 0}`
    );
    assert.equal(
      criticalsAfter.length,
      0,
      `${asp.id} carries ${criticalsAfter.length} criticals after repair: ${criticalsAfter.map((w) => `${w.kind}(${JSON.stringify("key" in w ? w.key : "")})`).join(", ")}`
    );
  }
  console.log("    " + report.join(" · "));
});

check("the scale warnings are REPORTED, never auto-repaired", () => {
  const scene = {
    placements: [{ assetId: "ink", placementId: "r1", placement: { x: 960, y: 540, scale: 0.2 } }],
  };
  const opts = { viewBoxByAsset: VB, canvas: { width: 1920, height: 1080 }, aspect: "16:9" };
  const res = repairRecipeLayout(scene, ["r1"], opts);
  assert.equal(res, null, "a scale-only warning refuses auto-repair (the honest stop)");
});

// ---- the compose-law lens gate: the recipe the phantom hid ------------------------
// The OLD center model never saw the process-lane recipe's clock cluster
// overlapping the process union by 50% (the half-box shift moved both rects
// the same wrong way); the compose-law repair surfaced it the day it landed.
// The recipe's clock seat moved below the union; this gate holds it there.

check("THE COMPOSE-LAW GATE — process-lane audits clean (post-repair) at all three aspects", () => {
  const lib = loadLibrary([]);
  const vb = lib.libraryIndex.viewBoxByAsset;
  const aspects: Array<{ id: string; width: number; height: number }> = [
    { id: "16:9", width: 1920, height: 1080 },
    { id: "1:1", width: 1080, height: 1080 },
    { id: "9:16", width: 1080, height: 1920 },
  ];
  for (const asp of aspects) {
    const empty = { id: "scene-x", narration: "probe", background: "#ffffff" as const, placements: [], animations: [], camera: [] };
    const res = applySceneRecipe(empty, "process-lane", { x: asp.width / 2, y: asp.height / 2, scale: 1 });
    assert.ok(res, `process-lane applies at ${asp.id}`);
    const groupMembers = new Map(Object.entries(res.scene.semanticGroups ?? {}).map(([gid, meta]) => [gid, meta.members]));
    const opts = { viewBoxByAsset: vb, canvas: { width: asp.width, height: asp.height }, aspect: asp.id, groupMembers };
    const repaired = repairRecipeLayout(res.scene, res.addedKeys, opts);
    const after = auditSceneLayout(repaired ? repaired.scene : res.scene, opts);
    const criticals = after.filter((w) => w.severity === "critical");
    assert.equal(
      criticals.length,
      0,
      `${asp.id} carries ${criticals.length} criticals after repair: ${criticals.map((w) => `${w.kind}(${JSON.stringify("key" in w ? w.key : "")})`).join(", ")}`
    );
  }
});

function summarize(ws: LayoutWarning[]): string {
  return ws.map((w) => w.kind).join(",");
}

void summarize;
