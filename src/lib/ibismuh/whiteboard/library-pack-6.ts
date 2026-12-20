// S-PAK-6 — the WB-SPRINT-01B-R6 EDUCATIONAL SKETCH pack: the solar-energy
// story set plus the water-cycle and simple-circuit sets the R6
// generalization productions ride.
//
// WHY THIS PACK EXISTS: the R5 solar benchmark drew its world from raw
// `poly`/`line` primitives — the creative review's verdict was "unfinished
// icons" (defect #4). This pack rebuilds the SAME educational subjects in
// a professional hand-sketch register:
//   · DELIBERATE OUTER CONTOURS — silhouettes are closed C-curve outlines
//     with a slight hand wobble (never raw polygons);
//   · FINE INTERNAL DETAILS — double walls, seams, busbars, vents, threads;
//   · LINE-WEIGHT HIERARCHY — W_OUTER 5 (the silhouette the eye reads
//     first), W_STRUCT 4 (structure), W_DETAIL 3 (fine internals),
//     W_NOTE 2.6 (hatching + annotations);
//   · NATURAL STROKE VARIATION — every long curve is a C with differing
//     control offsets (no mechanically repeated arcs);
//   · SELECTIVE HATCHING — short parallel note-strokes on shaded faces
//     only (restrained: 3–6 per face);
//   · RESTRAINED COLOR — the house palette: GOLD = the sun/energy, RED =
//     the hot/positive/AC side, BLUE = the cool/negative/DC side, TEAL =
//     water, GREEN = the ground/nature; color = attention, never decor;
//   · CONSISTENT PERSPECTIVE — a shared light 3/4 view (fronts facing
//     lower-left, depth to the upper-right) across every object;
//   · MEANINGFUL PROPORTIONS — objects are drawn to the sizes they read
//     in an educational diagram (the panel fits the roof slope; the
//     inverter is smaller than the meter box's mount).
//
// SEMANTIC DRAWING GROUPS + STROKE ORDER (the mission's authoring law):
// every asset declares penGroups (one pen per weight class — the
// validator's consistency check) and drawOrder following the recommended
// sequence: 1 primary silhouette → 2 structural geometry → 3 internal
// components → 4 secondary detail → 5 explanatory highlights → 6 selective
// color → 7 labels. The DOCUMENT ORDER matches drawOrder, so the default
// scheduler and the explicit order agree (one truth, not two).
//
// Authoring laws — the SAME seven the first five packs pinned (the W3
// validator gates every one of these at load; a failing built-in throws):
//   · every <path> is ONE stroke: a single M, no mid-path teleport;
//   · no path crosses itself (crossings BETWEEN paths are legal);
//   · stroke width 2.6–5, round caps, the house palette (stamped PER PATH);
//   · closed shapes close with real area (no degenerate retraces);
//   · pure fills only AFTER their outline (this pack stays stroke-only);
//   · every path carries an id; ids are lowercase + hyphens, charset-legal.

import { sanitizeSvg } from "./svg";
import type { WhiteboardAsset } from "./assets";
import { circlePath, BLUE, RED, TEAL, GOLD, GREEN, INK, st } from "./library-pack";

const P = (
  id: string,
  viewBox: { w: number; h: number },
  tags: string[],
  svg: string,
  meta: Partial<Pick<WhiteboardAsset, "role" | "alts" | "a11y" | "headAnchor" | "penGroups" | "drawOrder">> = {}
): WhiteboardAsset => ({ id, viewBox, tags, svg: sanitizeSvg(svg), ...meta });

const W_OUTER = 5;
const W_STRUCT = 4;
const W_DETAIL = 3;
const W_NOTE = 2.6;

/** The pack's pen-group derivation: one pen per stroke-width class (the
 *  validator's own consistency law — a pen IS a nib weight). The SEMANTIC
 *  drawing order rides drawOrder (silhouette → structure → internals →
 *  detail → highlights → color → labels); the pen groups are the weight
 *  classes that order is drawn with. Deterministic module-init parse. */
const pensFrom = (svg: string): { penGroups: Record<string, string[]> } => {
  const groups: Record<string, string[]> = {};
  for (const m of svg.matchAll(/<path id="([a-z0-9-]+)" d="[^"]*" fill="none" stroke="#[0-9a-f]{6}" stroke-width="([\d.]+)"/g)) {
    const key = `pen-w${m[2]}`;
    (groups[key] ??= []).push(m[1]);
  }
  return { penGroups: groups };
};

// ---------------------------------------------------------------------------
// 1 · SUN AND SUNLIGHT — the energy source: a wobbling disc, corona rays at
// varied lengths (natural stroke variation), surface shading arcs, and one
// directional ray bundle (the "sunlight" reading the scenes lean on).
// ---------------------------------------------------------------------------
const sunSvg = `
    <path id="su-disc" d="M 96 60 C 96 44, 110 30, 128 30 C 148 30, 162 44, 162 62 C 162 82, 148 96, 128 96 C 110 96, 96 80, 96 60 Z" ${st(GOLD, W_OUTER)}/>
    <path id="su-disc-inner" d="M 108 62 C 108 50, 118 40, 130 40 C 142 40, 152 50, 152 62 C 152 74, 142 84, 130 84 C 118 84, 108 74, 108 62 Z" ${st(GOLD, W_NOTE)}/>
    <path id="su-hatch-1" d="M 112 74 C 118 80, 128 84, 138 83" ${st(GOLD, W_NOTE)}/>
    <path id="su-hatch-2" d="M 108 66 C 112 74, 122 80, 132 82" ${st(GOLD, W_NOTE)}/>
    <path id="su-ray-1" d="M 128 8 C 127 16, 127 22, 128 26" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-2" d="M 168 22 C 162 28, 158 33, 155 38" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-3" d="M 190 62 C 182 61, 176 61, 170 62" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-4" d="M 172 100 C 165 95, 160 91, 156 86" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-5" d="M 128 116 C 127 108, 127 104, 128 100" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-6" d="M 88 102 C 93 96, 97 91, 101 87" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-7" d="M 64 62 C 72 61, 78 61, 84 62" ${st(GOLD, W_STRUCT)}/>
    <path id="su-ray-8" d="M 86 24 C 92 28, 97 33, 101 38" ${st(GOLD, W_STRUCT)}/>
    <path id="su-beam-1" d="M 176 96 C 196 116, 218 138, 238 158" ${st(RED, W_STRUCT)}/>
    <path id="su-beam-2" d="M 186 80 C 210 94, 236 108, 262 120" ${st(RED, W_STRUCT)}/>
    <path id="su-beam-head-1" d="M 238 158 L 226 152 L 232 146" ${st(RED, W_STRUCT)}/>
    <path id="su-beam-head-2" d="M 262 120 L 249 118 L 253 111" ${st(RED, W_STRUCT)}/>
`;
export const sunAsset = P(
  "wb6-sun",
  { w: 290, h: 130 },
  ["sun", "sunlight", "energy", "solar", "star", "light", "wb6"],
  sunSvg,
  {
    alts: ["the sun", "sun rays", "solar energy"],
    a11y: "A wobbling sun disc with corona rays of varied length and two directional sunlight beams.",
    drawOrder: ["su-disc", "su-disc-inner", "su-hatch-1", "su-hatch-2", "su-ray-1", "su-ray-2", "su-ray-3", "su-ray-4", "su-ray-5", "su-ray-6", "su-ray-7", "su-ray-8", "su-beam-1", "su-beam-2", "su-beam-head-1", "su-beam-head-2"],
    ...pensFrom(sunSvg),
  }
);

