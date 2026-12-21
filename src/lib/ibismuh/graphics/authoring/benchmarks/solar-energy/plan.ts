// GFX-05B — the FLAGSHIP BENCHMARK PLAN (M5 storyboard rebuild).
//
// Subject: How sunlight becomes electricity — a continuous cause-and-effect
// narrative in EIGHT shots. 1920×1080 · 24 fps · EXACTLY 672 frames (28 s),
// the brief's half-open shot windows:
//
//   SHOT 1  establish the world        frames   0–71   (72 f)
//   SHOT 2  capture the sunlight       frames  72–143  (72 f)
//   SHOT 3  enter the solar cell       frames 144–215  (72 f)
//   SHOT 4  generate + separate charge frames 216–311  (96 f)
//   SHOT 5  produce direct current     frames 312–383  (72 f)
//   SHOT 6  convert DC to AC           frames 384–479  (96 f)
//   SHOT 7  power the home             frames 480–575  (96 f)
//   SHOT 8  conclude the journey       frames 576–671  (96 f)
//
// EVENT AND CAMERA FRAMES ARE SCENE-LOCAL (the doc grammar's scene clock);
// the shot windows live in the scene order. The plan computes the roof-plane
// WORLD geometry from the registry's own hero-house anchors (the ONE-geometry
// law), the cables terminate EXACTLY on the inverter's terminal anchors, and
// every label carries a band-validated sizePx (GFX-05B §5). Environment
// instances carry the "bg-" prefix — the full-bleed underlay law (they
// underlay their scenes by design; subjects and labels stay policed).
//
// PURE — a pure function of the registry.
// ---------------------------------------------------------------------------
import type { SemanticProductionPlan, SceneSpec, MotionEvent, SceneInstance } from "../../contracts";
import type { AssetRegistry } from "../../asset-registry";
import { heroRoofPlaneA } from "../../assets";

const FPS = 24 as const;

// The hero-house placement (the establishing law: the subject occupies
// ~45% of frame width on the right third, ground line low).
const HOUSE_POS: [number, number] = [940, 940];
const HOUSE_SCALE = 1.44;

