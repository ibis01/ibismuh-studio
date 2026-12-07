#!/usr/bin/env node
// whiteboard scene-recipes suite — the quality programme's Phase 3 (the
// one-op composition templates: whole board compositions that land
// placements + semantic stamps together).
//
// The laws the battery pins:
//
//   1. THE DEAD-END LAW — every step of every shipped recipe names a
//                    REGISTERED asset or compound (assertSceneRecipe-
//                    Registry rides the catalog manifest; a ghost step
//                    refuses the build).
//   2. THE ONE-OP LAW — every recipe applies onto a clean scene and the
//                    whole board VALIDATES (placements + stamps ride the
//                    engine's own validator).
//   3. THE CLUSTER LAW — every cluster's members are EXACTLY the
//                    placements the recipe landed for it, in draw order;
//                    beats ride the metadata; a cluster built entirely
//                    from one compound expansion BINDS that instance, a
//                    mixed cluster stays unbound (one truth, not two
//                    rosters).
//   4. THE DERIVE LAW — compound expansions mint the instance namespace
//                    (first = bare id, repeats = -2/-3); repeated
//                    primitives derive distinct keys automatically.
//   5. FAIL-CLOSED — an unknown recipe, a key collision, or a budget
//                    burst refuses (null), never a half-applied board.
//   6. PURE — the input scene is never mutated; same inputs → the same
//                    board byte for byte.
//
// Run: npm run test:whiteboard-scene-recipes   (pure — no DB, no DOM; CI step)

