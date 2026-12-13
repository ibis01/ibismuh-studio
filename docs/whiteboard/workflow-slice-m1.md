# Whiteboard production workflow — M1 slice receipt

**Commit:** `8d6c39ef` on `feat/whiteboard-production-workspace` (base `de44cc3e` = main)
**Lane / workflow:** `whiteboard` lane (the closed engine lane — untouched); the additive production workflow `brief → script → storyboard → visuals → audio → editor → review`
**Date:** 2026-12-13 · **Renderer/lanes modified:** none — the timing kernel, the compiled Stroke IR, stroke choreography, the render path and the QC battery are untouched.

## What shipped (17 files, +2997/−9)

| Concern | File |
| --- | --- |
| Persistence (2 models + postgres migration + sqlite mirror) | `prisma/schema.prisma`, `prisma/migrations/20261213120000_whiteboard_workflow_stage_state/migration.sql`, `prisma/schema.sqlite.prisma` |
| The pure state machine (statuses, modes, approvals, scoped invalidation, fingerprints) | `src/lib/ibismuh/whiteboard/workflow.ts` |
| Server-derived artifacts + Prisma store + guards | `src/lib/ibismuh/whiteboard/workflow-store.ts` |
| The declared deterministic draft | `src/lib/ibismuh/whiteboard/workflow-fallback.ts` |
| Thin API (`GET` view + 8 actions) | `src/app/api/videos/[id]/whiteboard/workflow/route.ts` |
| Guided-mode guards on the EXISTING endpoints | `script/route.ts`, `storyboard/route.ts`, `whiteboard/scaffold/route.ts` (+ outcome recording), `voiceover/route.ts`, `whiteboard/render/route.ts` |
| The eight-section workspace shell | `src/components/ibismuh/whiteboard/workflow-panel.tsx`, `src/components/ibismuh/production-workspace.tsx` (mount) |
| Tenant scoping registry | `src/lib/ibismuh/tenant-db.ts` |
| The battery | `scripts/test-whiteboard-workflow.mts` + `package.json` (`test:whiteboard-workflow`) |

## Test results (exact commands, this tree)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | clean (0 errors) |
| `npm run lint` | clean (exit 0) |
| `npm run test:whiteboard-workflow` | **59 passed, 0 failed** |
| `npm run test:compiled-stroke-ir` | **22 passed, 0 failed** |
| `npm run test:stroke-choreography` | **26 passed, 0 failed** |
| `npm run test:p2b-integration` | **24 passed, 0 failed** |
| `npm run test:tenant-registry` | PASS (exit 0 — the new models are registered in `ORG_SCOPED_MODELS`) |
| `npm run test:tenant-isolation` | PASS |
| `npm run test:journey-ux` | 9 passed, 0 failed |
| `npm run test:data-states` | 16 passed, 0 failed |
| `npm run test:whiteboard-smoke-render` | 7 passed, 0 failed |

## Rendered evidence (the existing render path, unchanged, re-proven on this tree)

`node --import tsx scripts/wb-p2b-render-benchmark.mts` (the main-branch name of `bench:p2b-render`):

- **PASS** — 194/194 frames per arm, every equality invariant IDENTICAL (claim-keys, first-start instant, span-end 8077 ms, duration multiset, frames equal).
- Output hashes (recomputed after the run): arm A `9bf4d13f85b84943c00800f1383018d8c9f32da68418fa32088ba97941302335`, arm B `1bb2860a6bec9957087e17dda49ff250fc54e2abc5203efad569c0f5cebd9f98` — **byte-identical** to the tracked, commit-qualified receipt on `chore/m1-evidence-closure` (`docs/baselines/wb-p2b-render-benchmark-b159934.json`), which carries the fixture hash (`cd4a500a…` raw=sanitized SVG sha256) and the plan fingerprint (`5a2e62e6…`).
- FFprobe summary: h264, 1280×720, 24/1 fps, 194 frames, 8.083333 s (both arms).
- Artifacts: `validation/wb-p2b-benchmark/` (gitignored; large MP4s stay untracked per the evidence law).

## Fallback / provider state (honest ledger)

- The **script stage** ships a deterministic ZERO-AI draft (`workflow-fallback.ts`, byte-deterministic, refuses to overwrite an existing script). The battery records it with `fallbackUsed: true` + the plain-language note; the UI labels it "deterministic draft". The AI path is the EXISTING script job (202 + poll) — no new provider, no new cost.
- The **visuals stage** default is the engine's native rule-table planner ($0, deterministic, declared in the artifacts as `planner: "native (deterministic rule-table planner)"`); the LLM planner rides its own report unchanged.
- The **audio stage** fallback (no TTS key) is DECLARED: `timingSource: estimate` semantics with the note rendered in the panel and the review ledger. No silent substitution anywhere.
- Provider-backed quality is NOT claimed anywhere in this slice.

## Known limitations

1. `test:whiteboard-workflow` is **registered but not CI-wired** on this branch — no ci.yml change was made here (the CI half of the evidence program lives on `chore/m1-evidence-closure`, PR #96). When the drift assertion lands with #96, this battery must join the check chain or the exclusion table.
2. The script stage's AI outcome is recorded by the panel after the 202 job lands (polling `GET /api/videos/{id}`), not by the job body itself — the job body remains workflow-unaware by design (the same async pattern as storyboard/voiceover/render).
3. Human visual review of the rendered output is **PENDING** — nothing in this slice may be labelled `HUMAN_REVIEWED` or `PRODUCTION_APPROVED` (M2 owns the blinded review gate).
4. The editor section records preview outcome + approval; per-scene camera/stroke controls remain in the existing Whiteboard Studio (intentional reuse — no second editor).
5. `schema.sqlite.prisma` is regenerated from `schema.prisma` by `npm run db:sync-sqlite` — it must never be hand-edited (the repo's own drift law).

## Next milestone

Milestone 2 (production-stage UX depth: scene cards with objective/transition/source references, selected-section regeneration, revision-history UI, keyboard map) — after the vertical slice is reviewed.
