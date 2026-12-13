# Repository Capability Map — verified at `5659982`

- **Audited commit:** `565998266ddbf00cec865bb0b390bfbca9659fc2` (main) · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13 — docs-only delta; §3's four "no" rows and §5's CI drift were re-grepped at the current tree and hold; ledger: `reconciliation-2026-12-13.md`)
- **Method:** every claim below was verified against the source tree at the audited commit (registry, workflows, scripts, goldens). The per-lane seam table restates and re-verifies the P6 Phase 0 audit (`docs/audits/2026-12-11-p6-phase0-production-evidence-audit.md` §1), which was produced at `b3500fe8`; the P2B merge (`5659982`) changed only the whiteboard preparation seam (see §2 note).

## 1. Registry truth

- Single source of truth: `src/lib/ibismuh/lane-contracts.ts` — "the registry and its twin live ONCE, kept in lockstep by `scripts/test-lane-registry-drift.mts`" (`test:lane-drift`, CI-wired).
- `LANE_CONTRACT_VERSION = 3`; plans carry a lane-contract fingerprint stamp; `plan-envelope.ts` refuses incompatible plans instead of silently rendering them.
- `LANE_ORDER` (closed, 8): `classic`, `story`, `whiteboard`, `graphics2d`, `character`, `slides`, `advertisement`, `podcast`.
- `LANE_QUALITY_CRITERION_KINDS = ["battery", "human-evaluated", "provider-gated"]`; statuses `["enforced", "not-verified"]`.
- `LANE_OVERLAY_KINDS = ["policy-overlay", "playbook-overlay", "profile-overlay"]`; `LANE_OVERLAY_STAGES` advertises `islamic-history`, the spotlight-ad playbook, and the podcast direction profile with real host lanes and evidence paths.
- `WORKSPACE_IDS` (6): `scene-editor`, `whiteboard-studio`, `graphics-studio`, `production-workspace`, `advertisement-studio`, `podcast-studio` — fs-checked against real component files.
- `validateLaneContractsAgainst(formatIds, modeIds)` + `computeLaneContractFingerprint()` are registry-pure laws; unclassified contract fields fail closed.

## 2. Execution seams per lane

| Lane | Planner | Payload admission | Renderer | Preview | Queue entry | QC | Export |
| --- | --- | --- | --- | --- | --- | --- | --- |
| classic | `planners/classic.ts` → `planClassic` (+ `planners/documentary.ts` evidence grading) | `lane-payload.ts` (bare shell legal; documentary grades) | Ken Burns compositor (`assemble.ts` family) | shared applier | `queue-handlers.ts` `runRenderJob` | `qc-engine.ts` image-lane lenses | shared export route |
| story | `planners/story.ts` → `planStory` | bare shell legal | Ken Burns compositor | shared applier | `runRenderJob` | continuity + genre batteries | shared export route |
| whiteboard | `planners/whiteboard.ts` → `planWhiteboard` | per-scene valid ink (kernel path judge) | `whiteboard/render.ts` + `wb-page.ts` — **at `5659982` the render and preview sides both consume `prepareChoreographyGeometry` when a scene opts in via `strokeChoreography: true`** | iframe + `PreviewClock` + generation token | `runWhiteboardJob` (kernel-preflighted launch) | draw-coverage lenses + `wb-runtime-p0` + parity gate | shared export route |
| graphics2d | `planners/graphics.ts` → `planGraphics` | component closed-kind law | `graphics/render.ts` | shared applier | `runGraphicsJob` (column-first admission) | design-system + s123 proof | shared export route |
| character | `planners/character.ts` → `planCharacter` | pose plan or declared `mode` | `characters/rig-*` (native rig; storyboard fallback declared) | shared applier | character jobs | rig batteries | shared export route |
| slides | `planners/slides.ts` → `planSlides` | slide beat + template whitelist | `slides.ts` / `slides-kinetic.ts` | shared applier | `runRenderJob` | deck-structure lenses | shared export route |
| advertisement | `advertisement/planner.ts` | headline copy + counter provenance law | GraphicsDoc → shared graphics substrate | shared applier | `runGraphicsJob` | `test:advertisement-engine` (15 checks incl. real render) | shared export route |
| podcast | `podcast/planner.ts` | speaker-turn law; missing waveform = declaration | GraphicsDoc waveform → shared substrate | shared applier | `runGraphicsJob` | `test:podcast-engine` (13 checks incl. real render) | shared export route |

