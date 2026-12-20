// GFX-05B — the SECOND generalization fixture: "How a battery powers a lamp".
//
// A different subject, different text lengths and different asset
// proportions through the SAME public compiler seam (compileVisualProduction)
// with its OWN small registry — no solar assets, no benchmark-specific
// branches. The layout/QA/typography laws must hold for a subject the
// compiler has never seen: a battery, two wires, a lamp, and the cause-
// and-effect payoff (the lamp lights when the circuit closes).
//
// PURE — a pure function returning a fresh plan + registry each call.
// ---------------------------------------------------------------------------
import { createAssetRegistry, type AssetRegistry } from "../asset-registry";
import type { AssetDefinition, SceneSpec, SemanticProductionPlan } from "../contracts";
import { anchor, group, path, roundRect } from "../assets/vector";
import { defaultArtDirection } from "../style-bible";
import { groundShadow } from "../assets/environment";
import { dcCable, energyPellet, lamp } from "../assets/energy/electrical";

const PROVENANCE = {
  author: "GFX-05B authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

const FPS = 24;

/** The battery — an upright cell with terminal caps, a charge glyph and a
 *  label plate (an original fixture-pack asset; no solar-family import). */
function battery(id: string): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -70, y: -160, width: 140, height: 168 },
    semanticTags: ["energy", "battery"],
    root: group(`${id}/battery`, [
      path(`${id}/body`, roundRect(-56, -140, 112, 148, 12), { fill: "@solarSurface:light:0.3", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/cap-top`, roundRect(-18, -158, 36, 20, 4), { fill: "@outline:light:0.42", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/terminal-plus`, roundRect(20, -158, 26, 20, 4), { fill: "@chargeAccent", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/terminal-minus`, roundRect(-46, -158, 26, 20, 4), { fill: "@outline:light:0.4", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/plate`, roundRect(-40, -100, 80, 44, 6), { fill: "@building:light:0.3", stroke: "@outline:light:0.4", strokeWidth: 3 }),
      path(`${id}/charge-glyph`, [
        { cmd: "M", coords: [4, -96] },
        { cmd: "L", coords: [-10, -72] },
        { cmd: "L", coords: [0, -72] },
        { cmd: "L", coords: [-4, -58] },
        { cmd: "L", coords: [12, -80] },
        { cmd: "L", coords: [2, -80] },
        { cmd: "L", coords: [10, -96] },
        { cmd: "Z", coords: [] },
      ], { fill: "@sunlight" }),
    ], ["energy"]),
    anchors: [
      anchor("plus", [33, -148], [1, -0.2]),
      anchor("minus", [-33, -148], [-1, -0.2]),
      anchor("center", [0, -66]),
    ],
    provenance: PROVENANCE,
  };
}

/** The table the lamp stands on (the ground contact). */
function tableTop(id: string): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -320, y: -30, width: 1640, height: 40 },
    semanticTags: ["environment", "table"],
    root: group(`${id}/table`, [
      path(`${id}/top`, roundRect(0, -26, 1600, 26, 8), { fill: "@building:dark:0.24", stroke: "@outline", strokeWidth: 3.5 }),
    ], ["environment"]),
    anchors: [anchor("center", [800, -13])],
    provenance: PROVENANCE,
  };
}

export function batteryLampRegistry(): AssetRegistry {
  const registry = createAssetRegistry();
  registry.register(groundShadow("env/shadow", 150, 22));
  registry.register(tableTop("env/table"));
  registry.register(battery("energy/battery"));
  registry.register(dcCable("energy/wire-a", [0, 0], [400, 0]));
  registry.register(lamp("house/lamp", 1.1));
  registry.register(energyPellet("energy/pellet"));
  return registry;
}

