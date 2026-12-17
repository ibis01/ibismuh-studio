# WB-SPRINT-01B-R — the defect receipt and per-finding remediation map

**Repository:** `ibis01/ibismuh-studio` · **Branch:** `integration/wb-complete-engine` · **PR:** #128
**Audited baseline:** `469762808768662b7855daaa7f509b9c39d5d32f` · **Corrective head:** this branch's final push (see the delivery report)
**Role:** Agent 1 — Principal Whiteboard Engine Implementation Engineer

## WP0 — the baseline and the preserved defective artifact

- The remote branch head was fetched and verified at correction start: the audited baseline `4697628` plus exactly two transport-infrastructure commits (`d522f2ed` the contents-API probe + `ceab8bfa` its removal — no engine changes); the working tree was clean.
- PR #128 inspected (open); the branch's S87 whiteboard PSNR gate was green on the baseline run.
- The committed S165 golden at the remote head: `scripts/golden/s165/whiteboard-golden.mp4` = **`eb84b44b2d0fd2396df584d0f975b172f9471017c0b80e4ba4e610216f7aeb3b`** — confirmed against the audit's value.
- The DEFECTIVE benchmark-B artifact, preserved here before replacement (its git history is intact):
  - `docs/demos/wbsprint01b-solar-benchmark/final.mp4` — sha256 **`d8a45e036023d7e657a67dff7b5b4cf2c8baf1264560f39564b61e39fc44fce7`** (4,750,256 bytes)
  - `scene-1.mp4` `ebdfed9eea9ccc7e7ce080943ea2658fde87c93078b1dfedc0872e9e123c0017` · `scene-2.mp4` `f9dbea78ef812c14e2c51b22d509579f791601703ad5bd5bee9c2ee0104ebdf8` · `scene-3.mp4` `9f2e7eb740496a9a5c681b3faa7c716c5915d803bc7ad8bcc1b4a57481186d2c`
  - Its receipt rode production hash `84e293705c1e01ca9b6fa5c01be1f802fd901020cee5d7599a127bf88fad384f` (1,524 frames) and published `requiredMs: null / availableMs: null` in `finalFeasibility` — the symptom of WB-A02.
- **Independent confirmation of the audit's central claim:** the committed MP4's frames were decoded and measured — mean luma **254.51/255** (min 254.41, max 254.57 over 400 sampled frames): an effectively empty board, no ink AND no hand, riding a green receipt. The artifact's SHA matched its receipt, so the failure was a rendering integration and quality-control failure — exactly as audited.

## The per-finding remediation map (WB-A01 … WB-A10)

