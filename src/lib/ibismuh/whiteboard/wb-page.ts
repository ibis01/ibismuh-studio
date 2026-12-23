// S67 — the whiteboard PAGE-SIDE seam, split out of render.ts so the editor
// can import it. Everything here is PURE string/DOM-contract code — no fs,
// no child_process, no playwright — which is exactly what makes the design
// §5 law enforceable in BOTH directions:
//
//   the renderer rasterizes frameAt() through THESE helpers; the editor
//   plays back frameAt() through THE SAME helpers. What the editor shows at
//   t=12.4s is what the MP4 contains at t=12.4s — there is no second
//   implementation to drift (the determinism law's consequence for UX).
//
// render.ts consumes this module server-side (chromium page.setContent +
// page.evaluate); wb-canvas.tsx consumes it client-side (srcdoc iframe +
// contentWindow.eval). One compose, one applier, two callers.
import { HAND_TIP, type WhiteboardAsset } from "./assets";
import type { CarriedInkPlan, FrameState } from "./timing";
import { placementKey, type WhiteboardProject, type WhiteboardScene, type WhiteboardSurface } from "./storyboard";
import type { Placement } from "./svg";
import { registeredInkGuideLength, registeredInkOf, type RegisteredInkGuide } from "./registered-ink";
import { WB_SECONDARY_COLORS } from "./library-pack";
import { fnv1aHex, resolveQualityLaws, type WhiteboardQualityLaws } from "./quality-profile";

export interface ComposedScene {
  html: string;
  /** "placementKey::pathId" → browser element id (Phase B — the legacy key
   *  IS the assetId; repeated instances own separate keys and groups). */
  pathEls: Map<string, string>;
  /** "placementKey::text:textId" → browser element id. */
  textEls: Map<string, string>;
  /** Phase B — "placementKey::pathId" → the library assetId (the geometry
   *  lookups the renderer's setup pass and the editor's dash pass ride; the
   *  key itself no longer implies the asset when placements repeat). */
  pathAssetIds: Map<string, string>;
}

/** WB-P2-A — the scene-accent remap: when the scene carries an accent, the
 *  library's SECONDARY palette colors collapse into it (stroke AND fill
 *  attributes, exact-hex matches only) while the single ink stays the ink.
 *  Pure string surgery on the asset's own SVG — deterministic, seedless,
 *  and a no-op when accent is null (the additive law: no accent in the
 *  scene ⇒ byte-identical compose). A continuous board's carried ink rides
 *  the SAME remap — a carried board is ONE look (the corpus's continuous
 *  scenes are single-topic, single-accent). */
