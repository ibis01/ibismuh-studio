# M0 — Whiteboard Engine Professional-Quality Audit (Evidence-Driven)

- **Report date:** 2026-12-14
- **Milestone:** M0 (audit + comparative benchmark + proposed engineering design only)
- **Audited head:** `main` @ `c3194e4b07c05ec18a7dd0fec7c5458d74d50532` (merge of PR #98 "G3 — photoreal hand", committed 2026-12-13T13:26:39Z)
- **Working tree at audit time:** clean clone at the audited SHA; benchmark artifacts were produced locally under `validation/` (gitignored by design — receipts are referenced by path, large binaries are not committed).
- **Scope law:** this report modifies **no production renderer code**, introduces **no dependencies**, merges **nothing**, and claims **no production readiness**. The next milestone must address exactly **one** verified defect (see §10, R1).

Evidence classes used throughout, per the programme contract:
`SOURCE_VERIFIED` (read in source at the audited SHA) · `TEST_VERIFIED` (suite executed locally on the audited SHA) · `RENDER_VERIFIED` (rendered MP4 + ffprobe + QC receipt) · `BROWSER_VERIFIED` (behavior observed in the live browser surface) · `HUMAN_REVIEWED` (a human — the auditor — inspected extracted frames) · `NOT_VERIFIED` (not measured in this milestone) · `BLOCKED` (could not be measured, reason stated).

---

## 1. Current architecture map

All statements in this section are `SOURCE_VERIFIED` unless tagged otherwise.

### 1.1 Repository state at audit time

| Item | Value | Class |
| --- | --- | --- |
| Default branch head | `c3194e4b07c05ec18a7dd0fec7c5458d74d50532` | SOURCE_VERIFIED |
| Branches at audit start | `main`, `feat/whiteboard-workflow-integrity` (same SHA — no divergence) | SOURCE_VERIFIED |
| Open PRs | 0 | SOURCE_VERIFIED |
| Latest CI (PR #98, run 49113298448) | 9 checks: 8 success, 1 skipped (`Docker production smoke (P0.6)`) | SOURCE_VERIFIED (GH API) |
| Recent activity | G3 photoreal-hand merge; S165 whiteboard golden re-baselined `5700ee8b → 939f399d`; "Part D 46/46 locally" | SOURCE_VERIFIED (commit log) |
| License | Proprietary — "All rights reserved" (Ibismuh Studio / Ismail Ibrahim) | SOURCE_VERIFIED |

### 1.2 The pipeline as it actually exists

```
WhiteboardDoc (authored/AI doc, whiteboard-planner.ts scaffold + repair)
  → Compiled Stroke IR          compiled-stroke-ir.ts   (v1, canonical form + fingerprint)
  → Choreography Planner        stroke-choreography.ts  (v1, WHAT is drawn next — ORDER ONLY)
  → Deterministic Plan          StrokeChoreographyPlan (fingerprinted, refusal-aware)
  → Existing Scheduler Adapter  beat-plan.ts + storyboard.ts
  → Existing Timing Kernel      timing.ts               (WHEN — the only clock)
  → Existing Renderer           wb-page.ts composeScene + render.ts APPLY_FRAME_FN (HOW)
  → ffmpeg                      h264 MP4, delivery profile (web-1080p default)
```

The architectural contract is **respected in code and pinned by tests**:

- The choreography plan carries **order, never timing** — `test-stroke-choreography` §13 asserts no operation carries timing fields (`TEST_VERIFIED`, 26/26 pass).
- `timing.ts` is the single clock (`scheduleScene`, `drawWindow`, pen-lift laws). The choreography benchmark receipt proves both plan arms produce **byte-identical claim keys, first-start, span-end and durations** (`RENDER_VERIFIED`, §7.2).
- The renderer produces each frame through **one** applier (`APPLY_FRAME_FN` in `wb-page.ts`); the editor preview and the final MP4 ride the same compose + applier source, which is the structural preview≡export guarantee (`SOURCE_VERIFIED`; parity suites in §7.4).

### 1.3 Module inventory (audited equivalents of the named files)

| Mission file | Actual module | Size | Verified role |
| --- | --- | --- | --- |
| `compiled-stroke-ir.ts` | `whiteboard/compiled-stroke-ir.ts` | 755 ln | Versioned IR: strokes with roles (`glyph-contour`, `connector`, `fill`, `annotation`, …), blocks (`element`/`fill`/`annotation`/`glyph-word`), compile laws, canonical form, SHA fingerprint |
| `stroke-choreography.ts` | same | 1,427 ln | Two-level pen walk (block cost → stroke cost), block dependency graph, fill-slot law, authored-respect mode (3 legs), reversal candidates, plan gate + fingerprint |
| `timing.ts` | same | 2,026 ln | `LEAD_IN 400ms`, `HOLD_END 900`, `PATH_GAP 130`, `PATH_CONTOUR_GAP 44`, `MIN/MAX_PATH 200/2600`, `MS_PER_CHAR 55`, fill law (span ends at window edge), compression floor 0.42, text lead-in bound, hand tremble ±5° @ ~4.8 Hz, pen-width breathe |
| `beat-plan.ts` | same | 1,034 ln | Rhetorical classification, beat actions, micro-pauses (240 ms, ≤2/scene), opening-stroke caps (2,200/4,000 ms) |
| `assets.ts` | same | 987 ln | Hand family: styles `marker/pencil/chalk/photo`, poses `write/draw/point/circle/rest/erase`, `HAND_TIP (70,150)` shared anchor, left variants derived mechanically, tremble scale per style |
| `render.ts` | same | 1,163 ln | Playwright Chromium per-scene render: compose → per-frame `page.evaluate(APPLY_FRAME_FN)` → JPEG screenshot → ffmpeg; frame-budget pre-flight; named ffmpeg receipts |
| `wb-page.ts` | same | 528 ln | `composeScene` (SVG page: camera group, paper registers, hand pose groups, contact shadow) + `framePayload` + `APPLY_FRAME_FN` (dasharray reveal, clip-path text reveal, hand follow/tilt/wobble, camera transform) |
| `whiteboard-planner.ts` | same | 1,713 ln | Scaffold: title/cards/keyword chips, golden-ratio placement (0.382/0.618), utilization floor/cap, aspect reflow, hand scale 1.8 default |
| Preview implementation | editor preview panels + `preview-clock.ts` | — | Rides the same `composeScene`/`APPLY_FRAME_FN` (single-source law) |
| Shared render kernel | `src/lib/ibismuh/render-kernel/` (chromium, frame-clock, svg, text, audio) | — | Browser preflight, text anchors, SVG validators |
| Reconstruction + QA pipeline | `whiteboard/reconstruction/` (12 modules) + `quality.ts`, `read-back.ts`, `blind-review.ts` | — | preprocess → extract → classify → compile → sequence → quality report (honest `NEEDS_EDITING` verdicts), blind-review package with Krippendorff α ≥ 0.667, ≥3 judges |
| Workflow coordinator/store | `workflow.ts` (L1–L6 laws), `workflow-store.ts`, `workflow-coordinator.ts` | — | 7 stages, guided approvals vs automatic run, append-only revision log |
| Benchmarks + CI | `benchmark-scenarios.ts` (W1), `p2-benchmark-scenarios.ts`, `scripts/wb-*.mts`, `ci.yml` (1,314 ln) | — | See §7 |

### 1.4 The `e2/` question (potential second renderer)

`whiteboard/e2/` is a **complete second engine** (own schemas, animator `evaluateFrame`, composer, rasterizer, encoder, renderer, sample project). At the audited SHA it is imported **only** by `scripts/render-sample-whiteboard-e2.mts`, `scripts/render-validation-run.mts`, `scripts/test-whiteboard-e2.mts` — it is **not wired into any production route or queue handler** (`SOURCE_VERIFIED`). Production whiteboard rendering goes exclusively through `whiteboard/render.ts` called from `video-jobs.ts` (three call sites: segment render, preview render, final render).

**Verdict:** no second production renderer/clock/queue exists today (`SOURCE_VERIFIED`), but `e2/` is a latent drift surface that must be either (a) explicitly archived with a deprecation header, or (b) explicitly designated the research harness with a boundary test that fails if any route imports it. Recommended in §10 (R6).

### 1.5 Workflow reality (Guided vs Automatic)

`SOURCE_VERIFIED` from `workflow-coordinator.ts` header + body, which is explicitly honest:

- **Guided mode** can complete: brief (user-authored) → script → storyboard → visuals → audio with explicit per-stage approvals, scoped downstream invalidation, declared fallbacks, replayable revision log.
- **Automatic mode** runs the *safe subset* only: script (declared deterministic draft), storyboard (deterministic split), visuals (rule-table planner seam), audio (estimated-timing fallback or recorded VO). The provider-backed script job, preview render, final render + QC are **async durable jobs on the existing queue that the coordinator does not spawn or wait on**. On reaching `editor`/`review` it stops with an honest `awaiting render` reason and hands the draft to the user.
- The coordinator's own label: *"approval-free staged execution (safe subset — not complete Automatic production)"*.

**Verdict for §D:** Automatic production is **not** complete end-to-end; asynchronous render and QC require user intervention to finish and close out. Any claim otherwise would be false.

---

## 2. Current production capability matrix

| Capability | State | Class |
| --- | --- | --- |
| SVG-native progressive stroke drawing (dasharray reveal) | Working; one applier for preview + export | RENDER_VERIFIED |
| Raster → strokes tracing (upload path) | Working: sharp normalize → Otsu → Zhang-Suen skeleton → junction-aware centerlines → Douglas-Peucker + self-crossing guard → deterministic emission | TEST_VERIFIED (25/25) + SOURCE_VERIFIED |
| Library line-art (203 assets, authored penGroups) | Working; authored-respect choreography honored | TEST_VERIFIED |
| Handwriting text (glyph-outline mode) | Working: committed Caveat w500 glyph table (OFL, sha-pinned), drawn as `draw_path` events; **ASCII 0x20–0x7E only** — non-ASCII falls back to the marker wipe | SOURCE_VERIFIED + RENDER_VERIFIED (p3) |
| True hachure fills | Working: polygon-clipped scan-line hachure, per-shape seeded determinism, 512-command budget, styles (cross-hatch/zigzag/dashed/dots) | SOURCE_VERIFIED + RENDER_VERIFIED |
| Photoreal hand (`photo` style, scaffold default since G3) | Working; **one pose for all gestures** (point/rest/erase traced family is a declared follow-up); tremble 0.35× | SOURCE_VERIFIED + HUMAN_REVIEWED (defect D1/D3) |
| Hand animation: follow, wrist tilt, pen lifts, rest pose, eraser window, contact shadow | Working incl. total-application shadow law; screen-space hand size under camera zoom | SOURCE_VERIFIED + RENDER_VERIFIED |
| Camera director | Working: focus rects, travel/zoom caps (0.4 zoom/s, ≤1.6×), safe margins, violation policies; drift is intentional (freeze-detection purchase) | TEST_VERIFIED (19/19) + HUMAN_REVIEWED (defect D2) |
| Voiceover sync (ASR word anchors drive draw windows) | Working; W4 spoken-window law | TEST_VERIFIED (anchors-parity battery) |
| Multi-aspect output (16:9 / 9:16 / 1:1) | Built into W1 fixtures + reflow | TEST_VERIFIED (16:9 rendered here; vertical not re-rendered this milestone — NOT_VERIFIED) |
| QC gates on rendered MP4 | 14 lenses (playable, av-sync, black/frozen frames, aspect, loudness, true-peak, loudness-range, dead-air, static-shots, flicker, stutter, cut-alignment, tail-fade) | RENDER_VERIFIED |
| Deterministic re-render | Glyph table sha-pinned; seeded randomness everywhere; cross-machine byte-identity claimed by golden battery (G3 commit message) | TEST_VERIFIED (suite-level; full re-render byte-compare this milestone NOT_VERIFIED — see §7.5) |
| Guided workflow (7 stages) | Working with approvals + revision log | TEST_VERIFIED (`test-whiteboard-workflow*` registered in CI) |
| Automatic workflow end-to-end | **Incomplete by design** — stops at async render stages | SOURCE_VERIFIED |
| Editor scrub of in-progress draw | `draw-timeline-model.ts` + `timeline-edit.ts` exist with suites; interactive scrub not exercised this milestone | NOT_VERIFIED |

---

## 3. Verified technical strengths

1. **The core contract is real and pinned.** Order-vs-when-vs-how separation is enforced by named tests (`TEST_VERIFIED`).
2. **Genuine progressive drawing, not layer wipes.** Every stroke is a dasharray-revealed path with pen-width breathing and per-role pressure profiles; text reveals through a growing clip rect (the W1 baseline bug is documented and pinned shut). `RENDER_VERIFIED` (frames show mid-stroke states).
3. **A real computer-vision tracing core.** Zhang-Suen skeletonization with junction-aware walks that never cross a junction twice and end strokes where the pen would lift; Douglas-Peucker with a self-crossing re-simplify guard; fixed-precision deterministic emission (`SOURCE_VERIFIED` + `TEST_VERIFIED`).
4. **Determinism as a first-class law.** Canonical forms + fingerprints for IR and plans; seeded MINSTD randomness; fixed decimal serializers; glyph table shipped as a sha-pinned generated table ("same commit, same glyphs, every machine"). The P2B rendered benchmark proves two plan arms ride **identical clocks** (`RENDER_VERIFIED`).
5. **Honest receipts everywhere.** Traced-placement over-cap remainder is *declared* and opacity-faded (not silently dropped); workflow fallbacks are declared; the product benchmark documents its synthetic-voice audio QC failures instead of hiding them (`SOURCE_VERIFIED` + `RENDER_VERIFIED`).
6. **QC instrumentation breadth.** 14 container/audio/visual lenses run on rendered MP4s; a blind-review harness with ≥3 judges and Krippendorff α ≥ 0.667 exists for human evaluation (`SOURCE_VERIFIED`).
7. **Choreography measurably improves pen travel without touching the clock.** Quantified in §7.3 (`TEST_VERIFIED` + `RENDER_VERIFIED`).
8. **Failure culture.** Fail-closed validators, refusal plans with diagnostics, named engine receipts (e.g. `executable-missing` with remediation) — observed live when chromium was version-mismatched (`RENDER_VERIFIED` incidentally, in this sandbox).

---

## 4. Specific visual defects (all from renders produced at the audited SHA)

Benchmark set: WB-G `p1`–`p5` (five fixed projects, real system), frames extracted at 30% / 55% / 80% of each MP4 and inspected by the auditor. All classes below are `HUMAN_REVIEWED` (evidence: extracted JPEG frames; MP4s under `validation/wb-g/*/16x9/final.mp4`).

### D1 — Photoreal hand occlusion scale (HIGH severity; every render)

At the scaffold-default 1.8 hand scale, the `photo` hand's **fist + wrist + forearm** spans roughly 55–65% of frame height when the hand is on the drawing point (p4-f3, p5-f2). The G3 size receipt measures the *fist* at ~18–19% of a 1080 frame — the frames show the **full asset mass** is far larger and routinely covers **already-drawn ink** (in p5-f2 the wrist crosses a completed van illustration and a cart; in p4-f3 it covers a completed blue box). VideoScribe-class products composite a hand whose *visible* footprint stays near ~15–20% of the frame including arm. This is the **single highest-impact verified defect** and is proposed as the M1 target (§10 R1).

### D2 — Two-line title top-cropping under camera drift (HIGH severity; most scenes)

In p1-f3, p2-f2, p4-f3 and p5-f2 the title's first line ("How Your Heart …") is clipped by the top frame edge after the camera drifts/zooms; at p1-f1 (30%) the same title fully fits. The scaffold places the title block at the golden band with insufficient top margin against the camera's drift envelope, and the camera focus rect does not have to include the on-screen title. Effect: hero text is illegible at exactly the moments the scene is densest. Note: this interacts with the *intentional* drift (the dot-grid texture law needs drift for freeze detection) — the fix is a margin/focus law, not removal of drift.

### D3 — Photoreal-hand posterization crackle (MEDIUM severity)

The photo hand is k-means-posterized vector art; white seam streaks in the shading are visible at 1080p in p3-f3, p4-f3, p5-f2 — contradicting the art module's "facets stay sub-perceptual at render size" claim. Root cause is the compact register (integer coords, 6–10 bands) authored to keep the source file small, amplified by the large on-screen hand (D1).

### D4 — Mid-word ink occlusion (MEDIUM; consequence of D1)

While writing, the fist covers the glyph area being drawn (p4-f3: the word starting "60…" is largely hidden under the hand at 80% of the scene). Viewers lose the word being written; smaller hands or an off-hand lead angle reduce this.

### D5 — Synthetic-voice tail-fade QC failure (LOW; documented, audio-side)

`p1` receipt: `tail-fade: fail` — the synthetic narration slot ends while the dense board's ink keeps drawing; documented honestly in the receipt as "the real-voice run is the operator's close-out". Not a drawing-engine defect; listed for completeness (`RENDER_VERIFIED` via receipt).

### Explicitly *not* defects (checked and passed)

- Pen-tip contact: in p3-f3 the nib sits on the circle being drawn; in p1-f1 the tip contacts the wheel/window stroke — `HAND_TIP (70,150)` registration works (`HUMAN_REVIEWED`).
- Stroke order validity in the flow-chart fixture: boxes before arrows before labels, retraces shadowing mains at half opacity (`TEST_VERIFIED` + `RENDER_VERIFIED` via P2B draw-order receipt).
- No black frames, no frozen frames, no flicker, no stutter on any of the five renders (`RENDER_VERIFIED`, receipts).

---

## 5. External repository comparison

All five repositories were inspected live (license files read, recent commits read, README/implementation reality checked) on 2026-12-14. Classes: `SOURCE_VERIFIED` for statements directly read from their sources.

| | gnipbao/whiteboard-video-engine | masihsultani/whiteboard-animator | penwell-app/draw-on | Rsverma/OpenDoodler | ToBeWin/HandDraw-Skill |
| --- | --- | --- | --- | --- | --- |
| **License (verified)** | MIT (c) 2026 contributors | MIT (c) 2026 Masih Sultani | MIT (c) 2026 Pratik Tomar | **AGPL-3.0** | MIT (c) 2026 ToBeWin |
| **Last commit (verified)** | 2026-09-03 | 2026-09-08 (v0.1.1) | 2026-11-17 (v1.0.0) | 2026-11-01 (v1.1.1.0) | 2026-08-26 |
| **Stack** | Python CLI + optional PyTorch line-art models | Python CLI, ONNX CRAFT text detector bundled (83 MB) | TypeScript library (zero deps, optional React peer) | C# desktop app (Windows) | TS + Remotion + ffmpeg |
| **Line-art acquisition** | Neural semantic extraction (Informative Drawings, Anime2Sketch) + skeleton tracing + smoothing + short-stroke merge | Raster skeletons; CRAFT distinguishes text vs shapes | Native SVG paths (no raster) | Editor drawing | Agent-authored SVG paths |
| **Ordering** | "large outline → details" per natural object; connected-object grouping; explicit block sequence overrides | Containers before contents, shapes before labels, text reading order, dots attached to glyphs | 5 modes incl. stagger, constant pen speed, `data-draw-order` | Editor timeline | DSL plan order (≤8 objects/scene) |
| **Endpoint / junction behavior** | Skeleton tracing + path smoothing | Strokes start at **real endpoints** ("a V starts at a tip, not the apex"); junctions decomposed into sequential pen paths so an X or grid never grows from the middle | N/A (path-following) | N/A | N/A |
| **Fills** | Contour-aware color fills: per-natural-block or whole-scene background wipe, pixel-registered to the source color layer | Outline pass then angled sweep or bristled brush strokes (S-curve size switch) | Fill/label fade-in modes (`end`/`stroke`/`none`) | Editor fills | DSL `draw`+`fade` |
| **Hand** | 4 fixed-angle built-in hands (asian/black/children/white) + procedural; **no per-joint articulation** | **None** — explicitly lists "a hand or marker sprite that follows the pen position" as wanted help | Configurable pen nib (radius/color), no hand | Editor camera/UX study only | None |
| **Narration sync** | Doubao Seed-TTS **word-level timestamps** drive drawing rhythm + SRT | Region-plan estimated pacing; explicit cue times via API; no speech alignment | N/A | N/A | Edge TTS narration, no alignment |
| **Scrubbing** | No | No | Yes — `seek(fraction)`, scroll scrub, WebM/PNG export in-browser | Yes (editor) | No |
| **Text** | Multi-line Chinese handwriting with per-line wipe reveal | Word-by-word writing of detected text | Labels as fill/labels | Editor text | DSL `write` |

**Comparison against Studio, same inputs:** Studio's `trace.ts` already implements the skeleton-tracing core the first two repos center on (Zhang-Suen + junction-aware walks + DP simplification). The deltas that matter:

1. **Semantic line-art acquisition (Studio gap).** whiteboard-video-engine converts *photos/illustrations* through neural line-art models before tracing; Studio's tracer starts from Otsu-thresholded ink and refuses `photo`-class inputs by design. Studio's own upload path covers line-art/sketch inputs well (`TEST_VERIFIED`) but not photo→line-art.
2. **Fill style (different philosophy).** whiteboard-animator/​whiteboard-video-engine animate image-registered *color* fills; Studio's authored-library genre uses seeded hachure — appropriate for its marker aesthetic, not directly comparable.
3. **Endpoint semantics parity.** whiteboard-animator's "strokes start at real endpoints" is matched by Studio's endpoint-first junction walks (`SOURCE_VERIFIED` both sides); its "junction decomposition so a grid never grows from the middle" is matched by Studio's junction-end + chained-connector classes. This is the strongest evidence Studio's authenticity core is already at the reference level for *line art*.
4. **Narration sync: Studio is ahead.** Studio schedules into the ASR-derived spoken window (`anchorEnvelope`); whiteboard-animator only estimates pacing from text.
5. **Scrubbing: draw-on is ahead** of Studio's editor for progressive scrub of an in-flight draw (Studio has the model, `draw-timeline-model.ts`, but this milestone did not exercise interactive scrub — `NOT_VERIFIED`).

**License conclusion:** Studio is proprietary, so all four MIT repos are incorporable **with attribution preserved**; OpenDoodler is AGPL-3.0 — **UX-study only, zero code or art reuse** (any incorporation would force AGPL compliance on the whole service).

---

## 6. License and dependency assessment

- **This repo:** proprietary, all rights reserved (`SOURCE_VERIFIED`). No new dependencies were added in this milestone.
- **MIT set (4/5):** reusable with notice. Suggested attribution home when any code is finally adopted: a `THIRD_PARTY_NOTICES.md` at repo root (the repo currently has none — `SOURCE_VERIFIED`).
- **AGPL set (OpenDoodler):** no reuse. Editor/camera/timeline UX only.
- **Existing runtime deps relevant to the engine (all already in `package-lock.json`, `SOURCE_VERIFIED`):** `sharp` (decode/normalize — the named preprocessing dependency in `trace.ts`), `playwright` (Chromium raster), `ffmpeg` system binary (encode + QC), Prisma/queue (jobs). No ML runtime anywhere in production — the engine is CPU-renderable end-to-end (`TEST_VERIFIED` by running every suite in this sandbox without GPU).
- **If M-later adopts neural line-art (not this milestone's decision):** an ONNX runtime or a Python sidecar would be new runtime surface — requires a written comparison (informative-drawings vs anime2sketch vs bundled CRAFT) before any integration. Explicitly out of scope now.

---

## 7. Benchmark results

All runs executed locally on the audited SHA, Node v24.23.0, Chromium 159 (playwright v1255 headless shell), ffmpeg system build. Receipts: `validation/wb-p2b-benchmark/receipt.json`, `validation/wb-g/wb-g-receipt.json` (gitignored paths; numbers below are from those receipts). The 12-metric evaluation discipline and the per-scenario artifact manifest are consolidated in §7.7.

### 7.1 Unit / integration suites (`TEST_VERIFIED`)

| Suite | Result |
| --- | --- |
| `test:compiled-stroke-ir` | 22 passed, 0 failed |
| `test:stroke-choreography` | 26 passed, 0 failed |
| `test:p2b-integration` | 24 passed, 0 failed |
| `test:drawable-ir` | 21 passed, 0 failed |
| `test:whiteboard-trace` | 25 passed, 0 failed |
| `test:whiteboard-quality-assessment` | 17 passed, 0 failed |
| `test:whiteboard-camera-groups` | 19 passed, 0 failed |
| `test:whiteboard-quality-profile` | 53 passed, 0 failed |
| `test:whiteboard-profiles` | 27 passed, 0 failed |
| `test:anchors-parity` | PASS |
| `test:whiteboard-reconstruction-pipeline` | PASS (refusals, provider seam, engine integration, receipts) |
| `test:whiteboard-smoke-render` | 7 passed, 0 failed — 138 frames @24fps, 5.75 s, 2.6 MB, container QC green |

### 7.2 P2B rendered benchmark — choreography vs document order, real render lane (`RENDER_VERIFIED`)

Unsorted flow-chart fixture rendered **both arms** end-to-end:

- arm A (document order): 194 frames, 11.2 s wall, 1,018 KB — arm B (choreography): 194 frames, 8.9 s wall, 1,019 KB
- **clock/work equality proven:** claim-keys IDENTICAL, first-start IDENTICAL, span-end IDENTICAL, durations IDENTICAL (span 8,077 ms both arms)
- draw order A interleaves boxes/arrows/labels; draw order B is box1→box2→box3→arrows→label with retraces shadowing mains
- receipt provenance: commit `c3194e4` — this is direct evidence the planner changes **what order** ink appears in while leaving the timing kernel untouched.

### 7.3 Choreography planning benchmark (pure, no render) (`TEST_VERIFIED`)

Pen-travel cost (lower is better), planner arms A=document order, B=choreography:

| Fixture | A travel | B-auto (authored-respect) | B-full (research) | Human pins C |
| --- | --- | --- | --- | --- |
| character (char-explain) | 511.4 | 511.4 (identical — authored art respected) | 465.2 (−9.0%) | — |
| arrow/connector (arrow-zigzag) | 25.3 | 25.3 | 25.3 | — |
| unsorted flow-chart | 981.6 | 826.7 (−15.8%) | 826.7 | 751.6 |
| fill ordering (contour→fill + decoy) | 289.9 | — | 289.9, 0 violations, fill-slot engaged | — |
| educational flow scene | 2,479.4 | 2,479.4 | 2,307.3 (−6.9%) | — |

Zero order violations in every arm; authored-respect mode proves the planner does not second-guess authored art (leg-1 behavior is *identity* on char-explain — the law working as designed).

### 7.4 WB-G product benchmark — five fixed projects, full render + QC (`RENDER_VERIFIED`; frames `HUMAN_REVIEWED`)

| Project | Scenes/placements | Frames | Duration | Size (MB) | QC verdict |
| --- | --- | --- | --- | --- | --- |
| p1 simple object (delivery van) | 1 / 2 | 166 | 6.96 s | 3.08 | 13 pass, 1 documented fail (tail-fade, synthetic voice) |
| p2 character (dispatcher) | 1 / 8, 3 semantic groups | 250 | 10.50 s | 4.20 | pass (loudness-range documented) |
| p3 handwriting | 1 / 2 | 96 | 4.04 s | — | pass |
| p4 educational scene | 2 / 8 | 450 | 18.80 s | — | pass |
| p5 complex infographic | 1 / 13 | 428 | 17.90 s | — | pass |

Every MP4: h264 1920×1080@24, playable/av-sync/black/frozen/aspect/static/flicker/stutter all pass. Progressive-drawing share = 1 on all projects (100% genuine drawing, no layer wipes). Layout warnings 1–2 per project, **0 critical**.

### 7.5 Required-scenario coverage (the 10 mandated fixtures)

| # | Scenario | Evidence | Class |
| --- | --- | --- | --- |
| 1 | Simple object | p1 van | RENDER_VERIFIED + HUMAN_REVIEWED |
| 2 | Complex multi-stroke illustration | p5 infographic (13 placements) | RENDER_VERIFIED + HUMAN_REVIEWED (D1–D3 found here) |
| 3 | Handwritten text | p3 + glyph table + p4 "60…" | RENDER_VERIFIED + HUMAN_REVIEWED (D4) |
| 4 | Mathematical equation | **No dedicated fixture exists in the repo** (W1 scene ids: title/process/comparison/phrase/conclusion/traced + subject designs; no equation scenario) | **NOT_VERIFIED** — fixture must be authored in M1+ |
| 5 | Engineering diagram | P2B unsorted flow-chart, both arms rendered | RENDER_VERIFIED |
| 6 | Flowchart | same + choreography benchmark flow fixtures | TEST_VERIFIED + RENDER_VERIFIED |
| 7 | Multi-object composition | p2 (8 placements) + p5 (13) | RENDER_VERIFIED + HUMAN_REVIEWED |
| 8 | Long narration | p4 18.8 s / 450 frames; e2 sample 60 s / 1,799 frames (second engine) | RENDER_VERIFIED (minutes-long narration NOT_VERIFIED) |
| 9 | Camera movement during drawing | camera-director suites (19) + drift observed in p1/p4/p5 | TEST_VERIFIED + HUMAN_REVIEWED (D2 is the finding) |
| 10 | Multi-scene educational explanation | p4 (2 scenes) + W1 battery (5 scene kinds × 3 aspects, 16:9 rendered here) | RENDER_VERIFIED (9:16/1:1 not re-rendered this milestone — NOT_VERIFIED) |

**Preview/export parity evidence** (`TEST_VERIFIED`): `test:anchors-parity` PASS (canvas consumes anchors; render rides the ONE service); the compose/applier single-source law (`SOURCE_VERIFIED`); P2B arm equality on claim keys + span (`RENDER_VERIFIED`). A dedicated same-commit preview-frame vs export-frame pixel diff harness was **not** run this milestone — `NOT_VERIFIED`, recommended as a permanent CI job (§10 R5).

**Render determinism** (`TEST_VERIFIED` suite-level): double-run equality pins inside the suites; the G3 commit records a cross-machine byte-identical re-render (graphics/scene3d/character byte-identical, whiteboard golden re-baselined deliberately). A repeat byte-compare of the *same* project on this sandbox was not performed (time budget) — `NOT_VERIFIED`.

### 7.6 Known limitations of this benchmark round

1. Five WB-G projects are 16:9 only; vertical/square rendered through suites, not through fresh MP4s here.
2. No equation fixture; no minutes-long narration fixture; no multi-language text fixture (glyph table is ASCII-only by construction).
3. QC "cut-alignment" lens reports `unmeasured` in receipts (needs multi-scene ground truth).
4. Benchmark artifacts live under `validation/` (gitignored); only receipts referenced. A committed manifest (report + hashes, no binaries) would make M0 evidence addressable from CI — proposed in §10 R5.

### 7.7 The 12-metric evaluation discipline (no weighted averaging)

Per the programme contract, engine quality is judged on 12 named metrics. **No weighted aggregate score is computed anywhere in this report**, and the two critical-gate metrics (M4, M8) **cannot be compensated** by any other result.

| # | Metric | Gate / intent | Verdict at audited SHA | Evidence |
| --- | --- | --- | --- | --- |
| M1 | Progressive-drawing authenticity — share of ink revealed by genuine stroke drawing (no layer wipes) | ≥ 0.95 | **PASS** — `progressiveDrawingShare` = 1.0 on all five WB-G projects | RENDER_VERIFIED (receipts) |
| M2 | Stroke-order plausibility — order violations / pen-travel cost | 0 violations mandatory | **PASS** — 0 violations in every benchmark arm; travel −15.8% (flow-chart), −9.0% (character, full mode) | TEST_VERIFIED + RENDER_VERIFIED |
| M3 | Pen-tip lockstep — hand tip rides the active stroke | visual contact on sampled frames | **PASS** — nib on the circle being drawn (p3-f3), on the wheel/window stroke (p1-f1) | HUMAN_REVIEWED |
| M4 | Hand scale & occlusion — full hand footprint at the draw point | ≤ ~22% of frame min-dimension | **FAIL (CRITICAL GATE)** — ≈55–65% of frame height (p4-f3, p5-f2); occludes completed ink | HUMAN_REVIEWED |
| M5 | Handwriting text — glyph-outline draw + legibility | legible at output size | **PASS (ASCII only)** — Caveat glyph table draws as strokes; readability wall enforced; non-ASCII falls back to the wipe | SOURCE_VERIFIED + TEST_VERIFIED + RENDER_VERIFIED |
| M6 | Narration sync — draw window inside the ASR spoken envelope | anchors sane ⇒ spoken window | **PASS** — anchors-parity battery; W4 law | TEST_VERIFIED |
| M7 | Fill rendering — seeded hachure inside budget | deterministic, in-shape | **PASS** — polygon-clipped hachure, 512-command budget | SOURCE_VERIFIED + RENDER_VERIFIED |
| M8 | Camera discipline — drift must not crop hero content | title fully in frame | **FAIL (CRITICAL GATE)** — first title line clipped in 4/6 inspected frames | HUMAN_REVIEWED |
| M9 | Determinism & preview/export parity — same-clock plan arms; parity suites | claim keys + span identical | **PASS** — P2B arm equality; anchors-parity; suite pins (full byte-compare NOT_VERIFIED) | TEST_VERIFIED + RENDER_VERIFIED |
| M10 | QC instrumentation completeness | lenses measured or honestly unmeasured | **PASS w/ caveats** — cut-alignment unmeasured; synthetic-voice tail-fade documented as fail | RENDER_VERIFIED |
| M11 | Render throughput | acceptable for the job pipeline | **PASS** — 2.7–3.1× realtime on the 4-vCPU sandbox (p1 20.2 s wall / 6.96 s video; p4 55.4 / 18.8; p5 54.8 / 17.9) | RENDER_VERIFIED |
| M12 | Workflow honesty — Guided complete, Automatic partial-by-design | no overstated claims | **PASS** — coordinator self-labels the safe subset | SOURCE_VERIFIED |

**Discipline application:** two critical-gate metrics fail (M4, M8). Under the contract's rule — key-item failures cannot be offset by high scores elsewhere — the engine cannot be rated production-ready despite twelve green suites and five QC-green MP4s. This is the formal basis of the §12 verdict.

**Per-scenario artifact manifest** (what exists per mandated fixture; ✓ = collected this milestone, — = absent):

| Scenario | Source input | Plan/manifest | MP4 | Frames | ffprobe | Parity evidence | QC report | Known limits | Review checklist |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 simple object | WB-G p1 | WB-G receipt (fingerprinted) | `validation/wb-g/p1-simple-object/16x9/final.mp4` | 3 extracted | h264 1920×1080@24, 166 f | compose single-source + P2B arm equality | receipt: 13 pass / tail-fade fail | D1, D2 | Appendix B |
| 2 complex illustration | WB-G p5 (13 placements) | receipt | p5 MP4 (428 f) | 3 extracted | ✓ | ✓ | pass | D1–D3 | Appendix B |
| 3 handwritten text | WB-G p3 + glyph table | receipt | p3 MP4 (96 f) | 3 extracted | ✓ | ✓ | pass | ASCII-only glyphs | Appendix B |
| 4 math equation | — no fixture | — | — | — | — | — | — | fixture gap (A5) | — |
| 5 engineering diagram | P2B unsorted flow-chart | draw-order receipt, both arms | `validation/wb-p2b-benchmark/*.mp4` (194 f ×2) | receipt-cited order | ✓ | claim-key/span equality | receipts | single-scene fixture | Appendix B |
| 6 flowchart | choreography bench flow fixtures | plan receipts | — (pure bench) | — | — | plan-level | bench output | no MP4 for pure bench | — |
| 7 multi-object composition | WB-G p2 (8) / p5 (13) | receipts | p2 MP4 (250 f) | 3 extracted | ✓ | ✓ | pass | D1 | Appendix B |
| 8 long narration | WB-G p4 (18.8 s) | receipts | p4 MP4 (450 f) | 3 extracted | ✓ | ✓ | pass | minutes-long NOT_VERIFIED | Appendix B |
| 9 camera during drawing | p1/p4/p5 (drift) | camera policy suite | shared MP4s | drift visible | ✓ | ✓ | pass | D2 finding | Appendix B |
| 10 multi-scene educational | WB-G p4 (2 scenes) + W1 battery | receipts | p4 MP4 | 3 extracted | ✓ | suite-level | pass | 9:16/1:1 not re-rendered | Appendix B |

---

## 8. Proposed algorithm improvements (evidence-linked)

| ID | Improvement | Evidence it addresses | Where it plugs in (contract-preserving) |
| --- | --- | --- | --- |
| A1 | **Hand visual-mass law**: per-placement cap on the hand's *full* on-screen footprint (fist + wrist + forearm), not the fist; clamp at ≤ ~22% of min(frame w,h) with a wrist-crop budget; auto-reduce `handScale` for dense boards (placements ≥ 8) | D1, D4 (`HUMAN_REVIEWED`) | `whiteboard-planner.ts` scaffold default + a new QC lens (hand-ink occlusion ratio). No renderer change: the applier already reads `hand.scale` per frame |
| A2 | **Title-crop guard**: scaffold reserves top margin ≥ title block height + camera drift envelope; camera focus rects must include the on-screen title while it is the active reading target | D2 (`HUMAN_REVIEWED`) | `whiteboard-planner.ts` placement + `camera-director.ts` policy table. Timing untouched |
| A3 | **Photo-hand posterization refinement**: raise k-means bands / seam smoothing for the hand family (accept a larger source file or generate at build), add a visible-seam lens to QC | D3 (`HUMAN_REVIEWED`) | `photo-hand-art.ts` regeneration script; pure data change |
| A4 | **Photo-hand pose family** (point/rest/erase traced variants) — already declared as the G3 follow-up slice; removes the "same write hand for everything" read | §2 capability matrix (`SOURCE_VERIFIED` of the declared gap) | `assets.ts` `poseHandAssetIdFor` — the seam already exists |
| A5 | **Equation/notation fixture + layout rule**: author the missing math benchmark fixture; whitespace-aware glyph advance for sub/superscripts | §7.5 #4 (`NOT_VERIFIED` gap) | new fixture + `benchmark-scenarios.ts` registration |
| A6 | **Neural line-art provider** (photo uploads): informative-drawings/anime2sketch comparison before any adoption | §5 delta 1 | upload wall → trace seam; requires the §6 dependency comparison. **Defer past M1** |
| A7 | **Commit benchmark manifests**: receipts + frame hashes (no binaries) under `docs/whiteboard/benchmarks/` so M0 evidence is commit-addressable | §7.6 | scripts + docs only |

Reference-derived, already at parity (no action): endpoint-first strokes, junction decomposition, authored-order respect, deterministic emission. Reference-derived, not adopted (philosophy difference): image-registered color fills; sqrt(area) time slots (Studio's weight + spoken-window model is strictly more narration-aware).

---

## 9. Integration architecture (how the fixes land without breaking the contract)

```
Compiled Stroke IR ──unchanged──▶ Choreography Planner ──unchanged──▶ Deterministic Plan
       │                                                                    │
       │                                                             Scheduler Adapter (unchanged)
       │                                                                    │
assets.ts (A4 pose family, A1 scale clamp metadata)                Timing Kernel (unchanged)
       │                                                                    │
whiteboard-planner.ts (A1 default scale, A2 margins) ──────▶  wb-page.ts composeScene (unchanged)
                                                                    │
camera-director.ts (A2 focus-rect title inclusion) ────────▶  render.ts APPLY_FRAME_FN (unchanged)
                                                                    │
qc lenses (A1 occlusion ratio, A3 seam lens) ──────────────▶ ffmpeg + QC receipts (extended, not replaced)
```

- **No second renderer, clock, scheduler, timeline engine or queue** is introduced; every change is data, policy or metadata inside existing seams.
- **Preview≡export survives by construction** because both surfaces read the same compose + applier; A1/A2 change *inputs* (placement scale, margins, focus rects), not the frame mechanics.
- **Golden discipline:** any A1/A3 change to hand art/scale re-baselines the S165 whiteboard golden through the sanctioned `--write-golden` path (precedent: G3 commit `ae8a453`, where graphics/scene3d/character re-rendered byte-identical, proving cross-machine determinism).
- **Additive-absent law:** new QC lenses and pose assets ship behind quality-profile laws so legacy docs compose byte-identically (the established pattern of `resolveQualityLaws`).

---

## 10. Prioritized engineering roadmap

| Rank | Item | Defect/gap | Severity | Milestone |
| --- | --- | --- | --- | --- |
| **R1** | Hand visual-mass law + occlusion QC lens (A1) | D1, D4 | HIGH — affects every render; scaffold default style is `photo` | **M1 (single target)** |
| R2 | Title-crop guard (A2) | D2 | HIGH — hero text illegible in dense scenes | M2 |
| R3 | Photo-hand posterization refinement (A3) + pose family (A4) | D3; single-pose read | MEDIUM | M3 |
| R4 | Equation fixture + multi-language text strategy (A5) | §7.5 gaps | MEDIUM (coverage) | M3 |
| R5 | Committed benchmark manifests + preview/export pixel-diff CI job (A7) | §7.5/§7.6 | MEDIUM (process) | M2 (parallel-safe) |
| R6 | `e2/` disposition: archive or boundary-test | §1.4 | LOW (drift risk) | M2 (parallel-safe) |
| R7 | Neural line-art provider comparison (A6) | photo uploads | LOW until upload demand proven | M-later, gated on written comparison |

**M1 scope discipline (per the programme contract):** address **only R1**. Do not start R2+ simultaneously. Success criterion for M1: in re-rendered WB-G p4/p5, the hand's full footprint at the drawing point ≤ ~22% of frame min-dimension, occlusion-over-completed-ink measurably reduced (new lens), all existing suites green, goldens re-baselined through the sanctioned path, and no timing-kernel diff.

---

## 11. Risks and rollback strategy

| Risk | Mitigation | Rollback |
| --- | --- | --- |
| Hand-scale change shifts golden hashes | Golden re-baseline is a sanctioned, precedented operation (G3 `ae8a453`) with cross-machine byte-identity proof in the same pass | Revert scaffold default to 1.8; goldens restored by the same `--write-golden` path |
| Smaller hands read as "less scribe-like" | Ship behind a `qualityProfile` law (additive-absent); A/B against p1–p5 receipts; blind-review package (≥3 judges, α ≥ 0.667) before defaulting | Flip the profile law off — byte-identical legacy compose returns |
| Occlusion lens false-positives on dense boards | Lens measures hand-vs-ink intersection only while the hand is at the draw point; calibrate on p1 (simple) first | Lens ships as `unmeasured` until calibrated (cut-alignment precedent) |
| Camera margin change reflows dense boards | A2 only *adds* margin headroom for the title; utilization floor/cap (0.45/1.35) already guards against overflow | Placement change is doc-side; re-scaffold regenerates |
| Scope creep beyond R1 in M1 | This report is the gate: M1 PR must touch only A1 surfaces + QC + goldens | n/a (process risk) |
| Benchmark evidence not commit-addressable | R5 lands manifests in M2 | n/a |

---

## 12. Explicit production-readiness verdict

**NOT production-ready at professional (VideoScribe/Doodly-class) quality. Verdict: CONDITIONAL — strong core, specific visible defects, one defect blocks the quality bar.**

- **What is genuinely at bar (`RENDER_VERIFIED` + `TEST_VERIFIED`):** deterministic progressive stroke drawing; skeleton-traced uploads with endpoint/junction semantics at reference-algorithm parity; authored-order respect; narration-window scheduling; QC instrumentation; honest receipts; a clean, contract-respecting pipeline with zero architectural debt found in the production path.
- **What blocks the bar (`HUMAN_REVIEWED`, frames cited §4):** D1 photoreal-hand occlusion scale (every render, scaffold default), D2 title top-cropping under camera drift (most scenes), D3 posterization crackle, D4 mid-word occlusion. D1 alone is enough to fail a side-by-side against VideoScribe output.
- **What is unproven (`NOT_VERIFIED`):** equation/notation output; minutes-long narration; interactive editor scrub; vertical-aspect fresh renders this milestone; same-commit preview-vs-export pixel diff; full re-render byte-compare on this machine.
- **What is incomplete by design (`SOURCE_VERIFIED`):** Automatic-mode end-to-end production (async render/QC stages require user intervention; the coordinator states this honestly).

**Gate for the next milestone:** M1 = R1 only (hand visual-mass law). The M0 audit is complete; no renderer code was modified; nothing is merged; production readiness is not claimed.

---

### Appendix A — Evidence provenance

- Audited clone: `main @ c3194e4b07c05ec18a7dd0fec7c5458d74d50532`, clean tree at clone time; suites executed with Node v24.23.0.
- Renders this milestone: `validation/wb-g/{p1..p5}/16x9/final.mp4` + `wb-g-receipt.json`; `validation/wb-p2b-benchmark/receipt.json`; smoke-render receipt; e2 sample `download/whiteboard-e2.mp4` (1,799 frames, 59.97 s, sha256 `7a4b960e…`).
- Frames inspected (extracted at 30/55/80%): `p1-f1`, `p1-f3`, `p2-f2`, `p3-f3`, `p4-f3`, `p5-f2` — the six frames cited in §4. No frame was labeled human-reviewed without being opened.
- External repos inspected live on 2026-12-14 (license files + commit logs + READMEs/source): gnipbao/whiteboard-video-engine, masihsultani/whiteboard-animator, penwell-app/draw-on, Rsverma/OpenDoodler, ToBeWin/HandDraw-Skill.
- CI: GH Actions run 49113298448 (PR #98) — 8 pass, 1 skipped, checked via API on 2026-12-14.

### Appendix B — Human review checklist (for the next reviewer, per scenario)

For each rendered fixture (p1–p5 plus the M1 re-render):
1. Freeze a mid-draw frame: is any *completed* ink occluded by the hand? (D1)
2. Freeze a mid-scene frame: is the title fully inside frame? (D2)
3. Zoom 1:1 on the hand: are shading seams visible? (D3)
4. Freeze mid-word: is the glyph being written legible? (D4)
5. Play at 1×: do pen lifts land at element boundaries (130 ms) and contour flows (44 ms) rather than uniform gaps? (timing law, `SOURCE_VERIFIED`, spot-check visually)
6. Confirm the last stroke completes inside the spoken window and the hold reads as intentional.
7. Confirm no black/frozen frames, no flicker at scene cuts (receipts already assert; eyeball the cuts).
8. For vertical fixtures: repeat 1–7 on 9:16.
