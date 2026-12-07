// S-PAK-5 — the Whiteboard TRANSPORT + INFRASTRUCTURE pack (the
// productization milestone's Workstream C1): the domain kit the reference
// infographic demands — rail/station, road vehicles, the crane and the
// barrier, the stakeholder figures (worker/manager/contractor/crew), the
// route/pin/flag wayfinding set, the process/checklist/gate grammar, the
// warning and control-room furniture, and the built-environment motifs
// (bridge, tunnel, power node).
//
// ONE STYLE FAMILY: every asset rides the same hand-wobbled C-curve line
// language, the same three nib weights (W_CORE/W_FRAME/W_DETAIL), and the
// house palette (INK + the five secondaries the scene-accent remap owns).
//
// Authoring laws — THE SAME seven the first four packs pinned (the W3
// validator gates every one of these at load; a failing built-in throws):
//   · every <path> is ONE stroke: a single M, no mid-path teleport;
//   · no path crosses itself (crossings BETWEEN paths are legal);
//   · stroke width 3–7, round caps, the house palette (stamped PER PATH);
//   · closed shapes close with real area (no degenerate retraces);
//   · pure fills only AFTER their outline (this pack stays stroke-only);
//   · every path carries an id; ids are lowercase + hyphens, charset-legal;
//   · the figures carry headAnchor (the P2-F attach law's seam — speech
//     bubbles and marks hang at the head, where a human looks).

import { sanitizeSvg } from "./svg";
import type { WhiteboardAsset } from "./assets";
import { circlePath, BLUE, RED, TEAL, GOLD, GREEN, INK, st } from "./library-pack";

const P = (
  id: string,
  viewBox: { w: number; h: number },
  tags: string[],
  svg: string,
  meta: Partial<Pick<WhiteboardAsset, "role" | "alts" | "a11y" | "headAnchor">> = {}
): WhiteboardAsset => ({ id, viewBox, tags, svg: sanitizeSvg(svg), ...meta });

const W_CORE = 4.5;
const W_FRAME = 4;
const W_DETAIL = 3.5;

// The pack's figure vocabulary — the SAME adult design language pack-3
// pinned (head circle + wobble torso + limb pairs), at the same 140×190
// grid, so the stakeholders read as ONE cast.
const FIG_HEAD = `<path id="fg-head" d="${circlePath(70, 28, 13)}" ${st(INK, W_CORE)}/>`;
const FIG_TORSO = `<path id="fg-torso" d="M 70 41 C 67 62, 67 86, 70 104" ${st(INK, W_CORE)}/>`;
const FIG_LEG_L = `<path id="fg-leg-l" d="M 70 104 C 64 124, 62 144, 63 163" ${st(INK, W_FRAME)}/>`;
const FIG_LEG_R = `<path id="fg-leg-r" d="M 70 104 C 76 124, 78 144, 77 163" ${st(INK, W_FRAME)}/>`;

