# Ken Burns Improvement Roadmap (K1–K5)

| Field | Value |
| --- | --- |
| Milestone | Derived from the K0 audit (`ken-burns-k0-audit.md`) and baseline (`ken-burns-baseline.md`) |
| Date | 2026-12-12 |
| Baseline state | `main` @ `de44cc3ecd675c846ad28f7e6a5b6e5ea3cf1023` |
| Standing laws | One zoompan math authority (`motion.ts`); no new frame scheduler, timeline, or rendering authority; narration/scene timing, preview/export render parity and render contracts are frozen; every step is gated on rendered evidence per the M0 quality spec (`docs/quality/video-production-benchmark.md`) |

**Gate law for every step below:** a step is DONE only when (a) the change renders through the existing benchmark or an extended one, (b) the QC battery passes, (c) the unit pins are updated in the same commit, and (d) a deliberate golden re-baseline commit (or new golden) records the visual change — that commit IS the review moment (the codec tolerance law, `scripts/benchmark-lib.mts`).

---

## Priority order and rationale

| Order | Step | Why here |
| --- | --- | --- |
| 1 | K1-a — Unify the PAE executor onto the engine's math | Small, pure-win, removes a whole second implementation's divergence; zero visual change on the main surface |
| 2 | K1-b — Resolution-aware zoom limit | Bounded, testable, protects the archival/historical use case the product explicitly serves |
| 3 | K1-c — Log-space zoom interpolation + easing polish | Contained inside `shotZoompan`; visible improvement on every render; golden re-baseline |
| 4 | K4 — Cinematic continuity (cross-scene framing ledger, zoom-reset softening) | Builds only on existing planner state; no new inputs needed |
| 5 | K3 — Narration-aware direction | Extends `planAudio`/pacing seams that already exist; needs no new infrastructure |
| 6 | K5 — Benchmark & validation expansion (scenario goldens, preview↔export A/B, human kit) | Runs alongside; MUST reach acceptance before K2 ships |
| 7 | K2 — Subject-aware framing (pixel-level focal detection) | Largest new surface (decoder + detector seam); gated on K5 evidence and a seam design review |

K1-a ships first because the K0 audit classifies its current state as a *confirmed divergence*, and because unifying executors before adding capabilities keeps the "one math authority" law true when the bigger items land.

---

## K1 — Camera mathematics

### K1-a — Unify the PAE compositor on the engine's math (P0)

- **Existing implementation.** `studio-compositor.ts` `renderSceneSegment` (L136–217) lerps the planner's `CameraPose` rect pair with a linear-progress zoompan; declared `easing` is never read; no focal anchor/pad; no settings vocabulary (mode/curve/vary do not reach it).
- **Identified weakness.** Two executors disagree: the declared `easing: "smooth"` is silently linear; the 8 % focal pad and the anti-dead-pan fallbacks do not apply; future engine improvements (K1-c, K4) would silently skip the PAE surface — the exact split-brain class S48 killed for the Director vocabulary.
- **Proposed technical solution.** Translate the rect pair ONCE into the engine's own vocabulary at compose time: rect→{zStart = 1/min(1, start.w), focal = window center, travel from x/y delta} and build the scene graph with the existing exported `zoompanForShot` (the slides lane's `d=frames` single-still shape is exactly this fixture). The `easing` field maps to `MotionSettings.curve` / studio ease. `sceneFilterGraph`/`multiShotSceneGraph` stay untouched; `studio-compositor` keeps its segment/concat/validation contract (ADR 0002) and only swaps the visual chain builder.
- **Files likely affected.** `src/lib/ibismuh/studio-compositor.ts` (segment builder), `src/lib/ibismuh/pipeline.ts` (pass settings if the lane doc carries them), new unit pins in `scripts/test-unit.mts`.
- **Regression risks.** PAE renders change pixels → the PAE-side validation (compose validation checks, ADR 0002 ffprobe contract) and any committed PAE golden must re-baseline deliberately; the rect→zoom translation must preserve the current zoom range semantics (z ≥ 1 always).
- **Dependencies.** None external. `kenburnsPose` stays the declared plan format (no schema change).
- **Measurable acceptance criteria.** (1) `grep` proves no second zoompan expression template exists outside `motion.ts`; (2) a PAE fixture renders with `easing: "smooth"` and its frame-diff profile shows the cosine ease (fast mid, slow ends), vs the current linear profile; (3) compose validation passes; (4) unit pin: rect→MotionShot translation golden; (5) PAE golden re-baseline commit.

### K1-b — Resolution-aware zoom limit (P1)

