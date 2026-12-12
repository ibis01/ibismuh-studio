# Benchmark Test Plan — how benchmark videos are produced, captured, receipted, and reviewed

- **Audited commit:** `5659982` · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13, docs-only delta — see `reconciliation-2026-12-13.md`) · **Status:** M0 plan; execution is roadmap R-4/R-5 (see `engineering-roadmap.md`)

## 1. Objective

Produce, for every engine lane and every creative overlay, real rendered video
evidence that can be compared across lanes, re-produced at a pinned commit,
and judged by blinded humans — without ever claiming provider-backed quality
that was not measured.

## 2. The brief library

One standardized brief per lane, at three difficulty tiers, plus overlay
variants. Briefs live as committed fixtures (plan + assets + expected receipts)
so every render is reproducible.

| Brief id | Lane / overlay | Tier | What it must exercise |
| --- | --- | --- | --- |
| `B-classic-simple` | classic | simple | one narration arc, Ken Burns composition, title discipline |
| `B-classic-doc` | classic + documentary discipline | intermediate | evidence-graded claims, source attribution, discipline battery |
| `B-classic-full` | classic | advanced | multi-section narration, pacing law, opening intelligence |
| `B-story-simple` | story | simple | 3–5 scenes, one character identity held across cuts |
| `B-story-genre` | story + genre battery corpus | intermediate | genre conventions honored |
| `B-story-full` | story | advanced | Director shot grammar, environment continuity, emotional beat landing |
| `B-wb-simple` | whiteboard (choreography **off** = Arm A) | simple | document-order baseline, completion law |
| `B-wb-choro` | whiteboard (`strokeChoreography: true` = Arm B) | simple | same narration window and assets as `B-wb-simple` |
| `B-wb-full` | whiteboard | advanced | camera choreography, anchors parity, 30–60 s teaching brief |
| `B-gfx-style` | graphics2d | intermediate | one design-system style end-to-end |
| `B-gfx-styles` | graphics2d | advanced | ≥3 distinct animation styles through the same engine |
| `B-char-move` | character | intermediate | rig movement through a real brief |
| `B-char-face` | character | advanced | facial performance with the five-shape limitation stated in the receipt |
| `B-slides-16x9` | slides | intermediate | 16:9 deck, progressive reveal |
| `B-slides-9x16` | slides | simple | matches the existing golden aspect |
| `B-ad-real` | advertisement | intermediate | realistic product brief; provenance law visible; hook/CTA/pacing judged |
| `B-pod-multi` | podcast | advanced | ≥2 speakers, real audio waveform, caption accuracy |
| `B-islamic-wb` | whiteboard + islamic-history overlay | intermediate | policy substitution declared in receipt; dense-QC probe green |
| `B-ad-playbook` | story/classic + spotlight-ad playbook | intermediate | direction grammar vs. baseline compositor output |
| `B-social-cut` | delivery (shorts) on any host sample | simple | 9:16 crop composition, caption safety, ≤45 s law, thumb |

Tier progression law: a lane's `T3` evidence tier (see `lane-gap-analysis.md`)
is filled by its **simple** brief first; **intermediate/advanced** extend
coverage only after the simple sample has a receipt.

## 3. Determinism protocol

1. **Zero-AI first.** Every brief renders through the committed deterministic
   plan path (the same substrate the goldens use) with committed plans. This
   proves renderer + QC without provider credentials.
2. **Provider-backed second, only after the cost decision.** G4 criteria
   (`narrative-coherence`, `ai-painted-art`, `native-sync`, `llm-deck-planner`,
   real TTS) run only when the operator's provider-key decision lands. Their
   receipts are labeled provider-run and never mixed into deterministic
   comparisons.
3. **Pinned environment.** Node `>=24` (per `package.json`), Playwright
   Chromium version pinned, FFmpeg version recorded in every receipt.

## 4. Fixture matrix

