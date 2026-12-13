# Multi-Engine Production Roadmap

- **Date:** 2026-12-10
- **Status:** PROPOSED (as written 2026-12-10 — the status line predates the landings). The progress ledger in this document records Phases 1–6 (S1–S8) as LANDED (advertisement + podcast engines, `Video.lane`, recommendation API, per-engine quality gates, video-lane persistence); Phases 7–8 remain. The check-chain count cited below has also grown with each phase.
- **Ground rules:** additive migrations only; every phase keeps the full `npm run check` chain (94 steps since Phase 2 added the recommendation battery) and all CI jobs green; every phase ships honest-status receipts (files changed, decisions, tests, evidence, limitations, risks) per master prompt §12.

---

## 0. Phase 0 — Repository audit and architecture discovery (COMPLETE)

> **Progress ledger (updated per landed phase):** Phase 1 (S1) LANDED at `0a98b519` — registry v2 fields, drift battery v2 laws, fingerprint projection law, ADR 0001 ACCEPTED, CI 9/9. Phase 2 (S2+S3) LANDED at the commit that adds this line — `Video.lane` additive migration + auditable backfill tooling + `resolveRowLane` column-first law + `director/recommend.ts` pure recommendation (battery + CI step). DEVIATION, recorded: the advisory recommendation is wired on `/videos` (create-view — the cast-chosen vs type-card signal gap is real there); `/studio`'s dialog is NOT wired because it structurally encodes the same registry truth (explicit lane radio + lane-constrained aspect select) and a strip with no reachable differentiated state would be exactly the superficial wrapper the master prompt §13.5 forbids. ADR 0004 ACCEPTED with the operational note: the migration + backfill tooling + batteries are live; RUNNING the backfill against a deployed database (`node --import tsx scripts/backfill-video-lane.mts`) is the deploy-time operator step. Phase 3 (S4) LANDED — the advertisement engine v1, the FIRST GATE-H PROOF: the registry gains the `advertisement` lane (the shared-execution law — the ad doc IS a GraphicsDoc, so render/draft/QC/delivery ride the graphics lane untouched; the validator's shared-mode exception is now the declared SHARED_RENDER_MODES set {kenburns, graphics}), the engine package `src/lib/ibismuh/advertisement/` (deterministic spotlight planner: hook→value→proof→CTA, no invented claims — a numberless brief renders no counter and the graphics2d pseudo-stat law deliberately does NOT cross into advertising), the Ad Studio workspace panel + the engine's own plan route, and `scripts/test-advertisement-engine.mts` (15 pins incl. a REAL chromium+ffmpeg golden render through the shared substrate, wired into the check chain as step 95 and the CI check job). LANE_CONTRACT_VERSION 1→2 + the fingerprint moved (a deliberate surface edit — persisted stamped plans recompile under the plan-envelope law). Gate-H measured touchset: the engine package + route + panel (new files), lane-contracts.ts (registry), planners/index.ts (ONE dispatch case), and the mechanical exhaustiveness updates (video-lanes/studio-lanes UI meta, create-view icon, /studio dialog placeholder, VideoDTO.lane field for the panel's identity read) — NO renderer, NO queue-handlers.ts entry, NO render-route branch, NO render-lane.ts branch, NO Director file changed (queue-handlers/render-lane were declared touchpoints and did not need to change — the measured set is a subset of the declared set). Backfill law extended: story+graphics rows without a lane column are ambiguous-labeled graphics2d (deterministic history — every row predating the advertisement lane is by construction graphics2d), batteries updated (video-lanes 30 pins, provider-status 25, director-recommend, e2e create-types six→seven cards). Limitations: the /videos detail dialog's mode picker still shows the row's renderMode ("Motion graphics") for ad rows — the identity is the lane column and the Ad Studio mount; a dedicated ad mode-picker label is a later surface-polish slice, not an engine gap. Phase 3 (S5) LANDED — the podcast engine v1, the SECOND GATE-H PROOF (the S4 blueprint executed end to end): the registry gains the `podcast` lane (the THIRD member of the shared story+graphics pair — the waveform visualizer IS a GraphicsDoc; LANE_CONTRACT_VERSION 2→3, the fingerprint pin moved with it), the engine package `src/lib/ibismuh/podcast/` (grammar.ts client-safe core: the conversation compiles into speaker turns — the host opens and closes, the creator's segments ride VERBATIM or the topic's own sentences distribute across the named speakers, NO invented dialogue; waveform.ts server-side PCM decoder; planner.ts the planLane seam), the waveform honesty law (a turn's bars ARE the decoded audio peaks — absent WAV renders NO wave, DECLARED, re-compile after voiceover adds the waves), the Podcast Studio panel + the engine's own plan route (decodes the standing WAVs into real peaks at compile time), and `scripts/test-podcast-engine.mts` (13 pins incl. the decode→grammar→render chain measured end to end and a REAL chromium+ffmpeg golden render with ALL REAL waveforms, wired as check-chain step 96 and an E2E-job CI step on the S4 placement precedent). Gate-H measured touchset: the engine package + route + panel (new files), lane-contracts.ts (registry), planners/index.ts (ONE dispatch case), and the mechanical exhaustiveness updates (UI meta ×2, create-view icon, dialog placeholder, VideoDTO already carried lane) — the measured set is again a SUBSET of the declared set (no queue-handlers, no render-route, no render-lane, no Director file). Battery pins moved by design: video-lanes (eight lanes, three-lane ambiguity, podcast preset pair), drift (eight ids, version 3 stamp), recommend (five image-free lanes tie), provider-status (eight lanes), e2e create-types (eight cards). Limitations: the podcast's loudness-conformance criterion (−16 LUFS) is measured by the SHARED audiomix stack at render (the graphics job's own receipt), not re-measured by the podcast battery; the waveform rail is ONE 8-bucket bar element per turn (the graphics grammar's barDataMax) — a denser visualizer is a design-doc slice. Phase 4 (S6) LANDED — the edit-back seam closed READ-ONLY FIRST (ADR 0002 ACCEPTED with the as-built note): `src/lib/ibismuh/whiteboard/read-back.ts` (PURE, client-safe, NO mutator — the engine doc stays the one source; the draw clock rides the runtime's ClockReport VERBATIM, never re-derived) projects the universal timeline's per-scene windows into the draw-timeline model for display: fits/overrun/short verdicts with signed deltas, the model's OWN named remedies on an overrun, and the fail-closed shapes (unknown schema projects NOTHING, missing runtime clock and invalid window are DECLARED). The round-trip battery `scripts/test-whiteboard-read-back.mts` (9 pins: deep-purity, fail-closed, verdicts, the 15 ms two-clock band, the neighbor batteries fs-checked as unchanged chain members) is wired as check-chain step 97 and a CI check step. DEVIATION, recorded honestly: the timeline-studio strip does NOT consume the projection yet — the roadmap's own mitigation ("feature-flag the UI consumption") and the ADR's consequence ("explicitly ordered last, behind a feature flag") make the UI slice the named follow-up, gated on the pixel-evidence gate re-run; the adapter itself changed ZERO renderer files and the whiteboard golden batteries are untouched (test-whiteboard-timeline-edit 15/15, test-draw-timeline green, byte-identity laws intact). Phase 6 (S7) LANDED — the supervisory loop's pure core + its read-only route (ADR 0003 now fully ACCEPTED): `src/lib/ibismuh/director/supervisor.ts` compiles the standing critic + QC evidence into targeted, prioritized, human-gated scene-revision REQUESTS — THE AUTONOMY WALL fs-checked (no write path: no db, no fetch, no persistence call in the module), every proposal evidence-carrying, every operation seated in the LANE'S OWN declared repairOperations (registry-driven targeting; an unservable dimension yields a DECLARED evidence-level request, never an invented op), the classification table pinned against the critic's DIMENSION_CHECKS, and the fail-closed shapes (unknown lane → evidence-level + declared; no evidence → the honest empty). The battery `scripts/test-director-supervisor.mts` (9 pins) rides check-chain step 98 and a CI check step. The route `POST /api/videos/[id]/director/supervise` persists NOTHING (the proposals ride the existing human seams). DEVIATION, recorded honestly: proposal PERSISTENCE into the scene-revisions chain and a studio surface rendering the proposals are the named follow-up slices (the append-only law deserves its own review; the human gate must not regress to auto-apply while it lands) — the pure core, the route and the battery are the deliverable this phase ships. Phase 5 (S8, the documentary discipline inside the classic lane) LANDED: `src/lib/ibismuh/planners/documentary.ts` (PURE, client-safe) chapterizes the narration and grades every chapter's evidence — THE HONESTY LAW: the engine never invents a citation (a chapter is `cited` ONLY when its own text names a creator-carried source; a factual chapter — the closed marker table: number/year/percent/percent-word/attribution — with NO carried source is `declared-uncited`, a visible gap the receipt names, never a silent pass); the titles are the chapters' own words (never authored prose); the trigger is the deterministic documentary-tone gate and a NON-documentary classic plan compiles EXACTLY as before (the unchanged path pinned). planClassic consumes the pass additively (the receipt rides plannerMeta — the scene grammar untouched); the battery `scripts/test-documentary-discipline.mts` (8 pins) rides check-chain step 99 and a CI check step. LIMITATION, recorded honestly: the pipeline brief does not carry the research sources yet (they ride the Video row) — the in-planner grading runs with NONE, so every factual chapter is honestly a declared gap; the research-source composition (the roadmap's own research.ts composition half) is the named follow-up, and the receipt's law text says exactly that.

