# Documentation index — the map of record

**Established:** 2026-12-13 (the repository-wide documentation audit — see
[`documentation-audit-2026-12-13.md`](audits/documentation-audit-2026-12-13.md)).
**Maintainer's law:** when a document's role changes, this index changes with it.

This is the entry point for finding documentation. It answers two questions
fast: **which document is authoritative for a subject**, and **which documents
are historical evidence** (dated receipts — read as records, never as current
instructions).

---

## The two-tier rule

1. **AUTHORITATIVE** — the current instruction, law, contract, or reference.
   Trust these for present-tense decisions.
2. **HISTORICAL** — completed-work evidence: stage receipts, gate records,
   benchmarks, decision records, superseded plans. Every one is a dated
   snapshot. They are the repo's audit trail (its "evidence discipline") —
   never delete, never re-execute, never read a frozen battery count as the
   current count.

`docs/archive/` holds the special case: superseded material kept purely for
engineering history, each with a rationale in
[`archive/ARCHIVE.md`](archive/ARCHIVE.md).

---

## Root-level documents

| Document | Tier | Owns |
|---|---|---|
| [`README.md`](../README.md) | authoritative | the product summary, quickstart, test map, doc index |
| [`SETUP.md`](../SETUP.md) | authoritative | local setup, accounts, providers, both DB modes |
| [`ARCHITECTURE.md`](../ARCHITECTURE.md) | authoritative | system architecture, current vs. target |
| [`DEPLOYMENT.md`](../DEPLOYMENT.md) | authoritative | the one deployment topology, provisioning, staging, migration runbook |
| [`SECURITY.md`](../SECURITY.md) | authoritative | security posture, requirements, audit findings |
| [`WHITEBOARD_ENGINE_DESIGN.md`](../WHITEBOARD_ENGINE_DESIGN.md) | authoritative | the whiteboard engine's laws, budgets, E-matrix |
| [`TASKS.md`](../TASKS.md) | historical | Stage 1–7 ledgers + the S1→S65 index + S47 integrity ledger (frozen) |
| [`worklog.md`](../worklog.md) | historical | the living receipt trail, Task 1→36 (through 2026-12-08 — see gaps §) |
| [`ROADMAP.md`](../ROADMAP.md) | historical | the Stages 1–7 + S-era programme record (banner added by the audit) |
| [`MASTER_PLAN.md`](../MASTER_PLAN.md) | historical | the original Nov 2026 programme (§5 pricing law is live engineering law) |
| [`RISK_REGISTER.md`](../RISK_REGISTER.md) | historical | the foundation-era risk register, all 55 closed |

## docs/ directory map

| Directory | Tier | What lives there |
|---|---|---|
| `architecture/` | authoritative | the multi-engine production architecture + roadmap; `decisions/` = programme ADRs 0001–0006 |
| `audits/` | mostly historical | THE receipt trail: S-series, W-series, phase receipts, one-time validation reports (incl. the 10 root reports relocated 2026-12-13) |
| `archive/` | archived | superseded-but-preserved plans (see `archive/ARCHIVE.md`) |
| `baselines/` | historical | baseline receipts (mostly non-markdown benchmark evidence) |
| `decisions/` | authoritative | project-level ADRs 0001–0003 (studio ownership, render artifact contract, whiteboard seams) |
| `demos/` | historical | demo evidence packages (explainer video, P6 production evidence) |
| `design/` | mixed | specs of record (mostly authoritative contracts; completed-programme records are historical) |
| `handoff/` | operational | deploy-fly.yml (the fly.io handoff artifact) |
| `hardening/` | historical | the 2026-11 security/production hardening close-out |
| `plans/` | historical | the create-render journey map (all G1–G8 gaps since implemented) |
| `quality/` | authoritative | the CURRENT quality/benchmark governance programme (M0–M5 ladder, benchmark spec, capability map, readiness report) |
| `reference/` | authoritative | the stock-library reference (footage + photo lanes) |
| `research/` | historical | research records that fed implemented designs |
| `roadmap/` | historical | the S162–S185 commissioning programme ledger (code-complete; programme closed) |
| `runbooks/` | authoritative | operational procedures (backup, staging, blind vote, scene editing, self-host providers, eval kits) |
| `uiux/` | authoritative | `DESIGN_SYSTEM.md` — THE design system of record (+ baseline receipts) |
| `whiteboard/` | mixed | whiteboard-lane programme records: current design contracts + completed-phase receipts; `research/` = the M0 research package (provenance registry, adoption matrix, baseline, workspace UX spec) |

## Subject → source of truth

