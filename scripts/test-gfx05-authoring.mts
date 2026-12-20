#!/usr/bin/env node
// GFX-SPRINT-05 M1 — the authoring contracts, geometry and scene-graph
// battery (positive + negative + adversarial).
//
// Pins the laws the whole sprint rides on:
//   GEOMETRY   — SVG matrix convention, the world = parent × local law,
//                the documented TRS-pivot order, the #gcam camera law
//                (compose.ts parity, to the bit), the bilinear roof-plane
//                law, the oblique basis corners, deterministic seeds.
//   CONTRACTS  — plan validation: happy path, duplicate ids, broken
//                references, non-finite geometry, illegal colors, unknown
//                motion properties, unsupported easing intents, dependency
//                cycles, unknown fields on strict contracts, the frame law
//                (Σ scenes === frameCount), the surface law.
//   SCENEGRAPH — nested transforms, rotated parents, nonuniform scaling,
//                pivot changes, camera zoom projection, screen-space
//                bypass, attachment points through the same matrices,
//                deterministic paint order, cycle refusal.
//
// Run: node --import tsx scripts/test-gfx05-authoring.mts   (pure, no DB)
// ---------------------------------------------------------------------------

import assert from "node:assert/strict";

import {
  IDENTITY,
  apply,
  bilinearQuad,
  boundsIntersect,
  cameraMatrix,
  cubicAt,
  invert,
  localTransform,
  mul,
  mulberry32,
  obliqueBoxCorners,
  OBLIQUE_BASIS,
  pointInPolygon,
  polygonBounds,
  rotateDeg,
  scale,
  seedFrom,
  seededJitter,
  translate,
} from "../src/lib/ibismuh/graphics/authoring/geometry";
import {
  EASING_POLICY,
  type AssetDefinition,
  type MotionEvent,
  type SceneInstance,
  type SemanticProductionPlan,
} from "../src/lib/ibismuh/graphics/authoring/contracts";
import { validateAssetDefinition, validatePlan } from "../src/lib/ibismuh/graphics/authoring/validation";
import {
  buildSceneGraph,
  nodeAttachmentWorld,
  nodeScreenPoint,
  nodeWorldBounds,
  nodeWorldMatrix,
  nodeWorldPoint,
  PARALLAX_FACTORS,
} from "../src/lib/ibismuh/graphics/authoring/scene-graph";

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
// Fixtures
// ---------------------------------------------------------------------------

function squareAsset(id: string): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    semanticTags: ["test"],
    root: {
      kind: "path",
      id: `${id}-body`,
      commands: [
        { cmd: "M", coords: [0, 0] },
        { cmd: "L", coords: [100, 0] },
        { cmd: "L", coords: [100, 100] },
        { cmd: "L", coords: [0, 100] },
        { cmd: "Z", coords: [] },
      ],
      fill: "#aabbcc",
    },
    anchors: [
      { id: "center", position: [50, 50] },
      { id: "terminal+", position: [0, 50], direction: [-1, 0] },
    ],
    provenance: { author: "GFX-05 test fixture", license: "UNLICENSED (house original)" },
  };
}

