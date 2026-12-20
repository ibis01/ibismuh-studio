// GFX-SPRINT-05 — the PHOTOVOLTAIC CELL cross-section (Phase 4D, GFX-05B).
//
// A simplified silicon PV model with INDEPENDENTLY ADDRESSABLE layers:
// protective glass · front contact fingers · n-type silicon · the junction
// (depletion) region with the built-in FIELD arrows · p-type silicon ·
// rear contact · the external circuit · electron/hole markers · the
// incoming photon.
//
// The FACTUAL LAW (the U.S. DOE photovoltaic reference): a photon
// ABSORBED in the semiconductor creates an electron–hole pair; the
// junction's built-in field separates the charges (electrons drift to the
// n-side / front contact, holes to the p-side / rear contact); the metal
// contacts collect them and the external circuit carries the current to
// the load. The art's honesty laws:
//   • photons never travel through wires;
//   • electrons never pass through the inverter and become "AC electrons"
//     as a literal particle transformation — the inverter converts the
//     electrical POWER, and that story is told with waveform indicators,
//     not particle morphing;
//   • carriers and conventional current carry DISTINCT encodings (filled
//     steel disc − · open coral ring + · golden chevrons on the wires).
//
// Anchors expose: photon-entry, absorption point, junction band, both
// contact rails, circuit terminals — the choreography drives each layer
// independently.
//
// PURE — a pure function of its parameters.
// ---------------------------------------------------------------------------
import type { AssetDefinition, PathCommand } from "../../contracts";
import { anchor, circle, group, path, polygon, roundRect } from "../vector";

const PROVENANCE = {
  author: "GFX-05B authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

export interface PvCellParams {
  /** Cross-section width. */
  w: number;
  /** Layer band heights. */
  glassH: number;
  nH: number;
  junctionH: number;
  pH: number;
  rearH: number;
}

/** The charge-carrier markers — SEPARATE assets so the choreography can
 *  drift them (the honest-carrier law: electrons fill-drift toward the
 *  front contact, holes ring-drift toward the rear contact; neither ever
 *  rides a wire as a literal particle). */
export function electronMarker(id: string, r = 11): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -r - 3, y: -r - 3, width: 2 * r + 6, height: 2 * r + 6 },
    semanticTags: ["energy", "carrier", "electron"],
    root: group(`${id}/electron`, [
      path(`${id}/body`, circle(0, 0, r), { fill: "@solarSurface", stroke: "#ffffff", strokeWidth: 2.5 }),
    ], ["carrier"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

export function holeMarker(id: string, r = 11): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -r - 3, y: -r - 3, width: 2 * r + 6, height: 2 * r + 6 },
    semanticTags: ["energy", "carrier", "hole"],
    root: group(`${id}/hole`, [
      path(`${id}/ring`, circle(0, 0, r), { stroke: "@chargeAccent", strokeWidth: 3.5 }),
      path(`${id}/plus`, [
        { cmd: "M", coords: [-r * 0.45, 0] }, { cmd: "L", coords: [r * 0.45, 0] },
        { cmd: "M", coords: [0, -r * 0.45] }, { cmd: "L", coords: [0, r * 0.45] },
      ], { stroke: "@chargeAccent", strokeWidth: 2.5 }),
    ], ["carrier"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** The ELECTRON's minus sign rides inside its disc (the distinct encoding:
 *  electron = filled steel-blue disc with a − glyph; hole = open coral ring
 *  with a + glyph; conventional current = the separate golden chevron
 *  marker — never mixed). */
export function electronGlyph(id: string, r = 11): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -r - 3, y: -r - 3, width: 2 * r + 6, height: 2 * r + 6 },
    semanticTags: ["energy", "carrier", "electron"],
    root: group(`${id}/electron`, [
      path(`${id}/body`, circle(0, 0, r), { fill: "@solarSurface", stroke: "#ffffff", strokeWidth: 2.5 }),
      path(`${id}/minus`, [
        { cmd: "M", coords: [-r * 0.45, 0] }, { cmd: "L", coords: [r * 0.45, 0] },
      ], { stroke: "#ffffff", strokeWidth: 2.5 }),
    ], ["carrier"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** The CONVENTIONAL-CURRENT marker — a golden chevron pointing along its
 *  travel direction. Rides the external circuit only (carriers never ride
 *  wires; current never drifts inside the semiconductor). */
export function currentMarker(id: string, w = 26, h = 16): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -w / 2 - 4, y: -h / 2 - 4, width: w + 8, height: h + 8 },
    semanticTags: ["energy", "current", "conventional"],
    root: group(`${id}/current`, [
      path(`${id}/chevron`, polygon([
        [-w / 2, -h / 2],
        [w / 2, 0],
        [-w / 2, h / 2],
        [-w / 6, 0],
      ]), { fill: "@sunlight" }),
    ], ["indicator"]),
    anchors: [anchor("center", [0, 0]), anchor("tip", [w / 2, 0], [1, 0])],
    provenance: PROVENANCE,
  };
}