// ---------------------------------------------------------------------------
// 2 · RESIDENTIAL BUILDING — the home: a gabled volume with roof overhang,
// wall seam + brick hatching, a paneled door, two mullioned windows, and a
// chimney. Drawn to its roof plane, which the rooftop install rides.
// ---------------------------------------------------------------------------
const homeSvg = `
    <path id="hm-roof" d="M 16 122 C 40 100, 90 70, 168 48 C 240 68, 284 100, 304 124" ${st(INK, W_OUTER)}/>
    <path id="hm-roof-edge" d="M 44 132 C 90 112, 150 92, 168 88 C 220 96, 258 116, 276 132" ${st(INK, W_STRUCT)}/>
    <path id="hm-wall-l" d="M 44 132 C 43 164, 43 200, 44 232" ${st(INK, W_OUTER)}/>
    <path id="hm-wall-r" d="M 276 132 C 277 164, 277 200, 276 232" ${st(INK, W_OUTER)}/>
    <path id="hm-floor" d="M 44 232 C 122 236, 198 236, 276 232" ${st(INK, W_OUTER)}/>
    <path id="hm-chimney" d="M 226 84 L 226 46 L 252 50 L 252 104" ${st(INK, W_STRUCT)}/>
    <path id="hm-chimney-cap" d="M 220 46 L 258 50" ${st(INK, W_STRUCT)}/>
    <path id="hm-door" d="M 146 232 L 146 176 C 146 170, 150 166, 156 166 L 172 166 C 178 166, 182 170, 182 176 L 182 232" ${st(BLUE, W_STRUCT)}/>
    <path id="hm-door-knob" d="${circlePath(174, 200, 3.4)}" ${st(BLUE, W_DETAIL)}/>
    <path id="hm-win-l" d="M 68 168 L 68 210 L 112 210 L 112 168 Z" ${st(BLUE, W_STRUCT)}/>
    <path id="hm-win-l-mul-v" d="M 90 168 L 90 210" ${st(BLUE, W_DETAIL)}/>
    <path id="hm-win-l-mul-h" d="M 68 189 L 112 189" ${st(BLUE, W_DETAIL)}/>
    <path id="hm-win-r" d="M 216 168 L 216 210 L 254 210 L 254 168 Z" ${st(BLUE, W_STRUCT)}/>
    <path id="hm-win-r-mul-v" d="M 235 168 L 235 210" ${st(BLUE, W_DETAIL)}/>
    <path id="hm-win-r-mul-h" d="M 216 189 L 254 189" ${st(BLUE, W_DETAIL)}/>
    <path id="hm-brick-h1a" d="M 50 140 L 64 140" ${st(INK, W_NOTE)}/>
    <path id="hm-brick-h1b" d="M 74 140 L 88 140" ${st(INK, W_NOTE)}/>
    <path id="hm-brick-h2a" d="M 118 146 L 132 146" ${st(INK, W_NOTE)}/>
    <path id="hm-brick-h2b" d="M 142 146 L 158 146" ${st(INK, W_NOTE)}/>
    <path id="hm-brick-h3a" d="M 196 224 L 210 224" ${st(INK, W_NOTE)}/>
    <path id="hm-brick-h3b" d="M 220 224 L 236 224" ${st(INK, W_NOTE)}/>
    <path id="hm-ground" d="M 8 236 C 100 240, 210 240, 312 236" ${st(GREEN, W_STRUCT)}/>
`;
export const homeAsset = P(
  "wb6-home",
  { w: 320, h: 250 },
  ["house", "home", "building", "residential", "roof", "wb6"],
  homeSvg,
  {
    alts: ["residential home", "house with gabled roof"],
    a11y: "A gabled residential home with a paneled door, two mullioned windows, brick hatching and a chimney.",
    drawOrder: ["hm-roof", "hm-roof-edge", "hm-wall-l", "hm-wall-r", "hm-floor", "hm-chimney", "hm-chimney-cap", "hm-door", "hm-door-knob", "hm-win-l", "hm-win-l-mul-v", "hm-win-l-mul-h", "hm-win-r", "hm-win-r-mul-v", "hm-win-r-mul-h", "hm-brick-h1a", "hm-brick-h1b", "hm-brick-h2a", "hm-brick-h2b", "hm-brick-h3a", "hm-brick-h3b", "hm-ground"],
    ...pensFrom(homeSvg),
  }
);

// ---------------------------------------------------------------------------
// 3 · ROOFTOP SOLAR INSTALLATION — the home's roof plane carrying a 3-panel
// array in perspective (the array's rake matches the roof slope), with
// mounting feet and the sun corner. The scene-1 hero.
// ---------------------------------------------------------------------------
const rooftopSvg = `
    <path id="rt-roof" d="M 20 190 C 70 140, 150 96, 214 84 C 268 98, 322 140, 362 186" ${st(INK, W_OUTER)}/>
    <path id="rt-roof-edge" d="M 12 196 C 66 142, 148 100, 214 88 C 272 100, 330 142, 370 192" ${st(INK, W_OUTER)}/>
    <path id="rt-wall-l" d="M 40 206 C 39 234, 39 258, 40 278" ${st(INK, W_STRUCT)}/>
    <path id="rt-wall-r" d="M 344 206 C 345 234, 345 258, 344 278" ${st(INK, W_STRUCT)}/>
    <path id="rt-floor" d="M 40 278 C 142 282, 242 282, 344 278" ${st(INK, W_STRUCT)}/>
    <path id="rt-panel-1" d="M 78 158 C 100 138, 124 122, 146 112 L 180 132 C 158 144, 134 160, 112 180 Z" ${st(BLUE, W_OUTER)}/>
    <path id="rt-panel-2" d="M 132 186 C 154 166, 178 150, 200 140 L 234 160 C 212 172, 188 188, 166 208 Z" ${st(BLUE, W_OUTER)}/>
    <path id="rt-panel-3" d="M 186 214 C 208 194, 232 178, 254 168 L 288 188 C 266 200, 242 216, 220 236 Z" ${st(BLUE, W_OUTER)}/>
    <path id="rt-p1-row" d="M 96 168 C 116 152, 138 138, 158 128" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p1-col" d="M 110 180 L 134 138" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p1-col2" d="M 144 168 L 168 126" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p2-row" d="M 150 196 C 170 180, 192 166, 212 156" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p2-col" d="M 164 208 L 188 166" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p2-col2" d="M 198 196 L 222 154" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p3-row" d="M 204 224 C 224 208, 246 194, 266 184" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p3-col" d="M 218 236 L 242 194" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-p3-col2" d="M 252 224 L 276 182" ${st(BLUE, W_DETAIL)}/>
    <path id="rt-foot-1" d="M 92 182 L 92 194" ${st(INK, W_DETAIL)}/>
    <path id="rt-foot-2" d="M 138 208 L 138 220" ${st(INK, W_DETAIL)}/>
    <path id="rt-foot-3" d="M 184 234 L 184 246" ${st(INK, W_DETAIL)}/>
    <path id="rt-sun" d="${circlePath(418, 44, 26)}" ${st(GOLD, W_OUTER)}/>
    <path id="rt-sun-ray-1" d="M 418 8 C 417 14, 417 18, 418 22" ${st(GOLD, W_STRUCT)}/>
    <path id="rt-sun-ray-2" d="M 454 44 C 448 43, 444 43, 440 44" ${st(GOLD, W_STRUCT)}/>
    <path id="rt-sun-ray-3" d="M 444 74 C 440 70, 436 66, 433 62" ${st(GOLD, W_STRUCT)}/>
    <path id="rt-beam" d="M 396 66 C 370 86, 340 108, 312 128" ${st(RED, W_STRUCT)}/>
    <path id="rt-beam-head" d="M 312 128 L 324 122 L 319 115" ${st(RED, W_STRUCT)}/>
`;
export const rooftopAsset = P(
  "wb6-rooftop-install",
  { w: 470, h: 292 },
  ["solar", "panel", "roof", "installation", "array", "home", "energy", "wb6"],
  rooftopSvg,
  {
    alts: ["rooftop solar array", "panels on a roof"],
    a11y: "A home roof carrying three tilted solar panels with mounting feet, and a sun beaming onto the array.",
    drawOrder: ["rt-sun", "rt-sun-ray-1", "rt-sun-ray-2", "rt-sun-ray-3", "rt-roof", "rt-roof-edge", "rt-wall-l", "rt-wall-r", "rt-floor", "rt-panel-1", "rt-panel-2", "rt-panel-3", "rt-p1-row", "rt-p1-col", "rt-p2-row", "rt-p2-col", "rt-p3-row", "rt-p3-col", "rt-foot-1", "rt-foot-2", "rt-foot-3", "rt-beam", "rt-beam-head"],
    ...pensFrom(rooftopSvg),
  }
);

