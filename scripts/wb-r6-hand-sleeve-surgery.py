#!/usr/bin/env python3
"""WB-SPRINT-01B-R6 WP-H — the hand asset surgery.

Removes the R5 artificial forearm ribbon (the defocused beige tube that
connected the photographic wrist to the canvas corner — creative-review
defects #1/#2) and replaces it with an AUTHORED garment sleeve:

  - the photographic hand, skin forearm and shirt cuff stay untouched;
  - the ribbon is erased;
  - a natural jacket sleeve continues the arm axis at a measured, uniform
    width (slightly wider than the wrist — fabric behavior, never a
    stretched anatomical region), with deterministic fabric folds, a
    sleeve-opening shadow at the cuff junction, and soft feathered edges;
  - the sleeve exits the raster's right edge (a naturally cropped arm that
    runs off-canvas, the scribe genre norm);

Deterministic: every coordinate is measured (wb-r6-analyze-hand-raster.py)
and pinned as a constant; the shading uses fixed offsets, no randomness.
The nib (the calibration point) is untouched — nibPx stays valid.

Input : the R5 pngBase64 embedded in photo-hand-raster.ts (the committed
        module at this checkout — the surgery reproduces from the repo
        alone; run BEFORE applying hand-engine.patch, whose raster hunks
        assume the R5 base).
Output: /tmp/hand-raster-r6.png (+ a preview PNG) and the JSON receipt at
        docs/demos/wb-r6/hand-surgery.json.
"""
import hashlib
import json
import numpy as np
from PIL import Image

SRC = "photo-hand-raster.ts (the committed R5 pngBase64)"
OUT = "/tmp/hand-raster-r6.png"
PREVIEW = "/tmp/hand-raster-r6-preview.png"
RECEIPT = "docs/demos/wb-r6/hand-surgery.json"

# ---- measured constants (from the analysis receipt) ----
CUFF_END_X = 622          # the shirt cuff's right boundary (skin side)
# The centerline is PINNED to the measured per-100px silhouette centers
# (piecewise-linear interpolation — exact at every measurement, no fit
# residual at the junction; the slope transitions are gentle so the sleeve
# reads as a gently bent arm). (t = x - CUFF_END_X, center y).
AXIS_POINTS = [
    (0, 345.0), (78, 389.0), (178, 418.0), (278, 454.0),
    (378, 496.5), (478, 546.0), (578, 604.5), (678, 672.0),
    (778, 749.0), (878, 836.5), (978, 937.5), (1078, 1051.0),
    (1178, 1146.0), (1269, 1234.0),
]
HALF_W_WRIST = 57.0       # junction half-width — covers the measured wrist
HALF_W_SLEEVE = 63.0      # authored jacket half-width — fabric, not anatomy
RAMP_X = 46.0             # x-distance over which the half-width ramps to sleeve
FEATHER_PX = 2.5
# deterministic fabric noise (pinned, no randomness): fine horizontal weave
NOISE_AMP = 5.0
# navy garment palette (matches the engine ink family #1d3557 / #457b9d)
NAVY_BASE = (46, 74, 106)
NAVY_DARK = (34, 56, 84)
NAVY_LIGHT = (66, 98, 134)
FOLD_OFFSETS = [-34, -2, 30, 52]      # perpendicular offsets of fold bands
FOLD_WIDTHS = [16, 12, 14, 10]
FOLD_STRENGTHS = [0.14, 0.10, 0.12, 0.08]  # toward NAVY_DARK
HIGHLIGHT_OFFSET = -20
HIGHLIGHT_WIDTH = 18
HIGHLIGHT_STRENGTH = 0.10

# The source: the R5 raster embedded in photo-hand-raster.ts (the module's
# committed base64 at this checkout — the surgery reproduces from the repo
# alone). Deterministic decode; the nib fields are untouched.
import base64 as _b64
import io as _io
import re as _re
import sys as _sys
MODULE = "src/lib/ibismuh/whiteboard/photo-hand-raster.ts"
_m = _re.search(r'pngBase64:\s*\n?"([^"]+)"', open(MODULE, "utf8").read())
if _m is None:
    _sys.exit("photo-hand-raster.ts carries no pngBase64 — checkout the R5 module state first")
src_png = _b64.b64decode(_m.group(1))
img = Image.open(_io.BytesIO(src_png)).convert("RGBA")
arr = np.array(img).astype(np.float64)
h, w = arr.shape[:2]

# Canvas extension: the sleeve must ALWAYS exit the frame edge for every
# on-canvas nib position. The hand renders at (pxW - nibPx.x) * localPerPx
# * handScale px to the right of the nib (localPerPx 4/7, handScale 1.5);
# width 2500 guarantees the raster's right edge lands >= 2097px right of
# the nib — off the 1920 canvas for every nib at x <= ~-177. The sleeve
# exits through the bottom/right corner like a seated artist's arm.
NEW_W = 2500
if NEW_W > w:
    ext = np.zeros((h, NEW_W, 4), dtype=np.float64)
    ext[:, :w, :] = arr
    arr = ext
    w = NEW_W

# 1. erase the ribbon: everything right of the cuff line loses its alpha,
#    except where the authored sleeve will paint.
alpha0 = arr[:, :, 3].copy()
mask_region_x = np.arange(int(CUFF_END_X), w)
arr[int(CUFF_END_X):, :, 3] = 0.0

