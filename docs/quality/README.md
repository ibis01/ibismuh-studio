# Quality Benchmark System — Eight-Lane Master Specification

See the [21 December Studio checkpoint](studio-review-2026-12-21.md) for the combined review branch and open human review.

- **Program:** M0 — Eight-Lane Quality Benchmark Audit (docs-only, no production code)
- **Audited commit:** `565998266ddbf00cec865bb0b390bfbca9659fc2` (main, merge of P2B narration-aware choreography integration — PR #92)
- **Re-verified at:** `de44cc3ecd675c846ad28f7e6a5b6e5ea3cf1023` (main, 2026-12-13) — the only main advance since the audit is this directory's own docs merge (PR #93, docs-only, 682 insertions across 7 files); every coverage/capability claim below was re-checked at that tree and holds. Ledger: [`reconciliation-2026-12-13.md`](./reconciliation-2026-12-13.md)
- **Adopted:** 2026-12-12
- **Governing precedent:** ADR 0006 (per-engine quality gates), `docs/demos/p6-production-evidence/SCOREBOARD.md` (evidence state machine), `docs/production-readiness.md` (governance roadmap)

## What this directory is

The unified quality specification for every production type Ibismuh Studio can
produce. It exists so that "is this lane production-ready?" has one
answerable, evidence-backed definition instead of a per-conversation guess.
It consolidates the existing benchmark infrastructure — it does not replace
any battery, golden, or receipt.

## The one-line law

A production type may be called production-ready only when its intended
workflow has a real rendered sample, technical validation, lane-specific QC,
appropriate human review, and an honest limitations receipt. A fallback render
proves the declared degradation path works — never that the intended
provider-backed capability is production-ready.

## Document index

| Document | Question it answers |
| --- | --- |
| [`video-production-benchmark.md`](./video-production-benchmark.md) | What does "professional output" mean per production type, and which gates decide it? |
| [`repository-capability-map.md`](./repository-capability-map.md) | What exists today: engines, seams, batteries, goldens, CI coverage, evidence storage? |
| [`lane-gap-analysis.md`](./lane-gap-analysis.md) | Which evidence classes are missing per lane, and what is the drift register? |
| [`benchmark-test-plan.md`](./benchmark-test-plan.md) | How are benchmark videos produced, captured, receipted, and blind-reviewed? |
| [`engineering-roadmap.md`](./engineering-roadmap.md) | In which order do we close the gaps, and what stays forbidden? |
| [`production-readiness-report.md`](./production-readiness-report.md) | What can honestly be claimed at the audited commit, per lane? |
| [`ken-burns-k0-audit.md`](./ken-burns-k0-audit.md) | How does the Ken Burns camera system actually work, and what is verified vs missing? (K0 audit @ `de44cc3e`) |
| [`ken-burns-baseline.md`](./ken-burns-baseline.md) | Which camera tests/benchmarks/goldens exist, what did they record, and how is it reproduced? |
| [`ken-burns-improvement-roadmap.md`](./ken-burns-improvement-roadmap.md) | In which order do K1–K5 camera improvements land, and what gates each step? |
| [`workflow-contracts.md`](./workflow-contracts.md) | How do the eight user-facing creative workflows compose lanes, disciplines, overlays, and delivery profiles — and what does each contract promise? |
| [`reconciliation-2026-12-13.md`](./reconciliation-2026-12-13.md) | Which commit does each claim belong to, and what was re-checked at the current HEAD? |

## Relationship to existing programs

- **P6 Production-Evidence program** (`docs/audits/2026-12-11-p6-phase0-production-evidence-audit.md` + the scoreboard) supplies the evidence vocabulary and the per-lane verdicts. This directory generalizes it into a specification and keeps the scoreboard as the living verdict surface.
- **ADR 0006** supplies the gate architecture: declared criteria, enforcing batteries, blinded human evaluation, honest `NOT VERIFIED`. Nothing here introduces a generic weighted score — that is explicitly rejected by ADR 0006.
- **`docs/production-readiness.md`** remains the governing reliability roadmap (P0.1–P1.2 closed; P2 opened at S109). This directory governs *creative output quality*, which the reliability roadmap deliberately does not cover.
- **The P2B whiteboard program** (`docs/whiteboard/p2b-*.md`) supplies the newest integration evidence. Its open items (CI registration drift, tracked receipt, human visual review) are tracked in [`lane-gap-analysis.md`](./lane-gap-analysis.md).

## Reading order for a new contributor or agent

1. This README.
2. `video-production-benchmark.md` §2 (the taxonomy) — before touching any lane, so overlays are not mistaken for engines.
3. `repository-capability-map.md` — before claiming any capability exists.
4. `lane-gap-analysis.md` — before planning work, so effort lands on measured gaps.
5. `benchmark-test-plan.md` — before rendering any benchmark video.
6. `engineering-roadmap.md` — before writing any code.
7. `production-readiness-report.md` — before making any readiness claim.