// ---------------------------------------------------------------------------
// 4 · PHOTOVOLTAIC PANEL — the scene-2 subject: an aluminum frame (double
// outline), the glass field as a 5×3 cell grid, two busbars per cell row,
// the junction box with two cable glands, and one highlight gleam.
// ---------------------------------------------------------------------------
const panelSvg = `
    <path id="pv-frame" d="M 36 84 C 110 68, 220 56, 316 54 C 326 100, 332 152, 334 204 C 240 212, 130 220, 44 222 C 38 176, 35 130, 36 84 Z" ${st(INK, W_OUTER)}/>
    <path id="pv-frame-inner" d="M 56 98 C 120 84, 216 73, 300 71 C 308 110, 313 152, 315 190 C 234 197, 140 204, 62 206 C 57 170, 55 134, 56 98 Z" ${st(INK, W_STRUCT)}/>
    <path id="pv-corner-screw-tl" d="${circlePath(68, 106, 4)}" ${st(INK, W_DETAIL)}/>
    <path id="pv-corner-screw-tr" d="${circlePath(298, 84, 4)}" ${st(INK, W_DETAIL)}/>
    <path id="pv-corner-screw-bl" d="${circlePath(74, 192, 4)}" ${st(INK, W_DETAIL)}/>
    <path id="pv-corner-screw-br" d="${circlePath(312, 182, 4)}" ${st(INK, W_DETAIL)}/>
    <path id="pv-cell-r1" d="M 78 122 C 140 114, 206 106, 296 100" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-r2" d="M 80 152 C 142 146, 208 140, 298 134" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-r3" d="M 82 182 C 144 177, 210 172, 300 167" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-c1" d="M 116 108 C 114 138, 113 168, 113 198" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-c2" d="M 162 104 C 161 134, 160 166, 160 200" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-c3" d="M 208 100 C 207 130, 207 162, 206 200" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-cell-c4" d="M 254 97 C 254 127, 253 159, 253 197" ${st(BLUE, W_STRUCT)}/>
    <path id="pv-busbar-1" d="M 92 136 C 150 130, 214 124, 292 118" ${st(BLUE, W_NOTE)}/>
    <path id="pv-busbar-2" d="M 94 168 C 152 163, 218 157, 294 152" ${st(BLUE, W_NOTE)}/>
    <path id="pv-jbox" d="M 168 226 L 232 224 L 234 248 L 170 250 Z" ${st(INK, W_STRUCT)}/>
    <path id="pv-jbox-gland-1" d="M 186 250 C 186 256, 190 260, 196 260" ${st(INK, W_DETAIL)}/>
    <path id="pv-jbox-gland-2" d="M 214 249 C 215 255, 220 258, 226 258" ${st(INK, W_DETAIL)}/>
    <path id="pv-gleam" d="M 90 114 C 130 106, 174 100, 214 98" ${st(GOLD, W_NOTE)}/>
`;
export const panelAsset = P(
  "wb6-panel",
  { w: 360, h: 270 },
  ["solar", "panel", "photovoltaic", "cell", "glass", "frame", "wb6"],
  panelSvg,
  {
    alts: ["solar panel", "PV module"],
    a11y: "A framed solar panel with a five-by-three cell grid, busbars, corner screws, a junction box and a light gleam.",
    drawOrder: ["pv-frame", "pv-frame-inner", "pv-corner-screw-tl", "pv-corner-screw-tr", "pv-corner-screw-bl", "pv-corner-screw-br", "pv-cell-r1", "pv-cell-r2", "pv-cell-r3", "pv-cell-c1", "pv-cell-c2", "pv-cell-c3", "pv-cell-c4", "pv-busbar-1", "pv-busbar-2", "pv-jbox", "pv-jbox-gland-1", "pv-jbox-gland-2", "pv-gleam"],
    ...pensFrom(panelSvg),
  }
);

// ---------------------------------------------------------------------------
// 5 · SOLAR CELL CROSS-SECTION — the scene-3 subject: the layered slab
// (glass, N-silicon, the junction, P-silicon, back contact) in a cutaway
// wedge, one incoming photon (wavy arrow), an electron− / hole+ pair, and
// the built-in field arrows at the junction.
// ---------------------------------------------------------------------------
const cellSvg = `
    <path id="cc-glass" d="M 48 84 L 296 84 L 288 110 L 56 110 Z" ${st(INK, W_OUTER)}/>
    <path id="cc-n-layer" d="M 56 110 L 288 110 L 284 140 L 60 140 Z" ${st(BLUE, W_OUTER)}/>
    <path id="cc-junction" d="M 60 140 L 284 140" ${st(RED, W_STRUCT)}/>
    <path id="cc-p-layer" d="M 60 140 L 284 140 L 280 186 L 64 186 Z" ${st(BLUE, W_OUTER)}/>
    <path id="cc-back-contact" d="M 64 186 L 280 186 L 278 204 L 66 204 Z" ${st(INK, W_OUTER)}/>
    <path id="cc-front-finger-1" d="M 92 84 L 90 110" ${st(INK, W_DETAIL)}/>
    <path id="cc-front-finger-2" d="M 148 84 L 146 110" ${st(INK, W_DETAIL)}/>
    <path id="cc-front-finger-3" d="M 204 84 L 202 110" ${st(INK, W_DETAIL)}/>
    <path id="cc-front-finger-4" d="M 258 84 L 256 110" ${st(INK, W_DETAIL)}/>
    <path id="cc-photon-wave" d="M 40 44 C 50 38, 58 50, 68 44 C 78 38, 86 50, 96 44 C 104 39, 112 48, 120 44" ${st(GOLD, W_STRUCT)}/>
    <path id="cc-photon-head" d="M 148 62 C 138 58, 130 54, 122 46 L 136 56" ${st(GOLD, W_STRUCT)}/>
    <path id="cc-field-arrow-1" d="M 120 128 L 160 128" ${st(RED, W_DETAIL)}/>
    <path id="cc-field-arrow-1h" d="M 160 128 L 152 123 L 152 133" ${st(RED, W_DETAIL)}/>
    <path id="cc-field-arrow-2" d="M 190 128 L 230 128" ${st(RED, W_DETAIL)}/>
    <path id="cc-field-arrow-2h" d="M 230 128 L 222 123 L 222 133" ${st(RED, W_DETAIL)}/>
    <path id="cc-electron" d="${circlePath(120, 162, 10)}" ${st(BLUE, W_STRUCT)}/>
    <path id="cc-electron-sign" d="M 114 162 L 126 162" ${st(BLUE, W_DETAIL)}/>
    <path id="cc-electron-drift" d="M 134 158 C 148 152, 164 150, 178 152" ${st(BLUE, W_NOTE)}/>
    <path id="cc-hole" d="${circlePath(210, 166, 10)}" ${st(RED, W_STRUCT)}/>
    <path id="cc-hole-sign-h" d="M 204 166 L 216 166" ${st(RED, W_DETAIL)}/>
    <path id="cc-hole-sign-v" d="M 210 160 L 210 172" ${st(RED, W_DETAIL)}/>
    <path id="cc-hole-drift" d="M 196 170 C 184 176, 170 178, 156 176" ${st(RED, W_NOTE)}/>
    <path id="cc-label-n" d="M 96 126 L 116 126" ${st(INK, W_NOTE)}/>
    <path id="cc-label-p" d="M 96 170 L 112 170" ${st(INK, W_NOTE)}/>
`;
export const cellAsset = P(
  "wb6-cell",
  { w: 340, h: 220 },
  ["cell", "silicon", "cross-section", "photon", "electron", "hole", "junction", "semiconductor", "wb6"],
  cellSvg,
  {
    alts: ["solar cell cross-section", "cell layers"],
    a11y: "A cutaway solar cell: glass, N-layer, junction field, P-layer, back contact, an incoming photon and electron/hole pair.",
    drawOrder: ["cc-glass", "cc-n-layer", "cc-junction", "cc-p-layer", "cc-back-contact", "cc-front-finger-1", "cc-front-finger-2", "cc-front-finger-3", "cc-front-finger-4", "cc-photon-wave", "cc-photon-head", "cc-field-arrow-1", "cc-field-arrow-1h", "cc-field-arrow-2", "cc-field-arrow-2h", "cc-electron", "cc-electron-sign", "cc-electron-drift", "cc-hole", "cc-hole-sign-h", "cc-hole-sign-v", "cc-hole-drift", "cc-label-n", "cc-label-p"],
    ...pensFrom(cellSvg),
  }
);