Shared, deliberately neutral infrastructure (not lane-owned): `render-kernel/{chromium,audio,text,svg,frame-clock,gates,llm}.ts`; the whiteboard timing kernel (`timing.ts`) and `beatSceneEvents` (`beat-plan.ts:984`, the only narration-window scheduler — at `5659982` it has exactly two production callers, export `render.ts` and preview `wb-canvas.tsx`, and both consume the prepared geometry only under the per-scene opt-in); queue leases with monotonic `leaseToken` + renewal; persisted lane identity (`Video.lane`, ADR 0004); import-direction battery enforcing the kernel/lane inversion.

## 3. Benchmark, test, and battery inventory

"CI" column: wired into `.github/workflows/ci.yml` at the audited commit.

| Asset | Proves | CI |
| --- | --- | --- |
| `scripts/benchmark-classic.mts` | classic zero-AI render path, golden parity | — (local/runner) |
| `scripts/benchmark-story.mts`, `s47-/s51-continuity-benchmark.mts`, `s54-genre-benchmark.mts` | story continuity + genre coverage | — |
| `scripts/benchmark-character.mts`, `k1-rig-smoke.mts`, `s93-rig-smoke.mts` | rig movement, smoke | — |
| `scripts/benchmark-slides.mts` (`bench:slides`) | slides PSNR golden | **yes** |
| `scripts/s123-graphics-proof.mts`, `test:graphics-design` | graphics motion + design system | **yes** (design battery) |
| `test:advertisement-engine` (15 checks) | ad grammar + real golden render | **yes** |
| `test:podcast-engine` (13 checks) | speaker-turn + waveform + real render | **yes** |
| `test:documentary-discipline` (8 checks) | documentary evidence grading on classic | **yes** |
| `test:evidence-framework` (15 checks) | receipt framework | **yes** |
| `test:lane-payload`, `test:plan-contracts`, `test:planner-refusal`, `test:lane-drift`, `test:video-lanes`, `test:timeline-lanes`, `test:lane-column-precedence` | G1 structural admission + registry law | **yes** |
| `scripts/test-compiled-stroke-ir.mts` (`test:compiled-stroke-ir`, 22 checks) | Compiled Stroke IR | **no — absent from ci.yml** |
| `scripts/test-stroke-choreography.mts` (`test:stroke-choreography`, 26 checks) | choreography planner laws | **no** |
| `scripts/test-p2b-choreography-integration.mts` (`test:p2b-integration`, 24 checks) | P2B preparation seam + narration preservation + preview/export parity | **no** |
| `scripts/wb-choreography-benchmark.mts` (`bench:stroke-choreography`) | choreography order/timing benchmark | **no** |
| `scripts/wb-p2b-render-benchmark.mts` | real A/B rendered MP4 (document-order vs choreography) + receipt | **no** (declared local/runner in the design doc) |
| whiteboard reconstruction battery (`test:whiteboard-reconstruction-*` ×5), quality profile/assessment, anchors parity, trace, camera groups, behaviours, compounds, semantic groups, placement, multipick, layout, read-back, draw-map route, scene recipes | whiteboard G3 depth | **yes** (majority wired) |
| `test:journey-ux` (9 checks), `test:responsive-layout`, `test:typography-scale`, `test:ui-events` | UI journey gates | **yes** |
| `scripts/wb-blind-review.mts`, `scripts/blind-rescore-kit.mts`, `docs/runbooks/whiteboard-blind-vote.md`, `docs/runbooks/s55-human-evaluation-kit.md` | blinded human evaluation pattern | — (protocol) |
| `scripts/release-gate.mts` (`governance` CI job) | honest-status certification of receipts | **yes** |