function remapAccent(svg: string, accent: string | null): string {
  if (!accent) return svg;
  let out = svg;
  for (const hex of WB_SECONDARY_COLORS) {
    const lower = hex.toLowerCase();
    for (const attr of ["stroke", "fill"] as const) {
      out = out.split(`${attr}="${hex}"`).join(`${attr}="${accent}"`);
      out = out.split(`${attr}="${lower}"`).join(`${attr}="${accent}"`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The HANDWRITING VARIANT law (spec P1 — "small deterministic variants alter
// baseline, spacing, stroke speed, and selected letterforms without reducing
// legibility"): applied at COMPOSE time to glyph-outline paths only
// (ids ending -g<i>-<ci> — the text-draw seam's contour split). The seed is
// the PLACEMENT identity — the same phrase on two placements varies
// differently (per-occurrence variation), while every render of the same
// project is byte-identical (the determinism law). The drift rides the GLYPH
// INDEX (a wave down the line — the classic handwriting tell); the jitter
// rides the hash. Both bounded inside the legibility budget: ≤ ~2 scene
// units at house text sizes — sub-2px at 1080p, far inside the hand-gate's
// 9px tip-cover radius. Off = byte-identical compose (the additive law).
// ---------------------------------------------------------------------------

/** The baseline-wave amplitude (scene units). */
export const GLYPH_VARIANT_DRIFT = 1.8;
/** The per-glyph x/y jitter bound (scene units). */
export const GLYPH_VARIANT_JITTER = 1.4;

export function applyGlyphVariants(svg: string, seed: string): string {
  return svg.replace(/<path\b([^>]*?)\sid="([^" ]*?-g\d+-\d+)"/g, (full: string, pre: string, id: string) => {
    const h = fnv1aHex(seed + "::" + id);
    const h1 = parseInt(h.slice(0, 4), 16) / 65535;
    const h2 = parseInt(h.slice(4, 8), 16) / 65535;
    const giMatch = /-g(\d+)-(\d+)$/.exec(id);
    const gi = giMatch ? Number(giMatch[1]) + Number(giMatch[2]) * 0.37 : 0;
    const drift = Math.sin(gi * 1.7 + h1 * 6.283) * GLYPH_VARIANT_DRIFT;
    const dx = Math.round((h2 - 0.5) * 2 * GLYPH_VARIANT_JITTER * 100) / 100;
    const dy = Math.round((drift + (h1 - 0.5) * GLYPH_VARIANT_JITTER) * 100) / 100;
    return `<path${pre} id="${id}" transform="translate(${dx} ${dy})"`;
  });
}

// ---------------------------------------------------------------------------
// WB-03A — the REGISTERED-INK compose branch (registered-ink.ts owns the
// representation; THIS is the renderer half of the contract).
//
// The separation, expressed as DOM:
//   * the ORIGINAL artwork renders exactly once per object view, as a
//     <use> of a defs-local group — its RGB and alpha are never repainted;
//   * the GUIDES render as WHITE STROKES inside <mask> content — a guide
//     stroked at width 2·revealRadius with round caps/joins IS the
//     mathematical disk-union R(t) (the mask and the model are one
//     object, never two implementations to drift);
//   * the OBJECT masks are <clipPath>s (geometry intersection) —
//     V(x,y,t) = A · O · R composes as clip(O) under mask(R) nesting;
//   * the reveal strokes ride the ORDINARY dash machinery (data-len,
//     stroke-dashoffset, the draws map): the scheduler schedules guides,
//     the hand follows the same segments, the lockstep law survives
//     without a second timing engine.
//
// Monotonicity: a guide's dashoffset only decreases inside its window and
// completed guides stay complete — R(t2) ⊇ R(t1) for t2 ≥ t1 (ordinary
// drawing events; erase/transition events are outside this milestone).
// No completion snap: the artwork has NO reveal path other than the masks
// — at no frame does remaining ink "expose"; ink the guides cannot reach
// stays hidden forever (the certification receipt says so honestly).
// ---------------------------------------------------------------------------

function registeredInkRevealStroke(key: string, guide: RegisteredInkGuide): { elId: string; markup: string } {
  const L = registeredInkGuideLength(guide.pathData);
  const elId = `${key}--ri-g-${guide.id}`;
  const markup =
    `<path id="${elId}" d="${guide.pathData}" fill="none" stroke="#ffffff" ` +
    `stroke-width="${guide.revealRadius * 2}" stroke-linecap="round" stroke-linejoin="round" ` +
    `stroke-dasharray="${L} ${L}" stroke-dashoffset="${L}" data-ri="1"/>`;
  return { elId, markup };
}

function renderPlacementRegisteredInk(
  assetId: string,
  key: string,
  placement: Placement,
  asset: WhiteboardAsset,
  body: string[],
  pathEls: Map<string, string>,
  pathAssetIds: Map<string, string>,
  accent: string | null
): void {
  const ri = registeredInkOf(asset);
  if (!ri) {
    // Compose-time invariant: loadLibrary validated the document before
    // registration; a missing document here is a programming error.
    throw new Error(`registered-ink compose: asset "${assetId}" carries no registered-ink document`);
  }
  const gid = `g-${key}`;
  // The artwork undergoes the SAME accent remap + id namespacing surgery
  // the generic branch runs (WB-P2-A's one remap; the page's namespace
  // law) — then it is parked in <defs> and referenced through <use>, so
  // the object-isolated stack renders N masked VIEWS of ONE artwork copy.
  const namespaced = remapAccent(asset.svg, accent)
    .replace(/id="([^"]+)"/g, (_m, id: string) => `id="${key}--${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${key}--${id})`);
  const defs: string[] = [`<g id="${key}--ri-art">${namespaced}</g>`];
  const views: string[] = [];
  // The mask region: user space + a pad ≥ the largest reveal radius (a
  // round cap's disk extends r past the guide endpoint — the region must
  // never clip a legitimate disk).
  const maxR = Math.max(...ri.objects.flatMap((o) => o.guides.map((g) => g.revealRadius)));
  const pad = Math.ceil(maxR) + 2;
  const region = `maskUnits="userSpaceOnUse" x="${-pad}" y="${-pad}" width="${ri.source.width + pad * 2}" height="${ri.source.height + pad * 2}"`;

  const registerRevealMask = (maskId: string, guides: RegisteredInkGuide[]): void => {
    const strokes = guides.map((g) => {
      const s = registeredInkRevealStroke(key, g);
      // The frame key the scheduler addresses (eventPlacementKey::guideId)
      // resolves to the MASK stroke element — the applier's dashoffset
      // drive IS the reveal. The artwork paths are deliberately NOT
      // registered: they are never scheduled, never dash-driven.
      pathEls.set(`${key}::${g.id}`, s.elId);
      pathAssetIds.set(`${key}::${g.id}`, assetId);
      return s.markup;
    }).join("");
    defs.push(`<mask id="${maskId}" ${region}>${strokes}</mask>`);
  };

  if (ri.isolation === "shared") {
    // The "shared" arm (the B variant): every guide strokes ONE reveal
    // mask over the whole artwork — V = A · R. The object masks are
    // authored (certification reports their leakage honestly) but NOT
    // applied.
    registerRevealMask(`${key}--ri-reveal`, ri.objects.flatMap((o) => [...o.guides].sort((a, b) => a.order - b.order)));
    views.push(`<g mask="url(#${key}--ri-reveal)"><use href="#${key}--ri-art"/></g>`);
  } else {
    // The "object" arm (the C variant): per object, the artwork view is
    // MASKED by the authorized object mask (a luminance capsule mask —
    // white strokes of width 2·pad along the object's own ink AND its
    // scribble-fill sweeps, each shape at its own pad: the mask hugs
    // curved and diagonal ink exactly, and the certification probe
    // rasterizes THE SAME stroked capsules, so the receipt and the render
    // agree by construction) and MASKED by that object's reveal —
    // V = A · O_i · R_i. Cross-object reveal is structurally impossible:
    // a disk of object i's reveal can only land on ink inside O_i.
    for (const o of ri.objects) {
      const mask = ri.sourceMasks.find((m) => m.id === o.sourceMaskId);
      if (!mask) {
        throw new Error(`registered-ink compose: object "${o.id}" of asset "${assetId}" references missing source mask "${o.sourceMaskId}"`);
      }
      const objMaskId = `${key}--ri-obj-${o.id}`;
      const capsuleStrokes = mask.shapes
        .map((s, i) => {
          const pad = mask.shapePads?.[i] ?? ri.maskPad;
          return `<path d="${s}" fill="none" stroke="#ffffff" stroke-width="${pad * 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
        })
        .join("");
      defs.push(`<mask id="${objMaskId}" ${region}>${capsuleStrokes}</mask>`);
      registerRevealMask(`${key}--ri-reveal-${o.id}`, [...o.guides].sort((a, b) => a.order - b.order));
      views.push(`<g mask="url(#${key}--ri-reveal-${o.id})"><use href="#${key}--ri-art" mask="url(#${objMaskId})"/></g>`);
    }
  }
  // P5 for registered ink: the reveal masks START EMPTY (dashoffset = L,
  // authored above) — the pre-setup paint shows a clean board through the
  // same fail-closed law the generic branch enforces with data-managed.
  body.push(
    `<g id="${gid}" transform="translate(${placement.x} ${placement.y}) rotate(${placement.rotateDeg}) scale(${placement.scale})">` +
      `<defs>${defs.join("")}</defs>${views.join("")}` +
      `</g>`,
  );
}