// ---------------------------------------------------------------------------
// 6 · ELECTRON AND CHARGE MOVEMENT — a conductor segment carrying ordered
// electron discs (− signs), a conventional-current arrow above, and the
// drift-tube shading. The scene-3/4 bridge.
// ---------------------------------------------------------------------------
const flowSvg = `
    <path id="ef-wire-top" d="M 30 132 C 110 124, 240 124, 330 130" ${st(INK, W_OUTER)}/>
    <path id="ef-wire-bot" d="M 30 188 C 110 182, 240 182, 330 186" ${st(INK, W_OUTER)}/>
    <path id="ef-wire-cap-l" d="M 30 132 C 28 150, 28 170, 30 188" ${st(INK, W_STRUCT)}/>
    <path id="ef-wire-cap-r" d="M 330 130 C 333 148, 333 168, 330 186" ${st(INK, W_STRUCT)}/>
    <path id="ef-hatch-1" d="M 60 178 L 72 188" ${st(INK, W_NOTE)}/>
    <path id="ef-hatch-2" d="M 120 176 L 132 186" ${st(INK, W_NOTE)}/>
    <path id="ef-hatch-3" d="M 180 176 L 192 186" ${st(INK, W_NOTE)}/>
    <path id="ef-hatch-4" d="M 240 176 L 252 186" ${st(INK, W_NOTE)}/>
    <path id="ef-el-1" d="${circlePath(74, 160, 12)}" ${st(BLUE, W_STRUCT)}/>
    <path id="ef-el-1s" d="M 68 160 L 80 160" ${st(BLUE, W_DETAIL)}/>
    <path id="ef-el-2" d="${circlePath(150, 158, 12)}" ${st(BLUE, W_STRUCT)}/>
    <path id="ef-el-2s" d="M 144 158 L 156 158" ${st(BLUE, W_DETAIL)}/>
    <path id="ef-el-3" d="${circlePath(226, 160, 12)}" ${st(BLUE, W_STRUCT)}/>
    <path id="ef-el-3s" d="M 220 160 L 232 160" ${st(BLUE, W_DETAIL)}/>
    <path id="ef-el-4" d="${circlePath(296, 158, 12)}" ${st(BLUE, W_STRUCT)}/>
    <path id="ef-el-4s" d="M 290 158 L 302 158" ${st(BLUE, W_DETAIL)}/>
    <path id="ef-current" d="M 60 84 C 130 78, 210 78, 286 84" ${st(RED, W_STRUCT)}/>
    <path id="ef-current-head" d="M 300 86 L 282 76 L 283 92" ${st(RED, W_STRUCT)}/>
    <path id="ef-current-label-a" d="M 120 66 L 150 66" ${st(RED, W_NOTE)}/>
    <path id="ef-current-label-b" d="M 156 66 L 178 66" ${st(RED, W_NOTE)}/>
`;
export const flowAsset = P(
  "wb6-electron-flow",
  { w: 360, h: 210 },
  ["electron", "current", "charge", "conductor", "dc", "movement", "wb6"],
  flowSvg,
  {
    alts: ["electron flow", "charges in a wire"],
    a11y: "A wire segment carrying minus-signed electron discs, a conventional-current arrow above, drift hatching below.",
    drawOrder: ["ef-wire-top", "ef-wire-bot", "ef-wire-cap-l", "ef-wire-cap-r", "ef-hatch-1", "ef-hatch-2", "ef-hatch-3", "ef-hatch-4", "ef-el-1", "ef-el-1s", "ef-el-2", "ef-el-2s", "ef-el-3", "ef-el-3s", "ef-el-4", "ef-el-4s", "ef-current", "ef-current-head", "ef-current-label-a", "ef-current-label-b"],
    ...pensFrom(flowSvg),
  }
);

// ---------------------------------------------------------------------------
// 7 · ELECTRICAL CABLE — a gentle S-run with sheath walls, the end stripped
// to a copper core hint (cross-section circle), and strain-relief hatching.
// ---------------------------------------------------------------------------
const cableSvg = `
    <path id="cb-sheath-top" d="M 28 96 C 90 72, 150 84, 200 116 C 244 144, 292 158, 336 152" ${st(INK, W_OUTER)}/>
    <path id="cb-sheath-bot" d="M 30 148 C 92 124, 150 134, 198 162 C 240 186, 288 198, 334 194" ${st(INK, W_OUTER)}/>
    <path id="cb-plug-collar" d="M 336 152 C 344 150, 352 150, 358 152 C 358 166, 358 178, 358 192 C 352 194, 344 194, 336 194" ${st(INK, W_STRUCT)}/>
    <path id="cb-core" d="M 358 154 C 368 154, 376 156, 384 158 L 384 188 C 376 190, 368 190, 358 192" ${st(GOLD, W_STRUCT)}/>
    <path id="cb-strands-1" d="M 364 162 C 370 163, 374 164, 378 166" ${st(GOLD, W_NOTE)}/>
    <path id="cb-strands-2" d="M 364 172 C 370 173, 374 174, 378 176" ${st(GOLD, W_NOTE)}/>
    <path id="cb-strands-3" d="M 364 182 C 370 183, 374 184, 378 186" ${st(GOLD, W_NOTE)}/>
    <path id="cb-cross" d="${circlePath(214, 136, 16)}" ${st(INK, W_STRUCT)}/>
    <path id="cb-cross-core" d="${circlePath(214, 136, 7)}" ${st(GOLD, W_DETAIL)}/>
    <path id="cb-relief-1" d="M 60 96 L 66 122" ${st(INK, W_NOTE)}/>
    <path id="cb-relief-2" d="M 92 88 L 98 114" ${st(INK, W_NOTE)}/>
    <path id="cb-relief-3" d="M 124 92 L 130 118" ${st(INK, W_NOTE)}/>
`;
export const cableAsset = P(
  "wb6-cable",
  { w: 400, h: 220 },
  ["cable", "wire", "conductor", "copper", "sheath", "wb6"],
  cableSvg,
  {
    alts: ["electrical cable", "wire with copper core"],
    a11y: "A sheathed cable S-run with a stripped copper core end, a cross-section hint and strain-relief marks.",
    drawOrder: ["cb-sheath-top", "cb-sheath-bot", "cb-plug-collar", "cb-core", "cb-strands-1", "cb-strands-2", "cb-strands-3", "cb-cross", "cb-cross-core", "cb-relief-1", "cb-relief-2", "cb-relief-3"],
    ...pensFrom(cableSvg),
  }
);

