# WB-02B — rendered comparison videos (spec §16)

Produced 2026-12-15 at the branch head through the EXISTING native
Whiteboard renderer — `src/lib/ibismuh/whiteboard/render.ts`, the
production lane: real Playwright Chromium rasterization + FFmpeg encode
(web-1080p delivery profile). Nothing is mocked: the MP4s are the
renderer's own encode output, measured with ffprobe.

## Frozen conditions (the §16 delta from WB-02A)

Identical hand (marker), placements, narration text and scene order across
variants; 1920×1080 @ 24 fps; camera-free boards; and — the deliberate
delta — **explicit EQUAL durations frozen across all four renders**: 12 s
per scene (`durationMs` set per scene, overriding the derived clock),
24.00 s / 576 frames per video. The WB-02A comparison used derived
per-variant durations (13.5–19.1 s); §16's primary comparison requires
duration control, so WB-02B freezes the clock and lets the CONTENT show
the difference (how much drawing fits the same 24 s with which pipeline).

## What each video is

Four renders of the SAME two-scene project (architecture house, then
engineering circuit). The ONLY difference is the extracted stroke
geometry each variant's pipeline feeds the renderer:

| Variant | Pipeline | Paths drawn (house / circuit) |
|---|---|---|
| A | existing production extraction (legacy skeletonize + followCenterlines + DP ε=1.2) | 58 / 56 |
| B | canonical Zhang–Suen thinning + existing extraction | 48 / 57 |
| C | canonical thinning + junction-aware graph extraction | 11 / 12 |
| D | junction-aware extraction + protected-anchor refinement | 8 / 11 |

**Geometry gate (before any pixel is rendered):** the generator derives
each variant's geometry from the fixture corpus with EXACTLY the
benchmark's laws, then parses every path back against the
`overlays/<fixture>-variant-<V>-extracted-paths.svg` the benchmark writes
(M/L/Q exact — including the D-variant quadratic controls — with the
documented scale law inverted) and refuses to render on any mismatch. The
videos draw exactly the geometry the committed evidence pins.

## Measured outputs (digests pinned in artifacts-ledger.json)

| Artifact | Bytes | Duration | Frames | SHA-256 (first 16) |
|---|---|---|---|---|
| videos/variant-A.mp4 | 5,675,425 | 24.00 s | 576 | `c4963025715f4690` |
| videos/variant-B.mp4 | 5,659,060 | 24.00 s | 576 | `51a5279eef032c3d` |
| videos/variant-C.mp4 | 5,562,311 | 24.00 s | 576 | `c7939402c7ab50d0` |
| videos/variant-D.mp4 | 5,570,331 | 24.00 s | 576 | `a8f2b916ee231611` |
| videos/contact-sheet-{A,B,C,D}.png | — | 8 cells each | — | ledger-pinned |
| videos/contact-sheet-all-variants.png | — | 16 cells | — | ledger-pinned |

Codec h264 (the renderer's own encode), 1920×1080, ffprobe r_frame_rate
24/1. All four durations are exactly 24.00 s — the frozen equal-duration
law holding across every variant.

**Availability note (channel-limited replay, the PR #104/#109 ledger
precedent):** the MP4/PNG bytes are session-local rather than committed;
every digest is pinned in `artifacts-ledger.json`. Reviewers verify via
the reproduction below.

## Reproduction (from any clone of this branch)

```bash
git clone https://github.com/ibis01/ibismuh-studio.git
cd ibismuh-studio
git checkout feat/whiteboard-wb02b-graph-extraction-rebased
npm ci
npx playwright install chromium   # the r1259 build Playwright 1.66 pins

# regenerate the overlays first (the geometry gate reads them)
node --import tsx scripts/wb02b-benchmark.mts

# the four rendered comparison videos + render-summary.json
node --import tsx scripts/wb02b-render-videos.mts

# contact sheets (deterministic ffmpeg tiling, labels burned in)
node --import tsx scripts/contact-sheet.mts validation/wb02b-videos/variant-A/final.mp4 --out validation/wb02b-videos/contact-sheet-A.png --per-video 8 --cols 4
# …and B, C, D; the combined sheet takes all four MP4s with --per-video 4

# the mathematical gates
npm run test:whiteboard-wb02b-graph-extraction    # 25/25
npm run test:whiteboard-wb02a-thinning            # 36/36 (incl. 1,024/1,024)
npm run test:whiteboard-trace                     # 31/31 production battery
```
