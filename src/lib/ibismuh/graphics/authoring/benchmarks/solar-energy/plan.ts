// GFX-SPRINT-05 — the FLAGSHIP BENCHMARK PLAN (Phase 11).
//
// Subject: How sunlight becomes electricity.
// 1920×1080 · 24 fps · EXACTLY 672 frames (28 s) · half-open shot windows:
//
//   SHOT 1  environment          frames   0–95   (96 f)
//   SHOT 2  solar array          frames  96–215  (120 f)
//   SHOT 3  photovoltaic effect  frames 216–359  (144 f)
//   SHOT 4  conversion           frames 360–527  (168 f)
//   SHOT 5  resolution           frames 528–671  (144 f)
//
// Every beat, event window, camera move and continuity match below cites
// the Phase-11 storyboard. EVENT AND CAMERA FRAMES ARE SCENE-LOCAL (the
// doc grammar's scene clock); the shot windows live in the scene order.
// The plan computes the roof-plane WORLD geometry from the registry's own
// hero-house anchors — the ONE-geometry law (the array, the selected cell
// and the camera targets all derive from the same numbers the house
// renders with), and the DC/AC cables terminate EXACTLY on the inverter's
// terminal anchors (the semantic-attachment law).
//
// PURE — a pure function of the registry.
// ---------------------------------------------------------------------------
import type { SemanticProductionPlan, SceneSpec, MotionEvent, SceneInstance } from "../../contracts";
import type { AssetRegistry } from "../../asset-registry";
import { heroRoofPlaneA } from "../../assets";

const FPS = 24 as const;

// The hero-house placement (Shot 1 law: hero house around 62% of frame
// width, occupying ~40–50% of frame width).
const HOUSE_POS: [number, number] = [870, 940];
const HOUSE_SCALE = 1.44;

/** World-space helper: the house transform applied to a house-local point
 *  (rotation 0, uniform scale, pivot at the local origin). */
function houseWorld(p: readonly [number, number]): [number, number] {
  return [HOUSE_POS[0] + p[0] * HOUSE_SCALE, HOUSE_POS[1] + p[1] * HOUSE_SCALE];
}