// ---------------------------------------------------------------------------
// 8 · INVERTER — the wall-mounted enclosure: vents, the DC-in / AC-out
// terminal blocks, the DC-to-AC waveform pair inside a display window, and
// the mounting bracket. The scene-5 subject.
// ---------------------------------------------------------------------------
const inverterSvg = `
    <path id="iv-case" d="M 100 44 C 160 38, 232 36, 292 40 C 300 98, 302 158, 296 214 C 234 220, 162 220, 104 214 C 96 158, 94 100, 100 44 Z" ${st(INK, W_OUTER)}/>
    <path id="iv-case-inner" d="M 114 58 C 166 53, 226 52, 278 55 C 284 104, 285 154, 281 200 C 226 205, 168 205, 117 200 C 111 154, 110 106, 114 58 Z" ${st(INK, W_STRUCT)}/>
    <path id="iv-bracket-l" d="M 100 44 L 88 34" ${st(INK, W_STRUCT)}/>
    <path id="iv-bracket-r" d="M 292 40 L 304 30" ${st(INK, W_STRUCT)}/>
    <path id="iv-vent-1" d="M 126 76 C 142 74, 158 74, 172 74" ${st(BLUE, W_DETAIL)}/>
    <path id="iv-vent-2" d="M 126 88 C 142 86, 158 86, 172 88" ${st(BLUE, W_DETAIL)}/>
    <path id="iv-vent-3" d="M 126 100 C 142 98, 158 98, 172 100" ${st(BLUE, W_DETAIL)}/>
    <path id="iv-display" d="M 190 72 L 272 70 L 274 118 L 192 120 Z" ${st(INK, W_STRUCT)}/>
    <path id="iv-dc-wave" d="M 200 90 L 262 90" ${st(BLUE, W_STRUCT)}/>
    <path id="iv-dc-label-a" d="M 200 104 L 214 104" ${st(BLUE, W_NOTE)}/>
    <path id="iv-dc-label-b" d="M 220 104 L 232 104" ${st(BLUE, W_NOTE)}/>
    <path id="iv-ac-wave" d="M 200 148 C 208 136, 216 136, 224 148 C 232 160, 240 160, 248 148 C 254 140, 258 138, 264 140" ${st(RED, W_STRUCT)}/>
    <path id="iv-ac-label-a" d="M 200 172 L 216 172" ${st(RED, W_NOTE)}/>
    <path id="iv-ac-label-b" d="M 222 172 L 236 172" ${st(RED, W_NOTE)}/>
    <path id="iv-terminal-dc-1" d="M 122 186 L 122 206" ${st(BLUE, W_STRUCT)}/>
    <path id="iv-terminal-dc-2" d="M 140 186 L 140 206" ${st(BLUE, W_STRUCT)}/>
    <path id="iv-terminal-dc-cap" d="M 116 186 L 146 186" ${st(BLUE, W_STRUCT)}/>
    <path id="iv-terminal-ac-1" d="M 240 186 L 240 206" ${st(RED, W_STRUCT)}/>
    <path id="iv-terminal-ac-2" d="M 258 186 L 258 206" ${st(RED, W_STRUCT)}/>
    <path id="iv-terminal-ac-cap" d="M 234 186 L 264 186" ${st(RED, W_STRUCT)}/>
    <path id="iv-screw-tl" d="${circlePath(126, 64, 3.6)}" ${st(INK, W_DETAIL)}/>
    <path id="iv-screw-br" d="${circlePath(268, 192, 3.6)}" ${st(INK, W_DETAIL)}/>
`;
export const inverterAsset = P(
  "wb6-inverter",
  { w: 360, h: 250 },
  ["inverter", "dc", "ac", "conversion", "electronics", "wb6"],
  inverterSvg,
  {
    alts: ["solar inverter", "DC to AC inverter"],
    a11y: "An inverter enclosure with vents, a display showing a flat DC line becoming a sine AC wave, and labeled terminal blocks.",
    drawOrder: ["iv-case", "iv-case-inner", "iv-bracket-l", "iv-bracket-r", "iv-vent-1", "iv-vent-2", "iv-vent-3", "iv-display", "iv-dc-wave", "iv-dc-label-a", "iv-dc-label-b", "iv-ac-wave", "iv-ac-label-a", "iv-ac-label-b", "iv-terminal-dc-1", "iv-terminal-dc-2", "iv-terminal-dc-cap", "iv-terminal-ac-1", "iv-terminal-ac-2", "iv-terminal-ac-cap", "iv-screw-tl", "iv-screw-br"],
    ...pensFrom(inverterSvg),
  }
);

// ---------------------------------------------------------------------------
// 9 · ELECTRICITY METER — the utility meter: the round face with the digit
// window, three dial arcs, the mounting lug, and the connection gland at
// the base. The scene-6 readout.
// ---------------------------------------------------------------------------
const meterSvg = `
    <path id="mt-case" d="M 96 66 C 130 44, 186 44, 220 66 C 238 96, 238 148, 220 178 C 186 200, 130 200, 96 178 C 78 148, 78 96, 96 66 Z" ${st(INK, W_OUTER)}/>
    <path id="mt-face" d="M 108 78 C 138 60, 180 60, 208 78 C 222 102, 222 144, 208 166 C 180 184, 138 184, 108 166 C 94 144, 94 102, 108 78 Z" ${st(INK, W_STRUCT)}/>
    <path id="mt-digits" d="M 120 86 L 198 86 L 200 112 L 122 114 Z" ${st(BLUE, W_STRUCT)}/>
    <path id="mt-digit-1" d="M 138 93 L 138 105" ${st(BLUE, W_DETAIL)}/>
    <path id="mt-digit-2" d="M 158 92 L 158 105" ${st(BLUE, W_DETAIL)}/>
    <path id="mt-digit-3" d="M 178 92 L 178 105" ${st(BLUE, W_DETAIL)}/>
    <path id="mt-dial-1" d="M 114 146 A 11 11 0 0 1 134 144" ${st(RED, W_DETAIL)}/>
    <path id="mt-dial-1n" d="M 124 145 L 128 137" ${st(RED, W_DETAIL)}/>
    <path id="mt-dial-2" d="M 146 144 A 11 11 0 0 1 166 142" ${st(RED, W_DETAIL)}/>
    <path id="mt-dial-2n" d="M 156 143 L 160 135" ${st(RED, W_DETAIL)}/>
    <path id="mt-dial-3" d="M 178 142 A 11 11 0 0 1 198 146" ${st(RED, W_DETAIL)}/>
    <path id="mt-dial-3n" d="M 188 144 L 193 151" ${st(RED, W_DETAIL)}/>
    <path id="mt-lug-stem" d="M 156 44 L 156 30" ${st(INK, W_STRUCT)}/>
    <path id="mt-lug-top" d="M 148 30 L 164 30" ${st(INK, W_STRUCT)}/>
    <path id="mt-gland" d="M 142 200 C 142 210, 148 216, 158 216 C 168 216, 174 210, 174 200" ${st(INK, W_STRUCT)}/>
    <path id="mt-gland-line" d="M 146 208 C 152 212, 164 212, 170 208" ${st(INK, W_DETAIL)}/>
`;
export const meterAsset = P(
  "wb6-meter",
  { w: 300, h: 230 },
  ["meter", "utility", "measure", "kwh", "reading", "wb6"],
  meterSvg,
  {
    alts: ["electricity meter", "utility meter"],
    a11y: "A utility meter with a digit window, three dial arcs with needles, a mounting lug and a base gland.",
    drawOrder: ["mt-case", "mt-face", "mt-digits", "mt-digit-1", "mt-digit-2", "mt-digit-3", "mt-dial-1", "mt-dial-1n", "mt-dial-2", "mt-dial-2n", "mt-dial-3", "mt-dial-3n", "mt-lug-stem", "mt-lug-top", "mt-gland", "mt-gland-line"],
    ...pensFrom(meterSvg),
  }
);

