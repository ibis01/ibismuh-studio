// WB-03A — REGISTERED INK: the representation, registration validation and
// reveal-model primitives for the experimental registered-ink rendering
// capability (spec WB-03A §4–§6, §13).
//
// The separation the milestone mandates:
//
//   * WHAT THE VIEWER SEES   — the original artwork (asset.svg, untouched;
//     its RGB and alpha are never repainted by the engine);
//   * HOW THE HAND DRAWS     — ordered centerline GUIDE geometry (authored
//     per object, source-space coordinates);
//   * WHICH PIXELS SHOW      — the deterministic progressive REVEAL: the
//     accumulated union of disks along the guide front, intersected with
//     the object's authorized mask, applied as an alpha mask over the
//     original artwork.
//
// V(x,y,t) = A(x,y) · O(x,y) · R(x,y,t) where A is the artwork alpha, O the
// authorized object mask and R the accumulated disk-union reveal. The union
// of disks centered at P(s), radius r(s), for s ∈ [0, L(t)] is EXACTLY the
// guide path stroked at width 2·r with round caps and joins — so the
// renderer's mask strokes and the mathematical model are the same object,
// not two implementations to drift.
//
// This module is PURE: no DOM, no fs, no crypto — only the render kernel's
// path grammar and the canonical serialization. Importers: assets.ts (the
// library registration law), wb-page.ts (the compose), production-identity
// row builders, the certification module and the test battery.
//
// PRODUCTION ACTIVATION: NOT AUTHORIZED. Legacy assets never carry the
// `registeredInk` field and every code path below is additive-absent
// (absent field ⇒ byte-identical legacy behavior).

import { sha256Hex } from "../canonical";
import { countPathCommands, parsePathData, pathSegments, totalLength, type PathSegment } from "../render-kernel/svg";
import { validWhiteboardId } from "./storyboard";

// ---------- the version ----------

/** The representation + renderer version. Rides every registered-ink
 *  production-identity row (spec WB-03A §13: changing the source artwork,
 *  the guide geometry or this renderer invalidates the production hash). */
export const WB_REGISTERED_INK_VERSION = 1;

/** The explicit rendering-mode vocabulary (spec §4). CONTOUR_FILL is
 *  DECLARED but not implemented this milestone — the renderer admits
 *  DIRECT_STROKE (every legacy asset) and REGISTERED_INK (opt-in) only. */
export type WhiteboardDrawingMode = "DIRECT_STROKE" | "REGISTERED_INK" | "CONTOUR_FILL";

// ---------- the contract (spec §4, adapted to the repo) ----------

/** One authored centerline guide. `revealRadius` is the disk radius
 *  r(s) — constant per guide (a within-guide variable radius is authored
 *  by splitting guides; the certification reports the maximum). */
export interface RegisteredInkGuide {
  id: string;
  /** Guide centerline path data in SOURCE space. */
  pathData: string;
  /** Authored reveal order inside the object (lower first). */
  order: number;
  revealRadius: number;
  /** Guide ids whose reveal must complete first (validated: same object,
   *  strictly smaller order, acyclic by construction of the order rule). */
  dependencies: string[];
}

/** An authorized object mask: white shapes (source space) bounding the
 *  region the object's reveal may light up. Cross-object reveal is
 *  forbidden unless explicitly authored into the mask itself.
 *  WB-03A adaptation: each shape is a CAPSULE — the renderer strokes it
 *  at width 2·pad, so masks hug curved and diagonal ink exactly and cover
 *  scribble-fill sweeps at their own (wider) pad. `shapePads[i]` names the
 *  pad for shapes[i]; absent entries (and absent array) ride the asset's
 *  `maskPad` — one array, per-shape pads, pinned renderer/probe/cert. */
export interface RegisteredInkSourceMask {
  id: string;
  /** Capsule path data in SOURCE space (the object's own ink strokes and
   *  its scribble-fill sweeps); the union is the authorized region. */
  shapes: string[];
  /** Per-shape capsule pads (source units); absent = the asset maskPad. */
  shapePads?: number[];
}

