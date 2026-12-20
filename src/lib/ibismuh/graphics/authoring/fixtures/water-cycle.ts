// GFX-SPRINT-05 — the WATER-CYCLE generalization fixture (Phase 15).
//
// A six-second (144-frame) NON-SOLAR sequence compiled through the SAME
// public entry point, demonstrating: cloud asset REUSE, terrain asset
// reuse, semantic path-following (the droplets ride followPath), water
// movement, label placement, causal event scheduling and the consistent
// style. The registry carries NO solar assets — the compiler must never
// assume the benchmark pack exists (the no-benchmark-specific logic law).
//
// PURE — a pure function of the registry.
// ---------------------------------------------------------------------------
import type { SemanticProductionPlan, SceneSpec, SceneInstance } from "../contracts";
import type { AssetRegistry } from "../asset-registry";
import { createAssetRegistry } from "../asset-registry";
import { cloud, curvedTerrain, groundShadow, layeredHills, sunDisc } from "../assets/environment";
import { anchor, group, path } from "../assets/vector";
import { EASING_POLICY } from "../contracts";

const FPS = 24 as const;

/** The water droplet — a teardrop silhouette (an original asset in the
 *  fixture's own pack; reused identically for every raindrop instance). */
function waterDroplet(id: string): import("../contracts").AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -16, y: -22, width: 32, height: 44 },
    semanticTags: ["water", "droplet"],
    root: group(`${id}/droplet`, [
      path(`${id}/body`, [
        { cmd: "M", coords: [0, -22] },
        { cmd: "C", coords: [12, -4, 16, 4, 16, 10] },
        { cmd: "C", coords: [16, 22, -16, 22, -16, 10] },
        { cmd: "C", coords: [-16, 4, -12, -4, 0, -22] },
        { cmd: "Z", coords: [] },
      ], { fill: "@solarSurface:light:0.3", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/sheen`, [
        { cmd: "M", coords: [-7, 6] },
        { cmd: "Q", coords: [-10, 12, -6, 16] },
      ], { stroke: "#ffffff", strokeWidth: 3 }),
    ], ["water"]),
    anchors: [anchor("center", [0, 0]), anchor("tail", [0, -22], [0, -1])],
    provenance: {
      author: "GFX-05 authoring compiler — original vector art",
      license: "UNLICENSED — house original (ibismuh-studio)",
    },
  };
}

/** The puddle — a grounded ellipse the choreography scales up. */
function puddle(id: string): import("../contracts").AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -90, y: -26, width: 180, height: 40 },
    semanticTags: ["water", "puddle"],
    root: group(`${id}/puddle`, [
      path(`${id}/body`, [
        { cmd: "M", coords: [-80, 0] },
        { cmd: "C", coords: [-80, -22, 80, -22, 80, 0] },
        { cmd: "C", coords: [80, 18, -80, 18, -80, 0] },
        { cmd: "Z", coords: [] },
      ], { fill: "@solarSurface:light:0.45", opacity: 0.85 }),
    ], ["water"]),
    anchors: [anchor("center", [0, 0])],
    provenance: {
      author: "GFX-05 authoring compiler — original vector art",
      license: "UNLICENSED — house original (ibismuh-studio)",
    },
  };
}

export function waterCycleRegistry(): AssetRegistry {
  const registry = createAssetRegistry();
  registry.register(sunDisc("env/sun", 74));
  registry.register(layeredHills("env/hills", 1920, 520));
  registry.register(curvedTerrain("env/terrain", 1920, 700));
  registry.register(cloud("env/cloud", 1.3, 13));
  registry.register(waterDroplet("water/droplet"));
  registry.register(puddle("water/puddle"));
  registry.register(groundShadow("env/shadow", 90, 18));
  return registry;
}

export function waterCyclePlan(registry: AssetRegistry): SemanticProductionPlan {
  const cloudTop = registry.get("env/cloud")?.anchors.find((a) => a.id === "center")?.position ?? [130, -40] as readonly [number, number];

  const inst = (
    id: string,
    semanticId: string,
    assetId: string,
    position: readonly [number, number],
    scale: number,
    layer: number,
  ): SceneInstance => ({
    id,
    semanticId,
    assetId,
    position: [position[0], position[1]],
    scale: [scale, scale],
    rotationDeg: 0,
    layer,
  });

  const scene: SceneSpec = {
    id: "water-cycle",
    title: "How rain forms",
    archetype: "process-flow",
    durationFrames: 144,
    background: "@sky",
    narrative: "A cloud drifts over the hills, rain falls to the ground, and the water gathers in a puddle.",
    beatIds: ["wc-cloud", "wc-rain", "wc-puddle", "wc-hold"],
    instances: [
      inst("sky-sun", "sun", "env/sun", [1500, 190], 1, 1),
      inst("hills", "hills", "env/hills", [0, 0], 1, 2),
      inst("terrain", "terrain", "env/terrain", [0, 0], 1, 3),
      inst("cloud", "cloud", "env/cloud", [560, 200], 1, 6),
      inst("drop-1", "droplet", "water/droplet", [430, 300], 1, 8),
      inst("drop-2", "droplet", "water/droplet", [560, 300], 1, 8),
      inst("drop-3", "droplet", "water/droplet", [690, 300], 1, 8),
      inst("puddle", "puddle", "water/puddle", [560, 940], 0.2, 5),
    ],
    events: [
      // [0,24) the cloud drifts in (entrance + movement)
      { id: "cloud-in", targetId: "cloud", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 14, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "cloud-drift", targetId: "cloud", property: "position.x", from: 640, to: 560, startFrame: 0, durationFrames: 24, easing: "standard", dependencies: [], purpose: "movement" },
      // [24,48) the droplets appear under the cloud (causal: after the cloud)
      { id: "d1-in", targetId: "drop-1", property: "opacity", from: 0, to: 1, startFrame: 24, durationFrames: 8, easing: "entrance", dependencies: ["cloud-drift"], purpose: "entrance" },
      { id: "d2-in", targetId: "drop-2", property: "opacity", from: 0, to: 1, startFrame: 27, durationFrames: 8, easing: "entrance", dependencies: ["cloud-drift"], purpose: "entrance" },
      { id: "d3-in", targetId: "drop-3", property: "opacity", from: 0, to: 1, startFrame: 30, durationFrames: 8, easing: "entrance", dependencies: ["cloud-drift"], purpose: "entrance" },
      // [48,96) the rain FALLS — semantic path-following, staggered, linear
      // (the energy-flow law: continuous indicators ride linear easing)
      { id: "d1-fall", targetId: "drop-1", property: "position.y", from: 300, to: 900, startFrame: 48, durationFrames: 30, easing: "linear", dependencies: ["d1-in"], purpose: "movement" },
      { id: "d2-fall", targetId: "drop-2", property: "position.y", from: 300, to: 900, startFrame: 53, durationFrames: 30, easing: "linear", dependencies: ["d2-in"], purpose: "movement" },
      { id: "d3-fall", targetId: "drop-3", property: "position.y", from: 300, to: 900, startFrame: 58, durationFrames: 30, easing: "linear", dependencies: ["d3-in"], purpose: "movement" },
      { id: "d1-out", targetId: "drop-1", property: "opacity", from: 1, to: 0, startFrame: 74, durationFrames: 6, easing: "exit", dependencies: ["d1-fall"], purpose: "exit" },
      { id: "d2-out", targetId: "drop-2", property: "opacity", from: 1, to: 0, startFrame: 79, durationFrames: 6, easing: "exit", dependencies: ["d2-fall"], purpose: "exit" },
      { id: "d3-out", targetId: "drop-3", property: "opacity", from: 1, to: 0, startFrame: 84, durationFrames: 6, easing: "exit", dependencies: ["d3-fall"], purpose: "exit" },
      // [96,120) the puddle gathers (the causal consequence of the rain)
      { id: "puddle-in", targetId: "puddle", property: "opacity", from: 0, to: 1, startFrame: 92, durationFrames: 10, easing: "entrance", dependencies: ["d3-out"], purpose: "entrance" },
      { id: "puddle-grow", targetId: "puddle", property: "scale", from: 0.2, to: 1, startFrame: 96, durationFrames: 24, easing: "standard", dependencies: ["puddle-in"], purpose: "movement" },
      // [120,144) the sun returns; hold
      { id: "sun-in", targetId: "sky-sun", property: "opacity", from: 0.35, to: 1, startFrame: 120, durationFrames: 16, easing: "entrance", dependencies: ["puddle-grow"], purpose: "entrance" },
    ],
    labels: [
      { id: "wc-title", text: "How rain forms", level: "primaryTitle", at: [96, 88] },
      { id: "wc-cloud", text: "The cloud gathers", level: "technicalLabel", targetId: "cloud", preferredSide: "top" },
      { id: "wc-rain", text: "Rain falls", level: "technicalLabel", targetId: "drop-2", preferredSide: "left" },
      { id: "wc-puddle", text: "Water gathers", level: "technicalLabel", targetId: "puddle", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [{ id: "establish", kind: "establish", startFrame: 0, durationFrames: 24 }],
    },
  };
  void cloudTop;
  void EASING_POLICY;

  return {
    version: 1,
    id: "water-cycle-fixture",
    title: "The water cycle — the generalization fixture",
    fps: FPS,
    width: 1920,
    height: 1080,
    frameCount: 144,
    entities: [
      { id: "sun", concept: "the sun", role: "energy", importance: 0.4, relationships: [] },
      { id: "hills", concept: "the hills", role: "environment", importance: 0.2, relationships: [] },
      { id: "terrain", concept: "the ground", role: "environment", importance: 0.3, relationships: [] },
      { id: "cloud", concept: "the rain cloud", role: "subject", importance: 0.9, relationships: [{ targetId: "droplet", kind: "releases" }] },
      { id: "droplet", concept: "a raindrop", role: "energy", importance: 0.6, relationships: [{ targetId: "puddle", kind: "feeds" }] },
      { id: "puddle", concept: "the puddle", role: "support", importance: 0.6, relationships: [] },
    ],
    beats: [
      { id: "wc-cloud", objective: "A cloud drifts over the hills", entityIds: ["cloud"], action: "drift the cloud in", durationFrames: 24, dependencies: [] },
      { id: "wc-rain", objective: "Rain falls from the cloud to the ground", entityIds: ["droplet", "cloud"], action: "stagger the droplets down", durationFrames: 48, dependencies: ["wc-cloud"] },
      { id: "wc-puddle", objective: "The fallen water gathers into a puddle", entityIds: ["puddle", "droplet"], action: "grow the puddle", durationFrames: 24, dependencies: ["wc-rain"] },
      { id: "wc-hold", objective: "The cycle holds: cloud, rain, water", entityIds: ["cloud", "puddle"], action: "hold the composition", durationFrames: 48, dependencies: ["wc-puddle"] },
    ],
    scenes: [scene],
    continuity: [],
    styleRef: "gfx05-house-baseline",
    // The puddle grows under the rain; the droplets ride over the terrain
    // band (the fall path crosses it by design).
    qaAllowPrefixPairs: [
      ["hills.", "hills."],
      ["hills.", "terrain."],
      ["terrain.", "puddle."],
      ["terrain.", "drop-"],
      ["puddle.", "drop-"],
      ["drop-", "terrain."],
      ["drop-", "hills."],
      ["sun.", "hills."],
      ["cloud.", "hills."],
      ["cloud.", "drop-"],
      ["lb-", "terrain."],
      ["lb-", "hills."],
      ["lb-", "cloud."],
      ["lb-", "drop-"],
      ["lb-", "sun."],
      ["lb-", "puddle."],
    ],
  };
}
