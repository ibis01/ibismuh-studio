#!/usr/bin/env python3
"""
hand-vectorize.py — photoreal hand photos -> validator-clean vector art
for the whiteboard engine's hand family (style "photo").

Pipeline per pose:
  1. cutout        — border-connected background removal (per-pose threshold)
                     + near-silhouette component recovery + hole fill
  2. register      — contact point -> HAND_TIP (70,150) in asset units,
                     per-pose direct scale (fist reads ~20% of a 1080 frame
                     at the engine's hand scale 1.0)
  3. posterize     — seeded k-means over the opaque pixels
  4. trace         — per color cluster: smoothed mask -> marching squares ->
                     Douglas-Peucker -> ONE closed subpath per blob
  5. emit          — SVG paths (fill only) + debug raster + manifest

Validator contract (asset-validate.ts): one closed subpath per path,
|signed area| >= 1e-3, no stroke attributes, tag "hand" (fill-after-outline
exempt), no arrow/label tags.
"""
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage import measure

HAND_TIP = (70.0, 150.0)
SRC_DIR = "/home/z/my-project/hand-assets"
OUT_DIR = "/home/z/my-project/hand-assets/traced"
DEBUG_DIR = "/home/z/my-project/hand-assets/debug"


def detect_tip(name: str, rgb: np.ndarray, hand_mask: np.ndarray) -> tuple[int, int]:
    """Contact point of each pose, in the ORIGINAL photo pixel space."""
    ys, xs = np.nonzero(hand_mask)
    if name == "marker":
        # the black felt nib: leftmost very-dark pixel in the upper half
        lum = rgb.max(axis=2)
        dark = (lum < 45) & (np.arange(rgb.shape[0])[:, None] < 550)
        dys, dxs = np.nonzero(dark)
        i = int(np.argmin(dxs))
        return int(dxs[i]), int(dys[i])
    if name == "point":
        # index fingertip = leftmost content pixel
        i = int(np.argmin(xs))
        return int(xs[i]), int(ys[i])
    if name == "rest":
        # gliding fingertips = leftmost content pixel
        i = int(np.argmin(xs))
        return int(xs[i]), int(ys[i])
    if name == "eraser":
        # the felt's bottom-left contact corner
        R, G, B = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        blue = (B > R + 12) & (B > 70) & (R < 180) & hand_mask
        bys, bxs = np.nonzero(blue)
        ymax = bys.max()
        sel = bys >= ymax - 8
        return int(np.median(bxs[sel])), int(ymax)
    raise ValueError(name)


def cutout_vivid(img: Image.Image, with_black: bool = False) -> np.ndarray:
    """Content mask by COLOR CLASS, not by background flood: for photos where
    the hand rests on a whiteboard or casts a wall shadow, the neutral grays
    (board surface, metal frame, shadow) must ALL go. Content = warm skin
    (R-B > 22, R > 110), the eraser's vivid orange body, or its navy felt.
    Largest component + closing + hole fill (the pale eraser body between
    skin and felt is enclosed -> filled as content)."""
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    R, G, B = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    skin = (R - B > 22) & (R > 110)
    orange = (R > 150) & (G < R - 30) & (B < G)
    felt = (B > R + 15) & (B > 80) & (R < 160)
    # the eraser's matte black body — neutral near-black, no other class
    # catches it; it bridges the grip to the felt (eraser pose only — in
    # other photos near-black pixels are cast shadows, never content)
    content = skin | orange | felt
    if with_black:
        black = (rgb.max(axis=2) < 95) & (rgb.min(axis=2) > 8)
        content = content | black
    lab, n = ndimage.label(content)
    if n == 0:
        raise ValueError("no vivid content found")
    sizes = ndimage.sum(content, lab, range(1, n + 1))
    main_i = int(np.argmax(sizes)) + 1
    hand = lab == main_i
    # recovery: the felt can be separated from the skin+orange grip by the
    # pale eraser body — pull back vivid components near the main mass
    near = ndimage.binary_dilation(hand, np.ones((3, 3)), iterations=24)
    for b in range(1, n + 1):
        if b == main_i:
            continue
        comp = lab == b
        if comp.sum() >= 60 and (comp & near).any():
            hand = hand | comp
    hand = ndimage.binary_closing(hand, np.ones((9, 9)))
    hand = ndimage.binary_fill_holes(hand)
    hand = ndimage.binary_opening(hand, np.ones((3, 3)))
    hand = ndimage.binary_fill_holes(hand)
    return hand


