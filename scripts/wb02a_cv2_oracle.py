#!/usr/bin/env python3
"""WB-02A offline OpenCV oracle (DEVELOPMENT ONLY — never a production path).

Differential-verification oracle per the WB-02A specification §12: runs the
PINNED OpenCV Contrib ximgproc.thinning on raw binary inputs and emits
digests for byte-exact comparison against the canonical TypeScript module.

Protocol (must match the TypeScript orchestrator):
  - inputs are RAW w*h bytes, foreground 255 / background 0;
  - BOTH sides use the identical one-pixel zero-border padding — the caller
    pre-pads; this script never pads;
  - the oracle result is normalized back to 0/255 and reported by SHA-256 +
    foreground-pixel count; the TypeScript side strips the pad before
    comparing (spec §8.2, §12).

Oracle version PIN: OpenCV 5.1.0 (the same version the M1-C audit's
cv2-arbitration receipt pins). A different version must not silently pass —
the script refuses.

Usage:
  python3 scripts/wb02a_cv2_oracle.py --job job.json --outdir <dir>
job.json: {"inputs": [{"name": str, "file": str, "w": int, "h": int}],
           "algorithms": ["zhang-suen", "guo-hall"]}
Output (stdout): JSON {"cv2Version", "numpyVersion", "results": {name:
  {algo: {"sha256", "foregroundPixels", "file"}}}}
"""

import argparse
import hashlib
import json
import sys

import numpy as np
import cv2
import cv2.ximgproc  # noqa: F401 — the contrib module registers thinning()

PIN = "5.1.0"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", required=True)
    parser.add_argument("--outdir", required=True)
    args = parser.parse_args()

    version = cv2.__version__
    if not version.startswith(PIN):
        print(
            json.dumps({
                "error": f"opencv version {version} does not match the pinned {PIN}.x — refusing to certify",
            })
        )
        return 2

    with open(args.job, "r", encoding="utf-8") as fh:
        job = json.load(fh)

    types = {
        "zhang-suen": cv2.ximgproc.THINNING_ZHANGSUEN,
        "guo-hall": cv2.ximgproc.THINNING_GUOHALL,
    }
    algorithms = job.get("algorithms", ["zhang-suen"])
    for algo in algorithms:
        if algo not in types:
            print(json.dumps({"error": f"unknown algorithm {algo}"}))
            return 2

    results = {}
    for entry in job["inputs"]:
        w = int(entry["w"])
        h = int(entry["h"])
        with open(entry["file"], "rb") as fh:
            raw = np.frombuffer(fh.read(), dtype=np.uint8)
        if raw.size != w * h:
            print(json.dumps({"error": f"input {entry['name']} size {raw.size} != {w}*{h}"}))
            return 2
        img = raw.reshape(h, w).copy()
        # the oracle contract: any nonzero becomes foreground (OpenCV's own
        # thinning() divides by 255; we enforce strict 0/255 input upstream)
        per_algo = {}
        for algo in algorithms:
            skel = cv2.ximgproc.thinning(img, thinningType=types[algo])
            arr = np.where(skel > 0, 255, 0).astype(np.uint8)
            out = arr.ravel().tobytes()
            digest = hashlib.sha256(out).hexdigest()
            fname = f"{entry['name']}__{algo}.bin"
            with open(f"{args.outdir}/{fname}", "wb") as fh:
                fh.write(out)
            per_algo[algo] = {
                "sha256": digest,
                "foregroundPixels": int((arr > 0).sum()),
                "file": fname,
            }
        results[entry["name"]] = per_algo

    print(json.dumps({
        "cv2Version": version,
        "numpyVersion": np.__version__,
        "pinned": PIN,
        "results": results,
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
