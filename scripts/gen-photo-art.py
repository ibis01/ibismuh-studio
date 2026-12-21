#!/usr/bin/env python3
"""Regenerate studio/src/lib/ibismuh/whiteboard/photo-hand-art.ts from the
traced right-hand SVGs (LEFT variants derive at runtime in assets.ts)."""
import json
import os

ROOT = "/home/z/my-project"
man = json.load(open(f"{ROOT}/hand-assets/traced/manifest.json"))

header = """// photo-hand-art.ts - the PHOTO-REAL hand family (style "photo", G3).
//
// Traced from original AI-generated studio photographs (scripts/hand-vectorize.py
// receipt: background isolation -> seeded k-means posterization with contrast
// compression -> marching-squares contours -> Douglas-Peucker simplification
// with a crossing-refine + winding-floor loop judged in the EMITTED integer
// coordinate space, mirroring the W3 gates (self-intersection, degenerate
// winding, the 512-command budget and the S67 d-string wall)). Fill-only
// paths, one closed subpath each, no stroke attributes - the W3 validator's
// hand contract. Every contact point (nib, fingertip, felt edge) is
// registered at HAND_TIP (70, 150) in asset units, so the page's
// tip-anchored follow math stays pose/style-blind.
//
// SIZE RECEIPT: the family is authored so the fist reads ~15% of a 1080
// frame at the scaffold's 1.5 hand scale (the WB-SPRINT-01B WP3 evidence
// point; the pre-WP3 1.8-scale read was ~18-19%) - the S36 flicker lens
// samples the frame's mean luma at 8 Hz and the full-size hand's dark
// mass swung the
// mean past the pumping floor (12) on the stamp sequence's law-bound hand
// toggles; the trim (x0.855) + palette contrast compression (x0.82) keep
// the mean-luma swing under the floor - at the smaller 1.5 scale the
// dark mass is smaller still, so the floor holds with more margin. The
// COMPACT register (integer
// coords, 6-10 k-means bands, coarse crossing-safe ladder) keeps the
// traced text small enough to ride the repo; at render size the facets
// stay sub-perceptual.
//
// LEFT VARIANTS ARE NOT TRACED: assets.ts derives hand-photo-marker-l at
// module init by mirroring the RIGHT art across the TIP COLUMN
// (x -> 2*HAND_TIP.x - x), which lands the contact point identically for
// any box width (the W7 box-center mirror presumes tip-at-center and would
// strand the anchor). The mirrored art extends left of the nominal box -
// the applier clips at the BOARD, never at the asset box.
//
// This module is DATA (pure string constants) - no logic, no imports."""

# V1 SHIPS THE SINGLE-HAND REGISTER: one traced write hand rides every pose
# (the VideoScribe default-hand pattern). The 4-pose traced family lives in
# the delivery patch (download/photo-hand-followup.patch) and rides the
# follow-up commit with the per-style pose selector.
ids = {
    ("marker", "right"): "hand-photo-marker",
}

def wrap_d(d_inner: str, pairs_per_line: int = 60) -> str:
    """Split path data across lines (legal SVG whitespace) so no emitted
    line approaches a reader's line-truncation limit."""
    toks = d_inner.split(" ")
    lines = []
    for i in range(0, len(toks), pairs_per_line * 2):
        lines.append(" ".join(toks[i:i + pairs_per_line * 2]))
    return " \n".join(lines)


parts = [header]
for (pose, side), asset_id in ids.items():
    svg = open(f"{ROOT}/hand-assets/traced/{pose}-{side}.svg").read().strip()
    box = next(m for m in man if m["pose"] == pose and m["side"] == side)["box"]
    w, h = box["w"], box["h"]
    const = asset_id.upper().replace("-", "_")
    # wrap each d attribute's coordinate stream (the d value is "M <pairs> Z")
    wrapped_lines = []
    for line in svg.split("\n"):
        if ' d="M ' in line:
            pre, rest = line.split(' d="M ', 1)
            d_inner, post = rest.split('" fill=')
            post = '" fill=' + post
            wrapped_lines.append(pre + ' d="M ' + wrap_d(d_inner) + post)
        else:
            wrapped_lines.append(line)
    svg = "\n".join(wrapped_lines)
    parts.append(
        "\nexport const " + const + " = {\n"
        "  viewBox: { w: " + str(w) + ", h: " + str(h) + " },\n"
        "  svg: `\n" + svg + "`,\n"
        "};\n"
    )

parts.append("\nexport const PHOTO_HAND_ART: Record<string, { viewBox: { w: number; h: number }; svg: string }> = {")
for (_pose, _side), asset_id in ids.items():
    parts.append('  "' + asset_id + '": ' + asset_id.upper().replace("-", "_") + ",")
parts.append("};\n")

out_path = f"{ROOT}/studio/src/lib/ibismuh/whiteboard/photo-hand-art.ts"
open(out_path, "w").write("\n".join(parts))
print("photo-hand-art.ts bytes:", os.path.getsize(out_path))
