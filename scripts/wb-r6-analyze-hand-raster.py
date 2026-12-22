#!/usr/bin/env python3
"""WB-SPRINT-01B-R6 — analyze the R5 photo-hand raster geometry.

Measures, on the embedded photographic hand PNG:
  1. the alpha silhouette's per-column vertical extent (the arm axis),
  2. the skin→ribbon junction (where the flat defocused tube begins),
  3. the arm axis angle and the width profile fist→wrist→ribbon,
so the sleeve-replacement surgery is measured, not guessed.
Prints a compact JSON report.

Run: python3 scripts/wb-r6-analyze-hand-raster.py /tmp/hand-raster.png
(the input is the DECODED R5 pngBase64 — extract it from
photo-hand-raster.ts first, e.g. with the surgery script's own reader).
"""
import json
import sys
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/hand-raster.png"

img = np.array(Image.open(SRC).convert("RGBA"))
h, w = img.shape[:2]
alpha = img[:, :, 3]

cols = []
for x in range(w):
    ys = np.where(alpha[:, x] > 32)[0]
    if len(ys) == 0:
        cols.append(None)
    else:
        cols.append((int(ys.min()), int(ys.max())))
report = {"w": w, "h": h}
report["first_col"] = next(i for i, c in enumerate(cols) if c)
report["last_col"] = w - 1 - next(i for i, c in enumerate(reversed(cols)) if c)

profile = []
for x in range(0, w, 100):
    c = cols[x]
    if c is None:
        profile.append({"x": x, "y0": None, "y1": None, "width": 0})
    else:
        profile.append({"x": x, "y0": c[0], "y1": c[1], "width": int(c[1] - c[0] + 1)})
report["profile"] = profile

dark = (img[:, :, 3] > 128) & (img[:, :, :3].sum(axis=2) < 180)
ys, xs = np.where(dark)
if len(xs):
    report["darkest_bbox"] = {
        "x0": int(xs.min()), "x1": int(xs.max()),
        "y0": int(ys.min()), "y1": int(ys.max()),
    }

luma = (0.299 * img[:, :, 0] + 0.587 * img[:, :, 1] + 0.114 * img[:, :, 2])
texture = []
for x in range(w):
    ys = np.where(alpha[:, x] > 128)[0]
    if len(ys) < 10:
        texture.append(-1.0)
        continue
    texture.append(float(np.std(luma[ys, x])))
tex_arr = np.array(texture)
roll = np.convolve(np.clip(tex_arr, 0, None), np.ones(60) / 60, mode="same")
junction = None
for x in range(600, w):
    if tex_arr[x] > 0 and roll[x] < 6.0:
        junction = x
        break
report["junction_x_low_texture"] = junction
report["texture_samples"] = [
    {"x": x, "tex": round(float(tex_arr[x]), 1)} for x in range(300, 1100, 40)
]

print(json.dumps(report, indent=1))