import assert from "node:assert";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { WB_COMPOUNDS } from "../src/lib/ibismuh/whiteboard/compounds";
import {
  validateWhiteboardProject,
  placementKey,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import {
  applyRecipeSpec,
  applySceneRecipe,
  assertSceneRecipeRegistry,
  SCENE_RECIPE_IDS,
  SCENE_RECIPES,
  type WhiteboardSceneRecipeSpec,
} from "../src/lib/ibismuh/whiteboard/scene-recipes";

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

const lib = loadLibrary();
const INDEX = lib.libraryIndex;
const ASSET_IDS = INDEX.assetIds;
const COMPOUND_IDS = new Set(WB_COMPOUNDS.map((c) => c.id));

function baseScene() {
  return {
    id: "scene-1",
    narration: "The system works as one.",
    background: "#ffffff" as const,
    placements: [],
    animations: [],
    camera: [],
  };
}

console.log("\n== 1. THE DEAD-END LAW ==");
check("every shipped recipe names only registered rows (the manifest's gate)", () => {
  // This is the EXACT call the catalog manifest rides — a ghost step
  // refuses the build here first.
  assert.doesNotThrow(() => assertSceneRecipeRegistry(undefined, { assetIds: ASSET_IDS, compoundIds: COMPOUND_IDS }));
});
check("a ghost step refuses the registry gate by name", () => {
  const ghost: WhiteboardSceneRecipeSpec[] = [
    {
      id: "ghost-board",
      label: "Ghost",
      intent: "Names a ghost asset.",
      steps: [{ assetId: "not-an-asset", group: { id: "g", role: "annotation", importance: "detail" } }],
      footprint: { w: 100, h: 100 },
    },
  ];
  assert.throws(() => assertSceneRecipeRegistry(ghost, { assetIds: ASSET_IDS, compoundIds: COMPOUND_IDS }), /dead-end law/);
});
check("the recipe ids are charset-legal and the vocabulary is closed", () => {
  assert.equal(SCENE_RECIPE_IDS.length, 9); // S-PAK-5: transport-board joins the closed vocabulary
  for (const id of SCENE_RECIPE_IDS) {
    assert.ok(!id.includes("--") && !id.includes("::"), `${id} rides the charset law`);
    assert.ok(SCENE_RECIPES[id] !== undefined);
  }
});
check("every footprint is declared positive (the editor's honest box)", () => {
  for (const id of SCENE_RECIPE_IDS) {
    const fp = SCENE_RECIPES[id].footprint;
    assert.ok(fp.w > 0 && fp.h > 0 && Number.isFinite(fp.w) && Number.isFinite(fp.h), `${id}'s footprint`);
  }
});

console.log("\n== 2. THE ONE-OP LAW ==");
check("every recipe applies onto a clean scene and the whole board validates", () => {
  for (const id of SCENE_RECIPE_IDS) {
    const result = applySceneRecipe(baseScene(), id, { x: 960, y: 540, scale: 1, rotateDeg: 0 });
    assert.ok(result, `${id} applies`);
    const verdict = validateWhiteboardProject(
      { title: "T", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [result.scene as unknown as Record<string, unknown>] },
      INDEX
    );
    assert.deepEqual(verdict.errors, [], `${id}'s board validates`);
  }
});
check("an unknown recipe refuses (the closed vocabulary)", () => {
  assert.equal(applySceneRecipe(baseScene(), "not-a-recipe", { x: 0, y: 0, scale: 1, rotateDeg: 0 }), null);
});

console.log("\n== 3. THE CLUSTER LAW ==");
check("a multi-step cluster collects every member in draw order", () => {
  const result = applySceneRecipe(baseScene(), "stakeholder-map", { x: 960, y: 540 });
  assert.ok(result);
  assert.deepEqual(result.clusterKeys, ["stakeholders", "voices", "stage"]);
  const cluster = result.scene.semanticGroups?.stakeholders;
  assert.ok(cluster);
  assert.equal(cluster.role, "stakeholder");
  assert.equal(cluster.importance, "primary");
  // Four steps join the stakeholders cluster (char-explain, char-think,
  // handshake-arms, medallion-avatar), in the recipe's draw order.
  assert.equal(cluster.members.length, 4);
  const placedKeys = result.scene.placements.map(placementKey);
  const memberIdx = cluster.members.map((m) => placedKeys.indexOf(m));
  assert.deepEqual([...memberIdx].sort((a, b) => a - b), memberIdx, "the members ride the draw order");
});
check("beats ride the metadata (the camera director's key)", () => {
  const result = applySceneRecipe(baseScene(), "timeline-milestones", { x: 960, y: 540 });
  assert.ok(result);
  assert.equal(result.scene.semanticGroups?.timeline?.beatId, "timeline");
  const journey = applySceneRecipe(baseScene(), "journey-board", { x: 960, y: 540 });
  assert.ok(journey);
  assert.equal(journey.scene.semanticGroups?.milestones?.beatId, "milestone");
});
check("a mixed cluster stays UNBOUND (the binding would be a lie)", () => {
  const result = applySceneRecipe(baseScene(), "farm-system-board", { x: 960, y: 540 });
  assert.ok(result);
  const cluster = result.scene.semanticGroups?.farm;
  assert.ok(cluster);
  // The farm cluster mixes the compound's 5 parts with the ground-line
  // step — the compoundGroup binding strips (the members are not EXACTLY
  // one instance's roster).
  assert.equal(cluster.compoundGroup, undefined);
  assert.equal(cluster.members.length, 6);
});
check("a compound-only cluster BINDS its instance (one truth, not two rosters)", () => {
  // The shipped recipes mix steps, so the binding law rides a SYNTHETIC
  // spec through applyRecipeSpec — the mechanical core's own seam.
  const synthetic: WhiteboardSceneRecipeSpec = {
    id: "synthetic-bound",
    label: "Synthetic",
    intent: "A compound-only cluster.",
    steps: [
      { compoundId: "smart-farm-system", dx: 0, dy: 0, scale: 1, group: { id: "farm", role: "system", importance: "primary" } },
    ],
    footprint: { w: 900, h: 520 },
  };
  const result = applyRecipeSpec(baseScene(), synthetic, { x: 640, y: 400, scale: 1, rotateDeg: 0 });
  assert.ok(result);
  const cluster = result.scene.semanticGroups?.farm;
  assert.ok(cluster);
  assert.equal(cluster.compoundGroup, "smart-farm-system", "the binding rides the instance id");
  // And the binding matches the instance's member keys in draw order.
  const instanceMembers = result.scene.placements.filter((pl) => pl.groupId === "smart-farm-system").map(placementKey);
  assert.deepEqual(cluster.members, instanceMembers);
});

console.log("\n== 4. THE DERIVE LAW ==");
check("a compound recipe expands through the derive law and renumbers", () => {
  const scene = baseScene();
  const frozen = JSON.stringify(scene);
  const result = applySceneRecipe(scene, "farm-system-board", { x: 960, y: 540 });
  assert.ok(result, "the recipe applies");
  assert.equal(JSON.stringify(scene), frozen, "the input scene is untouched");
  assert.deepEqual(result.instanceIds, ["smart-farm-system"]);
  // 5 compound parts + ground-line + chart = 7 added placements.
  assert.equal(result.addedKeys.length, 7);
});
check("a repeated compound recipe mints fresh instance ids (the -2 law)", () => {
  const first = applySceneRecipe(baseScene(), "farm-system-board", { x: 960, y: 540 });
  assert.ok(first);
  const second = applySceneRecipe(first.scene, "farm-system-board", { x: 480, y: 900 });
  assert.ok(second);
  assert.deepEqual(second.instanceIds, ["smart-farm-system-2"], "the derive law mints -2");
  const keys = second.scene.placements.map(placementKey);
  assert.equal(new Set(keys).size, keys.length, "no collision with the first expansion");
});
check("a repeated primitive derives distinct keys automatically", () => {
  const result = applySceneRecipe(baseScene(), "comparison-split", { x: 960, y: 540 });
  assert.ok(result);
  // Two dashed-box steps: the first derives the bare id, the second -2
  // (the comparison-split's explicit "dashed-box-after" wins for its own
  // step — three distinct keys total across the board's two boxes).
  const boxKeys = result.scene.placements.map(placementKey).filter((k) => k.startsWith("dashed-box"));
  assert.equal(new Set(boxKeys).size, boxKeys.length, "no two boxes share a key");
});

console.log("\n== 5. THE FAIL-CLOSED LAWS ==");
check("a budget burst refuses whole (64 placements)", () => {
  const burst: WhiteboardSceneRecipeSpec = {
    id: "burst-board",
    label: "Burst",
    intent: "More steps than the board speaks.",
    steps: Array.from({ length: 100 }, (_, i) => ({
      assetId: "coin",
      dx: (i % 10) * 60,
      dy: Math.floor(i / 10) * 60,
      group: { id: "coins", role: "data" as const, importance: "detail" as const },
    })),
    footprint: { w: 600, h: 600 },
  };
  assert.equal(applyRecipeSpec(baseScene(), burst, { x: 100, y: 100, scale: 1, rotateDeg: 0 }), null, "100 coins exceed the 64-placement budget");
});
check("an explicit placementId collision refuses (fail-closed)", () => {
  const scene = baseScene();
  scene.placements.push({ assetId: "coin", placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 } });
  const colliding: WhiteboardSceneRecipeSpec = {
    id: "colliding",
    label: "Colliding",
    intent: "Names a taken key.",
    steps: [{ assetId: "clock", placementId: "coin", group: { id: "g", role: "data", importance: "detail" } }],
    footprint: { w: 100, h: 100 },
  };
  assert.equal(applyRecipeSpec(scene, colliding, { x: 300, y: 300, scale: 1, rotateDeg: 0 }), null, "the taken key refuses");
});
check("a junk spec shape refuses (both/neither, junk cluster id, junk placementId)", () => {
  const both: WhiteboardSceneRecipeSpec = {
    id: "both", label: "B", intent: "Names both.",
    steps: [{ assetId: "coin", compoundId: "smart-farm-system", group: { id: "g", role: "data", importance: "detail" } }],
    footprint: { w: 100, h: 100 },
  };
  assert.equal(applyRecipeSpec(baseScene(), both, { x: 0, y: 0, scale: 1, rotateDeg: 0 }), null);
  const junkCluster: WhiteboardSceneRecipeSpec = {
    id: "junk", label: "J", intent: "Junk cluster id.",
    steps: [{ assetId: "coin", group: { id: "bad -- id", role: "data", importance: "detail" } }],
    footprint: { w: 100, h: 100 },
  };
  assert.equal(applyRecipeSpec(baseScene(), junkCluster, { x: 0, y: 0, scale: 1, rotateDeg: 0 }), null);
  const junkPlacement: WhiteboardSceneRecipeSpec = {
    id: "junkp", label: "JP", intent: "Junk placementId.",
    steps: [{ assetId: "coin", placementId: "bad::id", group: { id: "g", role: "data", importance: "detail" } }],
    footprint: { w: 100, h: 100 },
  };
  assert.equal(applyRecipeSpec(baseScene(), junkPlacement, { x: 0, y: 0, scale: 1, rotateDeg: 0 }), null);
});

