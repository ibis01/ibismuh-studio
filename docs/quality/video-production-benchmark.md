# Video Production Benchmark — the Master Quality Specification

- **Audited commit:** `5659982` · **Adopted:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13, docs-only delta — see `reconciliation-2026-12-13.md`) · **Status:** M0 specification (gates are declared here; enforcing batteries and receipts land per the roadmap)
- **Constitutional basis:** ADR 0006 — criteria are per-engine, declared in the registry (`qualityCriteria[]`), enforced by batteries, and honestly marked `not-verified` where reality has not been measured. A universal weighted score across production types is forbidden.

## 1. Purpose

Define, for every production type the studio can produce, what "professional
output" means as a set of checkable gates — so that quality claims are
evidence-backed, comparable across lanes, and impossible to fake by accident
or by optimism.

## 2. The production taxonomy (resolved)

The registry already separates these tiers in code. The benchmark follows the
code, not conversational habit:

### Tier 1 — Engine lanes (8, closed vocabulary)

`LANE_ORDER` in `src/lib/ibismuh/lane-contracts.ts` (`LANE_CONTRACT_VERSION = 3`):
`classic`, `story`, `whiteboard`, `graphics2d`, `character`, `slides`,
`advertisement`, `podcast`. Each owns a plan schema, a planner, a renderer, a
QC battery, and a persisted lane identity (`Video.lane`, ADR 0004). Benchmarks
benchmark **these**.

### Tier 2 — Creative disciplines (compose-time, hosted)

A discipline changes *how a lane's planner thinks*, not what renders. Example:
**Documentary** is an evidence-grading discipline layered onto `classic` via
`src/lib/ibismuh/planners/documentary.ts`, pinned by `test:documentary-discipline`
(CI-wired). A documentary benchmark is a *classic-lane brief with documentary
discipline* plus the discipline's own checks — never a ninth engine.

### Tier 3 — Policy and direction overlays (`LANE_OVERLAY_STAGES`)

| Overlay | Kind | Host lanes | Evidence anchors |
| --- | --- | --- | --- |
| `islamic-history` | policy-overlay | classic, story, character, whiteboard | `restricted-subjects.ts`, `s55-acceptance-probe.mts`, `s55-dense-qc-probe.mts` (five-layer doctrine: compose substitution, director prompt, paint-time substitution, dense VLM + face-detect scan, export ship-gate) |
| `advertisement` (spotlight-ad playbook v1.0.0) | playbook-overlay | story, classic | `playbooks/registry.ts`, `test-playbooks-contract.mts`, `test-playbooks-compositor.mts` — the *direction grammar* on the compositor lanes, distinct from the advertisement *engine lane* |
| `podcast` (direction profile) | profile-overlay | classic | `production-profiles.ts`, `voice-director.ts`, `playbooks/registry.ts` — the talking-head direction profile; distinct from the podcast *engine lane* |

Overlays get their own compliance checks inside the host lane's benchmark
brief; they never get their own render pipeline.

### Tier 4 — Delivery profiles (post-render)

Distribution concerns: **Social/Shorts** is delivered by post-render cropping
and caption re-burning (`src/lib/ibismuh/shorts.ts`: 9:16, ≤45 s, vertical-safe
captions, `short.mp4` + thumb), not by a rendering engine. Aspect variants
(16:9 / 9:16 / 1:1) are render-time parameters (`resolveRenderAspect`) with
recorded parity receipts (`docs/baselines/phase0-parity-*.json`). Benchmarks
for delivery profiles test the *delivery transform*, not a lane.

**Anti-fabrication law:** no benchmark may create a lane, or relabel an
overlay/profile as a lane, to make coverage numbers look better. The taxonomy
above is the closed vocabulary.

## 3. The shared quality contract — five gate families

Every lane's quality record is the same five families. What varies per lane is
which checks exist in each family (§5) and which are honestly un-measured.

