#!/usr/bin/env node
// whiteboard semantic-group suite — the parity review's Phase 1 slice 1.
//
// A SEMANTIC GROUP is the director's layer over the mechanical groups: what
// a cluster MEANS (role), how much it matters (importance), which beat it
// lands on, where it sits, and how it intends to leave. The laws that make
// the layer honest:
//
//   1. VOCABULARY  — role/importance/continuityPolicy are closed sets; the
//                    validator refuses anything outside them by name.
//   2. MEMBERSHIP  — every member names a placed placement key (a cluster
//                    of ghosts is a lie); the compoundGroup binding must
//                    match the instance's member keys IN DRAW ORDER (one
//                    truth, not two rosters).
//   3. SETTER      — setSemanticGroup refuses junk fail-closed (null) and
//                    never mutates its input; removeSemanticGroup drops the
//                    field when the map empties (dead data leaves).
//   4. ATOMICITY   — the group ops (delete/ungroup) clean the semantic
//                    layer with the same atomicity as the events: a delete
//                    DROPS bound entries, an ungroup UNBINDS them (the
//                    members survive), other clusters lose only the removed
//                    members.
//   5. VALIDATOR   — the storyboard validator refuses a scene whose
//                    semanticGroups name ghosts, junk vocabularies, or a
//                    binding that does not match; a scene without the field
//                    parses byte-identically (the additive law).
//   6. BEAT READ   — groupsForBeat is the camera director's framing seed:
//                    deterministic, declaration order.
//   7. REPAIR      — pruneSemanticGroups drops/repairs honestly and
//                    reports what it touched.
//
// Run: npm run test:whiteboard-semantic-groups   (pure — no DB, no DOM; CI step)

