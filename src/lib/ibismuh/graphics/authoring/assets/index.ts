// GFX-SPRINT-05 — the asset pack index (Phase 4).
//
// ONE default registry for the solar-energy benchmark: every asset family
// registered through the validated seam, with provenance recorded. The
// generalization fixture builds its OWN registry (no solar assets) — the
// compiler must never assume this pack exists (the no-benchmark-specific
// logic law).
//
// PURE — a pure function returning a fresh registry each call.
// ---------------------------------------------------------------------------
import { createAssetRegistry, type AssetRegistry } from "../asset-registry";
import {
  cloud,
  curvedTerrain,
  deciduousTree,
  distantBuildings,
  groundShadow,
  layeredHills,
  rayPacket,
  road,
  shrub,
  coniferTree,
  deciduousTreeFlat,
  sunDisc,
  tintOverlay,
  skyWash,
} from "./environment";
import { heroHouse, neighborHouse, warmWindowGlow } from "./architecture";
import { solarArray, selectedCellAsset, solarArrayStrip, solarModule } from "./energy/solar";
import { currentMarker, electronGlyph, electronMarker, generationBurst, holeMarker, pvCellCrossSection } from "./energy/pv-cell";
import {
  appliance,
  conversionWave,
  dcCable,
  distributionPanel,
  energyPellet,
  fan,
  inverter,
  lamp,
  photonMarker,
} from "./energy/electrical";

/** The benchmark's roof-plane corner values live with the plan; the pack
 *  registers the PARAMETERIZED builders' outputs for the canonical hero
 *  house geometry (the house's own anchors re-derive them at compile). */
export function solarBenchmarkRegistry(): AssetRegistry {
  const registry = createAssetRegistry();

  // Environment (Phase 4A)
  registry.register(skyWash("env/sky", 1920, 1080, 520));
  registry.register(layeredHills("env/hills", 1920, 520));
  registry.register(curvedTerrain("env/terrain", 1920, 700));
  registry.register(deciduousTree("env/tree-deciduous-1", 170, 3));
  registry.register(deciduousTree("env/tree-deciduous-2", 130, 21));
  registry.register(coniferTree("env/tree-conifer-1", 190, 5));
  registry.register(coniferTree("env/tree-conifer-2", 140, 23));
  registry.register(deciduousTree("env/tree-deciduous-3", 110, 51));
  registry.register(deciduousTreeFlat("env/tree-deciduous-flat", 170, 41));
  registry.register(shrub("env/shrub-1", 64, 9));
  registry.register(shrub("env/shrub-2", 44, 31));
  registry.register(cloud("env/cloud-1", 1.1, 13));
  registry.register(cloud("env/cloud-2", 0.8, 29));
  registry.register(cloud("env/cloud-3", 0.65, 37));
  registry.register(road("env/road", [160, 1010], [760, 872], 54));
  registry.register(distantBuildings("env/buildings", 1920, 560, 17));
  registry.register(groundShadow("env/shadow-generic", 120, 26));
  registry.register(sunDisc("env/sun", 74));
  registry.register(tintOverlay("env/tint", 1920, 1080));
  registry.register(tintOverlay("env/tint-soft", 1920, 1080, 0.05));

  // Architecture (Phase 4B) — the canonical hero-house geometry
  const hero = heroHouse("arch/hero-house", {
    wallW: 430,
    wallH: 250,
    depth: 190,
    gableH: 128,
    plinth: 26,
    overhang: 18,
    rails: true,
  });
  registry.register(hero);
  registry.register(neighborHouse("arch/neighbor-1", { wallW: 210, wallH: 120, depth: 90, gableH: 64, plinth: 14 }));
  registry.register(neighborHouse("arch/neighbor-2", { wallW: 170, wallH: 100, depth: 76, gableH: 54, plinth: 12 }));
  registry.register(neighborHouse("arch/neighbor-3", { wallW: 240, wallH: 132, depth: 100, gableH: 70, plinth: 16 }));

  // Solar (Phase 4C) — the array rides the hero roof's plane-A corners,
  // derived from the SAME anchors the house exposes (one geometry).
  const { A, B, C, D } = heroRoofPlaneA(hero);
  const plane = { A, B, C, D, cols: 5, rows: 2, gap: 0.06 };
  registry.register(solarArray("energy/solar-array", { ...plane, selected: undefined }));
  registry.register(selectedCellAsset("energy/selected-cell", { ...plane, selected: undefined }, 1, 0));
  registry.register(solarArrayStrip("energy/solar-array-strip", { ...plane, selected: undefined }));
  registry.register(solarModule("energy/solar-module", 340, 220, 4, 3));

  // PV cell (Phase 4D)
  registry.register(pvCellCrossSection("energy/pv-cell", {
    w: 1160,
    glassH: 64,
    nH: 96,
    junctionH: 54,
    pH: 96,
    rearH: 30,
  }));
  registry.register(electronMarker("energy/electron"));
  registry.register(electronGlyph("energy/electron-glyph"));
  registry.register(holeMarker("energy/hole"));
  registry.register(currentMarker("energy/current-marker"));
  registry.register(generationBurst("energy/generation-burst"));
  registry.register(rayPacket("env/ray-packet"));
  registry.register(warmWindowGlow("house/window-glow", 80, 80));

  // Electrical (Phase 4E)
  registry.register(dcCable("energy/cable-dc", [0, 0], [400, 0]));
  registry.register(inverter("energy/inverter", { w: 190, h: 230, depth: 56 }));
  registry.register(conversionWave("energy/conversion-wave", 640, 210));
  registry.register(distributionPanel("energy/panel", 120, 170));
  registry.register(lamp("house/lamp", 1));
  registry.register(fan("house/fan", 1));
  registry.register(appliance("house/tv", 200, 120, "tv"));
  registry.register(appliance("house/washer", 130, 150, "washer"));
  registry.register(energyPellet("energy/pellet"));
  registry.register(photonMarker("energy/photon"));

  return registry;
}

/** Extract the roof plane-A corner points from a hero house's own anchors —
 *  the ONE geometry law: the array derives from the house, never a second
 *  hand-typed roof. */
export function heroRoofPlaneA(hero: { anchors: ReadonlyArray<{ id: string; position: readonly [number, number] }> }): {
  A: [number, number];
  B: [number, number];
  C: [number, number];
  D: [number, number];
} {
  const at = (anchorId: string): [number, number] => {
    const a = hero.anchors.find((n) => n.id === anchorId);
    if (a === undefined) throw new Error(`heroRoofPlaneA: the hero house has no anchor "${anchorId}"`);
    return [a.position[0], a.position[1]];
  };
  return { A: at("roof-a-A"), B: at("roof-a-B"), C: at("roof-a-C"), D: at("roof-a-D") };
}
