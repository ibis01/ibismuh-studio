# Anchor Reconciliation — 2026-12-13 (M0 governance, docs-only)

- **Purpose:** one commit-qualified record binding every `docs/quality/` claim to the
  right commit. The audit's own forbidden-move list names the failure mode this file
  exists to prevent: "trust stale audit anchors or commit messages instead of
  rechecking the current remote HEAD."
- **Current remote HEAD** (re-verified 2026-12-13 through two independent channels —
  a local `git fetch` of `origin/main` and the GitHub commits API):
  `de44cc3ecd675c846ad28f7e6a5b6e5ea3cf1023` — main, merge of PR #93 (docs-only:
  7 files, 682 insertions, all under `docs/quality/`).
- **Prior audit commit:** `565998266ddbf00cec865bb0b390bfbca9659fc2` — main, merge of
  PR #92 (the P2B narration-aware choreography integration). It **remains the
  historical baseline** for every capability/coverage claim in this directory: the
  audit ran there, and the only tree change since is the audit's own documentation
  (verified: `git diff --stat 5659982..de44cc3e` touches only `docs/quality/`).
- **Merge context** (verified from the GitHub PR API, 2026-12-13):
  `0989bff` → PR #91 (dashboard) → `a595444` → PR #92 (P2B, merged
  2026-12-11T21:19:07Z) → `5659982` → PR #93 (docs, merged 2026-12-12T06:43:36Z) →
  `de44cc3e`. Open at reconciliation time: PR #94 (K0 Ken Burns audit, docs-only,
  **unmerged** — no bearing on any claim below).
- **Receipts and CI run IDs by commit:** hosted CI run `48877945127` (run #443,
  event `push`, branch `main`, head `5659982`, conclusion `success`) belongs to
  `5659982` — re-verified against the GitHub Actions API on 2026-12-13. The battery
  baselines (`test:compiled-stroke-ir` 22/22, `test:stroke-choreography` 26/26,
  `test:p2b-integration` 24/24, full unit suite 1150/1150, `tsc --noEmit` 0,
  lint 0) belong to the `5659982` merge record (commit message and
  `docs/whiteboard/p2b-m0-baseline-2026-12-12.md` §4). No lane-touching code has
  merged since, so that evidence set carries over to `de44cc3e` unchanged.

## Claims re-checked at `de44cc3e` (2026-12-13)

| Claim (source) | Re-check method | Result |
| --- | --- | --- |
| CI gap: `test:p2b-integration`, `test:compiled-stroke-ir`, `test:stroke-choreography`, `bench:stroke-choreography` absent from `ci.yml` (capability map §5, gap W-1) | re-grepped `.github/workflows/ci.yml` | **holds** — zero matches |
| 8-lane closed registry, `LANE_CONTRACT_VERSION = 3`, overlays incl. `islamic-history` (benchmark §2, capability map §1) | re-grepped `lane-contracts.ts` | **holds** |
| The four P2B scripts registered in `package.json` (capability map §5) | re-read `package.json` scripts | **holds** |
| Node law `>=24` (test plan §3; drift D-3) | `.nvmrc` = `24`; `engines.node` = `>=24.0.0`; ci.yml `node-version: 24` ×7 | **holds**; the three stale `ARCHITECTURE.md` "Node 20" references remain, labeled under D-3 below |
| Module paths cited by the capability map (`planners/documentary.ts`, `advertisement/planner.ts`, `podcast/planner.ts`, `shorts.ts`, `asset-intelligence.ts`, `evidence/receipt.ts`, the `s55-*.mts` probes) | re-listed | **hold** |
| `docs/baselines/` tracked receipts; P2B tracked receipt still missing (gaps W-2/X-3) | re-listed `docs/baselines/` | **holds** |
| CI run `48877945127` green at `5659982` (readiness report §1) | GitHub Actions API fetch | **verified** (run #443, `success`) |
| PR #92 attribution for the P2B merge (readiness report header, gap D-2) | GitHub PR API fetch | **verified** (`merged: true`, 2026-12-11T21:19:07Z) |

## What changed on this branch (docs-only)

1. The `docs/quality/` spec headers carry the re-verification anchor; this file is
   the ledger.
2. **D-1 closed:** the P2B design record's §6/§7 "CI steps registered" claims are
   reworded in place — **no document claims CI coverage that does not exist.**
3. **D-2 closed:** both P2B documents carry the merge/commit reconciliation note.
4. **D-3 / D-5 labeled:** the Node law and the current-status pointer are recorded
   HERE; the in-place `ARCHITECTURE.md` / `docs/production-readiness.md` edits are
   scheduled for M1, riding M1's full battery run.
5. **D-4 / X-2 deferred** per the governing roadmap (M1 src-comment edit; M3
   manifest consolidation) — status recorded in `engineering-roadmap.md` §4.
6. **New:** `docs/quality/workflow-contracts.md` — the product-layer governance
   publication (the eight user-facing creative workflows as contracts composed above
   the closed lane registry; the workflow receipt shape; the stage lifecycle).
   Definition only — the typed registry is a later implementation milestone and
   must be validated against real files/tests with the `test:lane-drift` discipline.

## M0 governance exit-criteria check

| Criterion | State |
| --- | --- |
| A clean clone identifies the current audit commit | **yes** — every header names `de44cc3e`; this file states the full SHA |
| No document claims P2B CI coverage that does not exist | **yes** — D-1 reworded; every other CI claim re-checked |
| The workflow registry does not expand the eight engine lanes | **yes** — `workflow-contracts.md` composes lanes; `LANE_ORDER` untouched |
| Each workflow has a named contract, host-lane policy, rubric, fallback policy | **yes** — `workflow-contracts.md` §3 |
| No production code needed for the governance exit | **yes** — the branch diff is docs/markdown only |

## Regeneration law

This ledger must be re-generated (a docs commit) whenever main advances by a merge
that touches a lane's renderer, battery, or CI workflow — or when a milestone in
`engineering-roadmap.md` closes. The receipts it cites are the audit trail.
