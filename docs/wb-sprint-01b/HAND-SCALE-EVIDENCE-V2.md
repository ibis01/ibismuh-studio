# Hand-scale evidence V2 — the corrected occlusion methodology (WB-SPRINT-01B-R WP3)

**Harness:** `scripts/wb-sprint01b-hand-scale-evidence.mts` (corrected v2 methodology; resumable per-fixture runs; full raw probe-row receipt rides the session download channel, bound by SHA-256)
**Replaces:** the v1 methodology, whose occlusion number divided the occluded completed ink by the **total finished artwork's** ink — early probes graded against artwork that does not exist yet, materially understating occlusion. The v1 evidence (`HAND-SCALE-EVIDENCE.md`) is preserved verbatim as the continuity record.

## The corrected methodology (four separate metrics, per the directive)

Per probe (draw/travel/hold/camera-transition), four Chromium renders of the SAME frame at 1920×1080 (measured at the 960×540 raster — per-frame ratios):

- **A** with hand + active stroke · **B** without hand + active stroke · **C** completed reference (hand hidden + active stroke suppressed) · **D** full finished artwork (hand hidden, t=end)

| Metric | Definition | Role |
|---|---|---|
| **M1** | occluded completed ink / **currently completed visible ink** | THE required completed-area occlusion metric |
| **M2** | occluded completed ink / total finished artwork ink | the v1 denominator — continuity; NOT the gate metric |
| **M3** | occluded active ink / visible active-stroke ink | the tip-alignment readability cost |
| **M4** | hand footprint / frame area | the visual-mass gate (≤ 22%) |

Probe schedule: 4 draw midpoints + 2 travel midpoints + 1 presentation hold + 1 camera transition per fixture×scale. 6 fixtures × 7 scales × 8 probes = **336 probes**, **1,050 rendered measurement frames**. No rounding into passing.

## Fixtures (6) × scales (7)

architecture-house (registered-ink house) · human-figure (wb03bs person) · electronic-circuit (wb03bs circuit) · solar-system (wb03bs solar) · text-heavy-process (wb03bs process — labels ride the text law) · dense-geometry (NEW original: overlapping construction circles + hexagon + spokes + diagonals). Scales: 0.65 (the M2 candidate), 1.0, 1.2, 1.4, **1.5 (the current provisional default)**, 1.6, 1.8.

## Results — M1 (the required completed-area occlusion metric), P95 per scale

| Fixture | 0.65 | 1.0 | 1.2 | 1.4 | **1.5** | 1.6 | 1.8 |
|---|---|---|---|---|---|---|---|
| architecture-house | 5.1% | 9.3% | 12.0% | 14.3% | **15.6%** | 16.9% | 21.6% |
| human-figure | 5.2% | 8.2% | 12.9% | 13.8% | **14.1%** | 14.5% | 17.5% |
| electronic-circuit | 6.5% | 16.8% | 25.1% | 27.6% | **28.5%** | 29.5% | 34.7% |
| solar-system | 28.5% | 56.8% | 49.9% | 53.0% | **53.3%** | 54.4% | 56.3% |
| text-heavy-process | 7.4% | 9.7% | 9.8% | 10.4% | **11.2%** | 11.7% | 12.3% |
| dense-geometry | 6.4% | 9.4% | 11.8% | 14.2% | **15.1%** | 16.0% | 17.7% |

## M2 (v1 continuity) and M3 (active-stroke cost) at 1.5

| Fixture | M1 @1.5 | M2 @1.5 (v1-style) | M3 @1.5 | M4 max @1.5 |
|---|---|---|---|---|
| architecture-house | 15.6% | 16.0% | 40.0% | 5.6% |
| human-figure | 14.1% | 6.9% | 23.5% | 5.2% |
| electronic-circuit | 28.5% | 23.4% | 23.1% | 5.5% |
| solar-system | **53.3%** | 8.4% | **100.0%** | 5.0% |
| text-heavy-process | 11.2% | 5.8% | 72.5% | 4.6% |
| dense-geometry | 15.1% | 13.8% | 77.8% | 5.0% |

## Findings (honest — no failing measurement rounded into passing)

1. **The v1 methodology understated completed-area occlusion** — the solar fixture proves it: M2 reads **8.4%** at 1.5 while the corrected M1 reads **53.3%** — a 6× understatement. The short radial strokes draw early, so the v1 denominator graded the hand against artwork that does not exist yet.
2. **M4 (footprint ≤ 22%) passes at EVERY scale on EVERY fixture** (max 7.3% at 1.8) — never the binding constraint at this placement geometry.
3. **The M1 ≤ 10% objective cannot be met by ANY static scale on the solar-system fixture** — even 0.65 measures 28.5%, and the curve is flat 49.9–56.8% from 1.0 to 1.8. The short radial rays live directly under the hand's hover zone: M3 = 100.0% at every scale. Measured evidence that a STATIC scale cannot satisfy the objective on this stroke geometry.
4. **M3 is high everywhere at 1.5** (23–100%) — the occlusion problem is dominated by WHERE the hand sits relative to short strokes, not by how large it is.
5. **Scales 1.4–1.6 are nearly indistinguishable on M1** — the measured basis for a default CHANGE is NOT established; **the 1.5 provisional default stands**, and the owner decides with these rows.

## Contact sheets (18) + the full raw receipt

18 contact sheets (`contact-sheet-<fixture>-scale-{1.0,1.5,1.8}.png`) and the FULL raw probe-row receipt (`receipt.json`, 336 rows + the 6 per-fixture part receipts) ride the session download channel, bound by the SHA-256 chain in the delivery report.

## Reproduction

```bash
node --import tsx scripts/wb-sprint01b-hand-scale-evidence.mts --fixtures <name>   # one fixture → receipt.part-<name>.json
node --import tsx scripts/wb-sprint01b-hand-scale-evidence.mts --merge             # fold parts → receipt.json
```