- **Frame rates (declared law):** 24 fps — whiteboard, graphics2d, character, slides; 30 fps — classic, story, advertisement, podcast. The receipt records the lane's declared rate; nothing imposes 30 universally.
- **Aspects:** 16:9 for all lanes; 9:16 for slides (existing golden) and the shorts delivery brief; 1:1 variants reference the recorded parity receipts (`docs/baselines/phase0-parity-1x1-2026-12-05.json` and the 16:9/9:16 siblings).
- **Durations:** simple 8–15 s, intermediate 30–60 s, advanced 60–120 s (the whiteboard flagship tier).
- **Repetition:** every benchmark render runs twice in the receipt session; byte-identical outputs required (determinism is part of the pass condition, mirroring the P2B battery's determinism check).

## 5. Render and capture protocol

For each rendered brief, the receipt captures:

1. `renderedAtCommit` — the exact commit SHA; a receipt whose commit does not match the audited HEAD is labeled `historical` and cannot promote evidence.
2. Fixture hash — the brief fixture's content hash.
3. Plan fingerprint — the lane-contract stamp of the compiled plan.
4. Output hashes — SHA-256 of the MP4 and of every extracted frame.
5. FFprobe summary — resolution, fps, codec, duration, bit rate.
6. Exact commands — every command, in order, so a clean clone can replay.
7. Frame captures — opening, middle, quarter, three-quarter, ending (the `docs/demos/p6-production-evidence/whiteboard/frames/` pattern).
8. Lane QC — the lane battery's pass counts re-run on the artifact.
9. Declared limitations + fallback reasons (named keys only, per the fallback-policy law).

Large media (MP4s over the golden size class) stay out of git; the **receipt,
frame captures, and contact sheet are committed** — that is the tracked-
receipt pattern that closes gap X-3.

## 6. The whiteboard A/B protocol (roadmap R-4)

Question: does narration-aware choreography produce a **perceptible**
improvement over document order, with the timing envelope preserved?

1. **Arms:** `B-wb-simple` rendered twice — Arm A (`strokeChoreography` off,
   document order), Arm B (on, choreography plan). Same narration window, same
   assets, same fps/aspect. The existing P2B harness
   (`scripts/wb-p2b-render-benchmark.mts`) already proves the mechanical
   invariants (194 frames both arms, identical claim-key multiset, identical
   first-event start and duration multiset, no fallback keys); this protocol
   adds the *visual* half.
2. **Frame-difference instrumentation:** per-frame hashes (`wb-ab-frame-hash.mts`)
   to locate where the arms diverge, and contact sheets per arm.
3. **Blind scoring:** reviewers score anonymized arm pairs (A/B shuffled) on
   teaching clarity, draw-order comprehensibility, and visual polish, using the
   blinded-kit pattern (`scripts/blind-rescore-kit.mts`, `s55-human-evaluation-kit.md`);
   agreement reported with Krippendorff-α per the blind-vote runbook.
4. **Verdict law:** choreography is adopted as a *recommended* per-scene default
   only if Arm B wins or ties on the blinded rubric; a tie retires the claim
   that choreography improves visuals (it remains available as an opt-in with
   order-transformation receipts).

## 7. Blind review protocol (all lanes)

- Rubrics are per-lane (§5 of `video-production-benchmark.md`), never a generic score (ADR 0006).
- Reviewers see anonymized renders without lane labels or receipts; scores are numeric per dimension plus a mandatory limitations note.
- Minimum two independent reviewers for `HUMAN REVIEWED`; agreement statistic recorded; disagreement → discussion round → re-score, all recorded.
- Competitor anchors where a reference standard exists (whiteboard: VideoScribe/Doodly standard already used to drive the P6 style rebuild; others: declared in the rubric when introduced).

## 8. Receipt and artifact law (closes X-3)

- Milestone receipts are **committed** under `docs/baselines/` (the existing committed-receipt convention) — never only in `validation/`.
- `validation/` remains the working area for large media and CI-artifact staging; CI uploads full artifacts (MP4 + frames + ffprobe JSON) per run.
- The `governance` job keeps certifying honest status recording; a receipt with a stale commit, a missing hash, an unnamed fallback, or an un-measured-but-claimed criterion fails the gate.

## 9. Exit gates

| Phase | Exit gate |
| --- | --- |
| Phase 1 (R-1/R-2 evidence closure) | P2B docs reconciled; tracked receipt committed; P2B batteries CI-wired with the drift assertion; CI green including the new steps |
| Phase 2 (R-3/R-4 whiteboard human + A/B) | whiteboard checklist completed; A/B blind verdict recorded in the scoreboard |
| Phase 3 (R-5 samples) | every lane has a T3 sample with a committed tracked receipt |
| Phase 4 (R-7/R-8) | parity batteries + shorts benchmark landed |
| Phase 5 (R-9, operator decision) | provider-backed criteria measured or formally deferred with the decision recorded |