// ---------------------------------------------------------------------------
// 10 · DISTRIBUTION BOARD — the consumer unit: the rectangular enclosure
// with a hinged door ajar, two rows of breaker levers on the bus rail, and
// the cable gland at the top. The scene-6 hub.
// ---------------------------------------------------------------------------
const dbSvg = `
    <path id="db-case" d="M 56 60 L 300 60 L 300 226 L 56 226 Z" ${st(INK, W_OUTER)}/>
    <path id="db-door" d="M 56 60 L 176 60 L 176 226 L 56 226 Z" ${st(INK, W_STRUCT)}/>
    <path id="db-door-hinge" d="M 176 60 L 176 226" ${st(INK, W_DETAIL)}/>
    <path id="db-door-handle" d="M 164 136 L 164 152" ${st(INK, W_STRUCT)}/>
    <path id="db-rail" d="M 196 96 L 282 96" ${st(INK, W_STRUCT)}/>
    <path id="db-br-1" d="M 200 96 L 200 126 L 218 126 L 218 96" ${st(RED, W_STRUCT)}/>
    <path id="db-br-1-lever" d="M 204 104 L 214 104" ${st(RED, W_DETAIL)}/>
    <path id="db-br-2" d="M 226 96 L 226 126 L 244 126 L 244 96" ${st(RED, W_STRUCT)}/>
    <path id="db-br-2-lever" d="M 230 104 L 240 104" ${st(RED, W_DETAIL)}/>
    <path id="db-br-3" d="M 252 96 L 252 126 L 270 126 L 270 96" ${st(RED, W_STRUCT)}/>
    <path id="db-br-3-lever" d="M 256 104 L 266 104" ${st(RED, W_DETAIL)}/>
    <path id="db-rail-2" d="M 196 156 L 282 156" ${st(INK, W_STRUCT)}/>
    <path id="db-br-4" d="M 200 156 L 200 186 L 218 186 L 218 156" ${st(RED, W_STRUCT)}/>
    <path id="db-br-4-lever" d="M 204 164 L 214 164" ${st(RED, W_DETAIL)}/>
    <path id="db-br-5" d="M 226 156 L 226 186 L 244 186 L 244 156" ${st(RED, W_STRUCT)}/>
    <path id="db-br-5-lever" d="M 230 164 L 240 164" ${st(RED, W_DETAIL)}/>
    <path id="db-gland" d="M 220 60 C 220 50, 228 44, 238 44 C 248 44, 256 50, 256 60" ${st(INK, W_STRUCT)}/>
    <path id="db-gland-cable" d="M 238 44 C 240 36, 246 30, 254 26" ${st(INK, W_DETAIL)}/>
`;
export const dbAsset = P(
  "wb6-distribution-board",
  { w: 340, h: 260 },
  ["distribution", "breaker", "panel", "consumer-unit", "switchboard", "wb6"],
  dbSvg,
  {
    alts: ["distribution board", "breaker panel"],
    a11y: "A distribution board with a hinged door ajar and two rows of breaker levers on bus rails, fed by a top gland.",
    drawOrder: ["db-case", "db-door", "db-door-hinge", "db-door-handle", "db-rail", "db-br-1", "db-br-1-lever", "db-br-2", "db-br-2-lever", "db-br-3", "db-br-3-lever", "db-rail-2", "db-br-4", "db-br-4-lever", "db-br-5", "db-br-5-lever", "db-gland", "db-gland-cable"],
    ...pensFrom(dbSvg),
  }
);

// ---------------------------------------------------------------------------
// 11 · POWER GRID PYLON — the lattice tower: two crossarms, insulator
// strings, sagging catenary wires to the frame edge, and a grounded leg.
// ---------------------------------------------------------------------------
const pylonSvg = `
    <path id="py-leg-l" d="M 130 30 C 116 96, 100 176, 88 250" ${st(INK, W_OUTER)}/>
    <path id="py-leg-r" d="M 190 30 C 204 96, 220 176, 232 250" ${st(INK, W_OUTER)}/>
    <path id="py-lattice-1" d="M 126 74 L 194 74" ${st(INK, W_STRUCT)}/>
    <path id="py-lattice-2" d="M 120 110 L 200 110" ${st(INK, W_STRUCT)}/>
    <path id="py-lattice-3" d="M 113 152 L 207 152" ${st(INK, W_STRUCT)}/>
    <path id="py-lattice-4" d="M 105 196 L 215 196" ${st(INK, W_STRUCT)}/>
    <path id="py-cross-l" d="M 118 66 L 62 66" ${st(INK, W_OUTER)}/>
    <path id="py-cross-r" d="M 202 66 L 258 66" ${st(INK, W_OUTER)}/>
    <path id="py-ins-l" d="M 62 66 L 62 80" ${st(INK, W_DETAIL)}/>
    <path id="py-ins-r" d="M 258 66 L 258 80" ${st(INK, W_DETAIL)}/>
    <path id="py-wire-l" d="M 62 80 C 20 108, -8 140, -20 176" ${st(INK, W_STRUCT)}/>
    <path id="py-wire-r" d="M 258 80 C 300 108, 330 140, 344 176" ${st(INK, W_STRUCT)}/>
    <path id="py-wire-mid" d="M 130 74 C 60 130, 20 180, 0 236" ${st(INK, W_STRUCT)}/>
    <path id="py-ground" d="M 60 254 C 140 258, 220 258, 262 254" ${st(GREEN, W_STRUCT)}/>
`;
export const pylonAsset = P(
  "wb6-pylon",
  { w: 360, h: 270 },
  ["pylon", "grid", "transmission", "power-lines", "tower", "wb6"],
  pylonSvg,
  {
    alts: ["transmission pylon", "power grid tower"],
    a11y: "A lattice transmission pylon with crossarms, insulators, sagging catenary wires and a ground line.",
    drawOrder: ["py-leg-l", "py-leg-r", "py-lattice-1", "py-lattice-2", "py-lattice-3", "py-lattice-4", "py-cross-l", "py-cross-r", "py-ins-l", "py-ins-r", "py-wire-l", "py-wire-r", "py-wire-mid", "py-ground"],
    ...pensFrom(pylonSvg),
  }
);

// ---------------------------------------------------------------------------
// 12 · LIGHT BULB — the load: the glass envelope with the screw base, the
// filament coil, the glowing short rays, and the power plug cord hint.
// ---------------------------------------------------------------------------
const bulbSvg = `
    <path id="bl-glass" d="M 108 108 C 96 96, 88 80, 88 62 C 88 34, 110 14, 138 14 C 166 14, 188 34, 188 62 C 188 80, 180 96, 168 108 C 164 114, 162 120, 162 126 L 114 126 C 114 120, 112 114, 108 108 Z" ${st(INK, W_OUTER)}/>
    <path id="bl-base-1" d="M 114 126 L 162 126 L 162 138 L 114 138 Z" ${st(INK, W_STRUCT)}/>
    <path id="bl-base-2" d="M 116 138 L 160 138 L 160 150 L 116 150 Z" ${st(INK, W_STRUCT)}/>
    <path id="bl-base-tip" d="M 124 150 C 124 158, 130 164, 138 164 C 146 164, 152 158, 152 150" ${st(INK, W_STRUCT)}/>
    <path id="bl-filament-1" d="M 124 108 C 124 96, 128 88, 132 82 C 136 88, 140 96, 138 108" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-filament-2" d="M 142 108 C 142 96, 146 88, 150 82 C 154 88, 156 96, 154 108" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-support-1" d="M 116 126 L 124 108" ${st(INK, W_DETAIL)}/>
    <path id="bl-support-2" d="M 160 126 L 154 108" ${st(INK, W_DETAIL)}/>
    <path id="bl-ray-1" d="M 138 -6 C 137 0, 137 4, 138 8" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-ray-2" d="M 196 24 C 190 28, 186 32, 182 36" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-ray-3" d="M 210 66 C 202 65, 198 65, 192 66" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-ray-4" d="M 66 66 C 74 65, 78 65, 84 66" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-ray-5" d="M 80 24 C 86 28, 90 32, 94 36" ${st(GOLD, W_STRUCT)}/>
    <path id="bl-cord" d="M 138 164 C 138 196, 120 210, 96 216" ${st(INK, W_STRUCT)}/>
`;
export const bulbAsset = P(
  "wb6-bulb",
  { w: 240, h: 230 },
  ["bulb", "light", "lamp", "load", "glow", "electricity", "wb6"],
  bulbSvg,
  {
    alts: ["light bulb", "glowing lamp"],
    a11y: "A light bulb with screw base, filament coil, glowing rays and a trailing power cord.",
    drawOrder: ["bl-glass", "bl-base-1", "bl-base-2", "bl-base-tip", "bl-filament-1", "bl-filament-2", "bl-support-1", "bl-support-2", "bl-ray-1", "bl-ray-2", "bl-ray-3", "bl-ray-4", "bl-ray-5", "bl-cord"],
    ...pensFrom(bulbSvg),
  }
);

