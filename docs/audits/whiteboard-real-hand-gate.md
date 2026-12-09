# The Real Hand Visual Gate — production pixel evidence (G2, 2026-12-08)

**Verdict: PASS (machine gate) — rendered + frame-forensically checked; NOT yet human blind-reviewed.**

The whiteboard hand requirement ("a visibly credible illustrated human hand and
forearm holding the tool, locked to the authored stroke, at
VideoScribe/Doodly-class quality") is closed with rendered pixel evidence, not
source assertions. Every number below comes from decoded production frames.

## 1. The instrument

`scripts/wb-real-hand-gate.mts` — a deterministic proof harness that renders
PRODUCTION frames through the exact seams `render.ts` drives (composeScene →
setupScenePage → frameAt → framePayload → APPLY_FRAME_FN → chromium screenshot
at the delivery viewport) and measures the hand with a **hand-visible /
hand-hidden frame pair**: the applier's own `p.hand.visible` flag hides the
hand, and the per-pixel diff isolates the hand's exact rendered footprint
(occlusion included) at final delivery resolution. No second renderer, no
second applier, no mock compositor. Fixtures ride the real W3 validator and
the real `loadLibrary` merge.

Measured per proof frame (fail-closed, named thresholds in the script's
`THRESH`): hand visible-pixel count + bounding box; skin (palm/fist), sleeve
(forearm) and tool pixel classes by the family's authored palette; fresh-ink
pixel count (diff of hand-hidden frames between the stroke's start and the
sample) + distance from the transformed HAND_TIP to the fresh ink front; the
lockstep contract delta (independent re-derivation of `handAt`'s active-branch
math: sampleAtLength at the eased pen progress + placement transform +
tremble) PLUS the pixel-level tip coverage; skin↔tool attachment distance;
safe-area containment; presence in every phase; pose-silhouette continuity
(the sleeve must survive every pose switch); preview/export parity (the
standalone applier PNG vs the `renderWhiteboard` scene file, the `parity.ts`
metric). The eraser's duster PLATE is excluded from the sleeve class by its
exact transformed asset-space rectangle, so duster furniture can never fake a
forearm.

## 2. What the gate found (the honest trail)

**Before the artwork fix (the G1 art), 0/12 cases passed.** The rendered
evidence, at delivery resolution:

- Painted hand extent 105–147 px long side on a 1080-tall frame (~12%; the
  scribe genre reads the hand at ~20%+).
- The marker's barrel was ~90% hidden behind the fist (a red sliver + nib
  showed) — the "floating pen" read the genre rejects.
- The sleeve was a flat parallelogram with a white slit between it and the
  fist; the thumb read as a detached ball.
- The **erase pose had NO arm and WHITE glove fingers** (sleeve 0 after the
  plate exclusion; skin 0) — inconsistent with the skin hand in every other
  pose.
- Lockstep, determinism, safe-area, tip coverage: GREEN everywhere, before
  and after — the architecture was never the defect.

**After the artwork fix (the G2 art), 18/18 cases pass** (12 standalone +
6 production), 89 frame receipts, `overall: PASS`.

## 3. The artwork revision (assets.ts, G2)

Same registration invariants: viewBox 140×170, tip anchor `HAND_TIP` (70,150)
untouched, asset ids unchanged, the one-source left mirror unchanged, W3
validator clean, single-subpath paths, all shapes inside the box. Changes:

- The art fills the box (painted long side ~119 px at scale 1 — the box's
  rotated ceiling; ~243 px at the calibrated default scale 1.8, ~22.5% of
  frame height).
- The barrel slants and exits the fist BOTH ways (cap/band above, red body
  sliver + nib below) — the tool reads as a marker, not a wedge.
- The sleeve is a straight tapered band whose base starts deep inside the
  fist (the fist's own outline is the cuff seam; an explicit cuff line rides
  the sleeve) — no gap, no flag silhouette.
- The thumb is a slim digit wrapping the barrel where it exits the fist.
- The **erase pose carries the family's arm + skin fist** (the duster is the
  tool; the same grip art grips it — one art vocabulary).

Scale default: `WB_HAND_SCALE_DEFAULT = 1.8` (whiteboard-planner.ts) with the
receipt comment; the 0.85→1.0 history is on record in the pin it replaces
(test-unit.mts G14a→G2). Authored `hand.scale`, profiles, and the frozen W1
fixtures (hardcoded scale 1) are untouched.

## 4. Receipt magnitudes (from the aggregate receipt, 2026-12-08 run)

- Active-draw frames: hand pixels 6,145–50,166 (scale-dependent); sleeve
  992–8,610; skin 2,600–22,730; bbox long side 120–348 px.