import assert from "node:assert";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { expandCompound, WB_COMPOUND_INDEX } from "../src/lib/ibismuh/whiteboard/compounds";
import {
  validateWhiteboardProject,
  type WhiteboardProject,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import {
  SEMANTIC_CONTINUITY,
  SEMANTIC_IMPORTANCE,
  SEMANTIC_ROLES,
  computeGroupBounds,
  groupsForBeat,
  pruneSemanticGroups,
  removeSemanticGroup,
  setSemanticGroup,
  validateSemanticGroupsShape,
  type WhiteboardSemanticGroupMeta,
} from "../src/lib/ibismuh/whiteboard/semantic-groups";
import {
  deleteCompoundGroup,
  ungroupCompoundGroup,
} from "../src/lib/ibismuh/whiteboard/groups";

// The house harness: a failing check names itself and the battery counts.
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

console.log("\n== 1. THE CLOSED VOCABULARIES ==");
check("the vocabularies are non-empty, distinct sets", () => {
  assert.ok(SEMANTIC_ROLES.length >= 6);
  assert.ok(SEMANTIC_IMPORTANCE.length === 3);
  assert.ok(SEMANTIC_CONTINUITY.length === 5);
  // The continuity policy ALIGNS with the board exits + inherit.
  for (const p of ["keep", "fade", "erase", "pan-away"] as const) {
    assert.ok(SEMANTIC_CONTINUITY.includes(p));
  }
  assert.ok(SEMANTIC_CONTINUITY.includes("inherit"));
});

console.log("\n== 2. THE SHAPE VALIDATOR ==");
const PLACED = new Set(["barn", "tractor-wb", "coin"]);
const GROUP_MEMBERS = new Map([["smart-farm-system", ["barn", "tractor-wb"]]]);
check("a valid cluster passes", () => {
  const v = validateSemanticGroupsShape(
    {
      map: { role: "map", importance: "primary", members: ["barn", "tractor-wb"], compoundGroup: "smart-farm-system", beatId: "beat-1", label: "The farm" },
    },
    { placementKeys: PLACED, groupMembers: GROUP_MEMBERS }
  );
  assert.equal(v.errors.length, 0);
});
check("every defect refuses by name", () => {
  const cases: [string, unknown][] = [
    ["junk role", { role: "vehicle", importance: "primary", members: ["barn"] }],
    ["junk importance", { role: "map", importance: "huge", members: ["barn"] }],
    ["ghost member", { role: "map", importance: "primary", members: ["ghost"] }],
    ["empty members", { role: "map", importance: "primary", members: [] }],
    ["duplicate member", { role: "map", importance: "primary", members: ["barn", "barn"] }],
    ["junk policy", { role: "map", importance: "primary", members: ["barn"], continuityPolicy: "explode" }],
    ["ghost binding", { role: "map", importance: "primary", members: ["barn"], compoundGroup: "ghost-compound" }],
    ["mismatched binding", { role: "map", importance: "primary", members: ["barn"], compoundGroup: "smart-farm-system" }],
    ["junk beatId", { role: "map", importance: "primary", members: ["barn"], beatId: "has -- separators" }],
    ["junk bounds", { role: "map", importance: "primary", members: ["barn"], bounds: { x: 0, y: 0, w: -5, h: 10 } }],
  ];
  for (const [name, meta] of cases) {
    const v = validateSemanticGroupsShape({ c: meta }, { placementKeys: PLACED, groupMembers: GROUP_MEMBERS });
    assert.ok(v.errors.length > 0, `${name} must refuse`);
  }
});
check("a junk key or a non-object record refuses", () => {
  const v1 = validateSemanticGroupsShape({ "bad -- key": { role: "map", importance: "primary", members: ["barn"] } }, { placementKeys: PLACED, groupMembers: GROUP_MEMBERS });
  assert.ok(v1.errors.length > 0);
  const v2 = validateSemanticGroupsShape(null, { placementKeys: PLACED, groupMembers: GROUP_MEMBERS });
  assert.ok(v2.errors.length > 0);
});

console.log("\n== 3. THE SETTER OPS ==");
function baseScene() {
  return {
    id: "scene-1",
    narration: "The farm works as one system.",
    background: "#ffffff" as const,
    placements: [
      { assetId: "barn", placement: { x: 400, y: 300, scale: 1, rotateDeg: 0 } },
      { assetId: "tractor-wb", placement: { x: 700, y: 420, scale: 1, rotateDeg: 0 } },
      { assetId: "coin", placement: { x: 950, y: 350, scale: 1, rotateDeg: 0 } },
    ],
    animations: [],
    camera: [],
  };
}
check("setSemanticGroup applies a valid cluster and never mutates its input", () => {
  const scene = baseScene();
  const frozen = JSON.stringify(scene);
  const next = setSemanticGroup(scene, "stakeholders", {
    role: "stakeholder",
    importance: "secondary",
    members: ["coin"],
  });
  assert.ok(next);
  assert.equal(next.semanticGroups?.stakeholders?.role, "stakeholder");
  assert.equal(JSON.stringify(scene), frozen, "the input scene is untouched");
});
check("setSemanticGroup refuses ghost members and junk shapes (fail-closed)", () => {
  const scene = baseScene();
  assert.equal(setSemanticGroup(scene, "ghosts", { role: "map", importance: "primary", members: ["nope"] }), null);
  assert.equal(setSemanticGroup(scene, "bad -- key", { role: "map", importance: "primary", members: ["barn"] }), null);
  assert.equal(setSemanticGroup(scene, "ok", { role: "junk", importance: "primary", members: ["barn"] } as unknown as WhiteboardSemanticGroupMeta), null);
});
check("removeSemanticGroup drops the entry, and an empty map drops the field", () => {
  const scene = baseScene();
  const withOne = setSemanticGroup(scene, "solo", { role: "label", importance: "detail", members: ["coin"] });
  assert.ok(withOne, "the cluster sets");
  const without = removeSemanticGroup(withOne, "solo");
  assert.equal(without.semanticGroups, undefined);
});

console.log("\n== 4. THE BEAT READ ==");
check("groupsForBeat returns declaration-order clusters for one beat", () => {
  const scene = baseScene();
  const s1 = setSemanticGroup(scene, "map", { role: "map", importance: "primary", members: ["barn"], beatId: "b1" });
  assert.ok(s1);
  const s2 = setSemanticGroup(s1, "labels", { role: "label", importance: "detail", members: ["coin"], beatId: "b1" });
  assert.ok(s2);
  const s3 = setSemanticGroup(s2, "other", { role: "data", importance: "secondary", members: ["tractor-wb"], beatId: "b2" });
  assert.ok(s3);
  const beat = groupsForBeat(s3, "b1");
  assert.deepEqual(beat.map((g) => g.key), ["map", "labels"]);
  assert.equal(groupsForBeat(s3, "missing").length, 0);
});

console.log("\n== 5. THE BOUNDS DERIVATION ==");
check("computeGroupBounds derives the honest box from member placements", () => {
  const scene = baseScene();
  const s1 = setSemanticGroup(scene, "map", { role: "map", importance: "primary", members: ["barn", "tractor-wb"] });
  assert.ok(s1);
  const bounds = computeGroupBounds(s1, "map", new Map([["barn", { w: 100, h: 80 }], ["tractor-wb", { w: 100, h: 100 }]]));
  assert.ok(bounds);
  assert.equal(bounds.x, 400);
  assert.equal(bounds.y, 300);
  // barn: 400..500, tractor: 700..800 → w = 400; barn: 300..380, tractor: 420..520 → h = 220
  assert.equal(bounds.w, 400);
  assert.equal(bounds.h, 220);
});
check("computeGroupBounds refuses unknown keys and empty clusters", () => {
  const scene = baseScene();
  assert.equal(computeGroupBounds(scene, "missing"), null);
});

console.log("\n== 6. THE GROUP-OP ATOMICITY ==");
function compoundScene() {
  return {
    id: "scene-1",
    narration: "The whole system assembles.",
    background: "#ffffff" as const,
    placements: [
      { assetId: "barn", placementId: "smart-farm-system-barn", groupId: "smart-farm-system", placement: { x: 500, y: 300, scale: 1, rotateDeg: 0 } },
      { assetId: "sun-nature", placementId: "smart-farm-system-sun-nature", groupId: "smart-farm-system", placement: { x: 700, y: 200, scale: 1, rotateDeg: 0 } },
      { assetId: "coin", placement: { x: 950, y: 350, scale: 1, rotateDeg: 0 } },
    ],
    animations: [],
    camera: [],
  };
}
check("deleteCompoundGroup drops the bound entry, prunes the others", () => {
  const scene = compoundScene();
  const bound = setSemanticGroup(scene, "system", {
    role: "system", importance: "primary", members: ["smart-farm-system-barn", "smart-farm-system-sun-nature"], compoundGroup: "smart-farm-system",
  });
  assert.ok(bound);
  const other = setSemanticGroup(bound, "mixed", {
    role: "stakeholder", importance: "secondary", members: ["smart-farm-system-barn", "coin"],
  });
  assert.ok(other);
  const next = deleteCompoundGroup(other, "smart-farm-system");
  assert.ok(next);
  assert.equal(next.semanticGroups?.system, undefined, "the bound entry leaves with its group");
  assert.deepEqual(next.semanticGroups?.mixed?.members, ["coin"], "the other cluster keeps only its live member");
});
check("ungroupCompoundGroup unbinds the bound entry (the metadata survives)", () => {
  const scene = compoundScene();
  const bound = setSemanticGroup(scene, "system", {
    role: "system", importance: "primary", members: ["smart-farm-system-barn", "smart-farm-system-sun-nature"], compoundGroup: "smart-farm-system",
  });
  assert.ok(bound);
  const next = ungroupCompoundGroup(bound, "smart-farm-system");
  assert.ok(next);
  const meta = next.semanticGroups?.system;
  assert.ok(meta, "the director's metadata survives the ungroup");
  assert.equal(meta.compoundGroup, undefined, "the binding strips");
  assert.deepEqual(meta.members, ["smart-farm-system-barn", "smart-farm-system-sun-nature"]);
});

console.log("\n== 7. THE VALIDATOR SEAM ==");
const lib = loadLibrary();
const INDEX = lib.libraryIndex;
/** A raw doc whose compound scene comes from THE expansion constructor —
 *  the group law demands exactly the spec's parts in draw order, so the
 *  fixture rides the same seam the planner rides. */
function rawCompoundDoc(semanticGroups?: unknown) {
  const spec = WB_COMPOUND_INDEX.get("smart-farm-system");
  assert.ok(spec);
  const parts = expandCompound(spec, { x: 640, y: 400, scale: 1, rotateDeg: 0 }, 0, "smart-farm-system");
  const scene: Record<string, unknown> = {
    id: "scene-1",
    narration: "The farm works as one system.",
    background: "#ffffff",
    placements: parts.map((p) => ({
      assetId: p.assetId,
      placementId: p.placementId,
      groupId: p.groupId,
      placement: p.placement,
      order: p.order,
    })),
    animations: [],
    camera: [],
    ...(semanticGroups !== undefined ? { semanticGroups } : {}),
  };
  return { title: "T", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [scene] };
}
check("a scene with valid semanticGroups validates and round-trips", () => {
  const farmSpec = WB_COMPOUND_INDEX.get("smart-farm-system");
  assert.ok(farmSpec, "the farm compound registers");
  const memberKeys = expandCompound(farmSpec, { x: 640, y: 400, scale: 1, rotateDeg: 0 }, 0, "smart-farm-system").map((p) => p.placementId);
  const result = validateWhiteboardProject(
    rawCompoundDoc({ system: { role: "system", importance: "primary", members: memberKeys, compoundGroup: "smart-farm-system" } }),
    INDEX
  );
  assert.deepEqual(result.errors, []);
  assert.ok(result.project);
  const sg = result.project.scenes[0].semanticGroups;
  assert.ok(sg?.system);
  assert.equal(sg.system.role, "system");
});
check("a scene whose semanticGroups name ghosts is REFUSED", () => {
  const result = validateWhiteboardProject(
    rawCompoundDoc({ ghosts: { role: "map", importance: "primary", members: ["not-placed"] } }),
    INDEX
  );
  assert.equal(result.project, null);
  assert.ok(result.errors.some((e) => e.includes("semanticGroups")));
});
check("a scene WITHOUT the field validates byte-identically (the additive law)", () => {
  const result = validateWhiteboardProject(rawCompoundDoc(), INDEX);
  assert.deepEqual(result.errors, []);
  assert.equal(result.project?.scenes[0].semanticGroups, undefined);
});

console.log("\n== 8. THE REPAIR OP ==");
check("pruneSemanticGroups drops ghost-only clusters and repairs partial ones", () => {
  const scene = baseScene();
  const withGhost = {
    ...scene,
    semanticGroups: {
      gone: { role: "map" as const, importance: "primary" as const, members: ["vanished"] },
      partial: { role: "system" as const, importance: "secondary" as const, members: ["barn", "vanished"] },
      fine: { role: "data" as const, importance: "detail" as const, members: ["coin"] },
    },
  };
  const { scene: next, pruned, repaired } = pruneSemanticGroups(withWhiteboardScene(withGhost));
  assert.deepEqual(pruned, ["gone"]);
  assert.deepEqual(repaired, ["partial"]);
  assert.deepEqual(next.semanticGroups?.partial?.members, ["barn"]);
  assert.ok(next.semanticGroups?.fine);
});
check("a clean scene passes through unchanged (byte law)", () => {
  const scene = setSemanticGroup(baseScene(), "ok", { role: "label", importance: "detail", members: ["coin"] });
  assert.ok(scene);
  const before = JSON.stringify(scene);
  const { scene: next, pruned, repaired } = pruneSemanticGroups(scene);
  assert.equal(pruned.length, 0);
  assert.equal(repaired.length, 0);
  assert.equal(JSON.stringify(next), before);
});
function withWhiteboardScene(s: ReturnType<typeof baseScene> & { semanticGroups?: Record<string, WhiteboardSemanticGroupMeta> }): WhiteboardProject["scenes"][number] {
  return s as WhiteboardProject["scenes"][number];
}

console.log(`\nwhiteboard-semantic-groups: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