### WB-A01 — the missing upload transport (the root defect)
**Finding:** the benchmark built its upload library for planning and omitted `uploadedAssets` from the `renderWhiteboard` invocation (`render.ts` loads `opts.uploadedAssets ?? []`); the compose seam (`wb-page.ts` composeScene) silently skips every placement whose asset does not resolve. Result: the empty board.
**Remediation:** (1) the benchmark supplies the validated upload collection; (2) **the production preflight** (`render.ts`, `whiteboardUnresolvedRequiredPlacements` + the refusal): any scene CARRYING placements that cannot resolve refuses the render BEFORE any launch, naming the missing ids; a zero-placement scene stays legal (the intentional intro/transition beat); the scan rides after the S65 resource wall (that pin's refusal order preserved — verified by the full suite); (3) **the transport battery** (`scripts/test-whiteboard-upload-transport.mts`, registered `test:whiteboard-upload-transport`): positive/negative pins over resolved, missing, invalid (warn-and-exclude) and duplicate uploads; the pre-launch refusal on the EXACT b014372 call shape; one tiny REAL render whose resolved upload must produce real draw events. **8/8 green** (the resolved upload produces 37 real draw strokes). Rides the branch as commit `da1de394`.

### WB-A02 — feasibility evidence not bound to the executed path
**Finding:** the receipt re-derived feasibility off-path (anchors `undefined`, guide-less geometry) and read properties that do not exist on `ScheduleFeasibilityReport` (`requiredMs`/`availableMs` — the real names are `requiredDrawingTimeMs`/`availableDrawingTimeMs`), shipping nulls against a real execution; the capability aggregate could publish prose contradicting its own counts.
**Remediation:** (1) `WhiteboardRenderResult.capacityFeasibilityByScene` (additive): per scene — the ACTUAL draw-event count, the FULL typed §6 report over the SAME events the frames rode, and the honest scheduler execution count; (2) the benchmark publishes planned/delivered/executed clocks as three honest columns; (3) `aggregateWhiteboardCapabilityEvidence` counts DISTINCT reasons — agreeing rows stay byte-identical, disagreeing rows fold into a deterministic counted summary (`n× reason`). Rides the branch inside the engine patch (commit `b5e51e1d`'s `WB-SPRINT-01B-R-engine.patch`).

### WB-A03 — the hand-occlusion measurement methodology
**Finding:** the v1 harness divided the occluded completed ink by the TOTAL finished artwork's ink — early probes graded against artwork that does not exist yet, materially understating occlusion.
**Remediation:** the corrected harness measures FOUR separate metrics (M1 completed-area occlusion — the required metric; M2 the v1 denominator for continuity; M3 active-stroke occlusion; M4 footprint) over 6 fixtures × 7 scales × 8 probes = 336 probes (see `HAND-SCALE-EVIDENCE-V2.md` for the full tables). Headline: the v1 denominator understated the solar fixture **6×** (M2 8.4% vs M1 53.3% at 1.5); M4 passes everywhere (max 7.3%); the M1 ≤ 10% objective fails on 5/6 fixtures at every scale ≥ 1.0 and the solar fixture is scale-insensitive (M3 = 100% at every scale) — measured evidence that a static scale cannot satisfy the objective there. The 1.5 default STANDS; context-aware management is NOT introduced (no rendered A/B proof exists).

### WB-A04 — no visual acceptance gates
**Finding:** nothing measured DELIVERED PIXELS against the receipt; an empty board shipped green.
**Remediation:** `scripts/test-whiteboard-visual-gates.mts` (registered `test:whiteboard-visual-gates`) — G1 (a placed scene with zero executed draw events is the defect class itself), G2 (meaningful-artwork floor), G3 (final-artwork survival), G4a/G4b (progressive delivery: the genuineness receipt + the pixel outlier), G5 (receipt correspondence: growth + persistence), the intentional empty-beat allowance, the b014372 call shape as the negative fixture, and the blank-detector self-check. **4/4 pins, 7 verdicts green.** The benchmark refuses to publish unless the delivered MP4 passes these gates. Rides the branch as commit `1abcdd1c`.

### WB-A05 — benchmark B invalid
**Finding:** the committed solar artifact was an empty board riding a green receipt.
**Remediation:** regenerated through the ONE production pipeline — six scenes covering the required content beats (energy budget → panel structure → photovoltaic principle → collection + inverter → meter/home/grid → summary), original validator-checked assets, readable labels, the photographic hand at 1.5, content-directed camera, presentation holds. Delivered: **1920×1080 @ 24fps, 2132 frames, 88.98 s** (inside 60–90 s), 123 real strokes, every scene `verdict=feasible` with zero typed conflicts, 31/31 visual-gate verdicts. Validated twice across sandbox sessions with identical video-stream bytes.

### WB-A06 — audio and pacing unmeasured
**Finding:** no loudness/peak/silence/sync/duration measurements were published.
**Remediation:** the delivered MP4 is measured with ffmpeg — integrated loudness **−16 LUFS** (target −16), true peak **−3.9 dBTP** (ceiling −1.0), LRA 6.7, speech 47.21 s, six sustained silences (the narrated-only drawing tails — no music bed), audio/video duration delta 0.145 s. **The measurement found a real defect:** the narrated-only assembly kept a concat stream-copy, so the delivered file rode only per-slot normalization and the AAC encodes pushed the true peak to −0.3 dBTP — above the ceiling. Repaired in `src/lib/ibismuh/audiomix.ts` (inside the engine patch): a narrated-only render now extracts, MEASURES, and rides the same linear-loudnorm + limiter tail the bed path uses (video stream-copied). Full unit suite 1150/0 re-verified on the changed seam.

### WB-A07 — the checksum-generation procedure
**Finding:** the b014372 sums file listed its own hash, the reproduction doc shipped outside the sums, and cross-machine byte identity was claimed without reproduction.
**Remediation:** checksums generated LAST over a CLEAN output directory, self-excluded, repository-relative, verified from the repository root inside the run (20 artifacts OK). The reproduction doc records the toolchain. **Reproduction tested from a fresh checkout** (clone → npm ci → full re-render): end-to-end PASS (same clocks, same 123 strokes, all gates); the byte comparison is published honestly — the VIDEO stream is byte-identical (stream MD5 `6d2352f0…` across runs AND sandbox sessions), the narration synth is duration-identical but PCM-divergent across runs, so **cross-run byte identity is not claimed**.

### WB-A08 — CI regression coverage
**Finding:** no focused remote CI surface for the whiteboard acceptance batteries.
**Remediation:** the dedicated `wb-acceptance` CI job (in the engine patch's ci.yml block) covers: zs-canonical + wb02a, wb03a, wb03b, wb03bs-capacity + wb03bs-production-receipt, upload-transport, visual-gates, anchors-parity. `check-ci-registration` remains green (the EIGHT graduated suites' exclusion rows PRUNED per the checker's own drift law, the widening recorded at the table header + in the job comment). S87 Part D runs WITHOUT golden rewrites: **46/46 ALL GREEN** (no `--write-golden` used anywhere; `golden-metadata.json` untouched).

### WB-A09 — the production integration seam
**Finding:** how the WB-03B-S capacity scheduler enters the user-facing pipeline was undetermined.
**Remediation:** `docs/wb-sprint-01b/PRODUCTION-INTEGRATION-REVIEW.md` — the professional tier is a creation decision (`whiteboard-planner.ts` stamps `whiteboard-premium-v1` on explicit productionIntent; `storyboard.ts:1309` enforces the pairing); the scheduler executes only under `capacityAwareScheduling: true`, carried by exactly one registry tier no production call site assigns — reachable, not default. DECISION: premium-v1 stays byte-unchanged; wb03bs-capacity-v1 stays opt-in; no saved project changes behavior; the five-step owner-gated promotion path is recorded. **No experimental tier was promoted.**

### WB-A10 — evidence integrity and honesty of the delivery itself
**Remediation:** every number measured on committed bytes or re-runnable batteries; the gates battery refuses publication; the aggregate fold refuses contradictory prose; the fresh-checkout reproduction was actually run with its byte divergence published; the transport split is documented (text rides the branch via the contents API; large binaries ride the session download channel bound by the SHA-256 chain in `receipt.json` + `SHA256SUMS.txt`).

## Residual limitations (honest)

1. **Cross-run audio byte identity is NOT claimed** — espeak-ng is duration-identical but PCM-divergent across runs; the video stream IS byte-deterministic (MD5 `6d2352f0…` stable across sessions).
2. **The M1 ≤ 10% occlusion objective remains unmet on 5/6 fixtures at every static scale** — context-aware management requires the owner-authorized rendered A/B. The 1.5 default stands.
3. **The corrected solar illustrations are benchmark-grade** — meaningful and technically reviewed, but WB-03C fill/shading guides and WB-04 stroke-written text remain open; no VideoScribe/Doodly parity claim is made.
4. **The narration-alignment expectation math** computes onsets assuming slot-internal speech offsets while delivery rides each scene's concat start — both published; the expectation model's repair is F-7 territory, deliberately NOT made here.
5. **Binary evidence transport** — text rides the branch; large binaries (MP4s, WAVs, contact sheets, the full hand-scale receipt JSON) ride the session download channel bound by the SHA-256 chain. The two benchmark SOURCE scripts (solar benchmark, hand harness) also ride the download channel when the contents-API session budget could not carry them; both were locally validated twice with identical results.