function basePlan(): SemanticProductionPlan {
  return {
    version: 1,
    id: "test-plan",
    title: "The test plan",
    fps: 24,
    width: 1920,
    height: 1080,
    frameCount: 96,
    entities: [
      { id: "house", concept: "a house", role: "subject", importance: 1, relationships: [] },
      { id: "sun", concept: "the sun", role: "energy", importance: 0.6, relationships: [{ targetId: "house", kind: "illuminates" }] },
    ],
    beats: [
      { id: "b1", objective: "see the house", entityIds: ["house"], action: "reveal", durationFrames: 24, dependencies: [] },
      { id: "b2", objective: "see the sun arrive", entityIds: ["sun", "house"], action: "move", durationFrames: 24, dependencies: ["b1"] },
    ],
    scenes: [
      {
        id: "s1",
        title: "Scene one",
        archetype: "environmental-establishing",
        durationFrames: 96,
        background: "#A8D8EA",
        narrative: "A neighborhood at dawn.",
        beatIds: ["b1", "b2"],
        instances: [
          { id: "i-house", semanticId: "house", assetId: "asset/house", position: [1200, 700], scale: [1, 1], rotationDeg: 0, layer: 3 },
          { id: "i-sun", semanticId: "sun", assetId: "asset/sun", position: [400, 200], scale: [1, 1], rotationDeg: 0, layer: 1 },
        ],
        events: [
          { id: "e1", targetId: "i-sun", property: "position.x", from: 300, to: 900, startFrame: 24, durationFrames: 36, easing: "standard", dependencies: [], purpose: "movement" },
        ],
        labels: [
          { id: "l1", text: "Solar house", level: "technicalLabel", targetId: "i-house", preferredSide: "auto" },
        ],
      },
    ],
    continuity: [],
  };
}

const registry = new Map<string, AssetDefinition>([
  ["asset/house", squareAsset("asset/house")],
  ["asset/sun", squareAsset("asset/sun")],
]);

// ---------------------------------------------------------------------------
// GEOMETRY
// ---------------------------------------------------------------------------

check("geometry: identity applies as the identity", () => {
  assert.deepEqual(apply(IDENTITY, [3, 4]), [3, 4]);
});

check("geometry: translate/rotate/scale composition matches hand math", () => {
  const m = mul(translate([10, 20]), rotateDeg(90));
  // rotate 90° cw in y-down SVG space: (1, 0) → (0, 1)
  const p = apply(m, [1, 0]);
  assert.ok(Math.abs(p[0] - 10) < 1e-12 && Math.abs(p[1] - 21) < 1e-12, `got ${p}`);
  const s = mul(m, scale([2, 3]));
  const q = apply(s, [1, 1]);
  // nesting reads right-to-left: scale first (1,1)→(2,3), then rotate 90°
  // cw (2,3)→(−3,2), then translate → (7, 22)
  assert.ok(Math.abs(q[0] - 7) < 1e-12 && Math.abs(q[1] - 22) < 1e-12, `got ${q}`);
});

check("geometry: invert round-trips", () => {
  const m = mul(translate([37, -21]), mul(rotateDeg(33.5), scale([2, 0.5])));
  const inv = invert(m);
  const p = apply(inv, apply(m, [5, 7]));
  assert.ok(Math.abs(p[0] - 5) < 1e-9 && Math.abs(p[1] - 7) < 1e-9, `got ${p}`);
  assert.throws(() => invert([0, 0, 0, 0, 0, 0]), /singular/);
});

check("geometry: the documented TRS-pivot law — the pivot lands at position", () => {
  // 90° about pivot (10, 0), placed at (100, 0): the pivot point lands at
  // the position; the local origin swings R·S·(0 − pivot) = (0, −10).
  const m = localTransform([100, 0], [1, 1], 90, [10, 0]);
  const atPivot = apply(m, [10, 0]);
  assert.ok(Math.abs(atPivot[0] - 100) < 1e-9 && Math.abs(atPivot[1] - 0) < 1e-9, `pivot point ${atPivot}`);
  const atOrigin = apply(m, [0, 0]);
  assert.ok(Math.abs(atOrigin[0] - 100) < 1e-9 && Math.abs(atOrigin[1] - (-10)) < 1e-9, `origin ${atOrigin}`);
  // pivot (0,0) reduces to the engine's T·R·S element transform.
  const plain = localTransform([100, 0], [2, 2], 90, [0, 0]);
  const q = apply(plain, [1, 0]);
  assert.ok(Math.abs(q[0] - 100) < 1e-9 && Math.abs(q[1] - 2) < 1e-9, `plain ${q}`);
});

check("geometry: world = parent × local (nested)", () => {
  const parent = localTransform([1000, 500], [2, 2], 0);
  const child = localTransform([10, 10], [1, 1], 0);
  const world = mul(parent, child);
  const p = apply(world, [0, 0]);
  assert.deepEqual(p, [1020, 520]);
});