/** One semantic object (roof, door, window, …). The spec's conceptual
 *  contract, adapted: the mask registry rides the asset (`sourceMasks`),
 *  objects reference masks by id (the spec's `sourceMaskId`). */
export interface RegisteredInkObject {
  id: string;
  sourceMaskId: string;
  guides: RegisteredInkGuide[];
  /** Essential objects must clear the strict coverage threshold (§9:
  *  ≥ 99%); certified structural objects the per-object one (≥ 95%). */
  essential: boolean;
  /** The object's authored bounds in SOURCE space (advisory — the mask is
   *  the authority; bounds feed diagnostics and the certification report). */
  bounds: { x: number; y: number; width: number; height: number };
}

/** The registered-ink document an asset MAY carry (additive-absent law:
 *  legacy assets never carry it, legacy behavior is byte-identical). */
export interface RegisteredInkAsset {
  schemaVersion: 1;
  mode: "REGISTERED_INK";
  /** The reveal domain (the B/C comparison arms, spec §11):
   *  - "object" — per-object authorized masks AND per-object reveal masks
   *    (V = A · O · R; cross-object reveal forbidden). THE goal mode.
   *  - "shared" — ONE shared reveal mask over the whole artwork (V = A · R;
   *    guides drive the reveal, object masks are authored but NOT applied).
   *    The honest intermediate arm that demonstrates what isolation adds.
   */
  isolation: "shared" | "object";
  /** THE AUTHORIZATION PAD (source units): the object-mask capsule radius.
   *  Each object's authorized mask is the round-capped stroke of width
   *  2·maskPad along the object's OWN ink — the mask hugs curved and
   *  diagonal ink exactly, every own-ink pixel sits inside (own ink is
   *  within half its stroke width of the centerline, maskPad ≥ that), and
   *  foreign ink authored at a larger centerline distance is excluded.
   *  The renderer and the certification probe rasterize THE SAME capsule
   *  geometry (one pad, two riders — pinned together). */
  maskPad: number;
  source: {
    contentHash: string;
    width: number;
    height: number;
    mediaType: string;
  };
  sourceMasks: RegisteredInkSourceMask[];
  objects: RegisteredInkObject[];
}

// ---------- the resource bounds (spec §13 — untrusted input) ----------

export const WB_REGISTERED_INK_LIMITS = {
  /** Decoded source dimension bound (each axis). */
  maxDimension: 4096,
  maxObjects: 64,
  maxGuidesPerObject: 128,
  maxGuidesTotal: 512,
  maxMasks: 64,
  maxShapesPerMask: 256,
  /** Expanded command budget across ALL guides (total guide complexity). */
  maxGuideCommandsTotal: 24000,
  /** Expanded command budget per single guide. */
  maxGuideCommandsEach: 2000,
  /** Expanded command budget across all mask shapes. */
  maxMaskCommandsTotal: 16000,
  /** Reveal radius bounds in source units (the mask-memory bound scales
   *  with radius²·length — the radius cap keeps a single mask stroke's
   *  raster inside the source's own pixel budget at 1× resolution). */
  minRevealRadius: 0.75,
  maxRevealRadiusRatio: 0.25, // × min(source w, h)
} as const;

// ---------- typed validation (fail-closed, spec §13) ----------

export interface RegisteredInkRefusal {
  /** Machine-readable code (the battery pins the vocabulary). */
  code:
    | "schema-version"
    | "mode"
    | "media-type"
    | "coordinate-registration"
    | "content-hash"
    | "dimensions"
    | "isolation"
    | "object-count"
    | "object-id"
    | "object-bounds"
    | "mask-ref"
    | "mask-shape"
    | "mask-count"
    | "guide-count"
    | "guide-id"
    | "guide-geometry"
    | "guide-radius"
    | "guide-order"
    | "guide-dependency"
    | "guide-complexity";
  /** Human-readable detail (the refusal message). */
  detail: string;
}

export type RegisteredInkValidation =
  | { ok: true; asset: RegisteredInkAsset }
  | { ok: false; refusals: RegisteredInkRefusal[] };

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isHex64(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
}

