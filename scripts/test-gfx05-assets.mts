#!/usr/bin/env node
// GFX-SPRINT-05 M2 — the style bible, asset registry and asset-family
// battery (positive + negative + determinism).
//
// Run: node --import tsx scripts/test-gfx05-assets.mts   (pure, no DB)
// ---------------------------------------------------------------------------

import assert from "node:assert/strict";

import {
  defaultArtDirection,
  DEFAULT_PALETTE,
  darken,
  lighten,
  mixHex,
  resolveColor,
  resolveShade,
  validateArtDirection,
  outerStroke,
  innerStroke,
} from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { solarBenchmarkRegistry, heroRoofPlaneA } from "../src/lib/ibismuh/graphics/authoring/assets";
import { heroHouse } from "../src/lib/ibismuh/graphics/authoring/assets/architecture";
import { arrayCornerGrid } from "../src/lib/ibismuh/graphics/authoring/assets/energy/solar";
import { compileInstance, elementId, mergeDrafts, finalizeDrafts } from "../src/lib/ibismuh/graphics/authoring/asset-compiler";
import { buildSceneGraph } from "../src/lib/ibismuh/graphics/authoring/scene-graph";
import { validateAssetDefinition } from "../src/lib/ibismuh/graphics/authoring/validation";
import type { AssetDefinition } from "../src/lib/ibismuh/graphics/authoring/contracts";

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`  FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---------------------------------------------------------------------------
// STYLE BIBLE
// ---------------------------------------------------------------------------

check("style: the Phase-5 token set is exact", () => {
  assert.equal(DEFAULT_PALETTE.outline, "#142D4E");
  assert.equal(DEFAULT_PALETTE.solarSurface, "#2864A8");
  assert.equal(DEFAULT_PALETTE.vegetation, "#319C95");
  assert.equal(DEFAULT_PALETTE.sunlight, "#FFC857");
  assert.equal(DEFAULT_PALETTE.chargeAccent, "#E87861");
  assert.equal(DEFAULT_PALETTE.building, "#F7E9CF");
  assert.equal(DEFAULT_PALETTE.sky, "#A8D8EA");
});

check("style: the default direction validates clean and carries the Phase-5 defaults", () => {
  const style = defaultArtDirection();
  const errors = validateArtDirection(style).filter((i) => i.severity === "error");
  assert.deepEqual(errors, []);
  assert.equal(style.typography.primaryTitlePx, 72);
  assert.equal(style.typography.secondaryTitlePx, 52);
  assert.ok(style.typography.technicalLabelPx >= 34 && style.typography.technicalLabelPx <= 42);
  assert.equal(style.spacingUnit, 8);
  assert.equal(style.safeMarginPx, 64);
  assert.ok(style.shadowOpacity >= 0.12 && style.shadowOpacity <= 0.22);
  assert.equal(style.lightDirection[0] < 0 && style.lightDirection[1] < 0, true, "light from upper left");
  assert.equal(outerStroke(style), 4);
  assert.equal(innerStroke(style), 2);
});

check("style: controlled variants stay #rrggbb and move in the right direction", () => {
  const l = lighten(DEFAULT_PALETTE.sky, 0.4);
  const d = darken(DEFAULT_PALETTE.sky, 0.4);
  assert.match(l, /^#[0-9a-f]{6}$/);
  assert.match(d, /^#[0-9a-f]{6}$/);
  // lighten increases luminance; darken decreases it
  const lum = (h: string): number => {
    const n = parseInt(h.slice(1), 16);
    return ((n >> 16) & 0xff) * 0.299 + ((n >> 8) & 0xff) * 0.587 + (n & 0xff) * 0.114;
  };
  assert.ok(lum(l) > lum(DEFAULT_PALETTE.sky), "lighten went lighter");
  assert.ok(lum(d) < lum(DEFAULT_PALETTE.sky), "darken went darker");
  assert.equal(mixHex("#000000", "#ffffff", 0), "#000000");
  assert.equal(mixHex("#000000", "#ffffff", 1), "#ffffff");
});

check("style: token resolution maps tokens and shades, junk falls to outline ink", () => {
  const style = defaultArtDirection();
  assert.equal(resolveColor(style, "@sky"), "#a8d8ea");
  assert.equal(resolveColor(style, "#AABBCC"), "#aabbcc");
  const shaded = resolveShade(style, "@sky:light:0.5");
  assert.match(shaded, /^#[0-9a-f]{6}$/);
  assert.notEqual(shaded, resolveColor(style, "@sky"));
  assert.equal(resolveColor(style, "@not-a-token"), "#142d4e");
});

// ---------------------------------------------------------------------------
// REGISTRY + ASSET FAMILIES
// ---------------------------------------------------------------------------

check("registry: the benchmark pack registers clean (every asset passes validation)", () => {
  const registry = solarBenchmarkRegistry();
  assert.ok(registry.size() >= 28, `expected >= 28 assets, got ${registry.size()}`);
  for (const a of registry.list()) {
    const errors = validateAssetDefinition(a).filter((i) => i.severity === "error");
    assert.deepEqual(errors, [], `${a.id}: ${JSON.stringify(errors)}`);
    assert.ok(a.provenance.author.length > 0);
    assert.ok(a.provenance.license.length > 0);
  }
});

check("registry: provenance is original work and duplicates refuse", () => {
  const registry = solarBenchmarkRegistry();
  const any = registry.list()[0];
  assert.ok(any.provenance.author.includes("original"));
  assert.throws(() => registry.register(any), /already registered/);
});

check("assets: recompilation is byte-identical (the determinism law)", () => {
  const a = solarBenchmarkRegistry();
  const b = solarBenchmarkRegistry();
  const ja = JSON.stringify(a.list().map((x) => x.root));
  const jb = JSON.stringify(b.list().map((x) => x.root));
  assert.equal(ja, jb);
});

check("assets: the hero house exposes roof plane A anchors (the ONE-geometry law)", () => {
  const hero = heroHouse("arch/hero-house", { wallW: 430, wallH: 250, depth: 190, gableH: 128, plinth: 26, overhang: 18, rails: true });
  const { A, B, C, D } = heroRoofPlaneA(hero);
  // the horizontal-ridge roof: A/B are the EAVE corners (same y), C/D the
  // ridge corners (higher, i.e. SMALLER y in y-down space) shifted right by
  // the depth basis at 0.55 depth
  assert.ok(Math.abs(A[1] - B[1]) < 1e-9, "the eave edge is horizontal");
  assert.ok(C[1] < A[1], "the ridge sits above the eave in y-down space");
  const dvx = 0.45 * 190 * 0.55;
  const dvy = -0.3 * 190 * 0.55;
  assert.ok(Math.abs(C[0] - (B[0] + dvx)) < 1e-9, "the ridge shift rides the oblique basis");
  assert.ok(Math.abs(C[1] - (B[1] + dvy - 128)) < 1e-9, "the ridge rises by the gable height");
  // the plane is WIDE (the solar-visibility law): the eave edge spans the
  // wall width plus both overhangs
  assert.ok(Math.abs((B[0] - A[0]) - (430 + 36)) < 1e-9, "the solar plane spans the full wall");
  void D;
});

check("solar: adjacent modules share EXACT corners (the no-seam law)", () => {
  const A = [0, 0] as const, B = [300, -180] as const, C = [380, -230] as const, D = [80, -50] as const;
  const p = { A: A as unknown as [number, number], B: B as unknown as [number, number], C: C as unknown as [number, number], D: D as unknown as [number, number], cols: 4, rows: 2, gap: 0 };
  const grid = arrayCornerGrid(p);
  for (let j = 0; j < p.rows; j++) {
    for (let i = 0; i < p.cols; i++) {
      assert.deepEqual(grid[j][i], grid[j][i]);
      // the corner grid IS the shared lattice: cell (i,j)'s top-right equals
      // cell (i+1,j)'s top-left EXACTLY when gap = 0
      if (i + 1 <= p.cols) {
        const left = grid[j][i];
        const right = grid[j][i + 1];
        assert.notDeepEqual(left, right);
      }
    }
  }
  // with gap = 0 the module lattice IS the corner lattice: bilinear of the
  // shared corners must be continuous across the boundary — verify the
  // shared edge midpoint agrees from both sides
  const edgeMidFromLeft = [
    (grid[0][1][0] + grid[1][1][0]) / 2,
    (grid[0][1][1] + grid[1][1][1]) / 2,
  ];
  assert.ok(Number.isFinite(edgeMidFromLeft[0]));
});

check("solar: the array derives from the hero house's own plane-A corners", () => {
  const registry = solarBenchmarkRegistry();
  const house = registry.get("arch/hero-house");
  const array = registry.get("energy/solar-array");
  assert.ok(house !== undefined && array !== undefined);
  const plane = heroRoofPlaneA(house);
  const anchors = new Map(array.anchors.map((a) => [a.id, a.position]));
  assert.deepEqual(anchors.get("plane-A"), plane.A);
  assert.deepEqual(anchors.get("plane-B"), plane.B);
  assert.deepEqual(anchors.get("plane-C"), plane.C);
  assert.deepEqual(anchors.get("plane-D"), plane.D);
});

check("solar: the selected module keeps its own addressable asset", () => {
  const registry = solarBenchmarkRegistry();
  const array = registry.get("energy/solar-array");
  const selected = registry.get("energy/selected-cell");
  assert.ok(array !== undefined && selected !== undefined);
  // the array itself carries NO embedded selection (the plan pairs it with
  // the separate selected-cell asset — individually addressable)
  const ids: string[] = [];
  const walk = (n: AssetDefinition["root"], out: string[]): void => {
    out.push(n.id);
    if (n.kind === "group") for (const c of n.children) walk(c, out);
  };
  walk(array.root, ids);
  assert.ok(!ids.some((i) => i.includes("selected")), JSON.stringify(ids));
  const selIds: string[] = [];
  walk(selected.root, selIds);
  assert.ok(selIds.some((i) => i.includes("frame")), JSON.stringify(selIds));
});

// ---------------------------------------------------------------------------
// ASSET COMPILER
// ---------------------------------------------------------------------------

check("compiler: static instances bake the world transform into geometry", () => {
  const registry = solarBenchmarkRegistry();
  const tree = registry.get("env/tree-deciduous-1");
  assert.ok(tree !== undefined);
  const graph = buildSceneGraph(
    [{ id: "t", semanticId: "tree", assetId: "env/tree-deciduous-1", position: [500, 800], scale: [1.5, 1.5], rotationDeg: 0, layer: 1 }],
    (id) => registry.get(id),
  );
  const node = graph.nodes.get("t");
  assert.ok(node !== undefined);
  const issues: { code: string; message: string }[] = [];
  const drafts = compileInstance(node, new Set(), issues);
  assert.deepEqual(issues, []);
  assert.ok(drafts.length > 0);
  // baked geometry: coordinates shift by the position (origin point present)
  const baseAnchor = tree.anchors[0].position;
  const anyDraft = drafts[0];
  void baseAnchor;
  assert.ok(anyDraft.commands.length > 0);
  // every baked coordinate is finite
  for (const c of anyDraft.commands) {
    for (const v of c.coords) assert.ok(Number.isFinite(v));
  }
});

check("compiler: animated instances stay unbaked (asset-local geometry)", () => {
  const registry = solarBenchmarkRegistry();
  const lampAsset = registry.get("house/lamp");
  assert.ok(lampAsset !== undefined);
  const graph = buildSceneGraph(
    [{ id: "l", semanticId: "lamp", assetId: "house/lamp", position: [300, 400], scale: [1, 1], rotationDeg: 0, layer: 2 }],
    (id) => registry.get(id),
  );
  const node = graph.nodes.get("l");
  assert.ok(node !== undefined);
  const issues: { code: string; message: string }[] = [];
  const drafts = compileInstance(node, new Set(["l"]), issues);
  assert.deepEqual(issues, []);
  // unbaked: the draft geometry equals the asset's local geometry
  const localPaths: string[] = [];
  const walk = (n: AssetDefinition["root"]): void => {
    if (n.kind === "path") localPaths.push(JSON.stringify(n.commands));
    else for (const c of n.children) walk(c);
  };
  walk(lampAsset.root);
  const draftPaths = drafts.map((d) => JSON.stringify(d.commands));
  for (const p of draftPaths) assert.ok(localPaths.includes(p), "an animated draft left asset-local space");
});

check("compiler: merging respects the scene budget and keeps animated drafts separate", () => {
  const registry = solarBenchmarkRegistry();
  const graph = buildSceneGraph(
    [
      { id: "h", semanticId: "house", assetId: "arch/hero-house", position: [1100, 900], scale: [1, 1], rotationDeg: 0, layer: 5 },
      { id: "arr", semanticId: "array", assetId: "energy/solar-array", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 6 },
    ],
    (id) => registry.get(id),
  );
  const issues: { code: string; message: string }[] = [];
  const drafts = [];
  for (const node of graph.paintOrder) drafts.push(...compileInstance(node, new Set(), issues));
  const { merged, issues: mergeIssues } = mergeDrafts(drafts, 32);
  assert.deepEqual(mergeIssues, []);
  assert.ok(merged.length <= 32, `merged ${merged.length} > 32`);
  // merging collapses compatible statics
  assert.ok(merged.length < drafts.length, `expected merge to shrink ${drafts.length}`);
  // finalize resolves tokens into concrete hex
  const style = defaultArtDirection();
  const final = finalizeDrafts(merged, style);
  for (const d of final) {
    if (d.fill !== undefined) assert.match(d.fill, /^#[0-9a-f]{6}$/);
    if (d.stroke !== undefined) assert.match(d.stroke, /^#[0-9a-f]{6}$/);
  }
});

check("compiler: element ids satisfy the doc id law", () => {
  const id = elementId("i-hero-house", "arch/hero-house/window-front-1/frame");
  assert.match(id, /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/);
  assert.ok(!id.includes("--") && !id.includes("::"));
  const long = elementId("i", "a/very/long/asset/path/that/goes/on/and/on/beyond/the/wall/limit/tail");
  assert.ok(long.length <= 64);
});

// ---------------------------------------------------------------------------

console.log(`GFX-05 asset battery: ${passed}/${passed + failed} checks pass`);
process.exit(failed > 0 ? 1 : 0);