| # | Gate family | What it proves | Enforcement today |
| --- | --- | --- | --- |
| G1 | Structural admission | A structurally invalid plan cannot produce a meaningless video | `lane-payload.ts` per-lane payload laws; `plan-envelope.ts` contract fingerprint v3 (incompatible plans refused, never silently re-rendered); `test:lane-payload`, `test:plan-contracts`, `test:planner-refusal` (CI) |
| G2 | Render fidelity | The renderer produces the planned artifact deterministically | Golden parity per lane (`scripts/golden/`), `bench:slides` PSNR, whiteboard preview≡export parity 30/30, `render-lane.ts` mode resolution |
| G3 | Lane QC battery | Lane-specific quality criteria hold | Registry `qualityCriteria[]` with `kind: "battery"`, status `enforced` — the per-lane batteries in §5 |
| G4 | Provider-backed capability | The AI halves (narration, art direction, lip-sync, deck planning) are *good*, not just wired | Registry `kind: "provider-gated"`, status `not-verified` — honestly un-measured until live, cost-decided runs exist |
| G5 | Human review | A human judged the output against the lane's creative rubric | Registry `kind: "human-evaluated"`; blinded rubrics (`docs/runbooks/whiteboard-blind-vote.md`, Krippendorff-α), `p5-human-visual-review-checklist.md` (whiteboard — currently unfilled) |

### Evidence state machine (from the P6 scoreboard, binding vocabulary)

`NOT STARTED → IN PROGRESS → BLOCKED → FALLBACK RENDERED → RENDERED →
MACHINE VERIFIED → AGENT INSPECTED → HUMAN REVIEWED → PRODUCTION APPROVED`

- Receipts cap at `MACHINE VERIFIED` / `AGENT INSPECTED` until the human
  checklist for that evidence class is complete.
- `PRODUCTION APPROVED` does not exist anywhere in the repository yet — by
  law, until a human review record exists.
- A criterion with no enforcing battery is a documentation bug, not a gate
  (ADR 0006).

## 4. The per-lane quality record (canonical 12 fields)

Every engine lane's benchmark record — in this specification and in future
receipts — uses exactly these fields:

1. **Production brief** — the standardized brief id this record covers.
2. **Expected creative identity** — what a viewer should recognize this lane by.
3. **Required capabilities** — the lane's `capabilities` from the registry.
4. **Deterministic checks (G1+G2)** — named scripts, expected pass counts.
5. **Render checks** — golden/parity artifacts with resolution, fps, duration.
6. **Provider requirements** — which registry capability ids and keys are needed.
7. **Technical QC** — the ffmpeg/VLM lens battery applied to the artifact.
8. **Creative rubric** — the blinded, lane-specific dimensions (§5).
9. **Compliance checks** — overlay requirements that ride this brief.
10. **Human review record** — reviewer, date, rubric scores, agreement statistic.
11. **Limitations** — the honest declared limitations (contract `unsupported` + observed).
12. **Commit-qualified receipt** — `renderedAtCommit`, fixture hash, plan fingerprint, output hashes, ffprobe summary, exact commands.

## 5. Per-lane quality rubrics

Registry truth first (from `LANE_CONTRACTS`), then what the creative rubric
adds. "enforced" = battery exists and passes; "not-verified" = declared,
un-measured.

### 5.1 Classic narration
- Registry criteria: `golden-parity` (enforced), `narrative-coherence` (**not-verified**, provider-gated).
- Deterministic: `scripts/benchmark-classic.mts`; zero-AI golden `scripts/golden/classic/` (1920×1080@30, 8.9 s, harness-enforced).
- Creative identity: narration-led, cinematic Ken Burns composition, pacing that serves the script.
- Rubric dimensions (blinded): narration script quality; narration↔visual relevance; shot composition and variety; pacing vs. narration density; title/typography discipline.
- Provider gate: real-TTS narration + LLM beat coherence need a live, cost-decided run (§13.8 decision) before any quality claim.

