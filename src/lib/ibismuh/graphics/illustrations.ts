// GFX-SPRINT-03 — the REUSABLE VECTOR ILLUSTRATION LIBRARY (WP-03).
//
// Original layered artwork, authored for this sprint (no third-party
// assets, no license encumbrance — §6 "Prefer original vector artwork").
// Every illustration is defined in the library's 24-unit design box (the
// same normalization law GRAPHICS_ICON_LIBRARY rides: sizePx scales the
// box; strokeWidth stays in box units so the relative weight survives at
// every drawn size), with:
//   - SEMANTIC LAYERS  — independent sub-artworks (a flap, a cell row, a
//     wheel) that enter/animate independently (the §6 requirement);
//   - NAMED ANCHORS    — connection points in box coordinates (the
//     composition engine routes connectors between anchors — the recorded
//     "detached connector" defect dies here: a connector is an edge
//     BETWEEN two named anchors, never a floating line);
//   - SEMANTIC COLOR TOKENS — layers cite art-token names ("sun",
//     "panel", "envelope"), resolved through the active ArtTheme at build
//     time (theme compatibility law: the SAME asset renders themed for
//     every direction);
//   - SUPPORTED ANIMATIONS — the choreography each layer accepts (the
//     motion scheduler refuses what the asset does not declare);
//   - SOURCE + LICENSE — the manifest fields every asset carries.
//
// Basic geometric shapes ARE allowed as components of an illustration;
// a single generic icon must never represent an entire complex scene —
// the environment builder (composition.ts) composes MULTIPLE assets for
// establishing shots.
//
// PURE — no fs, no DOM, no clock, no randomness. Consumed at doc-
// construction time; nothing in the engine core imports this file.
import type { GraphicsElement } from "./types";
import type { ArtTheme } from "./art-direction";
import { pathSegments, totalLength } from "../render-kernel/svg";

// ---------------------------------------------------------------------------
// The contract
// ---------------------------------------------------------------------------

/** The closed art-color token set — layers cite THESE, the theme resolves
 *  them (the theme-compatibility law; junk tokens refuse at build). */
export const ART_COLOR_TOKENS = [
  "sun", "sky", "panel", "cell", "wire", "dc", "ac", "house", "leaf",
  "ground", "envelope", "road", "machine", "vehicle", "paper",
  "ink", "inkSoft", "accent", "accent2", "good", "warn",
] as const;
export type ArtColorToken = (typeof ART_COLOR_TOKENS)[number];

export interface IllustrationLayer {
  /** The semantic layer name (stable; the motion scheduler cites it). */
  id: string;
  /** 24-box path data. */
  paths: string[];
  /** Stroke token (absent = "ink"). */
  color?: ArtColorToken;
  /** Fill token (absent = no fill). */
  fill?: ArtColorToken;
  /** Stroke width in box units (absent = the theme's art stroke). */
  strokeWidth?: number;
}

export interface Illustration {
  id: string;
  label: string;
  layers: IllustrationLayer[];
  /** Named anchors in 24-box coordinates (the connection law). */
  anchors: Record<string, { x: number; y: number }>;
  /** The choreography each layer supports (closed names the scheduler
   *  judges): "draw", "pop", "fade", "rise", "rotate", "pulse", "slide". */
  animations: string[];
  /** Licensing manifest fields (§17.13). */
  source: string;
  license: string;
}

// ---------------------------------------------------------------------------
// SOLAR SET — the Film A cast (original art, this sprint)
// ---------------------------------------------------------------------------

