# Lane Gap Analysis — benchmark coverage audit at `5659982`

- **Audited commit:** `565998266ddbf00cec865bb0b390bfbca9659fc2` · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13 — the CI gap, the gitignored-golden findings and the §4 drift register were re-checked at the current tree; ledger: `reconciliation-2026-12-13.md`)
- **Method:** evidence-tier audit. Tiers: **T0** automated unit · **T1** deterministic battery · **T2** committed golden render · **T3** production-shaped sample · **T4** agent inspection (frame/motion sweep recorded) · **T5** human review (blinded, rubric) · **T6** provider-backed measurement.

## 1. Coverage matrix (verified state)

| Lane | T0 unit | T1 battery | T2 golden | T3 sample | T4 agent | T5 human | T6 provider |
| --- | --- | --- | --- | --- | --- | --- | --- |
| classic | yes (suite) | benchmark-classic + golden harness | yes (8.9 s @1080p30) | not started | not started | not started | **not-verified** (narrative-coherence) |
| story | yes | continuity + genre batteries | yes (14.8 s) | not started | not started | not started | **not-verified** (ai-painted-art) |
| whiteboard | yes | full battery set + P2B trio (24/22/26) | yes (3 s + 44.7 s acceptance sample) | **yes** (P6 package) | **yes** (`AGENT INSPECTED`) | checklist exists, **unfilled** | TTS/LLM **BLOCKED** (no key); P2B visual gain unproven |
| graphics2d | yes | s123 proof + design system | yes (4 s) | not started | not started | not started | zero-AI by law |
| character | yes | rig batteries + blind-rubric criterion | yes (3 s @270p, smoke scale) | not started | not started | not started | **not-verified** (native-sync; five-shape mouth swap) |
| slides | yes | `bench:slides` PSNR (CI) | yes (6 s, 9:16) | not started | not started | not started | **not-verified** (llm-deck-planner) |
| advertisement | yes | 15-check battery incl. real render (CI) | rendered into gitignored `validation/` | not started | not started | not started | zero-AI by law |
| podcast | yes | 13-check battery incl. real render (CI) | rendered into gitignored `validation/` | not started | not started | not started | waveform honesty law; real-speech quality un-measured |

Overlays: documentary discipline has T1 (8 CI-wired checks) but no T3+; islamic-history has T1 probes (acceptance + dense QC) riding host lanes; spotlight-ad playbook and podcast direction profile have T1 contract batteries; social/shorts delivery has no dedicated benchmark.

## 2. Per-lane gap records

### classic (Gaps C-1…C-3)
- **C-1 (T3):** no production-shaped sample at the current revision; the golden is an 8.9 s smoke fixture.
- **C-2 (T5):** no human review of composition/pacing against the §5.1 rubric.
- **C-3 (T6):** `narrative-coherence` un-measured — needs the provider-key cost decision; deterministic goldens cannot fill this.

### story (Gaps S-1…S-3)
- **S-1 (T3):** no production-shaped multi-scene sample demonstrating cross-scene continuity.
- **S-2 (T5):** no human judgment of art coherence and Director shot grammar.
- **S-3 (T6):** `ai-painted-art` un-measured.

### whiteboard (Gaps W-1…W-4) — most advanced, two governance gaps
- **W-1 (P0, governance):** the P2B trio + choreography benchmark are **not CI-wired**; `p2b-integration-design.md` §158/186 claims they are. A P2B regression can merge under a green generic CI.
- **W-2 (P0, evidence):** the P2B A/B rendered benchmark (document-order vs choreography, 194 frames both arms, timing envelope preserved) exists only as a gitignored artifact — not commit-addressable, no tracked receipt; the *visual superiority* claim is therefore still unproven, only *order transformation + timing preservation* is proven.
- **W-3 (T5):** `docs/whiteboard/p5-human-visual-review-checklist.md` unfilled; no `HUMAN REVIEWED` status exists in the repository.
- **W-4 (T6):** narration/LLM halves BLOCKED on keys; the P2B benchmark's narration was a receipted synthetic slot.

### graphics2d (Gaps G-1…G-2)
- **G-1 (T3):** motion primitives are proven; style breadth is not — no multi-style production sample.
- **G-2 (T5):** no human judgment across animation styles.

### character (Gaps K-1…K-3)
- **K-1 (T2→T3):** golden is 480×270@3 s smoke scale; no production-shaped character sample.
- **K-2 (T6):** `native-sync` un-measured; the five-shape mouth swap is declared — the rubric must judge whether it is *acceptable*, not pretend it is lip-sync.
- **K-3 (T5):** no human review of movement vs. facial performance.

