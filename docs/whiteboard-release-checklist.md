# Whiteboard Engine — Release Checklist (the W1 receipt + blind-gate wave)

Baseline: `main@92ec81e` — the external review's checkout. Work branch:
`feat/genuine-stroke-whiteboard`. Status vocabulary is the directive's own:
**PASS / PARTIAL / FAIL / BLOCKED / NOT VERIFIED** — a claim without
evidence reads NOT VERIFIED, never PASS.

---

## Phase A — the W1 receipt gaps (measured, on this branch)

| # | Finding (review) | Fix | Status |
|---|---|---|---|
| A1 | QC receipt printed no `overall` verdict — readers inferred ("overall (unreported)") | `qc.ts`: `QcReport.overall` — explicit three-state verdict; fail > unmeasured > pass; empty report = unmeasured. Wire DTO (`types.ts`) carries it optionally; pre-W1 stored reports read "unmeasured", never clean | **PASS** (code + battery green; the unit battery pins the report shape — 1097/1097) |
| A2 | `cut-alignment` reported "no timeline reconstruction" on the demo receipt — the engine never booked its cuts | `whiteboard/render.ts`: `renderWhiteboard` now books `expectedCuts` (hard-concat boundaries on the frame-quantized delivered clock) and returns it; `video-jobs.ts` books it onto the render manifest; `runQcJob` falls back to the manifest expectation (engine clock IS the timeline — S143). The demo harness books the same expectation | **PASS** (code + battery green; a re-rendered receipt will carry a MEASURED cut-alignment row) |
| A3 | The receipt could not say what it ran on — "Node version mismatch" | `package.json` declares `"engines": { "node": ">=24.0.0" }` (the ci.yml + Dockerfile contract); `.nvmrc` = 24; the demo receipt stamps `environment` (node/platform/ffmpeg/playwright/chromium path) with `nodeMatchesContract` | **PASS** |
| A4 | Playwright browser config gap (receipt-side) | The environment receipt records the pinned playwright's version AND the resolved chromium executable path — the "one node_modules law" receipt-side; CI/Docker already install through the pinned playwright | **PASS** (receipt-side; the CI/Docker side was already receipted green) |

## Phase B — the perception defects (carried by the branch's landed waves)

| Finding (review) | Where it was fixed | Status |
|---|---|---|
| Hand parked on already-drawn ink | timing.ts P0-A: the tail GLIDES off the ink (eased lerp + pen-lift bump) to a clamped neutral park point (`handParkPoint`) | **PASS** (unit battery pins) |
| Mask reveal masquerading as handwriting | W4: glyph-outline handwriting (committed Caveat outlines drawn as real strokes); marker wipe is the per-text honest FALLBACK only; D6 `drawingGenuineness` receipts every scene's progressiveShare — a reveal-only scene reports 0, loudly | **PASS** |
| Lissajous camera drift | W5 camera-director: content-driven focus rects from the beat plan, eased travel, rest at every stroke onset; the drift is the NO-KEYS fallback only | **PASS** |
| Key text pushed to scene edges | P0-B text lead-in bound + W4 measured-advance wrapping + the readability wall (12 px); the demo's edge-past label was caught by frame forensics and re-placed | **PASS** |
| Default eraser switching | W6 board continuity: `BoardPolicy` modes (clean/continuous), carried ink as DATA, exit = keep/fade/erase/pan — default "keep", never a mechanical wipe | **PASS** |

## Phase C — the blind review gate (the human honesty law)

| Item | Status |
|---|---|
| Data model: closed criteria vocabulary (7), blind package (opaque FNV-1a keys, stripped engine tells, deterministic scramble), fail-closed vote validation with surfaced refusals | **PASS** — `src/lib/ibismuh/whiteboard/blind-review.ts` |
| Aggregation: per-criterion pass rates + **Krippendorff's alpha** (nominal, coincidence-matrix). Pinned by the 2-rater identity (α ≡ Scott's pi — the n-divisor form reproduces it exactly; total disagreement → α ≤ 0; single pairable unit → null, never fabricated) | **PASS** |
| Verdict law: α ≥ 0.667 (Krippendorff's tentative floor) AND pass rate ≥ 0.8 AND ≥ 3 judges; below = **pending**, never a fabricated pass | **PASS** |
| CLI: `scripts/wb-blind-review.mts` — `package` (cuts scene clips, builds the blind sheet + operator-only private map), `vote` (validate + merge, refusals printed), `aggregate` (receipt to `validation/wb-demo/blind-review/receipt.json`) | **PASS** |
| Unit pins for the new module | **PASS** — the full machinery suite (criteria vocabulary, FNV-1a fingerprint vectors, the blind package's strip/key/scramble + private map, fail-closed vote validation with surfaced refusals, Krippendorff's alpha: perfect agreement / total disagreement / the Scott's-pi 2-rater identity / the not-computable shapes, and the verdict law: below-3-judges → pending, disagreement → failed, agreed-but-unfavorable → failed, flags reported never counted) — `scripts/test-unit.mts` "W1 blind-review gate" (battery 1107/1107) |
| A real human gate RUN on a render | **PENDING** — requires 3 humans + the demo clips; the machinery exists, the humans have not voted |

## Verification receipts (this machine, this branch)

| Gate | Result |
|---|---|
| `tsc --noEmit` | **exit 0** |
| `eslint .` (full repo) | **exit 0** |
| Unit battery (`npm run test`) | **1097 passed, 0 failed** |
| Whiteboard trace battery | **ALL CHECKS PASS** |
| Plan contracts | 19/19 |
| QC gates | 32/32 |
| Whiteboard placement | 27/27 |
| Studio artifact | 15/15 |
| Lane drift | 9/9 |

Environment: Node v24.22.3 (matches the contract). The branch carried
`typescript: ^7` — typescript-eslint refuses TS 7, so the branch's lint
gate could not run at all; main's `a6d80b2` fix (pin 5.9.3) rides in via
the branch sync from main, and this wave's receipts were earned with
5.9.3 materialized locally (lint exit 0, tsc exit 0, all batteries green).

## The remaining VideoScribe-level roadmap (honest, not claimed)

- **Blind-gate unit pins** — next wave's first task.
- **Narration word anchors → full ASR ladder in production** (the demo rode it; the production whiteboard lane has `asrAnchors: true` — spot-verify on a real VO render).
- **Raster-upload traced assets** — the P0 raster-to-stroke battery passes; a benchmark against reference engines is NOT VERIFIED (no reference engine ran in this environment).
- **The two original bugs** (Pixabay provider, music/video sync) — out of this wave; music sync rides the audiomix contract receipts; Pixabay provider status needs a live probe to claim anything.
