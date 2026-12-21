// S64 — the Whiteboard Engine: the starter vector asset library.
//
// Hand-authored SVG, each drawable element carrying a stable id. Drawing
// order = document order (the scheduler's default). All assets run through
// sanitizeSvg on load — trusted or not, the gate applies (the security
// law is a property of the PIPELINE, not of the caller's mood).
//
// The library is intentionally small in P0 (the benchmark set + generics);
// the categorized education/science/business/history library is the
// dedicated asset phase (plan §C / Phase 2). Coordinates are asset-space
// (see each viewBox); the scene places them via Placement.
import { countPathCommands, reversePathD, sanitizeSvg } from "./svg";
import { ASSET_SIZES_BY_ID, TEXT_CHARS_BY_ID, TEXT_IDS_BY_ASSET, TEXT_ANCHORS } from "./timing";
import { applyGlyphTextMode, applyHandTextMode } from "./text-draw";
import { withSketchPasses } from "./sketch";
import { validWhiteboardId } from "./storyboard";
import { WB_COMPOUND_INDEX } from "./compounds";
import { validateAsset } from "./asset-validate";
import { PHOTO_HAND_ART } from "./photo-hand-art";
import { WB_REGISTERED_INK_VERSION, registeredInkDrawablePaths, registeredInkOf, validateRegisteredInkAsset, type RegisteredInkAsset } from "./registered-ink";
import { LIBRARY_PACK, WB_SECONDARY_COLORS } from "./library-pack";
import { LIBRARY_PACK_2 } from "./library-pack-2";
import { LIBRARY_PACK_3 } from "./library-pack-3";
import { LIBRARY_PACK_4 } from "./library-pack-4";
import { LIBRARY_PACK_5 } from "./library-pack-5";
import { windDiagram } from "./wind-diagram";
import { LIBRARY_PACK_6 } from "./library-pack-6";

/** W3 (reconciliation §5.3): the role an asset plays in the stroke
 *  grammar — advisory metadata the validator (and later the W4/W5/W7
 *  schedulers) read when present. Optional + tolerant-read: parsers and
 *  docs written before W3 ignore these fields entirely. */
export type AssetRole = "outline" | "fill" | "label" | "arrow" | "emphasis";

export interface WhiteboardAsset {
  id: string;
  /** Sanitized SVG markup (a fragment usable inside a <g>). */
  svg: string;
  viewBox: { w: number; h: number };
  tags: string[];
  /** W3 additive metadata — all optional, ignored by old parsers. */
  role?: AssetRole;
  /** Pen groups: groupId → member path ids. One group, one pen —
   *  the validator pins stroke-width/linecap consistency inside. */
  penGroups?: Record<string, string[]>;
  /** Explicit path draw order (default: document order). */
  drawOrder?: string[];
  /** Per-asset duration weight for the fill law's W4 successor. */
  durWeight?: number;
  /** Placement framing hint for the W5 camera director. */
  framing?: { pad?: number };
  /** Alternative match names the W2 mention matcher may consult. */
  alts?: string[];
  /** WB-P2-F — the asset's HEAD anchor in asset space: where the attach
   *  law hangs marks (sweat drops, speech bubbles) when a placement attaches
   *  TO this asset. Present on the character pack (the corpus's marks live
   *  at the head, never floating); absent = the attach law falls back to
   *  the placement's top-center (viewBox width / 2, top edge). */
  headAnchor?: { x: number; y: number };
  /** Accessibility description (screen readers, alt text). */
  a11y?: string;
  /** W4 slice 2: "glyph" replaces this asset's <text> elements with the
   *  committed handwriting outlines at registration (the single-face law);
   *  WB-04a: "hand" replaces them with Hershey centerline pen strokes (the
   *  refusal-grade route — uncovered characters throw, never a wipe);
   *  absent/"marker" keeps the marker wipe byte-for-byte. */
  textMode?: "glyph" | "hand" | "marker";
  /** S164 — the Rough.js hand-drawn knobs. Either one present switches the
   *  asset's geometry to the roughened pass (bowing double-stroke lines,
   *  rough Catmull-Rom, polygon-clipped hachure); BOTH absent keeps the
   *  S139 sketch pass byte-for-byte (the additive-absent law). */
  roughness?: number;
  bowing?: number;
  /** D2 (genuine-stroke directive, 2026-11-30) — per-stroke DIRECTION
   *  control: these path ids draw from their END point (exact command-level
   *  reversal via reversePathD before extraction + sketch derivation, so
   *  the dash reveal, the hand and the derived -od/-h passes all follow the
   *  flipped direction). Absent/empty → byte-identical registration (the
   *  additive-absent law). Arrows should be AUTHORED head-last instead of
   *  reversed — the W3 orientation law judges the pre-transform markup. */
  reversePaths?: string[];
  /** WB-03A — the REGISTERED-INK document (registered-ink.ts is the
   *  contract): the experimental capability where the engine reveals the
   *  ORIGINAL artwork through authored guide geometry + authorized object
   *  masks instead of stroking its paths. ABSENT = the direct-stroke lane
   *  owns the asset, byte-identical everywhere (the additive-absent law).
   *  PRODUCTION ACTIVATION: NOT AUTHORIZED — an asset must carry the
   *  document explicitly; nothing auto-converts legacy art. */
  registeredInk?: RegisteredInkAsset;
  /** D3 (genuine-stroke directive) — glyph-mode text gains a GENERATED
   *  underline stroke drawn after the letterforms (one path per text, from
   *  the MEASURED run width — never an estimate). Glyph-mode-only: marker
   *  assets keep authored underline paths (the width model cannot measure
   *  browser text honestly). Absent → no underline (byte-identical). */
  underline?: boolean;
  /** D-contract — the coherent asset-FAMILY metadata (the milestone plan's
   *  §D): the style lane the catalog's styleFamily names, carried ON the
   *  asset so packs and uploads self-describe. Absent → byte-identical
   *  (the additive-absent law); the catalog's BUILTIN defaults cover
   *  unstamped rows. */
  family?: WhiteboardAssetFamily;
}

/** D-contract — the family block. Every field optional; the closed tool
 *  vocabulary rides the hand family's own HandStyle ids. */
export interface WhiteboardAssetFamily {
  /** The family id (e.g. "classic", "transport") — the catalog row's
   *  styleFamily mirror for callers that never read the catalog. */
  name?: string;
  /** The tool the strokes read as (the hand picker's hint). */
  tool?: "marker" | "pencil" | "chalk";
  /** The family's stroke width in viewBox units (the coherence lens's
   *  reference — the W3 validator still judges per-path consistency). */
  lineWeight?: number;
  /** The family's palette (strict 6-digit hex; the ONE-accent law's
   *  supply side — decoration never adds a second accent). */
  palette?: string[];
  /** Licensing/rights (SPDX id or a rights string). */
  license?: string;
  /** sha256 of the sanitized svg — the DrawableIr source.contentHash
   *  mirror for callers that never run extraction. */
  sourceHash?: string;
}

/** D-contract — a deterministic standalone PREVIEW SVG for picker/thumbnail
 *  surfaces: the sanitized fragment wrapped in its own viewBox-sized svg
 *  element. Pure; absent/unknown input still returns a bounded valid svg
 *  (never a crash, never a data-uri escape hatch). */
export function assetPreviewSvg(asset: Pick<WhiteboardAsset, "svg" | "viewBox">, size = 96): string {
  const w = Math.max(1, Math.round(size));
  const h = Math.max(1, Math.round((size * asset.viewBox.h) / Math.max(1, asset.viewBox.w)));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(asset.viewBox.w)} ${Math.round(
    asset.viewBox.h
  )}" width="${w}" height="${h}">${asset.svg}</svg>`;
}

const A = (
  id: string,
  viewBox: { w: number; h: number },
  tags: string[],
  svg: string,
  meta: Partial<Pick<WhiteboardAsset, "role" | "penGroups" | "drawOrder" | "durWeight" | "framing" | "alts" | "a11y" | "textMode" | "roughness" | "bowing" | "reversePaths" | "underline" | "family">> = {}
): WhiteboardAsset => ({ id, viewBox, tags, svg: sanitizeSvg(svg), ...meta });

// ---------------------------------------------------------------------------
// The benchmark set — "How Your Heart Works"
// ---------------------------------------------------------------------------

const HEART_OUTLINE =
  "M 100 62 C 74 26, 24 44, 24 94 C 24 136, 62 162, 100 184 C 138 162, 176 136, 176 94 C 176 44, 126 26, 100 62 Z";

