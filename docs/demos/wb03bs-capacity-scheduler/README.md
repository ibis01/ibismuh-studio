# WB-03B-S — Capacity-Aware Semantic Drawing Scheduler

Repository: `ibis01/ibismuh-studio`. Baseline: WB-03B-R commit
**`a50e40233f153e4c36ca6624067a75ff5cac87ab`**, recovered from the delivered
`wb03br-commit.bundle` (verified: the bundle's prerequisite `00b19bb6` IS the
current remote main; the lineage
`00b19bb6 → 60bc555 → 2d2db237 → 200c941 → f50a0c4 → a50e402` intact).

## What's here

| Path | What |
| --- | --- |
| `comparison.md` | **START HERE** — the milestone reading (the defect, the capacity answer, the arms, the preserved laws, the declared limitations) |
| `variant-a/final.mp4` | The existing WB-03B-R house benchmark — **byte-identical** to the delivered WB-03B-R directed production (`fb959931…`) |
| `variant-b/final.mp4` | The capacity-aware house, duration-matched 30 s — the typed compression (the conflict receipt rides) |
| `variant-c/final.mp4` | The capacity-aware house, **natural duration** (154.2 s) — zero conflicts, the law's own speeds |
| `variant-d/final.mp4` | The multi-asset demonstration — the four §7 fixtures at natural duration (43.4 s) |
| `variant-*/contact-sheet.png` | 12-tile visual comparisons |
| `feasibility-arm-bcd.json` | The §6 schedule feasibility contracts (per guide: arc length asset+screen space, curvature, role, natural + minimum-feasible durations, travel, contact continuity, dependencies, scheduled outcome, compression r, effective v × r / a × r², observability class) |
| `scheduled-motion-receipts.json` | The flat scheduled-vs-natural motion tables |
| `duration-distributions.json/.svg` | Before (WB-03B-R: uniform 58 ms) / after-B / after-C stroke durations |
| `semantic-anchors.json` | The beat + object anchor drift receipts |
| `occlusion-measurements.json` | The four separated occlusion metrics × 9 probes × 4 arms (the ≤ 10% objective NOT met — reported, never reclassified) |
| `tip-error-report.json` | The pen-tip gate re-proof on the capacity schedule |
| `frame-parity.json` | Preview ≡ export (schedule rows + hand + camera, 4 probes) |
| `final-frame-comparison.json` | The hand exit + presentation hold evidence, all four arms |
| `baseline-identity.json` | The arm-A recovery proof (byte-identical MP4) |
| `coverage-receipt.json` | The registered-ink §9 certification (essential 99.99%, cross-object 0) |
| `regression-results.json` | The battery results |
| `manifest.json` + `SHA256SUMS.txt` | The full provenance |

## The four §7 fixtures (original artwork, no third-party rights)

Authored by this milestone from simple geometric primitives — no extracted
pixels, no traced library art; they ride the repository's license:

| Fixture | Exercises |
| --- | --- |
| `wb03bs-person` (human character) | long smooth contours (head/torso/arms), short fine detail (fingers, face), 2 wash fills |
| `wb03bs-circuit` (electrical circuit) | long straight low-curvature wires, sharp corners, a high-curvature resistor zigzag, junction instant detail, a glow wash |
| `wb03bs-solar` (solar energy system) | radial ray density, a tilted panel grid, a connector arrow, cell washes |
| `wb03bs-process` (business process) | boxes + a decision diamond + connectors + TEXT labels (the text law) + a highlight wash |

No automatic artwork registration rides this milestone (the assets carry no
registeredInk document — the direct-stroke lane, as the spec orders).

## The engine delta (additive, law-gated)

* `schedule-capacity.ts` — NEW: the §3 capacity estimate, the §4 ordered
  negotiation, the §5 observability classification, the §6 typed feasibility
  contract, the exact r / r² algebra. PURE + deterministic.
* `beat-plan.ts` — the capacity branch in `compileBeatsWithReport` (law
  `capacityAwareScheduling`); `beatSceneEventsWithReport` +
  `sceneRequiredClockMs`; the one-hand overlap guard. The legacy arithmetic
  is byte-identical (the batteries pin it).
* `timing.ts` — `AssetGeometry.guides` (the registered-ink guide metadata
  rides the geometry; both scheduling surfaces build it through the SAME
  loadLibrary path). The LUT, the progress law, the hand: untouched.
* `registered-ink.ts` — `guideMetaFromAsset` (the guide metadata vocabulary).
* `quality-profile.ts` — the `capacityAwareScheduling` law + the
  `whiteboard-wb03bs-capacity-v1` profile (directed + capacity). Premium's
  law set stays frozen.
* `production-config.ts` — the capability-evidence row for the new law.
* `storyboard.ts` — `sceneDurationMsMax` 120 s → 900 s (aligned with the
  project's explicit-duration budget — the authorized extension's enabler;
  DECLARED in comparison.md).
* `render.ts` + `wb-canvas.tsx` — the geometry enrichment + `{ fps }` on the
  shared `beatSceneEvents` call (identical on both surfaces — parity).

## Verification

```bash
sha256sum -c SHA256SUMS.txt
# the milestone's own battery (25 pins):
node --import tsx --test scripts/test-whiteboard-wb03bs-capacity.mts
# the legacy suite (byte-identity):
node --import tsx --test scripts/test-whiteboard-wb03b-drawing-performance.mts   # 50/0
node --import tsx --test scripts/test-whiteboard-wb03a-registered-ink.mts        # 70/0
node --import tsx --test scripts/test-whiteboard-wb01-production-contract.mts    # 113/0
node --import tsx --test scripts/test-unit.mts                                   # 1150/0
```

Render: `node --import tsx scripts/wb03bs-benchmark.mts` (full clean run),
`--arms=a,b,c,d` (per-arm), `--evidence` (the receipt bundle).