### 5.2 Story
- Registry criteria: `golden-parity`, `scene-continuity`, `genre-coverage` (enforced); `ai-painted-art` (**not-verified**, provider-gated).
- Deterministic: `scripts/benchmark-story.mts`, `s47-continuity-benchmark.mts` / `s51-continuity-benchmark.mts`, `s54-genre-benchmark.mts`; golden `scripts/golden/story/` (1920×1080@30, 14.8 s).
- Creative identity: scene-based visual storytelling with consistent characters/environments across shots.
- Rubric dimensions: character identity persistence; environment continuity; shot grammar (Director); art-style coherence; emotional beat landing.
- Provider gate: AI-painted art quality measured only with real image providers.

### 5.3 Whiteboard
- Registry criteria: `stroke-authenticity`, `anchors-parity`, `trace-admission`, `camera-choreography`, `reconstruction-quality`, `release-gate`, `teaching-clarity` — all enforced.
- Deterministic: the whiteboard battery set (reconstruction fixtures/pipeline/sequencing/fallback, quality profile/assessment, `bench:stroke-choreography`), P2B integration battery `test:p2b-integration` (24 checks) — **not yet CI-wired** (see gap analysis).
- Rendered: golden `scripts/golden/s165/whiteboard-golden.mp4` (640×360@24, 3.0 s); P6 acceptance sample 44.7 s @1080p/24 (`docs/demos/p6-production-evidence/whiteboard/`, `AGENT INSPECTED`); P2B A/B render benchmark (document-order vs choreography arms, real MP4 + receipt) — currently a gitignored artifact, not commit-addressable.
- Creative identity: progressive hand-drawn explanation — authentic strokes, pace that lets the viewer follow, camera moves that reveal, completion law (nothing left half-drawn).
- Rubric dimensions: teaching clarity; stroke authenticity; pace/contour-gap law compliance; camera choreography comfort; visual polish vs. VideoScribe/Doodly reference standard (the human verdict that drove the P6 style rebuild is the floor, not the ceiling).
- The P2B question the benchmark must answer: does narration-aware choreography produce a *perceptible* improvement over document order, with timing envelope preserved? (A/B protocol in `benchmark-test-plan.md` §6.)

### 5.4 Graphics2D
- Registry criteria: `motion-quality`, `design-system`, `playbooks-graphics2d` — all enforced.
- Deterministic: `s123-graphics-proof.mts`, `test:graphics-design`, playbooks batteries; golden `scripts/golden/s165/graphics-golden.mp4` (1920×1080@24, 4.0 s).
- Creative identity: motion-graphics vocabulary — enter/settle/exit discipline, design-system typography and color, no generic template look.
- Rubric dimensions: motion vigor and settle quality; layout discipline; typographic hierarchy; style breadth (the battery proves primitives, the rubric must judge styles).

### 5.5 Character
- Registry criteria: `native-rig`, `storyboard-fallback` (modes), `rig-movement`, `rig-smoke`, `blind-rubric` (enforced); `native-sync` (**not-verified**, provider-gated) — the contract declares mouth movement as a five-shape art swap, not phoneme lip-sync.
- Deterministic: `scripts/benchmark-character.mts`, `k1-rig-smoke.mts`, `s93-rig-smoke.mts`; golden `scripts/golden/character/` (480×270@24, 3.0 s — declared smoke scale).
- Creative identity: expressive character performance on the native rig.
- Rubric dimensions (movement and facial performance judged separately): movement naturalness; gesture↔speech alignment; facial expressiveness; mouth-shape adequacy for the brief (with the five-shape limitation stated); fallback honesty when the rig path is unavailable.
- Provider gate: phoneme-level sync and rig-provider paths await the cost decision.

