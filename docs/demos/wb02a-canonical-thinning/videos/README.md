# WB-02A — rendered comparison videos (spec §19.2)

Produced 2026-12-15 (WB-02A-CLOSE) at the branch head through the EXISTING
native Whiteboard renderer — `src/lib/ibismuh/whiteboard/render.ts`, the
production lane: real Playwright Chromium rasterization + FFmpeg encode
(web-1080p delivery profile, 1920×1080 @ 24 fps). Nothing here is a mock:
the MP4s are the renderer's own encode output, measured with ffprobe, and
the full four-variant render re-ran BYTE-IDENTICALLY as a determinism
receipt.

## What each video is

Four renders of the SAME two-scene project — the architecture house, then
the engineering circuit (the two §19.2 benchmark illustrations) — with
identical hand (marker), placements, narration and scene order. The ONLY
difference between the variants is the traced stroke geometry each
variant's thinning algorithm feeds the pipeline (mask → skeleton →
`followCenterlines` → DP simplify ε=1.2 — the SAME pipeline the §19.3
overlays used):

| Variant | Thinning | Strokes drawn (house / circuit) |
|---|---|---|
| A | legacy (`trace.ts` Stage 3, battery-pinned port) | 58 / 56 |
| B | canonical Zhang–Suen | 48 / 57 |
| C | canonical Guo–Hall | 33 / 26 |
| D | §11 validated candidate selection → Zhang–Suen | 48 / 57 |

**Geometry gate (before any pixel is rendered):** the generator verifies
the ledger-pinned SHA-256 of all 18 `variant-overlays/*` files, then parses
every variant's strokes back against
`variant-overlays/<fixture>-variant-<V>-drawable-paths.svg` and refuses to
render on any mismatch. The videos draw exactly the geometry the committed
evidence pins.

## Measured outputs (execution-time SHA-256; re-render byte-identical)

| Artifact | Bytes | Duration | Frames | SHA-256 |
|---|---|---|---|---|
| videos/variant-A.mp4 (legacy) | 4,431,009 | 19.13 s | 459 | `c9c8c8b7d2d6da9c99982880189de0f5b7eddd77318742c78e959e21973a75d0` |
| videos/variant-B.mp4 (canonical Zhang–Suen) | 4,053,158 | 17.79 s | 427 | `696a7afedbf3ccf952e563ecdad9a877a6b1efb30ab284a97bd3c780ccbcc1ec` |
| videos/variant-C.mp4 (canonical Guo–Hall) | 3,113,348 | 13.46 s | 323 | `0c422e6713042dd19f5efc956c65d0ec2e2342c17b1f68fe2dd78d7f4bd477cc` |
| videos/variant-D.mp4 (§11 selection → ZS) | 4,098,452 | 17.79 s | 427 | `8c87a752142e1661216c6d76dc881a093afeae55ac2d8d31b491dace2e84d7e8` |
| videos/contact-sheet-A.png | 109,180 | — | 8 cells | `6fcec8ae21989efd7944cf2fe930171704e65891b02ee24775f92463a6157dc7` |
| videos/contact-sheet-B.png | 107,086 | — | 8 cells | `3c8949126c7dfe7ebc7bc75935ab89daf4c251d063ff21efcfc06d98f838ed30` |
| videos/contact-sheet-C.png | 109,318 | — | 8 cells | `56527a685f46a22fc2bec46e07960ebd767bc891c5e17e86758cd1cdf9dc96b5` |
| videos/contact-sheet-D.png | 108,729 | — | 8 cells | `85981087a31d1bb99bef068bf7718224fa270fd7b9ab8f002fac9ff8fe631999` |
| videos/contact-sheet-all-variants.png | 218,837 | — | 16 cells | `4e0d66c30cc3a37db1d94decbf41b00fa5c2ee644dbafc41316351df5c5cbd6b` |
| videos/render-summary.json | — | — | — | `0be9bb3f543792abf87ac456e5dd8f7fbdf1740182eadd38145c33a0b7644a0f` |
| videos/stage-analysis.json | — | — | — | `5703d0b45382acc1cae5290ac41d5c68880a5c21dede3e573957216b912ee4dd` |
| videos/rendering-log.txt | — | — | — | `09367915afcf312a76a2fa5be4ca59513546be81dbc468e84ef5aa3a54f4a872` |

