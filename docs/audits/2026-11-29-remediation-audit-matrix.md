# Production-readiness remediation — re-audit matrix (Phase 0)

Audited revision: **cb1d0aa** (origin/main, CI run 46232414800 — 9/9 jobs success).
Historical baselines: a71668d (ancestor, in history) · cb1d0aa (current tip).
Method: static source revalidation via six parallel evidence passes + hosted-CI receipt;
no issue is assumed from the historical audit text.

Verdicts: OPEN / FIXED / PARTIAL / N-A / UNVERIFIED. Every verdict cites file:line evidence.

## P0 — production delivery truth and QC

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P0-1 studio media stages are sleep stubs; `validating` a no-op label; ready without artifact | **OPEN** | pipeline.ts:946-968 (`await sleep(120/250)`), :1244-1250 (`running→validating→ready`, zero validation); `runProcess` never imported | **Fix (Phase 1)** — real ffmpeg composition + validation + checksum + durable artifact (ADR 0002) |
| P0-2 no checksum/artifact metadata persisted for rendered media | **OPEN** | zero sha256 of rendered output anywhere; RenderJob/Video lack output columns | **Fix (Phase 1)** — new RenderJob artifact columns, validation result, rendererVersion |
| P0-3 start gate recency-only; QC fingerprint stored but unused | **OPEN** | pipeline.ts:1308-1322; QcReportRecord.planFingerprint (schema:1432) never compared | **Fix (Phase 1)** — shared eligibility fn fingerprint-matches |
| P0-4 resume accepts needs-repair with no fresh-QC gate; no shared fn; untested | **OPEN** | pipeline.ts:1381-1406; test-qc-gates.mts covers static plan gates only | **Fix (Phase 1)** — start=resume share assertRenderEligibility in the allocation transaction + tests |
| P0-5 rendered-media QC unproven | **PARTIAL** | video lane: real ffprobe battery qc.ts:388-415; studio lane: structural-only | **Fix (Phase 1)** — studio artifact validated via ffprobe at the validating state; QC engine remains structural over documents (declared scope) |
| P0-6 classic-lane truth (video lane) | **FIXED** | video-jobs.ts:1395-1427 (ffprobe QC before ready), storage put :2422 | keep |

## P1 — user data / state correctness

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P1-1 library: non-2xx JSON → empty library; last-good dropped | **OPEN** | library-view.tsx:63-75 (`r.json()` without `r.ok`; catch `setVideos([])`) | Task 3-a fix |
| P1-2 dashboard: failed recent-projects fetch indistinguishable from empty; quick-start fires on failure | **OPEN** | dashboard-view.tsx:76-83, :215, :524 | Task 3-a fix |
| P1-3 settings: failed GET presents defaults as authoritative; save not gated; PUT-after-failed-read | **OPEN** | settings-view.tsx:603-629, :2492-2494; no reset op exists | Task 3-a fix |
| P1-4 settings sub-loads: no cancellation; stale response wipes typed keys | **OPEN** | settings-view.tsx:631-639, :499-530 | Task 3-a fix |
| P1-5 billing plan card | **FIXED (minor gap)** | plan-card.tsx:66-80 (res.ok, last-good, persistent inline) — usage panel account-card.tsx:86-96 drops last-good, no retry | Task 3-a fix (usage panel) |

## P1 — security hardening

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P1-6 tenant guard passes through when async ctx absent | **PARTIAL (documented law)** | tenant-db.ts:147 `if (ctx && …)`; job bodies fail closed (queue.ts:705-706); no automated check forces `enter()`; jobs.ts:519-520 untracked fallback | Task 3-c: route-source pin extending F-2 to every route + requireUser→enter pairing check |
| P1-7 CSRF: absent Origin accepted for cookie mutations | **OPEN (deliberate, documented)** | proxy.ts:198-220; SameSite=Lax default; SameSite=None opt-in (tenant.ts:452) | Task 3-c: reject absent Origin for cookie mutations **when SameSite=None embedded mode is on** (narrow, documented, tested); default Lax mode unchanged |
| P1-8 rate limiter fail-open untested; alert not wired to probe | **PARTIAL** | shared-rate-limit.ts:76-79 (fail-open, loud once-per-process log); test-rate-limit.mts lacks DB-failure case | Task 3-c: behavioral fail-open test under DB failure |
| P1-9 API validation ~23% of body-readers; 51 manual walls | **PARTIAL (documented disposition)** | docs/audits/api-validation-audit.md; api-schemas.ts used by 4 files | Opportunistic migration continues (not this pass); no regression |
| P1-10 ESLint wall bypassable via dynamic import | **OPEN** | auth/lock/route.ts:96 `await import("@/lib/db")` passes lint | Task 3-c fix + pin |

## P1 — persistence integrity

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P1-11 graphics doc saves unconditional LWW; no conflict UX; schema comment drift | **OPEN** | videos/[id]/graphics/route.ts:113-154 (unconditional update; header :40-43 declares LWW); whiteboard precedent advisory-rev 409 whiteboard/route.ts:177-200 | Task 3-b: adopt advisory-rev 409 (whiteboard precedent) + client conflict UX + two-editor test; reconcile schema comment |
| P1-12 scene revisions CAS | **FIXED** | test-scene-revisions.mts:288-316 (stale expectedVersion → 409, zero writes) | keep |

