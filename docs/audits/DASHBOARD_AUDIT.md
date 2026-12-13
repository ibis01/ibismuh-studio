# Dashboard & Engineering Implementation — Phase 0 Audit

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

**Repo:** `ibis01/ibismuh-studio` · **Audited at HEAD:** `0989bff252208d91ea3a294da514a1904169a58a` (`main`, also `dashboard/phase1-vertical-slice` — same commit, zero unique commits) · **Date:** 2026-12-11 · **Working tree at audit time:** CLEAN (no uncommitted changes).

Every claim below was verified first-hand against the clone at that commit. Prior audit docs in the repo (FOUNDATION_AUDIT, IMPLEMENTATION_STATUS, worklog) were treated as leads, not facts.

---

## 0.1 Repository identification

| Item | Verified value |
| --- | --- |
| Remote | `https://github.com/ibis01/ibismuh-studio` (public clone succeeded) |
| Branches | `main` (default), `dashboard/phase1-vertical-slice` (identical SHA, no work yet) |
| HEAD | `0989bff` — "CI flake fix (run 48670416485): the reconstruction battery's list check…" |
| Working tree | clean; 0 modified files before any of this work |
| Recent history | S-series hardening + P6 whiteboard rebuild; no rebase artifacts; CI flakes fixed in-place |
| Install/build | `npm install` clean on Node v24.23.0; `.nvmrc` present; postinstall runs `scripts/postinstall.mjs` |

**Test/build commands (from `package.json`, all executed for the baseline below):**
- `npm run typecheck` → `node scripts/preflight-prisma.mjs && tsc --noEmit`
- `npm run lint` → `eslint .` (strict CI rules, `lint:budget` guard exists)
- `npm test` → `node scripts/preflight-prisma.mjs && node --import tsx scripts/test-unit.mts`
- `npm run build` → `next build` + standalone assembly (`cp -r .next/static .next/standalone/...`)

## 0.2 Baseline verification (real output, not claims)

| Gate | Command | Result at `0989bff` |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | **EXIT 0** |
| Lint | `npm run lint` | **EXIT 0** |
| Unit suite | `npm test` | **1150 passed, 0 failed** |
| Production build | `npm run build` | **EXIT 0** (all routes render as dynamic ƒ per the CSP nonce law) |

No pre-existing failures were found, so there is no pre-existing/new failure split to report. Working tree re-verified clean after all four gates.

## 0.3 Application surface & route inventory

This app is NOT a multi-route pages app. **The canonical studio is ONE route (`/`)** hosting 17 client views switched in a Zustand store with hash-based deep links (`viewToHash`/`restoreViewFromHash` in `src/lib/store.ts`; the workspace areas anchor the hosted project id: `#/timeline/<videoId>`). The 2026-11 "one navigation map" law: the sidebar lists every destination directly; hub strips are retired; legacy ids (`assets`, `insights`) normalize at the door.

**Page routes (4 total):**

| URL | Implementation | Purpose | Navigation entry | Data source | Permission | Status | Regression risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `src/app/page.tsx` (client SPA + AuthGate) | Canonical studio — all 17 views | Sidebar (`NAV_ITEMS`), ⌘K palette, deep links | ~30 API routes, tenant-scoped | `requireUser` per route; DEFAULT-DENY middleware (`src/proxy.ts`) | **EXISTS** (mature) | Any shell change must preserve: hash law, 401 auto-reload, lazy-view loading, ONE-nav rule |
| `/login` | `src/app/login/page.tsx` | Authentication | Redirects from AuthGate | `/api/auth/login` | public (allow-listed) | **EXISTS** | LOW — do not touch |
| `/studio` | `src/app/studio/page.tsx` → `StudioApp` | ADDITIVE six-lane planner-pipeline preview | exactly ONE quiet dashboard entry ("Planner pipeline preview") | `/api/projects` | `requireUser` | **EXISTS** (adjudicated additive surface; G2 decision record `docs/decisions/0001-studio-ownership.md`) | HIGH — the adjudication forbids promoting it into the nav or forking the surfaces silently |
| `/review` | `src/app/review/page.tsx` | Reviewer's blind QC sheet | tokenized link only (`?t=`) | `/api/review/*` | token-gated, no shell | **EXISTS** | LOW — shell-less by design |

**In-app views (ViewId, all on `/`):** dashboard, create, library, workspace(+ director, storyboard, canvas, timeline, inspector as first-class pages), cast, world, voice, music, analytics, research, calendar, channels, settings; legacy aliases `assets`→cast, `insights`→analytics.