/** Render one placed asset into the page body + register its element ids
 *  (the namespacing seam shared by the scene's placements and — W6 — the
 *  carried ink). Phase B — the group id and the inner namespacing key off
 *  the PLACEMENT identity (`key`), so two placements of one asset are two
 *  distinct groups; for every legacy placement the key IS the assetId and
 *  the DOM is byte-identical. The validator pins key uniqueness per scene,
 *  so the ids stay unambiguous. */
function renderPlacement(
  assetId: string,
  key: string,
  placement: Placement,
  asset: WhiteboardAsset,
  body: string[],
  pathEls: Map<string, string>,
  textEls: Map<string, string>,
  pathAssetIds: Map<string, string>,
  accent: string | null = null,
  laws?: WhiteboardQualityLaws
): void {
  // WB-03A — the explicit-mode dispatch: an asset carrying a registered-ink
  // document renders through the registered-ink branch (the ONLY way the
  // mode activates — nothing auto-converts legacy art). Legacy assets take
  // the byte-identical direct-stroke path below.
  if (asset.registeredInk) {
    renderPlacementRegisteredInk(assetId, key, placement, asset, body, pathEls, pathAssetIds, accent);
    return;
  }
  const gid = `g-${key}`;
  // Namespace inner ids so page-level lookups stay unambiguous. The accent
  // remap rides the same surgery (WB-P2-A) — one pass, byte-stable order:
  // colors first, then the handwriting variants (the premium glyph law —
  // per-placement deterministic), then the id namespacing (ids never
  // contain hex attrs or transform strings).
  const baseSvg = laws?.glyphVariants ? applyGlyphVariants(asset.svg, key) : asset.svg;
  const namespaced = remapAccent(baseSvg, accent)
    .replace(/id="([^"]+)"/g, (_m, id: string) => `id="${key}--${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${key}--${id})`);
  // P5 — MANAGED-HIDDEN AT COMPOSE: every managed path/text ships with the
  // data-managed marker, and the compose's style rule holds managed ink at
  // opacity 0 UNTIL the frame applier drives it (the applier writes inline
  // style, which beats this stylesheet rule — the first applied frame fully
  // owns every node it manages). THE P0 THIS CLOSES: a freshly loaded page
  // paints BEFORE the setup pass runs (the browser can rasterize the DOM
  // ahead of the load event) — that transient showed the ENTIRE artwork at
  // t=0 (the "future artwork visible at t=0" defect). Now the pre-setup
  // paint shows a CLEAN BOARD, and the applier reveals ink exactly per the
  // frame plan. A path the scheduler never claims stays hidden forever —
  // fail-closed (ink the engine cannot schedule is a bug, not a reveal).
  const managed = namespaced.replace(/<(path|text)\b/g, '<$1 data-managed="1"');
  body.push(`<g id="${gid}" transform="translate(${placement.x} ${placement.y}) rotate(${placement.rotateDeg}) scale(${placement.scale})">${managed}</g>`);
  for (const m of managed.matchAll(/<path\b[^>]*id="([^"]+)"/g)) {
    const frameKey = `${key}::${m[1].split("--")[1]}`;
    pathEls.set(frameKey, m[1]);
    pathAssetIds.set(frameKey, assetId);
  }
  for (const m of managed.matchAll(/<text\b[^>]*id="([^"]+)"/g)) {
    textEls.set(`${key}::text:${m[1].split("--")[1]}`, m[1]);
  }
}

// ---------------------------------------------------------------------------
// WB-P2-B — the paper registers (the corpus's L8 surface law).
// ---------------------------------------------------------------------------

/** The paper registers: base color + dot tint per surface lane. ONE source —
 *  the compose, the unit pins and the evidence probe read this table, never
 *  a parallel copy. plain/cream reproduce the legacy two papers exactly
 *  (byte-identical values); grey-grain and crumpled add the designed
 *  texture lanes under the same dot-grid motion-purchase law. */
export const WB_SURFACE_REGISTERS: Record<WhiteboardSurface, { bg: string; dot: string }> = {
  plain: { bg: "#ffffff", dot: "#dedede" },
  cream: { bg: "#f8f5ee", dot: "#e6dfcd" },
  "grey-grain": { bg: "#efeeec", dot: "#d8d7d3" },
  crumpled: { bg: "#fafaf7", dot: "#e2e1dc" },
};

/** The grey-grain lane: a FIXED speck field (no RNG, no filters) — six
 *  specks per 18px tile in tints just under the register's paper, reading
 *  as grain, never as noise. Deterministic by construction. */
const PAPER_GRAIN_PATTERN =
  '<pattern id="paper-grain" width="18" height="18" patternUnits="userSpaceOnUse">' +
  '<circle cx="3.2" cy="4.6" r="0.9" fill="#dcdbd7"/>' +
  '<circle cx="11.4" cy="2.1" r="0.7" fill="#e4e3df"/>' +
  '<circle cx="15.8" cy="9.3" r="0.8" fill="#d8d7d3"/>' +
  '<circle cx="6.9" cy="13.7" r="0.9" fill="#e1e0dc"/>' +
  '<circle cx="13.2" cy="15.9" r="0.6" fill="#dcdbd7"/>' +
  '<circle cx="1.8" cy="11.2" r="0.5" fill="#e4e3df"/>' +
  "</pattern>";

/** The crumpled lane's facet field: a jittered 4×4 lattice over a 320px
 *  tile, two triangles per cell, four low-contrast tints. The lattice and
 *  the tint picks ride a seeded LCG (Numerical Recipes constants, the
 *  house seeded-geometry law) — PURE arithmetic, the same string every
 *  load, every process. Exported for the unit pins (one source). */
export function crumpleFacetTile(size = 320, cells = 4, jitter = 24): string {
  let s = 0x9e3779b9 >>> 0;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pts: { x: number; y: number }[][] = [];
  const step = size / cells;
  for (let gy = 0; gy <= cells; gy++) {
    const row: { x: number; y: number }[] = [];
    for (let gx = 0; gx <= cells; gx++) {
      const jx = gx === 0 || gx === cells ? 0 : Math.round((rnd() * 2 - 1) * jitter);
      const jy = gy === 0 || gy === cells ? 0 : Math.round((rnd() * 2 - 1) * jitter);
      row.push({ x: gx * step + jx, y: gy * step + jy });
    }
    pts.push(row);
  }
  const tints = ["#f2f1ed", "#fdfdfb", "#eeede9", "#fbfbf8"];
  const polys: string[] = [];
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      const a = pts[gy][gx];
      const b = pts[gy][gx + 1];
      const c = pts[gy + 1][gx + 1];
      const d = pts[gy + 1][gx];
      const t1 = tints[Math.floor(rnd() * tints.length)];
      const t2 = tints[Math.floor(rnd() * tints.length)];
      polys.push(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${d.x},${d.y}" fill="${t1}"/>`);
      polys.push(`<polygon points="${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${t2}"/>`);
    }
  }
  return polys.join("");
}