export const LIBRARY_PACK_5: WhiteboardAsset[] = [
  // ------------------------------------------------------------------
  // rail + road
  // ------------------------------------------------------------------
  P(
    "rail-station",
    { w: 320, h: 220 },
    ["station", "railway", "train", "stop", "transport", "platform", "building"],
    [
      `<path id="rs-roof" d="M 40 80 C 100 55, 220 55, 280 80" ${st(INK, W_FRAME)}/>`,
      `<path id="rs-roof-edge" d="M 52 88 C 110 68, 210 68, 268 88" ${st(INK, W_DETAIL)}/>`,
      `<path id="rs-post-l" d="M 84 86 C 83 122, 83 160, 84 196" ${st(INK, W_FRAME)}/>`,
      `<path id="rs-post-r" d="M 236 86 C 237 122, 237 160, 236 196" ${st(INK, W_FRAME)}/>`,
      `<path id="rs-platform" d="M 24 196 C 90 192, 230 192, 296 196" ${st(INK, W_FRAME)}/>`,
      `<path id="rs-sign-post" d="M 160 86 C 160 100, 160 112, 160 126" ${st(INK, W_DETAIL)}/>`,
      `<path id="rs-sign-board" d="M 134 126 L 186 126 L 186 156 L 134 156 Z" ${st(BLUE, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A small rail station: the curved canopy, two posts, the platform line and a hanging sign" }
  ),
  P(
    "delivery-truck",
    { w: 250, h: 165 },
    ["truck", "delivery", "logistics", "transport", "road", "cargo", "vehicle"],
    [
      `<path id="dt-box" d="M 20 50 L 150 50 L 150 120 L 20 120 Z" ${st(INK, W_FRAME)}/>`,
      `<path id="dt-cab" d="M 150 70 L 205 70 C 218 70, 226 78, 228 92 L 230 120 L 150 120" ${st(INK, W_FRAME)}/>`,
      `<path id="dt-window" d="M 160 78 L 196 78 C 204 78, 210 84, 212 92 L 214 100 L 160 100 Z" ${st(BLUE, W_DETAIL)}/>`,
      `<path id="dt-wheel-a" d="${circlePath(60, 130, 17)}" ${st(INK, W_CORE)}/>`,
      `<path id="dt-wheel-b" d="${circlePath(185, 130, 17)}" ${st(INK, W_CORE)}/>`,
    ].join("\n"),
    { a11y: "A box delivery truck: the cargo box, the cab with its window and two wheels" }
  ),
  P(
    "crane-wb",
    { w: 230, h: 280 },
    ["crane", "construction", "build", "site", "machine", "infrastructure"],
    [
      `<path id="cr-tower-l" d="M 70 40 C 69 110, 71 190, 70 260" ${st(INK, W_FRAME)}/>`,
      `<path id="cr-tower-r" d="M 110 40 C 111 110, 109 190, 110 260" ${st(INK, W_FRAME)}/>`,
      `<path id="cr-base" d="M 50 260 C 76 258, 104 258, 130 260" ${st(INK, W_FRAME)}/>`,
      `<path id="cr-rung-a" d="M 70 90 C 84 89, 96 89, 110 90" ${st(INK, W_DETAIL)}/>`,
      `<path id="cr-rung-b" d="M 70 140 C 84 139, 96 139, 110 140" ${st(INK, W_DETAIL)}/>`,
      `<path id="cr-rung-c" d="M 70 190 C 84 189, 96 189, 110 190" ${st(INK, W_DETAIL)}/>`,
      `<path id="cr-jib" d="M 70 40 C 120 38, 180 38, 212 40" ${st(INK, W_FRAME)}/>`,
      `<path id="cr-tie" d="M 70 40 C 100 22, 150 20, 190 38" ${st(INK, W_DETAIL)}/>`,
      `<path id="cr-cable" d="M 200 42 C 200 62, 200 80, 200 98" ${st(INK, W_DETAIL)}/>`,
      `<path id="cr-hook" d="M 200 98 C 210 98, 214 108, 206 114" ${st(RED, W_DETAIL)}/>`,
      `<path id="cr-weight" d="M 40 36 L 62 36 L 62 52 L 40 52 Z" ${st(GOLD, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A tower crane: the braced tower, the jib with its tie line, the cable and hook, the counterweight" }
  ),
  P(
    "construction-barrier",
    { w: 210, h: 150 },
    ["barrier", "construction", "site", "safety", "roadwork", "obstacle"],
    [
      `<path id="cb-board" d="M 20 40 L 200 40 L 200 84 L 20 84 Z" ${st(INK, W_FRAME)}/>`,
      `<path id="cb-stripe-a" d="M 70 40 L 50 84" ${st(GOLD, W_FRAME)}/>`,
      `<path id="cb-stripe-b" d="M 130 40 L 110 84" ${st(GOLD, W_FRAME)}/>`,
      `<path id="cb-stripe-c" d="M 190 40 L 170 84" ${st(GOLD, W_FRAME)}/>`,
      `<path id="cb-leg-l" d="M 60 84 C 52 106, 44 124, 40 142" ${st(INK, W_FRAME)}/>`,
      `<path id="cb-leg-r" d="M 160 84 C 168 106, 176 124, 180 142" ${st(INK, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A construction barrier: the striped board on two splayed legs" }
  ),
  // ------------------------------------------------------------------
  // the stakeholder cast (the P2-F attach law's hosts)
  // ------------------------------------------------------------------
  P(
    "worker-figure",
    { w: 140, h: 190 },
    ["worker", "person", "people", "staff", "labour", "helmet", "human", "stakeholder"],
    [
      FIG_HEAD,
      FIG_TORSO,
      `<path id="fg-arm-l" d="M 66 52 C 56 66, 52 84, 54 102" ${st(INK, W_FRAME)}/>`,
      `<path id="fg-arm-r" d="M 74 52 C 84 66, 88 84, 86 102" ${st(INK, W_FRAME)}/>`,
      FIG_LEG_L,
      FIG_LEG_R,
      `<path id="fg-hat-brim" d="M 46 20 C 62 16, 78 16, 94 20" ${st(GOLD, W_FRAME)}/>`,
      `<path id="fg-hat-dome" d="M 52 18 C 54 6, 86 6, 88 18" ${st(GOLD, W_FRAME)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art worker wearing a hard hat" }
  ),
  P(
    "manager-figure",
    { w: 160, h: 190 },
    ["manager", "person", "people", "plan", "clipboard", "supervisor", "human", "stakeholder"],
    [
      FIG_HEAD,
      FIG_TORSO,
      `<path id="mg-arm-l" d="M 66 52 C 56 66, 52 84, 54 102" ${st(INK, W_FRAME)}/>`,
      `<path id="mg-arm-r" d="M 74 52 C 84 62, 92 70, 100 78" ${st(INK, W_FRAME)}/>`,
      FIG_LEG_L,
      FIG_LEG_R,
      `<path id="mg-board" d="M 100 68 L 128 68 L 128 96 L 100 96 Z" ${st(TEAL, W_FRAME)}/>`,
      `<path id="mg-clip" d="M 108 68 C 112 65, 116 65, 120 68" ${st(TEAL, W_DETAIL)}/>`,
      `<path id="mg-line-a" d="M 106 78 L 122 78" ${st(TEAL, W_DETAIL)}/>`,
      `<path id="mg-line-b" d="M 106 86 L 122 86" ${st(TEAL, W_DETAIL)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art manager holding a clipboard" }
  ),
  P(
    "contractor-figure",
    { w: 150, h: 190 },
    ["contractor", "person", "people", "tools", "builder", "site", "human", "stakeholder"],
    [
      FIG_HEAD,
      FIG_TORSO,
      `<path id="cn-arm-l" d="M 66 52 C 56 66, 52 84, 54 102" ${st(INK, W_FRAME)}/>`,
      `<path id="cn-arm-r" d="M 74 52 C 84 46, 92 40, 100 34" ${st(INK, W_FRAME)}/>`,
      FIG_LEG_L,
      FIG_LEG_R,
      `<path id="cn-belt" d="M 58 98 C 66 102, 74 102, 82 98" ${st(BLUE, W_FRAME)}/>`,
      `<path id="cn-hammer-handle" d="M 100 34 C 106 28, 112 24, 118 20" ${st(INK, W_DETAIL)}/>`,
      `<path id="cn-hammer-head" d="M 112 14 L 126 26" ${st(RED, W_FRAME)}/>`,
    ].join("\n"),
    { headAnchor: { x: 70, y: 28 }, a11y: "A faceless line-art contractor with a tool belt raising a hammer" }
  ),
  P(
    "crew-team",
    { w: 280, h: 150 },
    ["team", "crew", "people", "group", "staff", "together", "stakeholder"],
    [
      `<path id="ct-h1" d="${circlePath(60, 46, 11)}" ${st(INK, W_CORE)}/>`,
      `<path id="ct-t1" d="M 60 60 C 58 76, 58 92, 60 106" ${st(INK, W_CORE)}/>`,
      `<path id="ct-l1a" d="M 60 106 C 55 120, 53 132, 54 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-l1b" d="M 60 106 C 65 120, 67 132, 66 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-h2" d="${circlePath(140, 40, 11)}" ${st(INK, W_CORE)}/>`,
      `<path id="ct-t2" d="M 140 54 C 138 70, 138 88, 140 104" ${st(INK, W_CORE)}/>`,
      `<path id="ct-l2a" d="M 140 104 C 135 118, 133 130, 134 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-l2b" d="M 140 104 C 145 118, 147 130, 146 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-a2" d="M 132 62 C 124 72, 118 80, 114 88" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-h3" d="${circlePath(220, 46, 11)}" ${st(INK, W_CORE)}/>`,
      `<path id="ct-t3" d="M 220 60 C 218 76, 218 92, 220 106" ${st(INK, W_CORE)}/>`,
      `<path id="ct-l3a" d="M 220 106 C 215 120, 213 132, 214 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-l3b" d="M 220 106 C 225 120, 227 132, 226 142" ${st(INK, W_FRAME)}/>`,
      `<path id="ct-a3" d="M 228 62 C 236 72, 242 80, 246 88" ${st(INK, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "Three faceless line-art people standing as one crew, the middle one waving" }
  ),
  // ------------------------------------------------------------------
  // wayfinding
  // ------------------------------------------------------------------
  P(
    "route-path",
    { w: 300, h: 160 },
    ["route", "path", "way", "journey", "map", "direction", "transport"],
    [
      `<path id="rp-line" d="M 26 130 C 70 120, 60 80, 110 76 C 160 72, 150 40, 210 40 C 250 40, 258 58, 276 62" ${st(RED, W_FRAME)}/>`,
      `<path id="rp-start" d="${circlePath(24, 130, 7)}" ${st(GREEN, W_FRAME)}/>`,
      `<path id="rp-end" d="${circlePath(278, 62, 7)}" ${st(RED, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A winding route from a green start dot to a red end dot" }
  ),
  P(
    "milestone-flag",
    { w: 140, h: 220 },
    ["flag", "milestone", "goal", "destination", "marker", "achievement"],
    [
      `<path id="mf-pole" d="M 60 20 C 60 80, 60 150, 60 200" ${st(INK, W_FRAME)}/>`,
      `<path id="mf-flag" d="M 60 24 L 118 40 L 60 56 Z" ${st(RED, W_FRAME)}/>`,
      `<path id="mf-mound" d="M 36 200 C 52 192, 68 192, 84 200" ${st(GOLD, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A milestone flag on a pole with a small ground mound" }
  ),
  // ------------------------------------------------------------------
  // the process grammar
  // ------------------------------------------------------------------
  P(
    "process-box",
    { w: 220, h: 120 },
    ["process", "box", "step", "stage", "frame", "diagram", "label"],
    [
      `<path id="pb-box" d="M 30 24 C 30 18, 36 14, 44 14 L 176 14 C 184 14, 190 18, 190 24 L 190 92 C 190 98, 184 102, 176 102 L 44 102 C 36 102, 30 98, 30 92 Z" ${st(BLUE, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "An empty rounded process box waiting for its label" }
  ),
  P(
    "checklist-board",
    { w: 200, h: 240 },
    ["checklist", "check", "tasks", "done", "list", "process", "board"],
    [
      `<path id="cl-board" d="M 24 20 L 176 20 L 176 220 L 24 220 Z" ${st(INK, W_FRAME)}/>`,
      `<path id="cl-check-a" d="M 46 66 C 52 72, 56 76, 60 82 C 70 64, 82 54, 94 48" ${st(TEAL, W_FRAME)}/>`,
      `<path id="cl-line-a" d="M 108 60 L 152 60" ${st(INK, W_DETAIL)}/>`,
      `<path id="cl-check-b" d="M 46 122 C 52 128, 56 132, 60 138 C 70 120, 82 110, 94 104" ${st(TEAL, W_FRAME)}/>`,
      `<path id="cl-line-b" d="M 108 116 L 152 116" ${st(INK, W_DETAIL)}/>`,
      `<path id="cl-check-c" d="M 46 178 C 52 184, 56 188, 60 194 C 70 176, 82 166, 94 160" ${st(TEAL, W_FRAME)}/>`,
      `<path id="cl-line-c" d="M 108 172 L 152 172" ${st(INK, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A checklist board: three teal check marks with their list lines" }
  ),
  P(
    "release-gate",
    { w: 200, h: 190 },
    ["gate", "release", "approval", "checkpoint", "quality", "process", "door"],
    [
      `<path id="rg-post-l" d="M 50 30 C 50 80, 50 130, 50 170" ${st(INK, W_FRAME)}/>`,
      `<path id="rg-post-r" d="M 150 30 C 150 80, 150 130, 150 170" ${st(INK, W_FRAME)}/>`,
      `<path id="rg-beam" d="M 40 30 C 80 26, 120 26, 160 30" ${st(INK, W_FRAME)}/>`,
      `<path id="rg-door" d="M 50 62 C 76 60, 98 60, 116 64" ${st(GOLD, W_FRAME)}/>`,
      `<path id="rg-arrow" d="M 74 104 C 96 104, 114 104, 132 104" ${st(GREEN, W_FRAME)}/>`,
      `<path id="rg-arrowhead" d="M 122 94 C 128 98, 133 101, 138 104 C 133 107, 128 110, 122 114" ${st(GREEN, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A release gate: the two posts and beam, a half-open door and a green arrow passing through" }
  ),
  // ------------------------------------------------------------------
  // caution + control
  // ------------------------------------------------------------------
  P(
    "warning-triangle",
    { w: 180, h: 160 },
    ["warning", "caution", "risk", "alert", "safety", "attention"],
    [
      `<path id="wt-triangle" d="M 90 20 L 165 140 L 15 140 Z" ${st(RED, W_FRAME)}/>`,
      `<path id="wt-bang" d="M 90 62 C 89 78, 89 92, 90 104" ${st(RED, W_FRAME)}/>`,
      `<path id="wt-dot" d="${circlePath(90, 122, 6)}" ${st(RED, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A red warning triangle with the exclamation mark" }
  ),
  P(
    "control-panel",
    { w: 240, h: 180 },
    ["control", "panel", "console", "dashboard", "operations", "monitor", "room"],
    [
      `<path id="cp-body" d="M 16 40 L 224 40 L 224 150 L 16 150 Z" ${st(INK, W_FRAME)}/>`,
      `<path id="cp-screen" d="M 36 58 L 116 58 L 116 104 L 36 104 Z" ${st(BLUE, W_FRAME)}/>`,
      `<path id="cp-dial-a" d="${circlePath(150, 80, 14)}" ${st(TEAL, W_FRAME)}/>`,
      `<path id="cp-dial-b" d="${circlePath(192, 80, 14)}" ${st(GOLD, W_FRAME)}/>`,
      `<path id="cp-slider" d="M 40 130 C 94 128, 148 128, 200 130" ${st(INK, W_DETAIL)}/>`,
      `<path id="cp-knob-a" d="${circlePath(70, 130, 8)}" ${st(RED, W_DETAIL)}/>`,
      `<path id="cp-knob-b" d="${circlePath(130, 130, 8)}" ${st(RED, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A control-room console: the screen, two dials and a slider with knobs" }
  ),
  // ------------------------------------------------------------------
  // the built environment
  // ------------------------------------------------------------------
  P(
    "bridge-span",
    { w: 320, h: 170 },
    ["bridge", "infrastructure", "crossing", "span", "build", "road"],
    [
      `<path id="bs-deck" d="M 10 90 C 90 86, 230 86, 310 90" ${st(INK, W_FRAME)}/>`,
      `<path id="bs-tower-l" d="M 100 90 C 100 62, 100 40, 100 26" ${st(INK, W_FRAME)}/>`,
      `<path id="bs-tower-r" d="M 220 90 C 220 62, 220 40, 220 26" ${st(INK, W_FRAME)}/>`,
      `<path id="bs-cable" d="M 100 26 C 140 58, 180 58, 220 26" ${st(RED, W_DETAIL)}/>`,
      `<path id="bs-cable-low" d="M 100 26 C 132 44, 188 44, 220 26" ${st(RED, W_DETAIL)}/>`,
      `<path id="bs-water" d="M 10 140 C 90 136, 230 136, 310 140" ${st(TEAL, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A suspension bridge: the deck, two towers, the red cables and the water line" }
  ),
  P(
    "tunnel-mouth",
    { w: 260, h: 180 },
    ["tunnel", "infrastructure", "road", "through", "mountain", "transport"],
    [
      `<path id="tm-arch" d="M 30 160 C 30 90, 60 40, 130 40 C 200 40, 230 90, 230 160" ${st(INK, W_FRAME)}/>`,
      `<path id="tm-inner" d="M 60 160 C 60 100, 84 66, 130 66 C 176 66, 200 100, 200 160" ${st(INK, W_FRAME)}/>`,
      `<path id="tm-ground" d="M 16 160 C 90 156, 170 156, 244 160" ${st(INK, W_DETAIL)}/>`,
      `<path id="tm-dash" d="M 124 160 C 128 159, 132 159, 136 160" ${st(GOLD, W_FRAME)}/>`,
    ].join("\n"),
    { a11y: "A tunnel mouth: the outer arch, the inner arch and the road dash" }
  ),
  P(
    "power-node",
    { w: 220, h: 260 },
    ["power", "pylon", "electricity", "network", "node", "grid", "infrastructure", "energy"],
    [
      `<path id="pn-leg-l" d="M 80 40 C 70 110, 60 190, 54 240" ${st(INK, W_FRAME)}/>`,
      `<path id="pn-leg-r" d="M 140 40 C 150 110, 160 190, 166 240" ${st(INK, W_FRAME)}/>`,
      `<path id="pn-top" d="M 80 44 C 100 42, 120 42, 140 44" ${st(INK, W_FRAME)}/>`,
      `<path id="pn-brace-a" d="M 66 120 C 96 118, 124 118, 154 120" ${st(INK, W_DETAIL)}/>`,
      `<path id="pn-brace-b" d="M 60 180 C 96 178, 124 178, 160 180" ${st(INK, W_DETAIL)}/>`,
      `<path id="pn-wire-l" d="M 80 40 C 50 70, 30 90, 14 112" ${st(TEAL, W_DETAIL)}/>`,
      `<path id="pn-wire-r" d="M 140 40 C 170 70, 190 90, 206 112" ${st(TEAL, W_DETAIL)}/>`,
      `<path id="pn-insul-l" d="${circlePath(80, 40, 6)}" ${st(GOLD, W_DETAIL)}/>`,
      `<path id="pn-insul-r" d="${circlePath(140, 40, 6)}" ${st(GOLD, W_DETAIL)}/>`,
    ].join("\n"),
    { a11y: "A power pylon: the braced legs, the top beam, two wires leaving and the insulator dots" }
  ),
];