// W7 — the tool hands as named consts: the LEFT mirrors derive from these
// (one art source, zero drift), and the style map selects among them.
//
// G1 (whiteboard/2D breakthrough directive, 2026-11-30) — the hand gained a
// BODY. The pre-G1 art was a bare tool with two thin finger curls, which
// read on screen as "a floating pen with a decorative squiggle" (the VLM
// frame audit's #1 whiteboard defect: a disembodied pen breaks the genre's
// core illusion — every reference product shows a hand+arm). The new art
// keeps every registered invariant (viewBox 140×170, tip (70,150), asset
// ids, the one-source left mirror, W3 validator clean) and adds: a solid
// fist gripping the barrel, a thumb, three finger creases where the hand
// wraps the tool, and a SLEEVED forearm exiting toward the frame's corner —
// under the base −32° tilt that arm enters the picture from the lower
// right, exactly where a seated artist's arm would. The grip block is one
// shared const interpolated into all three tools (one art source, zero
// drift across the family), and the pose sub-assets carry the same arm so
// the pen-up travel and the tail park never switch to an arm-less look.
//
// G2 (the Real Hand Visual Gate, 2026-12-08) — the gate's rendered pixel
// evidence (scripts/wb-real-hand-gate.mts, the hand-visible/hand-hidden
// frame diff at delivery resolution) measured the G1 art too small to
// read and the tool nearly invisible: the painted extent topped out at
// ~131 px on a 1080-tall frame (~12%; the genre reads at ~20%+), the fist
// covered the marker's barrel almost entirely (a red sliver + nib showed),
// the sleeve was a floating flat parallelogram with a white slit between
// it and the fist, the thumb read as a detached ball, and the eraser pose
// carried NO arm and WHITE glove fingers (inconsistent with the skin hand
// in every other pose — the gate's arm-less and skin findings). The G2
// art redraws the SAME registration invariants with: the art filling the
// viewBox (painted long side ~185 px at scale 1); a slanted barrel that
// clearly exits the fist BOTH ways (nib below, cap/band above); a tapered
// forearm connected to the fist through an overlapping cuff (no gap); a
// thumb that wraps the barrel where it exits the fist; and the eraser
// pose rebuilt with the family's arm + skin fingers. Every path stays a
// single subpath; every shape stays inside the 140×170 box; the tip
// anchor (70,150) is untouched; the one-source left mirror and the W3
// validator still own registration.
// WB-SPRINT-01B-R6 WP-H — the v2 arm: a natural garment sleeve.
//
// The G1/G2 arm was a straight parallelogram strip pinned to the 140-wide
// box edge — flat, untapered, growing WIDER toward the crop, and reading
// on screen as a detached flag — the creative review's "artificially
// elongated forearm" / "unnatural wrist-to-arm transition" defects. The
// v2 arm is AUTHORED geometry:
//   · the axis starts under the fist's lower-right edge and BENDS gently
//     (an elbow dropping toward the frame's bottom-right), angle-corrected
//     for the family's −32° base tilt so the sleeve enters from the
//     screen's right / lower-right exactly like a seated artist's arm;
//   · the half-width ramps from the natural wrist to the fabric width and
//     then holds CONSTANT — no region is stretched or narrowed to reach
//     any canvas boundary;
//   · the sleeve RUNS OFF the asset box (the applier clips at the board,
//     never at the asset box) and is long enough (2600 units) to leave
//     the visible frame for every on-canvas pen position at the
//     calibrated hand scales — the arm always EXITS the frame;
//   · a white shirt-cuff band sits between the fist and the jacket sleeve
//     (the garment read: skin → shirt cuff → jacket sleeve);
//   · pure + deterministic: the same points on every call.
// The fill is the house accent #457b9d (the hand gate's sleeve class).
// ---------------------------------------------------------------------------
const V2_SLEEVE_AX = 100;
const V2_SLEEVE_AY = 84;
const V2_SLEEVE_LEN = 2600;
const V2_SLEEVE_STEPS = 26;
const V2_SLEEVE_A0_DEG = 62;
const V2_SLEEVE_BEND_DEG = 13;
// WB-SPRINT-01B-R6 — proportion law: the sleeve reads against the SCALED
// fist (V2_GRIP_SCALE × the 72-unit grip): wrist ≈ 0.40 of the fist
// height, fabric ≈ 0.49 — the measured photo-family ratios. Never a
// ribbon, never a beam.
const V2_SLEEVE_HW_WRIST = 22;
const V2_SLEEVE_HW_FABRIC = 27;
const V2_SLEEVE_RAMP = 90;

/** The grip block's scale: the G1 fist was authored for a 140-box at
 *  project hand scale ~1.5 (≈110 px on 1080 — half the genre norm). The
 *  v2 grip scales the tool+fist block 1.55× about the TIP (the contact
 *  point is scale-invariant), putting the calibrated fist at ≈170 px at
 *  project scale 1.5 and ≈250 px at the benchmark's 2.2 — the scribe
 *  genre's fist size — while the sleeve (unscaled) keeps its garment
 *  proportion to the bigger fist. */
const V2_GRIP_SCALE = 1.55;
const v2GripGroup = (inner: string): string =>
  `<g transform="translate(70 150) scale(${V2_GRIP_SCALE}) translate(-70 -150)">${inner}</g>`;

/** The bent-axis polyline, integrated once at module init (pure). */
const V2_SLEEVE_AXIS: Array<{ x: number; y: number; th: number }> = (() => {
  const pts: Array<{ x: number; y: number; th: number }> = [];
  let x = V2_SLEEVE_AX;
  let y = V2_SLEEVE_AY;
  for (let i = 0; i <= V2_SLEEVE_STEPS; i++) {
    const t = (V2_SLEEVE_LEN * i) / V2_SLEEVE_STEPS;
    const th = ((V2_SLEEVE_A0_DEG + V2_SLEEVE_BEND_DEG * (t / V2_SLEEVE_LEN)) * Math.PI) / 180;
    if (i > 0) {
      x += Math.cos(th) * (V2_SLEEVE_LEN / V2_SLEEVE_STEPS);
      y += Math.sin(th) * (V2_SLEEVE_LEN / V2_SLEEVE_STEPS);
    }
    pts.push({ x, y, th });
  }
  return pts;
})();

function v2AxisAt(t: number): { x: number; y: number; th: number } {
  const step = V2_SLEEVE_LEN / V2_SLEEVE_STEPS;
  const i = Math.max(0, Math.min(V2_SLEEVE_STEPS - 1, Math.floor(t / step)));
  const f = Math.max(0, Math.min(1, (t - i * step) / step));
  const a = V2_SLEEVE_AXIS[i];
  const b = V2_SLEEVE_AXIS[i + 1];
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    th: a.th + (b.th - a.th) * f,
  };
}

function v2SleeveHalfWidth(t: number): number {
  const r = Math.max(0, Math.min(1, t / V2_SLEEVE_RAMP));
  return V2_SLEEVE_HW_WRIST + (V2_SLEEVE_HW_FABRIC - V2_SLEEVE_HW_WRIST) * r * r * (3 - 2 * r);
}

const f2 = (n: number): string => String(Math.round(n * 100) / 100);

/** A garment band along the axis between t0 and t1, grown by `grow` —
 *  used for the sleeve body and the shirt cuff. */
function v2BandD(t0: number, t1: number, grow: number, steps = 12): string {
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    const p = v2AxisAt(t);
    const hw = v2SleeveHalfWidth(t) + grow;
    top.push(`${f2(p.x + Math.sin(p.th) * hw)} ${f2(p.y - Math.cos(p.th) * hw)}`);
    bot.push(`${f2(p.x - Math.sin(p.th) * hw)} ${f2(p.y + Math.cos(p.th) * hw)}`);
  }
  return `M ${top.join(" L ")} L ${bot.reverse().join(" L ")} Z`;
}

/** The full v2 arm art: jacket sleeve (fabric width, constant past the
 *  ramp) + white shirt cuff + one soft fold line. Deterministic
 *  module-init generation. Exported for the R6 anatomy gate. */
export const V2_ARM_ART = `
  <path id="arm-sleeve" d="${v2BandD(0, V2_SLEEVE_LEN, 0, V2_SLEEVE_STEPS)}" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
  <path id="arm-cuff" d="${v2BandD(6, 58, 4)}" fill="#ece7dc" stroke="#1d3557" stroke-width="3"/>
  <path id="arm-fold-1" d="${v2BandD(120, 640, -7, 10)}" fill="none" stroke="#1d3557" stroke-width="1.6" stroke-opacity="0.3" stroke-linecap="round"/>
`;
const HAND_GRIP_FIST_ART = `
  <path id="hd-fist" d="M 34 78 C 32 56, 48 42, 68 42 C 90 42, 106 56, 104 80 C 102 102, 88 114, 68 114 C 48 114, 36 100, 34 78 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hd-thumb" d="M 48 96 C 42 102, 43 112, 50 118 C 57 124, 68 122, 73 115 C 76 110, 74 104, 69 101 C 62 97, 53 93, 48 96 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hd-crease-1" d="M 60 58 C 72 56, 84 60, 94 68" fill="none" stroke="#1d3557" stroke-width="2.2" stroke-opacity="0.6" stroke-linecap="round"/>
  <path id="hd-crease-2" d="M 58 74 C 70 72, 84 76, 94 84" fill="none" stroke="#1d3557" stroke-width="2.2" stroke-opacity="0.6" stroke-linecap="round"/>
`;
// The tool composition: the tool parts lead, then the arm, then the fist
// over the barrel — one interpolated const pair, zero drift across the
// family (the split exists so the duster can interleave its own body
// between the arm and the fist, the same layering the tools use).
// WB-SPRINT-01B-R6 WP-H — the right-handed BLACK marker (the mission's
// presentation #1): the red G1 barrel reads as a toy against the photo
// family's black marker; the v2 barrel is near-black with a dark cap and
// the accent ring kept as the only color note.
const ASSET_HAND_MARKER = A("hand-marker", { w: 140, h: 170 }, ["hand", "marker"], `
${V2_ARM_ART}
${v2GripGroup(`
  <path id="hd-nib" d="M 70 150 L 61 128 L 79 126 Z" fill="#1a1d22" stroke="none"/>
  <path id="hd-body" d="M 61 128 L 79 126 L 94 50 L 76 46 Z" fill="#2b2f36" stroke="#1d3557" stroke-width="3"/>
  <path id="hd-band" d="M 76 46 L 94 50 L 97 34 L 79 30 Z" fill="#e63946" stroke="#1d3557" stroke-width="3"/>
  <path id="hd-cap" d="M 79 30 L 97 34 L 100 12 L 82 8 Z" fill="#1d3557" stroke="#1d3557" stroke-width="3"/>
${HAND_GRIP_FIST_ART}`)}`);
const ASSET_HAND_PENCIL = A("hand-pencil", { w: 140, h: 170 }, ["hand", "pencil"], `
${V2_ARM_ART}
${v2GripGroup(`
  <path id="hp-tip" d="M 70 150 L 63 133 L 77 132 Z" fill="#1d3557" stroke="none"/>
  <path id="hp-wood" d="M 63 133 L 77 132 L 81 108 L 65 106 Z" fill="#e9c46a" stroke="#1d3557" stroke-width="3"/>
  <path id="hp-body" d="M 65 106 L 81 108 L 94 50 L 76 46 Z" fill="#f4a261" stroke="#1d3557" stroke-width="3"/>
  <path id="hp-ferrule" d="M 76 46 L 94 50 L 97 34 L 79 30 Z" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
  <path id="hp-eraser" d="M 79 30 L 97 34 L 100 12 L 82 8 Z" fill="#e76f51" stroke="#1d3557" stroke-width="3"/>
${HAND_GRIP_FIST_ART}`)}`);
const ASSET_HAND_CHALK = A("hand-chalk", { w: 140, h: 170 }, ["hand", "chalk"], `
${V2_ARM_ART}
${v2GripGroup(`
  <path id="hk-tip" d="M 70 150 L 62 136 L 78 135 Z" fill="#f1faee" stroke="#1d3557" stroke-width="2.5"/>
  <path id="hk-stick" d="M 62 136 L 78 135 L 92 26 L 74 22 Z" fill="#f1faee" stroke="#1d3557" stroke-width="3"/>
${HAND_GRIP_FIST_ART}`)}`);

