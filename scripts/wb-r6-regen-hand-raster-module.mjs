#!/usr/bin/env node
// WB-SPRINT-01B-R6 WP-H — regenerate photo-hand-raster.ts with the
// sleeve-surgery raster (the R5 artificial forearm ribbon removed and
// replaced by the authored navy jacket sleeve). Keeps the module's code
// byte-identical; swaps only the DATA fields (pngBase64, pngSha256, pxW)
// and the provenance header. The nib calibration fields are untouched.
//
// Run AFTER scripts/wb-r6-hand-sleeve-surgery.py (it consumes the surgery
// output and cross-checks the receipt's pinned sha). Idempotent on an
// already-regenerated module.
import fs from "node:fs";
import { createHash } from "node:crypto";

const MODULE = "src/lib/ibismuh/whiteboard/photo-hand-raster.ts";
const PNG = process.env.R6_HAND_PNG ?? "/tmp/hand-raster-r6.png";
const RECEIPT = JSON.parse(fs.readFileSync(process.env.R6_SURGERY_RECEIPT ?? "docs/demos/wb-r6/hand-surgery.json", "utf8"));
// Cross-check: the regenerated module must embed exactly the receipt's sha.
if (!RECEIPT.pngSha256) throw new Error("surgery receipt carries no pngSha256");

const src = fs.readFileSync(MODULE, "utf8");
const png = fs.readFileSync(PNG);
const b64 = png.toString("base64");
const sha = createHash("sha256").update(png).digest("hex");

// The provenance header: everything before `export interface PhotoHandRasterSpec`
// is replaced; the rest of the module (code + spec values) is patched in place.
const codeStart = src.indexOf("export interface PhotoHandRasterSpec");
if (codeStart < 0) throw new Error("module shape drifted: no spec interface found");
let body = src.slice(codeStart);

// THE DATA: swap the embedded pngBase64 (the old ribbon-bearing raster) for
// the surgery output. The base64 rides one giant double-quoted line.
const b64Re = /(pngBase64:\s*\n?")(?:[^"\\]|\\.)*(")/;
if (!b64Re.test(body)) throw new Error("module shape drifted: pngBase64 literal not found");
body = body.replace(b64Re, `$1${b64}$2`);
// pxW 1791 → 2500 (the canvas extension). Idempotent: a regenerated
// module already carries 2500.
if (body.includes("pxW: 1791")) {
  body = body.replace("pxW: 1791", "pxW: 2500");
} else if (!body.includes("pxW: 2500")) {
  throw new Error("module shape drifted: neither pxW 1791 nor pxW 2500 found");
}
// pngSha256 → the new hash.
body = body.replace(/pngSha256: "[0-9a-f]{64}"/, `pngSha256: "${sha}"`);
if (sha !== RECEIPT.pngSha256) throw new Error(`sha drift: regenerated ${sha} vs receipt ${RECEIPT.pngSha256}`);

const header = `// photo-hand-raster.ts — WB-03B-R WP1: the PHOTOGRAPHIC hand artwork
// (style "photo"). The WB-03B delivery's traced family
// (photo-hand-art.ts — k-means posterized marching-squares contours) read
// polygonal and artificially textured; this module replaces the ART PIXELS
// for the photo style with a genuinely photographic cutout while the
// applier's tip-anchored follow math, the pose groups, the tremble and the
// screen-space scale stay byte-identical.
//
// PROVENANCE (full receipts: docs/demos/wb03b-r-acceptance-closure/ and
// docs/demos/wb-r6/):
//   - source: an ORIGINAL AI-generated studio photograph (the sandbox's
//     image-generation service, 2026-12-15; prompt recorded in the
//     provenance receipt). NOT extracted from VideoScribe/Doodly or any
//     third-party library; AI-generated imagery carries no third-party
//     rights, so the asset is commercially usable.
//   - WB-03B-R processing (scripts/wb03br-hand-stage1.py + stage2.py,
//     seeds pinned): chroma-key → component isolation → despill →
//     frame-line texture transplant → 10° CCW scribe-pose rotation about
//     the nib → screen-1:1 LANCZOS pass. The nib (the marker's ink contact
//     point) is measured, and the image element is PLACED so the nib lands
//     exactly on HAND_TIP (70,150) — the applier's transform chain is
//     untouched.
//   - WB-SPRINT-01B-R6 SURGERY (scripts/wb-r6-hand-sleeve-surgery.py,
//     measured + deterministic; receipt docs/demos/wb-r6/hand-surgery.json):
//     the R5 build EXTENDED the forearm to the canvas corner with a
//     palindrome-tiled defocused tube — an artificial ribbon the creative
//     review rejected (defects #1 "artificially elongated forearm" and #2
//     "unnatural wrist-to-arm transition"). R6 ERASES that ribbon and
//     replaces it with an AUTHORED garment sleeve: the measured piecewise
//     arm axis, a uniform fabric half-width slightly wider than the wrist
//     (never a stretched or narrowed anatomical region), deterministic
//     fabric folds + weave, a sleeve-opening shadow at the shirt cuff, and
//     a natural bottom/right edge exit for every on-canvas nib position.
//     The raster canvas widened 1791→2500 px so the sleeve always leaves
//     the frame (no floating crop). The photographic hand, skin forearm,
//     shirt cuff and the calibrated nib are UNTOUCHED.
//   - the art renders the fist at ~270 px on a 1080 frame at the calibrated
//     photo scale 1.8 — the scribe-genre size.
//
// The vector traced family (PHOTO_HAND_ART) STAYS REGISTERED — validation,
`;

fs.writeFileSync(MODULE, header + body);
console.log(JSON.stringify({ sha, pxW: 2500, bytes: png.length, b64Len: b64.length }));
