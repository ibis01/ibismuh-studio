# GFX-SPRINT-01 — Visual Acceptance Matrix (WP12)

Scoring classes: **[A]** automated measurement (a gate or probe produced the
number), **[G]** agent visual assessment (the contact sheets and frames this
sprint inspected — reproducible from the checksummed artifacts), **[H]**
human owner assessment (NOT PERFORMED — never invented). Professional
visual acceptance remains subject to owner evaluation.

| # | Dimension | Max | Baseline | Flagship | Evidence |
|---|-----------|-----|----------|----------|----------|
| 1 | Visual composition and spacing | 12 | 6.0 | 9.5 | **[A]** layout solve: 0 SAFE-AREA/MIN-SIZE/OVERFLOW violations under real glyph metrics (v1 baseline tripped both in its own render: the title 10px above the safe top, an icon center 25px past safe x — both fixed in the doc); **[G]** contact sheets: no clipped text, margins hold at 1920×1080 |
| 2 | Typography and readability | 10 | 5.0 | 8.5 | **[A]** chart labels 20→26px; hero counter 72px; reading-time floors green; **[G]** hierarchy title/subhead/labels distinct at every viewport tile; **[A]** all text measured with the committed Liberation advance table |
| 3 | Illustration quality | 10 | 4.0 | 8.0 | **[G]** icons render at designed boxes (the baseline's ~48px blobs are gone); consistent 24-grid stroke weight; schematic style is clean but flat (no shading/gradient depth) — the ceiling of this sprint's scope |
| 4 | Animation timing and easing | 12 | 7.0 | 9.5 | **[A]** boundaries battery: every motion inside its scene clock; exact final states; **[G]** ease-out entrances, staggered rays 90ms apart, counter landing pulse, restrained (no bounce loops); stagger/durations inside the suggested ranges |
| 5 | Visual storytelling | 12 | 6.0 | 9.0 | **[G]** the 8-scene arc (question → capture → conversion → conversion to AC → consumption → quantified → reassembled → closing) reads without narration; scene 7 reassembles scenes 2–4 into one flow |
| 6 | Diagram and data accuracy | 10 | 3.0 | 9.5 | **[A]** chart mapping gate: baked length == value/scaleMax × box exactly; frame count 1728 == planned; **[G]** baseline's chart landed at 2× placement (half off-board) — the A02 fix is the single largest accuracy delta; illustrative-values caveat on screen |
| 7 | Scene continuity and transitions | 8 | 4.0 | 8.0 | **[A]** 7/7 native transition windows rendered (crossfade ×5, wiperight, iris into the assembly); scene-7 camera push (deterministic, clamped); **[G]** panel/flow identity carries across scenes 2→3→7 (re-drawn, not shared-element handed off — the honest remainder) |
| 8 | Narration synchronization | 8 | 0.0 | 0.0 | **UNVERIFIED** — no approved narration provider is available in this sandbox; renders are silent by construction and the sprint does not fabricate audio evidence. The mechanisms exist (VO-measured clocks, 350ms tail, event channel, voFiles input) and the reading-time floors bound text on screen; score withheld pending owner-provided narration |
| 9 | Color and visual consistency | 6 | 5.0 | 8.5 | **[G]** four designed palettes; per-film consistency holds (one ink law per style, per-bar palette, dark-surface ink fix); no cross-film palette contract beyond the four directions |
| 10 | Technical render quality | 6 | 6.0 | 6.0 | **[A]** h264 1920×1080, exact 72.00s duration, 1728/1728 frames, deterministic applier (byte-identical states), checksums recorded; flat-color SVG renders clean (no observed artifacts) |
| 11 | Creative variety and polish | 6 | 3.0 | 7.0 | **[G]** four directions demonstrated (editorial minimal / cinematic technology / illustrated education + house baseline) with real type-scale, stroke-weight, size and pacing variation — not palette swaps; one benchmark family (solar) — breadth beyond it unproven |

| Total | **100** | **49.5** | **83.5 / 100** |
|-------|---------|----------|----------------|

## Honest boundaries

- **Dimension 8 (narration sync) is unverified, not zero-quality** — the
  0.0 is recorded because no evidence exists in either direction. With
  owner narration (WAVs via the existing `voFiles` seam) the dimension is
  measurable by the same gates.
- **[H] rows do not exist.** No human acceptance was performed or implied.
- 83.5 vs the internal 85 target: the gap is carried by narration
  (unverifiable here), illustration depth (flat schematic) and
  shared-element handoff (partial). None is silently redistributed.
- The rubric itself is the sprint's proposal; the owner may re-weight.