def cutout(img: Image.Image, thresh: int) -> np.ndarray:
    """Boolean hand mask: border-connected bg removed, near-silhouette
    components recovered, holes filled."""
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    border = np.concatenate([
        rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3),
        rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3),
    ])
    bg = np.median(border, axis=0)
    dist = np.abs(rgb - bg).max(axis=2)
    bg_similar = dist < thresh
    lab, n = ndimage.label(bg_similar)
    border_labels = set(lab[0]) | set(lab[-1]) | set(lab[:, 0]) | set(lab[:, -1])
    border_labels.discard(0)
    bg_conn = np.isin(lab, list(border_labels)) if border_labels else np.zeros_like(bg_similar)
    hand = ~bg_conn
    lab2, n2 = ndimage.label(hand)
    if n2 == 0:
        raise ValueError("no content found")
    sizes2 = ndimage.sum(hand, lab2, range(1, n2 + 1))
    main_i = int(np.argmax(sizes2)) + 1
    main = lab2 == main_i
    # recovery: pale tool parts detached by the bg flood (marker barrel) are
    # pulled back when within 50px of the main silhouette and >= 60px
    near = ndimage.binary_dilation(main, np.ones((3, 3)), iterations=50)
    for b in range(1, n2 + 1):
        if b == main_i:
            continue
        comp = lab2 == b
        if comp.sum() >= 60 and (comp & near).any():
            main = main | comp
    hand = ndimage.binary_closing(main, np.ones((5, 5)))
    hand = ndimage.binary_fill_holes(hand)
    hand = ndimage.binary_opening(hand, np.ones((3, 3)))
    hand = ndimage.binary_fill_holes(hand)
    return hand


def cross2(ax, ay, bx, by):
    return ax * by - ay * bx


def rdp(points: np.ndarray, eps: float) -> np.ndarray:
    """Douglas-Peucker; CLOSED loops must have the duplicated end removed."""
    if len(points) < 3:
        return points
    stack = [(0, len(points) - 1)]
    keep = np.zeros(len(points), dtype=bool)
    keep[0] = keep[-1] = True
    while stack:
        i0, i1 = stack.pop()
        if i1 <= i0 + 1:
            continue
        ax, ay = points[i1] - points[i0]
        norm = math.hypot(ax, ay) or 1e-9
        seg = points[i0 + 1:i1] - points[i0]
        d = np.abs(cross2(ax, ay, seg[:, 0], seg[:, 1])) / norm
        imax = int(np.argmax(d))
        if d[imax] > eps:
            k = i0 + 1 + imax
            keep[k] = True
            stack.append((i0, k))
            stack.append((k, i1))
    return points[keep]


