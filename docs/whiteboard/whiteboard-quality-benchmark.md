# Whiteboard Reconstruction — Quality Benchmark Report

Standing citation for `scripts/wb-recon-quality-benchmark.mts` (MILESTONE 9 of the whiteboard-intelligence master prompt). **The honest scope line first:** this benchmark measures the RECONSTRUCTION LANE's own behavior — admission, quality metrics, sequencing, latency, determinism — on model-shaped candidates through a labeled fixture provider. **No model inference was run** (`modelInferenceRun: false`); Unlimited-SVG's output quality remains NOT VERIFIED until a BF16 GPU worker executes the M1 experiment (`scripts/wb-recon-provider-experiment.mts`). No comparative VideoScribe/Doodly renders exist; the comparative analysis document remains analysis, not measurement.

---

## 1. This session's run (2026-12-09)

Instrument: `scripts/wb-recon-quality-benchmark.mts` — the 8-reference corpus (`scripts/lib/wb-recon-corpus.mts`, the same dataset the fixture battery pins) through the REAL pipeline at THREE delivery aspects (16:9 / 9:16 / 1:1), 3 runs per cell.

| Fact | Value |
| --- | --- |
| Cells (aspect × class) | 24 |
| Admitted through the wall | **24/24** |
| Deterministic (canonical projection: timestamps/latency/candidateId stripped; ids are candidateId-namespaced by design) | **24/24** |
| Wall-clock p50 / p95 per pipeline run | **322 ms / 406 ms** |
| Pen-travel savings of the §8 sequence vs document order (this fixture's two-cluster layout) | **−11%** |
| Receipts | `validation/wb-recon-benchmark/<stamp>/` (gitignored by convention; this document is the committed citation) |

Per-cell quality receipts (the §7 report rides every receipt): the corpus's model-shaped candidates read **ACCEPTABLE_WITH_WARNINGS → NEEDS_EDITING** with real measured numbers (structural coverage ~96% on the faithful geometry, fidelity ~98%, progressiveShare/completeness per the manifest) — the metrics move with the geometry, which is the point: they are measured, not claimed.

## 2. What each instrument owns

| Question | Instrument | Status |
| --- | --- | --- |
| Does the lane admit/refuse honestly per class? | the route battery (51 pins) + this benchmark (24 cells) | **PASS (fixture candidates)** |
| Are the quality metrics real and deterministic? | `test-whiteboard-quality-assessment` (17 pins) + this benchmark's determinism law | **PASS** |
| Does the sequence save pen travel? | `test-whiteboard-reconstruction-sequencing` (−47% on its fixture) + this benchmark (−11% on its two-cluster fixture) | **PASS** |
| Is the hand credible on reconstructed (reversed) geometry? | `wb-real-hand-gate` case `recon-reversed` (pixel evidence) | **PASS — 13/13, no threshold changes** |
| Does the MODEL produce good SVG? | **the M1 experiment on a BF16 worker** | **NOT VERIFIED (BLOCKED)** |
| Do humans rate the renders ≥4/5 on all 11 dimensions? | the blind-review gate over RENDERED output, corpus-wide | **NOT VERIFIED (needs real inference first)** |
| Do we beat VideoScribe/Doodly comparatively? | comparative renders — none exist | **NOT VERIFIED (no comparative claims anywhere)** |

## 3. Determinism law (what "deterministic" means here)

The receipt carries wall-clock facts by design (`timestamps`, provider `latencyMs`) and the normalizer namespaces element ids by `candidateId` (the §7.4 cache law). The benchmark therefore compares the CANONICAL PROJECTION — the receipt with those fields stripped — across 3 same-id runs per cell. 24/24 cells are byte-identical under that projection: same input ⇒ same admission, same manifest, same sequence, same quality report, same compiled contract.

## 4. Performance receipts (this environment)

p50 322 ms / p95 406 ms for the whole pipeline (preprocess → fixture provider → census → normalize → wall → classify → sequence → compile → quality) on 1600×900–1200×1200 references. The fixture provider adds ~1 ms; the real worker's latency is the M1 experiment's receipt. The lane's per-video queue lane, budgets, and lease fencing are the existing engine's (unchanged); a loaded-worker latency/queue drill remains future work (see known limitations).
