# Current-State Reconciliation — Engineering Maturity Programme, Phase 0 (2026-12-08)

**Method.** Evidence-first, code-anchored: live GitHub API (runs, jobs, logs, PRs, issues,
releases), four independent code sweeps with file:line anchors (security/tenancy, billing/queue,
rendering engines, voice/export/ops), local battery executions at the reconciled HEAD, and CI log
forensics for the red window found during reconciliation. Documentation claims were checked
against the running source, never accepted from the page.

**Reconciled HEAD:** `main` @ `21cfb72` (2026-12-08 15:16 UTC). Working tree clean; local and
origin in sync after this Phase 0 fetch.

---

## 1. Repository identity (§2.1)

| Item | Value |
| --- | --- |
| Branch / HEAD | `main` @ `21cfb72` ("ci: the static ffmpeg outage net repins to the live dated build and gains a run-time-verified fallback for BtbN's tag pruning") |
| Remote HEAD | `origin/main` @ `21cfb72` — in sync |
| Working tree | clean (0 entries) |
| Open PRs | 0 |
| Open issues | 1 — #47 "Re-bump typescript@7 and eslint@10 when toolchain supports them" (the dependabot TS-7 branch was deleted as unmergeable; `eslint-config-next@16.5.0` caps `typescript <6.1.0`) |
| Tags / releases | tag `rc-2026-12-01` exists; **0 GitHub Release objects** |
| Workflow files | `.github/workflows/ci.yml`, `.github/workflows/nightly.yml` — **no deploy workflow** |
| Deployment config | `fly.toml` (production app), `fly.staging.toml`, `Dockerfile` |
| Staging artifacts | `scripts/staging-provision.sh`, `scripts/staging-drill.mts`, `scripts/staging-drills.sh`, `docs/runbooks/staging.md`, `.env.staging.example` — all present |
| Worklog discipline | `worklog.md` (9,604 lines), numbered S-stages + Task entries, current through 2026-12-08 (Task 33, whiteboard quality-bar milestone + golden re-record) |

### 1.1 Divergence found during reconciliation: the CI red window (2026-12-08 14:28–15:16 UTC)

CI on `main` was **red for the entire reconciliation session**; this is the single most
important Phase 0 finding. Full incident record:

| Run | HEAD | Result | Failing jobs | Root cause (from logs) |
| --- | --- | --- | --- | --- |
| #382 | `208dc16` | success | — | last green baseline |
| #383 | `a24672a` | **failure** | Typecheck·Lint·Unit; Money-path coverage | unit: "1149 passed, 1 failed" — one queue-registry pin (kind count) broken by the `reconstruction` JobKind merged at a24672a; coverage job: `curl (22) 404` downloading the static ffmpeg build |
| #384 | `d1914a2` | **failure** | E2E (Playwright) | same ffmpeg 404 (CI-infrastructure outage) |
| #385 | `c918e04` | **failure** | E2E (Playwright) | same ffmpeg 404 |
| #386 | `8ca7509` | **failure** | E2E (Playwright) | same ffmpeg 404 |
| #387 | `21cfb72` | **in progress at time of writing** | — | repairs the ffmpeg net (dated build + run-time fallback) |

