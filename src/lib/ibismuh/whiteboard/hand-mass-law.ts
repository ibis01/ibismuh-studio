/** M2 candidate scale contract. Production scaffold remains 1.8.
 * The literal whole-asset gate includes wrist and forearm BEFORE cropping.
 * The old 0.84 crop factor is historical approximation only; it never proves
 * compliance. A bbox diagonal bounds the painted extent for every rotation.
 * Actual per-frame silhouette measurements in hand-occlusion.ts are decisive.
 */
import { PHOTO_HAND_ART } from "./photo-hand-art";

// ---------------------------------------------------------------------------
// The whole-asset footprint model — measured from the traced art
// ---------------------------------------------------------------------------

/** A1 — the photo hand's WHOLE-ASSET painted footprint per pose, measured
 *  from the traced paths themselves (the family is fill-only closed
 *  polygons: "M x y x y … Z" runs, so the integer coordinate pairs ARE the
 *  geometry). The battery pins the numbers so a re-traced art cannot move
 *  the law's model silently. PURE and deterministic. */
function paintedExtentOf(art: { viewBox: { w: number; h: number }; svg: string }): { w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of art.svg.matchAll(/d="([^"]+)"/g)) {
    const nums = m[1].match(/-?\d+/g);
    if (!nums) continue;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = Number(nums[i]);
      const y = Number(nums[i + 1]);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  // No parsable path (cannot happen for the traced family) — fall back to
  // the declared box so the law degrades to the box model, never to NaN.
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return { w: art.viewBox.w, h: art.viewBox.h };
  return { w: maxX - minX, h: maxY - minY };
}

export const PHOTO_HAND_PAINTED: Record<string, { w: number; h: number }> = Object.fromEntries(
  Object.entries(PHOTO_HAND_ART).map(([id, art]) => [id, paintedExtentOf(art)])
);

export const WB_HAND_WHOLE_ASSET_CAP = 0.22;
export const WB_HAND_DENSE_PLACEMENTS = 8;
export const WB_HAND_DENSE_FACTOR = 0.85;
/** Historical estimate only, retained to reproduce the old proposal. */
export const WB_HAND_VISIBLE_CROP_FACTOR = 0.84;
export function wbHandScaleForBoard(minDim: number): number {
  if (!Number.isFinite(minDim) || minDim <= 0) throw new Error("positive finite frame minimum dimension required");
  const art = PHOTO_HAND_PAINTED["hand-photo-marker"];
  return Math.floor(WB_HAND_WHOLE_ASSET_CAP * minDim / (art.h * WB_HAND_VISIBLE_CROP_FACTOR) * 100) / 100;
}
export function wbHandFullFootprintRatio(minDim: number): number {
  return (PHOTO_HAND_PAINTED["hand-photo-marker"].h * WB_HAND_SCALE_DEFAULT) / minDim;
}
export function wbHandVisibleFootprintRatio(minDim: number): number {
  return wbHandFullFootprintRatio(minDim) * WB_HAND_VISIBLE_CROP_FACTOR;
}
export function wbScaffoldHandScale(width: number, height: number, placements: number): number {
  const base = wbHandScaleForBoard(Math.min(width, height));
  return placements >= WB_HAND_DENSE_PLACEMENTS ? Math.floor(base * WB_HAND_DENSE_FACTOR * 100) / 100 : base;
}
/** Candidate only. NOT the scaffold default. */
export const WB_HAND_SCALE_DEFAULT = wbHandScaleForBoard(1080);
export const WB_HAND_GATE_INTERPRETATION = {
  status: "pending-decision",
  extent: "maximum width/height of transformed painted silhouette before viewport clipping divided by frame minimum dimension",
  visible: "reported separately from Chromium alpha masks; no constant crop factor in the gate",
  requiredScaleIfLiteral: "approximately 0.55 at the 1080p house board",
  activation: "not authorized",
} as const;
export const WB_HAND_INK_OCCLUSION_LENS = {
  id: "hand-ink-occlusion", severity: "block",
  status: "unmeasured",
  why: "paired completed-ink alpha intersection; missing or failed measurement is unmeasured; whole-asset ≤22% gate",
  calibrationPath: "p1 calibration then p1–p5 paired evidence; Appendix B human review before any default activation; --write-golden",
  acceptancePath: "p1 calibration, p1–p5 paired evidence, human review and golden law",
} as const;
