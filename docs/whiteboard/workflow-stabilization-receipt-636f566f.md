# Whiteboard production workflow — PR #97 stabilization receipt

**Commit:** `636f566f` (the stabilization tip; commits `6cef90ea` → `b9927c4e` → `636f566f` on `feat/whiteboard-production-workspace`, base `b6b9e8b2` = the M1 slice head, merge-base with `main` = `de44cc3e`)
**Branch:** `feat/whiteboard-production-workspace` · **PR:** #97 (no merge performed from this side)
**Date:** 2026-12-13 · **Renderer/lanes modified:** none — the timing kernel, beat-plan, compiled Stroke IR, stroke choreography, the shared render kernel, preview/export parity, the durable queue, the media ledger and every existing evidence receipt are untouched (proven byte-identical below).

## 1. Defects fixed

| # | Defect | Fix |
| --- | --- | --- |
| 1 | CI failure — `text-[10px]` chip at `workflow-panel.tsx:322`, the only sub-12px utility in the tree (`test:typography-scale` red) | `text-xs` (the 12px floor); the rule untouched |
| 2 | The API route forwarded client `extraArtifacts` (forged artifact metadata) into stage outputs | Rejected outright — `wb_artifacts_client_rejected` (400) |
| 3 | Client-authored fallback notes + `providerUsed` entered the ledger (forged provenance) | Declared fallback contracts (`WB_FALLBACK_CONTRACTS`); mismatched notes → `wb_fallback_undeclared`; client provider claims rejected at the route and ignored in the store |
| 4 | No required-artifact validation — a stage could go READY with empty/incomplete outputs | `validateStageArtifacts` per stage; missing/invalid → `wb_artifact_missing` / `wb_artifact_invalid` (409) |
| 5 | Review could become READY on an unvalidated/QC-failed render | Render-validation law: `hasVideo` + measured duration + QC ≠ fail, else BLOCKED — never READY |
| 6 | Async outcomes were recorded by the client after polling; no job/stage/revision binding | Dispatch-time job bindings (`jobBindings`) + the `onJobFinished` hook records outcomes server-side, org re-verified; a late completion of a superseded revision is IGNORED with a revision-log note |
| 7 | Double-recording (hook + client) bumped phantom revisions | Idempotent record: an identical READY outcome is a no-op |
| 8 | `persist()` wrote 7 stage rows + the log non-transactionally — partial updates on failure | One transaction; a mid-transaction failure rolls back EVERYTHING (trigger-injection-proven) |
| 9 | Concurrent mutations silently overwrote each other (lost updates) | Optimistic concurrency: `stateVersion` guard inside the transaction → stable `wb_workflow_conflict` (409), both histories preserved, retry lands cleanly |
| 10 | Plain machine errors surfaced as HTTP 500 (`wb_workflow_unexpected`) | Typed mapping — stable 409 codes (`wb_workflow_not_ready` etc.) |
| 11 | Cross-org workflow/video/job pairings mutated the ledger | Explicit org equality → `wb_workflow_forbidden` (403); cross-tenant API reads 404 |
| 12 | A re-recorded stage kept its stale `approvedBy` (a revised output masquerading as approved) | A successful re-run clears the stage's own approval (must re-approve) |
| 13 | "Automatic production" was a mode flag with no executor | Approval-free staged execution coordinator (honest safe subset, see §6) |

## 2. Exact files changed (19 files, +2138/−158)