- **Existing implementation.** Fixed work rasters (`OUTPUT_SIZES`), zoom ceilings (`AMP_CAP` 0.26, `ZOOM_CEIL` 1.24, S2 clamp 2.2) are content-agnostic; any source is cover-fitted and upscaled.
- **Identified weakness.** A 640-wide source is ~3× upscaled at z=1 and ~3.7× at z=1.24 — deep zooms on archival/low-res art soften with no guard, warning, or plan adjustment (K0 audit §4.7; baseline D).
- **Proposed technical solution.** Compute a per-scene `maxZoom` from the probed source dimensions vs the output raster: `effectiveUpscale = (outW / srcW) · z ≤ SOURCE_UPSCALE_CEIL` (propose 3.0, tunable); when the plan's ceiling would exceed it, clamp shot `zEnd` (and `TIGHT` bands) to the legal max and let the planner redistribute travel into pan/tilt (it already rebalances via `panEndpoints`). Expose the clamp in the plan (`move` label suffix or a plan note) and the QC report (declared, never silent). Stillness is never forced — the floor law stays.
- **Files likely affected.** `motion.ts` (`planSceneShots`, `planSceneMovements` opts: `sourceSize?`), `render.ts` `runKenburns` (probe the art dimensions once — `fs`/image header read, no new dependency), `slides.ts` (same clamp), `qc.ts` (report row), tests.
- **Regression risks.** Existing goldens with small sources re-baseline; multi-shot banding (`TIGHT` 1.26/1.3) interacts with the clamp — the band chooser must clamp before choosing; risk of over-clamping pans (mitigated by the existing travel redistribution + anti-dead-pan fallbacks).
- **Dependencies.** Image dimension probe (plain header parse; PNG/JPEG only — the art pipeline's formats).
- **Measurable acceptance criteria.** (1) Unit: a 640×360 source at intensity 30 never exceeds the committed upscale ceiling; (2) probe D re-run shows the clamp engaged and hfEnergy at end ≥ start (no added softness vs z=1); (3) bench:classic unchanged (1280-wide source is under the ceiling); (4) QC row "camera zoom clamped to source resolution" present when engaged.

### K1-c — Log-space zoom interpolation + easing polish (P2)

- **Existing implementation.** `zExpr = z0 + (z1−z0)·p` (linear in scale) under a cosine progress clock; `pop` ease-out-quad; linear available.
- **Identified weakness.** Perceived velocity peaks late in a push-in (FOV shrinks nonlinearly as z grows); documentary Ken Burns reads best with roughly constant *angular* velocity → interpolate z in log space (`z = exp(lerp(log z0, log z1, p))`).
- **Proposed technical solution.** A `MotionSettings.interpolation: "linear" | "log"` (default **log** behind a deliberate re-baseline) implemented inside `shotZoompan`'s z expressions (`ln/exp` are available in ffmpeg expressions); `movementForKind`/studio branch inherit. Keep the frame budget and clamp laws byte-identical.
- **Files likely affected.** `motion.ts` (`shotZoompan`, `MotionSettings`, `sanitizeMotion`), route validation (`api-schemas.ts`), picker (`motion-controls.tsx`) only if exposed.
- **Regression risks.** Every zoom render changes pixels → full golden re-baseline (classic/story/character/slides); freezedetect/static-run profiles could shift at extreme ends (mitigated: monotonic z, same endpoints); S55 ambient drift must keep its exact creep law.
- **Dependencies.** None.
- **Measurable acceptance criteria.** (1) Unit: z(0.5) = √(z0·z1) for log mode (geometric midpoint); (2) rendered A/B contact sheet committed in the re-baseline commit; (3) all four lane benchmarks pass with the new golden; (4) QC battery green on the same fixtures.

---

## K2 — Subject-aware framing (GATED — do not start before K5 evidence)

- **Existing implementation.** Lexical focal chain only (`focalForScene` L206: LLM token → prompt keywords → center; faces nudged high). The Director may declare per-shot focals (`focalFromToken`). No pixel analysis anywhere.
- **Identified weakness.** The 9-token/keyword diet cannot know where the subject actually is; off-centre compositions survive only when the LLM declares a token (and tokens are coarse thirds-position anchors, not true centroids).
- **Proposed technical solution.** A **detector seam**, not a hard dependency: an interface `estimateFocal(imgPath) → {x, y, confidence} | null` with two implementations — (1) a pure heuristic (saliency via edge-energy + face-slot prior — no ML runtime), (2) a provider-backed detector used only when a provider is configured (the same lazy-provider pattern as image providers). Precedence: explicit Director/studio focal > detector (confidence ≥ threshold) > lexical heuristic. Cache per image hash. The detector NEVER moves a declared focal.
- **Files likely affected.** New `src/lib/ibismuh/focal-detect.ts`; `motion.ts` `focalForScene` gains an optional detector input; `render.ts` (compute once per scene before planning); `shots.ts` (per-shot images); tests + fixtures.
- **Regression risks.** A wrong detector steals framing from correct lexical focals (mitigated by precedence + confidence floor); nondeterminism across provider versions (mitigated: cache + hash; benchmark fixtures stay heuristic-only so goldens stay deterministic); render-time latency (probe once per image, async, fail-open to lexical).
- **Dependencies.** K5's scenario goldens (to prove the detector helps rather than harms); a seam design review (interface + precedence + cache law) approved before code.
- **Measurable acceptance criteria.** (1) Golden fixtures A (off-centre portrait) + B (landscape focal area): declared-focal scenes render byte-identically with and without the detector (precedence law); undeclared-focal scenes keep the subject inside the central 60 % at max zoom (frame-centroid check, the K0 probe's method); (2) fail-open proven (detector exception → lexical path, render succeeds); (3) zero new runtime dependency in the default install.

---

## K3 — Narration-aware direction

- **Existing implementation.** `durationsSec` (measured narration) sizes shot pools (`SHOT_SEC`); the rig breath follows pacing hints (`pacingSpeedFactor`); the approved plan carries per-scene audio direction (`getApprovedAudioMap` → pacing + cue suggestions, render.ts L2155); punch reserved for rehook beats. **No emphasis-aware movement, no establishing-shot doctrine tied to narrative position, no controlled holds tied to pauses.**
- **Identified weakness.** Two narration-led behaviours are missing: (1) an emphasis beat (the narrator names the thing) does not push in on the thing; (2) scene-boundary movement does not align with sentence/paragraph boundaries (a pan that outruns its sentence reads aimless).
- **Proposed technical solution.** Extend the existing plan-audio seam, not the renderer: (a) the Director vocabulary gains nothing new — instead the planner accepts `emphasisSec?: [start, end][]` per scene (derived from the already-computed caption/word timing or the approved plan's audio cues) and places a `push-follow` or short `punch` inside the emphasis window when the kind allows; (b) paragraph-final scenes (declared via the existing plan metadata) get a `hold`+drift tail so the section lands; (c) establishing-shot doctrine: scene 1 of a section prefers `zoom-out`/`tilt-up` wide framing (a one-line `VaryState` extension with section awareness). All inside `planSceneShots` — no scheduler, no executor change.
- **Files likely affected.** `motion.ts` (`planSceneShots` inputs + optional emphasis windows), `render.ts` (pass the audio map's pacing/emphasis into `planSceneMovements` opts), `director-plan.ts` (optional derived field), tests.
- **Regression risks.** Shot-boundary realignment shifts intra-scene cut times → `shotGraphJoins`/expectedCuts must be derived from the SAME plan (they already are — the extraction law); golden re-baseline on fixtures with emphasis windows only (default off when no audio map exists — byte-identical legacy path).
- **Dependencies.** The approved-plan audio direction map (exists); caption word timing (exists via captions pipeline).
- **Measurable acceptance criteria.** (1) A fixture with a declared emphasis window renders exactly one emphasis move whose attack lands within ±0.2 s of the window start; (2) no-audio-map inputs produce plans byte-identical to the pre-change engine (golden proof); (3) expectedCuts alignment lens stays green.

---

## K4 — Cinematic continuity

- **Existing implementation.** Cross-scene direction queues (`VaryState`); intra-scene zoom continuation to `ZOOM_CEIL` then reset; wide↔tight banding inside scenes; scene-boundary blends via `transitions.ts`.
- **Identified weakness.** Framing state resets at scene boundaries (every scene re-anchors ≈ z=1 or band start); the zoom-reset is a hard ~19 % jump; no memory across scenes of how tight the film currently is.
- **Proposed technical solution.** A **framing ledger** in `planSceneMovements`: carry `lastZEnd` (and last move class) across scenes; open the next scene from the band farthest from `lastZEnd` (the exact `startFor` logic already used intra-scene, promoted cross-scene); replace the zoom-reset hard jump with a declared `zoom-out` shot when a reset is needed (the pull-out IS the re-frame). The ledger is planner-internal state — no schema, no executor change; the Director/keys/rig seniority untouched.
- **Files likely affected.** `motion.ts` only (`planSceneMovements`, `planSceneShots` signature gains the ledger param), tests.
- **Regression risks.** Every multi-scene render changes (default-on) → full golden re-baseline; single-scene fixtures unchanged; risk of monotonic tightening across a whole film (mitigated: the ledger's own wide-bias rule + `ZOOM_CEIL`).
- **Dependencies.** None. Pairs naturally after K1-c (same re-baseline window if both ship together).
- **Measurable acceptance criteria.** (1) A 6-scene fixture: no scene opens within 0.06 z of the previous scene's end zoom (measured from plans); (2) no plan contains a >15 % z jump at an unblended boundary without an explicit `zoom-out`/`zoom-in` shot; (3) openings still vary in KIND (the vary queue law preserved); (4) golden re-baseline commit with contact sheet.

---

## K5 — Benchmark and quality validation

- **Existing implementation.** MP8 lane benchmarks (classic golden + codec tolerance law); real-ffmpeg unit contracts; QC battery; focal-declaration gate; blind-review tooling (`blind-review.ts`, `scripts/blind-rescore-kit.mts`, s55/s62/s74 kits).
- **Identified weakness (K0).** The goldens prove determinism/structure, not camera behaviour: no focal-token fixture, no archival fixture, no multi-scene continuity fixture, no aspect pair, no preview↔export pixel A/B, no human-reviewed cinematic acceptance for the KB lane.
- **Proposed technical solution.** Extend `benchmark-classic.mts`'s fixture family (new arms, same laws — no new infrastructure): **arm F** focal-token portrait (fixture A from the K0 probe) pinning subject retention (frame-centroid metric already scripted in the probe); **arm G** archival 640×360 pinning the K1-b clamp; **arm H** 3-scene narration sequence pinning the vary-queue + (later) the K4 ledger; **arm I** 9:16 twin of arm F pinning the tilt-swap law. Plus a **preview↔export A/B harness**: render scene-1 through the preview path and the full path, extract N matched timestamps, assert per-frame PSNR ≥ the committed floor (the canvas player is out of scope — it is a documented approximation; the ffmpeg preview is the parity contract). Human assessment reuses the existing blind-kit pattern (pairwise A/B without labels) with the scenario goldens as stimuli.
- **Files likely affected.** `scripts/benchmark-classic.mts` (+ arms), `scripts/benchmark-lib.mts` (centroid metric helper), possibly `scripts/preview-parity.mts` (new, scripts-only), `docs/quality/benchmark-test-plan.md` (register the arms), goldens.
- **Regression risks.** Longer benchmark runtime (bounded: five ~9 s draft renders ≈ tens of seconds); golden maintenance (the deliberate re-baseline law already governs).
- **Dependencies.** None for arms F–I; the A/B harness needs the preview job path executable headlessly (it is — `renderVideo` with a scene limit, as S114 does).
- **Measurable acceptance criteria.** (1) `bench:classic` extended arms all pass and their goldens are committed; (2) the A/B harness reports PSNR ≥ floor between preview and export for matched timestamps; (3) the human kit produces a scored record for the five scenario clips with at least one `HUMAN_REVIEWED` verdict per scenario recorded in `docs/baselines/` (the tracked-receipt pattern); (4) no production code change required to run any of it.

---

## Explicit implementation gates

1. **G-K1-a**: No K1-b/c work merges while a second zoompan template exists outside `motion.ts`.
2. **G-K1-b**: The upscale ceiling constant ships WITH its QC row and its probe-based acceptance; no silent clamping.
3. **G-K1-c / G-K4**: Ship only inside a committed golden re-baseline (contact sheet in the commit); never together with unrelated changes.
4. **G-K2**: Blocked until (i) K5 arms F–I are green, (ii) the seam design review (precedence, confidence, cache, fail-open) is recorded as an ADR, (iii) the human kit has judged the heuristic fixtures. The detector never overrides a declared focal — enforced by a unit pin, not a comment.
5. **G-K3**: Byte-identical legacy path proven (no-audio-map golden) before any emphasis behavior activates.
6. **All steps**: `test:lane-drift` and the M0 spec's per-lane record stay truthful — any capability claim added to `docs/quality/` cites its rendered receipt.

## Risks register (cross-cutting)

| Risk | Mitigation |
| --- | --- |
| Golden churn from visual changes | The codec tolerance law makes re-baselining a one-command, review-visible act |
| ffmpeg expression portability (`ln/exp`) | Verify against the pinned ffmpeg builds in CI (docker-smoke) before enabling by default |
| Classifier changes ripple into QC pacing gates | The gates read plans, not scene text; K1/K3 do not touch `classifyScene` except via declared inputs |
| Performance regressions from per-scene probes | One dimension read per image, cached by hash; probe failures fail-open |
| Preview approximation drift after engine changes | The A/B harness (K5) keeps the ffmpeg-preview contract honest; the canvas label already discloses approximation |

## Recommended next milestone

**K1-a + K5 arms F–I** in one milestone ("executor unification + camera evidence expansion"): the first removes a confirmed divergence with near-zero visual risk on the main surface; the second produces the evidence base every later step (especially K2) is gated on. Both are scripts-plus-one-module changes, fully inside the standing laws, and each ends with a committed receipt.

`READY_FOR_K1`