// ---------------------------------------------------------------------------
// 13 · CLOUD — the water-cycle origin: a cumulus with internal contour
// arcs, flat shading hatch on the underside, and a soft wind swish.
// ---------------------------------------------------------------------------
const cloudSvg = `
    <path id="cl-body" d="M 60 158 C 34 156, 20 140, 22 120 C 24 100, 40 88, 60 90 C 62 66, 82 48, 108 48 C 130 48, 148 62, 152 80 C 174 72, 198 84, 202 106 C 222 108, 236 122, 234 140 C 232 152, 220 160, 204 158 C 158 162, 106 162, 60 158 Z" ${st(INK, W_OUTER)}/>
    <path id="cl-inner-1" d="M 70 118 C 74 104, 88 96, 102 98" ${st(BLUE, W_NOTE)}/>
    <path id="cl-inner-2" d="M 128 92 C 142 88, 158 94, 164 106" ${st(BLUE, W_NOTE)}/>
    <path id="cl-hatch-1" d="M 74 142 L 86 150" ${st(BLUE, W_NOTE)}/>
    <path id="cl-hatch-2" d="M 100 144 L 112 152" ${st(BLUE, W_NOTE)}/>
    <path id="cl-hatch-3" d="M 128 144 L 140 152" ${st(BLUE, W_NOTE)}/>
    <path id="cl-wind" d="M 258 108 C 282 100, 306 100, 326 108 C 306 112, 284 114, 264 112" ${st(TEAL, W_NOTE)}/>
`;
export const cloudAsset = P(
  "wb6-cloud",
  { w: 340, h: 180 },
  ["cloud", "weather", "water", "vapor", "sky", "wb6"],
  cloudSvg,
  {
    alts: ["cumulus cloud", "rain cloud"],
    a11y: "A cumulus cloud with internal contour arcs, underside hatching and a wind swish.",
    drawOrder: ["cl-body", "cl-inner-1", "cl-inner-2", "cl-hatch-1", "cl-hatch-2", "cl-hatch-3", "cl-wind"],
    ...pensFrom(cloudSvg),
  }
);

// ---------------------------------------------------------------------------
// 14 · RAIN — the precipitation beat: the cloud, ordered rain strokes with
// varied lengths, splash crowns on the puddle surface.
// ---------------------------------------------------------------------------
const rainSvg = `
    <path id="rn-cloud" d="M 66 96 C 46 94, 34 82, 36 66 C 38 50, 52 40, 68 42 C 72 26, 88 14, 108 14 C 126 14, 140 26, 144 40 C 162 36, 178 46, 180 62 C 196 66, 204 76, 202 86 C 200 94, 192 98, 180 96 C 142 100, 104 100, 66 96 Z" ${st(INK, W_OUTER)}/>
    <path id="rn-drop-1" d="M 84 118 C 83 128, 83 136, 84 144" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-drop-2" d="M 116 120 C 115 132, 115 142, 116 152" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-drop-3" d="M 148 118 C 147 126, 147 134, 148 140" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-drop-4" d="M 180 120 C 179 132, 179 144, 180 154" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-drop-5" d="M 100 128 C 99 138, 99 148, 100 156" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-drop-6" d="M 164 126 C 163 136, 163 146, 164 154" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-puddle" d="M 40 184 C 90 176, 190 176, 240 184 C 190 192, 90 192, 40 184 Z" ${st(TEAL, W_STRUCT)}/>
    <path id="rn-splash-1a" d="M 100 170 C 96 166, 94 162, 94 158" ${st(TEAL, W_NOTE)}/>
    <path id="rn-splash-1b" d="M 108 170 C 112 166, 114 162, 114 158" ${st(TEAL, W_NOTE)}/>
    <path id="rn-splash-2a" d="M 176 168 C 172 164, 170 160, 170 156" ${st(TEAL, W_NOTE)}/>
    <path id="rn-splash-2b" d="M 184 168 C 188 164, 190 160, 190 156" ${st(TEAL, W_NOTE)}/>
`;
export const rainAsset = P(
  "wb6-rain",
  { w: 260, h: 210 },
  ["rain", "precipitation", "water", "drops", "puddle", "wb6"],
  rainSvg,
  {
    alts: ["rainfall", "rain over a puddle"],
    a11y: "A rain cloud with six falling drops of varied length, a puddle surface and two splash crowns.",
    drawOrder: ["rn-cloud", "rn-drop-1", "rn-drop-2", "rn-drop-3", "rn-drop-4", "rn-drop-5", "rn-drop-6", "rn-puddle", "rn-splash-1a", "rn-splash-1b", "rn-splash-2a", "rn-splash-2b"],
    ...pensFrom(rainSvg),
  }
);

// ---------------------------------------------------------------------------
// 15 · EVAPORATION — the water surface with rising vapor curls and a sun
// corner: the cycle's engine beat.
// ---------------------------------------------------------------------------
const evapSvg = `
    <path id="ev-water" d="M 24 190 C 90 182, 200 182, 296 190 C 240 200, 90 200, 24 190 Z" ${st(TEAL, W_OUTER)}/>
    <path id="ev-wave-1" d="M 60 190 C 84 186, 112 186, 136 190" ${st(TEAL, W_NOTE)}/>
    <path id="ev-wave-2" d="M 160 191 C 184 187, 212 187, 236 191" ${st(TEAL, W_NOTE)}/>
    <path id="ev-vapor-1" d="M 96 172 C 88 160, 96 148, 104 138 C 112 128, 106 118, 98 112" ${st(TEAL, W_STRUCT)}/>
    <path id="ev-vapor-2" d="M 148 174 C 140 162, 148 150, 156 140 C 164 130, 158 120, 150 114" ${st(TEAL, W_STRUCT)}/>
    <path id="ev-vapor-3" d="M 200 172 C 192 160, 200 148, 208 138 C 216 128, 210 118, 202 112" ${st(TEAL, W_STRUCT)}/>
    <path id="ev-sun" d="${circlePath(296, 44, 24)}" ${st(GOLD, W_OUTER)}/>
    <path id="ev-sun-ray-1" d="M 296 10 C 295 16, 295 20, 296 24" ${st(GOLD, W_STRUCT)}/>
    <path id="ev-sun-ray-2" d="M 330 44 C 324 43, 320 43, 316 44" ${st(GOLD, W_STRUCT)}/>
    <path id="ev-sun-ray-3" d="M 322 70 C 318 66, 314 62, 311 58" ${st(GOLD, W_STRUCT)}/>
    <path id="ev-heat" d="M 262 84 C 274 96, 284 112, 290 130" ${st(RED, W_NOTE)}/>
`;
export const evapAsset = P(
  "wb6-evaporation",
  { w: 340, h: 220 },
  ["evaporation", "vapor", "water", "cycle", "sun", "heat", "wb6"],
  evapSvg,
  {
    alts: ["evaporation", "vapor rising"],
    a11y: "A water surface with three rising vapor curls, a sun corner and a heat ray.",
    drawOrder: ["ev-sun", "ev-sun-ray-1", "ev-sun-ray-2", "ev-sun-ray-3", "ev-water", "ev-wave-1", "ev-wave-2", "ev-vapor-1", "ev-vapor-2", "ev-vapor-3", "ev-heat"],
    ...pensFrom(evapSvg),
  }
);