| Question | The authoritative answer lives in |
|---|---|
| How do I run this locally? | `SETUP.md` |
| How is the system built? | `ARCHITECTURE.md` |
| How is it deployed / staged / released? | `DEPLOYMENT.md` + `docs/runbooks/staging.md` |
| What are the security requirements? | `SECURITY.md` + `docs/audits/external-security-review-2026-11-17.md` |
| What are the UI laws? | `docs/uiux/DESIGN_SYSTEM.md` (+ `docs/design/tf-naming-policy.md` for the CI-enforced naming law) |
| What are the whiteboard engine's laws? | `WHITEBOARD_ENGINE_DESIGN.md`; W-track + later evolution: `docs/design/s120-2d-animation-roadmap.md`, `docs/design/whiteboard-videoscribe-reconciliation.md`, `docs/whiteboard/*` |
| What is the CURRENT engineering programme? | `docs/quality/engineering-roadmap.md` (the M0–M5 ladder) |
| What is the whiteboard's visual-quality verdict and its single next fix? | `docs/whiteboard/m0-production-quality-audit-2026-12-14.md` (§7.7 gates: M4/M8 fail; §10: R1 = hand visual-mass law is the one next target) |
| What third-party material may the whiteboard lane use, and how are techniques adopted independently? | `docs/whiteboard/research/third-party-provenance.md` (the registry of record) + `technique-adoption-matrix.md` + `independent-implementation-proposal.md` |
| Where is the whiteboard M0 research baseline and the eight-page workspace UX spec? | `docs/whiteboard/research/m0-research-baseline-2026-12-14.md` + `whiteboard-workspace-ux-spec.md` |
| What can the repo prove it does? | `docs/quality/repository-capability-map.md` + `docs/quality/production-readiness-report.md` |
| What's the benchmark spec? | `docs/quality/video-production-benchmark.md` + `benchmark-test-plan.md` |
| What gates must release pass? | `docs/production-readiness.md` (CI-enforced) + `docs/runbooks/whiteboard-blind-vote.md` |
| What was done, stage by stage? | `worklog.md` (Task 1→36), `TASKS.md` (S1–S65), `docs/roadmap/master-product-roadmap.md` (S162–S185), `docs/audits/*` (per-stage receipts) |
| Where do character rigs stand? | `docs/design/s125-character-rig.md` (contract) + `docs/audits/s125-character-rig.md` (receipt) |
| What engines exist / how are they wired? | `docs/architecture/multi-engine-production-architecture.md` + its ADRs |
| What are the import/license laws? | `docs/audits/external-six-repo-reception.md` + `docs/design/s126-import-lane.md` + `docs/design/s121-integration-roadmap.md` |
| Is X currently broken / open? | `docs/quality/lane-gap-analysis.md` (the current gap ledger) |

## Known gaps and cautions (honest register)

- **The receipt trail forked at 2026-12-08.** `worklog.md`'s last entry is
  Task 36; the newer programmes (the M0 quality merge, M1, the dashboard
  arc, G3 photo-real-hand) record their receipts in `docs/quality/` and
  `docs/audits/` instead. Read the trail in order: `worklog.md` → the
  `docs/audits/` dated receipts → `docs/quality/`.
- **A code-referenced audit doc is missing (narrowed 2026-12-14: PR #100
  merged).** `docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md` is
  cited by `src/lib/ibismuh/whiteboard/compiled-stroke-ir.ts`,
  `scripts/test-compiled-stroke-ir.mts`, and
  `docs/whiteboard/stroke-choreography-design.md` §1 (which self-records the
  gap) — the file was never committed to `main` under that working title.
  The audit content it refers to now lives on `main` as
  [`whiteboard/m0-production-quality-audit-2026-12-14.md`](whiteboard/m0-production-quality-audit-2026-12-14.md),
  landed by PR #100 (merged 2026-12-13T19:37:24Z, merge `7788394b`). The
  residual gap is cosmetic only: code comments still cite the working title.
  Read the 2026-12-14 file as the authoritative M0 audit; the 2026-12-11
  name is a historical alias, not a missing document.
- **ADR numbering namespaces.** `docs/decisions/0001–0003` (project level)
  and `docs/architecture/decisions/0001–0006` (programme level) reuse numbers
  — always cite ADRs by full path.
- **Point-in-time traps.** Battery counts (960 → 1150+ across the S-series),
  CI job counts, route censuses, and roadmap statuses inside historical
  receipts are frozen snapshots. `docs/quality/` files are anchored at
  `5659982`/`de44cc3e` and their own regeneration law governs refreshes.
- **Human gates are open by design.** No `HUMAN REVIEWED` status exists
  anywhere yet: the blind re-scores, the whiteboard P5 checklist, and the
  release composite remain pending human sessions — the machinery is
  documented, the verdicts honestly absent.
- **The whiteboard M0 research package (2026-12-14) is research, not
  implementation.** Its technique proposals (P1–P8) and the eight-page
  workspace UX spec are scheduled, unimplemented designs (docs-only
  milestone); do not read them as shipped capability.
- `docs/audits/legacy-identity-rename-audit.md` describes the repository
  layout as of 2026-11-25; the 2026-12-13 audit has since moved ten
  root-level reports into `docs/audits/` (each with a relocation note).