check("geometry: camera matrix matches the compose.ts #gcam formula exactly", () => {
  // compose.ts: translate(cx,cy) scale(z) translate(-cx,-cy) translate(tx,ty)
  const z = 2, tx = 37, ty = -11, w = 1920, h = 1080;
  const cx = w / 2, cy = h / 2;
  const m = cameraMatrix(z, tx, ty, w, h);
  const world = [1234, 567] as const;
  const viaMatrix = apply(m, world);
  const viaFormula = [
    cx + z * (world[0] - cx) + tx,
    cy + z * (world[1] - cy) + ty,
  ];
  assert.ok(Math.abs(viaMatrix[0] - viaFormula[0]) < 1e-9, `x ${viaMatrix} vs ${viaFormula}`);
  assert.ok(Math.abs(viaMatrix[1] - viaFormula[1]) < 1e-9, `y ${viaMatrix} vs ${viaFormula}`);
});

check("geometry: bilinear quad law hits the corners and the center", () => {
  const A = [0, 0], B = [100, 0], C = [110, 80], D = [10, 80] as const;
  assert.deepEqual(bilinearQuad(A, B, C, D, 0, 0), [0, 0]);
  assert.deepEqual(bilinearQuad(A, B, C, D, 1, 0), [100, 0]);
  assert.deepEqual(bilinearQuad(A, B, C, D, 1, 1), [110, 80]);
  assert.deepEqual(bilinearQuad(A, B, C, D, 0, 1), [10, 80]);
  const c = bilinearQuad(A, B, C, D, 0.5, 0.5);
  assert.ok(Math.abs(c[0] - 55) < 1e-9 && Math.abs(c[1] - 40) < 1e-9, `center ${c}`);
});

check("geometry: oblique box corners ride the ONE basis", () => {
  const { front, back } = obliqueBoxCorners([500, 500], 100, 40, 60);
  assert.deepEqual(front[0], [500, 500]);
  // front-bottom-right: +100 horizontal
  assert.deepEqual(front[1], [600, 500]);
  // back-top-left: +40 depth + 60 up
  assert.deepEqual(back[1], [500 + 40 * OBLIQUE_BASIS.depth[0], 500 + 40 * OBLIQUE_BASIS.depth[1] - 60]);
});

check("geometry: seeded variation is deterministic and bounded", () => {
  const a = seedFrom("tree", "variant-1");
  const b = seedFrom("tree", "variant-1");
  assert.equal(a, b);
  const r1 = mulberry32(a);
  const r2 = mulberry32(a);
  for (let i = 0; i < 16; i++) assert.equal(r1(), r2());
  const j = seededJitter(mulberry32(a), 100, 5);
  assert.ok(j >= 95 && j <= 105, `jitter ${j}`);
});

check("geometry: pointInPolygon + bounds helpers", () => {
  const tri: readonly [number, number][] = [[0, 0], [100, 0], [50, 80]];
  assert.equal(pointInPolygon([50, 30], tri), true);
  assert.equal(pointInPolygon([90, 70], tri), false);
  const b = polygonBounds(tri);
  assert.deepEqual(b, { x: 0, y: 0, width: 100, height: 80 });
  assert.equal(boundsIntersect(b, { x: 50, y: 40, width: 10, height: 10 }), true);
  assert.equal(boundsIntersect(b, { x: 200, y: 200, width: 10, height: 10 }), false);
});

check("geometry: cubic bezier endpoints exact", () => {
  assert.deepEqual(cubicAt([0, 0], [10, 10], [20, -10], [30, 0], 0), [0, 0]);
  assert.deepEqual(cubicAt([0, 0], [10, 10], [20, -10], [30, 0], 1), [30, 0]);
});

// ---------------------------------------------------------------------------
// CONTRACTS + VALIDATION
// ---------------------------------------------------------------------------