/**
 * The registration law: every ON-PATH point (moveto/lineto/curve endpoints)
 * of a guide or mask shape must sit inside the source rectangle — the
 * artwork, guides and masks share ONE coordinate system by construction
 * (spec WB-03A §4). Relative command forms are tracked through the stream
 * (the current point advances exactly as SVG defines it); curve CONTROL
 * points are not the registration surface (tangent anchors may overshoot
 * by design) — the endpoints are.
 */
function pathCoordsWithin(d: string, w: number, h: number): boolean {
  const EPS = 1e-6;
  const inRect = (x: number, y: number): boolean =>
    Number.isFinite(x) && Number.isFinite(y) && x >= -EPS && y >= -EPS && x <= w + EPS && y <= h + EPS;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const cmd of parsePathData(d)) {
    const rel = cmd.cmd === cmd.cmd.toLowerCase();
    const a = cmd.args;
    switch (cmd.cmd.toUpperCase()) {
      case "M": {
        for (let i = 0; i + 1 < a.length; i += 2) {
          cx = rel ? cx + a[i] : a[i];
          cy = rel ? cy + a[i + 1] : a[i + 1];
          if (i === 0) {
            sx = cx;
            sy = cy;
          }
          if (!inRect(cx, cy)) return false;
        }
        break;
      }
      case "L": {
        for (let i = 0; i + 1 < a.length; i += 2) {
          cx = rel ? cx + a[i] : a[i];
          cy = rel ? cy + a[i + 1] : a[i + 1];
          if (!inRect(cx, cy)) return false;
        }
        break;
      }
      case "H": {
        for (const v of a) {
          cx = rel ? cx + v : v;
          if (!inRect(cx, cy)) return false;
        }
        break;
      }
      case "V": {
        for (const v of a) {
          cy = rel ? cy + v : v;
          if (!inRect(cx, cy)) return false;
        }
        break;
      }
      // Curve endpoints: C(4,5) S(2,3) Q(2,3) T(0,1) A(5,6).
      case "C":
      case "S":
      case "Q":
      case "T":
      case "A": {
        const idx = { C: 4, S: 2, Q: 2, T: 0, A: 5 }[cmd.cmd.toUpperCase()] as number;
        cx = rel ? cx + a[idx] : a[idx];
        cy = rel ? cy + a[idx + 1] : a[idx + 1];
        if (!inRect(cx, cy)) return false;
        break;
      }
      case "Z": {
        cx = sx;
        cy = sy;
        break;
      }
      default:
        return false; // an unknown command cannot be certified registered
    }
  }
  return true;
}

/**
 * Validate an asset's registered-ink document (spec §4's representation +
 * §13's security bounds). Fail-closed: ANY refusal rejects the document —
 * the library load then refuses the asset loudly (no silent degrade to
 * direct stroke). PURE.
 */