### slides (Gaps P-1…P-3)
- **P-1 (T3):** 9:16-only golden; no 16:9 production-shaped deck sample.
- **P-2 (T6):** `llm-deck-planner` un-measured.
- **P-3 (T5):** no human judgment of presentation design.

### advertisement (Gaps A-1…A-3)
- **A-1 (T2):** golden is not commit-addressable (gitignored `validation/`); needs the tracked-receipt law.
- **A-2 (T3):** no realistic-brief production sample (hook/brand/product presentation judged on real briefs).
- **A-3 (T5):** no human judgment of persuasive effectiveness.

### podcast (Gaps PC-1…PC-3)
- **PC-1 (T2):** same gitignored-golden issue as A-1.
- **PC-2 (T3):** no real multi-speaker production sample (real speech, waveform alignment on real audio, caption accuracy).
- **PC-3 (T5):** no human judgment.

## 3. Cross-cutting gaps

- **X-1 (parity):** preview≡export parity is measured only for whiteboard; 7 lanes `NOT VERIFIED`.
- **X-2 (manifest):** `mp7-lane-manifest-2026-11-28.json` under-reports advertisement/podcast goldens (batteries render real goldens; manifest says gaps) and duplicates the character entry — consolidation was already queued as P6 Phase 4.
- **X-3 (receipt addressability):** `validation/` gitignore is correct for large media but there is no committed *tracked receipt* pattern for milestone evidence produced there (P2B is the live case).
- **X-4 (journey evidence):** no user-facing journey walkthrough recorded at the current revision (`test:journey-ux` is a unit battery, not a recorded walkthrough).

## 4. Documentation drift register (exact locations, mechanical fixes)

| # | Location | Drift | Fix |
| --- | --- | --- | --- |
| D-1 | `docs/whiteboard/p2b-integration-design.md` lines 158, 186 | claims `test:p2b-integration` + CI steps registered; `ci.yml` has none | reword to "script registered; CI wiring pending (roadmap R-2)" or wire CI first |
| D-2 | `docs/whiteboard/p2b-integration-design.md`, `docs/whiteboard/p2b-m0-baseline-2026-12-12.md` | anchored at `a595444`; main is now `5659982` (P2B merged via PR #92; CI run `48877945127` 9/9) | add a dated reconciliation note with the merge commit + run id |
| D-3 | `ARCHITECTURE.md` lines 40, 113, 261 | "Node 20" vs `package.json` `engines.node >=24.0.0` | update the three references |
| D-4 | `lane-contracts.ts` `LANE_OVERLAY_STAGES` podcast entry note | says "Nothing produces podcast-shaped output … MISSING as a production system" while `LANE_CONTRACTS.podcast` exists with enforced speaker-turn/waveform criteria and a 13-check battery | reword to scope the note to the *direction profile on classic*, and point to the engine lane |
| D-5 | `docs/production-readiness.md` | governing roadmap anchored at 2026-11-13 (`d023a01`); P6 + P2B milestones since then are not reflected | add a status pointer to the P6 audit + scoreboard + this directory |

## 5. Prioritized remediation ledger

| Priority | Item | Unlocks |
| --- | --- | --- |
| P0 | R-1: reconcile P2B docs (D-1, D-2) + add a tracked, commit-qualified P2B receipt | honest evidence for the newest merge |
| P0 | R-2: wire `test:p2b-integration`, `test:compiled-stroke-ir`, `test:stroke-choreography` (+ a bounded render step or artifact-producing job) into CI, with a drift assertion that every `test:*`/`bench:*` script in `package.json` appears in CI or in a documented exclusion list | P2B cannot regress silently; W-1 closes |
| P0 | R-3: complete the whiteboard human visual review checklist (W-3) — the only lane with an `AGENT INSPECTED` artifact today | first `HUMAN REVIEWED` in the repository |
| P1 | R-4: P2B A/B *visual* benchmark per `benchmark-test-plan.md` §6 with blind scoring | proves or retires the choreography superiority claim |
| P1 | R-5: production-shaped samples for the remaining 7 lanes (one standardized brief each, per `benchmark-test-plan.md` §2) | fills T3 across the board |
| P1 | R-6: fix D-3/D-4/D-5 + manifest under-reporting (X-2) | agents stop reading stale architecture |
| P2 | R-7: parity batteries beyond whiteboard (X-1) | preview/export honesty per lane |
| P2 | R-8: shorts/delivery benchmark (§6 delivery rubric) | social claim becomes evidence-backed |
| P2 | R-9: provider-backed measurement program (T6 across classic/story/character/slides) — requires the operator's key/cost decision | the four `not-verified` criteria become measured |
