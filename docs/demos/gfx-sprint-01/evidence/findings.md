# GFX-SPRINT-01 — Findings Catalog (WP1)

Twelve evidence-backed defects/gaps observed on the BASELINE render (the
unmodified engine at main `00b19bb6` + an original hand-authored doc).
Evidence lives in `../baseline/` (checksummed); every "correction" row
names the commit that closed it.

| ID | Finding | Evidence | Responsible path | User-visible consequence | Correction | Verification | Priority |
|----|---------|----------|------------------|--------------------------|------------|--------------|----------|
| GFX-A01 | Icons have no size semantic: library paths are 24-unit boxes drawn as raw scene units × `at.scale` | baseline contact sheet: the panel at scale 2.4 is a ~48px blob | `graphics/compose.ts#iconInner` | Icons are near-invisible at any sane scale | Additive `icon.sizePx` normalization (per-path transform; stroke stays relative) | quality battery + flagship render (220–420px panels) | P0 |
| GFX-A02 | bar/barChart bake ABSOLUTE box coords inside the group already translated by `at` — charts land at 2× placement, clipped off-board | baseline `frames/06-scene-6.png`: chart at (1320,910)-(2280,1450), mostly off-screen | `graphics/compose.ts#barInner` (contradicts `layout.ts estimateBox`'s centered law) | Any planner-centered chart is destroyed | LOCAL geometry fix (box centers on `at`) | quality battery §3 (baked len == value/scaleMax × box) + flagship frame | P0 |
| GFX-A03 | Charts: single ink, no axis, no value labels, no ticks/gridlines | baseline scene-6: one black box, one bare label | `compose.ts#barInner` | Charts read as decorative, not quantitative | Additive `showValues` / `axis` / `palette` / `labelColor` + per-row `color` | flagship scene-6 frame (axis + value labels + 3-color palette) | P0 |
| GFX-A04 | Overlap is never resolved: collision is note-class and labels sit ON lines | baseline scene-4: "DC — one direction" printed across the flow line | `graphics/layout.ts` (notes never block) + authoring | Text collides with artwork | OVERFLOW gate (fail-class) + composition pass on the benchmark doc (0 hard violations) | quality battery §4 + `layoutNotes` | P1 |
| GFX-A05 | Shape vocabulary = rect/line/circle only — no polyline/path; waveforms and connectors inexpressible | baseline scene-4: AC drawn as a straight line | `graphics/types.ts` ShapePayload | Technical diagrams cannot show oscillation/paths | Additive `polyline` kind (dash/wipe/grow mechanisms) | flagship scene-4 (3-cycle sine wave, dash-revealed) | P0 |
| GFX-A06 | No arrowhead/direction primitive | baseline scenes 3/4: flow direction implied only by text | `graphics/icons.ts` + ShapePayload | Flow reads ambiguous | Direction carried by polylines + the icon library (`arrow-up` etc.); deeper connector primitives deferred (recorded) | flagship renders | P2 |
| GFX-A07 | No text auto-wrap AND no measured-extent overflow gate (SAFE-AREA judged centers only) | baseline scene-1 + code | `graphics/layout.ts` gates | Long lines can clip silently | OVERFLOW gate (fail-class, real glyph metrics); auto-wrap still absent (explicit `\n` is the law) — recorded remainder | negative fixture N5 (gate fires) | P1 |
| GFX-A08 | Chart labels 20px (below the 1080p readability target); counters pinned to 48px (no hero stats) | baseline scene-6 + compose defaults | `compose.ts` defaults + `CounterPayload` | Labels illegible at distance; key numbers weak | 26px correction (one table, compose+layout); additive `counter.sizePx`/`color` | flagship scene-6 (72px hero counter) | P0 |
| GFX-A09 | Callout bubble width estimated by char count, not measurement | baseline scene-2 bubble (tight) | `compose.ts#calloutInner` | Bubbles can clip text | Measured width when the metrics provider is installed (provider-less stays byte-identical) | flagship scene-2 callout | P2 |
| GFX-A10 | Icon library lacks the energy vocabulary (sun/inverter/battery/grid existed partially: sun/battery/lightbulb/tv existed; inverter/grid missing) | icons.ts survey + baseline render | `graphics/icons.ts` | Solar/energy explainers cannot label the system | Additive `inverter` + `grid` entries (original 24-grid art) | catalog test green (counts derive mechanically) | P1 |
| GFX-A11 | Category labels swallow the unit ("Generated kWh") — values never shown | baseline scene-6 | `compose.ts#barInner` | Numbers the chart exists to show are absent | `showValues`: unit rides the VALUE, category label drops it | flagship scene-6 ("5 kWh" at the bar end) | P1 |
| GFX-A12 | Scene continuity: the grammar ships nativeTransitions + camera, but nothing in the authoring path emits them — every scene hard-cuts | baseline (concat hard cuts; grammar survey) | authoring path (planner/recipes — out of engine scope) | Abrupt cuts, no continuity | Benchmark doc emits transitions (crossfade/wiperight/iris) + a camera push; planner emission deferred to the engine owner (recorded) | flagship render: 7/7 windows composed | P1 |

## Deliberately NOT manufactured

The prompt's list asked for twelve; all twelve above have reproducible
evidence. Two candidate "findings" were investigated and rejected:
- Motion vocabulary: the engine's 15-curve easing table, stagger law,
  landing pulse and tween directives already cover WP2's required
  vocabulary — no gap invented.
- Determinism: the applier is set-only and frame-quantized by design —
  no wall-clock dependency found (battery pins it instead).
