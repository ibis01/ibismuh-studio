#!/usr/bin/env node
// whiteboard path-authoring suite — the parity review's Phase 2 (the
// Doodly-class imported-art draw map: reorder / reverse / split / hide as
// pure graph ops over a PRISTINE fragment).
//
// THE SOURCE LAW: the store keeps the pristine sanitized fragment AND the
// editable stroke graph — the map is the creative data, never baked into
// the stored bytes. The effective fragment is DERIVED at every load
// through applyDrawMap (pure + deterministic). The laws the battery pins:
//
//   1. IDENTITY   — the initial map (document order, no edits) derives the
//                    pristine fragment BYTE FOR BYTE (preview ≡ load ≡
//                    export).
//   2. REORDER    — the derived fragment's document order IS the authored
//                    order (the pen draws the map's order).
//   3. REVERSE    — a reversed stroke materializes through reversePathD —
//                    same geometry, the other direction.
//   4. SPLIT      — one split materializes `<id>` + `<id>-b` at the exact
//                    command boundary; both parts are single-M (the W3 law
//                    survives) and re-register through loadLibrary.
//   5. THE CLOSED-STROKE LAW — a split tail's Z becomes an EXPLICIT line
//                    back to the subpath start (no degenerate retrace).
//   6. THE COVER LAW — strokes ∪ hidden === the fragment's path ids
//                    exactly; a ghost reference or a missed path refuses
//                    by name; split bounds outside a path's command range
//                    refuse; one split per stroke.
//   7. HIDE       — hidden strokes leave the derived fragment (and the
//                    drawable index); restore brings them back.
//   8. MERGE      — refused BY DESIGN (the W3 one-stroke law): the module
//                    exports no merge op — a merged d would carry two
//                    subpaths and the asset would stop registering.
//   9. PURE       — same inputs → the same derived fragment byte for byte;
//                    the input map is never mutated.
//
// Run: npm run test:whiteboard-path-authoring   (pure — no DB, no DOM; CI step)

import assert from "node:assert";

import {
  applyDrawMap,
  commandCountsFor,
  drawMapFromPaths,
  drawMapPathIds,
  hideStroke,
  reorderStroke,
  restoreStroke,
  reverseStroke,
  splitStroke,
  unsplitStroke,
  validateDrawMap,
  type WhiteboardDrawMap,
} from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map";
import { reversePathD, parsePathData } from "../src/lib/ibismuh/whiteboard/svg";
import { loadLibrary, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import type { WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import * as drawMapModule from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    failures.push(name);
    console.log(`  ✗ ${name}`);
    console.log(String(err instanceof Error ? err.message : err).split("\n").slice(0, 6).map((l) => `      ${l}`).join("\n"));
  }
}

/** A synthetic pristine fragment: three paths exercising the grammar
 *  (closed M/L/Z, absolute C, relative H/V) — small enough to judge by
 *  eye, rich enough to trip every law. */