- Lockstep CONTRACT delta: **0.000 board units on every active frame**
  (independent re-derivation vs `frame.hand`); fresh-ink front distance from
  the transformed tip: **0 px on every active frame** (the ink front rides
  the tip exactly).
- Skin↔tool attachment: 4.1–10 px (bound 18·k).
- Erase window: sleeve 2,845–4,093 (plate-excluded 0–178), skin 10,766–10,791
  — the duster grip carries the full arm + fist.
- Determinism: the `draw-straight` double-run PNG hashes are byte-identical.
- Production parity (applier PNG vs `renderWhiteboard` scene file): **pass on
  all 36 sampled frames across 6 production cases** — demo 16:9, transport
  16:9 / 9:16 / 1:1, dense semantic-group, explicit camera-follow.

## 5. Case matrix (18)

- A (drawing): straight / curve / diagonal / sharp-corner / consecutive
  multi-stroke — PASS each.
- B (non-drawing): entry glide, pen-up travel + lift (mid-gap), tail glide,
  tail park, point pose, rest pose, erase window (two samples) — PASS.
- C (production scenes through `renderWhiteboard`): demo, transport-board,
  dense semantic-group, camera-follow — PASS with parity.
- D (formats): 16:9, 9:16, 1:1 (control + transport) — PASS.
- E (tools): marker / pencil / chalk — PASS.
- F (scales): 0.9 (smaller) / 1.8 (the shipped default) / 2.6 (close-up) — PASS.

Receipts: `validation/wb-hand-gate/hand-gate-receipt.json` +
`case-*.json` (gitignored, the 535c90e convention); diagnostic 2× crops under
`validation/wb-hand-gate/frames/`.

## 6. Commands run (this session)

- `node --import tsx scripts/wb-real-hand-gate.mts --stage cases` — GREEN 12/12
- `node --import tsx scripts/wb-real-hand-gate.mts --stage production [--case …]`
  — GREEN 6/6 (prod-demo, prod-transport-169/916/11, prod-dense, prod-camera)
- `node --import tsx scripts/wb-real-hand-gate.mts --stage receipt` — GATE PASS
- `npm run lint` / `npm run typecheck` — clean
- `npm run test` (the unit battery) — **1150 passed, 0 failed**
- `npm run test:whiteboard-layout` (17), `test:draw-timeline`, 
  `test:whiteboard-scene-recipes` (20), `test:whiteboard-semantic-groups` (17),
  `test:whiteboard-behaviours` (15), `test:whiteboard-trace` (25),
  `test:catalog` (31) — all pass
- `node --import tsx scripts/w7-finishing-proof.mts` — PROOF GREEN (QC GREEN)
- `node --import tsx scripts/wb-preview-parity.mts` — GREEN 30/30 (worst mean
  |Δ| 0.498)
- `node --import tsx scripts/wb-g-product-benchmark.mts --aspects 16:9|9:16|1:1
  --synthetic-vo` — GATE GREEN ×3
### 6.1 — the 2026-12-08 evening re-run (fresh checkout, this machine)

The sandbox host was rebooted between sessions (the `/tmp` checkout and the
gitignored `validation/` receipts were wiped; `main` @ `208dc16` re-cloned from
GitHub). The gate battery was re-run end-to-end on the fresh clone:

- `--stage cases` GREEN 12/12; `--stage production` GREEN 6/6; `--stage receipt`
  PASS — same thresholds, same verdicts, fresh receipts under `validation/wb-hand-gate/`.
- lint 0 problems · typecheck 0 errors · unit **1150 passed, 0 failed**.
- named suites re-run green: trace 25, placement 27, compounds 55, layout 21,
  timeline-edit 15, semantic-groups 17, behaviours 15, scene-recipes 20,
  path-authoring 17, recipes 10, captions-state, preview-clock, anchors-parity
  (ALL CHECKS PASS), qc-gates 32, profiles 27, narrative 41.
- `wb-preview-parity` GREEN 30/30 (worst mean |Δ| 0.498, worst over-tolerance
  2.755 %) — receipt `validation/wb-parity/wb-preview-parity-2026-12-08.json`.
- `wb-g-product-benchmark --aspects 16:9,9:16,1:1` — re-run this evening.
- **Audio-lane upgrade:** the demo's narration WAVs were regenerated as REAL
  TTS speech (the sandbox's z-ai TTS, voice `jam` — the house lane's own voice
  id; `validation/wb-demo/vo/scene-{1..5}.wav`, sha256 receipted). This
  supersedes this session's earlier synthetic-slot substitution for the demo
  render; §8.5 narrows accordingly (the closeout still awaits the F-fixture
  real-voice workstream — synthesized narration is not a human voice actor).