The unit-pin failures were repaired by a parallel working session (`c918e04` "the resumableKinds
pin catches up with the reconstruction handler — 27 route-started kinds", `8ca7509` "test-queue's
exhaustiveness literal joins the reconstruction kind"); the ffmpeg outage is repaired by
`21cfb72`. Local verification at `21cfb72`: **unit battery 1150 passed, 0 failed**. Run #387 is
the acceptance gate for the whole repair; if it lands non-green, fixing it is the programme's
first implementation stage (R-1).

**Lesson recorded for the programme:** a local curated battery is not the CI chain. The merge
that landed the reconstruction lane passed every locally-run battery yet broke a CI-only pin;
and CI-only infrastructure (static ffmpeg mirror) failed the same day. R-7 closes the coverage
gap that let the first half happen.

---

## 2. Claims reconciliation (§2.3)

Each claim from the programme brief, checked at the reconciled HEAD.

| # | Claim | Verdict | Evidence |
| --- | --- | --- | --- |
| 1 | All P0 production-readiness stages implemented | **VERIFIED COMPLETE** (offline) | `docs/production-readiness.md`: S99 clean-clone, S100 leases+fencing, S101 storage reservations, S102 shared rate limit + proxy trust, S104 nonce CSP, S105/S108 docker smoke, S103 restore drills, S106 decomposition — each with its CI job (ci.yml: `clean-clone`, `postgres`, `docker-smoke`, …) and run #382 green at 208dc16. Live-staging validation remains open (claim 3). |
| 2 | S110 staging provisioning works against real infrastructure | **IMPLEMENTED BUT NOT VALIDATED** | All artifacts exist (provisioner, drill, drills.sh, runbook, env example; worklog S110 entry at worklog.md:5755). No stored evidence that any staging run ever executed. The drill SKIPs provider-dependent steps without a provider key; worker-restart, YouTube smoke, webhook rehearsal and PG restore are printed operator steps, not automated drills. Statically: the provisioner regenerates `ENCRYPTION_KEY` on every run (undecryptable stored provider keys after a re-run) and passes secrets as CLI args. |
| 3 | deploy-fly GitHub Actions workflow exists and is correctly configured | **PARTIALLY IMPLEMENTED — BLOCKED BY OPERATOR** | The workflow file exists only as a handoff copy at `docs/handoff/deploy-fly.yml`; it is NOT in `.github/workflows/`, and `FLY_API_TOKEN` arming is not done. DEPLOYMENT.md:121-140 documents exactly this honestly ("one-time arming … if it is not yet in the tree, create it from the handoff copy"). Until armed, deploys are manual `fly deploy`. |
| 4 | Deployment documentation accurately describes actual behaviour | **VERIFIED COMPLETE** (one conditional to re-read) | DEPLOYMENT.md matches reality: manual deploy available, automated loop explicitly gated on arming steps; region-migration guidance matches fly.toml topology. The headline "Deploys run themselves" is true only post-arming — re-word to lead with the current manual state (R-3). |
| 5 | The 869-test count is still accurate | **STALE — FALSE at HEAD** | Local run at `21cfb72`: **1150 passed, 0 failed** (CI saw "1149 passed, 1 failed" before the pin repair). README.md:54 still says "869-test unit battery". Drift +281 tests since the claim was written. |
| 6 | The eight-job CI structure | **STALE — 9 jobs** | ci.yml defines 9 jobs: `secrets` (gitleaks, added by the 2026-11-29 remediation audit), `check`, `governance`, `build`, `coverage`, `postgres`, `clean-clone`, `docker-smoke`, `e2e`. README's "8/8 green" predates the secrets job. |
| 7 | README / ARCHITECTURE / DEPLOYMENT / SECURITY / production-readiness / worklog agree | **PARTIALLY** | SECURITY.md (S136, 2026-11-15) matches the audited source posture. DEPLOYMENT.md matches (claim 4). worklog current. Two stale spots: README counts (claims 5, 6) and ARCHITECTURE.md ("last updated S75 2026-11-10": 39 migrations → now 44; 117+ modules → grown; reconstruction lane, S130+ engine work and the quality-bar milestone postdate it). |
| 8 | Human blind-review requirements remain open | **OPEN — BLOCKED (humans, by design)** | `docs/whiteboard/excellence-human-evaluation.md`: "NOT EXECUTED — release gate stays with humans". `docs/audits/s123-motion-graphics.md`: "blind re-score needs ≥3 human scorers — pending, no composite fabricated". `scripts/wb-release-gate.mts`: human sign-off listed PENDING, fail-closed. The repo honestly refuses to fabricate these scores. |
| 9 | All six creative workflows remain functional | **VERIFIED COMPLETE for 5; slides PARTIALLY VALIDATED** | Lanes in `src/lib/ibismuh/lane-contracts.ts:36-42`, registry drift-pinned by `test:lane-drift`. classic, story, whiteboard, graphics2d, character: engine + CI render battery each. slides: real engine (`slides.ts:920`, `slides-kinetic.ts:538`) but **no CI render battery** — only the local `bench:slides` receipt + pure contract batteries. |
| 10 | W-track and motion-graphics human evidence | **NOT VERIFIED (honestly pending)** | W-track machine gates all pinned (Real Hand 18/18, parity 30/30, frozen W1 untouched 25/25 at HEAD); the human blind gate is recorded as the humans' lane. Same for motion graphics (s123). No fabricated scores anywhere — correct behaviour. |

---

## 3. Reconciliation matrix (§2.3 deliverable)

Classification vocabulary: VERIFIED COMPLETE / IMPLEMENTED BUT NOT VALIDATED / PARTIALLY
IMPLEMENTED / BROKEN / NOT IMPLEMENTED / BLOCKED BY OPERATOR. "Automated evidence" = the exact
npm script / CI job that executes at HEAD; "real-world evidence" = evidence outside the dev
sandbox (CI runners, staging, production).

| Capability | Implemented | Automated evidence | Real-world evidence | Remaining gap | Classification |
| --- | --- | --- | --- | --- | --- |
| Queue reliability | leases (renew TTL/3), monotonic fencing, stale-worker reap, per-kind attempt caps + backoff, idempotency keys, cancellation + boot recovery, 28 job kinds | `test:queue` (CI), `test:lease-fence`, `test:failpoints`, `test:engine-retry`, `test:queue-reliability` (local-only) | CI runs on every push (run #382 green) | 4 of 5 queue batteries never run in CI (R-7); observability has no persisted dashboard | VERIFIED COMPLETE |
| Tenant isolation | Prisma `$extends` scoping on every org query + composite-FK DB layer + registry + route-guard source scan | `test:tenant-isolation`, `test:tenant-registry`, `test:route-guards`, e2e `isolation.spec.ts` (CI) | CI every push; e2e live cross-tenant denial | none material found | VERIFIED COMPLETE |
| Storage | atomic reservations, quota holds, put/get/Range, presigned GETs (≤7d), media ledger, promote lease-fenced | `test:storage`, `test:s3-signer`, `test:media-ledger` | CI every push | mp4 route's HTTP Range has no direct automated test (R-9) | VERIFIED COMPLETE |
| Billing | credit ledger, reserve/settle/release (UNIQUE anti-double-settle), stale-hold sweeper, Stripe REST client, webhook HMAC + replay window + idempotency + dead-letter redrive, tier + per-project ceilings | `test:billing` (~40 tests, CI), `test:tier-limits`, `test:webhook-dead-letter` (local-only) | CI unit-level only | no `invoice.payment_failed` handler (R-8); Stripe never integration-tested live (Phase 1, operator) | VERIFIED COMPLETE (offline) / live NOT VALIDATED |
| Whiteboard | full engine, genuine-stroke accounting (`timing.ts:1513`), frozen W1 pin, Real Hand gate, reconstruction lane admission | `test:whiteboard-trace` 25/25 (CI), `test:whiteboard-smoke-render` (CI), s87/s165 goldens (CI), reconstruction batteries (local) | CI renders real frames every push; golden byte-pins | human quality gate open (claim 8) | VERIFIED COMPLETE |
| Motion graphics | graphics engine + playbooks, s87 Part C + s165 golden in CI | `test:graphics-design`, `test:playbooks-graphics2d`, CI goldens | CI real renders | independent human scores pending (claim 10) | VERIFIED COMPLETE (machine) |
| Video rendering | classic/story compositor (ffmpeg), kenburns/stock/animated, QC-gated assembly | s87 Part B (CI), goldens committed | CI every push | classic/story golden receipts not CI-wired (R-11) | VERIFIED COMPLETE |
| Character animation | rig2d engine, mocap route | k1 rig smoke + s165 golden (CI) | CI real renders | — | VERIFIED COMPLETE |
| Audio | two-pass loudnorm −16 LUFS mixing, TTS 6 adapters over loopback, ASR captions | `test:voice-director`, `test:tts-contract`, `test:captions-state`, 31 unit pins | none live | live provider TTS acceptance is a recorded deferred gate (Phase 1, operator) | VERIFIED COMPLETE (offline) / live NOT VALIDATED |
| Scene editing | scene revisions + dependency map + previews + repair + cost authorization + QC/approval + approved-only assembly | `test:scene-revisions`, `test:timeline-lanes`, e2e `scene-editing.spec.ts` (CI) | CI e2e | — | VERIFIED COMPLETE |
| Export | final MP4 pipeline, QC probe before land, preview parity (clock law), variants | `test:preview-clock`, `test:anchors-parity`, `test:render-cta` | CI | Range test (R-9); no live export-on-staging evidence yet (Phase 1) | VERIFIED COMPLETE (offline) |
| YouTube | real OAuth (consent, exchange, AES-256-GCM token rows, refresh), resumable upload wired as `upload` job | static source assertions only (timeout matrix, callback escaping) | none — no test-channel mode, no live OAuth/upload evidence | no dry-run mode; live validation needs operator channel (Phase 1) | IMPLEMENTED BUT NOT VALIDATED |
| Deployment | Docker production topology proven in CI (in-container whiteboard render), restore drill in CI, alert probe 8 checks | `docker-smoke` job, `test:drill` (CI), `alert:probe` | CI runners | deploy-fly dormant (claim 3); staging never executed (claim 2); k6 staging-only; pg-drill local-only | PARTIALLY IMPLEMENTED |

---

## 4. Prioritised issue register

| ID | Priority | Issue | Evidence | Fix path | Owner |
| --- | --- | --- | --- | --- | --- |
| R-1 | P0 | CI must return green on `main` — run #387 (ffmpeg repin + pin repairs) is the acceptance gate; if red, the failure is the first implementation stage | §1.1 | watch #387; fix whatever remains | programme (now) |
| R-2 | P0 | README stale counts: "8/8" → 9 jobs (gitleaks included); "869-test" → 1150-test | claims 5, 6 | docs-only commit | programme (now) |
| R-3 | P0 | DEPLOYMENT.md "Deploys run themselves" leads with a conditional; lead with the actual manual state and the arming checklist | claim 4 | docs-only | programme (now) |
| R-4 | P0 | staging provisioner regenerates `ENCRYPTION_KEY` on re-run → all stored provider keys/YouTube tokens become undecryptable | agent sweep §6(a) | idempotent secret set (skip-if-exists + explicit override flag) — code fix, then operator re-runs provisioning | programme (fix) + operator (run) |
| R-5 | P1 | ARCHITECTURE.md last reconciled at S75 (2026-11-10): migration/module counts stale; reconstruction lane and S130+ work absent | claim 7 | docs reconciliation pass | programme |
| R-6 | P1 | `.github/workflows/deploy-fly.yml` not activated; `FLY_API_TOKEN` not set | claim 3 | operator arming steps (already documented) | **BLOCKED BY OPERATOR** |
| R-7 | P1 | CI runs a curated step list, not `npm run check`: `test:lease-fence`, `test:failpoints`, `test:engine-retry`, `test:queue-reliability`, `test:tier-limits`, `test:webhook-dead-letter` never run in CI | agent sweeps 1–2 | append to the CI `check` job | programme |
| R-8 | P1 | no `invoice.payment_failed` webhook case (past_due arrives only via subscription.updated) | agent sweep §1 | small billing handler + test | programme |
| R-9 | P1 | mp4 delivery route's HTTP Range behaviour untested | agent sweep §2 | route test with byte-exact window assertions | programme |
| R-10 | P1 | the CSRF origin-trust matrix probe (`scripts/s30-unit-probe.mts`) is wired in the app but its battery runs nowhere | agent sweep §1(e) | npm script + check chain | programme |
| R-11 | P2 | slides lane is the only lane without a CI render battery; classic/story goldens local-only | claims 9, matrix | CI render batteries | programme |
| R-12 | P2 | no migration schema↔drift test (only alert-probe applied-state check); `test:drill:pg` needs local pg binaries, absent from CI | agent sweep §5 | drift test + scheduled pg-drill | programme |
| R-13 | P2 | cross-format demo project (current demo is whiteboard-only) | agent sweep §8 | provider-independent seed per lane | programme |
| R-14 | P2 | credit balance is per-user, not per-org (Subscription is user-scoped) — org-level ceiling absent | agent sweep §1 | design decision needed → **STOP condition: architectural decision outside approved scope?** surface to operator first | operator decision |
| R-15 | P2 | human blind-review programme not executed (whiteboard + motion graphics) | claims 8, 10 | Phase 2 — needs ≥3 human reviewers | **BLOCKED BY OPERATOR** |
| R-16 | P3 | no GitHub Release object despite tag `rc-2026-12-01`; release checklist (§7 of brief) not established | §1 | Phase 5 deliverable | programme |

---

## 5. Exact execution plan (post-Phase-0 order)

Every stage: objective → files → tests → commands → evidence → verdict, in worklog Task style.

| Stage | Work | Depends on | Operator? |
| --- | --- | --- | --- |
| T34 (this) | Phase 0 reconciliation + issue register + plan | — | no |
| T35 | R-1: verify run #387 green; repair if red (CI infrastructure only, no engine changes) | T34 | no |
| T36 | R-2 + R-3 (+ R-5 skeleton): README counts, DEPLOYMENT lead, ARCHITECTURE delta note | T35 | no |
| T37 | R-4: idempotent staging provisioner secrets (skip-if-exists), re-run safety proof | T35 | no |
| T38 | R-7 + R-10: CI check-job gains the six orphaned batteries + CSRF probe | T35 | no |
| T39 | R-8 + R-9: payment_failed handler + Range test, with batteries | T35 | no |
| T40 | R-11 + R-12: slides CI render battery + migration drift test | T38 | no |
| T41 | **Phase 1 begins** — staging execution against real infra: provisioning, full production workflow drill, billing lifecycle, worker restart, YouTube smoke, k6 | T37 | **YES — stop conditions below** |
| T42+ | Phase 2 human evaluation programme; Phase 3 targeted hardening (only issues demonstrated by T34–T41); Phase 4 creator experience; Phase 5 docs + release checklist | T41 evidence | partially |

**Stop conditions active (per the programme brief):** provisioning paid infrastructure
(Fly/Neon/R2), production secrets, Stripe test credentials, a YouTube test channel + OAuth grant,
and human reviewers are all operator-dependent. T41 does not start until the operator supplies
them or authorizes the existing runbook's manual steps. No local simulation will be recorded as a
staging drill.

## 6. Operator-dependent blockers (the complete list)

1. **Deploy automation (R-6):** create `FLY_API_TOKEN` (`fly tokens create deploy -a ibismuh-studio`) and activate the handoff workflow file — or authorize keeping deploys manual.
2. **Staging validation (T41):** authorize paid staging resources (Fly staging app, Neon branch, R2 bucket) and supply test-mode credentials (Stripe test keys, optional Z.ai/provider key for the pipeline drill).
3. **Billing live drill:** Stripe test-mode account access for checkout/portal/webhook rehearsal.
4. **YouTube drill:** a test channel + OAuth consent by a real account holder.
5. **Human quality programme (Phase 2):** ≥3 independent human reviewers per blind evaluation, and a decision on the review schedule.
6. **R-14 architecture decision:** org-level credit ceilings (per-user today) — confirm whether this is intended product behaviour.
7. **Production infra changes:** none will be attempted without explicit authorization (none are currently proposed).

## 7. Phase 0 verdict

- Repository state: **reconciled** — local = origin = `21cfb72`; one red-CI incident fully root-caused with repairs in flight (#387).
- Claims: 4 verified, 2 stale (README counts), 2 honestly-pending-by-design (human gates), 1 partially implemented (deployment automation), 1 unvalidated (staging), 1 unvalidated (YouTube), 1 stale (ARCHITECTURE).
- The repo's evidence discipline is real and unusual: claims carry receipts, human gates refuse fabrication, and the honest remainder is written down. The programme's job is to close the machine-closable gaps (R-1–R-13) and to put the operator-dependent ones in front of the operator (§6).

---

## 8. Addendum — the execution record (T35–T40, same day, 2026-12-08)

The staged plan above was executed to its machine-closable end. Register status:

| ID | Status after T35–T40 | Evidence |
| --- | --- | --- |
| R-1 | **8/9 closed; 1 open sub-item** | Run #387: 8 jobs green; E2E failed ONLY at the fail-closed server-log contract (every spec passed — no per-test annotations). Local forensics: full-run server log classifies PASS (6,675 lines, 0 offenders); the static ffmpeg 8.1.4 build exonerated by direct render-spec test; apt 6.1 exonerated by #382. The offender is runner-only; the classifier prints it to the job log (operator-readable). Next CI cycle on the pushed head is the verification. |
| R-2 | CLOSED | README: 9 jobs + 1150-test battery, CI named the referee (`87aa1dc`). |
| R-3 | CLOSED | DEPLOYMENT leads with the manual-deploy state + both arming steps (`87aa1dc`). |
| R-4 | CLOSED (code) | Provisioner preserves the secret pair on re-run; deliberate rotation flag; dry-run placeholders; runbook updated (`47b3845`). Operator runs the actual staging provisioning (T41). |
| R-5 | SKELETON CLOSED | ARCHITECTURE carries the measured delta note; a full §1 rewrite stays Phase-5 work (`87aa1dc`). |
| R-6 | UNCHANGED — **BLOCKED BY OPERATOR** | FLY_API_TOKEN + workflow activation. |
| R-7 | CLOSED | Six orphaned batteries joined the check job as CI steps (`d4fdb6d`). |
| R-8 | CLOSED | `invoice.payment_failed` handler + 4 tests (billing 48/48) (`dfc9b2e`). |
| R-9 | CLOSED + one fix | 25-assertion byte-exact Range battery; caught + fixed the suffix-form RFC violation (`dfc9b2e`). |
| R-10 | CLOSED | CSRF probe: npm script + local check chain + CI step, 52 pins (`d4fdb6d`). |
| R-11 | CLOSED (CI-verify pending) | Slides render battery in the e2e job (`7160f52`); 6/6 green locally. |
| R-12 | HALF CLOSED (CI-verify pending) | Migration drift gate in the postgres job (`7160f52`); the scheduled pg-drill recipe stays documented follow-up (needs a CI cycle with pg client binaries). |
| R-13 | OPEN — programme | Provider-independent demo project (Phase 4). |
| R-14 | OPEN — **OPERATOR DECISION** | Org-level credit ceilings. |
| R-15 | UNCHANGED — **BLOCKED BY OPERATOR** | ≥3 human reviewers (Phase 2). |
| R-16 | OPEN — Phase 5 | Release object + checklist. |

**New operator-visible state:** the `maturity/phase0-reconciliation` branch (local) carries
the whole T35–T40 record — reconciliation report, doc repairs, provisioner fix, CI battery
wiring, billing/delivery fixes with their new batteries, the execution addendum, and the
self-describing teardown — ahead of `main`; the push requires the operator's write-capable
token (not persisted across sessions by design). After push, the next CI run verifies the
two new CI gates and the log-contract sub-item of R-1.

## 9. Addendum 2 — the record lands on main (2026-12-08, evening)

The push happened (the operator's token), the full gate ran through PR #88, and the
machine-closable register closed:

| ID | Final status | Evidence |
| --- | --- | --- |
| R-1 | **CLOSED — 9/9** | Run #48119608894 (head `4d19e30`): all jobs green. The #387 runner-only log-contract offender never recurred across three full e2e cycles; the teardown now embeds the offending lines if it ever does. |
| R-2 | CLOSED | `87aa1dc` (README: 9 jobs, CI named the referee). |
| R-3 | CLOSED | `87aa1dc` (DEPLOYMENT leads with the manual state + arming steps). |
| R-4 | CLOSED (code) | `47b3845` (idempotent provisioner secrets; the operator runs the actual T41 provisioning). |
| R-5 | SKELETON CLOSED | `87aa1dc`; full §1 rewrite stays Phase-5 work. |
| R-6 | UNCHANGED — **BLOCKED BY OPERATOR** | FLY_API_TOKEN + workflow activation. |
| R-7 | CLOSED | `d4fdb6d` (six orphaned batteries + the CSRF probe joined CI; green in every cycle since). |
| R-8 | CLOSED | `dfc9b2e` (payment_failed → past_due immediately; billing 48/48). |
| R-9 | CLOSED + one fix | `dfc9b2e` (25-assertion Range battery; RFC 7233 FINAL-N restored). |
| R-10 | CLOSED | `d4fdb6d` (52-pin CSRF matrix in CI). |
| R-11 | **CLOSED — CI-verified** | The slides battery rendered real frames in CI twice (`ce8c209` and `4d19e30`, 6/6 each; 67 Playwright specs alongside). |
| R-12 | **CLOSED — at source, CI-verified** | The gate's first run caught REAL drift (exit 2): 16 chain-less tables + column/index/type deltas — the drift s127's header had promised to repair. The reconciliation migration (`ef67332`, s127 GUARDED form) + the LegacySetting declaration + the sentinel tail landed; the gate reads "No difference detected" (exit 0) locally on a fresh replay and green in CI twice. |
| R-13 | OPEN — programme (Phase 4) | Provider-independent demo project. |
| R-14 | OPEN — **OPERATOR DECISION** | Org-level credit ceilings. |
| R-15 | UNCHANGED — **BLOCKED BY OPERATOR** | ≥3 human reviewers (Phase 2). |
| R-16 | OPEN — Phase 5 | Release object + checklist. |

**Bonus repair (the red window's second act):** `d961a04` (whiteboard-premium) landed on
main mid-flight with its CI in flight and carried a TS2367 + a stale anchors-parity seam
pin — its own run failed three jobs (check, build, docker-smoke). Both repaired on the
reconciliation branch with receipts (`70af8c0`, `4d19e30`), the merge took main's
quality-profile battery into the union check chain, and main returned to full green.

**The merge:** PR #88, fast-forward onto `main` = `4d19e30` (linear history, 13 commits),
branch auto-deleted, main-only topology restored. Main's push-CI is the closing referee.

**Still operator-dependent (unchanged):** §6's list — T41 staging execution (paid infra +
test credentials), R-6 deploy arming, the billing/YouTube drills, R-15 human reviewers,
R-14's decision, R-16's release object. Nothing local will be recorded as a staging drill.