export function validateRegisteredInkAsset(asset: {
  id: string;
  svg: string;
  viewBox: { w: number; h: number };
  registeredInk?: unknown;
}): RegisteredInkValidation {
  const refusals: RegisteredInkRefusal[] = [];
  const push = (code: RegisteredInkRefusal["code"], detail: string): void => {
    refusals.push({ code, detail });
  };
  const ri = asset.registeredInk;
  if (typeof ri !== "object" || ri === null) {
    return { ok: false, refusals: [{ code: "schema-version", detail: "registeredInk must be an object" }] };
  }
  const doc = ri as RegisteredInkAsset;

  if (doc.schemaVersion !== 1) push("schema-version", `schemaVersion must be 1, got ${String(doc.schemaVersion)}`);
  if (doc.mode !== "REGISTERED_INK") push("mode", `mode must be "REGISTERED_INK", got ${String(doc.mode)}`);
  if (doc.isolation !== "shared" && doc.isolation !== "object") {
    push("isolation", `isolation must be "shared" or "object", got ${String(doc.isolation)}`);
  }
  if (!isFiniteNumber(doc.maskPad) || doc.maskPad < 1 || doc.maskPad > 64) {
    push("isolation", `maskPad must be a finite number in [1, 64], got ${String(doc.maskPad)}`);
  }

  const src = doc.source;
  if (typeof src !== "object" || src === null) {
    push("dimensions", "source must be an object");
  } else {
    if (src.mediaType !== "image/svg+xml") {
      push("media-type", `source.mediaType must be "image/svg+xml", got ${String(src.mediaType)}`);
    }
    if (!isFiniteNumber(src.width) || !isFiniteNumber(src.height) || src.width <= 0 || src.height <= 0) {
      push("dimensions", "source.width/height must be finite positive numbers");
    } else {
      if (src.width > WB_REGISTERED_INK_LIMITS.maxDimension || src.height > WB_REGISTERED_INK_LIMITS.maxDimension) {
        push("dimensions", `source dimensions ${src.width}×${src.height} exceed the ${WB_REGISTERED_INK_LIMITS.maxDimension}px bound`);
      }
      // THE REGISTRATION LAW (spec §4): the artwork, the guides, the masks
      // and the placement transforms share ONE coordinate system — the
      // source space. The asset's viewBox IS the source rectangle; a
      // mismatch means the geometry does not register on the artwork.
      if (Math.abs(src.width - asset.viewBox.w) > 1e-6 || Math.abs(src.height - asset.viewBox.h) > 1e-6) {
        push(
          "coordinate-registration",
          `source ${src.width}×${src.height} does not register on the asset viewBox ${asset.viewBox.w}×${asset.viewBox.h}`,
        );
      }
    }
    if (!isHex64(src.contentHash)) {
      push("content-hash", "source.contentHash must be a 64-char sha256 hex string");
    } else if (src.contentHash !== sha256Hex(asset.svg)) {
      push("content-hash", "source.contentHash does not hash the asset's own artwork — the document is not registered to THIS artwork");
    }
  }

  // Masks (before objects — objects reference them).
  if (!Array.isArray(doc.sourceMasks) || doc.sourceMasks.length === 0) {
    push("mask-count", "sourceMasks must be a non-empty array");
  } else {
    if (doc.sourceMasks.length > WB_REGISTERED_INK_LIMITS.maxMasks) {
      push("mask-count", `${doc.sourceMasks.length} masks exceed the ${WB_REGISTERED_INK_LIMITS.maxMasks} bound`);
    }
    const maskIds = new Set<string>();
    let maskCommands = 0;
    for (const m of doc.sourceMasks) {
      if (typeof m?.id !== "string" || !validWhiteboardId(m.id)) {
        push("object-id", `source mask id ${JSON.stringify(String(m?.id))} violates the id charset`);
        continue;
      }
      if (maskIds.has(m.id)) push("object-id", `duplicate source mask id "${m.id}"`);
      maskIds.add(m.id);
      if (!Array.isArray(m.shapes) || m.shapes.length === 0) {
        push("mask-shape", `mask "${m.id}" carries no shapes`);
        continue;
      }
      if (m.shapePads !== undefined) {
        if (!Array.isArray(m.shapePads) || m.shapePads.length !== m.shapes.length) {
          push("mask-shape", `mask "${m.id}" shapePads must align with shapes (${m.shapes.length} entries)`);
        } else {
          for (const p of m.shapePads) {
            if (!isFiniteNumber(p) || p < 1 || p > 64) {
              push("mask-shape", `mask "${m.id}" carries a capsule pad outside [1, 64]`);
              break;
            }
          }
        }
      }
      if (m.shapes.length > WB_REGISTERED_INK_LIMITS.maxShapesPerMask) {
        push("mask-shape", `mask "${m.id}" carries ${m.shapes.length} shapes > ${WB_REGISTERED_INK_LIMITS.maxShapesPerMask}`);
      }
      for (const s of m.shapes) {
        if (typeof s !== "string" || s.length === 0 || parsePathData(s).length === 0) {
          push("mask-shape", `mask "${m.id}" carries malformed shape path data`);
          continue;
        }
        maskCommands += countPathCommands(s);
        const srcOk = src && isFiniteNumber(src.width) && isFiniteNumber(src.height);
        if (srcOk && !pathCoordsWithin(s, src.width, src.height)) {
          push("coordinate-registration", `mask "${m.id}" carries a shape outside the source rectangle`);
        }
      }
    }
    if (maskCommands > WB_REGISTERED_INK_LIMITS.maxMaskCommandsTotal) {
      push("guide-complexity", `mask shapes total ${maskCommands} expanded commands > ${WB_REGISTERED_INK_LIMITS.maxMaskCommandsTotal}`);
    }
  }
  const maskExists = (id: string): boolean =>
    Array.isArray(doc.sourceMasks) && doc.sourceMasks.some((m) => m && m.id === id);

  // Objects + guides.
  if (!Array.isArray(doc.objects) || doc.objects.length === 0) {
    push("object-count", "objects must be a non-empty array");
  } else {
    if (doc.objects.length > WB_REGISTERED_INK_LIMITS.maxObjects) {
      push("object-count", `${doc.objects.length} objects exceed the ${WB_REGISTERED_INK_LIMITS.maxObjects} bound`);
    }
    const objectIds = new Set<string>();
    const guideIds = new Set<string>();
    let guideCommands = 0;
    const src = doc.source;
    const srcOk = src && isFiniteNumber(src.width) && isFiniteNumber(src.height) && src.width > 0 && src.height > 0;
    for (const o of doc.objects) {
      if (typeof o?.id !== "string" || !validWhiteboardId(o.id)) {
        push("object-id", `object id ${JSON.stringify(String(o?.id))} violates the id charset`);
        continue;
      }
      if (objectIds.has(o.id)) push("object-id", `duplicate object id "${o.id}"`);
      objectIds.add(o.id);
      if (typeof o.sourceMaskId !== "string" || !maskExists(o.sourceMaskId)) {
        push("mask-ref", `object "${o.id}" references unknown source mask ${JSON.stringify(String(o?.sourceMaskId))}`);
      }
      if (
        !o.bounds ||
        !isFiniteNumber(o.bounds.x) ||
        !isFiniteNumber(o.bounds.y) ||
        !isFiniteNumber(o.bounds.width) ||
        !isFiniteNumber(o.bounds.height) ||
        o.bounds.width <= 0 ||
        o.bounds.height <= 0
      ) {
        push("object-bounds", `object "${o.id}" bounds must be finite positive rectangle`);
      } else if (srcOk) {
        if (o.bounds.x < -1e-6 || o.bounds.y < -1e-6 || o.bounds.x + o.bounds.width > src.width + 1e-6 || o.bounds.y + o.bounds.height > src.height + 1e-6) {
          push("object-bounds", `object "${o.id}" bounds fall outside the source rectangle`);
        }
      }
      if (!Array.isArray(o.guides) || o.guides.length === 0) {
        push("guide-count", `object "${o.id}" carries no guides — its ink would be unreachable`);
        continue;
      }
      if (o.guides.length > WB_REGISTERED_INK_LIMITS.maxGuidesPerObject) {
        push("guide-count", `object "${o.id}" carries ${o.guides.length} guides > ${WB_REGISTERED_INK_LIMITS.maxGuidesPerObject}`);
      }
      const orders = new Set<number>();
      const localGuides: RegisteredInkGuide[] = [];
      for (const g of o.guides) {
        if (typeof g?.id !== "string" || !validWhiteboardId(g.id)) {
          push("guide-id", `guide id ${JSON.stringify(String(g?.id))} violates the id charset`);
          continue;
        }
        if (guideIds.has(g.id)) push("guide-id", `duplicate guide id "${g.id}"`);
        guideIds.add(g.id);
        if (typeof g.pathData !== "string" || parsePathData(g.pathData).length === 0) {
          push("guide-geometry", `guide "${g.id}" carries malformed path data`);
          continue;
        }
        const first = parsePathData(g.pathData)[0];
        if (first.cmd !== "M" && first.cmd !== "m") {
          push("guide-geometry", `guide "${g.id}" must start with a moveto (its reveal front rides the arc-length origin)`);
        }
        const cmds = countPathCommands(g.pathData);
        guideCommands += cmds;
        if (cmds > WB_REGISTERED_INK_LIMITS.maxGuideCommandsEach) {
          push("guide-complexity", `guide "${g.id}" expands to ${cmds} commands > ${WB_REGISTERED_INK_LIMITS.maxGuideCommandsEach}`);
        }
        if (srcOk && !pathCoordsWithin(g.pathData, src.width, src.height)) {
          push("coordinate-registration", `guide "${g.id}" leaves the source rectangle`);
        }
        const rMin = WB_REGISTERED_INK_LIMITS.minRevealRadius;
        const rMax = srcOk ? Math.min(src.width, src.height) * WB_REGISTERED_INK_LIMITS.maxRevealRadiusRatio : Infinity;
        if (!isFiniteNumber(g.revealRadius) || g.revealRadius < rMin || g.revealRadius > rMax) {
          push("guide-radius", `guide "${g.id}" revealRadius ${String(g?.revealRadius)} outside [${rMin}, ${Number.isFinite(rMax) ? Number(rMax.toFixed(2)) : "∞"}]`);
        }
        if (!Number.isInteger(g.order) || (g.order as number) < 0) {
          push("guide-order", `guide "${g.id}" order must be an integer >= 0`);
        } else {
          if (orders.has(g.order)) push("guide-order", `guide "${g.id}" duplicates order ${g.order} inside object "${o.id}"`);
          orders.add(g.order);
        }
        if (!Array.isArray(g.dependencies)) push("guide-dependency", `guide "${g.id}" dependencies must be an array`);
        localGuides.push(g);
      }
      // Dependencies: same-object refs, strictly-earlier order (a
      // dependency completes first BY the order law), acyclic by the same
      // construction. Unknown/foreign/cyclic refs are authoring bugs.
      const orderByGuide = new Map(localGuides.map((g) => [g.id, g.order] as const));
      for (const g of localGuides) {
        for (const dep of Array.isArray(g.dependencies) ? g.dependencies : []) {
          if (typeof dep !== "string" || !orderByGuide.has(dep)) {
            push("guide-dependency", `guide "${g.id}" depends on "${String(dep)}" — not a guide of object "${o.id}"`);
          } else if (!((orderByGuide.get(dep) as number) < g.order)) {
            push("guide-dependency", `guide "${g.id}" depends on "${dep}" whose order (${orderByGuide.get(dep)}) is not strictly earlier than ${g.order}`);
          }
        }
      }
    }
    if (guideCommands > WB_REGISTERED_INK_LIMITS.maxGuideCommandsTotal) {
      push("guide-complexity", `guides total ${guideCommands} expanded commands > ${WB_REGISTERED_INK_LIMITS.maxGuideCommandsTotal}`);
    }
  }

  if (refusals.length > 0) return { ok: false, refusals };
  return { ok: true, asset: doc };
}

