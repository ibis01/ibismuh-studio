# Multi-Engine Lane Program — Shared Execution Infrastructure, Phase 0–5 + Phase 2 Close-Out Record

- **Date:** 2026-12-11
- **Status:** LANDED through Phase 5 (whiteboard runtime repair) + Phase 2 (lane identity battery). Phase 6 (per-lane improvements, one lane at a time) and Phase 7 (multi-engine composition) are the queued next steps; Phase 7's P0-boundary gate is now PASSED.
- **Program law:** shared *technical execution* infrastructure, never shared *creative semantics* — every lane keeps its own planner, payload law, QC family and creative identity; the neutral kernel owns only chromium lifecycle, audio normalization, deterministic frame clock, assembly, manifest and text primitives.
- **Arbiter:** CI run `48621134672` (commit `884360c9`) — success, all jobs green. Every number below was re-verified first-hand in the 2026-12-11 session unless marked otherwise.

---

## 1. The phase ledger (exact commits, in landing order)

| Phase | Commit | What landed |
|---|---|---|
| 0 — audit + approval gate | (earlier session) `docs/audits/phase0-architecture-audit.md` | the defect inventory this program repairs |
| 1 — neutral render kernel | `c72f7463` | `src/lib/ibismuh/render-kernel/*` (chromium/audio/text/svg/frame-clock/gates/llm); 30 dependency-inverting imports cleaned; explicit-named re-export shims; `test:import-direction` battery (6 checks) in check chain + CI |
| 3 — lane payload admission | `f0c04f95` | `lane-payload.ts` per-lane payload laws + closed 8-code rejection vocabulary + `LanePayloadRefusal`; dual-seam admission (pre-persist in `pipeline.ts`, pre-render in `video-jobs.ts`); `test:lane-payload` 27 checks, real planner-output sweep across all 8 lanes |
| — kernel pin repair | `952dbb3b` | receipt-vs-reality: CI caught 4 fs-pins still pointing at pre-kernel homes; pins follow the one source |
| 4 — planner failure law | `d7bab99a` | generic fallback DELETED; `laneValidFallback(lane, …)` — 8 lane-valid shapes, self-validated against the admission law, failure receipt (`failureClass/contractStamp/fallbackStatus/limitations`) in plannerMeta; `pipeline.ts` persists refusal receipts and answers 422; `test:planner-refusal` 10 checks incl. the bare-shell regression pin |
| — documentary pin follows kernel | `bc9f08c9` | receipt-vs-reality round 3: the S8 battery pinned the pre-kernel splitter path |
| 2 — lane identity battery | `6b27354f` | `test:lane-column-precedence` (12 laws) pinning ADR 0004 across every named path: persistence/backfill (labeled derivations + unlabelled ambiguity derives NOTHING), queue creation/retry (execution hint vs identity), render dispatch (admission judges by `resolveRowLane`), detail routes fail closed on unknown stored lane, repair/edit-back, composition admission; the three shared-pair lanes keep DISTINCT contracts despite ONE renderMode and ONE queue handler |
| 5 — whiteboard runtime P0s | `a71132fb` | (1) managed-hidden compose (`data-managed=1` + opacity-0 style rule — clean t=0, fail-closed for unclaimed paths); (2) total frame application (contact shadow driven every frame, dead branch dead); (3) generation token (`wb-canvas.tsx` monotonic gen: iframe intent stamp + document completion stamp — stale loads no-op, cross-generation/pre-setup writes impossible); (4) hand-permission law (`handAt` pen list is draw_path-ONLY; hand absent during browser-text wipes, fill reveals, object moves, in active scan AND gap branches; char-count width model DELETED; W8 pen-wins untouched); (5) typed preflight (ffmpeg assert + `launchRenderBrowser` with `BrowserPreflightError` remediation at BOTH render.ts launch sites + graphics lane + rasterize probe); (6) rendered fixtures `test:whiteboard-runtime-p0` (17 rendered laws through the EXACT preview/export seams); (7) parity gate green 30/30; (8) the human visual review checklist |
| 5 — lint hygiene | `abe4a449` | CI-strict lint caught 13 non-null assertions + 2 unused aliases in the fixture harness; guarded accessor + explicit missing-event aborts |
| 5 — CI chromium | `01cbd612` | the runner installs the browser before the real-Chromium P0 step (the preflight refused, named + remediated, exactly as designed) |
| 5 — CI flake | `31108ab6` | the reconstruction battery's own lifecycle race (receipt written before running-state clears → honest 409); battery now waits for idle; the 409 law untouched |
| 5 — golden re-baseline | `884360c9` | the S165 golden corpus pinned the OLD hand law (19/72 frames diverged exactly where the hand used to ride wipes/fills); re-rendered + committed via `--only=D --write-golden` — the deliberate-change review moment, verdict ALL GREEN 46/46 at the new baseline |