check("validation: the base plan passes clean", () => {
  const issues = validatePlan({ plan: basePlan(), registry });
  const errors = issues.filter((i) => i.severity === "error");
  assert.deepEqual(errors, [], JSON.stringify(errors));
});

check("validation: easing policy maps intents onto the engine's closed curves", () => {
  assert.equal(EASING_POLICY.standard, "measured-in-out");
  assert.equal(EASING_POLICY.entrance, "measured-out");
  assert.equal(EASING_POLICY.exit, "measured-in");
  assert.equal(EASING_POLICY.linear, "linear");
  assert.equal(EASING_POLICY["camera-glide"], "glide");
});

check("validation: duplicate id refuses", () => {
  const plan = basePlan();
  plan.entities.push({ id: "house", concept: "dup", role: "support", importance: 0.5, relationships: [] });
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-010" && i.severity === "error"));
});

check("validation: broken beat entity reference refuses", () => {
  const plan = basePlan();
  plan.beats[0].entityIds.push("ghost");
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-022" && i.severity === "error"));
});

check("validation: non-finite coordinate refuses", () => {
  const plan = basePlan();
  plan.scenes[0].instances[0].position = [Number.NaN, 700];
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-061" && i.severity === "error"));
});

check("validation: nonpositive scale refuses", () => {
  const plan = basePlan();
  plan.scenes[0].instances[1].scale = [0, 1];
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-062" && i.severity === "error"));
});

check("validation: unknown motion property refuses", () => {
  const plan = basePlan();
  (plan.scenes[0].events[0] as { property: string }).property = "position.z";
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-081" && i.severity === "error"));
});

check("validation: unsupported easing name refuses (the Sprint-04 defect class)", () => {
  const plan = basePlan();
  (plan.scenes[0].events[0] as { easing: string }).easing = "mega-bounce-9000";
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-086" && i.severity === "error"));
});

check("validation: unknown field on a strict SceneInstance refuses", () => {
  const plan = basePlan();
  (plan.scenes[0].instances[0] as unknown as Record<string, unknown>).evil = true;
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-060" && i.severity === "error"));
});

check("validation: unknown field on a strict MotionEvent refuses", () => {
  const plan = basePlan();
  (plan.scenes[0].events[0] as unknown as Record<string, unknown>).blend = "overwrite";
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-080" && i.severity === "error"));
});

check("validation: event dependency cycle refuses", () => {
  const plan = basePlan();
  const e1: MotionEvent = plan.scenes[0].events[0];
  const e2: MotionEvent = {
    id: "e2", targetId: "i-house", property: "opacity", from: 0, to: 1,
    startFrame: 0, durationFrames: 10, easing: "entrance",
    dependencies: ["e1"], purpose: "entrance",
  };
  plan.scenes[0].events.push(e2);
  e1.dependencies.push("e2");
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-092" && i.severity === "error"));
});

check("validation: conflicting overlapping writes to one property refuse", () => {
  const plan = basePlan();
  plan.scenes[0].events.push({
    id: "e-overlap", targetId: "i-sun", property: "position.x", from: 0, to: 10,
    startFrame: 30, durationFrames: 20, easing: "linear", dependencies: [], purpose: "movement",
  });
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-093" && i.severity === "error"));
});

check("validation: frame law — Σ scenes must equal frameCount", () => {
  const plan = basePlan();
  plan.frameCount = 95;
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-040" && i.severity === "error"));
});

check("validation: event window leaving the scene clock refuses", () => {
  const plan = basePlan();
  plan.scenes[0].events[0].startFrame = 90;
  plan.scenes[0].events[0].durationFrames = 36;
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-085" && i.severity === "error"));
});

check("validation: unresolved asset refuses when the registry is provided", () => {
  const plan = basePlan();
  plan.scenes[0].instances[0].assetId = "asset/ghost";
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-071" && i.severity === "error"));
});

check("validation: non-house surface refuses", () => {
  const plan = basePlan();
  plan.width = 1280;
  plan.height = 720;
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-002" && i.severity === "error"));
});

