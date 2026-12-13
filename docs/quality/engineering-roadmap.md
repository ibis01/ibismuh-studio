# Engineering Roadmap — order of work, standing laws, and forbidden moves

- **Audited commit:** `5659982` · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13 — ledger: `reconciliation-2026-12-13.md`)

## 1. Standing laws (unchanged by this program)

1. **No new engines.** The eight-lane registry is closed; new production types are overlays, disciplines, or delivery profiles on existing lanes.
2. **The timing kernel is frozen.** `timing.ts` and `beatSceneEvents` (`beat-plan.ts:984`) remain the single scheduling truth; choreography prepares geometry, narration stays authoritative.
3. **Share execution infrastructure; do not share creative semantics** unless lanes genuinely have compatible production requirements (registry v2 decision).
4. **A criterion without an enforcing battery is a documentation bug, not a gate** (ADR 0006); provider-gated criteria stay honestly `not-verified`.
5. **Evidence lives on the remote, not in a working tree** — every gate closes with commit-addressable evidence (the P2B reconciliation law).
6. **Feature discipline:** docs-first for quality work; production code changes only with a passing battery and a receipt.

## 2. Milestone ladder

M0 — this audit (closed with the `docs/quality/` specification, no production code touched).

### M1 — Evidence closure (P0 items R-1, R-2, R-6)
- Reconcile the P2B documents (`lane-gap-analysis.md` D-1, D-2) and the mechanical drift set (D-3 ARCHITECTURE.md Node references, D-4 podcast overlay note, D-5 readiness-doc pointer).
- Add the tracked, commit-qualified P2B receipt (rendered benchmark: fixture hash, plan fingerprint, output hashes, ffprobe, commands) under `docs/baselines/`.
- Wire `test:p2b-integration`, `test:compiled-stroke-ir`, `test:stroke-choreography` into CI `check`, plus a bounded render step (or a separate render-evidence job with pinned toolchain) that uploads MP4/frames/ffprobe as artifacts; add the drift assertion (every registered `test:*`/`bench:*` script appears in CI or a documented exclusion list).
- **Exit gate:** P2B code cannot merge green without its batteries having run in CI; a clean clone contains the tracked receipt with `renderedAtCommit` = the audited commit.

### M2 — Whiteboard human gate + A/B verdict (P0/P1 items R-3, R-4)
- Complete `docs/whiteboard/p5-human-visual-review-checklist.md` on the 44.7 s acceptance sample → first `HUMAN REVIEWED` status.
- Run the A/B visual protocol (`benchmark-test-plan.md` §6) → blind verdict recorded in the scoreboard.
- **Exit gate:** the choreography superiority claim is either supported by blinded scores or retired; the scoreboard row moves accordingly.

### M3 — Production-shaped samples, all lanes (P1 item R-5)
- Render the simple-tier brief per lane (§2 of the test plan), then intermediate as receipts allow; commit tracked receipts + frame captures.
- Fix manifest under-reporting (X-2) in the same phase so the manifest and reality agree.
- **Exit gate:** every lane's T3 slot filled with a commit-qualified receipt.

### M4 — Parity + delivery (P2 items R-7, R-8)
- Port the preview≡export parity battery beyond whiteboard (classic/story first — they share the compositor; then graphics/character/slides; advertisement/podcast ride the graphics substrate).
- Land the shorts/delivery benchmark on one host sample.
- **Exit gate:** parity `NOT VERIFIED` retires lane by lane; delivery claims become receipt-backed.

### M5 — Provider-backed measurement (P2 item R-9 — **operator decision required**)
- Configure provider keys (the §13.8 cost decision), measure the four `not-verified` criteria with live runs, record receipts labeled provider-run.
- **Exit gate:** each criterion becomes measured, or the deferral is recorded with the decision that caused it.

## 3. Relationship to existing programs

- **P6 Production-Evidence program:** its Phase 3 (per-lane samples) and Phase 4 (parity + manifest consolidation) are absorbed as M3 and M4 here; the scoreboard stays the verdict surface.
- **P2B whiteboard program:** M1 + M2 are exactly its outstanding closure items (evidence governance + CI + human review), executed before any further whiteboard feature work.
- **`docs/production-readiness.md` (P0.x):** closed; its governance job (`release-gate.mts`) continues enforcing honest statuses and will also police the new tracked receipts.
- **Stock-footage asset pipeline (the prior review's P3):** remains **additive and deferred** — it starts only after M2, because no rendering feature outranks evidence closure, and it must reuse `asset-intelligence.ts` decisions, the media ledger, and the declared-source manifest law (stock/generated/uploaded/fallback, no silent replacement).

## 4. Drift-repair backlog (mechanical, exact locations)

| Item | Location | Action | Status (2026-12-13, `chore/m0-governance-reconciliation`) |
| --- | --- | --- | --- |
| D-1 | `docs/whiteboard/p2b-integration-design.md:158,186` | reword CI-registration claims to match reality (or land M1 first and update to "wired as of run X") | **closed** — reworded in place; the inaccurate "CI steps" claims now carry the correction |
| D-2 | both `docs/whiteboard/p2b-*.md` headers | add reconciliation note: merged at `5659982` (PR #92), CI run `48877945127` 9/9 | **closed** — reconciliation notes added; the run was re-verified against the Actions API |
| D-3 | `ARCHITECTURE.md:40,113,261` | Node 20 → Node 24 (per `engines.node`) | **labeled, in-place edit scheduled M1** — the Node law (`>=24`, `.nvmrc` 24, ci.yml `node-version: 24`) is recorded in `reconciliation-2026-12-13.md`; the three stale references remain until the M1 edit rides M1's battery run |
| D-4 | `lane-contracts.ts` podcast overlay note | scope the note to the classic-lane direction profile; reference the engine lane | **deferred to M1** — a src edit; rides M1's full battery run per the docs-first law |
| D-5 | `docs/production-readiness.md` | add current-status pointer (P6 audit, scoreboard, `docs/quality/`) | **labeled, in-place edit scheduled M1** — the current-status pointer lives in `reconciliation-2026-12-13.md` until the M1 edit |
| X-2 | `docs/baselines/mp7-lane-manifest-2026-11-28.json` | register the advertisement/podcast battery-rendered goldens; de-duplicate the character entry | **deferred to M3** — a tracked receipt is not edited in a docs-only pass; consolidation rides the M3 sample receipts |

## 5. Decision points reserved to the operator

1. **Provider keys and cost** (unblocks T6 everywhere): which providers, which budget, which lanes first.
2. **Human reviewers**: who reviews, under which rubric training, with what agreement threshold.
3. **Competitor anchor set** per lane (whiteboard's is already established; others optional).
4. **Stock-footage start** (after M2): provider-neutral contract approval before any adapter code.

## 6. Forbidden moves (explicit)

- Starting another rendering engine or a whiteboard rewrite before M2 closes.
- Editing `timing.ts`/`beat-plan.ts` scheduling behavior.
- Adding a lane, or relabeling an overlay/profile as a lane, to inflate coverage.
- Claiming `HUMAN REVIEWED` or `PRODUCTION APPROVED` without the corresponding human record.
- Committing large benchmark media to git instead of artifacts + tracked receipts.
- Letting a benchmark "pass" stand in for an un-measured provider criterion.