/** The module-level crumple tile — computed once per process from the
 *  fixed seed, a constant thereafter (the determinism law). */
export const PAPER_CRUMPLE_TILE = crumpleFacetTile();

export function composeScene(
  scene: WhiteboardScene,
  project: WhiteboardProject,
  assets: Map<string, WhiteboardAsset>,
  carried?: CarriedInkPlan | null
): ComposedScene {
  // The quality laws (spec step 1): resolved from the project's stamp FIRST
  // (the placements render below consume them). Absent/unknown = every law
  // off (byte-identical compose).
  const laws = resolveQualityLaws(project.qualityProfile);
  const pathEls = new Map<string, string>();
  const textEls = new Map<string, string>();
  const pathAssetIds = new Map<string, string>();
  const bodyParts: string[] = [];
  // W6 — carried ink renders FIRST (document order = z-order: the carried
  // layer sits UNDER the scene's own ink), through the same namespacing
  // and the same registration the scene's placements ride. Phase B — the
  // carried plan's keys are placement identities; the assetIds map carries
  // the library address (the legacy key IS the assetId).
  if (carried) {
    for (const [key, pl] of carried.placements) {
      const assetId = carried.assetIds.get(key) ?? key;
      const asset = assets.get(assetId);
      if (!asset) continue;
      renderPlacement(assetId, key, pl, asset, bodyParts, pathEls, textEls, pathAssetIds, scene.accent ?? null, laws);
    }
  }
  for (const pl of scene.placements) {
    const asset = assets.get(pl.assetId);
    if (!asset) continue;
    renderPlacement(pl.assetId, placementKey(pl), pl.placement, asset, bodyParts, pathEls, textEls, pathAssetIds, scene.accent ?? null, laws);
  }
  const body = bodyParts.join("\n") + "\n";
  // WB-P2-B — the paper register (the corpus's L8 surface law). When the
  // scene names a surface, the register IS the paper (base color + dot
  // tint) and wins over `background` — one paper, one writer. Absent →
  // exactly the legacy two-color logic (byte-identity for every pre-P2-B
  // doc).
  const legacyBg = scene.background === "#f8f5ee" ? "#f8f5ee" : "#ffffff";
  const register = scene.surface !== undefined ? WB_SURFACE_REGISTERS[scene.surface] : null;
  const bg = register ? register.bg : legacyBg;
  // The whiteboard surface: a subtle dot grid. Craft AND engineering —
  // a 99%-blank canvas cannot produce full-frame motion (the S64 freeze
  // receipts: scene-start frames measured mean |Δluma| 0.3–0.6 against
  // the ~1.0 freezedetect noise floor), so the camera drift alone leaves
  // thin-ink stretches reading as frozen. The texture gives the drift
  // purchase on every pixel of the frame. The tint follows the register's
  // paper (the legacy two-color logic when no surface is named).
  const dotColor = register ? register.dot : legacyBg === "#f8f5ee" ? "#e6dfcd" : "#dedede";
  // The texture lanes — deterministic SVG patterns UNDER the ink, INSIDE
  // the camera group (the drift rides the texture, and preview ≡ final
  // holds because this is the ONE compose). No filters: feTurbulence is
  // neither deterministic across Chromium builds nor cheap at the 3×
  // export canvas, so the grain is a fixed speck field and the crumple a
  // seeded low-contrast facet field — both pure arithmetic, export-safe.
  const surfaceDefs =
    scene.surface === "grey-grain"
      ? PAPER_GRAIN_PATTERN
      : scene.surface === "crumpled"
        ? `<pattern id="paper-crumple" width="320" height="320" patternUnits="userSpaceOnUse">${PAPER_CRUMPLE_TILE}</pattern>`
        : "";
  const surfaceRect =
    scene.surface === "grey-grain" || scene.surface === "crumpled"
      ? `<rect x="${-project.width}" y="${-project.height}" width="${project.width * 3}" height="${project.height * 3}" fill="url(#${scene.surface === "grey-grain" ? "paper-grain" : "paper-crumple"})"/>`
      : "";
  // The quality laws resolved ABOVE (composeScene's first statement); the
  // shadow ellipse exists in the markup ONLY when the contact-shadow law
  // is on (the additive law: legacy pages carry no shadow element at all).
  const handShadow = laws.contactShadow
    ? `<ellipse id="hand-shadow" cx="0" cy="0" rx="44" ry="15" fill="#000000" opacity="0" transform="translate(-9999 -9999)" pointer-events="none"/>`
    : "";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:${bg};overflow:hidden}
    svg{display:block}
    /* P5 — managed ink is BORN hidden: the pre-setup paint (and any frame
       the applier has not yet driven) shows a clean board. The applier's
       inline styles always win over this rule. */
    path[data-managed="1"],text[data-managed="1"]{opacity:0}
  </style></head><body>
  <svg id="board" width="${project.width}" height="${project.height}" viewBox="0 0 ${project.width} ${project.height}" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="paper-dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.7" fill="${dotColor}"/></pattern>${surfaceDefs}</defs>
    <g id="camera"><rect x="${-project.width}" y="${-project.height}" width="${project.width * 3}" height="${project.height * 3}" fill="${bg}"/>${surfaceRect}
    <rect x="${-project.width}" y="${-project.height}" width="${project.width * 3}" height="${project.height * 3}" fill="url(#paper-dots)"/>