| Concern | Files (blob sha @ `636f566f`) |
| --- | --- |
| Typography + UX states | `src/components/ibismuh/whiteboard/workflow-panel.tsx` (`bb67cfc8`) |
| Pure machine: fallback contracts + artifact validation + approval-clearing | `src/lib/ibismuh/whiteboard/workflow.ts` |
| Store: transactions, version guard, contract fallbacks, job bindings, org checks | `src/lib/ibismuh/whiteboard/workflow-store.ts` (`5b64112d`) |
| Coordinator (approval-free staged execution) | `src/lib/ibismuh/whiteboard/workflow-coordinator.ts` (`e3f456a5`) |
| Route: client-metadata rejection, run-automatic, stable codes | `src/app/api/videos/[id]/whiteboard/workflow/route.ts` (`1745123a`) |
| Job-completion hook | `src/lib/ibismuh/jobs.ts` |
| Dispatch bindings on the EXISTING stage endpoints | `script/route.ts`, `storyboard/route.ts`, `voiceover/route.ts`, `whiteboard/render/route.ts` |
| Schema: `stateVersion` + `jobBindings` (additive) | `prisma/schema.prisma`, `prisma/schema.sqlite.prisma` (synced), `prisma/migrations/20261213150000_whiteboard_workflow_stabilization/migration.sql` (`99034a19`) |
| Baseline sentinel for the new migration (S60 tail law) | `scripts/migrate-stage2.mjs` |
| Batteries | `scripts/test-whiteboard-workflow.mts` (`e7293b6b`), `scripts/test-whiteboard-workflow-api.mts` (`7350942c`), `scripts/test-whiteboard-workflow-ui.mts` (`525e9131`) |
| Registration + CI | `package.json` (check chain), `.github/workflows/ci.yml` (`8e5819a2`) |

## 3. Migration / schema

ADDITIVE only: two nullable/defaulted columns on `WhiteboardWorkflow` (`stateVersion INTEGER NOT NULL DEFAULT 1`, `jobBindings JSONB`). No existing table or column touched; workflow-less videos behave exactly as before (optionality law re-proven by the battery). `prisma db push` (SQLite) succeeded; `npm run db:sync-sqlite` regenerated the mirror (never hand-edited); the migrate-stage2 baseline sentinel fingerprints `WhiteboardWorkflow.stateVersion` per the S60 tail law and the unit suite's drift guard passes.

## 4. Commands run and results (this tree, `636f566f`)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | clean (0 errors) |
| `npm run lint` | clean (0 errors — includes the no-non-null-assertion freeze) |
| `npm run test:typography-scale` | PASS — 0 sub-12px utilities across 706 files |
| `npm run test:whiteboard-workflow` | **121 passed, 0 failed** |
| `npm run test:whiteboard-workflow-api` | **21 passed, 0 failed** |
| `npm run test:whiteboard-workflow-ui` | **21 passed, 0 failed** |
| `npm run test` (the unit + regression suite) | **1150 passed, 0 failed** |
| `npm run test:compiled-stroke-ir` | 22 passed, 0 failed |
| `npm run test:stroke-choreography` | 26 passed, 0 failed |
| `npm run test:p2b-integration` | 24 passed, 0 failed |
| `npm run test:whiteboard-trace` | 25 passed, 0 failed |
| `npm run test:whiteboard-smoke-render` | 7 passed, 0 failed (real chromium render, 138 frames @ 24fps, 1896 KB) |
| `npm run test:tenant-registry` / `test:tenant-isolation` | PASS / PASS |
| `npm run test:journey-ux` / `test:data-states` / `test:ui-events` | 9/0, 16/0, 7/0 |
| `node --import tsx scripts/wb-p2b-render-benchmark.mts` | **PASS** — 194/194 frames per arm, span-end 8077 ms both arms, every equality invariant IDENTICAL |

## 5. Failure-injection results (real SQLite triggers)

- Mid-transaction stage-write failure (`RAISE(FAIL)` on the injected row): the whole mutation rejects; stateVersion, revision log and every stage row are EXACTLY as before; a clean retry lands. 
- Final guarded-write failure (sentinel in the revision log): the 7 stage writes that already succeeded ROLL BACK (version + revision unchanged). 
- Artifact-write-then-stage-write failure on `saveBrief`: the video-row topic write rolls back with the workflow write — no half-updated brief; retry saves cleanly. 
- Deterministic concurrent-writer injection (a trigger bumps `stateVersion` mid-persist): the loser gets `wb_workflow_conflict`, nothing written; the retry approves cleanly. 
- Concurrent races (Promise.allSettled): brief/outcome race, approval-vs-regeneration race — serialized success or a clean honest refusal (`wb_workflow_conflict` / `wb_workflow_not_ready`), the post-race state hydrates fail-closed-clean, the log stays append-only.