console.log("\n== 6. THE GEOMETRY + PURITY LAWS ==");
check("the recipe's scale multiplies the step offsets and the step scales", () => {
  const result = applySceneRecipe(baseScene(), "stakeholder-map", { x: 100, y: 100, scale: 2 });
  assert.ok(result);
  // The ground-line step sits at dy=240 → 100 + 240*2 = 580.
  const ground = result.scene.placements.find((pl) => pl.assetId === "ground-line");
  assert.ok(ground);
  assert.equal(ground.placement.y, 100 + 240 * 2);
  assert.equal(ground.placement.x, 100);
});
check("added placements carry sequential draw orders continuing the scene", () => {
  const scene = baseScene();
  scene.placements.push(
    { assetId: "coin", placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 } },
    { assetId: "clock", placement: { x: 300, y: 100, scale: 1, rotateDeg: 0 } }
  );
  const result = applySceneRecipe(scene, "process-lane", { x: 960, y: 540 });
  assert.ok(result);
  const orders = result.scene.placements.map((pl) => pl.order);
  assert.deepEqual([...orders].sort((a, b) => a - b), orders, "the draw order is dense ascending");
  assert.deepEqual([...new Set(orders)].sort((a, b) => a - b), Array.from(orders.keys()), "the house renumber law holds (0..n-1)");
});
check("the applier is deterministic (same inputs → the same board)", () => {
  const a = applySceneRecipe(baseScene(), "stakeholder-map", { x: 960, y: 540 });
  const b = applySceneRecipe(baseScene(), "stakeholder-map", { x: 960, y: 540 });
  assert.ok(a && b);
  assert.equal(JSON.stringify(a), JSON.stringify(b), "byte for byte");
});
check("the stamps ride reality: every cluster member is placed", () => {
  for (const id of SCENE_RECIPE_IDS) {
    const result = applySceneRecipe(baseScene(), id, { x: 960, y: 540 });
    assert.ok(result);
    const placed = new Set(result.scene.placements.map(placementKey));
    for (const [key, meta] of Object.entries(result.scene.semanticGroups ?? {})) {
      for (const m of meta.members) {
        assert.ok(placed.has(m), `${id}'s cluster "${key}" member "${m}" must be placed`);
      }
    }
  }
});

console.log(`\nwhiteboard-scene-recipes: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
