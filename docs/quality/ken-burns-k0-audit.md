# Ken Burns K0 — Engineering Audit

| Field | Value |
| --- | --- |
| Milestone | K0 — Investigation and baseline (no production code changes) |
| Date | 2026-12-12 |
| Audited repository state | `main` @ **`de44cc3ecd675c846ad28f7e6a5b6e5ea3cf1023`** (verified twice: GitHub API `list_commits` and a fresh shallow clone; `git rev-parse HEAD` matched exactly) |
| Parent milestone | M0 — Eight-Lane Quality Benchmark Audit (merged as PR #93, same HEAD) |
| Scope | The Ken Burns camera system: generation, storage, execution (preview + export), shared use by other lanes |
| Prohibited and honored | No production code, dependency, schema, or runtime-configuration change was made. The only repo-tree writes are the three `docs/quality/ken-burns-*.md` documents of this milestone. |

**Evidence classes used throughout:** `SOURCE_VERIFIED` (read in the audited commit), `TEST_VERIFIED` (executed here: node v24.23.0, tsx, ffmpeg 7.1.5-0+deb13u1), `RENDER_VERIFIED` (real ffmpeg renders produced by the repo's own scripts or the K0 probe in this environment), `HUMAN_REVIEWED` (a human has judged the artifact), `NOT_VERIFIED` (no qualifying evidence yet), `BLOCKED` (requires an operator decision or a resource this milestone does not have).

---

## 1. Executive summary

The Ken Burns system is **one engine, three plan sources, and two executors**.

- The engine is `src/lib/ibismuh/motion.ts` ("Smart Motion", 1,362 lines): scene classification, focal resolution, per-scene shot planning, and the ffmpeg `zoompan` graph builders. It is the only zoompan math authority on the main render surface and is shared with the slides lane and the character rig.
- Plan sources, in the render seniority ladder: (1) the M2 approved Director shot plan (`shots.ts`), (2) the studio per-scene motion-map override, (3) the S93 character-rig breath plan, (4) the S2 studio two-key camera (`studioCameraPlan`), and (5) the default auto plan (`planSceneMovements`). An explicit user edit outranks automation at every step, and the stillness contract (mode `off` or intensity < 1) outranks everything.
- Two production executors exist. The **main video render** (`render.ts` → `sceneFilterGraph` / `multiShotSceneGraph`) is the mature one: focal-anchored, clamp-guarded, eased, multi-shot. The **PAE project pipeline** (`pipeline.ts` → `studio-compositor.ts`) executes the planners' declared rect pair with a second, much simpler zoompan graph — and it ignores the declared `easing` field (always linear) and has no focal-pad law. This divergence is `SOURCE_VERIFIED` and is the top K1 finding.

The camera mathematics are strong where it matters for correctness: every window position is clamped to the legal crop (`clip(...)` expressions plus `panEndpoints`), zoom is always ≥ 1.0, images are supersampled 2×, and the focal point is mathematically kept inside the frame. What is missing is perceptual, not structural: there is no image-based focal detection (focal is lexical: LLM token or prompt keywords), no resolution-aware zoom limit, no logarithmic zoom interpolation, no multi-keyframe paths (two keys maximum, via the S2 studio camera), and no positional motion continuity across scene boundaries (direction queues vary, positions reset).

Verified in this environment at the audited HEAD: the full unit suite passes **1150 / 1150** (`node --import tsx scripts/test-unit.mts`), the classic-lane benchmark passes **7 / 7** with real renders (`node --import tsx scripts/benchmark-classic.mts` — 1920×1080 h264 @ ~30 fps, cross-run PSNR = inf against the committed golden), and an isolated K0 probe rendered five scenario fixtures through the real engine exports with all checks passing (subject retention, cross-scene movement variety, clamp legality).

Verdict: **the execution substrate is sound and heavily pinned; the cinematic ceiling is set by the planner's information diet (lexical classification, no pixel analysis) and by the un-unified second executor.** K1–K4 are scoped accordingly in the companion roadmap. The next milestone is approved only after this evidence is reviewed.

---

## 2. Architecture and execution path

### 2.1 The production execution path (main video render)

```
Creative plan (storyboard Scene[] + Video row motion settings)
        │
        ├─ planners (classic.ts / story.ts / character.ts) ── kenburnsPose(i) rect pair
        │        └─► consumed ONLY by the PAE project pipeline (pipeline.ts → studio-compositor.ts)
        │            (on the main render surface the poses are derived, not declared — lane-payload.ts L293)
        ▼
renderVideo (render.ts)
        │
        ├─ selectChannels (liveliness.ts L79) — one channel per scene:
        │      slides │ animated→i2v │ stock │ stills-contract→kenburns │ native-rig │ needsI2V→i2v/fallback │ default kenburns
        │
        ├─ needsPlan → planSceneMovements(scenes, motion, {aspect, ctx, durationsSec})   [motion.ts L697]
        │        │        classifyScene → SceneKind (lexical) → shot pools (SHOT_SEC / AMP_SCALE / ROTATION)
        │        │        cross-scene VaryState queue (pan / tilt / zoom direction)
        │        ▼
        ├─ per-scene seniority ladder (render.ts L2021–2191):
        │      1. M2 approved Director shots → buildSceneShots (shots.ts L129) → ensureShotImages
        │      2. studio motion-map override → planSceneMovements re-plan with mode swap (L2128)
        │      3. S93 rig → rigPlan (character-rig.ts L57) for cast scenes (L2167)
        │      4. S2 studio cameraKeys → studioCameraPlan (L2188) — LAST word, drops the shot graph
        │        ▼
        ├─ runKenburns (render.ts L1012)
        │      ├─ shotPlan available → multiShotSceneGraph (motion.ts L1157): per-input zoompan + xfade joins
        │      └─ else            → sceneFilterGraph (motion.ts L964): cover → split → trim → zoompan per shot → concat → grade
        │
        ├─ ffmpeg invocation: `-loop 1 -framerate fps -t dur -i <art>` + `-filter_complex <graph>` (L1104)
        │
        └─ stitch → QC battery (qc.ts): freezedetect, sampled static-run scan, flicker, stutter,
           cut alignment against shotGraphJoins (motion.ts L1278 — the render→QC contract)

Timing truth: scene durations come from the measured narration WAVs (durationsSec sizes the shot
pools; sceneFilterGraph quantizes to round(dur·fps) frames — the audio-sync law).
```

### 2.2 The three preview surfaces

| Surface | Implementation | Camera math | Parity with export |
| --- | --- | --- | --- |
| Render preview (`preview.mp4`, `scene-preview-NN.mp4`) | Same `renderVideo` segment machinery, scene-limited (`video-jobs.ts` L625–673, S114) | **Identical** | `SOURCE_VERIFIED` — parity by construction; S154 makes the preview ride the same channel pair |
| Interactive timeline player (workspace canvas) | `timeline-studio.tsx` L2101–2239 painting `resolveFrame` layers; camera from `preview-lanes.ts cameraAt` (L405) | Approximate: fixed 4-move cycle (`push-in, pan-right, pull-out, pan-left`), no classification, no focal, no multi-shot | Documented approximation ("Live preview — approximate camera & blends … The render (ffmpeg) stays the source of truth", L3739). Same easeInOutSine; different amplitudes (pan base `1+amp/2` vs engine `1+max(intensity,14)/100`) |
| Settings-picker preview (`MotionStage`) | `motion-controls.tsx` L129 + `globals.css` `.tf-kb-*` keyframes (L380–470) | CSS loop mirroring amplitude/easing picks only | Settings-level illustration, explicitly labeled a mirror of `motion.ts` semantics |

The S2 user camera keys are the strongest parity seam: `studio-doc.ts` `cameraEase`/`cameraAtKeys` (L271–286) use **the exact curves** the render's zoompan studio branch expresses (`linear`, `pop` = ease-out-quad, `smooth` = easeInOutSine), and both sides clamp scale to 1..2.2 and x/y to 0..1 (`sanitizeCameraKey` L251 vs `shotZoompan` L843–851). The auto-plan preview remains an approximation by design.

### 2.3 The second executor (PAE project pipeline)

`pipeline.ts` `startRender` (called from `POST /api/projects/[id]/render`) → `renderStudioScenes` → `renderSceneSegment` (`studio-compositor.ts` L136–217): one ffmpeg segment per scene; when the scene carries the planner's `CameraPose` rect pair, a 2× supersampled `zoompan` lerp:

- `z = 1/min(1, start.w) → 1/min(1, end.w)`, `x/y = lerp(rect)·iw/ih` with **no `clip()` guard** — safe in practice because ffmpeg's zoompan clamps the window internally (empirically verified in this environment: an out-of-range probe (`z=2, x=0.9·iw, y=0.9·ih`) produced **0.00 % black pixels** and no dead band), but structurally divergent from the engine's explicit pad law.
- Progress `p = on/(d-1)` — **linear**, while the input type declares `easing: "smooth" | "linear"` and the field is never read (`SOURCE_VERIFIED`: the only occurrence of `easing` in the file is the interface at L55).
- No focal anchoring, no pad, no multi-shot, no mode/curve/vary settings vocabulary.

Source inventory for this executor: `src/lib/ibismuh/pipeline.ts` L1106 (stage wiring), L1341 (`camera: s.camera ?? null` into compose), `src/lib/ibismuh/planner-types.ts` L123–129 (the `CameraPose` rect type), `src/lib/ibismuh/planners/index.ts` L249–256 (`kenburnsPose`).

---

## 3. Relevant source files and functions

| File | Symbols (line @ `de44cc3e`) | Role |
| --- | --- | --- |
| `src/lib/ibismuh/motion.ts` | `MotionSettings`, `sanitizeMotion` (75), `MOTION_DEFAULTS` (40), `MOTION_INTENSITY_MIN/MAX` (65–66), `classifyScene` (131), `focalForScene` (206), `focalFromToken` (186), `shotIntensity` (195), `MoveKind` (231), `MotionShot` (251), `planSceneShots` (406), `planSceneMovements` (697), `OUTPUT_SIZES` (738), `progressExpr` (754), `focalAnchorExpr` (764), `panEndpoints` (775), `shotZoompan` (814), `sceneFilterGraph` (964), `movementForKind` (1031), `multiShotSceneGraph` (1157), `shotGraphJoins` (1278) | The engine: settings, classification, focal, planning, graph builders |
| `src/lib/ibismuh/render.ts` | `runKenburns` (1012), plan build (2052–2064), overrides (2121–2138), rig (2156–2174), studio keys (2184–2191) | Production caller; seniority ladder; ffmpeg invocation |
| `src/lib/ibismuh/liveliness.ts` | `selectChannels` (79), `LivelinessChannel` (38) | Per-scene channel precedence |
| `src/lib/ibismuh/shots.ts` | `CAMERA_TO_MOVE` (53), `ShotExecution` (85), `buildSceneShots` (129), `shotPrompt` (215) | M2 Director→engine contract |
| `src/lib/ibismuh/director-plan.ts` | `CAMERA_MOVES` (33), `LEGACY_CAMERA_MOVES` (55), `MOVE_SPEED_FACTOR` | Director v2 vocabulary (13 verbs) |
| `src/lib/ibismuh/character-rig.ts` | `rigPlan` (57), `RIG_HEAD_FOCAL` (38), `BREATH_SEC` (34) | Breath-cycle plan source |
| `src/lib/ibismuh/studio-doc.ts` | `SceneCameraKeys` (245), `sanitizeCamera` (261), `cameraEase` (271), `cameraAtKeys` (279) | S2 two-key camera math (shared by preview + tests) |
| `src/lib/ibismuh/preview-lanes.ts` | `previewSettingsFrom` (60), `cameraAt` (405), `resolveFrame` (498) | Interactive preview projection (approximate camera) |
| `src/components/ibismuh/timeline-studio.tsx` | canvas painting (2101–2239), camera panel (4660+, 5355+) | Preview player + the S2 key editor |
| `src/components/ibismuh/motion-controls.tsx` | `MotionStage` (129), `MotionControlsCard` (172) | Settings picker + CSS preview |
| `src/app/globals.css` | `.tf-kb-*` (380–470) | CSS keyframe mirror |
| `src/lib/ibismuh/studio-compositor.ts` | `ComposeSceneInput` (46), `renderSceneSegment` (136), zoompan (158–183) | PAE executor (second Ken Burns implementation) |
| `src/lib/ibismuh/pipeline.ts` | compose wiring (1330–1350), stage `scene-render` (1085–1109) | PAE caller |
| `src/lib/ibismuh/slides.ts` | `slideMotionPlan` (968), `zoompanForShot` use (1024, 1030) | Shared engine reuse (`d=frames` single-still shape) |
| `src/lib/ibismuh/planners/index.ts` | `kenburnsPose` (249), `sceneShell` (236) | Planner-time declared poses (PAE-only consumers) |
| `src/lib/ibismuh/qc-gates.ts` | `evaluateClassicFocalGate` (221), `CLASSIC_BEAT_LIMITS` (191) | Focal-declaration hardening gate |
| `src/lib/ibismuh/qc.ts` | freezedetect (244, 629), static-run scan (769–817), cut alignment (874–926) | Render QC lenses that judge camera output |

Shared-camera utilities in other lanes (not the Ken Burns engine, listed for boundary clarity): `whiteboard/timing.ts cameraAt` (823), `scene3d.ts cameraAt` (537), `anim/camera.ts cameraAt` (122), `graphics/camera.ts cameraAt` (41). Each lane owns its camera; only slides + character fallback + the PAE compositor family consume `motion.ts` math.

---

## 4. Camera mathematics assessment

Legend: **IV** = implemented and verified, **IU** = implemented but unverified at render level, **P** = partially implemented, **M** = missing, **NA** = not applicable. "Verified" always means a named test or render in §7; type definitions alone never count.

| # | Capability | Verdict | Evidence |
| --- | --- | --- | --- |
| 4.1 | Normalized camera coordinates | **IV** | `Focal` is 0..1 (`motion.ts` L145–148); `panEndpoints` L775–809 computes in work-raster pixels from normalized focal; `SceneCameraKeys` x/y/scale normalized + clamped (`studio-doc.ts` L251–259). Tests: `test-unit.mts` L2858 (panEndpoints), S48 seams test |
| 4.2 | Multiple camera keyframes | **P** | Exactly two keys are supported and only via the S2 studio camera (`SceneCameraKeys.from/to`, `studioCameraPlan` motion.ts L302–321). Auto plans emit 2-point shots only; a scene may hold up to `MAX_SHOTS = 12` (L336) sequential shots — a shot *list*, not a keyframe path. No N-point path per shot exists |
| 4.3 | Smooth interpolation | **IV** | `progressExpr` smooth = `0.5-0.5*cos(PI*on/last)` (L754–756); multi-shot graphs per-shot eased; per-shot frame allocation exact (`fitFrames` L1109). Rendered: bench:classic PSNR law + C-probe continuous motion |
| 4.4 | Ease-in / ease-out | **IV** | Same cosine ease (easeInOutSine); `pop` (ease-out-quad) for S2 keys (L841); linear available. `cameraEase` (studio-doc.ts L271–276) mirrors exactly. Tests: C2-ext suite, preview-clock tests, bench render |
| 4.5 | Logarithmic zoom interpolation | **M** | `z = z0 + (z1-z0)·p` — zoom is interpolated **linearly in scale**, so perceived FOV change accelerates toward the tight end. No log-space interpolation anywhere (`SOURCE_VERIFIED` full read of `shotZoompan`) |
| 4.6 | Safe crop boundary calculations | **IV** | `focalAnchorExpr` = `clip(dim*f - dim/(2*zoom), 0, dim - dim/zoom)` (L764–767); `panEndpoints` lo/hi with an 8 % pad (L788–790) + two anti-dead-pan fallbacks (L802–807). Tests: panEndpoints dead-pan test; probe §7.3 clamp legality PASS |
| 4.7 | Image-resolution-aware zoom limits | **M** | `OUTPUT_SIZES` cover-fits any source to a fixed 2× work raster (3840×2160 / 2160×3840 / 2160×2160); zoom ceiling is content-agnostic (`AMP_CAP` 0.26, `ZOOM_CEIL` 1.24, S2 clamp 2.2). A 640×360 source is up-scaled ~3× at z=1 and ~3.7× at z=1.24 with no guard or warning (`SOURCE_VERIFIED`; perceptual cost measured only coarsely — see baseline D) |
| 4.8 | Subject-aware framing (pixel analysis) | **M** | `focalForScene` is lexical: LLM focal token → prompt keyword regexes → center, faces nudged high (L206–227). No decoder, saliency, face or segmentation input anywhere in the engine (`SOURCE_VERIFIED`) |
| 4.9 | Aspect-ratio-aware positioning | **IV** | Vertical swaps lateral pans for tilts with more travel (`motion.ts` L595–597, 645–646, 660–672); `OUTPUT_SIZES` covers 16:9 / 9:16 / 1:1; smoke-render-aspect.sh pins 1:1. Tests: S15/S2 suites, bench:classic (16:9), probe (cover-fit retention on 4:5 source) |
| 4.10 | Prevention of empty image regions | **IV** | zoom ≥ 1.0 everywhere (settings clamp `intensity ≥ 0`; pan base `1+max(intensity,14)/100`; S2 scale clamp min 1), cover+crop chain, and the §4.6 clamps. Empirical: probe A subject retention, ffmpeg window-clamp experiment (0.00 % black) |
| 4.11 | Motion continuity across scene boundaries | **P** | Direction queues vary cross-scene (`VaryState` L374–378, consumed in `planSceneMovements` L703); intra-scene zoom *continues* across cuts until `ZOOM_CEIL` then resets wide (L544–560). No positional/velocity hand-off across scenes — every scene re-anchors at z=1 (or band start); the cut/blend overlay (`transitions.ts`) is the seam. Zoom-reset can read as a re-frame jump (`SOURCE_VERIFIED` by code; aesthetic verdict deferred to human review) |
| 4.12 | Focal-locked framing during moves | **IV** | `focalAnchorExpr` keeps the focal inside the window at every zoom (math + clamp); the 8 % pad bounds sweep so edge subjects keep a margin. Probe A: subject centroid inside frame at start/mid/end (`RENDER_VERIFIED`) |
| 4.13 | Declared easing honored on all executors | **P** | Main engine: yes (`SOURCE_VERIFIED` + rendered). PAE compositor: **no** — `easing` declared but never read; progress always linear (`SOURCE_VERIFIED`, §2.3) |
| 4.14 | Frame-exact shot clock | **IV** | `fitFrames` largest-remainder allocation, Σframes − Σfades = round(dur·fps) invariant (L1308–1355); `shotGraphJoins` books the same boundaries for QC. Tests: M2 render contract (real ffmpeg), S50 fade budget (real ffmpeg) |

---

## 5. Cinematic behaviour assessment

### 5.1 The ten target behaviours

| # | Behaviour | Verdict | Mechanism |
| --- | --- | --- | --- |
| 1 | Slow push-in | **Yes** | `zoom-in` mandatory for emotional/suspense/text kinds; amp = intensity/100 × kind scale, floor 0.10, cap 0.26 |
| 2 | Controlled horizontal pan | **Yes** | `pan-left/right` with `panEndpoints` pad + anti-dead-pan fallbacks; travel 0.45–0.6 of legal window |
| 3 | Controlled vertical pan | **Yes** | `tilt-up/down`; mandatory on 9:16 lateral requests (vertical swap law) |
| 4 | Pull-out | **Yes** | `zoom-out` mandatory for establishing kind; cross-shot creep-out until floor 1.0 |
| 5 | Diagonal drift | **Yes** | `diag-tl/diag-br` in the ROTATION pool + faint zoom (≤ 0.08); `drift-crawl` linear-clock ambient verb |
| 6 | Near-static movement | **Yes** | `hold` + S55 ambient drift z 1.00→1.03 for declared statics; the stillness contract (`off`/intensity 0) is a TRUE hold |
| 7 | Multi-keyframe camera paths | **Partially** | Two-key only, per scene, S2 studio camera; no N-key path |
| 8 | Narration-aware movement | **Partially** | `durationsSec` (measured narration) sizes shot pools (`SHOT_SEC` pacing); rig breath follows pacing hints; **no emphasis-aware push-in** — narration words are not read by the planner |
| 9 | Subject-aware framing | **No (pixel level)** | Lexical focal only (§4.8); no detector input |
| 10 | Intentional shot-to-shot variation | **Mostly** | `VaryState` queues + ROTATION no-repeat pool + wide↔tight re-frame banding (`bandZoom`, `startFor`); punch reserved for rehooks; text scenes pinned near-still |

### 5.2 How moves are selected (and where it is not intelligent)

Selection is **rule-driven, not random**: `classifyScene` (regex tables `RE_TEXTY`, `RE_MAPDOC`, `RE_FACE`, `RE_ACTION`, `RE_SUSPENSE`, `RE_LANDSCAPE`; tone/niche context; `hostInScene`) → mandatory move per kind (`emotional/suspense→zoom-in`, `establishing→zoom-out`, `text→zoom-in @0.25 amp`, `detail→lead pan`); `standard` follows the storyboard LLM's declared camera (`cameraToMove`). Cross-scene variation is a deterministic queue, not noise: `vary.pan/tilt/zoom` flip after each consumption.

Confirmed brittleness (`SOURCE_VERIFIED` + probe):

- **Morphology misses.** The kind regexes match exact stems: `RE_MAPDOC` contains `inscription`, which does **not** match "inscriptions" (trailing `s` breaks `\b`); probe scenario C ("…inscriptions and architectural detail…") therefore classified `standard` (2-shot zoom+pan) instead of `detail` (lead pan). Same class of miss applies to `faces→face`, `documents→document`. The classifier has no lemmatization.
- **Priority is fixed** (text > maps > faces > action > suspense > landscape): a scene that is both a landscape and emotional always becomes emotional — intentional, but never contestable by evidence.
- **No feedback loop.** Nothing reads rendered output back into planning; the QC battery judges but cannot steer the next plan.

### 5.3 Observed pattern risks (each requires human visual review before being called a defect)

1. **Zoom-reset re-frame.** Intra-scene creep continues to `ZOOM_CEIL` 1.24 then restarts at 1.0 (L545–548) — an ~19 % FOV jump that the code treats as a "documentary re-frame"; without a blend it is a hard jump-cut.
2. **Punch hand-off.** `punch` ends at ~1.10–1.16 and the next pool shot opens wide (band start 1 or 1.16–1.3) — by design a visible re-frame; on low-detail art it can read as a stutter.
3. **Amplitude floor vs stillness.** The visible-motion floor (`amp ≥ 0.10` for intensity ≥ 1) overrides subtlety: intensity 1 yields a mandatory 10 % zoom — per the freezedetect contract this is deliberate (S55 lineage), but it means "1 %" is not honored as written.
4. **Detail-kind pans at fixed base zoom** `1.14` (intensity 12) regardless of source resolution (probe D).
5. **Single-image multi-shot on sparse art.** `sceneFilterGraph` splits ONE image into up to 12 trims; on gradients/flat art consecutive shots can be near-indistinguishable (probe C measured hfEnergy 0.76→0.99 — motion present, but the fixture cannot judge aesthetics).

### 5.4 What is deliberately NOT cinematic (documented honesty)

- The i2v lane, not Ken Burns, owns subject motion (`liveliness.ts` L162–273 doctrine: "subject-real motion … the thing Ken Burns mathematically cannot produce").
- Legacy Director verbs (`dolly-in`, `handheld`, `crane-up`, `drone`) are frozen approximations on the KB path (`shots.ts` L69–81) — direction kept, mechanics approximated, never silently upgraded.
- The rig deliberately under-moves (`RIG_AMP_MAX` 3 %) to protect identity anchors.

---

## 6. Preview/export parity findings

1. **Render previews are the export path** — `preview.mp4` and per-scene previews run the same `renderVideo` segment machinery with identical motion planning, interpolation, and crop math (`video-jobs.ts` L625–673; S114 "render ONE scene through the same segment machinery"). No divergence is possible by construction beyond scene scope and QC scope (preview QC is scoped and never downgrades a final report, S45). `SOURCE_VERIFIED`.
2. **Interactive canvas player is an acknowledged approximation** — fixed 4-move cycle; per-move amplitude constants differ from the engine (pan base `1 + amp/2` vs `PAN_BASE_ZOOM`; span `amp/4` vs 45–60 % legal-window travel); no focal anchor, no multi-shot, no kind classification. The workspace labels it ("approximate camera … render stays the source of truth"). `SOURCE_VERIFIED`.
3. **Picker CSS preview is a semantic mirror** — amplitude (`--kb-zoom`), easing (`cubic-bezier(0.45,0,0.25,1)` ≈ easeInOutSine but not identical), and vary semantics; no focal, no shots. `SOURCE_VERIFIED`.
4. **S2 camera keys are near-exact in preview** — `cameraAtKeys`/`cameraEase` implement the same math the zoompan studio branch encodes; the render additionally clamps every intermediate window (`clip(...)`), the preview clamps cx/cy endpoints. Residual delta: the preview does not simulate the render's window-clamp on intermediate positions when keys request an out-of-range sweep. `SOURCE_VERIFIED` (math identity); `NOT_VERIFIED` (pixel-level A/B).
5. **A pixel-level frame A/B between canvas player and export has never been committed** — no harness captures the same scene/timestamp from both surfaces. `NOT_VERIFIED` (proposed as K5 acceptance work, roadmap §6).

---

## 7. Test and render evidence (executed in this audit)

Environment: Ubuntu sandbox, node v24.23.0 (meets `engines.node >=24.0.0`), npm 11.21.3, ffmpeg 7.1.5-0+deb13u1, bun 1.3.14. Commands run from the repo root at the audited HEAD.

### 7.1 Unit suite

- Command: `node --import tsx scripts/test-unit.mts`
- Result: **1150 passed, 0 failed** (`TEST_VERIFIED`)
- Camera-relevant suites confirmed green (selection): S93 rig breath plan; `panEndpoints` dead-pan; M2 `CAMERA_TO_MOVE` completeness + `buildSceneShots` planned/legacy/extras-budget + `movementForKind`; M2 render contract (2-shot plan → exact duration + distinct segments, **real ffmpeg**); S48 v2-verbatim vocabulary + per-shot focal/speed; S50 fade joins with exact frame budget (**real ffmpeg**); S55 ambient-drift static freezedetect-clean on a real render while a TRUE hold still flags (**real ffmpeg**); C2-ext verbs (shake integer-cycle edge pinning, push-follow composition, drift-crawl linear clock, shot joins kind-agnostic); preview clock (`cameraAt` exact interpolation, clamped ends, vary cycle, previewSettingsFrom clamps).

### 7.2 Classic-lane benchmark (the existing Ken Burns benchmark)

- Command: `node --import tsx scripts/benchmark-classic.mts`
- Result: **7 passed, 0 failed** (`RENDER_VERIFIED`)
  - container: 1920×1080 h264 @ 30.071 ffprobe-declared, delivered 8.94 s vs plan 8.90 s (tolerance 0.25 s)
  - narration audio present; scene midpoints decode non-black (luma 47.4 / 40.5)
  - the hard cut measured real content change (mean |Δ| 6.90 across the boundary)
  - two consecutive runs: ffprobe-identical metadata; **cross-run PSNR = inf** (floor 30 dB)
- Artifacts: `scripts/golden/classic/classic-golden.mp4` (+ thumbs, `golden-metadata.json`, receipt) — **tracked in git**; the fresh run reproduced the committed baseline with a clean `git status` afterwards.

### 7.3 K0 isolated probe (scratch, not committed)

Script: `/home/z/my-project/scripts/k0-kenburns-probe.mts` (sandbox path; reproduction listing in the baseline doc). It drives the real exports (`sanitizeMotion`, `planSceneMovements`, `sceneFilterGraph`, `panEndpoints`) with deterministic lavfi fixtures and the exact `runKenburns` invocation shape. Results — **all checks passed** (`RENDER_VERIFIED`):

- **A portrait (4:5 source, subject box centred at source (0.32, 0.35), focal token `upper-left`)**: plan `emotional → Slow zoom in`, z 1→1.12; bright-region centroid at t=0/2.5/4.9 s = (0.320, 0.171) → (0.339, 0.181) → (0.358, 0.192) in output space; subject inside frame throughout. (y is output-space after the 4:5→16:9 cover crop.)
- **B landscape**: classified `establishing` → `Slow zoom out` z 1.12→1; mid-frame luma 88.1 (non-black).
- **C architecture**: classified `standard` (regex morphology miss on "inscriptions") → 2 shots (`zoom-in` 3.6 s, `pan-right` @ z 1.3, travel 0.5); sampled hfEnergy 0.76–0.99 (continuous motion).
- **D archival (640×360)**: classified `detail` ("photograph") → pan @ z 1.14; hf energy flat 0.43 start→end at this shallow zoom. Deep-zoom softness was **not** exercised (detail pans sit at base zoom) — the resolution-aware-limit risk remains `SOURCE_VERIFIED` only.
- **E narration-led 3-scene sequence** (one `planSceneMovements` call, 3 s each): openings `zoom-in` → `zoom-out` → `pan-right` (vary queue working); joined duration exactly 9.000 s.
- **panEndpoints spot-checks** (4 cases incl. travel=0 non-sweep axis): all windows legal.

### 7.4 ffmpeg window-clamp experiment

Out-of-range zoompan window (`z=2, x=0.9·iw, y=0.9·ih`, 30 frames, 640×360→640×360): decoded final frame = **0.00 % black pixels**, bottom-right band mean luma 78.4 → ffmpeg clamps the window internally; the PAE executor's unclamped lerp does not produce dead edges in practice (`RENDER_VERIFIED`, single fixture).

### 7.5 Not executed / not available

- Provider-backed image/scene fixtures (real photographs, archival scans) — no provider credentials in this environment; fixtures are synthetic. Human visual assessment of aesthetics: `NOT_VERIFIED` (needs the K5 kit).
- Browser-level verification of the canvas player against a render (Playwright) — `NOT_VERIFIED` in this audit.
- CI re-run: the audited HEAD's CI (run on the M0 merge commit) is recorded green in M0's reconciliation report; not re-triggered here (read-only milestone).

---

## 8. Confirmed limitations

| # | Limitation | Class | Evidence |
| --- | --- | --- | --- |
| L1 | PAE executor ignores declared `easing`; always linear; no focal pad law | Confirmed divergence | `SOURCE_VERIFIED` (§2.3) + clamp experiment |
| L2 | No pixel-based focal detection / subject protection | Missing capability | `SOURCE_VERIFIED` (lexical focal chain only) |
| L3 | No resolution-aware zoom limit | Missing capability | `SOURCE_VERIFIED` (§4.7); perceptual magnitude unmeasured |
| L4 | No logarithmic zoom interpolation | Missing capability | `SOURCE_VERIFIED` (linear-in-scale lerp) |
| L5 | Two-key ceiling: no N-keyframe paths per shot | Partial | `SOURCE_VERIFIED` (S2 + 2-point shots) |
| L6 | No cross-scene positional/velocity continuity; zoom-reset jump | Partial | `SOURCE_VERIFIED`; aesthetic severity needs `HUMAN_REVIEWED` |
| L7 | Lexical classifier morphology misses ("inscriptions" → standard) | Confirmed behavior | `RENDER_VERIFIED` (probe C plan) |
| L8 | Interactive preview camera ≠ engine camera (by design, documented) | Accepted divergence | `SOURCE_VERIFIED` |
| L9 | No pixel-level preview↔export A/B harness | Missing evidence tooling | `NOT_VERIFIED` |
| L10 | Amplitude floor (0.10) overrides tiny intensities | Documented law, user-facing subtlety | `SOURCE_VERIFIED` (S55 lineage) |
| L11 | Benchmark golden uses synthetic gradients — proves determinism/structure, not aesthetics | Evidence gap | `RENDER_VERIFIED` (this audit) |
| L12 | "1 % intensity" is not literally 1 % (floor) | Documentation nit | `SOURCE_VERIFIED` |

---

## 9. Verdict

`READY_FOR_K1` — conditional on the roadmap's gates (see `ken-burns-improvement-roadmap.md`): start with the executor-unification and zoom-limit items where the engine's existing clamp/test infrastructure absorbs the risk; gate subject-aware framing (K2) on a detector seam design review before any code.
