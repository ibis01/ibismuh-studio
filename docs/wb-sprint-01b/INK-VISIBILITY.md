# WP4 — ink visibility, measured on delivered Chromium pixels (WB-SPRINT-01B)

**Date:** 2026-12-16 · **Tree:** `integration/wb-complete-engine` · **Harness:** `scripts/wb-sprint01b-ink-visibility-probe.mts` · **Verdict: the "faint lines" symptom does NOT reproduce on the integrated tree — measured professional-grade. No global black filter, no registered-ink coverage/topology change.**

## The law this WP ran under

"Ink visibility: isolate the root cause via controlled rendering; do not
apply a global blackening filter; preserve the registered-ink coverage and
topology gates; measure Chromium's actual pixels, not just the SVG
intermediate structure."

## The controlled measurement (real Chromium, 1920×1080, hand hidden, the registered-ink house fixture, the production performance profile)

| Instant | Dark ink (<128 luma) | Mid (128-200) | Ink luma mean | Vertical ink run (median / p90) |
|---|---|---|---|---|
| t=20s | 2.70% | 0.77% | **63** | 4px / 8px |
| t=28s | 3.34% | 1.07% | **62** | 4px / 15px |

The ink luma mean 62-63 is the house navy (`#1d3557` ≈ luma 53, plus
antialiased edges) — the delivered pixels are DARK ink, not faint. The
median vertical ink run of 4px at 1080p matches the VLM's read
("2-3px main outlines… consistent throughout").

## The VLM judgment on the current tree's delivered frame (t=28s)

"Crisp and clearly visible… solid, well-antialiased, read instantly…
VideoScribe/Doodly class or better… no gaps, no aliasing, no dropout."
The one style note — strokes read "closer to a technical/explainer
line-art look" than the chunky 4-6px marker genre — is a STYLE
characteristic of the authored house artwork, not a rendering defect (the
pixel measurement shows the 4px median run; the artwork's own stroke
widths drive the visible ink through the registered-ink mask).

## Cross-check against the four-arm benchmark (the WB-INTEGRATION-03 receipts, same fixture)

| Arm (t=28s) | Dark | Ink luma mean | Note |
|---|---|---|---|
| a (direct stroke) | 3.20% | 69 | hand visible in frame |
| b/c (registered ink) | 3.46% | 62 | hand visible in frame |
| d (guide map, diagnostic) | 2.08% | 116 | lighter BY DESIGN (the guide map as ink) |

The current tree's ink-only numbers (hand hidden) match arms b/c's ink
plane exactly (luma 62-63): the ink pipeline is unchanged by the sprint —
as intended (the registered-ink coverage and topology gates stay
untouched; WB-03A passes 70/70 on the current tree).

## Root-cause attribution for the user's "faint lines" evidence

The uploaded visual evidence (a ~16s progressive house render with the
ILLUSTRATED hand) predates the integration: it was rendered by the
pre-integration lineage — the G3 traced-hand era with a different fixture
and renderer identity. On the integrated tree (the photographic hand, the
registered-ink house, the current profiles) the delivered pixels measure
professional-grade ink. The symptom's config is not present on this tree;
no engine change is warranted, and applying a "global black filter" to
chase an artifact of an older render would degrade a measured-clean
pipeline (and violate the WP's own law).

## Gates preserved (verified on the current tree this sprint)

- WB-03A registered-ink battery: 70/70 (coverage certification + topology).
- WB-03B battery: 50/50 at the WP3 scale (the §7 ink-occlusion lenses
  measure the hand-over-ink plane, unchanged).
- S87 Part D golden: 46/46 at the 1.5 re-baseline (the ink pixels are part
  of the pinned baseline).
- Smoke render QC lenses: 7/7.