## 2. Layered evidence (re-verified 2026-12-11)

| Layer | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | 0 errors |
| Full unit suite | `npm test` | **1150 passed, 0 failed** |
| Import-direction (dependency inversion dead) | `npm run test:import-direction` | 6/6, in check chain + CI |
| Lane payload admission | `npm run test:lane-payload` | 27/27 |
| Planner failure law | `npm run test:planner-refusal` | 10/10 |
| Lane identity (column-first) | `npm run test:lane-column-precedence` | **12/12** |
| Whiteboard runtime P0 fixtures (REAL Chromium) | `npm run test:whiteboard-runtime-p0` | **17/17** — clean t=0, mid-draw reveal, backward-seek totality, replay reset, hand absent during wipes AND fills (plan + DOM), tip lockstep ≤ 2 units, generation-race refusal, shadow totality |
| Golden corpus determinism (REAL Chromium + FFmpeg) | `node --import tsx scripts/s87-acceptance-battery.mts --only=D` | **ALL GREEN 46/46 in 94.3s** — the committed baseline matches a fresh render, incl. dedup throughput (3.20×, delivered clock identical, PSNR inf) |
| Preview/export parity | `validation/wb-parity/wb-preview-parity-2026-12-10.json` | GATE GREEN, 30/30 sampled frames inside the codec band |
| CI | run `48621134672` @ `884360c9` | success (all jobs) |
| Per-lane manifest | `npm run bench:lanes` → `docs/baselines/mp7-lane-manifest-2026-11-28.json` (committed refresh, generatedAt 2026-12-10) | contract stamp v3 `fb3984cd…`; contact sheet byte-identical across two builds; parity identity pass; cross-frame measured reference (expected not-pass — different-content, codec band not expected); benchmark+golden gaps RECORDED for advertisement and podcast (their golden renders live under `validation/advertisement/`, `validation/podcast/`, not yet in the mp7 per-lane corpus) |

Rendering receipts: `validation/wb-p5/*.json` (15 runs), `validation/wb-parity/`, goldens `scripts/golden/`, artifacts of the harness `/tmp/s87-battery` (ephemeral — the battery never claims visual quality).

## 3. Per-lane acceptance status (registry `qualityCriteria`, battery-enforced vs provider-gated)

| Lane | criteria | enforced | provider-gated (honestly not measured live) |
|---|---|---|---|
| whiteboard | 7 | 7 | 0 |
| graphics2d | 3 | 3 | 0 |
| advertisement | 4 | 4 | 0 |
| podcast | 3 | 3 | 0 |
| story | 4 | 3 | 1 (ai-painted-art) |
| character | 4 | 3 | 1 (provider/cost decision pending, §13.8) |
| classic | 2 | 1 | 1 (narrative-coherence) |
| slides | 2 | 1 | 1 (progressive-reveal provider half) |

The provider-gated halves are DECLARED, not hidden — the manifest and the registry name them as un-measured-by-design until a provider/cost decision exists.

## 4. Known limitations (consolidated, honest)

1. The preview's FIRST paint of a swapped document shows a clean board briefly before setup (a transient improvement over showing ALL artwork).
2. Hand ENTRY at t=0 remains the designed scene-open receipt (the hand glides in before the first stroke) — pinned as plan-DOM agreement, not absence.
3. The `od/h` derived-stroke opacity classes ride unchanged.
4. The canvas's editing overlay drag path is untouched by the generation token (its own effect reads the live DOM).
5. The mp7 per-lane manifest reports benchmark/golden gaps for advertisement and podcast (receipts exist in their own validation dirs; corpus consolidation is a Phase 6 queue item).
6. The whiteboard human visual review checklist (`docs/whiteboard/p5-human-visual-review-checklist.md`) is NOT yet filled by a human — structural batteries prove laws, not looks; the review gate is open.
7. Live-provider upload inference was verified via the recorded real-planner-output sweep (Phase 3); no live LLM provider run happened in this session.

## 5. The next queue

1. **Phase 6 — per-lane improvements, ONE lane at a time**, each with its declared acceptance criteria + a rendered sample + receipt (the revision/repair loop uses the existing seams: fingerprint, parent-revision, segment repair). The registry's `qualityCriteria` table above is the per-lane acceptance source; start with the flagship (whiteboard) only after the human visual review checklist is filled, then the shared pair's corpus consolidation (manifest gaps).
2. **Phase 7 — multi-engine composition**, gate now PASSED (P0 boundary verified): composition rides `resolveRowLane` admission + the payload laws; `scripts/phase7-lane-manifest.mts` is the evidence substrate.
3. **Fill the human review gate** — the checklist is the only un-green gate in the whiteboard release path.