## P2 — creation flow and accessibility

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P2-1 six lanes, one shared contract, no seventh lane | **FIXED** | lane-contracts.ts:176-185; test-lane-registry-drift.mts:80-99 | keep |
| P2-2 Motion Graphics "$0" copy overstates scope; provider readiness endpoint orphaned | **PARTIAL** | lane-contracts.ts:119, graphics-studio.tsx:595 — "$0, no image generation" render-scoped but unconditional; voice cost undisclosed on graphics surfaces; /api/providers/status has zero UI consumers | Task 3-b: narrow copy + disclose voice/planning scope |
| P2-3 mobile nav aria-current missing | **OPEN** | page.tsx:421-431 (desktop app-sidebar.tsx:226-228 has it) | Task 3-c fix |
| P2-4 mobile nav focus parity | **PARTIAL** | page.tsx:423 lacks tf-focusable; browser keyboard pass pending | Task 3-c fix + browser verification |
| P2-5 typography test runnable | **FIXED (verified)** | tsx 4.23.15 installed; `test:typography-scale` PASS (0 sub-12px across 573 files) | keep |
| P2-6 reduced motion | **FIXED** | globals.css:1002-1011, :742-750 | keep |
| P2-7 responsive shell coverage 390px-only; graphics-aspect suite is not shell coverage | **PARTIAL** | mobile-sweep.spec.ts:61-107; playwright.config.ts:32-37 single desktop project | Task 3-c: add tablet/desktop projects + shell assertions (browser-verified) |
| P2-8 live regions | **PARTIAL** | production-workspace.tsx:4688-4693 present; timeline-studio lacks | accepted for this pass; render pipeline progress surfaces covered by production-workspace |

## P2/P3 — confidence, consistency, recent-change revalidation (cb1d0aa)

| ID | Verdict | Evidence | Disposition |
|---|---|---|---|
| P3-1 ci.yml push trigger "corruption" | **NOT A DEFECT (hex-verified)** | The stored blob is `branches: [main]` (hex `5b6d61696e5d`, worktree == HEAD blob); the `ain]` reading is a DISPLAY-LAYER illusion — terminal/capture pipelines swallow the `[m` byte sequence as an ANSI-escape prefix. Every prior investigation (including in-file comments and the audit's own repr probes) was victimized by it; the hosted push runs firing (run 46232414800) is what the correct trigger predicts | Misleading in-file comments corrected; future auditors pointed at hexdump verification |
| P3-2 shared SQLite URL resolution: both sides consume datasource-url.mjs; tests missing; db-push.mjs duplicates the precedence | **FIXED impl / OPEN tests** | prisma.config.ts:19-38, prisma-factory.mjs:23,111; grep `datasource-url` in scripts → 0 | Task 3-d: resolver matrix test + db-push imports the shared law |
| P3-3 datasource-aware queue claiming: resolveNoClaim precedence untested | **FIXED impl / OPEN tests** | queue.ts:154-168; only harness-belt assertion test-unit.mts:2028 | Task 3-d: full env × datasource precedence test |
| P3-4 SQLite empty-DB boot guard: fixed, untested | **FIXED impl / OPEN tests** | db.ts:49-68 | Task 3-d test |
| P3-5 CreditLedger once-guard: fixed, untested | **FIXED impl / OPEN tests** | billing.ts:808-844 | Task 3-d test |
| P3-6 Storyboard CTA gate duplicated from deck gate (different copy + different renderMode source); no lockstep pin | **PARTIAL** | production-workspace.tsx:1860-1866 vs :2166-2170 | Task 3-b: extract shared rule + lockstep test |
| P3-7 CI receipt | **FIXED** | run 46232414800 (push, cb1d0aa) — 9/9 success | re-run for final SHA |

## Phase plan (dependency-ordered)

1. **Phase 1 (P0)** — schema artifact columns → ADR 0002 → studio compositor + validation + shared QC eligibility + artifact route → end-to-end artifact tests. *(owner: staff engineer)*
2. **Task 3-a** — data-state fixes (library/dashboard/settings/usage) + source pins. *(frontend)*
3. **Task 3-b** — graphics advisory-rev + CTA lockstep + cost disclosure. *(frontend)*
4. **Task 3-c** — a11y (aria-current, tf-focusable), SameSite=None CSRF tightening, dynamic-import lint fix, rate-limit fail-open test, enter() coverage pin. *(platform)*
5. **Task 3-d** — cb1d0aa test debt (datasource-url, resolveNoClaim, boot guard, billing once-guard). *(platform)*
6. **Phase 6** — ci.yml repair + full gates (check battery, typecheck, lint, build, e2e) + push + hosted CI receipt.

Acceptance for the core objective: authenticated project → queue → real renderer → durable
private artifact → validation/checksum/metadata → fresh fingerprint-matched QC → ready →
authorized download, with failure/cancel/retry tests, and no simulated path able to set ready.
