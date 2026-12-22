#!/usr/bin/env python3
"""M1-C bridge: run scikit-image skeletonization on exported masks.

Reads a JSON manifest of masks, runs two independent third-party
implementations, writes back skeleton masks.

  stdin : {"masks":[{"name":..., "w":..., "h":..., "rows":["010...", ...]}]}
  stdout: {"results":[{"name":..., "impl":"skimage-skeletonize", "w":..., "h":..., "rows":[...]}]}

skimage.morphology.skeletonize (2D) is a Zhang-Suen-family parallel
thinning implemented in Cython; skimage.morphology.thin is Zhang's other
method (Zhang-Wang in skimage's docs). Both are independent of this repo's
production code and of the m1c-zs reference implementation.
"""
import json
import sys

import numpy as np
from skimage.morphology import skeletonize, thin


def to_array(mask):
    h = len(mask["rows"])
    w = mask["w"]
    a = np.zeros((h, w), dtype=np.uint8)
    for y, row in enumerate(mask["rows"]):
        for x, ch in enumerate(row):
            a[y, x] = 1 if ch == "1" else 0
    return a


def to_rows(a):
    return ["".join("1" if v else "0" for v in row) for row in a]


def main():
    payload = json.load(sys.stdin)
    results = []
    for m in payload["masks"]:
        a = to_array(m)
        for impl, fn in (("skimage-skeletonize", skeletonize), ("skimage-thin", thin)):
            try:
                out = fn(a.astype(bool)).astype(np.uint8)
                results.append(
                    {"name": m["name"], "impl": impl, "w": m["w"], "h": m["h"], "rows": to_rows(out)}
                )
            except Exception as e:  # noqa: BLE001 - record, don't crash the bridge
                results.append({"name": m["name"], "impl": impl, "error": str(e)})
    json.dump({"results": results}, sys.stdout)


if __name__ == "__main__":
    main()