// WB-SPRINT-01B-R6 WP-H — the FINE-TIP PEN hand (the mission's
// presentation #2) and the PEN-ONLY presentation (#4): a slim dark barrel
// with a steel needle tip, gripped by the SAME v2 fist/sleeve family —
// one anatomy, two tools. The pen-only register is the bare tool (a
// presentation for minimal/explainer boards where the hand would cover
// the artwork), still tip-anchored at HAND_TIP so every consumer seam
// stays pose/style-blind.
const V2_PEN_TOOL_ART = `
  <path id="pen-nib" d="M 70 150 L 67.5 141 L 72.5 141 Z" fill="#465059" stroke="none"/>
  <path id="pen-cone" d="M 67.5 141 L 72.5 141 L 75 123 L 65 123 Z" fill="#8a939c" stroke="#1d3557" stroke-width="2"/>
  <path id="pen-grip" d="M 65 123 L 75 123 L 76.5 98 L 63.5 98 Z" fill="#2e3440" stroke="#1d3557" stroke-width="2"/>
  <path id="pen-barrel" d="M 63.5 98 L 76.5 98 L 79.5 28 L 66.5 28 Z" fill="#1d3557" stroke="#1d3557" stroke-width="2.5"/>
  <path id="pen-cap" d="M 66.5 28 L 79.5 28 L 80.5 12 L 67.5 12 Z" fill="#232830" stroke="#1d3557" stroke-width="2.5"/>
  <path id="pen-clip" d="M 78.5 34 L 81.5 18 L 79.5 18 L 76.5 33 Z" fill="#8a939c" stroke="none"/>
`;
const ASSET_HAND_PEN = A("hand-v2-pen", { w: 140, h: 170 }, ["hand", "pen"], `
${V2_ARM_ART}
${v2GripGroup(`${V2_PEN_TOOL_ART}
${HAND_GRIP_FIST_ART}`)}`);
const ASSET_HAND_PEN_ONLY = A("hand-v2-pen-only", { w: 140, h: 170 }, ["hand", "pen-only"], `
${v2GripGroup(V2_PEN_TOOL_ART)}`);

