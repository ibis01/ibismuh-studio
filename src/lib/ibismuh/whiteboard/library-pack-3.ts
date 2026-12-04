// S-PAK-3 — the Whiteboard CHARACTER pack (WB-P2-C): the first human
// figures in the library — the corpus's faceless-minimal register (a clean
// circle head, rounded curved limbs, no face details), one consistent
// design language across the whole pack:
//
//   · proportions: adult head r=13 on a 140×170 frame, torso 63 units,
//     limbs weight 4, head/torso weight 4.5, detail 3 (L5's per-path
//     weight hierarchy BAKED — the hierarchy is in the strokes, not a
//     renderer knob);
//   · all strokes INK #1d3557 round caps — the figures ride the scene's
//     ink law (WB-P2-A: the ink stays the ink under any accent);
//   · stroke-only art (no pure fills) — the fill-after-outline law is
//     trivially satisfied and every stroke rides the hand scheduler;
//   · closed shapes: only the head circle (two half-arcs, one continuous
//     stroke, real winding);
//   · poses cover the corpus's registers: neutral, wave, point (both
//     sides), walk, sit, present, explain, think, listen, a child (the
//     family register's smaller proportions) and a two-figure family
//     holding hands (the sketch-family class composed INTO one asset).
//
// The P2-0 receipt's L2 verdict — "the library carries ZERO human
// characters" — is superseded BY THIS PACK; the P2-0 absence pins go red
// by design and the P2-C slice rewrites them with the pack named.
//
// Authoring laws — THE SAME seven the first two packs pinned (the W3
// validator gates every one of these at load; a failing built-in throws):
//   · every <path> is ONE stroke: a single M, no mid-path teleport;
//   · no path crosses itself (separate paths per stroke — crossings
//     BETWEEN paths are legal and common);
//   · stroke width 3–7, round caps, the house palette (stamped PER PATH —
//     the extractor's pen machinery reads path attributes, not group
//     inheritance);
//   · closed shapes close with real area (no degenerate retraces);
//   · stroke-only art: no pure fills;
//   · every path carries an id (the scheduler, events, and repairs
//     address elements by id — an anonymous path is invisible to them);
//   · ids are lowercase + hyphens, charset-legal (no -- or ::).
//
// Coordinates are asset-space (each viewBox); scenes place assets via
// Placement with remapPlacement. The sketch pass retraces these strokes
// at registration like every built-in (tags carry no "traced").

import { sanitizeSvg } from "./svg";
import type { WhiteboardAsset } from "./assets";
import { circlePath, INK, st } from "./library-pack";

const P = (
  id: string,
  viewBox: { w: number; h: number },
  tags: string[],
  svg: string,
  meta: Partial<Pick<WhiteboardAsset, "role" | "alts" | "a11y" | "headAnchor">> = {}
): WhiteboardAsset => ({ id, viewBox, tags, svg: sanitizeSvg(svg), ...meta });

const W_CORE = 4.5; // head + torso (the figure's mass)
const W_LIMB = 4; // arms + legs

// The shared adult head+torso vocabulary (the ONE design language).
const ADULT_HEAD = `<path id="ch-head" d="${circlePath(70, 28, 13)}" ${st(INK, W_CORE)}/>`;
const ADULT_TORSO = `<path id="ch-torso" d="M 70 41 C 67 62, 67 86, 70 104" ${st(INK, W_CORE)}/>`;

// The standing legs (shared by the standing poses).
const STAND_LEGS = [
  `<path id="ch-leg-l" d="M 70 104 C 64 124, 62 144, 63 163" ${st(INK, W_LIMB)}/>`,
  `<path id="ch-leg-r" d="M 70 104 C 76 124, 78 144, 77 163" ${st(INK, W_LIMB)}/>`,
];

const ARM_L_DOWN = `<path id="ch-arm-l" d="M 66 52 C 56 66, 52 84, 54 102" ${st(INK, W_LIMB)}/>`;
const ARM_R_DOWN = `<path id="ch-arm-r" d="M 74 52 C 84 66, 88 84, 86 102" ${st(INK, W_LIMB)}/>`;

