// Unlimited-SVG reconstruction lane — INPUT PREPROCESSING (master prompt
// §6 preprocess.ts). Deterministic, sharp-based, mirroring the published
// upstream policy (reconnaissance doc §6):
//
//   1. transparent pixels composited onto white  (the upstream flatten_alpha
//      law — alpha over black turns transparent regions black)
//   2. the long edge resized to 2048, aspect preserved, upscale allowed
//      (PIL ImageOps.pad semantics: small images are SCALED UP, not letterboxed)
//   3. centered on a 2048×2048 padded canvas (gray — RECONSTRUCTION_PREPROCESS.padBackground)
//
// Determinism law: same input bytes + same sharp version ⇒ same output
// bytes (the battery pins byte-equality on double-run). Kernel, quality and
// compression are all fixed — nothing environmental leaks in.
import sharp from "sharp";
import { RECONSTRUCTION_PREPROCESS } from "./contract";

export interface PreprocessResult {
  /** The padded 2048×2048 PNG bytes the provider receives. */
  png: Buffer;
  /** The post-resize, pre-pad content dimensions (recorded on the receipt —
   *  §5.2 "input dimensions after preprocessing"). */
  contentWidth: number;
  contentHeight: number;
  paddedSize: number;
  alphaPolicy: "composited-white";
}

/** Harden sharp against decompression-bomb style inputs: the pixel ceiling
 *  matches the raster dimension wall's spirit (WB_RASTER_DIMENSION_MAX =
 *  4096 is enforced upstream of this call by the route's sniff; this is
 *  sharp's own working-space guard). */
const WORKING_PIXELS_CAP = 4096 * 4096;

export async function preprocessForReconstruction(input: { image: Buffer; mime: string }): Promise<PreprocessResult> {
  const { longEdge, padBackground } = RECONSTRUCTION_PREPROCESS;
  const meta = await sharp(input.image, { limitInputPixels: WORKING_PIXELS_CAP }).metadata();
  const srcW = meta.width ?? 0;
  const srcH = meta.height ?? 0;
  if (srcW <= 0 || srcH <= 0) throw new Error("the reference image carries no usable dimensions");

  // 1 — alpha onto white (BEFORE resize: compositing after scaling would
  // blend edge pixels with the pad color and halo the art).
  const flattened = sharp(input.image, { limitInputPixels: WORKING_PIXELS_CAP })
    .flatten({ background: { r: 255, g: 255, b: 255 } });

  // 2 — long edge → 2048, aspect preserved (exact integer target dims; the
  // last pixel is NOT delegated to sharp's cover/contain math — explicit
  // dims keep the arithmetic legible and the output deterministic).
  const scale = longEdge / Math.max(srcW, srcH);
  const contentW = Math.max(1, Math.round(srcW * scale));
  const contentH = Math.max(1, Math.round(srcH * scale));

  // 3 — center on the padded canvas (extend with the gray policy color).
  const padX = Math.round((longEdge - contentW) / 2);
  const padY = Math.round((longEdge - contentH) / 2);
  const png = await flattened
    .resize(contentW, contentH, { kernel: "lanczos3", fit: "fill" })
    .extend({
      top: padY,
      bottom: longEdge - contentH - padY,
      left: padX,
      right: longEdge - contentW - padX,
      background: padBackground,
    })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return { png, contentWidth: contentW, contentHeight: contentH, paddedSize: longEdge, alphaPolicy: "composited-white" };
}
