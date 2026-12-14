# `e2/` — THE research harness (disposition record, audit §1.4 → §10 R6)

**Status: DESIGNATED research harness — not a production renderer.**

This directory is a complete second whiteboard engine (own schemas, animator
`evaluateFrame`, composer, rasterizer, encoder, renderer, sample project).
The M0 production-quality audit (`docs/whiteboard/m0-production-quality-audit-2026-12-14.md`,
§1.4) verified at the audited SHA that `e2/` is imported **only** by the
three harness scripts below and is **not wired into any production route or
queue handler** (`SOURCE_VERIFIED`). Production whiteboard rendering goes
exclusively through `whiteboard/render.ts`, called from `video-jobs.ts`.

## The disposition (audit §1.4 option (b), §10 item R6)

Rather than archiving the directory, `e2/` is explicitly designated the
**research harness** with a boundary test — `scripts/test-whiteboard-e2-boundary.mts`
(`npm run test:whiteboard-e2-boundary`, member of the local `check` chain)
— that fails if:

1. any production file under `src/` references `whiteboard/e2` (the wall);
2. the importer set drifts off the exact allowlist below;
3. a harness script dies or stops exercising the engine;
4. this record goes missing or stops stating the disposition.

## The only sanctioned importers (allowlist, exact)

- `scripts/render-sample-whiteboard-e2.mts` — the sample-project renderer
- `scripts/render-validation-run.mts` — the validation-run renderer
- `scripts/test-whiteboard-e2.mts` — the harness battery (`test:whiteboard-e2`)

Nothing else may reference this directory. A new importer is a boundary
breach and the battery fails with the offending file and lines. If the
research harness is ever retired instead, the disposition must be rewritten
and this README removed in the same commit — a dead README is drift too.

## Mission provenance

- Designated in mission M1 (drawing authenticity), next slice, 2026-12-14 —
  branch `feat/m1-p1-stroke-refinement-2026-12-14`, PR #103.
- Governing documents: the M0 audit §1.4 (the `e2/` question) and §10 (R6,
  "`e2/` disposition: archive or boundary-test"); the reconciliation ledger
  `docs/quality/reconciliation-2026-12-14.md` names R6 parallel-safe in the
  mission ladder.