export function batteryLampPlan(registry: AssetRegistry): SemanticProductionPlan {
  const batteryAsset = registry.get("energy/battery");
  if (batteryAsset === undefined) throw new Error("batteryLampPlan: the registry lacks energy/battery");
  const plus = batteryAsset.anchors.find((a) => a.id === "plus")?.position ?? [33, -148];
  const minus = batteryAsset.anchors.find((a) => a.id === "minus")?.position ?? [-33, -148];

  const BAT_POS: [number, number] = [500, 900];
  const batWorld = (p: readonly [number, number]): [number, number] => [BAT_POS[0] + p[0], BAT_POS[1] + p[1]];
  const plusW = batWorld(plus);
  const minusW = batWorld(minus);
  const LAMP_POS: [number, number] = [1350, 900];

  const scene: SceneSpec = {
    id: "battery-lamp",
    title: "How a battery powers a lamp",
    archetype: "process-flow",
    durationFrames: 96,
    background: "@sky",
    narrative: "A battery's stored energy pushes current through a closed circuit — the lamp lights the moment the loop closes.",
    beatIds: ["bl-battery", "bl-circuit", "bl-light", "bl-hold"],
    instances: [
      { id: "bg-shadow", semanticId: "shadow", assetId: "env/shadow", position: [900, 920], scale: [3, 1], rotationDeg: 0, layer: 2, depth: "midground" },
      { id: "bg-table", semanticId: "table", assetId: "env/table", position: [100, 930], scale: [1, 1], rotationDeg: 0, layer: 3, depth: "midground" },
      { id: "battery", semanticId: "battery", assetId: "energy/battery", position: BAT_POS, scale: [1.3, 1.3], rotationDeg: 0, layer: 6, depth: "foreground" },
      { id: "wire-a", semanticId: "cable", assetId: "energy/wire-a", position: plusW, scale: [Math.hypot(1310 - plusW[0], 795 - plusW[1]) / 400, Math.hypot(1310 - plusW[0], 795 - plusW[1]) / 400], rotationDeg: (Math.atan2(795 - plusW[1], 1310 - plusW[0]) * 180) / Math.PI, layer: 5, depth: "foreground" },
      { id: "wire-b", semanticId: "cable", assetId: "energy/wire-a", position: minusW, scale: [Math.hypot(1330 - minusW[0], 875 - minusW[1]) / 400, Math.hypot(1330 - minusW[0], 875 - minusW[1]) / 400], rotationDeg: (Math.atan2(875 - minusW[1], 1330 - minusW[0]) * 180) / Math.PI, layer: 5, depth: "foreground" },
      { id: "lamp", semanticId: "lamp", assetId: "house/lamp", position: LAMP_POS, scale: [1.3, 1.3], rotationDeg: 0, layer: 7, depth: "foreground" },
      { id: "pellet-1", semanticId: "pellet", assetId: "energy/pellet", position: [700, 800], scale: [1, 1], rotationDeg: 0, layer: 9, depth: "foreground" },
      { id: "pellet-2", semanticId: "pellet", assetId: "energy/pellet", position: [1000, 780], scale: [1, 1], rotationDeg: 0, layer: 9, depth: "foreground" },
    ],
    events: [
      { id: "battery-in", targetId: "battery", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 14, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "wire-a-draw", targetId: "wire-a", property: "progress", from: 0, to: 1, startFrame: 12, durationFrames: 22, easing: "entrance", dependencies: ["battery-in"], purpose: "entrance" },
      { id: "wire-b-draw", targetId: "wire-b", property: "progress", from: 0, to: 1, startFrame: 18, durationFrames: 22, easing: "entrance", dependencies: ["battery-in"], purpose: "entrance" },
      { id: "lamp-in", targetId: "lamp", property: "opacity", from: 0, to: 1, startFrame: 36, durationFrames: 12, easing: "entrance", dependencies: ["wire-a-draw"], purpose: "entrance" },
      { id: "p1-in", targetId: "pellet-1", property: "opacity", from: 0, to: 1, startFrame: 44, durationFrames: 6, easing: "entrance", dependencies: ["lamp-in"], purpose: "entrance" },
      { id: "p1-ride", targetId: "pellet-1", property: "position.x", from: 700, to: 1290, startFrame: 50, durationFrames: 20, easing: "linear", dependencies: ["p1-in"], purpose: "energy-flow" },
      { id: "p1-out", targetId: "pellet-1", property: "opacity", from: 1, to: 0, startFrame: 70, durationFrames: 5, easing: "exit", dependencies: ["p1-ride"], purpose: "exit" },
      { id: "p2-in", targetId: "pellet-2", property: "opacity", from: 0, to: 1, startFrame: 52, durationFrames: 6, easing: "entrance", dependencies: ["lamp-in"], purpose: "entrance" },
      { id: "p2-ride", targetId: "pellet-2", property: "position.x", from: 1000, to: 620, startFrame: 58, durationFrames: 20, easing: "linear", dependencies: ["p2-in"], purpose: "energy-flow" },
      { id: "p2-out", targetId: "pellet-2", property: "opacity", from: 1, to: 0, startFrame: 78, durationFrames: 5, easing: "exit", dependencies: ["p2-ride"], purpose: "exit" },
      // THE PAYOFF: the loop is closed and the lamp lights.
      { id: "lamp-pop", targetId: "lamp", property: "scale", from: 1, to: 1.1, startFrame: 76, durationFrames: 12, easing: "entrance", dependencies: ["p1-ride"], purpose: "emphasis" },
    ],
    labels: [
      { id: "bl-title", text: "How a battery powers a lamp", level: "primaryTitle", sizePx: 68, at: [110, 110] },
      { id: "bl-battery", text: "Stored energy", level: "technicalLabel", sizePx: 30, targetId: "battery", preferredSide: "top" },
      { id: "bl-light", text: "The lamp lights", level: "technicalLabel", sizePx: 30, targetId: "lamp", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "establish", kind: "establish", startFrame: 0, durationFrames: 20, targetBounds: { x: 260, y: 560, width: 1560, height: 470 }, occupancy: 0.94 },
        { id: "hold", kind: "hold", startFrame: 20, durationFrames: 76, targetBounds: { x: 260, y: 560, width: 1560, height: 470 }, occupancy: 0.94 },
      ],
    },
  };

  return {
    version: 1,
    id: "battery-lamp-fixture",
    title: "How a battery powers a lamp — the second generalization fixture",
    fps: FPS,
    width: 1920,
    height: 1080,
    frameCount: 96,
    entities: [
      { id: "shadow", concept: "the ground shadow", role: "environment", importance: 0.1, relationships: [] },
      { id: "table", concept: "the table", role: "environment", importance: 0.2, relationships: [] },
      { id: "battery", concept: "the battery", role: "subject", importance: 0.95, relationships: [{ targetId: "lamp", kind: "powers" }] },
      { id: "cable", concept: "the wires", role: "energy", importance: 0.6, relationships: [{ targetId: "lamp", kind: "connects" }] },
      { id: "lamp", concept: "the lamp", role: "support", importance: 0.8, relationships: [{ targetId: "battery", kind: "powered-by" }] },
      { id: "pellet", concept: "the current indicator", role: "annotation", importance: 0.4, relationships: [] },
    ],
    beats: [
      { id: "bl-battery", objective: "A battery holds stored energy", entityIds: ["battery"], action: "reveal the battery", durationFrames: 14, dependencies: [] },
      { id: "bl-circuit", objective: "Wires close the loop to the lamp", entityIds: ["cable", "lamp"], action: "draw the circuit", durationFrames: 36, dependencies: ["bl-battery"] },
      { id: "bl-light", objective: "Current flows and the lamp lights", entityIds: ["pellet", "lamp"], action: "ride the current and light the lamp", durationFrames: 32, dependencies: ["bl-circuit"] },
      { id: "bl-hold", objective: "The cause and effect holds", entityIds: ["lamp", "battery"], action: "hold the lit lamp", durationFrames: 14, dependencies: ["bl-light"] },
    ],
    scenes: [scene],
    continuity: [],
    styleRef: "gfx05-house-baseline",
    qaAllowPrefixPairs: [
      ["wire-", "wire-"],
      ["wire-", "battery."],
      ["wire-", "lamp."],
      ["wire-", "table."],
      ["wire-", "shadow."],
      ["pellet.", "wire-"],
      ["pellet.", "table."],
      ["pellet.", "lamp."],
      ["pellet.", "shadow."],
      ["lamp.", "table."],
      ["battery.", "table."],
      ["battery.", "shadow."],
      ["lamp.", "shadow."],
      ["shadow.", "table."],
    ],
  };
}

/** The fixture pins the shared art direction (the import stays honest). */
export const batteryLampStyle = defaultArtDirection;