/** The generation burst — the small starflash popped at the absorption
 *  point when the photon is absorbed and the pair is created. */
export function generationBurst(id: string, r = 30): AssetDefinition {
  const spokes = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i < spokes * 2; i++) {
    const a = (Math.PI * i) / spokes;
    const rad = i % 2 === 0 ? r : r * 0.42;
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  return {
    id,
    version: 1,
    viewBox: { x: -r - 4, y: -r - 4, width: 2 * r + 8, height: 2 * r + 8 },
    semanticTags: ["energy", "generation", "burst"],
    root: group(`${id}/burst`, [
      path(`${id}/star`, polygon(pts), { fill: "@sunlight:light:0.2", opacity: 0.95 }),
    ], ["indicator"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** The layered cross-section. Origin: top-left of the glass; the semiconductor
 *  body spans x ∈ [0, w]; the external circuit rises on the LEFT side. */
export function pvCellCrossSection(id: string, p: PvCellParams): AssetDefinition {
  const { w, glassH, nH, junctionH, pH, rearH } = p;
  const glassY = 0;
  const nY = glassY + glassH;
  const jY = nY + nH;
  const pY = jY + junctionH;
  const rearY = pY + pH;
  const bottom = rearY + rearH;

  // Front contact fingers: short vertical strips through the glass into
  // the n-layer (the metal-collection law).
  const fingers: PathCommand[] = [];
  const fingerCount = 7;
  for (let i = 0; i < fingerCount; i++) {
    const x = (w / (fingerCount + 1)) * (i + 1) - 5;
    fingers.push(...polygon([
      [x, glassY + glassH * 0.4],
      [x + 10, glassY + glassH * 0.4],
      [x + 10, nY + nH * 0.3],
      [x, nY + nH * 0.3],
    ]));
  }
  const bus: PathCommand[] = polygon([
    [w - 26, glassY + glassH * 0.4],
    [w - 14, glassY + glassH * 0.4],
    [w - 14, nY + nH * 0.3],
    [w - 26, nY + nH * 0.3],
  ]);

  // The external circuit: from the front-contact bus up the left side,
  // across a load (lamp), down to the rear contact — the current loop.
  const loopY = glassY - 46;
  const circuit: PathCommand[] = [
    { cmd: "M", coords: [w - 20, nY + nH * 0.3] },
    { cmd: "L", coords: [w - 20, glassY + glassH * 0.2] },
    { cmd: "L", coords: [w - 4, glassY + glassH * 0.2] },
    { cmd: "L", coords: [w - 4, loopY] },
    { cmd: "L", coords: [64, loopY] },
    { cmd: "L", coords: [64, bottom - rearH * 0.5] },
    { cmd: "L", coords: [20, bottom - rearH * 0.5] },
  ];
  const circuitStroke: PathCommand[] = [
    { cmd: "M", coords: [w - 20, nY + nH * 0.3] },
    { cmd: "L", coords: [w - 20, glassY + glassH * 0.2] },
    { cmd: "L", coords: [w - 4, glassY + glassH * 0.2] },
    { cmd: "L", coords: [w - 4, loopY] },
    { cmd: "L", coords: [64, loopY] },
    { cmd: "L", coords: [64, bottom - rearH * 0.5] },
    { cmd: "L", coords: [20, bottom - rearH * 0.5] },
  ];

  // Carriers live as SEPARATE addressable assets (pv/electron, pv/hole) so
  // the choreography can drift them along the field — the cell carries only
  // the drift PATHS' endpoints via anchors.
  const photon = polygon([
    [-64, glassY + glassH * 0.45],
    [-26, glassY + glassH * 0.45 - 14],
    [-26, glassY + glassH * 0.45 - 5],
    [-10, glassY + glassH * 0.45],
    [-26, glassY + glassH * 0.45 + 5],
    [-26, glassY + glassH * 0.45 + 14],
  ]);

  // the junction's built-in ELECTRIC FIELD: the built-in field points from
  // the n-side to the p-side (n on top ⇒ arrows point DOWN the band); the
  // field sweeps electrons to the n-side and holes to the p-side.
  const fieldArrows: PathCommand[] = [];
  const arrowCount = 5;
  for (let i = 0; i < arrowCount; i++) {
    const ax = (w / (arrowCount + 1)) * (i + 1);
    const ay = jY + junctionH / 2;
    // a chevron pointing DOWN (transposed from the +x chevron)
    fieldArrows.push(...polygon([
      [ax - 8, ay - 6],
      [ax, ay + 8],
      [ax + 8, ay - 6],
      [ax, ay - 1],
    ]));
  }
  // thin separators between the layers (the readable-band law)
  const separators: PathCommand[] = [
    { cmd: "M", coords: [0, nY] }, { cmd: "L", coords: [w, nY] },
    { cmd: "M", coords: [0, jY] }, { cmd: "L", coords: [w, jY] },
    { cmd: "M", coords: [0, pY] }, { cmd: "L", coords: [w, pY] },
  ];

  return {
    id,
    version: 1,
    viewBox: { x: -84, y: loopY - 14, width: w + 108, height: bottom - loopY + 28 },
    semanticTags: ["energy", "pv-cell", "cutaway"],
    root: group(`${id}/cell`, [
      // semiconductor body
      path(`${id}/n-layer`, roundRect(0, nY, w, nH, 0), { fill: "@solarSurface:light:0.45" }),
      path(`${id}/junction`, polygon([
        [0, jY], [w, jY], [w, jY + junctionH], [0, jY + junctionH],
      ]), { fill: "@sunlight:light:0.5" }),
      path(`${id}/p-layer`, roundRect(0, pY, w, pH, 0), { fill: "@solarSurface:dark:0.32" }),
      path(`${id}/rear-contact`, roundRect(0, rearY, w, rearH, 0), { fill: "@outline:light:0.42" }),
      path(`${id}/separators`, separators, { stroke: "@outline:light:0.5", strokeWidth: 3 }),
      path(`${id}/field-arrows`, fieldArrows, { fill: "@outline:dark:0.12" }),
      // glass on top of the semiconductor body (drawn after = on top)
      path(`${id}/glass`, roundRect(0, glassY, w, glassH, 6), { fill: "@sky:light:0.62", stroke: "@outline:light:0.55", strokeWidth: 3 }),
      // contacts
      path(`${id}/front-fingers`, fingers, { fill: "@outline:light:0.42" }),
      path(`${id}/front-bus`, bus, { fill: "@outline:light:0.3" }),
      // external circuit + load
      path(`${id}/circuit-fill`, circuit, { stroke: "@outline:light:0.55", strokeWidth: 26 }),
      path(`${id}/circuit`, circuitStroke, { stroke: "@outline", strokeWidth: 7 }),
      path(`${id}/load-lamp`, circle(64, loopY, 26), { fill: "@sunlight:light:0.6", stroke: "@outline", strokeWidth: 5 }),
      path(`${id}/load-filament`, polygon([
        [54, loopY + 8], [74, loopY + 8], [69, loopY - 6], [59, loopY - 6],
      ]), { fill: "@outline" }),
      // carriers ride as separate instances — the cell draws the field only
      // the incoming photon (energy input — visually distinct from carriers)
      path(`${id}/photon`, photon, { fill: "@sunlight" }),
    ], ["cutaway"]),
    anchors: [
      anchor("photon-entry", [w * 0.4, glassY + glassH * 0.5], [1, 0]),
      anchor("absorption", [w * 0.52, nY + nH * 0.55]),
      anchor("junction-center", [w / 2, jY + junctionH / 2]),
      anchor("front-contact", [w - 20, nY + nH * 0.2]),
      anchor("rear-contact", [20, bottom - rearH * 0.5]),
      anchor("circuit-node", [w - 4, loopY]),
      anchor("load-lamp", [64, loopY]),
      anchor("n-band", [w / 2, nY + nH / 2]),
      anchor("p-band", [w / 2, pY + pH / 2]),
      anchor("glass-band", [w / 2, glassY + glassH / 2]),
      anchor("field-band", [w / 2, jY + junctionH / 2]),
      anchor("electron-collect", [w - 20, nY + nH * 0.15], [0, -1]),
      anchor("hole-collect", [24, rearY + rearH * 0.5], [0, 1]),
      anchor("circuit-current-entry", [w - 4, glassY + glassH * 0.2], [0, -1]),
    ],
    provenance: PROVENANCE,
  };
}