const BASE_ASSETS: WhiteboardAsset[] = [
  A("heart-main", { w: 200, h: 200 }, ["science", "heart", "benchmark"], `
    <path id="hm-outline" d="${HEART_OUTLINE}" fill="#e63946" fill-opacity="0" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <path id="hm-aorta" d="M 96 44 C 92 22, 112 8, 130 16 C 148 24, 150 46, 136 56" fill="none" stroke="#1d3557" stroke-width="4.5" stroke-linecap="round"/>
    <path id="hm-pulmonary" d="M 116 42 C 124 24, 146 18, 158 30" fill="none" stroke="#457b9d" stroke-width="4.5" stroke-linecap="round"/>
    <path id="hm-septum" d="M 100 62 C 96 100, 96 140, 100 184" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
    <path id="hm-chamber-r" d="M 34 96 C 56 88, 80 90, 96 100" fill="none" stroke="#457b9d" stroke-width="3.5" stroke-linecap="round"/>
    <path id="hm-chamber-l" d="M 104 100 C 122 90, 146 88, 166 96" fill="none" stroke="#e63946" stroke-width="3.5" stroke-linecap="round"/>
  `),
  A("heart-labels", { w: 200, h: 200 }, ["science", "heart", "labels"], `
    <text id="hl-ra" x="34" y="120" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#457b9d" font-weight="bold">RA</text>
    <text id="hl-rv" x="40" y="164" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#457b9d" font-weight="bold">RV</text>
    <text id="hl-la" x="150" y="120" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#e63946" font-weight="bold">LA</text>
    <text id="hl-lv" x="144" y="164" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#e63946" font-weight="bold">LV</text>
    <text id="hl-septum" x="88" y="52" font-family="DejaVu Sans, sans-serif" font-size="15" fill="#1d3557">septum</text>
  `),
  A("lungs", { w: 200, h: 200 }, ["science", "lungs"], `
    <path id="lg-trachea" d="M 100 12 L 100 48" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <path id="lg-left" d="M 100 48 C 74 52, 52 74, 44 110 C 38 146, 52 174, 76 170 C 96 166, 100 140, 100 108 Z" fill="#a8dadc" fill-opacity="0" stroke="#457b9d" stroke-width="4.5" stroke-linecap="round"/>
    <path id="lg-right" d="M 100 48 C 126 52, 148 74, 156 110 C 162 146, 148 174, 124 170 C 104 166, 100 140, 100 108 Z" fill="#a8dadc" fill-opacity="0" stroke="#457b9d" stroke-width="4.5" stroke-linecap="round"/>
  `),
  A("ecg-pulse", { w: 400, h: 120 }, ["science", "ecg", "pulse"], `
    <path id="ecg-line" d="M 8 70 L 90 70 L 106 42 L 124 98 L 142 24 L 160 112 L 178 70 L 392 70" fill="none" stroke="#e63946" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  `),
  A("spark", { w: 120, h: 120 }, ["science", "spark", "energy"], `
    <path id="sp-1" d="M 60 14 L 60 42" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="sp-2" d="M 26 28 L 42 48" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="sp-3" d="M 94 28 L 78 48" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="sp-4" d="M 18 62 L 44 62" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="sp-5" d="M 102 62 L 76 62" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="sp-core" d="M 53 62 A 7 7 0 1 0 67 62 A 7 7 0 1 0 53 62 Z" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
  `),
  A("arrow-curve", { w: 200, h: 200 }, ["generic", "arrow", "flow"], `
    <path id="ac-stem" d="M 30 170 C 40 100, 90 60, 160 44" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <path id="ac-head" d="M 138 28 L 164 43 L 148 68" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  `, { role: "arrow" }),
  A("arrow-return", { w: 200, h: 200 }, ["generic", "arrow", "flow", "return"], `
    <path id="ar-stem" d="M 30 170 C 40 100, 90 60, 160 44" fill="none" stroke="#457b9d" stroke-width="5" stroke-linecap="round"/>
    <path id="ar-head" d="M 138 28 L 164 43 L 148 68" fill="none" stroke="#457b9d" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  `, { role: "arrow" }),
  A("title-hero", { w: 800, h: 200 }, ["generic", "title"], `
    <text id="th-line1" x="60" y="92" font-family="DejaVu Sans, sans-serif" font-size="76" fill="#1d3557" font-weight="bold">How Your Heart</text>
    <text id="th-line2" x="60" y="176" font-family="DejaVu Sans, sans-serif" font-size="76" fill="#1d3557" font-weight="bold">Works</text>
    <path id="th-underline" d="M 60 190 C 200 178, 420 198, 560 186" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>
  `),
  A("close-card", { w: 800, h: 220 }, ["generic", "close", "stat"], `
    <text id="cc-big" x="60" y="110" font-family="DejaVu Sans, sans-serif" font-size="84" fill="#1d3557" font-weight="bold">60-100</text>
    <text id="cc-small" x="60" y="164" font-family="DejaVu Sans, sans-serif" font-size="40" fill="#457b9d">beats every minute</text>
    <path id="cc-box" d="M 48 34 L 48 190 L 640 190 L 640 34 Z" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
  `),
  // ---------------------------------------------------------------------------
  // S67 — the E2 reconciliation port: eight concept assets from the archived
  // prototype library (contrib/whiteboard-e2, shapes preserved). Two honest
  // adaptations, both recorded in docs/audits/s67-…record.md:
  //   1. Ink recolored to the house palette (#1d3557, accents #e63946 /
  //      #457b9d / #e9c46a) so the library sits beside the benchmark set —
  //      the prototype's near-black #111827 read as a different pen.
  //   2. Every path is a SINGLE subpath: the prototype packed multi-M paths
  //      (growth-axis, chart-axis, coin-dollar, bulb-screw), but the S64
  //      dash-reveal + hand-follow geometry is benchmark-proven on
  //      single-subpath paths only (a mid-path M teleports the hand). The
  //      split is semantic, not cosmetic — each subpath becomes its own
  //      drawable the scheduler times separately.
  // ---------------------------------------------------------------------------
  A("arrow-growth", { w: 200, h: 200 }, ["business", "growth", "trend", "up", "arrow"], `
    <path id="ag-axis-y" d="M 30 170 L 30 40" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="ag-axis-x" d="M 30 170 L 170 170" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="ag-line" d="M 40 150 L 70 120 L 100 130 L 140 70" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="ag-head" d="M 130 60 L 150 60 L 150 80" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  `, { role: "arrow" }),
  A("bar-chart", { w: 200, h: 200 }, ["business", "data", "chart", "stat", "graph"], `
    <path id="bc-axis-y" d="M 30 170 L 30 30" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="bc-axis-x" d="M 30 170 L 180 170" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="bc-bar1" d="M 50 130 L 80 130 L 80 170 L 50 170 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="bc-bar2" d="M 90 110 L 120 110 L 120 170 L 90 170 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="bc-bar3" d="M 130 70 L 160 70 L 160 170 L 130 170 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="bc-trend" d="M 60 100 L 90 80 L 130 50" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  `),
  A("check-badge", { w: 200, h: 200 }, ["business", "check", "done", "quality", "verified"], `
    <path id="cb-outer" d="M 100 25 L 115 35 L 130 30 L 138 45 L 155 50 L 152 67 L 165 80 L 155 93 L 162 110 L 145 117 L 145 135 L 128 135 L 120 150 L 105 142 L 90 152 L 82 137 L 65 137 L 65 120 L 48 113 L 55 97 L 45 82 L 60 70 L 55 53 L 72 48 L 78 33 L 95 38 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="cb-check" d="M 75 95 L 95 115 L 130 75" fill="none" stroke="#e63946" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  `),
  A("clock", { w: 200, h: 200 }, ["time", "clock", "deadline", "schedule"], `
    <path id="cl-outer" d="M 100 30 C 60 30 30 60 30 100 C 30 140 60 170 100 170 C 140 170 170 140 170 100 C 170 60 140 30 100 30 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="cl-tick12" d="M 100 40 L 100 55" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="cl-tick3" d="M 160 100 L 145 100" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="cl-tick6" d="M 100 160 L 100 145" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="cl-tick9" d="M 40 100 L 55 100" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="cl-hour" d="M 100 100 L 100 70" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
    <path id="cl-minute" d="M 100 100 L 130 100" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>
  `),
  A("coin", { w: 200, h: 200 }, ["money", "coin", "cost", "price", "revenue"], `
    <path id="cn-outer" d="M 100 30 C 60 30 30 60 30 100 C 30 140 60 170 100 170 C 140 170 170 140 170 100 C 170 60 140 30 100 30 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="cn-inner" d="M 100 50 C 70 50 50 70 50 100 C 50 130 70 150 100 150 C 130 150 150 130 150 100 C 150 70 130 50 100 50 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="cn-dollar-stem" d="M 100 70 L 100 130" fill="none" stroke="#e9c46a" stroke-width="6" stroke-linecap="round"/>
    <path id="cn-dollar-s" d="M 85 85 C 85 75 95 70 100 75 C 105 70 115 75 115 85 C 115 95 105 95 100 100 C 95 105 85 105 85 115 C 85 125 95 130 100 125 C 105 130 115 125 115 115" fill="none" stroke="#e9c46a" stroke-width="6" stroke-linecap="round"/>
  `),
  A("globe", { w: 200, h: 200 }, ["world", "global", "internet", "international"], `
    <path id="gl-outer" d="M 100 30 C 60 30 30 60 30 100 C 30 140 60 170 100 170 C 140 170 170 140 170 100 C 170 60 140 30 100 30 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="gl-equator" d="M 30 100 L 170 100" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gl-meridian" d="M 100 30 L 100 170" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gl-arc-west" d="M 60 50 C 80 80 80 120 60 150" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
    <path id="gl-arc-east" d="M 140 50 C 120 80 120 120 140 150" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
  `),
  A("lightbulb", { w: 200, h: 200 }, ["idea", "innovation", "insight", "think"], `
    <path id="lb-glass" d="M 100 30 C 60 30 40 70 60 110 C 70 125 70 140 70 150 L 130 150 C 130 140 130 125 140 110 C 160 70 140 30 100 30 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="lb-filament" d="M 80 90 C 80 70 90 60 100 70 C 110 60 120 70 120 90" fill="none" stroke="#e9c46a" stroke-width="6" stroke-linecap="round"/>
    <path id="lb-screw-1" d="M 75 160 L 125 160" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="lb-screw-2" d="M 78 170 L 122 170" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="lb-screw-3" d="M 82 180 L 118 180" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
  `),
  A("rocket", { w: 200, h: 200 }, ["launch", "startup", "speed", "rocket", "growth"], `
    <path id="rk-body" d="M 100 30 C 120 50 130 90 130 130 L 70 130 C 70 90 80 50 100 30 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="rk-window" d="M 100 70 C 95 70 90 75 90 80 C 90 85 95 90 100 90 C 105 90 110 85 110 80 C 110 75 105 70 100 70 Z" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="rk-fin-l" d="M 70 110 L 50 150 L 70 150 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="rk-fin-r" d="M 130 110 L 150 150 L 130 150 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="rk-flame" d="M 85 140 C 90 160 95 175 100 175 C 105 175 110 160 115 140" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>
  `),
  // The drawing hand: a marker held in a stylized hand. The marker tip is
  // the asset's anchor: (70, 150). The renderer translates the hand so the
  // TIP lands on the path point (asset inner translate −tip) and applies a
  // gentle fixed tilt + wobble — the hand FOLLOWS the true path point at
  // every frame (the plan's hard requirement); the tilt is aesthetic only.
  ASSET_HAND_MARKER,

  // WB-SPRINT-01B-R6 WP-H — the pen family right-hands (the fine-tip pen
  // hand and the pen-only presentation register beside the tool family).
  ASSET_HAND_PEN,
  ASSET_HAND_PEN_ONLY,

  // ---------------------------------------------------------------------------
  // W7 — the hand family (S120 §3 W7): style variants (pencil, chalk) and
  // the pose sub-assets (point for arrow/emphasis strokes, rest for the
  // scene tail). Every hand shares ONE tip anchor — HAND_TIP (70, 150) —
  // so the page's inner translate and the plan's follow math stay
  // style/pose-agnostic. All art: single-subpath paths (the teleport
  // law), house stroke colors, tag "hand" (the drawing-agent exemption).
  // The LEFT-hand mirrors of the tool hands register below, derived.
  // ---------------------------------------------------------------------------
  ASSET_HAND_PENCIL,
  ASSET_HAND_CHALK,

  // ---------------------------------------------------------------------------
  // W3 — the extended starter pack: education / business / science /
  // process. Every path is ONE subpath (the teleport law), every closed
  // shape winds, every arrow's head sits on its stem's tip — the validator
  // (asset-validate.ts) gates all of it, and the suite pins every built-in
  // through validateAsset.
  // ---------------------------------------------------------------------------
  A("graduation-cap", { w: 200, h: 200 }, ["education", "school", "learn", "graduate", "study"], `
    <path id="gc-board" d="M 100 60 L 180 95 L 100 130 L 20 95 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="gc-band" d="M 70 126 C 74 144, 126 144, 130 126" fill="none" stroke="#457b9d" stroke-width="5.5" stroke-linecap="round"/>
    <path id="gc-tassel" d="M 180 95 C 184 115, 176 132, 180 152" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
  `),
  A("open-book", { w: 200, h: 200 }, ["education", "book", "read", "learn", "story"], `
    <path id="ob-spine" d="M 100 70 L 100 150" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="ob-page-l" d="M 100 70 C 70 58, 40 58, 24 66 L 24 146 C 40 138, 70 138, 100 150" fill="none" stroke="#1d3557" stroke-width="5.5" stroke-linecap="round"/>
    <path id="ob-page-r" d="M 100 70 C 130 58, 160 58, 176 66 L 176 146 C 160 138, 130 138, 100 150" fill="none" stroke="#457b9d" stroke-width="5.5" stroke-linecap="round"/>
  `),
  A("target", { w: 200, h: 200 }, ["business", "goal", "target", "aim", "focus"], `
    <path id="tg-outer" d="M 30 100 A 70 70 0 1 0 170 100 A 70 70 0 1 0 30 100 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="tg-mid" d="M 55 100 A 45 45 0 1 0 145 100 A 45 45 0 1 0 55 100 Z" fill="none" stroke="#457b9d" stroke-width="5.5" stroke-linecap="round"/>
    <path id="tg-inner" d="M 80 100 A 20 20 0 1 0 120 100 A 20 20 0 1 0 80 100 Z" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
  `),
  A("pie-chart", { w: 200, h: 200 }, ["business", "data", "chart", "share", "percent", "pie"], `
    <path id="pc-circle" d="M 30 100 A 70 70 0 1 0 170 100 A 70 70 0 1 0 30 100 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="pc-slice" d="M 100 100 L 100 30 A 70 70 0 0 1 160.6 65 Z" fill="none" stroke="#e63946" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  `),
  A("flask", { w: 200, h: 200 }, ["science", "lab", "experiment", "chemistry", "test"], `
    <path id="fl-body" d="M 85 30 L 85 70 L 45 150 C 40 162, 48 170, 60 170 L 140 170 C 152 170, 160 162, 155 150 L 115 70 L 115 30" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="fl-rim" d="M 73 30 L 127 30" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="fl-liquid" d="M 60 122 C 80 130, 120 130, 140 122" fill="none" stroke="#457b9d" stroke-width="5" stroke-linecap="round"/>
  `),
  A("atom", { w: 200, h: 200 }, ["science", "atom", "physics", "energy", "nucleus"], `
    <path id="at-nucleus" d="M 88 100 A 12 12 0 1 0 112 100 A 12 12 0 1 0 88 100 Z" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
    <path id="at-orbit-h" d="M 20 100 A 80 32 0 1 0 180 100 A 80 32 0 1 0 20 100 Z" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <path id="at-orbit-v" d="M 100 20 A 32 80 0 1 0 100 180 A 32 80 0 1 0 100 20 Z" fill="none" stroke="#457b9d" stroke-width="5" stroke-linecap="round"/>
  `),
  A("gear", { w: 200, h: 200 }, ["process", "machine", "gear", "system", "work", "engine"], `
    <path id="gr-outer" d="M 40 100 A 60 60 0 1 0 160 100 A 60 60 0 1 0 40 100 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-hub" d="M 80 100 A 20 20 0 1 0 120 100 A 20 20 0 1 0 80 100 Z" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t1" d="M 160 100 L 175 100" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t2" d="M 142.4 57.6 L 153 47" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t3" d="M 100 40 L 100 25" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t4" d="M 57.6 57.6 L 47 47" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t5" d="M 40 100 L 25 100" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t6" d="M 57.6 142.4 L 47 153" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t7" d="M 100 160 L 100 175" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
    <path id="gr-t8" d="M 142.4 142.4 L 153 153" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
  `, {
    // One gear, one pen: the whole asset shares a single declared pen group
    // (the validator's group-consistency check has a passing home).
    penGroups: { "pen-gear": ["gr-outer", "gr-hub", "gr-t1", "gr-t2", "gr-t3", "gr-t4", "gr-t5", "gr-t6", "gr-t7", "gr-t8"] },
  }),
  A("flow-steps", { w: 200, h: 200 }, ["process", "flow", "steps", "sequence", "workflow"], `
    <path id="fs-box1" d="M 20 40 L 80 40 L 80 80 L 20 80 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="fs-box2" d="M 120 40 L 180 40 L 180 80 L 120 80 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="fs-box3" d="M 70 120 L 130 120 L 130 160 L 70 160 Z" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="fs-arrow1" d="M 85 60 L 112 60" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
    <path id="fs-head1" d="M 104 52 L 114 60 L 104 68" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="fs-arrow2" d="M 150 85 L 118 112" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
    <path id="fs-head2" d="M 124 104 L 113 116 L 127 121" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  `),
  // W4 slice 2 — the glyph-mode home asset: its <text> becomes committed
  // Caveat outlines at registration (the ONLY built-in that does), so the
  // W1 benchmark assets keep the marker wipe byte-for-byte.
  A("glyph-note", { w: 240, h: 120 }, ["generic", "note", "idea", "handwriting"], `
    <path id="gn-line" d="M 28 96 C 70 90 152 90 212 94" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
    <text id="gn-word" x="44" y="66" font-family="DejaVu Sans, sans-serif" font-size="52" fill="#1d3557" font-weight="bold">Idea</text>
  `, { role: "emphasis", textMode: "glyph" }),

  // ---------------------------------------------------------------------------
  // S142 — the effects pack (the audit's P4): the emphasis vocabulary the
  // planner can sprinkle when the narration PUNCTUATES rather than NAMES —
  // bursts, marks, underlines, pops. Every asset rides the exact W3 law the
  // rest of the library rides (one subpath per stroke — the teleport law;
  // one pen per group — the validator's consistency check; house palette;
  // no pure fills, so the fill-order law has nothing to judge) and every
  // path grows its S139 -od retrace at registration like every other
  // authored stroke. Roles all "emphasis" (the W3 vocabulary's own rung).
  // ---------------------------------------------------------------------------
  A("fx-burst", { w: 200, h: 200 }, ["effects", "burst", "impact", "punch", "wow"], `
    <path id="fxb-1" d="M 100 70 L 100 25" fill="none" stroke="#e63946" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-2" d="M 124 76 L 157 43" fill="none" stroke="#e9c46a" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-3" d="M 130 100 L 175 100" fill="none" stroke="#e63946" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-4" d="M 124 124 L 157 157" fill="none" stroke="#e9c46a" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-5" d="M 100 130 L 100 175" fill="none" stroke="#e63946" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-6" d="M 76 124 L 43 157" fill="none" stroke="#e9c46a" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-7" d="M 70 100 L 25 100" fill="none" stroke="#e63946" stroke-width="5.5" stroke-linecap="round"/>
    <path id="fxb-8" d="M 76 76 L 43 43" fill="none" stroke="#e9c46a" stroke-width="5.5" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    durWeight: 0.7,
    alts: ["burst", "impact", "radial", "rays"],
    a11y: "an emphasis burst: eight strokes radiating from an open center",
    penGroups: { "pen-burst": ["fxb-1", "fxb-2", "fxb-3", "fxb-4", "fxb-5", "fxb-6", "fxb-7", "fxb-8"] },
  }),
  A("fx-circle-mark", { w: 200, h: 170 }, ["effects", "circle", "ring", "encircle", "around"], `
    <path id="fxc-lap" d="M 128 52 C 178 42, 182 128, 128 146 C 84 158, 30 138, 34 96 C 37 62, 84 46, 124 54" fill="none" stroke="#e63946" stroke-width="6" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    alts: ["circle", "ring", "encircle", "loop around", "surround"],
    a11y: "a hand-drawn emphasis oval left open at its start",
  }),
  A("fx-underline", { w: 300, h: 100 }, ["effects", "underline", "stress", "key", "important"], `
    <path id="fxu-1" d="M 20 60 C 80 52, 180 52, 278 62" fill="none" stroke="#1d3557" stroke-width="7" stroke-linecap="round"/>
    <path id="fxu-2" d="M 40 84 C 110 78, 210 78, 256 86" fill="none" stroke="#e63946" stroke-width="5" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    alts: ["underline", "stress", "emphasize", "key point"],
    a11y: "a two-stroke hand underline: a heavy lead line and a lighter accent",
  }),
  A("fx-exclaim", { w: 200, h: 200 }, ["effects", "exclaim", "attention", "warning", "notice"], `
    <path id="fxe-bar" d="M 100 24 C 106 60, 108 96, 100 128" fill="none" stroke="#e63946" stroke-width="9" stroke-linecap="round"/>
    <path id="fxe-dot" d="M 91 158 A 9 9 0 1 0 109 158 A 9 9 0 1 0 91 158" fill="none" stroke="#e63946" stroke-width="8" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    alts: ["exclamation", "attention", "warning", "careful"],
    a11y: "a hand-drawn exclamation mark: a wavering bar above a drawn dot",
  }),
  A("fx-star-pop", { w: 200, h: 200 }, ["effects", "star", "pop", "shine", "highlight"], `
    <path id="fxs-star" d="M 100 30 C 106 74, 126 94, 170 100 C 126 106, 106 126, 100 170 C 94 126, 74 106, 30 100 C 74 94, 94 74, 100 30" fill="none" stroke="#e9c46a" stroke-width="5.5" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    alts: ["star", "pop", "twinkle", "shine"],
    a11y: "a four-point star drawn in one continuous stroke",
  }),
  A("fx-speed-lines", { w: 160, h: 140 }, ["effects", "speed", "fast", "rush", "motion"], `
    <path id="fxv-1" d="M 24 50 L 116 50" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
    <path id="fxv-2" d="M 24 78 L 148 78" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
    <path id="fxv-3" d="M 24 106 L 132 106" fill="none" stroke="#457b9d" stroke-width="6" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    durWeight: 0.6,
    alts: ["speed lines", "fast", "quickly", "whoosh"],
    a11y: "three trailing speed lines of different lengths",
    penGroups: { "pen-speed": ["fxv-1", "fxv-2", "fxv-3"] },
  }),
  A("fx-brace", { w: 160, h: 160 }, ["effects", "brace", "group", "callout", "combine"], `
    <path id="fxz-brace" d="M 128 20 C 100 20, 104 46, 88 62 C 76 74, 60 78, 44 80 C 60 82, 76 86, 88 98 C 104 114, 100 140, 128 140" fill="none" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    alts: ["brace", "curly", "group these", "together"],
    a11y: "a hand-drawn curly brace opening to the left",
  }),
  A("fx-mini-sparks", { w: 170, h: 170 }, ["effects", "sparkle", "twinkle", "magic", "accent"], `
    <path id="fxk-1a" d="M 40 40 L 40 64" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="fxk-1b" d="M 28 52 L 52 52" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="fxk-2a" d="M 140 30 L 140 50" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="fxk-2b" d="M 130 40 L 150 40" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="fxk-3a" d="M 90 120 L 90 144" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
    <path id="fxk-3b" d="M 78 132 L 102 132" fill="none" stroke="#e9c46a" stroke-width="5" stroke-linecap="round"/>
  `, {
    role: "emphasis",
    durWeight: 0.5,
    alts: ["sparkle", "twinkle", "magic", "accents"],
    a11y: "three small hand-drawn plus-shaped sparkles scattered across the field",
    penGroups: { "pen-spark": ["fxk-1a", "fxk-1b", "fxk-2a", "fxk-2b", "fxk-3a", "fxk-3b"] },
  }),
];

/** The marker tip anchor of the drawing-hand assets (asset-space). Every
 *  hand in the W7 family is AUTHORED to share this anchor — the tool tip,
 *  the pointing fingertip, the resting fingertip all contact the board at
 *  (70, 150) — so the page's inner translate and the plan's follow math
 *  stay style/pose-agnostic. A future pose needing a different contact
 *  point registers its own entry in HAND_TIPS (extending, never forking). */
export const HAND_TIP = { x: 70, y: 150 } as const;

// ---------------------------------------------------------------------------
// W7 — the hand family registration: style variants, pose sub-assets, and
// the LEFT-hand mirrors derived mechanically (one art source — a mirrored
// clone can never drift from its right-hand original).
// ---------------------------------------------------------------------------

/** The pose a hand asset renders for (W7). write/draw ride the style
 *  asset; point/circle ride hand-point; rest rides hand-rest. Selected by
 *  the W3 role metadata of the ACTIVE stroke (pose mapping in timing.ts).
 *  W8 — "erase" rides hand-eraser: the carried-ink board-clear window
 *  (BoardExit "erase") shows the hand HOLDING THE DUSTER and wiping the
 *  area it is actually clearing — the old law let the ink retreat with
 *  no agent performing it (the blind review's eraser-switch finding). */
export type HandPose = "write" | "draw" | "point" | "circle" | "rest" | "erase";

/** W7 — the hand-family style vocabulary. "photo" (G3) rides the traced
 *  photoreal family (photo-hand-art.ts): original studio photographs
 *  converted to validator-clean vector paths, the scribe-genre's photo-hand
 *  look. Defined HERE (the type's one home) so the style map and the asset
 *  ids stay in one file; the storyboard re-exports it for its readers. */
export type HandStyle = "marker" | "pencil" | "chalk" | "photo" | "pen" | "pen-only" | "none";

/** Which hand asset id a project's `hand.style` (and side) selects.
 *  "none" maps to "" — the no-hand presentation (the render setup leaves
 *  the pose groups empty and stamps data-hand="none"). */
export const HAND_ASSET_BY_STYLE: Record<HandStyle, string> = {
  marker: "hand-marker",
  pencil: "hand-pencil",
  chalk: "hand-chalk",
  photo: "hand-photo-marker",
  pen: "hand-v2-pen",
  "pen-only": "hand-v2-pen-only",
  none: "",
};

/** W7 — the page's tool hand for a project's style + side: the LEFT
 *  variants are the mirrored per-asset clones (one art source), so the
 *  side resolves to a DIFFERENT asset id, never a transform hack. */
export function handAssetIdFor(style: HandStyle, side?: "left" | "right"): string {
  const base = HAND_ASSET_BY_STYLE[style];
  return base && side === "left" ? `${base}-l` : base;
}

/** G3 — the POSE sub-assets per style: V1 ships the SINGLE-HAND register —
 *  the photo style rides ONE traced write hand for every pose (the
 *  VideoScribe default-hand pattern: the same photo hand draws, glides and
 *  rests). The 4-pose traced family (point/rest/erase) is the follow-up
 *  slice; the selector is the ONE seam it plugs into. Every other style
 *  keeps the W7 vector pose assets byte-identically (the additive-absent
 *  law). The W8 duster's ASSET id is "hand-eraser" (the pose is "erase" —
 *  the id predates the pose vocabulary). The bare pen stays a pen during gestures,
 *  and the hidden style resolves to an empty ID for every pose. */
export function poseHandAssetIdFor(
  pose: "point" | "rest" | "erase",
  style: HandStyle,
  side?: "left" | "right"
): string {
  if (style === "pen-only" || style === "none") return handAssetIdFor(style, side);
  if (style === "photo") return "hand-photo-marker";
  const suffix = pose === "erase" ? "eraser" : pose;
  return `hand-${suffix}`;
}

/** G3 — the hand's rotation-wobble scale per style: the applier breathes
 *  the hand ±5° at ~4.8 Hz (the S139 wob law). On the SMALL vector art that
 *  read as life; on the photoreal hand — a far larger, darker mass at the
 *  same project scale — the same amplitude visibly jitters the photo AND
 *  trips the S36 flicker lens (the hand's mean-luma footprint now swings
 *  past the pumping floor on every direction reversal). The photo style
 *  breathes at 0.35× — a steady scribe hand, the genre's own read; every
 *  other style rides 1 (byte-identical). One law, two riders: the setup
 *  pass stamps it on the hand element; the applier consumes it. */
export function handTrembleScaleFor(style: HandStyle): number {
  return style === "photo" ? 0.35 : 1;
}

/** Mirrored LEFT variant of a hand asset: the same art wrapped in a
 *  mirror group (the tip is the box's horizontal center, so the anchor
 *  survives the flip), tags extended with "left". Derived at module init
 *  — one art source, zero drift. */
function leftHandVariant(a: WhiteboardAsset, id: string): WhiteboardAsset {
  return {
    ...a,
    id,
    tags: [...a.tags, "left"],
    svg: `<g transform="translate(${a.viewBox.w} 0) scale(-1 1)">${a.svg}</g>`,
  };
}

const HAND_POSE_POINT = A("hand-point", { w: 140, h: 170 }, ["hand", "point"], `
  <path id="hq-arm-sleeve" d="${v2BandD(0, V2_SLEEVE_LEN, 0, V2_SLEEVE_STEPS)}" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
  <path id="hq-arm-cuff" d="${v2BandD(6, 58, 4)}" fill="#ece7dc" stroke="#1d3557" stroke-width="3"/>
${v2GripGroup(`
  <path id="hq-fist" d="M 44 66 C 42 44, 58 32, 78 32 C 98 32, 112 44, 110 68 C 108 88, 96 98, 76 98 C 56 98, 46 84, 44 66 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hq-finger" d="M 62 94 C 60 112, 60 130, 63 146 C 64 151, 76 151, 77 146 C 79 130, 79 112, 78 94 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hq-thumb" d="M 52 76 C 44 80, 42 90, 48 96 C 54 102, 62 98, 62 90 C 62 82, 58 76, 52 76 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hq-knuckle" d="M 56 70 C 66 66, 80 66, 90 72" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
`)}`);
const HAND_POSE_REST = A("hand-rest", { w: 140, h: 170 }, ["hand", "rest"], `
  <path id="hr-arm-sleeve" d="${v2BandD(0, V2_SLEEVE_LEN, 0, V2_SLEEVE_STEPS)}" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
  <path id="hr-arm-cuff" d="${v2BandD(6, 58, 4)}" fill="#ece7dc" stroke="#1d3557" stroke-width="3"/>
${v2GripGroup(`
  <path id="hr-palm" d="M 44 148 C 38 122, 38 94, 46 74 C 54 56, 82 54, 96 70 C 108 84, 108 114, 102 136 C 98 150, 88 154, 78 154 L 54 154 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hr-thumb" d="M 42 98 C 34 104, 34 118, 42 124 C 48 128, 54 122, 52 114 C 50 106, 46 100, 42 98 Z" fill="#f2c9a0" stroke="#1d3557" stroke-width="3.5"/>
  <path id="hr-index" d="M 54 150 C 50 128, 50 106, 54 88" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
  <path id="hr-middle" d="M 68 152 C 64 130, 64 106, 68 86" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
  <path id="hr-ring" d="M 82 152 C 80 130, 80 108, 84 90" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
  <path id="hr-knuckles" d="M 48 92 C 60 84, 82 84, 94 92" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
`)}`);
// W8 — the board duster: the contact FACE is the felt's bottom edge,
// centered at (70, 150) — the family's shared HAND_TIP anchor (the wipe
// math lands the felt exactly where the erase is happening). The G2 gate
// evidence rebuilt the grip: the duster now carries the family's tapered
// forearm + cuff (the G1 art had NO arm here — the gate's arm-less
// finding) and the fingers are the family's SKIN tone (the G1 white-glove
// read inconsistent with every other pose — the gate's skin finding).
// The grip mirrors the tool hands' finger/thumb conventions (one art
// vocabulary).
const HAND_POSE_ERASER = A("hand-eraser", { w: 140, h: 170 }, ["hand", "erase"], `
  <path id="he-arm-sleeve" d="${v2BandD(0, V2_SLEEVE_LEN, 0, V2_SLEEVE_STEPS)}" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
  <path id="he-arm-cuff" d="${v2BandD(6, 58, 4)}" fill="#ece7dc" stroke="#1d3557" stroke-width="3"/>
${v2GripGroup(`
  <path id="he-felt" d="M 34 138 L 106 138 L 106 150 L 34 150 Z" fill="#1d3557" stroke="none"/>
  <path id="he-felt-edge" d="M 34 150 L 106 150" fill="none" stroke="#1d3557" stroke-width="2"/>
  <path id="he-body" d="M 36 106 L 104 106 L 106 138 L 34 138 Z" fill="#e76f51" stroke="#1d3557" stroke-width="3"/>
  <path id="he-plate" d="M 40 92 L 100 92 L 104 106 L 36 106 Z" fill="#457b9d" stroke="#1d3557" stroke-width="3"/>
${HAND_GRIP_FIST_ART.replace(/hd-/g, "he-")}`)}`);

// G3 — the PHOTO-REAL hand family (style "photo"): original AI-generated
// studio photographs of a right hand (marker grip / point / glide / eraser)
// traced to fill-only vector paths — one closed subpath per blob, no stroke
// attributes (the W3 hand contract), every contact point registered at
// HAND_TIP. LEFT variants derive at module init by mirroring the RIGHT art
// across the TIP COLUMN — x -> 2·HAND_TIP.x − x — which lands the contact
// point identically for ANY box width (the W7 box-center mirror presumes
// tip-at-center and would strand the anchor). The mirrored art extends
// left of the nominal box — the applier clips at the BOARD, never at the
// asset box.
function tipMirroredPhotoHand(a: WhiteboardAsset): WhiteboardAsset {
  return {
    ...a,
    id: `${a.id}-l`,
    tags: [...a.tags, "left"],
    svg: `<g transform="translate(${2 * HAND_TIP.x} 0) scale(-1 1)">${a.svg}</g>`,
  };
}
const PHOTO_HAND_RIGHTS: WhiteboardAsset[] = Object.entries(PHOTO_HAND_ART).map(([id, art]) =>
  A(id, art.viewBox, ["hand", "photo"], art.svg.trim())
);
const PHOTO_HAND_ASSETS: WhiteboardAsset[] = [
  ...PHOTO_HAND_RIGHTS,
  ...PHOTO_HAND_RIGHTS.map(tipMirroredPhotoHand),
];

/** The named tip points, extending HAND_TIP: hand-asset id → tip. Every
 *  current entry IS HAND_TIP (the family's shared anchor); the map exists
 *  so a future pose with its own contact point registers here instead of
 *  forking the follow math. */
export const HAND_TIPS: Record<string, { x: number; y: number }> = {
  "hand-marker": { ...HAND_TIP },
  "hand-pencil": { ...HAND_TIP },
  "hand-chalk": { ...HAND_TIP },
  "hand-marker-l": { ...HAND_TIP },
  "hand-pencil-l": { ...HAND_TIP },
  "hand-chalk-l": { ...HAND_TIP },
  "hand-point": { ...HAND_TIP },
  "hand-rest": { ...HAND_TIP },
  "hand-eraser": { ...HAND_TIP },
  "hand-photo-marker": { ...HAND_TIP },
  "hand-photo-marker-l": { ...HAND_TIP },
  "hand-v2-pen": { ...HAND_TIP },
  "hand-v2-pen-only": { ...HAND_TIP },
  "hand-v2-pen-l": { ...HAND_TIP },
  "hand-v2-pen-only-l": { ...HAND_TIP },
};

export const ASSETS: WhiteboardAsset[] = [
  ...BASE_ASSETS,
  // S-PAK — the production pack rides the SAME registration path (sanitize
  // at construction, the W3 validator at load, the sketch pass, extraction):
  // a pack asset failing the validator throws exactly like a benchmark
  // asset — there is no second quality bar.
  ...LIBRARY_PACK,
  // S-PAK-2 — the mass-production wave (Phase B): 50 more assets across the
  // domains the first pack left open, SAME registration path, SAME bar.
  ...LIBRARY_PACK_2,
  // S-PAK-3 — the CHARACTER pack (WB-P2-C): the library's first human
  // figures — the corpus's faceless-minimal register, one design language,
  // SAME registration path, SAME bar.
  ...LIBRARY_PACK_3,
  // S-PAK-4 — the ENVIRONMENT + DIAGRAM pack (WB-P2-D): the room kit and
  // the diagram grammar (desk/chair/shelf/plant/ground line; elbow
  // connector, dashed group box, medallion avatar, the diegetic counter),
  // SAME registration path, SAME bar.
  ...LIBRARY_PACK_4,
  // S-PAK-5 — the TRANSPORT + INFRASTRUCTURE pack (the productization
  // milestone's Workstream C1): the reference infographic's domain kit —
  // rail/road vehicles, the site machines, the stakeholder cast, the
  // wayfinding set, the process grammar, the caution/control furniture,
  // and the built-environment motifs. SAME registration path, SAME bar.
  ...LIBRARY_PACK_5,
  // S-PAK-6 — the WB-SPRINT-01B-R6 educational-sketch pack: the solar story
  // set and the generalization sets (cloud / rain / evaporation / circuit /
  // appliances). Authored semantic pen groups + explicit stroke order on
  // every asset. SAME registration path, SAME bar.
  ...LIBRARY_PACK_6,
  ...(["wind","delivery"] as const).map(stage => {
    const {customSvg,customViewBox}=windDiagram(stage);
    return A(stage==="wind"?"wind-rotor":"wind-delivery",customViewBox,["wind","turbine",stage==="wind"?"rotor":"electricity"],customSvg);
  }),
  leftHandVariant(ASSET_HAND_MARKER, "hand-marker-l"),
  leftHandVariant(ASSET_HAND_PENCIL, "hand-pencil-l"),
  leftHandVariant(ASSET_HAND_CHALK, "hand-chalk-l"),
  // R6 WP-H — the pen family's left mirrors (the mission's presentation #3
  // is the LEFT-HANDED marker; the pen family mirrors too — one art source,
  // the same derived-clone law).
  leftHandVariant(ASSET_HAND_PEN, "hand-v2-pen-l"),
  leftHandVariant(ASSET_HAND_PEN_ONLY, "hand-v2-pen-only-l"),
  HAND_POSE_POINT,
  HAND_POSE_REST,
  HAND_POSE_ERASER,
  // G3 — the traced photoreal family rides the SAME registration path
  // (sanitize at construction, the W3 validator at load — a traced hand
  // failing its own validator throws like any built-in).
  ...PHOTO_HAND_ASSETS,
];

// ---------------------------------------------------------------------------
// WB-P2-E — the accent-carrier registry (the punchline-ordering law's
// supply side)
// ---------------------------------------------------------------------------

/** The assets whose strokes carry the pack's SECONDARY palette — exactly
 *  the assets the WB-P2-A compose remap collapses into the scene's ONE
 *  accent when the scene names one. PURE: a fixed substring scan of the
 *  registered SVGs, the same list every load (the determinism law). The
 *  beat compiler reads this set to sink the accent element LAST on an
 *  emphasis beat (the corpus's punchline law) — the accent lands as the
 *  beat's final word, never mid-sentence. */
export const ACCENT_CARRIER_IDS: ReadonlySet<string> = new Set(
  ASSETS.filter((a) => WB_SECONDARY_COLORS.some((hex) => a.svg.includes(hex))).map((a) => a.id)
);

// ---------------------------------------------------------------------------
// Extraction + registration
// ---------------------------------------------------------------------------

export interface ExtractedAsset {
  asset: WhiteboardAsset;
  /** Drawable path elements: id + raw path data (document order = draw
   *  order). W3: the pen attributes ride along (stroke / stroke-width /
   *  linecap / fill) — the validator's caps + fill law read them; old
   *  consumers reading {id, d} are untouched (additive, tolerant). */
  paths: { id: string; d: string; stroke?: string; strokeWidth?: number; linecap?: string; fill?: string }[];
  /** Text elements: id + visible content + anchor. */
  texts: { id: string; content: string; x: number; y: number; size: number }[];
  /** S65 (E1): elements excluded from the drawable index, with the budget
   *  law each one broke — surfaced for diagnostics instead of silently
   *  shrinking the drawable set (the E11 upload path rejects outright).
   *  W3: `detail` carries the exact numbers behind the reason. */
  rejected: { kind: "path" | "text"; id: string; reason: "id-charset" | "path-commands"; detail?: string }[];
}

/** S65 (E1): per-path command budget, counted as EXPANDED commands through
 *  the real grammar (svg.ts countPathCommands — implicit repeats count),
 *  so a polyline of 10,000 implicit points counts as 10,000 — the
 *  flattening cost the timing engine and the rasterizer would both pay
 *  per frame. */
export const WB_PATH_COMMAND_BUDGET = 512;

/** D2 (genuine-stroke directive) — rewrite the `d` of the listed path ids
 *  with their exact reversal (reversePathD). Attribute-anchored matching —
 *  the same discipline extractAsset uses, so an id can never be confused
 *  with path data. Unknown ids are silently ignored: a reversal request for
 *  a path that does not exist is an authoring typo, not a corruption — and
 *  the validator/extract gates downstream judge whatever actually renders.
 *  PURE (string → string). */
export function applyReversePaths(svg: string, ids: readonly string[]): string {
  const wanted = new Set(ids);
  return svg.replace(/<path\b[^>]*>/g, (tag) => {
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    if (!id || !wanted.has(id)) return tag;
    const d = /\sd="([^"]+)"/.exec(tag)?.[1];
    if (!d) return tag;
    return tag.replace(/\sd="([^"]+)"/, ` d="${reversePathD(d)}"`);
  });
}

/** Extract drawable elements from an asset's markup (trusted, well-formed
 *  library markup — regex extraction; the sanitizer already ran on load).
 *  S65: the id-charset law and the per-path command budget apply HERE —
 *  an element that breaks either never reaches the drawable index, so no
 *  project event can address it and the renderer's namespace seam
 *  (`${assetId}--${pathId}` DOM ids, `assetId::pathId` frame-plan keys)
 *  can never be fed a corrupting id. */
export function extractAsset(asset: WhiteboardAsset): ExtractedAsset {
  const paths: { id: string; d: string }[] = [];
  const texts: ExtractedAsset["texts"] = [];
  const rejected: ExtractedAsset["rejected"] = [];
  const pathRe = /<path\b[^>]*>/g;
  for (const m of asset.svg.matchAll(pathRe)) {
    const tag = m[0];
    // Attribute-anchored regexes (\s prefix): a bare /d="…"/ would match
    // the tail of id="…" and extract the id as path data.
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    const d = /\sd="([^"]+)"/.exec(tag)?.[1];
    if (!id || !d) continue;
    if (!validWhiteboardId(id)) {
      rejected.push({ kind: "path", id, reason: "id-charset", detail: `id "${id}" carries characters outside the namespace law` });
      continue;
    }
    const commands = countPathCommands(d);
    if (commands > WB_PATH_COMMAND_BUDGET) {
      rejected.push({ kind: "path", id, reason: "path-commands", detail: `${commands} expanded commands > ${WB_PATH_COMMAND_BUDGET} budget` });
      continue;
    }
    const strokeRaw = /\sstroke="([^"]*)"/.exec(tag)?.[1];
    const swRaw = /\sstroke-width="([-\d.]+)"/.exec(tag)?.[1];
    const capRaw = /\sstroke-linecap="([^"]*)"/.exec(tag)?.[1];
    const fillRaw = /\sfill="([^"]*)"/.exec(tag)?.[1];
    paths.push({
      id,
      d,
      ...(strokeRaw !== undefined ? { stroke: strokeRaw } : {}),
      ...(swRaw !== undefined ? { strokeWidth: Number(swRaw) } : {}),
      ...(capRaw !== undefined ? { linecap: capRaw } : {}),
      ...(fillRaw !== undefined ? { fill: fillRaw } : {}),
    });
  }
  for (const m of asset.svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const attrs = m[1];
    const content = m[2].trim();
    const id = /\sid="([^"]+)"/.exec(attrs)?.[1];
    if (!id || !content) continue;
    if (!validWhiteboardId(id)) {
      rejected.push({ kind: "text", id, reason: "id-charset", detail: `id "${id}" carries characters outside the namespace law` });
      continue;
    }
    texts.push({
      id,
      content,
      x: Number(/\sx="([-\d.]+)"/.exec(attrs)?.[1] ?? 0),
      y: Number(/\sy="([-\d.]+)"/.exec(attrs)?.[1] ?? 0),
      size: Number(/\sfont-size="([-\d.]+)"/.exec(attrs)?.[1] ?? 32),
    });
  }
  return { asset, paths, texts, rejected };
}

/** Load + register the library: sanitize (already at construction), extract,
 *  and feed the pure scheduler's text registries.
 *
 *  S69 (E9 Phase C / E11 §7 gate 7): `uploaded` merges per-video uploaded
 *  assets AFTER the built-ins — the SAME registration path (sanitize on
 *  load, extraction, the scheduler's text registries), so a placement or
 *  event addressing an upload validates and renders through the exact code
 *  the built-ins ride. Id collisions (an upload vs a built-in, or two
 *  uploads) throw — the /asset route prevents them at write time, so a
 *  collision at load is data corruption and says so. */
export function loadLibrary(uploaded: WhiteboardAsset[] = []): {
  assets: Map<string, WhiteboardAsset>;
  extracted: Map<string, ExtractedAsset>;
  libraryIndex: {
    assetIds: Set<string>;
    pathIdsByAsset: Map<string, Set<string>>;
    textIdsByAsset: Map<string, Set<string>>;
    /** The compound registry (WB_COMPOUNDS) — the validator's group law
     *  judges compound groups against it (fail-closed once any placement
     *  carries a groupId). */
    compoundIndex: ReadonlyMap<string, { id: string; parts: readonly { assetId: string }[] }>;
    /** WB-P2-F — the attach law's geometry: every asset's viewBox (the
     *  top-center fallback anchor) and the characters' head anchors. */
    viewBoxByAsset: ReadonlyMap<string, { w: number; h: number }>;
    headAnchorByAsset: ReadonlyMap<string, { x: number; y: number }>;
  };
  /** W3: uploads the stroke-authored validator EXCLUDED (warn-and-
   *  exclude — the manifest row stays, the asset never registers, and no
   *  document is mutated; this module never sees one). Built-ins never
   *  land here: a built-in failing its own validator throws, because
   *  that is a programming error, not a data condition. */
  warnings: { assetId: string; reasons: string[] }[];
} {
  const assets = new Map<string, WhiteboardAsset>();
  const extracted = new Map<string, ExtractedAsset>();
  const pathIdsByAsset = new Map<string, Set<string>>();
  const textIdsByAsset = new Map<string, Set<string>>();
  const warnings: { assetId: string; reasons: string[] }[] = [];
  const register = (a: WhiteboardAsset, origin: string): void => {
    if (assets.has(a.id)) throw new Error(`duplicate whiteboard asset id: ${a.id} (${origin})`);
    // W4 slice 2 — glyph mode is per-asset metadata: the transform swaps
    // <text> for committed-outline paths BEFORE extraction, so geometry,
    // the scheduler, the page and the camera all ride the ordinary path
    // machinery. No metadata → the asset is byte-identical (the fallback law).
    let effective = a;
    if (a.textMode === "glyph") {
      const glyph = applyGlyphTextMode(a.svg, { underline: a.underline === true });
      effective = { ...a, svg: glyph.svg };
      // replaced texts leave ex.texts — re-register their anchors so
      // checkReadability and the W5 framing policy still measure them
      for (const t of glyph.replacedAnchors) {
        TEXT_ANCHORS.set(`${a.id}::${t.id}`, { x: t.x, y: t.y, size: t.size });
      }
    }
    // WB-04a — the centerline handwriting mode: the same seam, the Hershey
    // pen-stroke route. The transform is REFUSAL-GRADE — an uncovered or
    // out-of-range character throws the typed Hershey error here at
    // registration (the no-wipe law: a silent fallback would leave the
    // placement pointing at ink that never draws), so a hand asset that
    // registers is a hand asset that draws.
    if (a.textMode === "hand") {
      const hand = applyHandTextMode(a.svg, { underline: a.underline === true });
      effective = { ...a, svg: hand.svg };
      for (const t of hand.replacedAnchors) {
        TEXT_ANCHORS.set(`${a.id}::${t.id}`, { x: t.x, y: t.y, size: t.size });
      }
    }
    // D2 (genuine-stroke directive) — per-stroke direction: the listed
    // paths' `d` is reversed BEFORE the sketch pass derives its siblings
    // and BEFORE extraction indexes geometry, so the PAGE seam (which
    // embeds effective.svg verbatim — see below), the drawable index and
    // the derived -od/-h passes all ride the SAME reversed `d`. Nothing
    // downstream can diverge from what the pen draws. Absent → skip
    // (byte-identical; the additive-absent law).
    if (a.reversePaths && a.reversePaths.length > 0) {
      effective = { ...effective, svg: applyReversePaths(effective.svg, a.reversePaths) };
    }
    // S139 — the sketch pass: every stroke gains a seeded retrace, every
    // filled shape a clipped hatch, BEFORE extraction — the derived paths
    // ride the ordinary schedule/pen/page/camera machinery like authored
    // strokes. Hands are excluded (a hand is not drawn; it draws) — the
    // renderer embeds them verbatim and a dithered hand would look broken.
    // S164 — assets that carry the additive roughness/bowing knobs ride
    // the Rough.js geometry BEHIND that pass; absent knobs (every built-in)
    // take the exact legacy call, byte for byte.
    // P0 — traced assets SKIP the sketch pass: the source already carries
    // the drawing's own linework (a seeded retrace would double the
    // scheduler's work items and re-sketch camera-derived contours — the
    // hand would redraw a photograph's contours twice). Every other asset
    // rides the pass byte-for-byte (the fallback law).
    // WB-03A — registered-ink assets SKIP the sketch pass too: the artwork
    // is REVEALED, never stroked (the original RGB must survive verbatim —
    // a seeded retrace would multiply the ink the certification counts and
    // alter what the viewer ultimately sees). The asset rides sanitize
    // (below, the load-time gate) and its own registration validator.
    const isRegisteredInk = a.registeredInk !== undefined;
    if (
      !isRegisteredInk &&
      !(a.id.startsWith("hand-") || a.tags.includes("hand")) &&
      !a.tags.includes("traced")
    ) {
      const knobs =
        a.roughness !== undefined || a.bowing !== undefined
          ? { roughness: a.roughness, bowing: a.bowing }
          : undefined;
      const sk = withSketchPasses(effective.svg, a.id, knobs);
      effective = { ...effective, svg: sk.svg };
    }
    const ex = extractAsset(effective);
    // WB-03A — THE DRAWABLE-UNIT LAW: a registered-ink asset's drawable
    // unit is the GUIDE, not the artwork path (the artwork is revealed
    // through guide-driven masks; the scheduler schedules guides, the hand
    // follows guides, the dash machinery drives the MASK strokes). The
    // extracted rows are overridden to the guide list (objects in authored
    // order, guides in authored order within the object) — the same rows
    // the geometry build, the fill law, the carry law and the identity
    // digest read. Absent document → byte-identical extraction (the
    // additive-absent law).
    if (isRegisteredInk) {
      const ri = registeredInkOf(effective);
      if (!ri) throw new Error(`registered-ink asset "${a.id}" carries an invalid document (refused at registration)`);
      const guideRows = registeredInkDrawablePaths(effective);
      if (guideRows.length === 0) {
        throw new Error(`registered-ink asset "${a.id}" carries no drawable guides — nothing to schedule, refusing`);
      }
      ex.paths = guideRows;
      ex.rejected = [];
    }
    // The PAGE seam rides the effective svg too: composeScene (the render
    // engine AND the editor canvas — one source) embeds asset.svg verbatim,
    // so storing the raw markup here would put the glyph contours in the
    // scheduler's work list while the page still carried the <text> — rows
    // for elements that do not exist, and a word that never renders (the
    // W4 glyph proof caught exactly that: pen rows green, pixels empty).
    // Non-glyph assets: effective === a, byte-identical (the fallback law).
    assets.set(a.id, effective);
    extracted.set(a.id, ex);
    pathIdsByAsset.set(a.id, new Set(ex.paths.map((p) => p.id)));
    textIdsByAsset.set(a.id, new Set(ex.texts.map((t) => t.id)));
    // Register the pure scheduler's text metadata.
    TEXT_IDS_BY_ASSET.set(a.id, ex.texts.map((t) => t.id));
    for (const t of ex.texts) {
      TEXT_CHARS_BY_ID.set(`${a.id}::${t.id}`, t.content.length);
      TEXT_ANCHORS.set(`${a.id}::${t.id}`, { x: t.x, y: t.y, size: t.size });
    }
    // W8 — register the scheduler's size registry (the eraser wipe's
    // bounds read the viewBox dims; every registered asset lands here).
    ASSET_SIZES_BY_ID.set(a.id, { w: a.viewBox.w, h: a.viewBox.h });
  };
  // W3: every built-in rides its own validator — a failure is a bug in
  // the library itself and says so loudly (the suite pins all-pass).
  for (const a of ASSETS) {
    const report = validateAsset(a);
    if (!report.ok) {
      throw new Error(
        `built-in whiteboard asset "${a.id}" failed the W3 validator: ${report.findings.map((f) => f.reason).join(" · ")}`
      );
    }
    register(a, "built-in library");
  }
  for (const u of uploaded) {
    // The load-time sanitize law applies to uploads too — trusted-or-not,
    // the gate is a property of the pipeline (they were sanitized at upload
    // as well; this is defense in depth, not a second vocabulary).
    const sanitized: WhiteboardAsset = { ...u, svg: sanitizeSvg(u.svg) };
    // WB-03A — the REGISTRATION gate runs BEFORE the W3 stroke validator
    // for registered-ink uploads: the document's own laws (coordinate
    // registration, guide geometry, resource bounds) are the asset's
    // validator — the W3 stroke laws judge STROKES, and a registered-ink
    // artwork is never stroked. A refused document is a LOUD throw (the
    // no-silent-degrade law): warn-and-exclude would leave the placement
    // referencing an asset that can never render, and a silent fallback to
    // direct stroke would erase the milestone's separation guarantees.
    if (sanitized.registeredInk !== undefined) {
      const riCheck = validateRegisteredInkAsset(sanitized);
      if (!riCheck.ok) {
        throw new Error(
          `registered-ink upload "${sanitized.id}" failed registration (renderer v${WB_REGISTERED_INK_VERSION}): ` +
            riCheck.refusals.map((r) => `${r.code}: ${r.detail}`).join(" · ")
        );
      }
      register(sanitized, "registered-ink upload");
      continue;
    }
    // W3 — warn-and-exclude (the risk register's over-rejection answer):
    // an upload the validator refuses never reaches the drawable index;
    // the caller learns why through `warnings` and decides (the studio
    // surfaces, the renderer just renders what validated).
    const report = validateAsset(sanitized);
    if (!report.ok) {
      warnings.push({ assetId: u.id, reasons: report.findings.map((f) => f.reason ?? "invalid geometry") });
      continue;
    }
    register(sanitized, "upload manifest");
  }
  return {
    assets,
    extracted,
    libraryIndex: {
      assetIds: new Set(assets.keys()),
      pathIdsByAsset,
      textIdsByAsset,
      compoundIndex: WB_COMPOUND_INDEX,
      viewBoxByAsset: new Map([...assets.values()].map((a) => [a.id, a.viewBox])),
      headAnchorByAsset: new Map(
        [...assets.values()]
          .filter((a) => a.headAnchor !== undefined)
          .map((a) => [a.id, a.headAnchor as { x: number; y: number }])
      ),
    },
    warnings,
  };
}