/** Read a validated registered-ink document off an asset (null = the asset
 *  is NOT registered ink — the direct-stroke lane owns it). Throws ONLY on
 *  a document that claims to be registered ink but fails validation — the
 *  no-silent-degrade law (a broken document must refuse loudly, never
 *  fall back to stroke rendering). */
export function registeredInkOf(asset: {
  id: string;
  registeredInk?: RegisteredInkAsset;
}): RegisteredInkAsset | null {
  if (!asset.registeredInk) return null;
  return asset.registeredInk;
}

/**
 * THE DRAWABLE-UNIT LAW: for a registered-ink asset the engine's drawable
 * unit is the GUIDE (the artwork is revealed, never stroked). Returns the
 * guide list as the scheduler's path rows — objects in authored array
 * order, guides in authored `order` within the object — the same order the
 * fill law schedules and the hand follows. The certification's structural
 * arms ride the same sequence.
 */
export function registeredInkDrawablePaths(asset: { id: string; registeredInk?: RegisteredInkAsset }): {
  id: string;
  d: string;
}[] {
  const ri = registeredInkOf(asset);
  if (!ri) return [];
  const rows: { id: string; d: string }[] = [];
  for (const o of ri.objects) {
    const ordered = [...o.guides].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    for (const g of ordered) rows.push({ id: g.id, d: g.pathData });
  }
  return rows;
}