check("validation: beat without an objective refuses (the Phase-10 gate)", () => {
  const plan = basePlan();
  plan.beats[0].objective = "   ";
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-020" && i.severity === "error"));
});

check("validation: screen-space instance under a parent refuses", () => {
  const plan = basePlan();
  const child: SceneInstance = {
    id: "i-note", semanticId: "house", assetId: "asset/house", parentId: "i-house",
    position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 9, screenSpace: true,
  };
  plan.scenes[0].instances.push(child);
  const issues = validatePlan({ plan, registry });
  assert.ok(issues.some((i) => i.code === "AUTH-073" && i.severity === "error"));
});

check("validation: asset definition — first command must be M; arity exact; provenance required", () => {
  const bad: AssetDefinition = {
    id: "asset/bad",
    version: 1,
    viewBox: { x: 0, y: 0, width: 10, height: 10 },
    semanticTags: [],
    root: {
      kind: "path",
      id: "p",
      commands: [{ cmd: "L", coords: [1, 1] }, { cmd: "Q", coords: [1, 2, 3] }],
    },
    anchors: [],
    provenance: { author: "", license: "" },
  };
  const issues = validateAssetDefinition(bad);
  for (const code of ["AUTH-146", "AUTH-147", "AUTH-151", "AUTH-153"]) {
    assert.ok(issues.some((i) => i.code === code), `missing ${code}: ${JSON.stringify(issues)}`);
  }
  const good = squareAsset("asset/good");
  assert.deepEqual(validateAssetDefinition(good).filter((i) => i.severity === "error"), []);
});

// ---------------------------------------------------------------------------
// SCENE GRAPH
// ---------------------------------------------------------------------------

check("scene-graph: parent-relative world matrix composes", () => {
  const graph = buildSceneGraph(
    [
      { id: "parent", semanticId: "house", assetId: "asset/house", position: [1000, 400], scale: [2, 2], rotationDeg: 0, layer: 1 },
      { id: "child", semanticId: "sun", assetId: "asset/sun", parentId: "parent", position: [10, 10], scale: [1, 1], rotationDeg: 0, layer: 2 },
    ],
    (id) => registry.get(id),
  );
  assert.deepEqual(graph.issues, []);
  const child = graph.nodes.get("child");
  assert.ok(child !== undefined);
  const p = nodeWorldPoint(child, [0, 0]);
  assert.deepEqual(p, [1020, 420]);
});

check("scene-graph: rotated parent + nonuniform child scale compose through matrices", () => {
  const graph = buildSceneGraph(
    [
      { id: "rot", semanticId: "house", assetId: "asset/house", position: [0, 0], scale: [1, 1], rotationDeg: 90, layer: 1 },
      { id: "nx", semanticId: "sun", assetId: "asset/sun", parentId: "rot", position: [10, 0], scale: [3, 2], rotationDeg: 0, layer: 2 },
    ],
    (id) => registry.get(id),
  );
  const nx = graph.nodes.get("nx");
  assert.ok(nx !== undefined);
  // parent rotates 90° cw: child position (10,0) → (0,10) in world
  // child local point (1,1): child scale (3,2) → (3,2); rotate 90 → (-2,3); + pos → (-2,13)
  const p = nodeWorldPoint(nx, [1, 1]);
  assert.ok(Math.abs(p[0] - (-2)) < 1e-9 && Math.abs(p[1] - 13) < 1e-9, `got ${p}`);
});

check("scene-graph: attachment points ride the SAME matrices", () => {
  const graph = buildSceneGraph(
    [
      { id: "rot", semanticId: "house", assetId: "asset/house", position: [100, 100], scale: [2, 2], rotationDeg: 90, layer: 1 },
    ],
    (id) => registry.get(id),
  );
  const rot = graph.nodes.get("rot");
  assert.ok(rot !== undefined);
  const center = nodeAttachmentWorld(rot, "center");
  assert.ok(center !== undefined);
  // anchor (50,50) scaled ×2 → (100,100), rotated 90° cw → (-100,100), + pos → (0, 200)
  assert.ok(Math.abs(center[0] - 0) < 1e-9 && Math.abs(center[1] - 200) < 1e-9, `got ${center}`);
  assert.equal(nodeAttachmentWorld(rot, "ghost-anchor"), undefined);
});