## 6. Automatic production — the honest scope

`runApprovalFreeStages` (the `run-automatic` action) is **approval-free staged execution — a safe subset, explicitly NOT complete Automatic production**. It runs script (declared deterministic draft when none exists) → storyboard → visuals (the engine's native rule-table planner seam) → audio (declared estimated-timing contract) in dependency order, reloading the authoritative persisted state before every stage, skipping already-recorded stages, re-running stale/failed stages, stopping on failed/blocked stages and — honestly — at the async-render boundary (`wb_awaiting_preview_render` / `wb_awaiting_final_render`), handing the completed first draft to the user. The provider-backed script job, the preview render and the final render remain async jobs on the EXISTING durable queue (no second job system). Every fallback is contract-declared; nothing failed can be marked successful. Remaining orchestration gap (documented, not hidden): no coordinator-driven spawn/wait of the async renders — that is M2 work on top of the existing queue.

## 7. Rendered evidence

- P2B render benchmark on this tree: arm A `9bf4d13f85b84943c00800f1383018d8c9f32da68418fa32088ba97941302335`, arm B `1bb2860a6bec9957087e17dda49ff250fc54e2abc5203efad569c0f5cebd9f98` — **byte-identical to the tracked M1 receipt** (`docs/baselines/wb-p2b-render-benchmark-b159934.json` on `chore/m1-evidence-closure`): the stabilization did not change one byte of the render kernel. FFprobe: h264 1280×720 24/1, 194 frames, 8.083333 s (both arms). Artifacts under `validation/wb-p2b-benchmark/` (gitignored per the evidence law).
- Whiteboard smoke render: 7/7 — 138 progressive-stroke frames @ 24 fps via the real chromium runtime.

## 8. Fallbacks exercised / provider state

- Script + storyboard: the deterministic draft recorded through the pinned contracts (`fallbackUsed: true`, `providerUsed: null`).
- Audio: the estimated-timing contract fallback (no TTS provider ran — declared, never silent).
- Visuals: the engine's native rule-table planner ($0, deterministic) — the DEFAULT path, recorded as planner provenance server-side.
- No provider-backed quality is claimed anywhere. No new provider, no new spend.

## 9. Human-review status — HONEST

**PENDING.** Nothing in this stabilization is `HUMAN_REVIEWED` or `PRODUCTION_APPROVED`. The review stage now REQUIRES a validated render (present + measured duration + QC not failed) before it can go READY_FOR_REVIEW, and the panel states that approval ≠ production-approved (the blinded review gate owns that). No approval was fabricated in tests or evidence.

## 10. CI status — EXACT

`test:whiteboard-workflow`, `test:whiteboard-workflow-api` and `test:whiteboard-workflow-ui` are now **wired into ci.yml's check job** (after the typography step) and into the `check` chain — the M1 slice's known limitation #1 ("registered but not CI-wired") is closed on this branch. **The CI run for commit `636f566f` had not been observed at the time of this receipt — that observation is the remaining gate** (the PR's checks page is the authority). The P2B render benchmark itself is NOT CI-wired on this branch; that wiring lives on `chore/m1-evidence-closure` (PR #96) and is tracked there — this branch does not claim it.

## 11. Remaining limitations

1. The CI run on `636f566f` must come back green before the stabilization is "done" (the workflow gates on its own CI, honestly).
2. The coordinator stops at async renders by design; full end-to-end automatic production (spawn/wait of provider + render jobs) remains future work on the existing queue.
3. Human visual review of rendered output is pending (M2 owns the blinded review gate).
4. The editor section records preview outcome + approval; per-scene camera/stroke controls remain in the existing Whiteboard Studio (intentional reuse — no second editor).
5. The P2B render benchmark stays outside this branch's CI (PR #96's program).