/** Flatten one guide's geometry (the shared evaluation the mask strokes,
 *  the hand follow and the certification all ride — one geometry, three
 *  consumers, the lockstep law). */
export function registeredInkGuideSegments(guidePathData: string): PathSegment[] {
  return pathSegments(guidePathData);
}

/** The guide's full arc length (the reveal window's L). */
export function registeredInkGuideLength(guidePathData: string): number {
  return totalLength(registeredInkGuideSegments(guidePathData));
}

// ---------- the guide metadata (WB-03B-S — the capacity scheduler's ----------
// ---------- semantic vocabulary) ---------------------------------------------

/** The per-guide metadata the capacity-aware scheduler reads for the
 *  observability floors, the semantic anchors and the feasibility rows.
 *  Rides the geometry map (both scheduling surfaces build it through the
 *  SAME loadLibrary path — preview ≡ export by construction). */
export interface GeometryGuideMeta {
  /** The registered-ink object the guide belongs to (the semantic anchor
   *  vocabulary). Null when the guide carries no object. */
  objectId: string | null;
  /** The object's essential flag (the WB-03A certification's vocabulary) —
   *  the observability floor's subject. */
  essential: boolean;
  /** The guide's semantic dependencies (the registered doc's authored list). */
  dependencies: string[];
}