const SUN: Illustration = {
  id: "solar.sun",
  label: "Sun with animated rays",
  layers: [
    { id: "core", paths: ["M 12 7.2 A 4.8 4.8 0 1 1 11.99 7.2 Z"], fill: "sun", color: "sun", strokeWidth: 1.6 },
    { id: "rays", paths: [
      "M 12 1.6 L 12 4.4", "M 12 19.6 L 12 22.4",
      "M 1.6 12 L 4.4 12", "M 19.6 12 L 22.4 12",
      "M 4.8 4.8 L 6.8 6.8", "M 17.2 17.2 L 19.2 19.2",
      "M 4.8 19.2 L 6.8 17.2", "M 17.2 6.8 L 19.2 4.8",
    ], color: "sun", strokeWidth: 2.2 },
  ],
  anchors: { center: { x: 12, y: 12 }, rayFront: { x: 12, y: 4.4 }, rayDown: { x: 12, y: 19.6 } },
  animations: ["pop", "pulse", "fade", "draw"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const CLOUD: Illustration = {
  id: "solar.cloud",
  label: "Cloud",
  layers: [
    { id: "body", paths: ["M 6 17 A 4 4 0 0 1 6.6 9.06 A 5 5 0 0 1 16.2 7.7 A 3.8 3.8 0 0 1 17.6 17 Z"], fill: "paper", color: "inkSoft", strokeWidth: 1.5 },
  ],
  anchors: { base: { x: 12, y: 17 } },
  animations: ["fade", "slide", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const PANEL: Illustration = {
  id: "solar.panel",
  label: "Detailed photovoltaic panel (frame, cells, legs, glare)",
  layers: [
    { id: "legs", paths: ["M 5.5 19.5 L 4.6 22.4", "M 18.5 19.5 L 19.4 22.4"], color: "panel", strokeWidth: 1.8 },
    { id: "frame", paths: ["M 3.5 8.5 L 20.5 8.5 L 19.5 19.5 L 4.5 19.5 Z"], fill: "panel", color: "ink", strokeWidth: 0.5 },
    { id: "cells", paths: [
      "M 4.9 11.8 L 19.2 11.8", "M 4.7 15.6 L 19.4 15.6",
      "M 7.6 8.5 L 7.1 19.5", "M 11.1 8.5 L 11.1 19.5", "M 14.6 8.5 L 14.9 19.5", "M 18.1 8.5 L 18.6 19.5",
    ], color: "cell", strokeWidth: 0.9 },
    { id: "glare", paths: ["M 6 9.4 L 9.4 9.4 L 6.9 14 L 6 14 Z"], fill: "paper", color: "paper", strokeWidth: 0.2 },
  ],
  anchors: { cellTop: { x: 12, y: 8.5 }, cellBottom: { x: 12, y: 19.5 }, leftLeg: { x: 4.5, y: 22.5 }, rightLeg: { x: 19.5, y: 22.5 }, center: { x: 12, y: 14 }, right: { x: 20, y: 14 }, left: { x: 4, y: 14 }, top: { x: 12, y: 8.5 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const CELL: Illustration = {
  id: "solar.cell",
  label: "Single photovoltaic cell with busbars",
  layers: [
    { id: "body", paths: ["M 5 4 L 19 4 L 19 20 L 5 20 Z"], fill: "cell", color: "panel", strokeWidth: 1.8 },
    { id: "busbars", paths: ["M 9.7 4 L 9.7 20", "M 14.3 4 L 14.3 20"], color: "paper", strokeWidth: 1.2 },
    { id: "fingers", paths: [
      "M 6.5 6.5 L 17.5 6.5", "M 6.5 9 L 17.5 9", "M 6.5 11.5 L 17.5 11.5",
      "M 6.5 14 L 17.5 14", "M 6.5 16.5 L 17.5 16.5",
    ], color: "paper", strokeWidth: 0.7 },
  ],
  anchors: { top: { x: 12, y: 4 }, bottom: { x: 12, y: 20 }, left: { x: 5, y: 12 }, right: { x: 19, y: 12 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const CABLE: Illustration = {
  id: "solar.cable",
  label: "Electrical cable with plug ends",
  layers: [
    { id: "wire", paths: ["M 2 14 C 6 10, 10 16, 14 12 S 20 8, 22 10"], color: "wire", strokeWidth: 0.9 },
    { id: "plugA", paths: ["M 2 14 L 1 12.6 M 2 14 L 1 15.4"], color: "wire", strokeWidth: 0.9 },
    { id: "plugB", paths: ["M 22 10 L 23.2 8.6 M 22 10 L 23.2 11.4"], color: "wire", strokeWidth: 0.9 },
  ],
  anchors: { start: { x: 2, y: 14 }, end: { x: 22, y: 10 } },
  animations: ["draw", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const INVERTER: Illustration = {
  id: "solar.inverter",
  label: "Inverter with display (DC in, AC out)",
  layers: [
    { id: "terminals", paths: ["M 3.2 10 L 5.8 10", "M 18.2 14 L 20.8 14"], color: "wire", strokeWidth: 2 },
    { id: "body", paths: ["M 5.8 4.5 L 18.2 4.5 L 18.2 19.5 L 5.8 19.5 Z"], fill: "machine", color: "ink", strokeWidth: 1.8 },
    { id: "display", paths: ["M 8 7 L 16 7 L 16 12 L 8 12 Z"], fill: "paper", color: "ink", strokeWidth: 1.4 },
    { id: "acWave", paths: ["M 9 10.5 C 10 8.2, 11 8.2, 12 10.5 S 14 12.8, 15 10.5"], color: "ac", strokeWidth: 1.4 },
    { id: "vents", paths: ["M 8 15 L 16 15", "M 8 17 L 16 17"], color: "inkSoft", strokeWidth: 1.2 },
    { id: "dcLabel", paths: ["M 7 21.5 L 7 20.8 L 8.2 20.8 L 8.2 21.5"], color: "dc", strokeWidth: 1.6 },
  ],
  anchors: { dcIn: { x: 5.8, y: 10 }, acOut: { x: 18.2, y: 14 }, display: { x: 12, y: 9.5 }, center: { x: 12, y: 12 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const BATTERY: Illustration = {
  id: "solar.battery",
  label: "Battery with charge indicators",
  layers: [
    { id: "terminal", paths: ["M 9.5 2.2 L 14.5 2.2 L 14.5 4.4 L 9.5 4.4 Z"], fill: "machine", color: "ink", strokeWidth: 1.5 },
    { id: "case", paths: ["M 5 4.4 L 19 4.4 L 19 21.8 L 5 21.8 Z"], fill: "machine", color: "ink", strokeWidth: 1.8 },
    { id: "bars", paths: ["M 7.4 18.6 L 10 18.6 L 10 14.4 L 7.4 14.4 Z", "M 11.2 18.6 L 13.8 18.6 L 13.8 11.2 L 11.2 11.2 Z", "M 15 18.6 L 16.6 18.6 L 16.6 7.6 L 15 7.6 Z"], fill: "good", color: "good", strokeWidth: 1 },
  ],
  anchors: { terminal: { x: 12, y: 2.2 }, top: { x: 12, y: 4.4 }, center: { x: 12, y: 13 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const METER: Illustration = {
  id: "solar.meter",
  label: "Electricity meter (dial + needle)",
  layers: [
    { id: "case", paths: ["M 4 4 L 20 4 L 20 20 L 4 20 Z"], fill: "paper", color: "ink", strokeWidth: 1.8 },
    { id: "ticks", paths: ["M 7 15.5 L 8.4 15.5", "M 11.3 15.5 L 12.7 15.5", "M 15.6 15.5 L 17 15.5"], color: "inkSoft", strokeWidth: 1.1 },
    { id: "needle", paths: ["M 12 16 L 12 8.5"], color: "accent", strokeWidth: 1.8 },
    { id: "hub", paths: ["M 12 16.6 A 0.9 0.9 0 1 1 12.01 16.6 Z"], fill: "accent", color: "accent", strokeWidth: 0.8 },
  ],
  anchors: { center: { x: 12, y: 12 }, left: { x: 4, y: 12 }, right: { x: 20, y: 12 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const HOUSE: Illustration = {
  id: "solar.house",
  label: "Residential house (walls, roof, door, window)",
  layers: [
    { id: "walls", paths: ["M 4.5 11 L 4.5 20.5 L 19.5 20.5 L 19.5 11"], fill: "paper", color: "house", strokeWidth: 1.8 },
    { id: "roof", paths: ["M 2.8 11.4 L 12 3.6 L 21.2 11.4"], color: "house", strokeWidth: 2 },
    { id: "door", paths: ["M 10 20.5 L 10 14.5 L 14 14.5 L 14 20.5"], fill: "house", color: "house", strokeWidth: 1.4 },
    { id: "window", paths: ["M 6 13 L 8.8 13 L 8.8 16 L 6 16 Z"], fill: "sky", color: "house", strokeWidth: 1.2 },
  ],
  anchors: { roofTop: { x: 12, y: 3.6 }, door: { x: 12, y: 20.5 }, center: { x: 12, y: 14 }, left: { x: 4.5, y: 16 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const LAMP: Illustration = {
  id: "solar.lamp",
  label: "Interior lighting (bulb + glow)",
  layers: [
    { id: "glow", paths: [
      "M 12 1.8 L 12 3.6", "M 4.9 4.9 L 6.2 6.2", "M 19.1 4.9 L 17.8 6.2",
    ], color: "warn", strokeWidth: 1.8 },
    { id: "bulb", paths: ["M 12 5 A 4.4 4.4 0 0 1 16.4 9.4 C 16.4 12 14.6 13.2 14.6 15.2 L 9.4 15.2 C 9.4 13.2 7.6 12 7.6 9.4 A 4.4 4.4 0 0 1 12 5 Z"], fill: "warn", color: "warn", strokeWidth: 1.5 },
    { id: "base", paths: ["M 9.6 17 L 14.4 17", "M 10 19 L 14 19"], color: "inkSoft", strokeWidth: 1.6 },
    { id: "filament", paths: ["M 10.6 9.6 L 12 11.4 L 13.4 9.6"], color: "paper", strokeWidth: 1.1 },
  ],
  anchors: { center: { x: 12, y: 10 }, base: { x: 12, y: 19 } },
  animations: ["pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const APPLIANCE: Illustration = {
  id: "solar.appliance",
  label: "Household appliance (washer)",
  layers: [
    { id: "body", paths: ["M 4 3.5 L 20 3.5 L 20 20.5 L 4 20.5 Z"], fill: "paper", color: "ink", strokeWidth: 1.8 },
    { id: "door", paths: ["M 12 12 A 4.6 4.6 0 1 1 12.01 12 Z"], fill: "sky", color: "ink", strokeWidth: 1.5 },
    { id: "panel", paths: ["M 6.4 6 L 10.5 6", "M 17.6 6 L 17.6 6.02"], color: "accent2", strokeWidth: 1.6 },
  ],
  anchors: { center: { x: 12, y: 12 }, top: { x: 12, y: 3.5 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const PYLON: Illustration = {
  id: "solar.pylon",
  label: "Power grid pylon with lines",
  layers: [
    { id: "wires", paths: ["M 0.5 5.5 L 23.5 5.5"], color: "wire", strokeWidth: 1.1 },
    { id: "arms", paths: ["M 4 7.5 L 20 7.5", "M 6.5 11.5 L 17.5 11.5"], color: "machine", strokeWidth: 1.6 },
    { id: "tower", paths: ["M 9 4 L 7 21.5 M 15 4 L 17 21.5", "M 9.6 4 L 14.4 4", "M 8.4 10 L 15.6 10 M 7.9 15 L 16.1 15", "M 10.5 10 L 13.5 15 M 13.5 10 L 10.5 15 M 10 15 L 14 21.5 M 14 15 L 10 21.5"], color: "machine", strokeWidth: 1.4 },
  ],
  anchors: { top: { x: 12, y: 4 }, base: { x: 12, y: 21.5 }, left: { x: 6.5, y: 11.5 }, right: { x: 17.5, y: 11.5 } },
  animations: ["draw", "fade", "pop"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

// ---------------------------------------------------------------------------
// LOGISTICS SET — the Film C cast (original art, this sprint)
// ---------------------------------------------------------------------------

const ENVELOPE: Illustration = {
  id: "logistics.envelope",
  label: "Envelope with independent flap",
  layers: [
    { id: "body", paths: ["M 2.8 6 L 21.2 6 L 21.2 18 L 2.8 18 Z"], fill: "paper", color: "ink", strokeWidth: 1.7 },
    { id: "flap", paths: ["M 2.8 6 L 12 13 L 21.2 6"], fill: "envelope", color: "ink", strokeWidth: 1.7 },
    { id: "seal", paths: ["M 12 15.4 A 1.2 1.2 0 1 1 12.01 15.4 Z"], fill: "accent", color: "accent", strokeWidth: 0.9 },
  ],
  anchors: { flapTip: { x: 12, y: 13 }, bodyTop: { x: 12, y: 6 }, bodyBottom: { x: 12, y: 18 }, left: { x: 2.8, y: 12 }, right: { x: 21.2, y: 12 }, center: { x: 12, y: 12 } },
  animations: ["draw", "pop", "fade", "slide"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const LETTER: Illustration = {
  id: "logistics.letter",
  label: "Handwritten letter (folded sheet)",
  layers: [
    { id: "sheet", paths: ["M 5 3.5 L 19 3.5 L 19 20.5 L 5 20.5 Z"], fill: "paper", color: "ink", strokeWidth: 1.7 },
    { id: "lines", paths: ["M 7.5 8 L 16.5 8", "M 7.5 11 L 16.5 11", "M 7.5 14 L 14.5 14", "M 7.5 17 L 12 17"], color: "inkSoft", strokeWidth: 1.2 },
    { id: "stamp", paths: ["M 15.4 5.4 L 17.6 5.4 L 17.6 7.6 L 15.4 7.6 Z"], fill: "accent", color: "accent", strokeWidth: 0.9 },
  ],
  anchors: { top: { x: 12, y: 3.5 }, bottom: { x: 12, y: 20.5 }, center: { x: 12, y: 12 } },
  animations: ["draw", "pop", "fade", "slide"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const POSTBOX: Illustration = {
  id: "logistics.postbox",
  label: "Postbox with slot",
  layers: [
    { id: "legs", paths: ["M 8 17 L 8 21.8", "M 16 17 L 16 21.8"], color: "machine", strokeWidth: 1.8 },
    { id: "body", paths: ["M 5 8.5 A 7 3.4 0 0 1 19 8.5 L 19 17 L 5 17 Z"], fill: "accent", color: "ink", strokeWidth: 1.7 },
    { id: "slot", paths: ["M 8.5 11 L 15.5 11"], color: "paper", strokeWidth: 1.6 },
  ],
  anchors: { slot: { x: 12, y: 11 }, base: { x: 12, y: 21.8 }, center: { x: 12, y: 13 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const VAN: Illustration = {
  id: "logistics.van",
  label: "Collection vehicle (van, rotating wheels)",
  layers: [
    { id: "body", paths: ["M 2 16.5 L 2 7.5 L 14 7.5 L 14 16.5 Z"], fill: "vehicle", color: "ink", strokeWidth: 1.7 },
    { id: "cab", paths: ["M 14 10.5 L 19.4 10.5 L 22 14.4 L 22 16.5 L 14 16.5 Z"], fill: "vehicle", color: "ink", strokeWidth: 1.7 },
    { id: "window", paths: ["M 15.4 12 L 18.6 12 L 20.4 14.4 L 15.4 14.4 Z"], fill: "sky", color: "ink", strokeWidth: 1.1 },
    { id: "wheels", paths: ["M 6.4 18 A 1.9 1.9 0 1 1 6.41 18 Z", "M 17.8 18 A 1.9 1.9 0 1 1 17.81 18 Z"], fill: "ink", color: "ink", strokeWidth: 1.2 },
  ],
  anchors: { rear: { x: 2, y: 12 }, front: { x: 22, y: 14 }, wheels: { x: 12, y: 18 }, center: { x: 12, y: 13 } },
  animations: ["draw", "pop", "fade", "slide", "rotate"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const TRUCK: Illustration = {
  id: "logistics.truck",
  label: "Delivery truck (container, cab, rotating wheels)",
  layers: [
    { id: "container", paths: ["M 1.5 15.5 L 1.5 5.5 L 15 5.5 L 15 15.5 Z"], fill: "paper", color: "ink", strokeWidth: 1.7 },
    { id: "containerLines", paths: ["M 4.5 5.5 L 4.5 15.5", "M 7.5 5.5 L 7.5 15.5", "M 10.5 5.5 L 10.5 15.5", "M 13 5.5 L 13 15.5"], color: "inkSoft", strokeWidth: 0.9 },
    { id: "cab", paths: ["M 15 9 L 19.6 9 L 22.5 13.6 L 22.5 15.5 L 15 15.5 Z"], fill: "vehicle", color: "ink", strokeWidth: 1.7 },
    { id: "window", paths: ["M 16.4 10.8 L 19 10.8 L 20.8 13.6 L 16.4 13.6 Z"], fill: "sky", color: "ink", strokeWidth: 1 },
    { id: "wheels", paths: ["M 5.4 17.6 A 2 2 0 1 1 5.41 17.6 Z", "M 18.8 17.6 A 2 2 0 1 1 18.81 17.6 Z"], fill: "ink", color: "ink", strokeWidth: 1.2 },
  ],
  anchors: { rear: { x: 1.5, y: 11 }, front: { x: 22.5, y: 14 }, wheels: { x: 12, y: 17.6 }, center: { x: 12, y: 11.5 } },
  animations: ["draw", "pop", "fade", "slide", "rotate"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const WAREHOUSE: Illustration = {
  id: "logistics.warehouse",
  label: "Sorting warehouse",
  layers: [
    { id: "walls", paths: ["M 3 20.5 L 3 9.5 L 12 4 L 21 9.5 L 21 20.5"], fill: "machine", color: "ink", strokeWidth: 1.7 },
    { id: "door", paths: ["M 9 20.5 L 9 12.5 L 15 12.5 L 15 20.5"], fill: "road", color: "ink", strokeWidth: 1.4 },
    { id: "doorSlats", paths: ["M 9 14.5 L 15 14.5", "M 9 16.5 L 15 16.5", "M 9 18.5 L 15 18.5"], color: "inkSoft", strokeWidth: 0.9 },
    { id: "sign", paths: ["M 9.5 6.8 L 14.5 6.8"], color: "accent", strokeWidth: 1.4 },
  ],
  anchors: { door: { x: 12, y: 20.5 }, top: { x: 12, y: 4 }, left: { x: 3, y: 16 }, right: { x: 21, y: 16 }, center: { x: 12, y: 14 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const CONVEYOR: Illustration = {
  id: "logistics.conveyor",
  label: "Conveyor belt with rollers",
  layers: [
    { id: "belt", paths: ["M 2 14.5 L 22 14.5"], color: "ink", strokeWidth: 2.2 },
    { id: "rollers", paths: [
      "M 5 16.4 A 1 1 0 1 1 5.01 16.4 Z", "M 12 16.4 A 1 1 0 1 1 12.01 16.4 Z", "M 19 16.4 A 1 1 0 1 1 19.01 16.4 Z",
    ], fill: "machine", color: "ink", strokeWidth: 1 },
    { id: "legs", paths: ["M 5 17.4 L 5 21.5", "M 19 17.4 L 19 21.5", "M 3 21.5 L 7 21.5", "M 17 21.5 L 21 21.5"], color: "ink", strokeWidth: 1.6 },
  ],
  anchors: { start: { x: 2, y: 12.5 }, end: { x: 22, y: 12.5 }, belt: { x: 12, y: 12.5 } },
  animations: ["draw", "fade", "pop"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const SORTER: Illustration = {
  id: "logistics.sorter",
  label: "Sorting machine (chute in, routed bins out)",
  layers: [
    { id: "body", paths: ["M 4 3 L 20 3 L 20 21 L 4 21 Z"], fill: "machine", color: "ink", strokeWidth: 1.7 },
    { id: "intake", paths: ["M 1 6 L 4 6 L 4 10 L 1 10 Z"], fill: "road", color: "ink", strokeWidth: 1.3 },
    { id: "binA", paths: ["M 21 7 L 23.4 7 L 23.4 12 L 21 12 Z"], fill: "accent", color: "ink", strokeWidth: 1.2 },
    { id: "binB", paths: ["M 21 15 L 23.4 15 L 23.4 20 L 21 20 Z"], fill: "accent2", color: "ink", strokeWidth: 1.2 },
    { id: "routes", paths: ["M 12 9 L 21 9.5", "M 12 15 L 21 17.5"], color: "inkSoft", strokeWidth: 1.2 },
    { id: "scanner", paths: ["M 12 11.4 A 1.3 1.3 0 1 1 12.01 11.4 Z"], fill: "accent", color: "accent", strokeWidth: 1 },
  ],
  anchors: { intake: { x: 1, y: 8 }, scanner: { x: 12, y: 11.4 }, binA: { x: 23.4, y: 9.5 }, binB: { x: 23.4, y: 17.5 }, center: { x: 12, y: 12 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const SCANNER: Illustration = {
  id: "logistics.scanner",
  label: "Barcode scanner with beam",
  layers: [
    { id: "beam", paths: ["M 12 8 L 12 1.5"], color: "warn", strokeWidth: 1.4 },
    { id: "body", paths: ["M 8.5 8 L 15.5 8 L 15.5 14 L 8.5 14 Z"], fill: "machine", color: "ink", strokeWidth: 1.6 },
    { id: "grip", paths: ["M 10.5 14 L 10.5 21 L 13.5 21 L 13.5 14"], fill: "machine", color: "ink", strokeWidth: 1.5 },
  ],
  anchors: { tip: { x: 12, y: 1.5 }, body: { x: 12, y: 11 }, base: { x: 12, y: 21 } },
  animations: ["draw", "pop", "fade", "pulse"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const ROAD: Illustration = {
  id: "logistics.road",
  label: "Road segment with center dashes",
  layers: [
    { id: "surface", paths: ["M 0.8 21 L 6 8.5 L 23.2 8.5 L 23.2 12.5 L 8 12.5 L 4.6 21 Z"], fill: "road", color: "road", strokeWidth: 1.2 },
    { id: "dashes", paths: ["M 9 10.5 L 13 10.5", "M 15.5 10.5 L 19.5 10.5"], color: "paper", strokeWidth: 1.1 },
  ],
  anchors: { start: { x: 0.8, y: 19 }, end: { x: 23.2, y: 10.5 } },
  animations: ["draw", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const HOUSES: Illustration = {
  id: "logistics.houses",
  label: "Residential row (two houses)",
  layers: [
    { id: "houseA", paths: ["M 2 20.5 L 2 13 L 7 9 L 12 13 L 12 20.5 Z"], fill: "paper", color: "house", strokeWidth: 1.6 },
    { id: "houseB", paths: ["M 13 20.5 L 13 14 L 17.5 10.5 L 22 14 L 22 20.5 Z"], fill: "paper", color: "house", strokeWidth: 1.6 },
    { id: "doorA", paths: ["M 5.8 20.5 L 5.8 16.5 L 8.2 16.5 L 8.2 20.5"], color: "house", strokeWidth: 1.2 },
    { id: "doorB", paths: ["M 16.5 20.5 L 16.5 17 L 18.5 17 L 18.5 20.5"], color: "house", strokeWidth: 1.2 },
  ],
  anchors: { doorA: { x: 7, y: 20.5 }, doorB: { x: 17.5, y: 20.5 }, center: { x: 12, y: 17 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

const DESTINATION: Illustration = {
  id: "logistics.destination",
  label: "Delivery destination (doorstep + flag)",
  layers: [
    { id: "doorframe", paths: ["M 4.5 21.5 L 4.5 5.5 L 19.5 5.5 L 19.5 21.5"], fill: "paper", color: "house", strokeWidth: 1.8 },
    { id: "step", paths: ["M 2.5 21.5 L 21.5 21.5"], color: "ground", strokeWidth: 2 },
    { id: "mat", paths: ["M 8 21.5 L 16 21.5 L 16 19.6 L 8 19.6 Z"], fill: "accent2", color: "accent2", strokeWidth: 1 },
    { id: "flag", paths: ["M 17 5.5 L 17 1.8 L 22 3.2 L 17 4.6"], fill: "accent", color: "accent", strokeWidth: 1.2 },
  ],
  anchors: { doorstep: { x: 12, y: 19.6 }, center: { x: 12, y: 14 }, flag: { x: 19, y: 3 } },
  animations: ["draw", "pop", "fade"],
  source: "original artwork authored for GFX-SPRINT-03",
  license: "repository license (project-original)",
};

// ---------------------------------------------------------------------------
// The registry — the ONE asset table (§6's stable identifiers)
// ---------------------------------------------------------------------------

export const ILLUSTRATIONS: Readonly<Record<string, Illustration>> = {
  [SUN.id]: SUN,
  [CLOUD.id]: CLOUD,
  [PANEL.id]: PANEL,
  [CELL.id]: CELL,
  [CABLE.id]: CABLE,
  [INVERTER.id]: INVERTER,
  [BATTERY.id]: BATTERY,
  [METER.id]: METER,
  [HOUSE.id]: HOUSE,
  [LAMP.id]: LAMP,
  [APPLIANCE.id]: APPLIANCE,
  [PYLON.id]: PYLON,
  [ENVELOPE.id]: ENVELOPE,
  [LETTER.id]: LETTER,
  [POSTBOX.id]: POSTBOX,
  [VAN.id]: VAN,
  [TRUCK.id]: TRUCK,
  [WAREHOUSE.id]: WAREHOUSE,
  [CONVEYOR.id]: CONVEYOR,
  [SORTER.id]: SORTER,
  [SCANNER.id]: SCANNER,
  [ROAD.id]: ROAD,
  [HOUSES.id]: HOUSES,
  [DESTINATION.id]: DESTINATION,
};

/** The asset-validation sweep: every illustration must carry ≥ 1 layer,
 *  ≥ 1 anchor, ≥ 1 animation, license + source strings, and its layer
 *  tokens + anchors must resolve. Returns human-readable failures. */
export function validateIllustrations(): string[] {
  const problems: string[] = [];
  for (const ill of Object.values(ILUSTRATIONS_SAFE)) {
    if (ill.layers.length === 0) problems.push(`${ill.id}: no layers`);
    if (Object.keys(ill.anchors).length === 0) problems.push(`${ill.id}: no anchors`);
    if (ill.animations.length === 0) problems.push(`${ill.id}: no animations`);
    if (ill.source.trim() === "" || ill.license.trim() === "") problems.push(`${ill.id}: missing source/license manifest`);
    for (const layer of ill.layers) {
      for (const token of [layer.color, layer.fill]) {
        if (token !== undefined && !ART_COLOR_TOKENS.includes(token)) {
          problems.push(`${ill.id}.${layer.id}: unknown color token "${token}"`);
        }
      }
      if (layer.paths.length === 0) problems.push(`${ill.id}.${layer.id}: no paths`);
    }
  }
  return problems;
}
// (alias kept internal — the registry object literal above is the truth)
const ILUSTRATIONS_SAFE = ILLUSTRATIONS;

// ---------------------------------------------------------------------------
// The builder — theme resolution + layered element assembly
// ---------------------------------------------------------------------------

/** Resolve a semantic token through the theme (the theme-compatibility
 *  law). Refuses unknown tokens (a typo must fail the build, not render
 *  as the default ink). */
export function artColor(theme: ArtTheme, token: ArtColorToken): string {
  if (token === "ink") return theme.palette.ink;
  if (token === "inkSoft") return theme.palette.inkSoft;
  if (token === "accent") return theme.palette.accent;
  if (token === "accent2") return theme.palette.accent2;
  if (token === "good") return theme.palette.good;
  if (token === "warn") return theme.palette.warn;
  const v = (theme.palette.art as Record<string, string | undefined>)[token];
  if (v === undefined) throw new Error(`artColor: unknown art token "${token}" for theme ${theme.id}`);
  return v;
}

export interface IllustrationBuildOptions {
  /** The ILLUSTRATION id (the registry key, e.g. "solar.panel"). */
  illId: string;
  theme: ArtTheme;
  /** Scene-unit TOP-LEFT of the sizePx box (the icon anchor law). */
  at: { x: number; y: number };
  sizePx: number;
  /** The per-layer enter plan: layer id → { kind, atMs } — the motion
   *  scheduler's output; absent layers get the default draw/pop plan.
   *  When a plan is provided it SELECTS (only the named layers build —
   *  the elementsPerScene wall is the composer's budget). */
  layerPlan?: Record<string, { kind: "draw" | "pop" | "fade" | "rise" | "slide"; atMs: number; durationMs?: number }>;
  /** Per-layer rotateDeg tween (wheels!) — channel keys in scene ms. */
  layerSpin?: Record<string, { delayMs: number; durationMs: number; degPerLoop: number; loops: number }>;
  /** The element id stem (children get `${stem}-${layer.id}`). */
  id: string;
  /** The whole-artwork enter atMs (children default-plan from it). */
  delayMs?: number;
  /** Per-layer opacity (the depth law: back layers slightly softer). */
  layerOpacity?: Record<string, number>;
}

/** The scene coordinates of a named anchor: `at` + box coords × sizePx/24
 *  (the normalization law inverted). Throws on unknown anchors — a typo
 *  must fail the build, not float a connector. */
export function resolveAnchor(
  ill: Illustration,
  anchor: string,
  at: { x: number; y: number },
  sizePx: number,
): { x: number; y: number } {
  const a = ill.anchors[anchor];
  if (a === undefined) {
    throw new Error(`resolveAnchor: "${ill.id}" has no anchor "${anchor}" (has: ${Object.keys(ill.anchors).join(", ")})`);
  }
  const k = sizePx / 24;
  return { x: at.x + a.x * k, y: at.y + a.y * k };
}

/** Assemble ONE illustration into scene elements: a group claiming one
 *  icon element per LAYER (each layer = its own payload = independent
 *  color/fill/motion — the §6 layered law). Deterministic order: the
 *  group first, then layers in declared order (the composer's assembly
 *  keeps doc order). Layer enters default to staggered draws from the
 *  artwork delay. */
export function buildIllustration(opts: IllustrationBuildOptions): GraphicsElement[] {
  const ill = ILLUSTRATIONS[opts.illId];
  if (ill === undefined) throw new Error(`buildIllustration: unknown illustration "${opts.illId}"`);
  const theme = opts.theme;
  const baseDelay = opts.delayMs ?? 0;
  const artStroke = theme.stroke.art;
  const children: GraphicsElement[] = [];
  // When a layer plan is provided it SELECTS (only the named layers build
  // — the elementsPerScene wall is the budget the composer manages);
  // without one, every declared layer builds with the default plan.
  const selected = opts.layerPlan !== undefined
    ? ill.layers.filter((l) => opts.layerPlan?.[l.id] !== undefined)
    : ill.layers;
  if (selected.length === 0) {
    throw new Error(`buildIllustration(${opts.id}): the layer plan names none of "${ill.id}"'s layers (${ill.layers.map((l) => l.id).join(", ")})`);
  }
  selected.forEach((layer, idx) => {
    const plan = opts.layerPlan?.[layer.id] ?? {
      kind: (ill.animations.includes("draw") ? "draw" : ill.animations.includes("pop") ? "pop" : "fade") as
        | "draw" | "pop" | "fade" | "rise" | "slide",
      atMs: baseDelay + idx * theme.motion.staggerMs,
    };
    const dur = plan.durationMs ?? (plan.kind === "draw" ? 900 : theme.motion.enterMs);
    const spin = opts.layerSpin?.[layer.id];
    const opacity = opts.layerOpacity?.[layer.id];
    children.push({
      id: `${opts.id}-${layer.id}`,
      kind: "icon",
      at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
      icon: {
        paths: layer.paths,
        color: artColor(theme, layer.color ?? "ink"),
        ...(layer.fill !== undefined ? { fill: artColor(theme, layer.fill) } : {}),
        strokeWidth: layer.strokeWidth ?? artStroke,
        sizePx: opts.sizePx,
      },
      enter: { kind: plan.kind, durationMs: dur, delayMs: plan.atMs, ease: plan.kind === "pop" ? "pop" : "ease-out" },
      ...(spin !== undefined
        ? {
            tweens: [{
              delayMs: spin.delayMs,
              durationMs: spin.durationMs,
              channels: [{
                channel: "rotateDeg",
                keys: Array.from({ length: spin.loops + 1 }, (_, i) => ({
                  tMs: Math.round((spin.durationMs * i) / spin.loops),
                  value: spin.degPerLoop * i,
                  ease: "linear" as const,
                })),
              }],
            }],
          }
        : {}),
      ...(opacity !== undefined ? { opacity } : {}),
    });
  });
  const group: GraphicsElement = {
    id: opts.id,
    kind: "group",
    at: { x: opts.at.x, y: opts.at.y, scale: 1, rotateDeg: 0 },
    group: { children: children.map((c) => c.id) },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  return [group, ...children];
}

/** The measured DRAW LENGTH of one illustration's layers in 24-box units —
 *  the sequential-reveal share law's input (the TrimModifier mapping). */
export function illustrationLayerLengths(illId: string): number[] {
  const ill = ILLUSTRATIONS[illId];
  if (ill === undefined) throw new Error(`illustrationLayerLengths: unknown "${illId}"`);
  return ill.layers.map((l) =>
    l.paths.reduce((s, d) => s + totalLength(pathSegments(d)), 0),
  );
}