const PRISTINE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="p1" d="M 10 10 L 50 10 L 50 50 Z"/><path id="p2" d="M 20 20 C 30 30 40 40 60 60"/><path id="p3" d="M 30 30 H 80 V 80"/></svg>`;

const PATH_IDS = drawMapPathIds(PRISTINE);
const COUNTS = commandCountsFor(PRISTINE);
const ASSET_ID = "up-diagram";

function pathTagsOf(svg: string): { id: string; d: string }[] {
  const tags: { id: string; d: string }[] = [];
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    const tag = m[0];
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    const d = /\sd="([^"]+)"/.exec(tag)?.[1];
    if (id && d) tags.push({ id, d });
  }
  return tags;
}

console.log("\n== 1. THE IDENTITY LAW ==");
check("the initial map derives the pristine fragment byte for byte", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  assert.deepEqual(applyDrawMap(PRISTINE, initial), PRISTINE, "preview ≡ load ≡ export");
});
check("commandCountsFor reads the entry counts the split bounds need", () => {
  // p1: M L L Z = 4 entries; p2: M C = 2; p3: M H V = 3.
  assert.deepEqual([...COUNTS.entries()].sort(), [["p1", 4], ["p2", 2], ["p3", 3]]);
});

console.log("\n== 2. THE REORDER + REVERSE LAWS ==");
check("the derived fragment's document order IS the authored order", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const reordered = reorderStroke(initial, "p3", 0);
  assert.ok(reordered);
  const derived = applyDrawMap(PRISTINE, reordered);
  assert.ok(derived);
  const tags = pathTagsOf(derived);
  assert.deepEqual(tags.map((t) => t.id), ["p3", "p1", "p2"], "the pen draws p3 first");
});
check("a reversed stroke materializes through reversePathD (same geometry)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const reversed = reverseStroke(initial, "p2");
  assert.ok(reversed);
  const derived = applyDrawMap(PRISTINE, reversed);
  assert.ok(derived);
  const tags = pathTagsOf(derived);
  const p2 = tags.find((t) => t.id === "p2");
  assert.ok(p2);
  const pristineP2 = pathTagsOf(PRISTINE).find((t) => t.id === "p2");
  assert.ok(pristineP2, "the pristine fragment carries p2");
  const pristineD = pristineP2.d;
  assert.equal(p2.d, reversePathD(pristineD), "the stroke draws from its END point");
  // The geometry is the same curve — the derived d parses to the same
  // endpoint chain reversed.
  const fwd = parsePathData(pristineD);
  const back = parsePathData(p2.d);
  assert.equal(fwd.length, back.length);
  assert.deepEqual(fwd[fwd.length - 1].args.slice(-2), back[0].args, "the start is the old end");
});

console.log("\n== 3. THE SPLIT LAWS ==");
check("one split materializes <id> + <id>-b at the exact command boundary", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const split = splitStroke(initial, "p1", 2, COUNTS);
  assert.ok(split);
  const derived = applyDrawMap(PRISTINE, split);
  assert.ok(derived);
  const tags = pathTagsOf(derived);
  assert.deepEqual(tags.map((t) => t.id), ["p1", "p1-b", "p2", "p3"]);
  // partA = commands [0, 2) = "M 10 10 L 50 10"; partB starts AT the
  // boundary point (50, 10).
  assert.equal(tags[0].d.trim(), "M 10 10 L 50 10");
  assert.equal(tags[1].d.trim().startsWith("M 50 10"), true, `partB starts at the boundary: ${tags[1].d}`);
});
check("the closed-stroke split law: the tail's Z becomes an EXPLICIT line", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const split = splitStroke(initial, "p1", 2, COUNTS);
  assert.ok(split);
  const derived = applyDrawMap(PRISTINE, split);
  assert.ok(derived);
  const partB = pathTagsOf(derived).find((t) => t.id === "p1-b");
  assert.ok(partB);
  assert.equal(partB.d.includes("Z"), false, "no degenerate retrace (a Z in the tail would close to the PART's start)");
  // p1 closes to its subpath start (10, 10) — the explicit line survives.
  assert.equal(partB.d.trim(), "M 50 10 L 50 50 L 10 10");
});
check("split bounds refuse outside a path's command range (fail-closed)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  assert.equal(splitStroke(initial, "p1", 0, COUNTS), null, "0 is not a split (the head would be empty)");
  assert.equal(splitStroke(initial, "p1", 4, COUNTS), null, ">= the entry count refuses");
  assert.equal(splitStroke(initial, "p1", 1.5, COUNTS), null, "non-integer refuses");
  assert.equal(splitStroke(initial, "p2", 2, COUNTS), null, "p2 has 2 entries — the tail would be empty");
  assert.equal(splitStroke(initial, "ghost", 1, COUNTS), null, "a ghost id refuses");
});
check("one split per stroke (splitting a part is a fresh decision on the pristine ids)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const once = splitStroke(initial, "p1", 2, COUNTS);
  assert.ok(once);
  assert.equal(splitStroke(once, "p1", 3, COUNTS), null, "an already-split stroke refuses");
  const cleared = unsplitStroke(once, "p1");
  assert.ok(cleared);
  assert.deepEqual(applyDrawMap(PRISTINE, cleared), PRISTINE, "unsplit returns the pristine identity");
});

console.log("\n== 4. THE HIDE LAWS ==");
check("a hidden stroke leaves the derived fragment (and comes back)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const hidden = hideStroke(initial, "p2");
  assert.ok(hidden);
  const derived = applyDrawMap(PRISTINE, hidden);
  assert.ok(derived);
  assert.deepEqual(pathTagsOf(derived).map((t) => t.id), ["p1", "p3"], "p2 is authored away");
  const restored = restoreStroke(hidden, "p2");
  assert.ok(restored);
  const back = applyDrawMap(PRISTINE, restored);
  assert.ok(back);
  // Restore APPENDS LAST in draw order (the module's law) — the id set and
  // every stroke's geometry return byte-identical, the order may not.
  const pristineTags = pathTagsOf(PRISTINE);
  const backTags = pathTagsOf(back);
  assert.deepEqual([...backTags].sort((x, y) => x.id.localeCompare(y.id)), [...pristineTags].sort((x, y) => x.id.localeCompare(y.id)), "the hidden art returns whole");
});
check("the LAST drawable stroke stays (an asset with nothing to draw is not an asset)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const two = hideStroke(initial, "p1");
  assert.ok(two);
  const one = hideStroke(two, "p2");
  assert.ok(one);
  assert.equal(hideStroke(one, "p3"), null, "the last stroke refuses to hide");
});

console.log("\n== 5. THE COVER LAW ==");
check("a map that misses paths or names ghosts refuses by name", () => {
  const missing: unknown = {
    version: 1,
    assetId: ASSET_ID,
    strokes: [{ id: "p1", order: 0 }],
    hidden: [],
  };
  const v1 = validateDrawMap(missing, ASSET_ID, PATH_IDS, COUNTS);
  assert.ok("errors" in v1 && v1.errors.some((e) => e.includes("p2") || e.includes("p3") || e.includes("misses")), `named refusal: ${"errors" in v1 ? v1.errors[0] : "?"}`);
  const ghost: unknown = {
    version: 1,
    assetId: ASSET_ID,
    strokes: [{ id: "p1", order: 0 }, { id: "p2", order: 1 }, { id: "p3", order: 2 }, { id: "ghost", order: 3 }],
    hidden: [],
  };
  const v2 = validateDrawMap(ghost, ASSET_ID, PATH_IDS, COUNTS);
  assert.ok("errors" in v2 && v2.errors.some((e) => e.includes("ghost")));
  const wrongAsset: unknown = { version: 1, assetId: "other", strokes: [], hidden: [] };
  const v3 = validateDrawMap(wrongAsset, ASSET_ID, PATH_IDS, COUNTS);
  assert.ok("errors" in v3 && v3.errors.some((e) => e.includes("asset")));
  const junkVersion: unknown = { version: 2, assetId: ASSET_ID, strokes: [], hidden: [] };
  const v4 = validateDrawMap(junkVersion, ASSET_ID, PATH_IDS, COUNTS);
  assert.ok("errors" in v4 && v4.errors.some((e) => e.includes("version")));
});
check("a validated map's order permutation law holds (no gaps, no duplicates)", () => {
  const badOrder: unknown = {
    version: 1,
    assetId: ASSET_ID,
    strokes: [{ id: "p1", order: 0 }, { id: "p2", order: 2 }, { id: "p3", order: 2 }],
    hidden: [],
  };
  const v = validateDrawMap(badOrder, ASSET_ID, PATH_IDS, COUNTS);
  assert.ok("errors" in v && v.errors.some((e) => e.includes("permutation")));
});

console.log("\n== 6. THE REGISTRATION + SCHEDULE LAWS ==");
check("the derived fragment re-registers through loadLibrary (the -b path rides)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const split = splitStroke(initial, "p1", 2, COUNTS);
  assert.ok(split);
  const derived = applyDrawMap(PRISTINE, split);
  assert.ok(derived);
  const asset: WhiteboardAsset = { id: ASSET_ID, viewBox: { w: 100, h: 100 }, tags: ["upload"], svg: derived };
  const lib = loadLibrary([asset]);
  assert.deepEqual(lib.warnings, [], "the derived fragment passes the W3 gates (both parts single-M)");
  const paths = lib.libraryIndex.pathIdsByAsset.get(ASSET_ID);
  assert.ok(paths);
  for (const id of ["p1", "p1-b", "p2", "p3"]) {
    assert.ok(paths.has(id), `${id} registers`);
  }
});
check("the schedule rides the AUTHORED order (the pen draws the map's order)", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const reordered = reorderStroke(initial, "p2", 0);
  assert.ok(reordered);
  const derived = applyDrawMap(PRISTINE, reordered);
  assert.ok(derived);
  const asset: WhiteboardAsset = { id: ASSET_ID, viewBox: { w: 100, h: 100 }, tags: ["upload"], svg: derived };
  const lib = loadLibrary([asset]);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene: WhiteboardScene = {
    id: "scene-1",
    narration: "The diagram draws in the authored order.",
    background: "#ffffff",
    placements: [{ assetId: ASSET_ID, placement: { x: 500, y: 400, scale: 2, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const schedule = scheduleScene(scene, 4000, geometry);
  // The fill law's -od outline pass rides beside the main strokes — the
  // assertion judges the MAIN strokes' order only.
  const drawOrder = schedule
    .filter((e) => e.type === "draw_path")
    .map((e) => (e.type === "draw_path" ? e.pathId : ""))
    .filter((id) => !id.endsWith("-od"));
  assert.deepEqual(drawOrder, ["p2", "p1", "p3"], "the authored order IS the draw order");
});

console.log("\n== 7. THE MERGE REFUSAL + PURITY ==");
check("merge is refused BY DESIGN (the W3 one-stroke law — no merge op exists)", () => {
  const exports = Object.keys(drawMapModule);
  assert.equal(exports.some((k) => k.toLowerCase().includes("merge")), false, `no merge op among: ${exports.join(", ")}`);
});
check("applyDrawMap is deterministic and never mutates its input map", () => {
  const initial = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  const edited = splitStroke(reorderStroke(reverseStroke(initial, "p2"), "p3", 0), "p1", 2, COUNTS);
  assert.ok(edited);
  const frozen = JSON.stringify(edited);
  const a = applyDrawMap(PRISTINE, edited);
  const b = applyDrawMap(PRISTINE, edited);
  assert.equal(a, b, "same inputs → the same fragment");
  assert.equal(JSON.stringify(edited), frozen, "the input map is untouched");
});
check("a map whose fragment gained paths (re-upload) degrades honestly (null)", () => {
  const grown = PRISTINE.replace("</svg>", '<path id="p4" d="M 40 40 L 90 90"/></svg>');
  const staleMap: WhiteboardDrawMap = drawMapFromPaths(ASSET_ID, [...PATH_IDS].map((id) => ({ id })));
  assert.equal(applyDrawMap(grown, staleMap), null, "the cover law refuses the drifted fragment (the load degrades to pristine + a warning)");
});

console.log(`\nwhiteboard-path-authoring: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
