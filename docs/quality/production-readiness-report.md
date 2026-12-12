# Production-Readiness Report — reconciled at `5659982`

- **Audited commit:** `565998266ddbf00cec865bb0b390bfbca9659fc2` (main; merge of P2B narration-aware choreography integration, PR #92) · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13 — CI run `48877945127` re-verified against the Actions API; §2 verdicts re-checked at the current tree and hold; ledger: `reconciliation-2026-12-13.md`)
- **Supersedes:** none — this report *reconciles* the existing records (`docs/production-readiness.md`, the P6 Phase 0 audit, the P6 scoreboard, the P2B documents) against the current main; it is generated from the evidence inventory, not hand-written prose.
- **Vocabulary:** the P6 scoreboard's state machine (`RENDERED → MACHINE VERIFIED → AGENT INSPECTED → HUMAN REVIEWED → PRODUCTION APPROVED`).

## 1. Verified state at the audited commit

| Signal | Value | Source |
| --- | --- | --- |
| Hosted CI | run `48877945127` — 9/9 named jobs green (Typecheck·Lint·Unit, Production build, E2E, Docker production smoke, Money-path coverage, PostgreSQL integration, Clean-clone bootstrap, Release-gate governance, Secret scan) | GitHub Actions check-runs on the merge commit |
| Recorded batteries (merge commit message) | `test:compiled-stroke-ir` 22/22, `test:stroke-choreography` 26/26, `test:p2b-integration` 24/24, full unit suite 1150/1150 "on the exact tree" | commit `5659982` message |
| Registry | `LANE_CONTRACT_VERSION = 3`, 8 engine lanes, 3 overlays, per-lane `qualityCriteria[]` | `lane-contracts.ts` |
| CI coverage gap | `test:p2b-integration`, `test:compiled-stroke-ir`, `test:stroke-choreography`, `bench:stroke-choreography` registered in `package.json` but absent from `ci.yml` | verified this audit |
| Evidence addressability gap | P2B rendered A/B benchmark + advertisement/podcast goldens live under gitignored `validation/` with no committed tracked receipt | verified this audit |

## 2. Per-lane readiness verdicts (reconciled)

The scoreboard (`docs/demos/p6-production-evidence/SCOREBOARD.md`, maintained at the P6 Phase 1/2 + whiteboard style rebuild) is the verdict base; the P2B delta is applied.

| Lane | Final status | Ceiling evidence | What is missing for the next rung |
| --- | --- | --- | --- |
| whiteboard | **AGENT INSPECTED** | 44.7 s @1080p/24 acceptance sample (`docs/demos/p6-production-evidence/whiteboard/`), parity measured 30/30, full battery set, P2B integrated (24-check battery + rendered A/B mechanical proof) | human checklist unfilled (W-3); P2B visual superiority unproven (W-4/R-4); P2B batteries not CI-wired (W-1); tracked receipt missing (W-2) |
| graphics2d | **RENDERED** | committed golden 4 s @1080p/24 + s123 proof + design system | production-shaped sample; style-breadth review; parity |
| classic | **RENDERED** | committed golden 8.9 s @1080p/30 | production-shaped sample; human review; `narrative-coherence` un-measured |
| story | **RENDERED** | committed golden 14.8 s @1080p/30 + continuity/genre batteries | production-shaped sample; human review; `ai-painted-art` un-measured |
| character | **RENDERED** (smoke scale, declared) | committed golden 3 s @270p/24 + rig batteries + blind-rubric criterion | production-shaped sample; `native-sync` un-measured; movement vs. facial review |
| slides | **RENDERED** | committed golden 6 s @480×854/24 + PSNR battery (CI) | 16:9 production sample; `llm-deck-planner` un-measured; design review |
| advertisement | **RENDERED** | 15-check battery incl. real 10.3 s @1080p/30 render (CI) | commit-addressable golden receipt; realistic-brief sample; human review |
| podcast | **RENDERED** | 13-check battery incl. real 12.9 s @1080p/30 render (CI) | commit-addressable golden receipt; real multi-speaker sample; human review |

**Honest reading (binding):**
1. `RENDERED` verdicts are engine-proof through the real seams; most goldens are smoke-scale fixtures, not production-shaped briefs.
2. No lane has a human review; `PRODUCTION APPROVED` does not exist anywhere and cannot exist until one does.
3. Every provider-gated criterion is declared un-measured (`not-verified`), not silently passed — the governance job certifies the honesty of that recording.
4. P2B integration success proves order transformation + timing-envelope preservation, **not** viewer-perceived improvement; that claim awaits the blind A/B verdict.
5. The whiteboard acceptance sample's narration is a receipted synthetic slot (declared degradation), not the intended voice.

## 3. The four un-measured provider criteria (G4)

| Criterion | Lane | Declared state | Measurement requirement |
| --- | --- | --- | --- |
| `narrative-coherence` | classic | `not-verified` | live LLM narration runs + coherence rubric |
| `ai-painted-art` | story | `not-verified` | live image-provider art + continuity judgment |
| `native-sync` | character | `not-verified` | rig-provider path + phoneme-level comparison (five-shape swap is the declared current law) |
| `llm-deck-planner` | slides | `not-verified` | live deck planning + presentation-design review |

All four are **BLOCKED on the operator's provider-key/cost decision** (roadmap M5) — an environment fact, honestly recorded, not an application defect.

## 4. Outstanding verification categories (unchanged verdicts since the P6 audit)

1. **Real-provider voice** — no TTS-backed production sample at the current revision.
2. **Independent human review** — zero `HUMAN REVIEWED` records.
3. **Competitor comparisons** — the whiteboard VideoScribe/Doodly standard exists as a style driver; no scored comparison receipts.
4. **Staging operations** — restore drills and alert probes are CI-evidenced (P1.1 closed); continuous staging operations evidence remains an ops concern outside this report's scope.

## 5. What would change each verdict (per-lane next rung)

- whiteboard → `HUMAN REVIEWED`: complete the checklist on the acceptance sample; then the blind A/B verdict resolves the choreography claim.
- classic/story/slides/graphics2d/character → `AGENT INSPECTED`: production-shaped sample (M3) + recorded frame/motion inspection sweep.
- advertisement/podcast → `MACHINE VERIFIED` *with commit-addressable evidence*: tracked receipts for the battery-rendered goldens (M1 pattern extended).
- Any lane → `PRODUCTION APPROVED`: blinded human review per the lane rubric + honest limitations receipt + provider-gated criteria measured or explicitly deferred with the operator decision recorded.

## 6. Verdict and re-verification schedule

**Verdict at `5659982`:** engineering foundation strong and honestly instrumented; **no lane is production-approved; the repository's own state machine is respected everywhere**. The next evidence frontiers, in order: evidence closure + CI wiring (M1), whiteboard human gate + A/B verdict (M2), production-shaped samples across lanes (M3).

This report must be re-generated from the evidence inventory (receipts + scoreboard + CI check-runs) whenever: main advances by a merge that touches a lane's renderer or battery; a milestone in `engineering-roadmap.md` closes; or a provider-key decision lands. Regeneration is a docs commit — the receipts it cites are the audit trail.