export const LIBRARY_PACK_3: WhiteboardAsset[] = [
  P(
    "char-stand",
    { w: 140, h: 170 },
    ["character", "person", "people", "stand", "figure", "human"],
    [ADULT_HEAD, ADULT_TORSO, ARM_L_DOWN, ARM_R_DOWN, ...STAND_LEGS].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person standing neutrally, arms at their sides" }
  ),
  P(
    "char-wave",
    { w: 140, h: 170 },
    ["character", "person", "people", "wave", "greeting", "hello", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      ARM_L_DOWN,
      `<path id="ch-arm-r" d="M 74 52 C 86 44, 96 30, 99 16" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person waving one raised arm" }
  ),
  P(
    "char-point-right",
    { w: 140, h: 170 },
    ["character", "person", "people", "point", "present", "show", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      ARM_L_DOWN,
      `<path id="ch-arm-r" d="M 74 52 C 90 50, 106 49, 120 50" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person pointing to the right" }
  ),
  P(
    "char-point-left",
    { w: 140, h: 170 },
    ["character", "person", "people", "point", "present", "show", "human"],
    [
      ADULT_HEAD,
      `<path id="ch-torso" d="M 70 41 C 73 62, 73 86, 70 104" ${st(INK, W_CORE)}/>`,
      `<path id="ch-arm-l" d="M 66 52 C 50 50, 34 49, 20 50" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-arm-r" d="M 74 52 C 82 66, 86 84, 84 102" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-l" d="M 70 104 C 76 124, 78 144, 77 163" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-r" d="M 70 104 C 64 124, 62 144, 63 163" ${st(INK, W_LIMB)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person pointing to the left" }
  ),
  P(
    "char-walk",
    { w: 140, h: 170 },
    ["character", "person", "people", "walk", "move", "go", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      `<path id="ch-arm-l" d="M 66 52 C 54 62, 46 78, 44 96" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-arm-r" d="M 74 52 C 86 60, 92 76, 92 94" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-l" d="M 70 104 C 62 120, 54 140, 52 160" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-r" d="M 70 104 C 80 122, 86 142, 88 161" ${st(INK, W_LIMB)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person mid-stride, walking" }
  ),
  P(
    "char-sit",
    { w: 140, h: 170 },
    ["character", "person", "people", "sit", "seat", "rest", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      ARM_L_DOWN,
      ARM_R_DOWN,
      `<path id="ch-leg-l" d="M 70 104 C 84 106, 94 112, 100 118 C 104 124, 104 136, 102 148" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-r" d="M 70 104 C 82 100, 90 104, 96 110 C 100 116, 100 130, 98 142" ${st(INK, W_LIMB)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person seated, legs bent forward" }
  ),
  P(
    "char-present",
    { w: 140, h: 170 },
    ["character", "person", "people", "present", "board", "teach", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      `<path id="ch-arm-l" d="M 66 52 C 58 68, 56 86, 58 102" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-arm-r" d="M 74 52 C 88 46, 102 40, 116 34" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person presenting, one arm toward a board" }
  ),
  P(
    "char-explain",
    { w: 140, h: 170 },
    ["character", "person", "people", "explain", "open", "talk", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      `<path id="ch-arm-l" d="M 66 52 C 54 46, 44 38, 38 28" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-arm-r" d="M 74 52 C 86 46, 96 38, 102 28" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person with both arms open, explaining" }
  ),
  P(
    "char-think",
    { w: 140, h: 170 },
    ["character", "person", "people", "think", "idea", "ponder", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      ARM_L_DOWN,
      `<path id="ch-arm-r" d="M 74 52 C 84 46, 88 38, 86 32" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person thinking, one hand at the chin" }
  ),
  P(
    "char-listen",
    { w: 140, h: 170 },
    ["character", "person", "people", "listen", "hip", "wait", "human"],
    [
      ADULT_HEAD,
      ADULT_TORSO,
      ARM_L_DOWN,
      `<path id="ch-arm-r" d="M 74 52 C 86 62, 84 80, 72 84" ${st(INK, W_LIMB)}/>`,
      ...STAND_LEGS,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art person listening, one hand at the hip" }
  ),
  P(
    "char-child",
    { w: 140, h: 170 },
    ["character", "person", "people", "child", "kid", "small", "human"],
    [
      `<path id="ch-head" d="${circlePath(70, 74, 11)}" ${st(INK, W_CORE)}/>`,
      `<path id="ch-torso" d="M 70 85 C 69 98, 69 112, 70 122" ${st(INK, W_CORE)}/>`,
      `<path id="ch-arm-l" d="M 66 92 C 58 102, 56 114, 58 124" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-arm-r" d="M 74 92 C 82 102, 84 114, 82 124" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-l" d="M 70 122 C 65 136, 64 150, 65 164" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-leg-r" d="M 70 122 C 75 136, 76 150, 75 164" ${st(INK, W_LIMB)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 74 }, a11y: "A faceless line-art child standing, smaller proportions with a larger head ratio" }
  ),
  P(
    "char-family-hands",
    { w: 200, h: 170 },
    ["character", "people", "family", "parent", "child", "together", "human"],
    [
      // the adult (left)
      `<path id="ch-adult-head" d="${circlePath(55, 30, 13)}" ${st(INK, W_CORE)}/>`,
      `<path id="ch-adult-torso" d="M 55 43 C 52 64, 52 88, 55 106" ${st(INK, W_CORE)}/>`,
      `<path id="ch-adult-arm-l" d="M 51 54 C 43 68, 40 86, 42 104" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-adult-arm-r" d="M 59 54 C 78 66, 94 78, 108 84" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-adult-leg-l" d="M 55 106 C 49 126, 47 146, 48 164" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-adult-leg-r" d="M 55 106 C 61 126, 63 146, 62 164" ${st(INK, W_LIMB)}/>`,
      // the child (right), head-ratio honest, holding the adult's hand
      `<path id="ch-child-head" d="${circlePath(140, 62, 11)}" ${st(INK, W_CORE)}/>`,
      `<path id="ch-child-torso" d="M 140 73 C 138 88, 138 102, 140 112" ${st(INK, W_CORE)}/>`,
      `<path id="ch-child-arm-l" d="M 136 80 C 128 82, 118 84, 108 84" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-child-arm-r" d="M 144 80 C 150 90, 152 102, 150 112" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-child-leg-l" d="M 140 112 C 136 130, 135 148, 136 164" ${st(INK, W_LIMB)}/>`,
      `<path id="ch-child-leg-r" d="M 140 112 C 144 130, 145 148, 144 164" ${st(INK, W_LIMB)}/>`,
    ].join("\n"),
    { a11y: "Two faceless line-art figures — an adult and a child holding hands" }
  ),
];