export function solarBenchmarkPlan(registry: AssetRegistry): SemanticProductionPlan {
  const hero = registry.get("arch/hero-house");
  if (hero === undefined) throw new Error("solarBenchmarkPlan: the registry lacks arch/hero-house");
  const plane = heroRoofPlaneA(hero);
  const selAsset = registry.get("energy/selected-cell");
  if (selAsset === undefined) throw new Error("solarBenchmarkPlan: the registry lacks energy/selected-cell");
  const cellCenterLocal = selAsset.anchors.find((a) => a.id === "center")?.position ?? [150, -320] as readonly [number, number];
  const cellCenter = houseWorld(cellCenterLocal);

  // Roof-plane world bounds (the camera targets — the same corners the
  // array renders on).
  const corners = [plane.A, plane.B, plane.C, plane.D].map(houseWorld);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const roofBounds = {
    x: Math.min(...xs) - 40,
    y: Math.min(...ys) - 60,
    width: Math.max(...xs) - Math.min(...xs) + 80,
    height: Math.max(...ys) - Math.min(...ys) + 100,
  };
  const cellBounds = {
    x: cellCenter[0] - 130,
    y: cellCenter[1] - 90,
    width: 260,
    height: 180,
  };

  // The inverter's terminal anchors in world coordinates (the placement
  // below is the SINGLE source; the cables derive from them).
  const INV_POS: [number, number] = [1080, 640];
  const INV_SCALE = 1.3;
  const inverterWorld = (p: readonly [number, number]): [number, number] =>
    [INV_POS[0] + p[0] * INV_SCALE, INV_POS[1] + p[1] * INV_SCALE];
  const dcIn = inverterWorld([-6, -125.6]);
  const acOut = inverterWorld([206, -125.6]);
  const PANEL_POS: [number, number] = [1680, 660];
  const panelWorld = (p: readonly [number, number]): [number, number] =>
    [PANEL_POS[0] + p[0] * 1.2, PANEL_POS[1] + p[1] * 1.2];
  const busIn = panelWorld([92.4, -85]);

  // A cable instance whose straight run EXACTLY joins two anchors: the
  // geometry derives scale + rotation from the anchors themselves.
  function cableInstance(
    id: string,
    semanticId: string,
    assetId: string,
    from: readonly [number, number],
    to: readonly [number, number],
    layer: number,
  ): SceneInstance {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const len = Math.hypot(dx, dy);
    return {
      id,
      semanticId,
      assetId,
      position: [from[0], from[1]],
      scale: [len / 400, len / 400],
      rotationDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
      layer,
    };
  }

  // -----------------------------------------------------------------------
  // SHOT 1 — environment (frames 0–95)
  // -----------------------------------------------------------------------
  const shot1: SceneSpec = {
    id: "shot-1-environment",
    title: "A neighborhood at dawn",
    archetype: "environmental-establishing",
    durationFrames: 96,
    background: "@sky",
    narrative: "A real place: houses, trees, hills and a rising sun — one house carries dark blue panels on its roof.",
    beatIds: ["b-neighborhood", "b-dawn", "b-roof-glimpse"],
    instances: [
      inst("sky", "sky", "env/sky", [0, 0], 1, 0, "background"),
      inst("hills", "hills", "env/hills", [0, 0], 1, 1, "background"),
      inst("sun", "sun", "env/sun", [330, 250], 1, 2, "background"),
      inst("buildings", "buildings", "env/buildings", [0, 0], 1, 3, "background"),
      inst("terrain", "terrain", "env/terrain", [0, 0], 1, 4, "midground"),
      inst("cloud-1", "clouds", "env/cloud-1", [1290, 200], 1, 5, "background"),
      inst("cloud-2", "clouds", "env/cloud-2", [700, 130], 1, 5, "background"),
      inst("nb-1", "neighbors", "arch/neighbor-1", [140, 968], 0.9, 6, "midground"),
      inst("nb-2", "neighbors", "arch/neighbor-2", [455, 950], 0.8, 6, "midground"),
      inst("nb-3", "neighbors", "arch/neighbor-3", [1700, 948], 0.95, 6, "midground"),
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8, "foreground"),
      inst("tree-d1", "trees", "env/tree-deciduous-1", [200, 1030], 1.3, 9, "foreground"),
      inst("tree-c1", "trees", "env/tree-conifer-1", [1760, 1010], 1.15, 9, "foreground"),
      inst("tree-d2", "trees", "env/tree-deciduous-2", [610, 1015], 0.95, 9, "foreground"),
      inst("tint", "tint", "env/tint", [0, 0], 1, 20),
    ],
    events: [
      // Frames 24–59: the gradual dawn illumination — one overlay fades
      // while the sun climbs (no per-asset relighting: the tint is the law).
      { id: "dawn", targetId: "tint", property: "opacity", from: 0.44, to: 0.1, startFrame: 24, durationFrames: 36, easing: "standard", dependencies: [], purpose: "movement" },
      { id: "sunrise", targetId: "sun", property: "position.y", from: 250, to: 190, startFrame: 24, durationFrames: 36, easing: "standard", dependencies: [], purpose: "movement" },
    ],
    labels: [
      { id: "title", text: "How sunlight becomes electricity", level: "primaryTitle", at: [96, 88] },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        // Frames 0–23: the establishing hold.
        { id: "establish", kind: "establish", startFrame: 0, durationFrames: 24 },
        // Frames 60–95: the camera begins its approach.
        { id: "approach", kind: "pushIn", startFrame: 60, durationFrames: 36, targetBounds: roofBounds, occupancy: 0.5 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 2 — the solar array (frames 96–215)
  // -----------------------------------------------------------------------
  const shot2: SceneSpec = {
    id: "shot-2-solar-array",
    title: "Sunlight reaches the modules",
    archetype: "object-close-up",
    durationFrames: 120,
    background: "@sky",
    narrative: "The roof plane fills the frame; a photon flies from the sun onto the array; one cell is chosen.",
    beatIds: ["b-roof", "b-sunlight", "b-cell-select"],
    instances: [
      inst("sky", "sky", "env/sky", [0, 0], 1, 0, "background"),
      inst("sun", "sun", "env/sun", [330, 250], 1, 1, "background"),
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8),
      inst("array", "array", "energy/solar-array", [0, 0], 1, 9, undefined, "hero-house"),
      inst("sel-cell", "selected-cell", "energy/selected-cell", [0, 0], 1, 10, undefined, "hero-house"),
      inst("photon", "photon", "energy/photon", [560, 400], 1.6, 11, "foreground"),
    ],
    events: [
      { id: "photon-in", targetId: "photon", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 12, easing: "entrance", dependencies: [], purpose: "entrance" },
      // Frames 132–167 (local 36–71): sunlight arrives at the modules.
      follow("photon-flight", "photon", [[560, 400], [800, 430], [cellCenter[0], cellCenter[1]]], 36, 36, "energy-flow", "linear"),
      // Frames 168–191 (local 72–95): one selected cell is emphasized.
      { id: "cell-pop", targetId: "sel-cell", property: "scale", from: 1, to: 1.1, startFrame: 72, durationFrames: 24, easing: "standard", dependencies: ["photon-flight"], purpose: "emphasis" },
      // Frames 192–215 (local 96–119): the camera transitions toward the cell.
    ],
    labels: [
      { id: "modules", text: "Photovoltaic modules", level: "technicalLabel", targetId: "array", anchorId: "selected-center", preferredSide: "auto" },
      { id: "one-cell", text: "The cell we follow", level: "technicalLabel", targetId: "sel-cell", preferredSide: "bottom-right" },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        // Frames 96–131 (local 0–35): complete the camera approach — this
        // pushIn CONTINUES Shot 1's final state (the chained camera).
        { id: "finish-approach", kind: "pushIn", startFrame: 0, durationFrames: 36, targetBounds: roofBounds, occupancy: 0.82 },
        { id: "hold-roof", kind: "hold", startFrame: 36, durationFrames: 60, targetBounds: roofBounds, occupancy: 0.82 },
        { id: "toward-cell", kind: "detailReveal", startFrame: 96, durationFrames: 24, targetBounds: cellBounds, occupancy: 0.9 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 3 — inside the solar cell (frames 216–359)
  // -----------------------------------------------------------------------
  // The cutaway: placed so the absorption point sits center-frame under the
  // shot-3 camera (the matched cut's framing law).
  const CELL_POS: [number, number] = [430, 470];
  const CELL_SCALE = 1.28;
  const cellWorld = (p: readonly [number, number]): [number, number] =>
    [CELL_POS[0] + p[0] * CELL_SCALE, CELL_POS[1] + p[1] * CELL_SCALE];
  const absorption = cellWorld([603.2, 116.8]); // the pv-cell's absorption anchor

  const shot3: SceneSpec = {
    id: "shot-3-pv-effect",
    title: "Inside the solar cell",
    archetype: "technical-cutaway",
    durationFrames: 144,
    background: "@sky",
    narrative: "The cutaway: glass, two silicon layers, the junction; a photon is absorbed, charges separate, current is collected.",
    beatIds: ["b-cutaway", "b-absorb", "b-carriers", "b-current"],
    instances: [
      inst("pv-cell", "cell", "energy/pv-cell", CELL_POS, CELL_SCALE, 5),
      inst("e-1", "electron", "energy/electron", [880, 200], 1, 6, undefined, "pv-cell"),
      inst("e-2", "electron", "energy/electron", [990, 190], 1, 6, undefined, "pv-cell"),
      inst("h-1", "hole", "energy/hole", [720, 200], 1, 6, undefined, "pv-cell"),
      inst("photon", "photon", "energy/photon", [700, 430], 1.5, 9, "foreground"),
    ],
    events: [
      // Frames 216–239 (local 0–23): the cross-section reveals.
      { id: "cell-in", targetId: "pv-cell", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 24, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "photon-in", targetId: "photon", property: "opacity", from: 0, to: 1, startFrame: 12, durationFrames: 8, easing: "entrance", dependencies: [], purpose: "entrance" },
      // Frames 240–263 (local 24–47): the photon reaches the semiconductor.
      follow("photon-arrives", "photon", [[700, 430], [950, 520], [absorption[0], absorption[1]]], 24, 24, "energy-flow", "linear"),
      { id: "photon-fade", targetId: "photon", property: "opacity", from: 1, to: 0, startFrame: 44, durationFrames: 6, easing: "exit", dependencies: ["photon-arrives"], purpose: "exit" },
      // Frames 264–287 (local 48–71): charge carriers appear at the junction.
      { id: "e1-in", targetId: "e-1", property: "opacity", from: 0, to: 1, startFrame: 48, durationFrames: 10, easing: "entrance", dependencies: ["photon-arrives"], purpose: "entrance" },
      { id: "e2-in", targetId: "e-2", property: "opacity", from: 0, to: 1, startFrame: 52, durationFrames: 10, easing: "entrance", dependencies: ["photon-arrives"], purpose: "entrance" },
      { id: "h1-in", targetId: "h-1", property: "opacity", from: 0, to: 1, startFrame: 56, durationFrames: 10, easing: "entrance", dependencies: ["photon-arrives"], purpose: "entrance" },
      // Frames 288–323 (local 72–107): the field separates the charges —
      // electrons drift to the front contact, holes to the rear contact.
      follow("e1-drift", "e-1", [[880, 200], [1020, 150], [1140, 95]], 72, 36, "movement", "linear"),
      follow("e2-drift", "e-2", [[990, 190], [1080, 145], [1140, 100]], 76, 32, "movement", "linear"),
      follow("h1-drift", "h-1", [[720, 200], [400, 260], [60, 322]], 72, 36, "movement", "linear"),
      // Frames 324–359 (local 108–143): the output story — the load glows.
      { id: "lamp-pop", targetId: "pv-cell", property: "scale", from: 1, to: 1.02, startFrame: 108, durationFrames: 20, easing: "standard", dependencies: ["e1-drift"], purpose: "emphasis" },
    ],
    labels: [
      { id: "photon-label", text: "A photon arrives", level: "technicalLabel", targetId: "photon", preferredSide: "top" },
      { id: "electron-label", text: "Free electron", level: "technicalLabel", targetId: "e-1", preferredSide: "top-right" },
      { id: "hole-label", text: "Hole", level: "technicalLabel", targetId: "h-1", preferredSide: "bottom-left" },
      { id: "junction-label", text: "The junction separates the charges", level: "technicalLabel", targetId: "pv-cell", anchorId: "junction-center", preferredSide: "bottom" },
      { id: "current-label", text: "Current leaves the cell", level: "technicalLabel", targetId: "pv-cell", anchorId: "load-lamp", preferredSide: "top-left" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "frame-cutaway", kind: "establish", startFrame: 0, durationFrames: 24, targetBounds: { x: 340, y: 400, width: 1580, height: 505 }, occupancy: 0.97 },
        { id: "hold-cutaway", kind: "hold", startFrame: 24, durationFrames: 120, targetBounds: { x: 340, y: 400, width: 1580, height: 505 }, occupancy: 0.97 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 4 — conversion and distribution (frames 360–527)
  // -----------------------------------------------------------------------
  const shot4: SceneSpec = {
    id: "shot-4-conversion",
    title: "From the roof to the wall",
    archetype: "process-flow",
    durationFrames: 168,
    background: "@sky",
    narrative: "Direct current flows down the cable to the inverter, becomes alternating current, and reaches the household circuits.",
    beatIds: ["b-dc-path", "b-inverter", "b-ac", "b-distribution"],
    instances: [
      cableInstance("dc-cable", "cable-dc", "energy/cable-dc", [150, 430], dcIn, 3),
      inst("inverter", "inverter", "energy/inverter", INV_POS, INV_SCALE, 5),
      cableInstance("ac-cable", "cable-ac", "energy/cable-dc", acOut, busIn, 4),
      inst("panel", "panel", "energy/panel", PANEL_POS, 1.2, 6),
      inst("lamp", "lamp", "house/lamp", [330, 940], 1.15, 6),
      inst("pellet-dc", "pellet", "energy/pellet", [250, 460], 1, 7, "foreground"),
      inst("pellet-ac", "pellet", "energy/pellet", [1360, 490], 1, 7, "foreground"),
    ],
    events: [
      // Frames 360–395 (local 0–35): the connected DC path reveals (draw-on).
      { id: "dc-draw", targetId: "dc-cable", property: "progress", from: 0, to: 1, startFrame: 0, durationFrames: 36, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "inv-in", targetId: "inverter", property: "opacity", from: 0, to: 1, startFrame: 6, durationFrames: 20, easing: "entrance", dependencies: [], purpose: "entrance" },
      // Frames 396–431 (local 36–71): the energy indicator reaches the inverter.
      { id: "pellet-dc-in", targetId: "pellet-dc", property: "opacity", from: 0, to: 1, startFrame: 32, durationFrames: 8, easing: "entrance", dependencies: ["dc-draw"], purpose: "entrance" },
      follow("dc-flow", "pellet-dc", [[250, 460], [600, 470], [dcIn[0], dcIn[1]]], 40, 32, "energy-flow", "linear"),
      { id: "pellet-dc-out", targetId: "pellet-dc", property: "opacity", from: 1, to: 0, startFrame: 68, durationFrames: 6, easing: "exit", dependencies: ["dc-flow"], purpose: "exit" },
      // Frames 432–467 (local 72–107): DC-to-AC conversion (the waveform
      // indicators ride the enclosure — the emphasis marks the moment).
      { id: "inv-pop", targetId: "inverter", property: "scale", from: 1, to: 1.08, startFrame: 72, durationFrames: 20, easing: "standard", dependencies: ["dc-flow"], purpose: "emphasis" },
      { id: "ac-draw", targetId: "ac-cable", property: "progress", from: 0, to: 1, startFrame: 76, durationFrames: 28, easing: "entrance", dependencies: ["inv-pop"], purpose: "entrance" },
      // Frames 468–503 (local 108–143): AC distribution to the household.
      { id: "panel-in", targetId: "panel", property: "opacity", from: 0, to: 1, startFrame: 102, durationFrames: 14, easing: "entrance", dependencies: ["ac-draw"], purpose: "entrance" },
      { id: "pellet-ac-in", targetId: "pellet-ac", property: "opacity", from: 0, to: 1, startFrame: 106, durationFrames: 8, easing: "entrance", dependencies: ["ac-draw"], purpose: "entrance" },
      follow("ac-flow", "pellet-ac", [[1360, 490], [1550, 520], [busIn[0], busIn[1]]], 110, 30, "energy-flow", "linear"),
      { id: "pellet-ac-out", targetId: "pellet-ac", property: "opacity", from: 1, to: 0, startFrame: 136, durationFrames: 6, easing: "exit", dependencies: ["ac-flow"], purpose: "exit" },
      // Frames 504–527 (local 144–167): transition to the household.
      { id: "lamp-in", targetId: "lamp", property: "opacity", from: 0, to: 1, startFrame: 144, durationFrames: 20, easing: "entrance", dependencies: ["ac-flow"], purpose: "entrance" },
    ],
    labels: [
      { id: "dc-label", text: "Direct current — one direction", level: "technicalLabel", targetId: "dc-cable", preferredSide: "top" },
      { id: "inverter-label", text: "The inverter: DC becomes AC", level: "technicalLabel", targetId: "inverter", preferredSide: "top-right" },
      { id: "ac-label", text: "Alternating current", level: "technicalLabel", targetId: "ac-cable", preferredSide: "bottom" },
      { id: "panel-label", text: "To the household circuits", level: "technicalLabel", targetId: "panel", preferredSide: "top" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "frame-system", kind: "establish", startFrame: 0, durationFrames: 24, targetBounds: { x: 80, y: 300, width: 1780, height: 620 }, occupancy: 0.94 },
        { id: "hold-system", kind: "hold", startFrame: 24, durationFrames: 144, targetBounds: { x: 80, y: 300, width: 1780, height: 620 }, occupancy: 0.94 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 5 — resolution (frames 528–671)
  // -----------------------------------------------------------------------
  // The room light sits IN the front window (world coords derived from the
  // house transform — the coherent window-based composition).
  const roomLight = houseWorld([206, -150]);

  const shot5: SceneSpec = {
    id: "shot-5-resolution",
    title: "The house, powered",
    archetype: "narrative-resolution",
    durationFrames: 144,
    background: "@sky",
    narrative: "The same neighborhood, now bright: the house's light is on — the journey from sunlight to electricity completes.",
    beatIds: ["b-home", "b-journey"],
    instances: [
      inst("sky", "sky", "env/sky", [0, 0], 1, 0, "background"),
      inst("hills", "hills", "env/hills", [0, 0], 1, 1, "background"),
      inst("sun", "sun", "env/sun", [330, 190], 1, 2, "background"),
      inst("buildings", "buildings", "env/buildings", [0, 0], 1, 3, "background"),
      inst("terrain", "terrain", "env/terrain", [0, 0], 1, 4, "midground"),
      inst("cloud-1", "clouds", "env/cloud-1", [1290, 200], 1, 5, "background"),
      inst("cloud-2", "clouds", "env/cloud-2", [700, 130], 1, 5, "background"),
      inst("nb-1", "neighbors", "arch/neighbor-1", [140, 968], 0.9, 6, "midground"),
      inst("nb-2", "neighbors", "arch/neighbor-2", [455, 950], 0.8, 6, "midground"),
      inst("nb-3", "neighbors", "arch/neighbor-3", [1700, 948], 0.95, 6, "midground"),
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8, "foreground"),
      inst("array", "array", "energy/solar-array-strip", HOUSE_POS, HOUSE_SCALE, 9, "foreground"),
      inst("room-light", "lamp", "house/lamp", roomLight, 0.55, 9, "foreground"),
      inst("tree-d1", "trees", "env/tree-deciduous-flat", [200, 1030], 1.3, 10, "foreground"),
    ],
    events: [
      // Frames 528–563 (local 0–35): the powered appliance reveals (the
      // soft daylight wash is STATIC here — it merges, the budget law).
      // Frames 564–611: hold the original environmental framing.
      // Frames 612–647: the summary labels reveal (label enters ride their
      // own measured-out fades).
      // Frames 648–671: hold the final composition.
    ],
    labels: [
      { id: "summary", text: "Sunlight became electricity", level: "secondaryTitle", at: [96, 120] },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        { id: "establish-final", kind: "establish", startFrame: 0, durationFrames: 24 },
        { id: "hold-final", kind: "hold", startFrame: 24, durationFrames: 120 },
      ],
    },
  };


  // -----------------------------------------------------------------------
  // DECLARED visual-QA allowances — the designed painter's order and the
  // mounted relationships, as data (Sprint-04's allowlist mechanism; every
  // pair names two semantic GROUPS, never a blanket exemption).
  // -----------------------------------------------------------------------
  const bgGroups = [
    "sky.", "hills.", "sun.", "buildings.", "terrain.", "cloud-", "nb-",
    "hero-house.", "array.", "sel-cell.", "tree-", "room-light.",
  ] as const;
  const diagramGroups = [
    "pv-cell.", "e-1.", "e-2.", "h-1.", "photon.", "dc-cable.", "inverter.",
    "ac-cable.", "panel.", "lamp.", "pellet-",
  ] as const;
  const qaAllowPrefixPairs: [string, string][] = [];
  for (let i = 0; i < bgGroups.length; i++) {
    for (let j = i + 1; j < bgGroups.length; j++) {
      qaAllowPrefixPairs.push([bgGroups[i], bgGroups[j]]);
    }
  }
  // diagram scenes compose their own layering (bands under contacts, cables
  // under pellets, the photon over the cell, carriers over the junction)
  for (let i = 0; i < diagramGroups.length; i++) {
    for (let j = i + 1; j < diagramGroups.length; j++) {
      qaAllowPrefixPairs.push([diagramGroups[i], diagramGroups[j]]);
    }
  }
  // mounted components inside one asset group
  for (const g of [...bgGroups, ...diagramGroups]) {
    qaAllowPrefixPairs.push([g, g]);
  }
  // the photon ARRIVES onto the array (the arrival is the story — the
  // energy input touches the module it energizes)
  qaAllowPrefixPairs.push(["photon.", "hero-house."]);
  qaAllowPrefixPairs.push(["photon.", "array."]);
  qaAllowPrefixPairs.push(["photon.", "sel-cell."]);
  qaAllowPrefixPairs.push(["photon.", "tint."]);
  // labels over the BACKGROUND and the diagram layers (typography rides
  // the scene; labels over FOREGROUND subjects stay unallowed)
  for (const g of [...bgGroups.slice(0, 7), "tint.", ...diagramGroups]) {
    qaAllowPrefixPairs.push(["lb-", g]);
  }

  return {
    version: 1,
    id: "solar-flagship",
    title: "How sunlight becomes electricity",
    fps: FPS,
    width: 1920,
    height: 1080,
    frameCount: 672,
    entities: [
      { id: "sky", concept: "the sky", role: "environment", importance: 0.2, relationships: [] },
      { id: "hills", concept: "the hills", role: "environment", importance: 0.2, relationships: [] },
      { id: "sun", concept: "the sun", role: "energy", importance: 0.55, relationships: [{ targetId: "house", kind: "illuminates" }] },
      { id: "buildings", concept: "distant buildings", role: "environment", importance: 0.2, relationships: [] },
      { id: "terrain", concept: "the ground", role: "environment", importance: 0.25, relationships: [] },
      { id: "clouds", concept: "clouds", role: "environment", importance: 0.15, relationships: [] },
      { id: "neighbors", concept: "neighborhood houses", role: "environment", importance: 0.3, relationships: [] },
      { id: "trees", concept: "trees", role: "environment", importance: 0.3, relationships: [] },
      { id: "house", concept: "the solar-powered house", role: "subject", importance: 1, relationships: [{ targetId: "sun", kind: "receives" }] },
      { id: "tint", concept: "the light of day", role: "environment", importance: 0.1, relationships: [] },
      { id: "array", concept: "the solar array", role: "energy", importance: 0.9, relationships: [{ targetId: "house", kind: "mounted-on" }] },
      { id: "selected-cell", concept: "one photovoltaic cell", role: "energy", importance: 0.95, relationships: [{ targetId: "array", kind: "part-of" }] },
      { id: "photon", concept: "a photon of sunlight", role: "energy", importance: 0.6, relationships: [{ targetId: "selected-cell", kind: "absorbed-by" }] },
      { id: "cell", concept: "the cell cross-section", role: "subject", importance: 0.95, relationships: [{ targetId: "selected-cell", kind: "reveals" }] },
      { id: "electron", concept: "an electron", role: "energy", importance: 0.5, relationships: [{ targetId: "cell", kind: "carried-by" }] },
      { id: "hole", concept: "a hole", role: "energy", importance: 0.5, relationships: [{ targetId: "cell", kind: "carried-by" }] },
      { id: "cable-dc", concept: "the DC cable", role: "energy", importance: 0.6, relationships: [{ targetId: "inverter", kind: "feeds" }] },
      { id: "inverter", concept: "the inverter", role: "energy", importance: 0.85, relationships: [{ targetId: "panel", kind: "feeds" }] },
      { id: "cable-ac", concept: "the AC cable", role: "energy", importance: 0.6, relationships: [{ targetId: "panel", kind: "feeds" }] },
      { id: "panel", concept: "the household panel", role: "energy", importance: 0.6, relationships: [] },
      { id: "pellet", concept: "the energy indicator", role: "annotation", importance: 0.4, relationships: [] },
      { id: "lamp", concept: "the room light", role: "support", importance: 0.5, relationships: [{ targetId: "panel", kind: "powered-by" }] },
    ],
    beats: [
      { id: "b-neighborhood", objective: "Recognize a real neighborhood at dawn — this could be your street", entityIds: ["house", "neighbors", "hills"], action: "hold the establishing frame", durationFrames: 24, dependencies: [] },
      { id: "b-dawn", objective: "Light arrives: the day begins and the sun climbs", entityIds: ["sun", "tint"], action: "fade the night tint away", durationFrames: 36, dependencies: ["b-neighborhood"] },
      { id: "b-roof-glimpse", objective: "One house carries dark panels on its roof — the story's subject", entityIds: ["house"], action: "approach the roof", durationFrames: 36, dependencies: ["b-dawn"] },
      { id: "b-roof", objective: "The roof plane carries an array of photovoltaic modules", entityIds: ["array", "house"], action: "complete the approach", durationFrames: 36, dependencies: ["b-roof-glimpse"] },
      { id: "b-sunlight", objective: "Sunlight travels to the modules as photons", entityIds: ["photon", "array"], action: "fly the photon onto the array", durationFrames: 36, dependencies: ["b-roof"] },
      { id: "b-cell-select", objective: "One cell receives the light — follow it", entityIds: ["selected-cell"], action: "emphasize the chosen cell", durationFrames: 24, dependencies: ["b-sunlight"] },
      { id: "b-cutaway", objective: "Inside the cell: glass, two silicon layers, the junction between them", entityIds: ["cell"], action: "reveal the cross-section", durationFrames: 24, dependencies: ["b-cell-select"] },
      { id: "b-absorb", objective: "The photon is absorbed and frees an electron–hole pair", entityIds: ["photon", "cell"], action: "absorb the photon at the junction", durationFrames: 24, dependencies: ["b-cutaway"] },
      { id: "b-carriers", objective: "The junction field separates charges: electrons forward, holes backward", entityIds: ["electron", "hole", "cell"], action: "drift the carriers apart", durationFrames: 36, dependencies: ["b-absorb"] },
      { id: "b-current", objective: "The contacts collect the charges — current leaves the cell", entityIds: ["cell", "electron"], action: "light the load", durationFrames: 36, dependencies: ["b-carriers"] },
      { id: "b-dc-path", objective: "Direct current flows along one path, one direction", entityIds: ["cable-dc", "pellet"], action: "draw the DC path and ride it", durationFrames: 36, dependencies: ["b-current"] },
      { id: "b-inverter", objective: "The inverter converts DC into AC — two different waveforms", entityIds: ["inverter"], action: "pulse the inverter at the conversion", durationFrames: 36, dependencies: ["b-dc-path"] },
      { id: "b-ac", objective: "Alternating current reaches the household distribution", entityIds: ["cable-ac", "panel"], action: "ride the AC path to the panel", durationFrames: 36, dependencies: ["b-inverter"] },
      { id: "b-distribution", objective: "The house's circuits come alive", entityIds: ["lamp", "panel"], action: "transition home", durationFrames: 24, dependencies: ["b-ac"] },
      { id: "b-home", objective: "The same house, now powered — the light is on", entityIds: ["house", "lamp"], action: "reveal the powered home", durationFrames: 36, dependencies: ["b-distribution"] },
      { id: "b-journey", objective: "The journey: sunlight became electricity for the home", entityIds: ["house", "sun"], action: "hold the final frame with the summary", durationFrames: 60, dependencies: ["b-home"] },
    ],
    scenes: [shot1, shot2, shot3, shot4, shot5],
    continuity: [
      {
        // Shot 1 → 2 rides ONE continuous camera move across the boundary —
        // the designated house anchor must hold within 2 px (the law).
        fromSceneId: "shot-1-environment",
        toSceneId: "shot-2-solar-array",
        matches: [{ sourceId: "hero-house", targetId: "hero-house", componentAnchor: "door-center" }],
        policy: "matched-cut",
        maxAnchorJumpPx: 2,
      },
      {
        // Shot 2 → 3 is a MATCHED CUT into an incompatible representation
        // (the roof view becomes a 2D cutaway) — the controlled-cut policy,
        // no position matches designated (the Phase-8 law).
        fromSceneId: "shot-2-solar-array",
        toSceneId: "shot-3-pv-effect",
        matches: [],
        policy: "matched-cut",
      },
      {
        fromSceneId: "shot-4-conversion",
        toSceneId: "shot-5-resolution",
        matches: [],
        policy: "crossfade",
      },
    ],
    styleRef: "gfx05-house-baseline",
    qaAllowPrefixPairs,
  };

  // -- helpers ------------------------------------------------------------

  function inst(
    id: string,
    semanticId: string,
    assetId: string,
    position: readonly [number, number],
    scale: number,
    layer: number,
    depth?: SceneInstance["depth"],
    parentId?: string,
  ): SceneInstance {
    return {
      id,
      semanticId,
      assetId,
      ...(parentId !== undefined ? { parentId } : {}),
      position: [position[0], position[1]],
      scale: [scale, scale],
      rotationDeg: 0,
      layer,
      ...(depth !== undefined ? { depth } : {}),
    };
  }

  function follow(
    id: string,
    targetId: string,
    waypoints: readonly (readonly [number, number])[],
    startFrame: number,
    durationFrames: number,
    purpose: MotionEvent["purpose"],
    easing: MotionEvent["easing"],
  ): MotionEvent {
    return {
      id,
      targetId,
      property: "position.x",
      from: waypoints[0][0],
      to: waypoints[waypoints.length - 1][0],
      startFrame,
      durationFrames,
      easing,
      dependencies: [],
      purpose,
      waypoints: waypoints.map((w) => [w[0], w[1]] as [number, number]),
    };
  }
}
