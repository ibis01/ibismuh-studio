# IBISMUH STUDIO — IMPLEMENTATION REPORT

**Execution date:** 2026-12-06
**Audited baseline:** `2133409c54cd701add76ec62cc72f1e90ac8e726` (= origin/main at start; verified ancestor of fetched main)
**Final engineering HEAD (this work):** `df83e801a8c404d4abf8899404ab92b4d4b505af` (main, clean tree at the harness run)
**Environment:** Node v24.23.0 (satisfies the repo's `>=24` engines requirement), npm 11.21.3, git 2.47.3, ffmpeg/ffprobe 7.1.5, Linux x86_64. Dependencies installed with `npm ci` against the repository lockfile.

---

## 1. What was executed (per the controlled-implementation prompt)

| Phase | Scope | Status |
|---|---|---|
| 0 — Mandatory repository verification | fetch, ancestry check, env record, clean install, full baseline check chain BEFORE any modification | **Implemented and executed** |
| A — Security (billing webhook body) | documented byte cap before buffering/parsing, streaming enforcement, regression tests | **Implemented and tested** |
| B — Studio UX reliability | `/studio` failure states, keyboard operation, Playwright coverage | **Implemented and tested** |
| C — Exact-head rendering evidence | harness + representative renders + receipts | **Implemented; artifacts collected — see RENDER_VALIDATION_REPORT.md** |
| D — Audio verification | real-provider TTS attempt, loudness measurement, rights record | **Attempted; real-voice provider blocked by external provisioning — see AUDIO_VALIDATION_REPORT.md** |
| E — Quality improvements | evidence-first; no speculative engine work | **Deferred by design until C/D evidence is reviewed (honest "not implemented this pass")** |

## 2. Phase 0 — baseline evidence

- Fetched origin/main; `2133409c…` verified as the tip (and therefore an ancestor). Working tree clean after clone.
- First `npm run check` run was contaminated by a sandbox session env (`DATABASE_URL` pointed at an unrelated database outside the repo — the sandbox's own project DB). Preserved as evidence: `validation/phase0-baseline/check.log.contaminated-env-DATABASE_URL-mismatch` + `env-contamination-note.txt`. NOT a repository defect.
- Authoritative baseline (DATABASE_URL pinned to the repo's own SQLite file): **`npm run check` exit 0 — 2803 checks passed, 0 failed** at `2133409c`. Log: `validation/phase0-baseline/check.log`; receipt: `baseline-receipt.txt`; implementation map: `implementation-map.md` (produced before any source change).
- `validation/` is gitignored by the repo's own design (S62) — evidence binaries stay local; the reports and committed receipts carry the binding facts.

## 3. Phase A — security (commit `a6bced3`)

Verified defect: the public billing webhook buffered the entire request body (`req.clone().text()`) before any check.

Implemented (details in SECURITY_FIX_REPORT.md):
- `MAX_WEBHOOK_BODY_BYTES` (1 MiB, documented rationale) + `readWebhookBodyCapped` streaming reader in `src/lib/ibismuh/billing.ts`.
- Route-level two-layer gate (Content-Length header wall + mid-stream cap) preceding parse and signature verification; fail-closed auth story unchanged; no request bodies logged.
- 4 new tests in `scripts/test-billing.mts` (oversized+valid-signature → 413, headerless oversized stream → 413, no processed-event/dead-letter residue, in-limit signed → 200 regression pin, chunk-split UTF-8 signature pin). Suite result: **44 passed, 0 failed**.
- Full `npm run check` (typecheck, lint, ~80 suites) re-run after the phase: exit 0.

## 4. Phase B — studio UX reliability (commits `c5fdf94`, `df83e80`)

Verified defects (audit's priority UX finding) in `src/components/studio/studio-app.tsx`:
- project-list failure flowed into the "No projects yet" lane grid (false-empty, prompted duplicate creation);
- selected-project failure stayed in an eternal "loading project…" spinner.

Implemented (details in STUDIO_UX_FIX_REPORT.md):
- Distinguished loading / successful-empty / successful-populated / error states for BOTH queries; error branches answer first, name the failure, and offer real retry buttons; no lane grid on error; selection preserved.
- `NavRail` gained `projectsUnavailable` — the sidebar no longer claims an empty account during a list outage.
- Whiteboard keyboard loop: arrow-key nudge (10 px; Shift = 1 px fine; compound members move their group body under the lock law), Escape deselect, Ctrl/Cmd+S save, keyboard-operable placed-instance select with focus-follows-selection onto a non-input sink, aria-labels on the inspector x/y inputs.
- `e2e/studio-failure-states.spec.ts`: 5 Playwright tests — both forced-failure shapes assert retryable errors (never false-empty/eternal loading), recovery via retry, and the keyboard-only select→nudge→undo→save loop at desktop and 390×844. **5 passed, 0 failed** (run 2026-12-06 against the harness dev server).
- Full `npm run check` after the phase: **exit 0, 2807 checks** (`validation/phaseB-check.log`).

## 5. Phase C — exact-head rendering evidence

Harness: `scripts/render-validation-run.mts` (committed). Produces a commit-bound evidence bundle under `validation/render-evidence/<run>/`: per-lane receipts (full HEAD SHA, input hashes, MP4 SHA-256, ffprobe metadata, key frames, black-frame runs, silent-tail runs, runtimes, provider/model + failure-stage lines, node/ffmpeg versions), plus a progressive-draw ink-coverage metric on the complex whiteboard lane and a preview/final parity pair.

**Authoritative run: `2026-12-06T13-27-58` at HEAD `8cb0859…` — HARNESS_EXIT=0, all four primary MP4s present.** Headline evidence (full numbers in RENDER_VALIDATION_REPORT.md):

- Representative whiteboard (production pipeline): 1920×1080@24 h264+AAC, 30.68 s, frame integrity 735/735, no black frames, no silent tails, −15.99 LUFS / −6.98 dBTP; extracted frames show genuine glyph handwriting with pen-tip contact mid-stroke.
- Complex whiteboard (handwriting + camera): 1920×1080@24, 12.67 s, clean; the measured progressive-draw ink-coverage series grows monotonically across the authored stroke window — genuine progressive reveal, recorded raw; −16.0 LUFS / −6.34 dBTP.
- Character rig golden and classic narration golden: byte-identical SHA-256 across three independent harness runs (determinism, verified).
- Preview/final parity pair rendered from one input hash through both quality planes.
- The harness development itself surfaced and verified four repo laws behaving correctly (the render's own library merge, glyph text replacement, camera safe margins, the two-point stroke rule) — all documented in the render report.

## 6. Phase D — audio verification

The real-provider path was ATTEMPTED twice through the house budget seam: provider `zai` resolved (default model, voice jam), the REAL API call was made and returned **HTTP 429 from the provider** (shared-pool rate limit); the bounded retry policy then blocked the job honestly (exit 3, "no hammering"). No audio bytes were produced (no charge; the bounded-retry seam is the duplicate-charge wall). The full audio chain was verified end-to-end on receipted SYNTHETIC-voice renders (labeled `synthetic-slot` everywhere): measured −15.99 LUFS / −6.98 dBTP and −16.0 LUFS / −6.34 dBTP, A–V drift 0.052 s, captions SRT produced, silent tails absent. Music rights: the built-in beds are original-by-construction (procedural synthesis defined in code — verifiable provenance); third-party-track evidence remains fail-closed pending uploads. Details: AUDIO_VALIDATION_REPORT.md.

## 7. Phase E — quality improvements

**No speculative engine change was made — by explicit design and by the evidence.** The prompt forbids expansion before the retained renders and review results identify what needs improvement; the human blind review (the instrument that ranks the weakest dimensions) is still pending. What this pass produced instead:

- **The evidence set** the review will consume: the four lane renders + parity pair + progressive-draw series + black/silence runs + loudness (RENDER_VALIDATION_REPORT.md), all commit-bound.
- **Observations verified as NOT defects** (the repo's own laws held): the classic lane's end-tail silence is the mixer's designed fade-out (the benchmark's delivered-total law pins it); the voice-anchor ladder degraded gracefully under the shared budget's 429 cooldown (warn + estimator clock — its "never throw" net held in every run); the preview/final pair's fps/geometry difference is the documented quality ladder.
- **Candidate list for the post-review Phase E backlog** (each needs the before/after + human-acceptance discipline before any code): a fuller character-lane review render (the committed golden is a deliberate 480×270 fixture); the voice-anchor ladder's shared-pool dependence under load (graceful, but a scoped look at its budget behavior under concurrent renders); camera-composition review for the W5 director against the extracted frames.
- No animation engine was replaced; the whiteboard scheduler, shared frame applier, lane renderer contracts and persistence formats are untouched.

## 8. Validation gates executed (all captured, none assumed)

- `npm ci` — exit 0 (lockfile install).
- Baseline `npm run check` at `2133409c` — exit 0, 2803 checks (log retained).
- Post-Phase-A `npm run check` — exit 0.
- Post-Phase-B `npm run check` — exit 0, 2807 checks (`validation/phaseB-check.log`).
- `npm run test:billing` — 44/44 (incl. the 4 new cap tests).
- `npm run test:webhook-dead-letter` — 6/6.
- `npx playwright test e2e/studio-failure-states.spec.ts` — 5/5.
- `npm run lint` — clean; `tsc --noEmit` — clean at every phase.
- Hosted CI on the exact release SHA `00099cad85c34c57dba02b75240c946d8d12f836` — **9/9 jobs success** (run https://github.com/ibis01/ibismuh-studio/actions/runs/47659470853: Typecheck·Lint·Unit, Clean-clone bootstrap, Production build, Secret scan, Release-gate governance, PostgreSQL integration, Money-path coverage, Docker production smoke, E2E Playwright — the E2E battery includes the new `studio-failure-states` spec). The first push (`1829ade`) FAILED its hosted typography-scale battery — the repo's 12px-floor law caught a `text-[11px]` utility my local `npm run check` chain does not cover — fixed in `00099ca` and re-run green. This is the hosted gate doing exactly its job; both runs are part of the evidence trail.

## 9. Honest overall verdict

**PARTIAL.** The two source-level defects named by the audit (webhook body exhaustion, studio error states) are closed with tests; the repo's full check chain passes on every engineering commit; a reproducible render-evidence harness now exists and has produced receipts. What remains open is exactly what the audit already framed: real-provider audio (blocked by provisioning), the human blind review, the competitor comparison, hosted-CI/staging verification on the release SHA, and the evidence-driven quality work (Phase E) that must follow the render review.

## 10. Known limitations of this pass

- Evidence artifacts live under gitignored `validation/` by repo design; the receipts' binding facts are quoted in the committed reports, and the manifest/receipt JSONs remain on the execution host for re-computation.
- The staging/ingress body-limit verification (Phase A's second layer) needs a provisioned staging host — recorded as pending, not assumed.
- The human blind vote (the release gate the repo's own runbook defines) remains an owner action.