### 5.6 Slides
- Registry criteria: `psnr-golden` (enforced), `llm-deck-planner` (**not-verified**, provider-gated).
- Deterministic: `scripts/benchmark-slides.mts` (PSNR ≥ 30 dB golden law, `bench:slides` CI-wired); golden `scripts/golden/slides/` (480×854@24, 6.0 s, 9:16).
- Creative identity: kinetic presentation — progressive reveal, typographic discipline, deck structure that supports a talk.
- Rubric dimensions: presentation design quality; kinetic typography comfort; information density per slide; deck narrative arc.
- Provider gate: the LLM deck-planner half is un-measured.

### 5.7 Advertisement
- Registry criteria: `hook-strength`, `cta-lands`, `pacing`, `substrate-parity` — all enforced.
- Deterministic: `test:advertisement-engine` (15 checks incl. a real golden render; CI-wired); goldens land in `validation/advertisement/golden/` (gitignored — receipt rides CI logs until the tracked-receipt law lands).
- Creative identity: commercial grammar — hook in the first seconds, counter/statistic provenance, CTA that lands, pacing engineered for retention.
- Rubric dimensions (need realistic briefs): hook strength on a cold viewer; brand consistency; product presentation clarity; persuasive structure; CTA credibility.
- Compliance: statistic/citation provenance law is structural (G1) and must be visible in every benchmark brief.

### 5.8 Podcast
- Registry criteria: `speaker-turn-structure`, `waveform-alignment`, `substrate-parity` — all enforced; waveform-absent is a *declared* honesty mode, never a silent degradation.
- Deterministic: `test:podcast-engine` (13 checks incl. a real golden render; CI-wired); golden `validation/podcast/golden/` (1920×1080@30, 12.9 s, gitignored).
- Creative identity: conversation visualization — real speaker-turn grammar, waveform alignment to actual audio, captions as product.
- Rubric dimensions (need real multi-speaker productions): speech quality (real TTS/provider); multi-speaker editing coherence; visual variety across turns; caption accuracy.

## 6. Overlay and delivery rubrics

- **Documentary discipline (on classic):** `test:documentary-discipline` (8 checks, CI-wired) pins evidence grading; a documentary benchmark brief must additionally blind-score source-attribution clarity and claim-evidence balance.
- **Islamic-history policy (4 host lanes):** acceptance + dense-QC probes (`s55-acceptance-probe.mts`, `s55-dense-qc-probe.mts`) are the L4/L5 gates; every benchmark brief touching a host lane runs them; a policy substitution must be declared in the receipt, never silent.
- **Spotlight-ad playbook (story/classic):** playbooks batteries pin the grammar; rubric judges whether the direction grammar improves the compositor output.
- **Podcast direction profile (classic):** the profile's camera/pacing laws are checked at plan time; rubric judges talking-head comfort.
- **Social/Shorts delivery:** benchmark the transform (`shorts.ts`) — vertical crop composition, caption safety, ≤45 s law, thumb quality — on top of any host-lane sample.

## 7. Scoring and promotion law

- Promotion up the evidence ladder is per **evidence class per lane**, never a lane-wide label: a lane may be `MACHINE VERIFIED` for render fidelity and `NOT STARTED` for human review simultaneously (the scoreboard already records exactly this).
- Human review uses blinded, lane-specific rubrics with an agreement gate (Krippendorff-α per `whiteboard-blind-vote.md`); no single-reviewer promotion to `HUMAN REVIEWED`.
- A benchmark pass never claims provider-backed quality: G4 criteria stay `not-verified` until live measured runs exist.
- Every promotion is written into the P6 scoreboard with a commit-qualified receipt; the scoreboard is the single verdict surface.

## 8. Change management

- Changing a lane's benchmark contract = changing `qualityCriteria[]` or a battery = a registry-fingerprint-affecting edit → bump `LANE_CONTRACT_VERSION`, re-stamp, and let `validateLaneContractsAgainst` + `test:lane-drift` refuse stale plans.
- Adding a gate family to this document requires an ADR; this specification may only tighten gates, never loosen them, without one.