${body}
    ${handShadow}
    <g id="hand" style="display:none"><g id="hand-inner" transform="translate(${-HAND_TIP.x} ${-HAND_TIP.y})"><g data-pose="write" id="hp-write"></g><g data-pose="draw" id="hp-draw"></g><g data-pose="point" id="hp-point"></g><g data-pose="circle" id="hp-circle"></g><g data-pose="rest" id="hp-rest"></g><g data-pose="erase" id="hp-erase"></g></g></g>
    </g>
  </svg></body></html>`;
  return { html, pathEls, textEls, pathAssetIds };
}

export function framePayload(frame: FrameState, width: number, height: number): string {
  return JSON.stringify({
    draws: [...frame.draws.entries()],
    texts: [...frame.texts.entries()],
    colors: [...frame.colors.entries()],
    placements: [...frame.placements.entries()],
    carried: frame.carried
      ? { placements: [...frame.carried.placements.entries()], exit: frame.carried.exit }
      : null,
    hand: frame.hand,
    tMs: frame.tMs,
    width,
    height,
    camera: frame.camera,
    // The premium applier flags (spec step 1): absent = the key is
    // dropped by JSON.stringify — the legacy payload is byte-identical.
    quality: frame.quality,
  });
}

export const APPLY_FRAME_FN = `(payloadJson) => {
  const p = JSON.parse(payloadJson);
  const board = document.getElementById("board");
  const camera = document.getElementById("camera");
  // Frame-plan keys are "placementKey::pathId" / "placementKey::text:textId"
  // (Phase B — the legacy key IS the assetId), but the page's element ids
  // are namespaced "placementKey--pathId" — resolve through the maps the
  // setup pass registered (window.__wbDraw / __wbText). A direct id lookup
  // on the plan key would silently miss EVERY element (the seam the S64
  // unit contracts + benchmark pixel forensics pin shut).
  const drawEl = (key) => {
    const id = window.__wbDraw && window.__wbDraw.get(key);
    return id ? document.getElementById(id) : null;
  };
  const textEl = (key) => {
    const id = window.__wbText && window.__wbText.get(key);
    return id ? document.getElementById(id) : null;
  };
  const tx = board.clientWidth / 2 - p.camera.cx * p.camera.scale;
  const ty = board.clientHeight / 2 - p.camera.cy * p.camera.scale;
  camera.setAttribute("transform", "translate(" + tx + " " + ty + ") scale(" + p.camera.scale + ")");
  // Phase B — the payload's placement keys are PLACEMENT identities (the
  // legacy key IS the assetId); the composed groups are g-<key>.
  for (const [key, pl] of p.placements) {
    const g = document.getElementById("g-" + key);
    if (g) g.setAttribute("transform", "translate(" + pl.x + " " + pl.y + ") rotate(" + pl.rotateDeg + ") scale(" + pl.scale + ")");
  }
  for (const [key, prog] of p.draws) {
    const el = drawEl(key);
    if (!el) continue;
    const L = Number(el.dataset.len || 0);
    el.setAttribute("stroke-dashoffset", String(Math.max(0, L * (1 - prog))));
    // WB-03A — the registered-ink reveal strokes: the dashoffset above IS
    // the whole reveal contract (the disk-union front). The stroke's
    // opacity must track the reveal (the setup pass pre-hides every
    // registered element), its width must stay EXACTLY 2·revealRadius
    // (the radius is a certified quantity — pen-width breathing would
    // breathe the mask), and the derived-pass classification does not
    // apply (a mask stroke is not ink).
    if (el.dataset.ri === "1") {
      el.style.opacity = prog <= 0 ? "0" : "1";
      continue;
    }
    // S139 — the derived-path law: an overdraw (-od) SHADOWS its main
    // stroke (half opacity — a second pass of the same pen, not a second
    // ink), a hatch (-h) reads as crayon body (three-quarter). Derived ids
    // end in the suffix; cache the classification on first touch.
    if (el.dataset.od === undefined) {
      el.dataset.od = /-(od|h)$/.test(el.id || "") ? (/-h$/.test(el.id) ? "h" : "od") : "";
    }
    el.style.opacity = prog <= 0 ? "0" : el.dataset.od === "h" ? "0.75" : el.dataset.od === "od" ? "0.5" : "1";
    // S139 — pen-width breathing: the ink swells mid-stroke like marker
    // pressure (0.78 + 0.22·sin(π·prog) — the mirror of timing.ts's
    // PEN_WIDTH_BREATHE, one formula two riders, pinned together). The
    // authored width is cached on first touch; scaling never compounds.
    if (el.dataset.swb === undefined) {
      const sw = el.getAttribute("stroke-width");
      el.dataset.swb = sw && Number(sw) > 0 ? sw : "";
    }
    if (el.dataset.swb) {
      // Legacy: the single breathe law (0.78 + 0.22·sin — the mirror of
      // timing.ts's PEN_WIDTH_BREATHE). Premium (p.quality.pressure, spec
      // P1): the ROLE pressure profiles — the setup pass's role registry
      // (window.__wbRole) classifies the stroke; derived -h/-od passes
      // keep their own narrower profiles. The table mirrors timing.ts's
      // PRESSURE_PROFILES (one table, two riders, pinned by the battery).
      let mult = 0.78 + 0.22 * Math.sin(Math.PI * prog);
      if (p.quality && p.quality.pressure) {
        if (el.dataset.pc === undefined) {
          el.dataset.pc = /-(od|h)$/.test(el.id || "")
            ? (/-h$/.test(el.id) ? "hatch" : "od")
            : ((window.__wbRole && window.__wbRole.get(key)) || "outline");
        }
        const T = { outline: [0.86, 0.24, 0.2], label: [0.82, 0.18, 0.06], arrow: [0.97, 0.06, 0], emphasis: [1.02, 0.26, 0.1], fill: [0.95, 0.05, 0], hatch: [0.75, 0.05, 0], od: [0.8, 0.1, 0.05] };
        const pr = T[el.dataset.pc] || T.outline;
        mult = Math.round((pr[0] + pr[1] * Math.sin(Math.PI * prog)) * (1 - pr[2] * prog * prog * prog) * 1000) / 1000;
      }
      el.setAttribute("stroke-width", String(Math.round(Number(el.dataset.swb) * mult * 100) / 100));
    }
  }
  for (const [key, prog] of p.texts) {
    const el = textEl(key);
    if (!el) continue;
    el.style.opacity = prog > 0 ? "1" : "0";
    if (prog <= 0) continue;
    const clipId = "clip-" + key.replace(/[^a-zA-Z0-9_-]/g, "_");
    // W1 baseline catch (the bug the harness was built to find): the old
    // code reused ONE variable for two different elements — the fresh
    // <rect> on the create path, but getElementById(clipId) on every
    // later frame, which returns the <clipPath> ITSELF. The width updates
    // then landed on the clipPath (a visual no-op) and the clip rect kept
    // its FIRST frame's sliver width forever: every whiteboard text after
    // its reveal's first frame was clipped to invisibility — editor
    // preview AND final MP4 alike (this function is the one-source law
    // both surfaces ride). The clip rect is now addressed THROUGH its
    // clipPath parent on every frame, so the reveal width actually grows.
    let clip = document.getElementById(clipId);
    if (!clip) {
      clip = document.createElementNS("http://www.w3.org/2000/svg", "clipPath");
      clip.id = clipId;
      clip.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "rect"));
      document.getElementById("defs-root").appendChild(clip);
      el.setAttribute("clip-path", "url(#" + clipId + ")");
    }
    const rect = clip.firstElementChild;
    if (!rect) continue;
    const bb = el.getBBox();
    rect.setAttribute("x", String(bb.x - 2));
    rect.setAttribute("y", String(bb.y - 2));
    rect.setAttribute("height", String(bb.height + 4));
    rect.setAttribute("width", String(Math.max(0, (bb.width + 4) * prog)));
  }
  for (const [key, prog] of p.colors) {
    // Explicit path key → that element; bare asset key → every path in the group.
    const targets = key.includes("::")
      ? [drawEl(key)].filter(Boolean)
      : Array.from(document.querySelectorAll("#g-" + key.replace(/[^a-zA-Z0-9_-]/g, "-") + " path"));
    for (const el of targets) {
      el.style.fillOpacity = String(prog);
      // P0 — the traced-remainder fade: stroke ink (fill="none") has no
      // fillOpacity to drive; the setup marked these elements (dataset.fade)
      // and they ride an OPACITY fade here instead. Absent marker → this
      // branch never fires (byte-identical for every non-traced asset).
      if (el.dataset.fade === "1") el.style.opacity = String(prog);
    }
  }
  // W6 — the carried-ink layer: the carry plan owns these groups'
  // transforms (placements + the pan-away offset), the fade's group
  // opacity, and the erase's dashoffset override (applied LAST — after
  // the draw loop above set them drawn — so the ink visibly retreats).
  if (p.carried) {
    const ex = p.carried.exit;
    for (const [key, pl] of p.carried.placements) {
      const g = document.getElementById("g-" + key);
      if (!g) continue;
      g.setAttribute("transform",
        "translate(" + (pl.x + ex.dx) + " " + (pl.y + ex.dy) + ") rotate(" + pl.rotateDeg + ") scale(" + pl.scale + ")");
      g.style.opacity = String(ex.opacity);
      if (ex.erase > 0) {
        const paths = g.querySelectorAll("path");
        for (const el of paths) {
          const L = Number(el.dataset.len || 0);
          if (L > 0) el.setAttribute("stroke-dashoffset", String(L * ex.erase));
        }
      }
    }
  }
  // W7 — the pose groups: write/draw show the style hand (the setup embeds
  // the project's chosen tool hand — marker/pencil/chalk, left/right — in
  // BOTH groups); point/circle the pointing sub-asset; rest the open hand.
  // The tips share HAND_TIP, so the inner translate stays constant across
  // poses; the pose's per-frame scale multiplies the project's hand scale.
  const hand = document.getElementById("hand");
  // P5 — TOTAL APPLICATION: the contact shadow is driven EVERY frame (the
  // old code touched it only inside the visible branch — a hand that hid
  // left its shadow hovering at its last opacity, a floating dark blob the
  // total-application law exists to kill).
  const shadow = document.getElementById("hand-shadow");
  // WB-SPRINT-01B-R6 WP-H — the no-hand presentation: the setup stamps
  // data-hand="none"; the applier hides the agent EVERY frame regardless of
  // the plan's hand state (a presentation choice — the follow math is
  // untouched, nothing renders).
  if (hand.dataset.hand === "none") {
    hand.style.display = "none";
    if (shadow) shadow.setAttribute("opacity", "0");
  } else if (!p.hand.visible) {
    hand.style.display = "none";
    if (shadow) shadow.setAttribute("opacity", "0");
  } else {
    hand.style.display = "";
    // G3 — the S139 rotation breathe (±5° at ~4.8 Hz) reads its scale off
    // the hand element's data-tremble attribute (the setup pass stamps it
    // per style; absent = 1 = the legacy byte-identical wob). The photoreal
    // hand rides 0.35 — a large dark mass jittering ±5° at this rate both
    // looks wrong and trips the S36 flicker lens's mean-luma floor.
    const cropped = hand.dataset.wristCrop === "true";
    const wob = cropped && p.hand.pose === "rest" ? 0
      : (Number(hand.dataset.tremble) || 1) * 5 * Math.sin(p.tMs / 210.0);
    // G15 — SCREEN-SPACE HAND SIZE: the hand lives inside the camera group
    // (the pen-tip lockstep requires it), so the camera's zoom used to
    // resize it — three audit rounds read the same asset at three apparent
    // sizes as "multiple hands / a speck / a giant fist". The scribe
    // genre's hands are composited at CONSTANT screen size (VideoScribe
    // literally does this); dividing by the camera's scale cancels the
    // zoom: on-screen size = base × pose, always. The tip anchor is the
    // group's local origin, so the tip still tracks the stroke exactly.
    const s = (Number(hand.dataset.scale || "1")) * (p.hand.scale || 1) / (p.camera.scale || 1);
    // D1 (genuine-stroke directive) — the hand RESPONDS to direction: the
    // plan's hand.angle (the active stroke's tangent + placement rotation,
    // radians) becomes a damped, clamped wrist lean on top of the aesthetic
    // base — rotate(base + clamp(angleDeg × 0.3, ±24) + wob). Full tangent
    // alignment reads robotic; zero response reads dead. THE plan-side
    // mirror lives in timing.ts (HAND_TILT_GAIN/MAX/BASE + handTiltDeg —
    // one formula, two riders, pinned together). The hand group is
    // tip-anchored (the inner translate puts HAND_TIP on the follow point),
    // so the lean pivots the wrist around the pen tip and the tip never
    // leaves the stroke.
    const tilt = Math.max(-24, Math.min(24, ((Number(p.hand.angle) || 0) * 180 / Math.PI) * 0.3));
    // D1 legacy lean vs the premium shipped tilt (spec P0): when the plan
    // ships tiltDeg (pose-family selected, curvature-aware), the applier
    // consumes it VERBATIM — the page is not a second formula. Legacy
    // keeps the damped-lean arithmetic (the D1 mirror law).
    const rot = typeof p.hand.tiltDeg === "number"
      ? p.hand.tiltDeg + wob
      // A reversing stroke keeps the same slant. Avoid a jump across +/- pi.
      : cropped ? -22 + (p.hand.pose === "rest" ? 0 : 3.84 * Math.sin(2 * (Number(p.hand.angle) || 0))) + wob
      : -32 + tilt + wob;
    hand.setAttribute("transform",
      "translate(" + p.hand.x + " " + p.hand.y + ") rotate(" + rot + ") scale(" + s + ")");
    // The premium contact shadow (spec P0): a soft, low-opacity ellipse
    // trailing the tip — a depth cue, never a lighting system. The markup
    // exists only when the compose enabled the law; the offsets ride the
    // SAME screen-space law as the hand size (divided by camera.scale).
    // P5 — the hidden branch is handled ABOVE (total application); the
    // visible branch drives the shadow's transform + opacity every frame.
    if (shadow) {
      const cs = p.camera.scale || 1;
      shadow.setAttribute("transform",
        "translate(" + (p.hand.x + 16 / cs) + " " + (p.hand.y + 26 / cs) + ") rotate(-6) scale(" + s + ")");
      shadow.setAttribute("opacity", "0.12");
    }
    const poses = hand.querySelectorAll("[data-pose]");
    for (const g of poses) {
      g.style.display = g.getAttribute("data-pose") === p.hand.pose ? "" : "none";
    }
  }
  return true;
}`;