/** The guide-metadata map for ONE asset (pathId → meta), derived from the
 *  asset's registered document. Undefined when the asset carries none —
 *  the additive-absent law (plain drawing assets schedule without it).
 *  PURE. */
export function guideMetaFromAsset(asset: { registeredInk?: RegisteredInkAsset }): Map<string, GeometryGuideMeta> | undefined {
  const ri = asset.registeredInk;
  if (!ri) return undefined;
  const meta = new Map<string, GeometryGuideMeta>();
  for (const o of ri.objects) {
    for (const g of o.guides) {
      meta.set(g.id, { objectId: o.id, essential: o.essential === true, dependencies: [...g.dependencies] });
    }
  }
  return meta;
}

// ---------- the production-identity row (spec §13) ----------

/**
 * The canonical registered-ink content row: source artwork hash + FULL
 * guide geometry + mask shapes + the renderer version. Any change to the
 * artwork, the guide geometry, the masks or the renderer moves the asset
 * content digest — and with it the production hash (spec WB-03A §13).
 * Canonical: sorted keys via the identity module's canonical serializer.
 */
/** The named identity-row shape (production-identity.ts's asset rows
 *  attach this when the asset carries the document). */
export interface RegisteredInkIdentityRow {
  riVersion: number;
  isolation: "shared" | "object";
  maskPad: number;
  source: { contentHash: string; width: number; height: number; mediaType: string };
  sourceMasks: { id: string; shapes: string[]; shapePads?: number[] }[];
  objects: {
    id: string;
    sourceMaskId: string;
    essential: boolean;
    bounds: { x: number; y: number; width: number; height: number };
    guides: { id: string; pathData: string; order: number; revealRadius: number; dependencies: string[] }[];
  }[];
}

export function registeredInkIdentityRow(ri: RegisteredInkAsset): RegisteredInkIdentityRow {
  return {
    riVersion: WB_REGISTERED_INK_VERSION,
    isolation: ri.isolation,
    maskPad: ri.maskPad,
    source: {
      contentHash: ri.source.contentHash,
      width: ri.source.width,
      height: ri.source.height,
      mediaType: ri.source.mediaType,
    },
    sourceMasks: ri.sourceMasks.map((m) => ({
      id: m.id,
      shapes: [...m.shapes],
      ...(m.shapePads !== undefined ? { shapePads: [...m.shapePads] } : {}),
    })),
    objects: ri.objects.map((o) => ({
      id: o.id,
      sourceMaskId: o.sourceMaskId,
      essential: o.essential,
      bounds: { x: o.bounds.x, y: o.bounds.y, width: o.bounds.width, height: o.bounds.height },
      guides: o.guides.map((g) => ({
        id: g.id,
        pathData: g.pathData,
        order: g.order,
        revealRadius: g.revealRadius,
        dependencies: [...g.dependencies],
      })),
    })),
  };
}

/** Convenience: the drawing mode an asset renders in (the compose's
 *  branch selector — one derivation, never a re-guess). */
export function whiteboardDrawingModeOf(asset: { registeredInk?: RegisteredInkAsset }): WhiteboardDrawingMode {
  return asset.registeredInk ? "REGISTERED_INK" : "DIRECT_STROKE";
}