**API surface:** 180 route files under `src/app/api/` (auth, videos, videos/[id]/*, projects, jobs, jobs/cancel, channels, characters, locations, music, playbooks, billing, analytics, account, review, health, diag, …). All content routes follow `requireUser(req)` → `auth.enter()` (AsyncLocalStorage tenant scope) → `db` from `tenant-db.ts` (auto-injects `organizationId`).

**Findings on the route inventory:** no broken routes, no orphan pages, no duplicate destinations found. The two intentional aliases (`assets`/`insights`) are normalized in the store and cannot become the active view. Deep links survive reload via hash; the 401 watcher reloads into AuthGate then restores the hash. Modal/drawer flows (mobile nav Sheet, ⌘K palette, dialogs) are all inside the `/` shell — no separate entry points to audit.

## 0.4 Existing Dashboard assessment (`dashboard-view.tsx`, 778 lines)

Sections in render order: quick-start hero (Start a new project / Find your next topic / one-tap topic chips gated on the authoritative empty-studio signal), planner-pipeline-preview link, KPI row (total/in-production/ready/published — skipped on a truly empty studio), Channel Performance strip (real YouTube VideoStat aggregates), `AttentionPanel`, "Continue where you left off" card, Production Volume 7-day chart, Production pipeline breakdown (byStatus bars), Recent Projects grid (6 cards, thumbnail-first), Recent Activity feed (12 rows, drill-in).

**Strengths (keep, do not rebuild):** the R2 law is already implemented ("failure is not emptiness" — separate error cards for stats vs videos with working retry); S60 independent degradation of the two loads; honest empty-studio panel; aria-labels on the chart; bounded queries (`/api/videos?limit=6`, `take: 12` activities); thumbnails via authorized `/api/videos/:id/thumbnail` (never full videos); job polling at 8s in AttentionPanel.

**Gaps vs the master prompt (Phase 1 slice targets):**
1. **Continue card is thin** — no thumbnail, no lane, no duration, no production-stage label, no live render/job state (it shows only the video's `status` string), and no distinction between queued/running/failed/cancelled. It also silently prefers `title || topic` (fine) but picks `videos[0]`-order rather than joining live job truth.
2. **No "Open Projects" header action** — the hero's secondary action is Topic Radar; the projects list is reachable only via the sidebar or section links.
3. **Recent-projects cards have no context actions** — library-view has delete-with-confirm (`AlertDialog` + `quickDelete`, "the trash icon only ARMS the AlertDialog"); the dashboard grid lacks the same protection-grade actions.
4. **No job-state → display-state mapping** — `JobDTO.status` values (`pending/running/done/failed/interrupted/cancelled`) are surfaced raw elsewhere; the master prompt's seven canonical states (Queued/Running/Failed/Cancelled/Completed/Blocked/Unknown) need ONE pure mapping.

## 0.5 App shell assessment

**ONE shell exists** (`page.tsx`): `AppSidebar` (240px `w-60`, sticky, grouped nav) + sticky topbar (h-16 = 64px, kicker/title/subtitle masthead + ⌘K trigger) + main column (`max-w-[1400px]`, px-4 sm:px-6) + sticky footer. Mobile: Sheet nav (w-64) + hamburger. AuthGate wraps everything; CommandPalette (⌘K) is mounted at shell level; toasts (radix + sonner) mounted in the root layout; PWA service worker registered.

**Verdict: the shell is complete and correct — no second shell will be created.** `/studio` has its own minimal surface by documented adjudication (additive preview, one quiet entry); `/review` is shell-less by design. The master prompt's target navigation (Workspace/Production/Management) maps onto the existing sidebar groups (Studio/Production/Assets/Insights/Account) — renaming groups is NOT part of the slice (page-protection law: the sidebar map is an adjudicated 2026-11 artifact).

## 0.6 Reusable component & design-token inventory

- **Primitives (`src/components/ui/`)**: full shadcn/Radix set incl. `alert-dialog`, `dropdown-menu`, `context-menu`, `sheet`, `skeleton`, `card`, `button`, `toast`+`sonner`.
- **Shared dashboard primitives (`src/components/ibismuh/shared.tsx`, 714 lines)**: `StatCard`, `ErrorState`, `RetryButton`, `StatusBadge`, `Sparkline`, `TrendDelta`, `timeAgo`, `formatDuration`, `compactNumber`.
- **Specialized**: `attention-panel.tsx` (needs-attention + generating-now with per-kind resume endpoints), `production-board.tsx` (per-video stage/checkpoint/cost board backed by `GET /api/videos/[id]/board`), `lane-capability-badges.tsx`, `command-palette.tsx`.
- **Tokens (`globals.css`)**: dark theme; `--background: oklch(0.145 0.02 248)`, `--card: oklch(0.19 0.024 250)`, `--primary: oklch(0.8 0.105 205)` (cyan), sidebar surface `rgb(13 20 35)` = **#0D1423** (matches the master prompt's sidebar token exactly), brand gradient `#38bdf8→#22d3ee`; Geist + Geist Mono via `next/font`; Lucide icons; utility classes `tf-*` (focus rings, nav-active, aurora washes, hairline fades, scrollbars), `glass`, `tf-card`, `tf-num`.
- **Typography/spacing laws** (already in place): kicker/title/subtitle masthead, `rounded-2xl` cards, `max-w-[1400px]`, A3/A4 density laws documented in comments.

## 0.7 Production architecture map (verified at source)

- **Project lifecycle (`VideoStatus`)**: `draft → scripted → voiced → ready → published` + terminal `failed`; `STATUS_META` carries labels/colors/step (`types.ts`).
- **Render/job system, two layers (both verified):**
  1. **Job rows** (what `/api/jobs` returns, `Job` model): `status: pending | running | done | failed | interrupted | cancelled`, `kind` (script/voiceover/thumbnail/storyboard/render/convert/consistency/critic/verify/variants/portrait/poses/…), `entityId` (`<videoId>` or `<videoId>#scene<N>`), progress, lease+fencing (`leaseToken`, `leaseExpiresAt`).
  2. **Queue internals** (`job-status.ts`): the richer claim lifecycle `queued→leased→running→validating→ready`, failure paths `retryable-failure / quality-failure / needs-repair / retry / user-cancelled`. These are queue-subsystem states, NOT the dashboard-facing Job-row states — the dashboard must map the 6 Job-row values.
- **Lanes (authoritative `LANE_ORDER`, 8)**: classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast — each with a full contract in `lane-contracts.ts` (`LANE_CONTRACTS`, plan version, renderer, capabilities, QC profile, aspects/fps) and display titles in `LANE_UI_META_BASE` ("Classic narration", "Scene story", "Whiteboard explainer", "Motion graphics (2D)", "Character animation", "Keynote slides", "Advertisement", "Podcast"). The lane column is authoritative; `renderMode` alone cannot identify a lane (ADR 0004).
- **Stage ownership**: director-plan → script-job → convert (scene split) → storyboard/thumbnail → voiceover → render (per-lane renderer) → verify/critic/consistency QC → publish. The per-video board endpoint composes stages (script/storyboard/voiceover/render/publish) + checkpoints + costs from existing DB + job rows.
- **Next-action authority**: the workspace decides which area opens (focus + active video; `activeNavId` normalization). The dashboard's honest action is "open the production" — the backend/state machine routes the area. No client-side next-action guessing will be introduced.

## 0.8 Data source matrix (dashboard blocks)

| # | Dashboard block | Route/API | Model(s) | Permission | Query shape | Component | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | KPI overview | `GET /api/stats` | Video, Channel, Activity, VideoStat | `requireUser`+tenant | 4 parallel finds (videos w/ select, channel count, 12 activities, all videoStat rows) | `StatCard` ×4 | **EXISTS** |
| 2 | Production volume (7d) | `GET /api/stats` (`perDay`) | Video | same | computed from videos select | bar row (aria-labelled) | **EXISTS** |
| 3 | Pipeline breakdown | `GET /api/stats` (`byStatus`) | Video | same | computed | progress bars | **EXISTS** |
| 4 | Channel performance | `GET /api/stats` (`performance`) | VideoStat | same | latest-snapshot aggregation + 7d stable cohort | Sparkline/TrendDelta | **EXISTS** |
| 5 | Needs attention | `GET /api/jobs?limit=40` | Job | same | `jobHistory(40)` | `AttentionPanel` (8s poll) | **EXISTS** |
| 6 | Generating now | `GET /api/jobs?limit=40` | Job | same | same response, `status==="running"` | `AttentionPanel` | **EXISTS** |
| 7 | Continue production | `GET /api/videos?limit=6` + `GET /api/jobs?limit=40` (join) | Video, Job | same | `VIDEO_LIST_SELECT` (slim projection, F-8) | dashboard-view card | **PARTIAL** — slice target: thumbnail, lane, stage, duration, job-state chip |
| 8 | Recent projects | `GET /api/videos?limit=6` | Video (+latestStatsMap, 1 query) | same | bounded `take: limit≤200` | 6-card grid | **PARTIAL** — slice target: context menu + guarded delete |
| 9 | Activity feed | `GET /api/stats` (`recent`, take 12) | Activity ⋈ Video | same | ordered desc | drill-in list | **EXISTS** |

MISSING/BLOCKED rows: none — every block has a real, tenant-scoped source. The usage/capability aggregates (`GET /api/account/usage?days=N`, per-user) exist but are NOT wired into the dashboard; wiring them is a **Phase 2** item (Usage & capacity block), not a slice blocker.

## 0.9 Security audit (dashboard-relevant)

Verified patterns (all first-hand): DEFAULT-DENY middleware (`src/proxy.ts`, public allow-list = auth endpoints + YouTube callback; production fail-safe refuses boot without `IBISMUH_STUDIO_AUTH_SECRET`); every dashboard data route re-checks `requireUser` route-level (the F-2 law: middleware alone never authorizes); tenant scoping via ALS + `tenant-db.ts` `$extends` injecting `organizationId` (raw `@/lib/db` imports lint-blocked; `e2e/isolation.spec.ts` + `test:tenant-isolation` pin it); thumbnails/MP4 stream through tenant-checked authorized routes (`mp4` is presigned/range-aware, RFC 9110 windows — dashboard cards never download full videos server-side); PBKDF2 + server-side revocable sessions; CSRF origin-check on mutations; AES-256-GCM provider credentials; `redact.ts`/`errorText` truncation on error surfaces; login lockout via AuthAttempt table. **No leaks found in the dashboard's data paths.** Rate-limit buckets remain in-process (documented, advisory) — pre-existing, not dashboard-scope.

## 0.10 Performance audit

Verified: list endpoints are bounded (`limit` clamped ≤200; videos list uses slim `VIDEO_LIST_SELECT` — megabyte doc columns excluded, F-8); `/api/stats` reads 4 bounded selects and aggregates in-process (videoStat grows unbounded per sync — acceptable at current scale, flagged); one-query `latestStatsMap` avoids N+1 for per-video stats; attention jobs capped at 40; thumbnails served as images, never full videos; views lazy-load per view with `ssr:false` + cached after first visit (boot-payload fix documented in `page.tsx`); Activity list scrolls in a `max-h-80` container. **Cards never fetch whole videos.** No N+1 in the dashboard path. `continueCandidate` join adds ONE bounded `/api/jobs?limit=40` call already paid by AttentionPanel.

## 0.11 Existing defects & regression risks

1. `/api/stats` fetches **all** videoStat rows (`findMany` without take) — growth-bound; fine now, flagged for Phase 2 (usage block) rather than fixed silently in the slice.
2. `AttentionPanel` silently swallows fetch errors to `[]` (jobs===null → renders nothing) — acceptable but the continue-card join must NOT copy this: its chip must read "Unknown" on failure, never "no jobs".
3. The dashboard's continue-candidate rule (`!published && !failed && !ready`) is an existing product law — preserved verbatim in the slice; changing the resumability definition is out of scope.
4. `readme`-level note: `/studio` is an adjudicated additive surface; any dashboard wording must keep it "quiet and honestly labeled" (G2).
5. Deep-link/hash, 401 auto-reload, lazy-view and ONE-nav laws are load-bearing shell behaviors — the slice must not restructure `page.tsx`.

## 0.12 Missing-source analysis

No dashboard block lacks a source. The master prompt's "resolution" for the continue card maps to lane contract data (aspects/fps) + `videoDuration`; per-video stored resolution does not exist as a column, so the card will show duration (real) and lane (real) and omit resolution rather than invent it (honest-N/A law).

## 0.13 File-level implementation plan

**Phase 1 (this branch, vertical slice):**
1. `src/lib/ibismuh/dashboard.ts` (NEW) — pure module: `JobDisplayState` (queued/running/failed/cancelled/completed/blocked/unknown), `jobDisplayState(status)`, `jobStateChipMeta(state)` (label/icon/color classes per the color law), `continueCandidate(videos, jobs)` (existing resumability law + most-recent-job join), `laneTitle(lane)` (from `LANE_UI_META_BASE`).
2. `src/components/ibismuh/views/dashboard-view.tsx` — join `/api/jobs?limit=40` into the load (independent failure → Unknown, R2); hero gains "Open Projects" secondary action; continue card v2 (thumbnail, lane chip, stage label, duration, live job-state chip, timeAgo, Resume → workspace); recent-projects cards gain a per-card action cluster (Open / Reuse topic / Delete-armed AlertDialog mirroring library-view G8/quickDelete law) without breaking click-to-open.
3. `scripts/test-unit.mts` — pure units for `jobDisplayState` (every Job-row status + unknown fallback), `continueCandidate` (selection law, job join, terminal-video exclusion), `laneTitle` fallback.
4. `package.json` — no new scripts (tests ride the existing suite).

**Phase 2 (data-driven expansion, later commits):** Usage & capacity block (wires existing `/api/account/usage` + `StorageUsage` — server aggregates only); Production overview refinements (per-lane counts from `byStatus`×lane if the stats route gains a lane groupBy); Attention-required upgrade to per-checkpoint detail from the board contract; Activity feed pagination guard. All server-authoritative, bounded, no invented metrics.

**Phase 3:** command palette extensions (already exists — extend with recent-projects actions), global search surface, notifications centre built on the existing Activity + Job rows (no new event system).

## 0.14 First vertical slice (recommended, minimal)

Exactly Phase 1 item 1–3 above: ONE new pure module + ONE view upgrade + unit tests. No shell changes, no new endpoints, no schema changes, no new dependencies.

## 0.15 Deferred features

Renaming nav groups to the master prompt's target taxonomy (protected by the one-nav law); per-video stored resolution column; Redis-backed rate limits (§2.1 open row); org-level usage view (Stage 5 admin dashboard, pre-planned).

## 0.16 Open blockers

None. LLM provider keys being absent (per the repo's P6 notes) blocks live AI planning, not any dashboard surface — every dashboard block reads local DB state and degrades honestly.

---

*All baseline numbers in §0.2 are from real command runs at `0989bff` in this working clone (Node v24.23.0). The slice work below commits on top of that SHA and re-runs all four gates.*

---

## 0.17 Implementation evidence (the approved Phase 1→3 run)

Executed per the operator's "Approved continue till you finish" — all four gates re-run after EVERY phase. Authoritative local history on `dashboard/phase1-vertical-slice`:

| Phase | Local commit | Content | Gates after |
| --- | --- | --- | --- |
| Baseline | `0989bff` (unchanged) | — | typecheck 0 · lint 0 · unit 1150/0 · build ok |
| Phase 0 | audit doc (rides the Phase-1 commit) | this file — 17 audit deliverables | — |
| Phase 1 | `8c56184` | `lib/ibismuh/dashboard.ts` (job-state display law, continue-candidate law, lane-title law) · continue card v2 (thumbnail, lane, stage, duration, LIVE job-state chip; five UI states) · hero "Open Projects" · recent-projects reuse + arm-then-confirm delete · third independent load (`/api/jobs?limit=40`) | typecheck 0 · lint 0 (fixed a real hooks-after-early-return) · unit 1150/0 · battery 16/0 · build ok |
| Phase 2 | `898d4d4` | `byLane` in the SAME stats read (no extra query) · "By engine" lane summary (unassigned bucket honest, drift visible) · `UsageCapacityCard` on the existing `/api/account/usage` aggregates (own error row, zero-is-a-reading) · `byLaneCounts`/`formatBytes`/`formatUsd` pure helpers | typecheck 0 · lint 0 · unit 1150/0 · battery 24/0 · build ok |
| Phase 3 | `7bac614` | `NotificationsCentre` topbar bell over existing job rows (badge = failed+blocked via the ONE mapping, quiet-when-quiet, opens productions) · palette deepened to the bounded 100-row slim projection | typecheck 0 · lint 0 (strict react-hooks rules caught a dead alive-guard; fixed) · unit 1150/0 · battery 27/0 · build ok |
| Close-out | `7d218fc` | evidence record (this section) | gates re-verified at close-out: typecheck 0 · lint 0 · unit 1150/0 · battery 27/0 · build ok |

**Design vs. functional completeness** (independent tracking per §15):
- Functional: 9/9 dashboard blocks have real, tenant-scoped, bounded data paths; the continue card's render/job states use the six Job-row statuses → seven display states; destructive actions arm-then-confirm; zero/unknown/unavailable/N-A states implemented per block.
- Design: tokens unchanged (sidebar #0D1423, cards, primary cyan); Geist/Lucide kept; 12-col-ish grid preserved (`max-w-[1400px]`); desktop + sm breakpoints verified by build; LCP/INP/CLS **NOT MEASURED** (no runtime in this sandbox) — flagged, not claimed.

**Constraints honored:** no second shell · no competing systems (no new registries/state-machines/orchestrators/accounting/event systems) · no schema changes · no new endpoints · no new dependencies · queue truth never faked (queued ≠ completed; a submit success is never rendered as a finished video) · no full-video downloads anywhere (thumbnails/MP4 ride the authorized routes only).