Codec h264 (the renderer's own encode), 1920×1080, ffprobe r_frame_rate
24/1. Durations track the variant semantics exactly: legacy carries the
thickest ink → the longest derived clock; Guo–Hall's junction consolidation
→ the shortest; B and D share an algorithm → identical clocks.

**Availability note (channel-limited replay, the PR #104 ledger precedent):**
the MP4/PNG bytes are session-local rather than committed; every digest is
pinned in `artifacts-ledger.json` and the regeneration below was verified
BYTE-IDENTICAL on the execution toolchain (Node v24.23.0, Playwright 1.66.0
→ Chromium r1259 / Chrome Headless Shell 160.0.8195.19, ffmpeg
7.1.5-0+deb13u1, 2 vCPU / 4 GB sandbox). Reviewers on a different toolchain
verify via durations, frame counts and the contact sheets.

## Reproduction (from any clone of this branch)

```bash
git clone https://github.com/ibis01/ibismuh-studio.git
cd ibismuh-studio
git checkout feat/whiteboard-wb02a-canonical-thinning
npm ci
npx playwright install chromium   # the r1259 build Playwright 1.66 pins — THE former blocker, see below

# the four rendered comparison videos + render-summary.json
node --import tsx scripts/wb02a-render-videos.mts

# the per-stage structural attribution → stage-analysis.json
node --import tsx scripts/wb02a-stage-analysis.mts

# contact sheets (deterministic ffmpeg tiling, labels burned in)
node --import tsx scripts/contact-sheet.mts validation/wb02a-videos/variant-A/final.mp4 --out validation/wb02a-videos/contact-sheet-A.png --per-video 8 --cols 4
# …and B, C, D; the combined sheet takes all four MP4s with --per-video 4

# the mathematical gates (unchanged from reproduction.md)
node --import tsx scripts/test-whiteboard-wb02a-thinning.mts   # 36/36, incl. 1,024/1,024 scalar-vs-LUT
npm run test:whiteboard-trace                                  # 31/31 production battery
pip install "opencv-contrib-python-headless==5.1.0.*" numpy
node --import tsx scripts/wb02a-oracle-diff.mts                # 512/512 + 94/94 byte-equal
node --import tsx scripts/wb02a-benchmark.mts                  # overlays + manifests regenerate
```

## The previous blocker, diagnosed and closed

The original WB-02A session could not execute the renderer. Root cause at
closure: the environment had Playwright browser-cache entries for an
unrelated Chromium revision (r1200) but NOT the revision Playwright 1.66.0
resolves (r1259) — the render kernel's typed preflight classifies exactly
this as `executable-missing` with the install remediation. Remedy:
`npx playwright install chromium` — a runtime install, no repository
change. Chromium then launches under the kernel's container-safe arg set
(`--no-sandbox`, /dev/shm segments on tmpfs) and the full render lane
executes. No renderer substitution, no CI workflow change, no Agent A file
touched.

## Per-stage structural attribution (stage-analysis.json)

| Fixture | Variant | Topology through thinning | Lost at thinning | Lost at extraction/refinement |
|---|---|---|---|---|
| house | A / B / C | PRESERVED (3 comps / 5 holes) | none | none / `wall-right@0.92` / `wall-right@0.92` |
| circuit | A / B / C | PRESERVED (5 comps / 0 holes) | none | `wire-right@0.94`,`resistor-drop@0.88` / none / `wire-left@0.93`,`ground-drop@0.91` |

Reading: thinning loses nothing on either benchmark for any variant. The
extraction/refinement trims are small arm-extent effects consistent with
DP ε=1.2 endpoint simplification DOWNSTREAM of thinning — a WB-02B concern
per the milestone boundary, not a WB-02A defect. The antialiased-diagonal
class remains upstream in binarization (comparison.md §6).

## CI registration proposal (needs the registration owner's authorization)

The battery is deliberately unregistered (shared registration files
untouched). The minimal change, recorded for the operator:

1. `package.json` →
   `"test:whiteboard-wb02a-thinning": "node --import tsx scripts/test-whiteboard-wb02a-thinning.mts"`;
2. the `check-chain-local` exclusion-row follow-up already recorded in
   `reproduction.md`.

No other CI change is proposed or required: the render lane ran on the
committed scripts, and the standing CI gate covers the branch head.