## 4. Golden corpus and rendered samples

| Artifact | Shape | Location | Addressable? |
| --- | --- | --- | --- |
| classic golden | 1920×1080@30, 8.9 s | `scripts/golden/classic/` | committed, harness-enforced |
| story golden | 1920×1080@30, 14.8 s | `scripts/golden/story/` (+ thumbs, metadata) | committed |
| character golden | 480×270@24, 3.0 s | `scripts/golden/character/` | committed (declared smoke scale) |
| slides golden | 480×854@24, 6.0 s (9:16) | `scripts/golden/slides/` | committed |
| whiteboard golden | 640×360@24, 3.0 s | `scripts/golden/s165/` | committed, re-baselined under the P5 hand law |
| graphics golden | 1920×1080@24, 4.0 s | `scripts/golden/s165/` | committed |
| advertisement golden | 1920×1080@30, 10.3 s | `validation/advertisement/golden/` | **no — `validation/` is gitignored (`.gitignore:115`); re-rendered by `test:advertisement-engine`, receipt rides CI logs** |
| podcast golden | 1920×1080@30, 12.9 s | `validation/podcast/golden/` | **no — same gitignore law** |
| whiteboard P6 acceptance sample | 44.7 s @1080p/24 + brief, QA report, contact sheet, per-stage frames, acceptance receipt | `docs/demos/p6-production-evidence/whiteboard/` | committed — the current `AGENT INSPECTED` ceiling artifact |
| studio explainer demo | 70.6 s @1080p/24 | `docs/demos/ibismuh-studio-explainer/` | committed but **superseded** (pre-P5 hand law; not acceptable as acceptance evidence per the P6 audit) |
| P2B A/B render benchmark | real MP4 arms + receipt | `validation/wb-p2b-benchmark/` (last audited run) | **no — gitignored; tracked receipt missing (gap G-7)** |

Frame-rate law (declared, must be respected by every benchmark): 24 fps for whiteboard / graphics / character / slides; 30 fps for classic / story / advertisement / podcast.

## 5. CI coverage map

Workflow: `.github/workflows/ci.yml` — job keys `push` (filter), `secrets`, `check` (typecheck+lint+unit + the wired battery list in §3), `governance`, `build`, `coverage`, `postgres`, `clean-clone`, `docker-smoke`, `e2e`. Hosted run on the merge commit: run `48877945127` — 9/9 named jobs green.

**Known drift (verified):** `package.json` registers `test:p2b-integration`, `test:compiled-stroke-ir`, `test:stroke-choreography`, `bench:stroke-choreography`; `ci.yml` runs **none of them**. `docs/whiteboard/p2b-integration-design.md` (lines 158, 186) claims CI steps were registered — that claim is inaccurate at the audited commit. Consequence: P2B code can merge with the generic CI green while the P2B batteries never ran.

## 6. Evidence storage map

| Location | Law |
| --- | --- |
| `docs/baselines/` | committed deterministic receipts/baselines (parity JSONs, benchmarks, manifests) |
| `docs/audits/` | committed audit records; `*record.md` files are the gate artifacts |
| `docs/demos/p6-production-evidence/` | the P6 production-evidence packages (SCOREBOARD + per-lane samples) |
| `scripts/golden/` | committed goldens (small, harness-enforced) |
| `validation/` | **gitignored** — working evidence area; large media stay out of git, but *tracked receipts* for merged milestones must be committed (see `benchmark-test-plan.md` §8) |
| `src/lib/ibismuh/evidence/receipt.ts` | the receipt framework (`test:evidence-framework`) |