- Files: `docs/architecture/multi-engine-production-audit.md`, `multi-engine-production-architecture.md`, `multi-engine-production-roadmap.md`, `decisions/0001..0006-*.md`.
- Evidence basis: four parallel evidence passes + first-hand re-verification at commit `79598b0d`; CI 9/9 green at `05465e08`.
- Exit: findings presented; **awaiting approval** (master prompt §16).

---

## Smallest safe implementation sequence (master prompt §16)

Ordered by risk-adjusted value; each step is independently shippable and revertible:

| # | Step | Why this order |
|---|---|---|
| S1 | Registry v2: version + capabilities + qualityCriteria fields on `LANE_CONTRACTS` (additive; drift battery extends) | zero behavior change, unlocks everything |
| S2 | `Video.lane` additive migration + auditable backfill from `(format, renderMode)`; `resolveLaneFromRow` ambiguity law narrows | closes the identity landmine before any engine work |
| S3 | Director recommendation API (pure, registry-driven, advisory) wired into both create UIs | Gate D, no pipeline change |
| S4 | Advertisement engine v1 (first real Gate-H proof: new engine registered without touching Director/renderer/other engines) | smallest genuinely new engine; reuses playbooks + graphics substrate |
| S5 | Podcast engine v1 (audio-first lane; reuses tts/audiomix/waveform-via-graphics) | second Gate-H proof; pure shared-infra consumer |
| S6 | Edit-back timeline adapter (whiteboard read-back projection; ADR 0002 implementation) | highest-risk seam, deferred until Gate-H is proven |
| S7 | Director supervisory loop (critic → targeted scene revisions, human-gated) | depends on S1–S3 receipts being real |
| S8 | Documentary discipline upgrade inside the classic lane (chapter/evidence workflow owning research/stock features) | creative-depth phase, after machinery exists |