# 2. author the sleeve: for each column, the sleeve spans a perpendicular
#    band around the measured arm axis. The half-width ramps from the
#    measured wrist half-width to the jacket half-width (fabric drape) over
#    RAMP_X, then holds — uniform to the raster edge.
def axis_center(t: float) -> float:
    """Piecewise-linear interpolated centerline at t = x - CUFF_END_X."""
    if t <= AXIS_POINTS[0][0]:
        return AXIS_POINTS[0][1]
    for (t0, y0), (t1, y1) in zip(AXIS_POINTS, AXIS_POINTS[1:]):
        if t <= t1:
            f = (t - t0) / (t1 - t0)
            return y0 + (y1 - y0) * f
    return AXIS_POINTS[-1][1]


sleeve = np.zeros((h, w), dtype=np.float64)  # 0..1 coverage
shade = np.zeros((h, w), dtype=np.float64)   # -1..1 shading factor
for x in range(int(CUFF_END_X), w):
    t = x - CUFF_END_X
    cy = axis_center(t)
    tr = min(1.0, t / RAMP_X)
    smooth = tr * tr * (3 - 2 * tr)  # smoothstep
    hw = HALF_W_WRIST + (HALF_W_SLEEVE - HALF_W_WRIST) * smooth
    y0 = int(max(0, np.floor(cy - hw)))
    y1 = int(min(h - 1, np.ceil(cy + hw)))
    for y in range(y0, y1 + 1):
        # soft edge feather inside the band
        d = abs(y - cy)
        edge = min(1.0, max(0.0, (hw - d) / FEATHER_PX))
        sleeve[y, x] = edge
        # longitudinal shading: fabric folds + a center highlight
        off = y - cy
        s = 0.0
        for fo, fw, fs in zip(FOLD_OFFSETS, FOLD_WIDTHS, FOLD_STRENGTHS):
            if abs(off - fo) < fw / 2:
                s -= fs * (1.0 - abs(off - fo) / (fw / 2))
        if abs(off - HIGHLIGHT_OFFSET) < HIGHLIGHT_WIDTH / 2:
            s += HIGHLIGHT_STRENGTH * (1.0 - abs(off - HIGHLIGHT_OFFSET) / (HIGHLIGHT_WIDTH / 2))
        shade[y, x] = s

# 3. paint the sleeve pixels (only where erased or over old ribbon remnants).
for x in range(int(CUFF_END_X), w):
    ys = np.where(sleeve[:, x] > 0)[0]
    for y in ys:
        cov = sleeve[y, x]
        s = shade[y, x]
        if s >= 0:
            c = tuple(NAVY_LIGHT[i] * s + NAVY_BASE[i] * (1 - s) for i in range(3))
        else:
            c = tuple(NAVY_DARK[i] * (-s) + NAVY_BASE[i] * (1 + s) for i in range(3))
        a = 255.0 * cov
        # deterministic fine weave: a pinned hash of the pixel coords (no
        # RNG state, identical on every run)
        n = ((x * 7349 + y * 9241) ^ 0x5bd1) & 15
        weave = (n / 15.0 - 0.5) * NOISE_AMP
        # blend over whatever was there (old ribbon remnants near the ramp)
        old_a = arr[y, x, 3]
        if old_a > 0:
            old = arr[y, x, :3]
            c = tuple(c[i] * cov + old[i] * (1 - cov) for i in range(3))
            a = max(a, old_a)
        arr[y, x, 0] = c[0] + weave
        arr[y, x, 1] = c[1] + weave
        arr[y, x, 2] = c[2] + weave
        arr[y, x, 3] = a

# 4. the sleeve-opening shadow at the cuff junction: a soft dark ellipse
#    arc where the shirt cuff enters the jacket — depth cue, one band.
for x in range(int(CUFF_END_X), int(CUFF_END_X) + 34):
    cy = axis_center(x - CUFF_END_X)
    t = (x - CUFF_END_X) / 34.0
    depth = 0.30 * (1.0 - t)
    hw = HALF_W_WRIST + (HALF_W_SLEEVE - HALF_W_WRIST) * (t * t * (3 - 2 * t))
    y0 = int(max(0, np.floor(cy - hw)))
    y1 = int(min(h - 1, np.ceil(cy + hw)))
    for y in range(y0, y1 + 1):
        if sleeve[y, x] > 0:
            arr[y, x, 0] *= (1 - depth)
            arr[y, x, 1] *= (1 - depth)
            arr[y, x, 2] *= (1 - depth)

out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
# gentle soften ONLY on the sleeve area is skipped — the authored shading is
# already smooth; a global blur would damage the photographic hand.
out.save(OUT, optimize=True)

png = open(OUT, "rb").read()
receipt = {
    "source": "photo-hand-raster.ts PHOTO_HAND_RASTER.pngBase64 (R5)",
    "surgery": "ribbon erased (x >= CUFF_END_X), authored navy jacket sleeve: "
               "piecewise-linear measured centerline, half-width "
               f"{HALF_W_WRIST}->{HALF_W_SLEEVE} over {RAMP_X}px smoothstep, folds {FOLD_OFFSETS}, opening shadow 34px, pinned weave",
    "cuffEndX": CUFF_END_X,
    "pngSha256": hashlib.sha256(png).hexdigest(),
    "pxW": w, "pxH": h,
    "nibUntouched": True,
}
open(RECEIPT, "w").write(json.dumps(receipt, indent=2))
print(json.dumps(receipt, indent=2))

prev = out.copy()
prev.thumbnail((960, 960))
prev.save(PREVIEW)