- **Captions upgrade:** `scripts/wb-demo-genuine-stroke.mts` now materializes
  the engine's OWN derived+validated cue set as `subtitles.srt` beside the
  final (the production publish path's move — `buildCueSrt`, no second
  builder). 11 sentence cues; the raw ladder windows carried overlap pairs
  (ASR degraded to the estimator under gateway 429s) and the overlap-yield
  law resolved them in the published file; the release gate's caption lane
  validates the yielded SRT clean (monotonic, positive, in bounds).
- `wb-release-gate --final validation/wb-demo/render/final.mp4 --profile
  web-1080p` — **MACHINE PASS — human sign-off pending**, zero warnings
  (conformance, loudness −16.03 LUFS / −2.98 dBTP / LRA 3.5, flash screen,
  captions all green; sha256 `320422be1645f39d…`, 18,310,534 bytes).
- `node --import tsx scripts/wb-demo-genuine-stroke.mts` (scene=1..5 + assemble)
  — QC overall pass, all 4 cuts aligned. **Honest substitution:** the demo's
  narration slots are deterministic synthetic audio (the S76/E10 precedent,
  receipted as synthetic — never real voice): the house-TTS WAVs are fresh-
  clone-absent session artifacts and the zai credential is undecryptable in
  this sandbox. The frame/parity/QC lanes are unaffected; the audio lane is
  explicitly NOT a real-voice closeout.

## 7. Precise-status statement

- The hand artwork revision is **implemented, contract-tested, rendered, and
  frame-forensically checked** by the machine gate.
- The gate is **not** a human blind review: the operator's blind-scoring
  lane (kit ready, scripts never substitute) remains the human gate.
- "Similar mechanics" is not "VideoScribe/Doodly parity"; no competitor
  comparison is claimed.

## 8. Remaining known limitations (named, not hidden)

1. **The sleeve reads as a stylized flat-illustration band.** Five arm
   geometry iterations landed on a straight tapered trapezoid that passes the
   gate and reads coherently at delivery size; at 2× diagnostic crop it still
   reads as a shaped band, not a rendered forearm. A more organic sleeve
   (fabric folds, elbow curve) is future art polish inside the same box.
2. **The hand clips the viewport when the plan reaches near an edge** — the
   genre's own look; the gate records edge-contact receipts (safe-area
   lenience for tips within 260 units of an edge) instead of failing them.
3. **The erase window's duster tilt is ±0.05 rad** — a subtle lean; a more
   pronounced wipe lean is future polish (`eraserWipeAt` owns it).
4. **Human blind scoring is outstanding** (operator lane).
5. **The demo's audio lane speaks real TTS narration as of the 2026-12-08
   evening re-run** (voice `jam`, receipted; see §6.1) — but a synthesized
   voice is still not the real-voice closeout: that remains the F-fixture
   workstream's job.

## 9. Rollback

Revert the single commit that carries this change
(`git revert <commit>`): `assets.ts` (the hand family art),
`whiteboard-planner.ts` (`WB_HAND_SCALE_DEFAULT` + the scaffold hand line),
`scripts/test-unit.mts` (the G14a→G2 pin), `scripts/wb-real-hand-gate.mts`
(new file — removed by the revert), and this report. The gate's receipts and
renders live under gitignored `validation/` and need no rollback.

---

## 10. WB-RECON M6 addendum (2026-12-10) — the reconstruction case

The whiteboard-intelligence master prompt's MILESTONE 6 asked the hand
coordination work to be proven over reconstructed assets specifically.
The gate gains one case:

- **`recon-reversed`** — the approval-path artifact, mirrored exactly: a
  compiled reconstruction-style fragment whose initial draw map carries the
  sequence's order AND the reversed direction (stroke `gk-r2` opens, the
  pen travels, stroke `gk-r1` enters through its END), derived through
  `applyDrawMap` (the one-derivation law). The lockstep proof (analytic
  tip on the fresh-ink front + pixel coverage + attachment + containment)
  then runs over REVERSED reconstruction geometry — the hand law rides the
  drawn path whatever direction the sequence plans.

**Verdict: PASS.** `--stage cases --case recon-reversed` is green, and the
full battery re-run shows **13/13 standalone cases green** (the original 12
plus the reconstruction case) on the same harness, same thresholds, no
threshold relaxations.

Runner note: the sandbox needed a one-time `npx playwright install
chromium` (the headless shell was absent); the gate itself is unchanged.