check("scene-graph: screen projection matches the #gcam law; screen-space bypasses", () => {
  const graph = buildSceneGraph(
    [
      { id: "world-node", semanticId: "house", assetId: "asset/house", position: [960, 540], scale: [1, 1], rotationDeg: 0, layer: 1 },
      { id: "hud", semanticId: "sun", assetId: "asset/sun", position: [100, 100], scale: [1, 1], rotationDeg: 0, layer: 9, screenSpace: true },
    ],
    (id) => registry.get(id),
  );
  const cam = { zoom: 2, tx: 100, ty: -50 };
  const wn = graph.nodes.get("world-node");
  const hud = graph.nodes.get("hud");
  assert.ok(wn !== undefined && hud !== undefined);
  const sp = nodeScreenPoint(wn, [0, 0], cam, 1920, 1080);
  const cx = 960, cy = 540;
  assert.ok(Math.abs(sp[0] - (cx + 2 * (960 - cx) + 100)) < 1e-9, `x ${sp}`);
  assert.ok(Math.abs(sp[1] - (cy + 2 * (540 - cy) - 50)) < 1e-9, `y ${sp}`);
  // Screen-space node: camera ignored entirely.
  const hp = nodeScreenPoint(hud, [0, 0], cam, 1920, 1080);
  assert.deepEqual(hp, [100, 100]);
});

check("scene-graph: paint order is layer-asc then id (deterministic)", () => {
  const graph = buildSceneGraph(
    [
      { id: "b", semanticId: "house", assetId: "asset/house", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 5 },
      { id: "a", semanticId: "house", assetId: "asset/house", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 5 },
      { id: "z", semanticId: "house", assetId: "asset/house", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 1 },
    ],
    (id) => registry.get(id),
  );
  assert.deepEqual(graph.paintOrder.map((n) => n.instance.id), ["z", "a", "b"]);
});

check("scene-graph: parent cycle is refused at build time", () => {
  const graph = buildSceneGraph(
    [
      { id: "x", semanticId: "house", assetId: "asset/house", parentId: "y", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 1 },
      { id: "y", semanticId: "house", assetId: "asset/house", parentId: "x", position: [0, 0], scale: [1, 1], rotationDeg: 0, layer: 1 },
    ],
    (id) => registry.get(id),
  );
  assert.ok(graph.issues.some((i) => i.code === "GRAPH-004"));
  // broken nodes are excluded from the paint order — worldMatrix stays total
  assert.equal(graph.paintOrder.length, 0);
});

check("scene-graph: world bounds hull matches transformed corners", () => {
  const graph = buildSceneGraph(
    [
      { id: "n", semanticId: "house", assetId: "asset/house", position: [10, 20], scale: [2, 3], rotationDeg: 0, layer: 1 },
    ],
    (id) => registry.get(id),
  );
  const n = graph.nodes.get("n");
  assert.ok(n !== undefined);
  const b = nodeWorldBounds(n);
  assert.ok(Math.abs(b.width - 200) < 1e-9 && Math.abs(b.height - 300) < 1e-9, `${b}`);
  // and the matrix agrees with the bounds corners
  const m = nodeWorldMatrix(n);
  const tl = apply(m, [0, 0]);
  assert.deepEqual(tl, [10, 20]);
});

check("scene-graph: parallax factors ride the three-band model", () => {
  assert.equal(PARALLAX_FACTORS.background, 0.25);
  assert.equal(PARALLAX_FACTORS.midground, 0.6);
  assert.equal(PARALLAX_FACTORS.foreground, 1.0);
});

// ---------------------------------------------------------------------------

console.log(`GFX-05 authoring battery: ${passed}/${passed + failed} checks pass`);
process.exit(failed > 0 ? 1 : 0);