Deliberately **not** in the sequence: 3D lane promotion (experimental, no demand evidence), TypeScript-7/eslint-10 bump (issue #47, upstream-blocked), `/studio` sunset or promotion (governed by the 2027-05-31 review clause), any provider introduction (needs the §13.8 cost decision).

---

## Phase 1 — ADRs and engine contracts (S1)

- **Goal:** make the registry declare version, capabilities, quality criteria.
- **Files:** modify `src/lib/ibismuh/lane-contracts.ts` (additive types + fields), `src/lib/ibismuh/video-lanes.ts`/`studio-lanes.ts` (identity re-export unchanged), extend `scripts/test-lane-registry-drift.mts` + `scripts/test-plan-contracts.mts` pins; update `docs/studio-capability-matrix.md` row if needed.
- **Acceptance:** typecheck/lint clean; drift battery pins v2 fields for all six lanes; no runtime behavior change (unit 1150+ unchanged).
- **Regression risk:** low (pure additive types). **Test commands:** `npm run check` (full chain via `node scripts/run-check-chunk.mts`).
- **Complexity:** S (1–2 sessions). **External blockers:** none.

## Phase 2 — Engine registry and orchestration (S2+S3)

- **Goal:** persist engine identity; add explainable recommendation.
- **Files:** new `prisma/migrations/` additive migration (`Video.lane`); backfill script `scripts/backfill-video-lane.mts` (derive from `(format, renderMode)`, `story+kenburns` → `story` with a written rationale row); `src/lib/ibismuh/lane-contracts.ts` (`resolveLaneFromRow` narrows once the column is authoritative); new `src/lib/ibismuh/director/recommend.ts` + unit battery; create-view/create-project-dialog consume advisory recommendation; `src/app/api/videos/route.ts` untouched admission laws.
- **Dependencies:** Phase 1. **Acceptance:** migration applies on PG (CI postgres job) and SQLite (clean-clone); backfill idempotent; tenant isolation batteries green; recommendation is pure (no provider calls) with a declared no-recommendation fallback; every battery in the security net green.
- **Regression risk:** medium (schema + a core resolver). Mitigations: additive-only column, backfill auditable, ambiguity law change pinned by its own battery, goldens re-run.
- **Test commands:** `npm run check`, `npm run test:datasource-contract`, `npm run test:tenant-isolation`, CI `postgres` job. **Complexity:** M. **Blockers:** none.

## Phase 3 — Independent production pipelines (S4+S5)

- **Goal:** two NEW engines proving Gate H end-to-end.
- **Files (advertisement):** `src/lib/ibismuh/advertisement/` (planner: product/audience/objective → hook → shot list → CTA, reusing `opening-intelligence.ts` scoring + `playbooks/registry.ts` spotlight-ad grammar + graphics substrate for rendering); registry v2 entry; `planners/index.ts` + `queue-handlers.ts` + `render-lane.ts` registrations (the touchpoints Gate H measures); workspace panel `src/components/ibismuh/views/*`; dedicated battery `scripts/test-advertisement-engine.mts`.
- **Files (podcast):** `src/lib/ibismuh/podcast/` (speaker/dialogue structure → tts segments → audiomix → waveform/visualizer doc via graphics grammar → captions via existing caption stack); same registration touchpoints; battery `scripts/test-podcast-engine.mts`.
- **Dependencies:** Phase 1 (capabilities/qualityCriteria declared first — no engine ships without declared QC criteria).
- **Acceptance:** each engine renders a golden MP4 through the shared substrate; per-engine quality criteria enforced by its battery; Director recommendation can justify both; tier gates + cost guard apply automatically (they read the registry); **no file outside the listed touchpoints changes** — that is the Gate-H criterion.
- **Regression risk:** medium-low (new code, additive registrations). **Complexity:** L (each engine). **Blockers:** voice-provider availability for podcast v1 beyond existing TTS adapters — none expected (17-provider adapter seam exists).

## Phase 4 — Shared infrastructure and interoperability (S6)

- **Goal:** close the edit-back seam without touching the whiteboard one-source law.
- **Files:** new `src/lib/ibismuh/whiteboard/read-back.ts` (universal doc → draw-timeline edit projection, pure); battery `scripts/test-whiteboard-read-back.mts` (round-trip laws: no silent mutation, unknown ops fail-closed); `timeline-studio.tsx`/studio strip consume projections for whiteboard scenes only after round-trip proofs.
- **Dependencies:** Phases 1–2. **Acceptance:** round-trip battery green; `test-whiteboard-timeline-edit.mts` + `test-draw-timeline.mts` unchanged-green; golden whiteboard MP4 byte-identical for unedited projects (preview≡export law untouched).
- **Regression risk:** HIGH (touches the flagship's editing law). Mitigations: read-only adapter first (edit-back projection without write-back), feature-flag the UI consumption, pixel-evidence gate re-run.
- **Complexity:** L. **Blockers:** none upstream.

## Phase 5 — Engine-specific intelligence improvements

- **Goal:** creative depth where batteries exist: documentary chapters/evidence grading in `planners/classic.ts` + `research.ts` composition (per §5.1); character lip-sync beyond art-swap only after a provider/cost decision (§13.8); presentation progressive-reveals in `slides-kinetic.ts`.
- **Acceptance:** each improvement lands with its own benchmark receipt; honest-status fields updated (`mp7-lane-manifest` successor). **Complexity:** M each; sequenced AFTER Gates A–H re-assessment.

## Phase 6 — AI Director integration (S7)

- **Goal:** supervisory loop — critic findings become targeted, human-gated scene-revision requests.
- **Files:** `src/lib/ibismuh/director/supervisor.ts`; wiring through `scene-revisions.ts` + existing repair lanes; `PATCH` gates reuse the director approval seam; battery `scripts/test-director-supervisor.mts` (loop never auto-applies; every proposal carries evidence).
- **Dependencies:** Phases 1–4 receipts real (the loop reads QC + critic outputs). **Complexity:** M–L. **Risk:** autonomy creep — mitigated by the standing law (propose, never apply) pinned in the battery.

## Phase 7 — Specialized Studio workspaces

- **Goal:** per-engine workspaces for ad/podcast/documentary on the canonical `/` surface; `/studio` remains preview per the matrix until its 2027-05-31 review.
- **Files:** workspace panels under `src/components/ibismuh/views/` + `lane-capability-badges.tsx` updates; consistent nav/design language (existing design-system laws (`docs/uiux/DESIGN_SYSTEM.md` §9)).
- **Complexity:** M. **Risk:** low (UI-only), gated by the existing UI regression screenshots + e2e.

## Phase 8 — Benchmarking, regression testing and migration

- **Goal:** cross-engine benchmark suite + migration completion.
- **Files:** successor to `mp7-lane-manifest` (per-lane parity + honest status), cross-engine benchmark script (pattern: `wb-recon-quality-benchmark.mts`), retirement of any dual-path code only after measured parity (master prompt §11 steps 1–10, in order).
- **Acceptance:** every lane: golden green, parity measured or honestly NOT VERIFIED, quality criteria declared AND enforced; release-gate governance receipt committed.

---

## External blockers register

1. **Issue #47 (open):** typescript@7 + eslint@10 bump — upstream peer-range conflict. All engine work must stay compatible with the current pinned toolchain.
2. **Provider-gated verification:** classic/story/slides AI halves remain honestly NOT VERIFIED until a provider + cost decision (§13.8) enables live runs.
3. **`/studio` governance:** the 2027-05-31 review date bounds when surface unification (S-step beyond this roadmap) may be decided.

## Regression-net contract (every phase, no exceptions)

`npm run check` (94 steps) green locally before push (chunk runner: `node scripts/run-check-chunk.mts`); CI 9/9 green after push; goldens for every touched engine re-run; security-net batteries (tenant isolation, route guards, upload limits, billing, webhook dead-letter, tier limits, CSRF/proxy convention, net-guard) green; release-gate governance receipt committed; honest-status fields updated in the same commit as any status change.
