# WB-SPRINT-01B-R5 — the visual-acceptance evidence index

Source revision: `integration/wb-complete-engine` @ the R5 tip (the commits carrying `scripts/r5-handwriting-demo.mts`, this file, and the R5 solar script). All renders rode the ONE production pipeline (`renderWhiteboard` — chromium + ffmpeg, $0 AI-generation spend); the solar narration rides the house espeak-ng synthetic-VO channel and the repo's documented `asrAnchors` spoken-window lane.

## The two delivered videos (owner artifacts — media rides the owner channel, pinned HERE by hash)

| Video | Spec | Verification |
|---|---|---|
| WP3 handwriting demonstration | 43 s, 1032 frames, 1920×1080@24, 5 scenes, every scene FEASIBLE §6 | `docs/demos/r5-handwriting-demo/SHA256SUMS.txt` (5/5 OK) — final.mp4 `20e074c7…` |
| WP4 solar educational benchmark (the R5 regeneration) | 84.24 s, 2019 frames, 1920×1080@24, 6 scenes + hand-written centerline captions, 31/31 visual-gate verdicts green, narration A-V delta 0 s | `docs/demos/wbsprint01b-solar-benchmark-r5/SHA256SUMS.txt` (21/21 OK) — final.mp4 `5f4baa41…` |

## The nine evidence items (full receipts + media ride the owner channel)

1. **Two MP4s** — the real production renders above (no simulation: the same chromium + ffmpeg lane CI's batteries ride).
2. **Before/after contact sheets** — demo: `contact-sheet.png` (12 stamps) + `sheet-before.png`/`sheet-after.png`; solar: `contact-sheet.png` (24 stamps) + `contact-sheet-final.png` (per-scene completed artwork).
3. **Per-scene draw-event receipts** — demo `receipt.json` `scenes[].events[]` (type/pathId/startMs/durationMs/inkLen — re-derived through the render loop's own scheduling seam; 267 draw_path, 0 write_text); solar `receipt.json` `executedFeasibility[]` (27/23/23/28/26/31 events, all FEASIBLE, 0 conflicts).
4. **Hand-occlusion measurement** — the repo's V2 harness at HAND_SCALE 1.5: completed-area occlusion P95 solar-system **7.0%** / human-figure **6.4%** / architecture-house **1.0%** (target ≤ 10%); footprint max ≤ 5.4% (gate ≤ 22%).
5. **Pen-tip alignment measurement** — the WB-03B battery 50/50 incl. the tip-lockstep pixel gates over the real render lane.
6. **Audio/visual timing evidence** — solar `receipt.json` `audioPacing.narrationAlignment.windows[]` + `audio-pacing.md`: −16 LUFS / −3.9 dBTP, A-V delta **0 s**, per-scene onset deltas ≈ 0, no unexpected silence inside any expected speech span.
7. **SHA-256 manifests** — the two committed SHA256SUMS.txt files (self-excluded, verified).
8. **Exact source revision + reproduction commands** — `scripts/wbsprint01b-solar-benchmark.mts` header + its generated `reproduction.md`; the demo script's `--out` flag; `git checkout integration/wb-complete-engine && npm ci && npx playwright install chromium && node --import tsx …`.
9. **Exit defect QC (measured on the exported bytes)** — 0 blank scenes (every max ink ≥ 0.056, final ≥ 0.0101, the gates' own floors), 0 invisible-stroke scenes (schedulerExecutionCount = 1 everywhere, G2/G4a green), 0 pen-position errors (WB-03B tip lockstep), occlusion ≤ law, no unnatural handwriting (naturalist timing; FEASIBLE everywhere — no over-ceiling compression), 0 text clipping (W3 validator), 0 collisions (WB-05a 12/12), no distracting camera (house drift; the directed push was built, measured — artwork ~1/1.14 and end-frame ink below the floors — and reverted), narration matched.

## The honest glyph boundary (measured, not hidden)

`12 × 4 = 48` refuses with a typed **GLYPH_MISSING** (no `×` in the Hershey Roman Simplex table). The demo rides the ASCII form and the refusal is a receipt row (`glyphProbe`), never a silent substitution.

## The CI-registration condition (unchanged, transport-blocked)

The two milestone batteries as wb-acceptance CI steps remain blocked: the connected GitHub App lacks the `workflows` permission — measured three times (contents path ×2 in R4; the git-data tree-creation path ×1 in R5). The exact applicable patch (branch ci.yml ∪ main's WB-01 widening ∪ the two steps) rides the owner channel, gate-green (checker PASSED + Adaptive 28/28 + Handwriting 44/44 on the ready tree). P27 stays honestly red on the branch tree (27/28) until an authorized transport lands the step.