/** World-space helper: the house transform applied to a house-local point. */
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
  const INV_POS: [number, number] = [700, 690];
  const INV_SCALE = 1.3;
  const inverterWorld = (p: readonly [number, number]): [number, number] =>
    [INV_POS[0] + p[0] * INV_SCALE, INV_POS[1] + p[1] * INV_SCALE];
  const dcIn = inverterWorld([-6, -125.6]);
  const PANEL_POS: [number, number] = [1400, 700];
  const panelWorld = (p: readonly [number, number]): [number, number] =>
    [PANEL_POS[0] + p[0] * 1.2, PANEL_POS[1] + p[1] * 1.2];
  const busIn = panelWorld([92.4, -85]);

  // The conversion-wave demo board (Shot 6): world coords of its rails.
  const WAVE_POS: [number, number] = [600, 560];
  const WAVE_SCALE = 1.5;
  const waveWorld = (p: readonly [number, number]): [number, number] =>
    [WAVE_POS[0] + p[0] * WAVE_SCALE, WAVE_POS[1] + p[1] * WAVE_SCALE];
  const waveDcStart = waveWorld([51.2, -109.2]);
  const waveDcEnd = waveWorld([294.4, -109.2]);
  const waveAcStart = waveWorld([352, -109.2]);
  // one-and-a-half periods of the sine, sampled for the riding dot
  const waveAcSamples: [number, number][] = [
    waveAcStart,
    waveWorld([w(0.25), -109.2 - 50.4 * 2]),
    waveWorld([w(0.5), -109.2]),
    waveWorld([w(0.75), -109.2 + 50.4 * 2]),
    waveWorld([w(1.0), -109.2]),
    waveWorld([w(1.25), -109.2 - 50.4 * 2]),
    waveWorld([w(1.5), -109.2]),
  ];
  function w(t: number): number {
    // the AC rail spans x 352..576 in asset units (0.54w..0.9w of 640)
    return 345.6 + t * 230.4;
  }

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
  // SHOT 1 — establish the world (frames 0–71)
  // -----------------------------------------------------------------------
  const shot1: SceneSpec = {
    id: "shot-1-environment",
    title: "A neighborhood in morning light",
    archetype: "environmental-establishing",
    durationFrames: 72,
    background: "@sky",
    narrative: "A real place: houses, trees, hills and a climbing sun — one house carries dark blue panels on its roof.",
    beatIds: ["b-neighborhood", "b-dawn", "b-roof-glimpse"],
    instances: [
      inst("bg-sun", "sun", "env/sun", [330, 240], 1, 1, "background"),
      inst("bg-hills", "hills", "env/hills", [0, 0], 1, 2, "background"),
      inst("bg-cloud-1", "clouds", "env/cloud-1", [1280, 190], 1.1, 3, "background"),
      inst("bg-cloud-2", "clouds", "env/cloud-2", [660, 120], 0.75, 3, "background"),
      inst("bg-nb-1", "neighbors", "arch/neighbor-1", [140, 968], 0.9, 6, "midground"),
      inst("bg-nb-2", "neighbors", "arch/neighbor-2", [440, 952], 0.8, 6, "midground"),
      inst("bg-nb-3", "neighbors", "arch/neighbor-3", [1710, 948], 0.95, 6, "midground"),
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8, "foreground"),
      inst("array", "array", "energy/solar-array-strip", [0, 0], 1, 9, "foreground", "hero-house"),
      inst("bg-tree-d1", "trees", "env/tree-deciduous-flat", [180, 1032], 1.25, 10, "foreground"),
    ],
    events: [
      // Subtle environmental motion only (the brief): the sun climbs, one
      // cloud drifts — nothing competes.
      { id: "sunrise", targetId: "bg-sun", property: "position.y", from: 268, to: 216, startFrame: 6, durationFrames: 48, easing: "standard", dependencies: [], purpose: "movement" },
      { id: "cloud-drift", targetId: "bg-cloud-1", property: "position.x", from: 1330, to: 1250, startFrame: 12, durationFrames: 54, easing: "camera-glide", dependencies: [], purpose: "movement" },
    ],
    labels: [
      // The hero title in RESERVED negative space (upper-left sky band,
      // clear of the cloud line and the rooftops) — band: hero-title.
      { id: "title", text: "How sunlight becomes electricity", level: "primaryTitle", sizePx: 72, at: [110, 120] },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        // Frames 0–23: the establishing hold (identity frame for Shot 8).
        { id: "establish", kind: "establish", startFrame: 0, durationFrames: 24 },
        // Frames 24–71: the approach begins — a slow push toward the roof.
        { id: "approach", kind: "pushIn", startFrame: 24, durationFrames: 48, targetBounds: roofBounds, occupancy: 0.62 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 2 — capture the sunlight (frames 72–143)
  // -----------------------------------------------------------------------
  const shot2: SceneSpec = {
    id: "shot-2-solar-array",
    title: "Sunlight reaches the modules",
    archetype: "object-close-up",
    durationFrames: 72,
    background: "@sky",
    narrative: "The rooftop array fills the frame; sunlight reaches the modules; one specific photovoltaic cell is chosen.",
    beatIds: ["b-roof", "b-sunlight", "b-cell-select"],
    instances: [
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8, "foreground"),
      inst("array", "array", "energy/solar-array", [0, 0], 1, 9, undefined, "hero-house"),
      inst("sel-cell", "selected-cell", "energy/selected-cell", [0, 0], 1, 10, undefined, "hero-house"),
      inst("photon", "photon", "energy/photon", [620, 350], 1.6, 12, "foreground"),
    ],
    events: [
      // Frames 72–107 (local 0–35): the camera completes its approach
      // (this pushIn CONTINUES Shot 1's final state — the chained camera).
      // Frames 102–121 (local 30–49): the photon flies to the array.
      { id: "photon-in", targetId: "photon", property: "opacity", from: 0, to: 1, startFrame: 30, durationFrames: 8, easing: "entrance", dependencies: [], purpose: "entrance" },
      follow("photon-flight", "photon", [[620, 350], [900, 420], [cellCenter[0] - 60, cellCenter[1] - 30]], 38, 16, "energy-flow", "linear"),
      { id: "photon-fade", targetId: "photon", property: "opacity", from: 1, to: 0, startFrame: 52, durationFrames: 5, easing: "exit", dependencies: ["photon-flight"], purpose: "exit" },
      // Frames 126–143 (local 54–71): ONE cell is chosen (anticipation dip,
      // then the emphasis pop — the purposeful two-beat).
      { id: "cell-anticipation", targetId: "sel-cell", property: "scale", from: 1, to: 0.97, startFrame: 54, durationFrames: 4, easing: "standard", dependencies: ["photon-flight"], purpose: "emphasis" },
      { id: "cell-pop", targetId: "sel-cell", property: "scale", from: 0.97, to: 1.09, startFrame: 58, durationFrames: 12, easing: "entrance", dependencies: ["cell-anticipation"], purpose: "emphasis" },
    ],
    labels: [
      { id: "modules", text: "Solar panels capture sunlight", level: "technicalLabel", sizePx: 34, targetId: "array", anchorId: "selected-center", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        { id: "finish-approach", kind: "pushIn", startFrame: 0, durationFrames: 36, targetBounds: roofBounds, occupancy: 0.82 },
        { id: "hold-roof", kind: "hold", startFrame: 36, durationFrames: 24, targetBounds: roofBounds, occupancy: 0.82 },
        { id: "toward-cell", kind: "detailReveal", startFrame: 60, durationFrames: 12, targetBounds: cellBounds, occupancy: 0.9 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 3 — enter the solar cell (frames 144–215)
  // -----------------------------------------------------------------------
  // The cutaway placed so the absorption point sits center-frame (the
  // matched cut's framing law).
  const CELL_POS: [number, number] = [400, 500];
  const CELL_SCALE = 1.3;
  const cellWorld = (p: readonly [number, number]): [number, number] =>
    [CELL_POS[0] + p[0] * CELL_SCALE, CELL_POS[1] + p[1] * CELL_SCALE];
  const absorption = cellWorld([603.2, 116.8]);

  const shot3: SceneSpec = {
    id: "shot-3-pv-effect",
    title: "Inside the solar cell",
    archetype: "technical-cutaway",
    durationFrames: 72,
    background: "@sky",
    narrative: "Magnifying into the chosen cell: its surface becomes a simplified semiconductor cross-section — glass, two silicon layers, the junction.",
    beatIds: ["b-cutaway", "b-structure"],
    instances: [
      inst("pv-cell", "cell", "energy/pv-cell", CELL_POS, CELL_SCALE, 5),
    ],
    events: [
      // Frames 144–167 (local 0–23): the cross-section reveals (the visible
      // surface becomes the cutaway — the semantic match transition).
      { id: "cell-in", targetId: "pv-cell", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 22, easing: "standard", dependencies: [], purpose: "entrance" },
    ],
    labels: [
      { id: "inside", text: "Inside a solar cell", level: "secondaryTitle", sizePx: 52, targetId: "pv-cell", anchorId: "glass-band", preferredSide: "top" },
      { id: "layers", text: "Silicon layers meet at the junction", level: "technicalLabel", sizePx: 30, targetId: "pv-cell", anchorId: "field-band", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "frame-cutaway", kind: "establish", startFrame: 0, durationFrames: 20, targetBounds: { x: 340, y: 380, width: 1600, height: 540 }, occupancy: 0.97 },
        { id: "hold-cutaway", kind: "hold", startFrame: 20, durationFrames: 52, targetBounds: { x: 340, y: 380, width: 1600, height: 540 }, occupancy: 0.97 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 4 — generate and separate charge (frames 216–311)
  // -----------------------------------------------------------------------
  const shot4: SceneSpec = {
    id: "shot-4-generation",
    title: "Light creates mobile charges",
    archetype: "technical-cutaway",
    durationFrames: 96,
    background: "@sky",
    narrative: "A photon enters the semiconductor and is absorbed; an electron–hole pair appears; the junction's field separates them — electrons to the front contact, holes to the rear.",
    beatIds: ["b-absorb", "b-pair", "b-separate", "b-collect"],
    instances: [
      inst("pv-cell", "cell", "energy/pv-cell", CELL_POS, CELL_SCALE, 5),
      inst("photon", "photon", "energy/photon", [700, 430], 1.5, 9, "foreground"),
      inst("burst", "generation", "energy/generation-burst", [603.2, 116.8], 1, 8, undefined, "pv-cell"),
      inst("e-1", "electron", "energy/electron-glyph", [880, 200], 1, 6, undefined, "pv-cell"),
      inst("h-1", "hole", "energy/hole", [720, 200], 1, 6, undefined, "pv-cell"),
    ],
    events: [
      // The cutaway holds from Shot 3 (identity across the matched cut) —
      // the cell is already on screen at frame 0 (no re-fade, no blink).
      { id: "cell-hold", targetId: "pv-cell", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 1, easing: "linear", dependencies: [], purpose: "entrance" },
      // Frames 216–239 (local 0–23): the photon enters the semiconductor.
      { id: "photon-in", targetId: "photon", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 8, easing: "entrance", dependencies: [], purpose: "entrance" },
      follow("photon-arrives", "photon", [[700, 430], [950, 520], [absorption[0], absorption[1]]], 8, 16, "energy-flow", "linear"),
      { id: "photon-fade", targetId: "photon", property: "opacity", from: 1, to: 0, startFrame: 24, durationFrames: 5, easing: "exit", dependencies: ["photon-arrives"], purpose: "exit" },
      // Frames 240–263 (local 24–47): the pair is GENERATED (the burst pops
      // at the absorption point; electron and hole appear beside it).
      { id: "burst-pop", targetId: "burst", property: "scale", from: 0.2, to: 1.15, startFrame: 24, durationFrames: 10, easing: "entrance", dependencies: ["photon-arrives"], purpose: "emphasis" },
      { id: "burst-fade", targetId: "burst", property: "opacity", from: 1, to: 0, startFrame: 36, durationFrames: 8, easing: "exit", dependencies: ["burst-pop"], purpose: "exit" },
      { id: "e1-in", targetId: "e-1", property: "opacity", from: 0, to: 1, startFrame: 28, durationFrames: 8, easing: "entrance", dependencies: ["photon-arrives"], purpose: "entrance" },
      { id: "h1-in", targetId: "h-1", property: "opacity", from: 0, to: 1, startFrame: 28, durationFrames: 8, easing: "entrance", dependencies: ["photon-arrives"], purpose: "entrance" },
      // Frames 264–311 (local 48–95): the field SEPARATES the charges —
      // electrons drift UP to the front contact, holes DOWN to the rear.
      follow("e1-drift", "e-1", [[1544, 760], [1720, 700], [1882, 625]], 48, 36, "movement", "linear"),
      follow("h1-drift", "h-1", [[1336, 760], [900, 860], [440, 915]], 48, 36, "movement", "linear"),
    ],
    labels: [
      { id: "photon-label", text: "A photon is absorbed", level: "technicalLabel", sizePx: 30, targetId: "photon", preferredSide: "top" },
      { id: "pair-label", text: "An electron–hole pair", level: "technicalLabel", sizePx: 30, at: [1320, 196] },
      { id: "field-label", text: "The junction field sweeps them apart", level: "technicalLabel", sizePx: 30, targetId: "pv-cell", anchorId: "field-band", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "hold-cutaway", kind: "hold", startFrame: 0, durationFrames: 96, targetBounds: { x: 340, y: 380, width: 1600, height: 540 }, occupancy: 0.97 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 5 — produce direct current (frames 312–383)
  // -----------------------------------------------------------------------
  const shot5: SceneSpec = {
    id: "shot-5-dc",
    title: "Direct current",
    archetype: "process-flow",
    durationFrames: 72,
    background: "@sky",
    narrative: "The contacts collect the charges and current leaves the cell: a closed external circuit carries direct current — one direction.",
    beatIds: ["b-collect", "b-circuit"],
    instances: [
      inst("pv-cell", "cell", "energy/pv-cell", CELL_POS, CELL_SCALE, 5),
      inst("current-1", "current", "energy/current-marker", [0, 0], 1, 9, "foreground"),
      inst("current-2", "current", "energy/current-marker", [0, 0], 1, 9, "foreground"),
    ],
    events: [
      // Frames 312–343 (local 0–31): the collection story holds the cutaway.
      // Frames 344–383 (local 32–71): conventional-current chevrons ride
      // the closed circuit (front contact → load → rear contact) — the
      // distinct encoding, never carriers-in-wires.
      { id: "c1-in", targetId: "current-1", property: "opacity", from: 0, to: 1, startFrame: 32, durationFrames: 6, easing: "entrance", dependencies: [], purpose: "entrance" },
      follow("c1-ride", "current-1", [
        cellWorld([1140, 100]), cellWorld([1148, 30]), cellWorld([1156, -46]),
        cellWorld([700, -60]), cellWorld([244, -60]),
      ], 36, 18, "energy-flow", "linear"),
      { id: "c2-in", targetId: "current-2", property: "opacity", from: 0, to: 1, startFrame: 40, durationFrames: 6, easing: "entrance", dependencies: ["c1-in"], purpose: "entrance" },
      follow("c2-ride", "current-2", [
        cellWorld([1140, 100]), cellWorld([1148, 30]), cellWorld([1156, -46]),
        cellWorld([700, -60]), cellWorld([300, -60]),
      ], 42, 18, "energy-flow", "linear"),
    ],
    labels: [
      { id: "dc-label", text: "Direct current (DC)", level: "secondaryTitle", sizePx: 48, targetId: "pv-cell", anchorId: "circuit-node", preferredSide: "top-right" },
      { id: "collect-label", text: "Contacts collect the charges", level: "technicalLabel", sizePx: 30, targetId: "pv-cell", anchorId: "rear-contact", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "hold-cutaway", kind: "hold", startFrame: 0, durationFrames: 40, targetBounds: { x: 340, y: 380, width: 1600, height: 540 }, occupancy: 0.97 },
        { id: "pull-to-circuit", kind: "detailReveal", startFrame: 40, durationFrames: 32, targetBounds: { x: 300, y: 300, width: 1700, height: 640 }, occupancy: 0.95 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 6 — convert DC to AC (frames 384–479)
  // -----------------------------------------------------------------------
  const shot6: SceneSpec = {
    id: "shot-6-conversion",
    title: "The inverter converts DC to AC",
    archetype: "process-flow",
    durationFrames: 96,
    background: "@sky",
    narrative: "A connected transition reveals the inverter: the DC input, the simplified conversion, and the alternating output — the waveform itself shows the alternation.",
    beatIds: ["b-inverter", "b-wave-dc", "b-wave-convert", "b-wave-ac"],
    instances: [
      inst("inverter", "inverter", "energy/inverter", INV_POS, INV_SCALE, 5),
      cableInstance("dc-cable", "cable-dc", "energy/cable-dc", [150, 640], dcIn, 3),
      inst("wave", "waveform", "energy/conversion-wave", WAVE_POS, WAVE_SCALE, 6),
      inst("dot-dc", "current", "energy/current-marker", [0, 0], 0.9, 8, "foreground"),
      inst("dot-ac", "current", "energy/current-marker", [0, 0], 0.9, 8, "foreground"),
    ],
    events: [
      // Frames 384–411 (local 0–27): the CONNECTED transition — the DC cable
      // draws INTO the inverter's DC terminal (the reveal rides the wire).
      { id: "dc-draw", targetId: "dc-cable", property: "progress", from: 0, to: 1, startFrame: 0, durationFrames: 24, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "inv-in", targetId: "inverter", property: "opacity", from: 0, to: 1, startFrame: 10, durationFrames: 16, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "wave-in", targetId: "wave", property: "opacity", from: 0, to: 1, startFrame: 24, durationFrames: 14, easing: "entrance", dependencies: ["inv-in"], purpose: "entrance" },
      // Frames 412–439 (local 28–55): the DC input rides (one direction).
      { id: "dot-dc-in", targetId: "dot-dc", property: "opacity", from: 0, to: 1, startFrame: 28, durationFrames: 6, easing: "entrance", dependencies: ["wave-in"], purpose: "entrance" },
      follow("dot-dc-ride", "dot-dc", [[waveDcStart[0], waveDcStart[1]], [waveDcEnd[0], waveDcEnd[1]]], 32, 16, "energy-flow", "linear"),
      // Frames 440–479 (local 56–95): the ALTERNATING output — the dot rides
      // the SINE ITSELF (up through the crest, down through the trough):
      // alternation is the waveform's shape, never a particle reversing.
      { id: "dot-ac-in", targetId: "dot-ac", property: "opacity", from: 0, to: 1, startFrame: 56, durationFrames: 6, easing: "entrance", dependencies: ["dot-dc-ride"], purpose: "entrance" },
      follow("dot-ac-ride", "dot-ac", waveAcSamples, 62, 28, "energy-flow", "linear"),
    ],
    labels: [
      { id: "inverter-label", text: "The inverter converts DC to AC", level: "secondaryTitle", sizePx: 52, targetId: "inverter", anchorId: "indicator-center", preferredSide: "top" },
      { id: "dc-rail-label", text: "DC input — one direction", level: "technicalLabel", sizePx: 30, at: [180, 70] },
      { id: "ac-rail-label", text: "AC output — alternating", level: "technicalLabel", sizePx: 30, at: [1360, 70] },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "frame-system", kind: "establish", startFrame: 0, durationFrames: 20, targetBounds: { x: 120, y: 320, width: 1740, height: 620 }, occupancy: 0.94 },
        { id: "hold-system", kind: "hold", startFrame: 20, durationFrames: 76, targetBounds: { x: 120, y: 320, width: 1740, height: 620 }, occupancy: 0.94 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 7 — power the home (frames 480–575)
  // -----------------------------------------------------------------------
  const shot7: SceneSpec = {
    id: "shot-7-power-home",
    title: "Electricity powers your home",
    archetype: "process-flow",
    durationFrames: 96,
    background: "@sky",
    narrative: "The connection follows the household distribution to a lamp — a clear cause-and-effect payoff: the light comes on.",
    beatIds: ["b-distribution", "b-payoff", "b-hold-payoff"],
    instances: [
      cableInstance("panel-lamp-cable", "cable-ac", "energy/cable-dc", busIn, [430, 900], 4),
      inst("panel", "panel", "energy/panel", PANEL_POS, 1.2, 5),
      inst("lamp", "lamp", "house/lamp", [430, 940], 1.3, 6),
      inst("pellet", "pellet", "energy/pellet", [1000, 760], 1, 8, "foreground"),
    ],
    events: [
      // Frames 480–511 (local 0–31): the household side assembles.
      { id: "panel-in", targetId: "panel", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 10, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "branch-draw", targetId: "panel-lamp-cable", property: "progress", from: 0, to: 1, startFrame: 8, durationFrames: 24, easing: "entrance", dependencies: [], purpose: "entrance" },
      { id: "lamp-in", targetId: "lamp", property: "opacity", from: 0, to: 1, startFrame: 20, durationFrames: 12, easing: "entrance", dependencies: ["branch-draw"], purpose: "entrance" },
      // Frames 512–551 (local 32–71): the energy transfer rides the branch.
      { id: "pellet-in", targetId: "pellet", property: "opacity", from: 0, to: 1, startFrame: 32, durationFrames: 6, easing: "entrance", dependencies: ["branch-draw"], purpose: "entrance" },
      follow("pellet-ride", "pellet", [[busIn[0], busIn[1]], [900, 820], [520, 890]], 40, 24, "energy-flow", "linear"),
      { id: "pellet-out", targetId: "pellet", property: "opacity", from: 1, to: 0, startFrame: 62, durationFrames: 6, easing: "exit", dependencies: ["pellet-ride"], purpose: "exit" },
      // Frames 552–575 (local 72–95): THE PAYOFF — the light comes on.
      { id: "lamp-pop", targetId: "lamp", property: "scale", from: 1, to: 1.12, startFrame: 72, durationFrames: 12, easing: "entrance", dependencies: ["pellet-ride"], purpose: "emphasis" },
    ],
    labels: [
      { id: "power-label", text: "Electricity powers your home", level: "secondaryTitle", sizePx: 52, at: [150, 170] },
      { id: "branch-label", text: "Through the household circuits", level: "technicalLabel", sizePx: 30, targetId: "panel-lamp-cable", preferredSide: "bottom" },
    ],
    camera: {
      parallaxEnabled: false,
      moves: [
        { id: "frame-household", kind: "establish", startFrame: 0, durationFrames: 18, targetBounds: { x: 200, y: 480, width: 1560, height: 560 }, occupancy: 0.94 },
        { id: "hold-household", kind: "hold", startFrame: 18, durationFrames: 78, targetBounds: { x: 200, y: 480, width: 1560, height: 560 }, occupancy: 0.94 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // SHOT 8 — conclude the journey (frames 576–671)
  // -----------------------------------------------------------------------
  const shot8: SceneSpec = {
    id: "shot-8-resolution",
    title: "From sunlight to electricity",
    archetype: "narrative-resolution",
    durationFrames: 96,
    background: "@sky",
    narrative: "The same neighborhood in full daylight: the same house, the same roof, the same array — and the powered home. The journey completes.",
    beatIds: ["b-home", "b-journey", "b-hold-final"],
    instances: [
      inst("bg-sky", "sky", "env/sky", [0, 0], 1, 0, "background"),
      inst("bg-sun", "sun", "env/sun", [330, 216], 1, 1, "background"),
      inst("bg-hills", "hills", "env/hills", [0, 0], 1, 2, "background"),
      inst("bg-cloud-1", "clouds", "env/cloud-1", [1290, 200], 1.1, 3, "background"),
      inst("bg-cloud-2", "clouds", "env/cloud-2", [660, 120], 0.75, 3, "background"),
      inst("bg-nb-1", "neighbors", "arch/neighbor-1", [140, 968], 0.9, 6, "midground"),
      inst("bg-nb-2", "neighbors", "arch/neighbor-2", [440, 952], 0.8, 6, "midground"),
      inst("bg-nb-3", "neighbors", "arch/neighbor-3", [1710, 948], 0.95, 6, "midground"),
      inst("hero-house", "house", "arch/hero-house", HOUSE_POS, HOUSE_SCALE, 8, "foreground"),
      inst("array", "array", "energy/solar-array-strip", [0, 0], 1, 9, "foreground", "hero-house"),
      inst("glow", "light", "house/window-glow", houseWorld([206, -168]), 1, 12, "foreground"),
    ],
    events: [
      // The identity frame: the SAME environmental state as Shot 1's hold
      // (sun position 216, same cloud line, same placements — the return).
      { id: "glow-in", targetId: "glow", property: "opacity", from: 0, to: 1, startFrame: 10, durationFrames: 16, easing: "entrance", dependencies: [], purpose: "entrance" },
    ],
    labels: [
      { id: "closing", text: "From sunlight to electricity", level: "secondaryTitle", sizePx: 56, at: [150, 130] },
    ],
    camera: {
      parallaxEnabled: true,
      moves: [
        { id: "establish-final", kind: "establish", startFrame: 0, durationFrames: 20 },
        { id: "hold-final", kind: "hold", startFrame: 20, durationFrames: 76 },
      ],
    },
  };

  // -----------------------------------------------------------------------
  // DECLARED visual-QA allowances — semantic group pairs the painter's
  // order and the mounted relationships REQUIRE (the bg-* underlay law is
  // built in; only subject-layer relationships are declared).
  // -----------------------------------------------------------------------
  const qaAllowPrefixPairs: [string, string][] = [
    // the array is MOUNTED ON the roof (the attachment is the story)
    ["array.", "hero-house."],
    ["sel-cell.", "hero-house."],
    ["sel-cell.", "array."],
    // diagram scenes compose their own layering (the cutaway's bands,
    // carriers over the junction, the photon over the cell)
    ["pv-cell.", "photon."],
    ["pv-cell.", "burst."],
    ["pv-cell.", "e-1."],
    ["pv-cell.", "h-1."],
    ["pv-cell.", "current-"],
    ["photon.", "burst."],
    ["burst.", "e-1."],
    ["burst.", "h-1."],
    ["e-1.", "h-1."],
    // the energy flow enters the machines it feeds
    ["pellet.", "panel."],
    ["pellet.", "panel-lamp-cable."],
    ["pellet.", "panel-lamp-cable"],
    ["pellet.", "lamp."],
    ["dot-", "wave."],
    ["inverter.", "wave."],
    ["dc-cable.", "wave."],
    ["dc-cable.", "inverter."],
    ["dc-cable.", "dot-"],
    ["current-", "pv-cell."],
    ["glow.", "hero-house."],
    ["panel-lamp-cable.", "panel."],
    ["panel-lamp-cable.", "lamp."],
    ["photon.", "array."],
    ["photon.", "hero-house."],
    ["photon.", "bg-sky."],
  ];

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
      { id: "clouds", concept: "clouds", role: "environment", importance: 0.15, relationships: [] },
      { id: "sunlight", concept: "a beam of sunlight", role: "energy", importance: 0.5, relationships: [{ targetId: "array", kind: "reaches" }] },
      { id: "neighbors", concept: "neighborhood houses", role: "environment", importance: 0.3, relationships: [] },
      { id: "trees", concept: "trees", role: "environment", importance: 0.3, relationships: [] },
      { id: "house", concept: "the solar-powered house", role: "subject", importance: 1, relationships: [{ targetId: "sun", kind: "receives" }] },
      { id: "array", concept: "the solar array", role: "energy", importance: 0.9, relationships: [{ targetId: "house", kind: "mounted-on" }] },
      { id: "selected-cell", concept: "one photovoltaic cell", role: "energy", importance: 0.95, relationships: [{ targetId: "array", kind: "part-of" }] },
      { id: "photon", concept: "a photon of sunlight", role: "energy", importance: 0.6, relationships: [{ targetId: "selected-cell", kind: "absorbed-by" }] },
      { id: "cell", concept: "the cell cross-section", role: "subject", importance: 0.95, relationships: [{ targetId: "selected-cell", kind: "reveals" }] },
      { id: "generation", concept: "the generation event", role: "annotation", importance: 0.4, relationships: [] },
      { id: "electron", concept: "an electron", role: "energy", importance: 0.5, relationships: [{ targetId: "cell", kind: "carried-by" }] },
      { id: "hole", concept: "a hole", role: "energy", importance: 0.5, relationships: [{ targetId: "cell", kind: "carried-by" }] },
      { id: "current", concept: "the conventional current", role: "energy", importance: 0.5, relationships: [{ targetId: "cell", kind: "leaves-through" }] },
      { id: "cable-dc", concept: "the DC cable", role: "energy", importance: 0.6, relationships: [{ targetId: "inverter", kind: "feeds" }] },
      { id: "inverter", concept: "the inverter", role: "energy", importance: 0.85, relationships: [{ targetId: "panel", kind: "feeds" }] },
      { id: "waveform", concept: "the conversion waveform", role: "annotation", importance: 0.7, relationships: [{ targetId: "inverter", kind: "explains" }] },
      { id: "cable-ac", concept: "the AC cable", role: "energy", importance: 0.6, relationships: [{ targetId: "panel", kind: "feeds" }] },
      { id: "panel", concept: "the household panel", role: "energy", importance: 0.6, relationships: [] },
      { id: "pellet", concept: "the energy indicator", role: "annotation", importance: 0.4, relationships: [] },
      { id: "lamp", concept: "the room light", role: "support", importance: 0.5, relationships: [{ targetId: "panel", kind: "powered-by" }] },
      { id: "light", concept: "the powered window", role: "support", importance: 0.5, relationships: [{ targetId: "panel", kind: "powered-by" }] },
    ],
    beats: [
      { id: "b-neighborhood", objective: "Recognize a real neighborhood in morning light — this could be your street", entityIds: ["house", "neighbors", "hills"], action: "hold the establishing frame", durationFrames: 24, dependencies: [] },
      { id: "b-dawn", objective: "The sun climbs; the day begins", entityIds: ["sun"], action: "climb the sun and drift a cloud", durationFrames: 24, dependencies: ["b-neighborhood"] },
      { id: "b-roof-glimpse", objective: "One house carries dark panels on its roof — the story's subject", entityIds: ["house"], action: "approach the roof", durationFrames: 24, dependencies: ["b-dawn"] },
      { id: "b-roof", objective: "The roof plane carries an array of photovoltaic modules", entityIds: ["array", "house"], action: "complete the approach", durationFrames: 36, dependencies: ["b-roof-glimpse"] },
      { id: "b-sunlight", objective: "Sunlight reaches the modules", entityIds: ["sunlight", "photon", "array"], action: "fly the photon onto the array", durationFrames: 24, dependencies: ["b-roof"] },
      { id: "b-cell-select", objective: "One cell receives the light — follow it", entityIds: ["selected-cell"], action: "emphasize the chosen cell", durationFrames: 12, dependencies: ["b-sunlight"] },
      { id: "b-cutaway", objective: "Enter the cell: its surface becomes a cross-section", entityIds: ["cell"], action: "reveal the cutaway", durationFrames: 24, dependencies: ["b-cell-select"] },
      { id: "b-structure", objective: "Glass, two silicon layers, and the junction between them", entityIds: ["cell"], action: "hold the readable structure", durationFrames: 48, dependencies: ["b-cutaway"] },
      { id: "b-absorb", objective: "A photon enters and is absorbed", entityIds: ["photon", "cell"], action: "absorb the photon", durationFrames: 24, dependencies: ["b-structure"] },
      { id: "b-pair", objective: "The absorption creates an electron–hole pair", entityIds: ["electron", "hole"], action: "pop the generation burst", durationFrames: 24, dependencies: ["b-absorb"] },
      { id: "b-separate", objective: "The junction's field sweeps the charges apart", entityIds: ["electron", "hole", "cell"], action: "drift the carriers apart", durationFrames: 36, dependencies: ["b-pair"] },
      { id: "b-collect", objective: "The contacts collect the charges", entityIds: ["electron", "hole"], action: "land the carriers on the contacts", durationFrames: 12, dependencies: ["b-separate"] },
      { id: "b-circuit", objective: "A closed external circuit carries direct current — one direction", entityIds: ["current", "cell"], action: "ride the chevrons around the circuit", durationFrames: 36, dependencies: ["b-collect"] },
      { id: "b-inverter", objective: "A connected transition reveals the inverter", entityIds: ["cable-dc", "inverter"], action: "draw the DC path into the terminals", durationFrames: 28, dependencies: ["b-circuit"] },
      { id: "b-wave-dc", objective: "The DC input: one direction on the display", entityIds: ["waveform"], action: "ride the DC rail", durationFrames: 20, dependencies: ["b-inverter"] },
      { id: "b-wave-convert", objective: "The conversion: the boundary between the rails", entityIds: ["waveform", "inverter"], action: "hold the transition", durationFrames: 12, dependencies: ["b-wave-dc"] },
      { id: "b-wave-ac", objective: "The AC output: the alternating waveform", entityIds: ["waveform"], action: "ride the sine", durationFrames: 28, dependencies: ["b-wave-convert"] },
      { id: "b-distribution", objective: "The household side assembles: panel, branch, lamp", entityIds: ["panel", "lamp"], action: "draw the branch", durationFrames: 32, dependencies: ["b-wave-ac"] },
      { id: "b-payoff", objective: "The energy arrives and the light comes on", entityIds: ["lamp"], action: "deliver the pellet and light the lamp", durationFrames: 44, dependencies: ["b-distribution"] },
      { id: "b-hold-payoff", objective: "The payoff holds — cause and effect, seen", entityIds: ["lamp"], action: "hold the lit lamp", durationFrames: 20, dependencies: ["b-payoff"] },
      { id: "b-home", objective: "The same neighborhood: the same house, roof and array", entityIds: ["house", "array"], action: "return to the identity frame", durationFrames: 24, dependencies: ["b-hold-payoff"] },
      { id: "b-journey", objective: "From sunlight to electricity — the journey completes", entityIds: ["house", "sun"], action: "hold the summary", durationFrames: 36, dependencies: ["b-home"] },
      { id: "b-hold-final", objective: "A readable closing hold", entityIds: ["house"], action: "hold the final frame", durationFrames: 36, dependencies: ["b-journey"] },
    ],
    scenes: [shot1, shot2, shot3, shot4, shot5, shot6, shot7, shot8],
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
        // Shot 3 → 4 holds the SAME cutaway (identity continuity).
        fromSceneId: "shot-3-pv-effect",
        toSceneId: "shot-4-generation",
        matches: [{ sourceId: "pv-cell", targetId: "pv-cell", componentAnchor: "junction-center" }],
        policy: "matched-cut",
        maxAnchorJumpPx: 2,
      },
      {
        // Shot 5 → 6: the cutaway hands off to the conversion system.
        fromSceneId: "shot-5-dc",
        toSceneId: "shot-6-conversion",
        matches: [],
        policy: "crossfade",
      },
      {
        // Shot 6 → 7: the household side assembles (the crossfade carries
        // the system view into the branch view).
        fromSceneId: "shot-6-conversion",
        toSceneId: "shot-7-power-home",
        matches: [],
        policy: "crossfade",
      },
      {
        // Shot 7 → 8: the payoff resolves to the establishing return.
        fromSceneId: "shot-7-power-home",
        toSceneId: "shot-8-resolution",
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
      waypoints: waypoints.map((wp) => [wp[0], wp[1]] as [number, number]),
    };
  }
}