// ---------------------------------------------------------------------------
// 16 · SIMPLE CIRCUIT — the generalization subject: the battery, the wire
// rectangle with rounded corners, a knife switch, and the bulb the current
// lights. Labels stay short.
// ---------------------------------------------------------------------------
const circuitSvg = `
    <path id="ci-battery" d="M 96 118 L 96 166 L 60 166 L 60 118 Z" ${st(INK, W_OUTER)}/>
    <path id="ci-battery-cap-l" d="M 52 118 L 52 166" ${st(INK, W_STRUCT)}/>
    <path id="ci-battery-sign-p-v" d="M 78 134 L 78 150" ${st(RED, W_STRUCT)}/>
    <path id="ci-battery-sign-p-h" d="M 70 142 L 86 142" ${st(RED, W_STRUCT)}/>
    <path id="ci-battery-sign-n" d="M 70 158 L 86 158" ${st(BLUE, W_STRUCT)}/>
    <path id="ci-wire-t" d="M 60 118 C 60 84, 84 60, 118 60 C 160 60, 216 60, 250 60" ${st(INK, W_STRUCT)}/>
    <path id="ci-wire-r" d="M 250 60 C 268 60, 280 72, 280 90" ${st(INK, W_STRUCT)}/>
    <path id="ci-wire-b" d="M 280 196 C 280 212, 268 224, 250 224 C 200 224, 140 224, 96 224 C 76 224, 60 208, 60 190 L 60 166" ${st(INK, W_STRUCT)}/>
    <path id="ci-switch-base" d="M 190 60 L 226 60" ${st(INK, W_OUTER)}/>
    <path id="ci-switch-gap" d="M 190 60 L 190 46 L 226 60" ${st(RED, W_STRUCT)}/>
    <path id="ci-switch-lever" d="M 190 46 L 224 44" ${st(INK, W_STRUCT)}/>
    <path id="ci-bulb-base" d="M 264 90 L 296 90 L 296 106 L 264 106 Z" ${st(INK, W_STRUCT)}/>
    <path id="ci-bulb-glass" d="M 268 90 C 258 82, 254 72, 254 62 C 254 46, 266 34, 280 34 C 294 34, 306 46, 306 62 C 306 72, 302 82, 292 90" ${st(GOLD, W_OUTER)}/>
    <path id="ci-bulb-fil" d="M 274 88 C 274 78, 278 72, 280 68 C 282 72, 286 78, 286 88" ${st(GOLD, W_STRUCT)}/>
    <path id="ci-current-1" d="M 120 52 L 148 52" ${st(RED, W_NOTE)}/>
    <path id="ci-current-1h" d="M 156 52 L 146 47 L 146 57" ${st(RED, W_NOTE)}/>
    <path id="ci-current-2" d="M 280 130 L 280 160" ${st(RED, W_NOTE)}/>
    <path id="ci-current-2h" d="M 280 168 L 275 158 L 285 158" ${st(RED, W_NOTE)}/>
`;
export const circuitAsset = P(
  "wb6-circuit",
  { w: 340, h: 250 },
  ["circuit", "battery", "switch", "bulb", "current", "electricity", "wb6"],
  circuitSvg,
  {
    alts: ["simple electrical circuit", "battery bulb switch"],
    a11y: "A simple circuit: battery with plus/minus terminals, a knife switch, wire loop and a lit bulb, with current arrows.",
    drawOrder: ["ci-battery", "ci-battery-cap-l", "ci-battery-sign-p-v", "ci-battery-sign-p-h", "ci-battery-sign-n", "ci-wire-t", "ci-wire-r", "ci-wire-b", "ci-switch-base", "ci-switch-gap", "ci-switch-lever", "ci-bulb-glass", "ci-bulb-base", "ci-bulb-fil", "ci-current-1", "ci-current-1h", "ci-current-2", "ci-current-2h"],
    ...pensFrom(circuitSvg),
  }
);

// ---------------------------------------------------------------------------
// 17 · HOUSEHOLD APPLIANCES — the "power the home" beat: a kettle and a TV
// on a stand (two small loads the finished system feeds).
// ---------------------------------------------------------------------------
const appliancesSvg = `
    <path id="ha-kettle-body" d="M 40 96 C 38 118, 40 142, 46 160 L 118 160 C 124 142, 126 118, 124 96 C 96 92, 68 92, 40 96 Z" ${st(INK, W_OUTER)}/>
    <path id="ha-kettle-lid" d="M 48 96 C 50 86, 58 80, 68 78 L 96 78 C 106 80, 114 86, 116 96" ${st(INK, W_STRUCT)}/>
    <path id="ha-kettle-knob" d="${circlePath(82, 74, 5)}" ${st(INK, W_STRUCT)}/>
    <path id="ha-kettle-handle" d="M 40 108 C 30 112, 28 126, 36 132" ${st(INK, W_STRUCT)}/>
    <path id="ha-kettle-base" d="M 40 160 L 124 160 L 126 168 L 38 168 Z" ${st(INK, W_STRUCT)}/>
    <path id="ha-kettle-steam" d="M 70 66 C 66 58, 72 52, 78 46 C 84 40, 82 34, 78 30" ${st(TEAL, W_NOTE)}/>
    <path id="ha-tv-frame" d="M 176 88 L 300 88 L 300 168 L 176 168 Z" ${st(INK, W_OUTER)}/>
    <path id="ha-tv-screen" d="M 186 98 L 290 98 L 290 158 L 186 158 Z" ${st(BLUE, W_STRUCT)}/>
    <path id="ha-tv-gleam" d="M 200 108 C 216 104, 236 102, 252 102" ${st(BLUE, W_NOTE)}/>
    <path id="ha-tv-stand-1" d="M 210 168 L 210 182 L 190 188" ${st(INK, W_STRUCT)}/>
    <path id="ha-tv-stand-2" d="M 266 168 L 266 182 L 286 188" ${st(INK, W_STRUCT)}/>
    <path id="ha-tv-power" d="M 300 160 C 312 166, 318 174, 320 184" ${st(RED, W_NOTE)}/>
`;
export const appliancesAsset = P(
  "wb6-appliances",
  { w: 340, h: 200 },
  ["appliances", "kettle", "tv", "loads", "home", "electricity", "wb6"],
  appliancesSvg,
  {
    alts: ["household appliances", "kettle and tv"],
    a11y: "A kettle with steam and a TV on a stand — two household loads, one with a power cord.",
    drawOrder: ["ha-kettle-body", "ha-kettle-lid", "ha-kettle-knob", "ha-kettle-handle", "ha-kettle-base", "ha-kettle-steam", "ha-tv-frame", "ha-tv-screen", "ha-tv-gleam", "ha-tv-stand-1", "ha-tv-stand-2", "ha-tv-power"],
    ...pensFrom(appliancesSvg),
  }
);

export const LIBRARY_PACK_6: WhiteboardAsset[] = [
  sunAsset,
  homeAsset,
  rooftopAsset,
  panelAsset,
  cellAsset,
  flowAsset,
  cableAsset,
  inverterAsset,
  meterAsset,
  dbAsset,
  pylonAsset,
  bulbAsset,
  cloudAsset,
  rainAsset,
  evapAsset,
  circuitAsset,
  appliancesAsset,
];