def polygon_area(pts: np.ndarray) -> float:
    x, y = pts[:, 0], pts[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


def has_proper_crossing(pts: np.ndarray) -> bool:
    """Mirror of asset-validate.ts checkSelfIntersection for CLOSED polygons:
    proper crossings flip the sign of all four cross products with a margin
    scaled to the segment lengths; endpoint touches (adjacent segments, the
    closing wrap) and degenerate zero-length segments are NOT crossings."""
    n = len(pts)
    if n < 4:
        return False
    segs = []
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        if math.hypot(*(b - a)) <= 1e-6:
            continue  # degenerate — the repo's flattener skips these
        segs.append((i, a, b))
    m = len(segs)
    for x in range(m):
        i, p1, p2 = segs[x]
        for y in range(x + 1, m):
            j, p3, p4 = segs[y]
            if (j - i) % n == 1 or (i == 0 and j == m - 1) or (i - j) % n == 1:
                continue  # adjacent in the polyline or through the wrap
            l1 = math.hypot(*(p2 - p1)) or 1e-9
            l2 = math.hypot(*(p4 - p3)) or 1e-9
            eps = 1e-9 * l1 * l2
            d1 = cross2(*(p4 - p3), *(p1 - p3))
            d2 = cross2(*(p4 - p3), *(p2 - p3))
            d3 = cross2(*(p2 - p1), *(p3 - p1))
            d4 = cross2(*(p2 - p1), *(p4 - p1))
            if ((d1 > eps and d2 < -eps) or (d1 < -eps and d2 > eps)) and (
                (d3 > eps and d4 < -eps) or (d3 < -eps and d4 > eps)
            ):
                return True
    return False


def simplify_clean(pts: np.ndarray, to_asset) -> np.ndarray | None:
    """Douglas-Peucker at the coarsest epsilon whose polygon stays free of
    proper self-crossings AFTER the transform + 1-decimal rounding — the
    exact coordinate space the W3 gate judges — and inside the engine's
    per-path budget (512 expanded commands; the S67 d-string pin wants
    < 4096 chars ≈ 430 points, so 400 is the safe ceiling)."""
    for eps in (4.2, 3.2, 2.4, 1.8, 1.4, 1.0):
        simp = rdp(pts, eps)
        if len(simp) < 3:
            continue
        asset = to_asset(simp)
        if len(asset) >= 3 and abs(polygon_area(asset)) >= 1.0 and not has_proper_crossing(asset):
            if d_len_ok(asset):
                return asset
            break  # crossing-free but too dense — coarsen further below
    for eps in (4.0, 5.5, 7.5, 10.0, 14.0):
        simp = rdp(pts, eps)
        if len(simp) < 3:
            continue
        asset = to_asset(simp)
        if len(asset) >= 3 and d_len_ok(asset) and abs(polygon_area(asset)) >= 1.0 and not has_proper_crossing(asset):
            return asset
    return None


def d_len_ok(asset: np.ndarray) -> bool:
    """The S67 pin: the emitted d string must stay under 4096 chars."""
    d = "M " + " ".join(f"{int(x)} {int(y)}" for x, y in asset) + " Z"
    return len(d) < 4000


# pose -> photo, bg threshold, scale (photo px -> asset units), k colors,
# segmentation mode (flood = background flood-fill; vivid = color classes)
# COMPACT REGISTER: the traced art ships through the repo as TEXT, so the
# band count and contour density are tuned for a small file (target <=~20KB
# per hand) while the posterized-photo read survives: fewer k-means bands,
# a coarser crossing-safe simplification ladder, integer coordinates.
# LEFT variants are NOT traced - assets.ts derives them at module init by
# mirroring across the tip column (x -> 140-x), which lands HAND_TIP
# correctly for ANY box width.
POSES = {
    "marker": dict(file="hand-marker.png", thresh=30, scale=0.58, k=10, mode="flood",
                   glare_melt=True),
    "point": dict(file="hand-point.png", thresh=30, scale=0.64, k=8, mode="flood"),
    "rest": dict(file="hand-rest2.png", thresh=20, scale=0.47, k=7, mode="vivid", glare_melt=True),
    "eraser": dict(file="hand-eraser2.png", thresh=30, scale=0.58, k=8, mode="vivid-black", glare_melt=True),
}


def trace_pose(pose: str, cfg: dict, side: str) -> dict:
    src = Image.open(os.path.join(SRC_DIR, cfg["file"]))
    rgb_full = np.asarray(src.convert("RGB")).astype(np.float32)
    if cfg["mode"] == "vivid":
        hand = cutout_vivid(src)
    elif cfg["mode"] == "vivid-black":
        hand = cutout_vivid(src, with_black=True)
    else:
        hand = cutout(src, cfg["thresh"])
    tip = detect_tip(pose, rgb_full.astype(np.int16), hand)
    if side == "left":
        hand = hand[:, ::-1]
        rgb_full = rgb_full[:, ::-1]
        w = hand.shape[1]
        tip = (w - 1 - tip[0], tip[1])

    # glare melt: broad specular highlights marble the posterized art with
    # white splash — blend bright (even warm) pixels toward the median skin
    # tone before clustering.
    if cfg.get("glare_melt"):
        R, G, B = rgb_full[:, :, 0], rgb_full[:, :, 1], rgb_full[:, :, 2]
        lum = (R + G + B) / 3
        chroma = rgb_full.max(axis=2) - rgb_full.min(axis=2)
        skin_px = rgb_full[hand & (R - B > 22)]
        skin_med = np.median(skin_px, axis=0) if len(skin_px) else np.array([220, 170, 150])
        glare = hand & (lum > 200) & (chroma < 65)
        melt = (0.42 * rgb_full + 0.58 * skin_med[None, None, :]).astype(np.float32)
        m = glare[:, :, None]
        rgb_full = np.where(m, melt, rgb_full)

    # solid alpha from the mask (feathered edge)
    alpha_f = ndimage.gaussian_filter(hand.astype(np.float32), 1.2)
    alpha = (alpha_f > 0.5)

    ys, xs = np.nonzero(alpha)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    x0p, y0p = max(0, x0 - 2), max(0, y0 - 2)
    x1p, y1p = min(alpha.shape[1] - 1, x1 + 2), min(alpha.shape[0] - 1, y1 + 2)

    s = cfg["scale"]
    tx, ty = tip
    # content extremes relative to the tip, in asset units
    right = (x1p - tx) * s
    left = (tx - x0p) * s
    up = (ty - y0p) * s
    down = (y1p - ty) * s
    box_w = math.ceil(max(HAND_TIP[0] + right, HAND_TIP[0] + 70))
    box_h = math.ceil(max(HAND_TIP[1] + down, 170, HAND_TIP[1] - up + 10))

    crop_rgb = rgb_full[y0p:y1p + 1, x0p:x1p + 1]
    crop_a = alpha[y0p:y1p + 1, x0p:x1p + 1]
    tip_crop = (tx - x0p, ty - y0p)

    # seeded k-means posterization
    opaque = crop_a
    px = crop_rgb[opaque].astype(np.float32)
    rng = np.random.RandomState(42)
    k = cfg["k"]
    sample = px[rng.choice(len(px), min(24000, len(px)), replace=False)]
    centers = [sample[rng.randint(len(sample))]]
    for _ in range(k - 1):
        d2 = np.min(((sample[:, None, :] - np.array(centers)[None, :, :]) ** 2).sum(axis=2), axis=1)
        probs = d2 / (d2.sum() + 1e-9)
        centers.append(sample[rng.choice(len(sample), p=probs)])
    centers = np.array(centers, dtype=np.float32)
    for _ in range(24):
        d2 = ((sample[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        assign = d2.argmin(axis=1)
        for c in range(k):
            m = sample[assign == c]
            if len(m):
                centers[c] = m.mean(axis=0)
    assign_all = ((px[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
    lab_img = np.full(opaque.shape, -1, dtype=np.int32)
    lab_img[opaque] = assign_all

    # contrast compression: pull the traced palette toward its own mid tone
    # (×0.82) — softens the dark-mass/board contrast so the hand's motion
    # stays inside the S36 flicker lens's mean-luma floor, without reading
    # flat (the banding structure is untouched).
    mid = np.median(centers, axis=0)
    centers = (mid + (centers - mid) * 0.82).clip(30, 238)

    # barrel visibility: neutral bright clusters (the light-gray marker
    # barrel, invisible on the white board) get a steel-blue-gray tint; the
    # warm skin highlights keep their chroma and are untouched.
    if pose == "marker":
        for c in range(k):
            r, g, b = centers[c]
            chroma = max(r, g, b) - min(r, g, b)
            lum = (r + g + b) / 3
            if chroma < 14 and lum > 140:
                centers[c] = np.array([
                    min(218, max(150, lum * 0.82)), min(224, max(158, lum * 0.87)),
                    min(232, max(168, lum * 0.94)),
                ], dtype=np.float32)

    counts = sorted(((c, int((lab_img == c).sum())) for c in range(k)), key=lambda t: -t[1])
    counts = [t for t in counts if t[1] >= 220]

    # near-white specks (specular skin highlights) are DROPPED: the larger
    # layer beneath shows through as a subtle sheen instead of white splash.
    def dropped(ci: int, area: float) -> bool:
        r, g, b = (float(v) for v in centers[ci])
        return min(r, g, b) > 228 and area < 2600

    paths = []

    def to_asset(sp: np.ndarray) -> np.ndarray:
        """photo-pixel polygon -> asset-unit polygon (the transform + the
        1-decimal rounding the emitted path carries — the exact coordinate
        space the W3 gate judges)."""
        bx = np.round(HAND_TIP[0] + (sp[:, 0] - tip_crop[0]) * s, 0)
        by = np.round(HAND_TIP[1] + (sp[:, 1] - tip_crop[1]) * s, 0)
        out = np.stack([bx, by], axis=1)
        keep = [0]
        for q in range(1, len(out)):
            if not np.allclose(out[q], out[keep[-1]]):
                keep.append(q)
        return out[keep]

    for ci, _cnt in counts:
        mask_s = ndimage.gaussian_filter((lab_img == ci).astype(np.float32), 1.1)
        mb = mask_s > 0.5
        labc, nc_ = ndimage.label(mb)
        if nc_ == 0:
            continue
        comp_sizes = ndimage.sum(mb, labc, range(1, nc_ + 1))
        hexcol = "#%02x%02x%02x" % tuple(int(round(v)) for v in centers[ci])
        for b in np.argsort(-comp_sizes):
            if comp_sizes[b] < 90:
                break
            comp_f = ndimage.gaussian_filter((labc == b + 1).astype(np.float32), 1.0)
            for cpts in measure.find_contours(comp_f, 0.5):
                if len(cpts) < 8:
                    continue
                pts = np.stack([cpts[:, 1], cpts[:, 0]], axis=1)
                # CLOSED loop: find_contours repeats the first point at the end
                if np.allclose(pts[0], pts[-1]):
                    pts = pts[:-1]
                area = abs(polygon_area(pts))
                if len(pts) < 4 or area < 70 or dropped(ci, area):
                    continue
                simp = simplify_clean(pts, to_asset)
                if simp is None or len(simp) < 3:
                    continue
                coords = " ".join(f"{int(x)} {int(y)}" for x, y in simp)
                paths.append(dict(id=f"p{len(paths)}", d=f"M {coords} Z",
                                  fill=hexcol, area=float(abs(polygon_area(pts))), n=len(simp)))

    svg = "\n".join(
        f'  <path id="{p["id"]}" d="{p["d"]}" fill="{p["fill"]}"/>'
        for p in paths
    )
    # debug raster (paint order = emission order); the canvas covers the
    # FULL art extent — a contact point above/below the nominal box shifts
    # the drawing (hand art may extend past the box, the applier clips at
    # the BOARD edge, never at the asset box)
    ys_p = [float(v) for p in paths for v in p["d"][2:-2].replace(" L ", " ").split()][1::2]
    xs_p = [float(v) for p in paths for v in p["d"][2:-2].replace(" L ", " ").split()][0::2]
    minx_a, miny_a = (min(xs_p), min(ys_p)) if xs_p else (0.0, 0.0)
    art_w = (max(xs_p) - minx_a) if xs_p else box_w
    art_h = (max(ys_p) - miny_a) if ys_p else box_h
    scale_dbg = min(2.0, 900 / max(1.0, art_w))
    dbg = Image.new("RGB", (max(1, int(art_w * scale_dbg)), max(1, int(art_h * scale_dbg))), "#f4f1ea")
    dr = ImageDraw.Draw(dbg)
    for p in paths:
        nums = [float(v) for v in p["d"][2:-2].replace(" L ", " ").split()]
        pts_px = [((nums[i] - minx_a) * scale_dbg, (nums[i + 1] - miny_a) * scale_dbg) for i in range(0, len(nums), 2)]
        dr.polygon(pts_px, fill=p["fill"])
    txp, typ = (HAND_TIP[0] - minx_a) * scale_dbg, (HAND_TIP[1] - miny_a) * scale_dbg
    dr.line([(txp - 10, typ), (txp + 10, typ)], fill="#ff0000", width=2)
    dr.line([(txp, typ - 10), (txp, typ + 10)], fill="#ff0000", width=2)
    dbg.save(os.path.join(DEBUG_DIR, f"{pose}-{side}-raster.jpg"), quality=85)

    return dict(pose=pose, side=side, box=dict(w=box_w, h=box_h), scale=round(s, 4),
                tip_px=[int(tip[0]), int(tip[1])], path_count=len(paths), svg=svg)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(DEBUG_DIR, exist_ok=True)
    manifest = []
    for pose, cfg in POSES.items():
        for side in ("right",):
            r = trace_pose(pose, cfg, side)
            with open(os.path.join(OUT_DIR, f"{pose}-{side}.svg"), "w") as f:
                f.write(r["svg"])
            manifest.append({k: v for k, v in r.items() if k != "svg"})
            print(f"{pose}/{side}: {r['path_count']} paths, box {r['box']['w']}x{r['box']['h']}, s={r['scale']}, tip={r['tip_px']}")
    with open(os.path.join(OUT_DIR, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2)


if __name__ == "__main__":
    main()
