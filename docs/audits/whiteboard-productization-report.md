# Whiteboard Productization — the milestone report (2026-12-07)

**Milestone:** turn the whiteboard composition primitives into a
user-reachable, visually verified product workflow. **Baseline:** `e9b7f47`
(Programme V). **Head at this report:** see `git log` — the workstream
commits A→H land in order, every one with the acceptance format in its
message.

---

## 1. What reached the product (the chain, per the plan's §1)

| Chain stage | Status | Evidence |
| --- | --- | --- |
| recipe choice in the Studio → apply | **DONE** | the Scene recipes panel (`scene-recipe-panel.tsx`); the apply transaction route (`scene-recipe/route.ts`); 36 route pins incl. tenant isolation + positive control (`npm run test:scene-recipe-route`) |
| persisted through revision/tenant/validation/invalidation | **DONE** | the route rides parse → validate → rev echo (409) → serialize → `invalidateRenderedArtifacts`; the battery pins rev bumps, meta preservation, artifact staling, no-partial-save refusals |
| inspect/edit groups, behaviours, timing, draw maps without JSON | **DONE** | the behaviour inspector (`behaviour-inspector.tsx`), the draw timeline's authored/derived editing + warnings, the draw-map editor (`draw-map-editor.tsx`), the group/compound rail (pre-existing) |
| a complex infographic from reusable assets + compounds | **DONE (engine + product path; the pixel benchmark at 16:9)** | S-PAK-5's 18 assets + `transport-infrastructure-system` + the `transport-board` recipe; P5 renders it (receipt below) |
| preview ≡ export identity | **DONE (structural, pinned)** | one applier pinned by anchors-parity + whiteboard-trace; the draw-map bytes proven identical over the wire; frame-level pixel receipts recorded as Workstream-G follow-up |
| benchmarks render at three aspects | **DONE (2026-12-08)** | the five-PROJECT suite (WB-G) rendered the FULL matrix — five projects × 16:9 / 9:16 / 1:1, 15/15 renders, 0 gate failures, identical frame counts per project across aspects (the clock is aspect-independent), container QC pass on every render (`validation/wb-g/wb-g-receipt.json`, refreshed under the compose-law lens); the W1 harness's three-aspect green stands beside it |
| benchmark suite with real frames + MP4s + QC + performance + rubric results | **DONE (three-aspect receipts)** | `validation/wb-g/wb-g-receipt.json` (the full matrix) + the W1 baseline JSON; the doc receipts in §3 |
| ≥3 blind human reviewers | **OPERATOR GATE — kit ready** | the codenamed kit + local-only key generated 2026-12-07 (`validation/w1/blind/`); the 12-dimension instrument appended to `docs/audits/w1-blind-rubric.md`; the scoring is the humans' lane, never claimed by a script |
| composite score ≥ 4/5 or documented follow-up | **HONEST — pending humans; measured defects documented** | §4 below — two of the four recorded defects are now RESOLVED with root-cause receipts (§4.2, §4.4); the release gate itself remains the humans' lane |

## 2. Workstream receipts

- **A (baseline):** the missing-assets finding verified STALE at `e9b7f47`
  (both JPGs tracked; typecheck + lint green on the clean clone);
  `docs/audits/whiteboard-productization-baseline.md` + the runbook
  (`docs/runbooks/whiteboard-productization.md`).
- **B (recipes → product):** route + catalogue + picker + 36 pins
  (b01d54d); the typography-floor repair (94b1206) — the budget scanner
  caught the panel's sub-12px utilities, fixed the same day.
- **C (assets + compound + layout):** S-PAK-5 (18 assets, 0 validator
  findings), the reference compound, the transport-board recipe, the
  leaf-pure layout lens (audit + bounded repair), the label seat planner,
  the arrow router, 16 pins + THE C EXIT GATE (transport-board audits
  clean post-repair at all three aspects) (f657f4c).
- **D (Smart Draw editor):** the draw-map editor + 26 route pins over
  real handlers/storage — the derived preview proven byte-identical to
  the render's derivation over the wire; tenant isolation, cover-law
  refusals, corruption degradation, the source law, idempotent reset
  (b2e549f).
- **E (behaviours + timeline):** the behaviour inspector with the
  engine's honest vocabulary (unsupported stages labeled, compile report
  verbatim), the timeline warnings lens (sub-floor, one-hand-overlap,
  emphasis-ink, move-fight) with 7 pins (f281986).
- **F (Voice Director → whiteboard):** the integration fixture —
  Director plan → TTS (real seam; synthetic-slot fallback receipted) →
  anchor ladder → transport-board composition → the PRODUCTION render
  invocation → MEASURED alignment evidence. GATE GREEN with the honest
  documented finding (§4.1) (2763d50).
- **G (benchmarks):** the five-project suite from the REAL system —
  scaffold rule table (now with the transport vocabulary), recipes, the
  compound, the accent, the continuous carry — rendered at 16:9 with QC
  receipts, progressive-drawing shares, layout-lens warnings (this
  report's §3); the W1 harness stays the three-aspect proof of record.
- **H (blind review):** the kit generated; the instrument extended;
  the humans' gate honestly pending.

### The closeout slice (2026-12-08 — the external review's P0/P1 answered)

- **P0 reproducibility (fd23226, 67a7adb):** the check chain repaired
  (the workstream commits had left duplicated batteries and malformed
  operators — `npm run check` was uns runnable from a clean checkout);
  the typecheck gate is SELF-CONTAINED (the next-env.d.ts law runs in
  preflight, not only postinstall); the signing/encryption secrets
  provision UNCONDITIONALLY (a platform-provided DATABASE_URL used to
  skip the .env branch and every secret-bearing battery died at setup —
  reproduced verbatim, then fixed); the three DB-backed batteries that
  could not reach their assertions in the review's checkout now pass
  (36 + 26 + anchors ALL PASS) with no undocumented setup; the
  `--aspects` flag honors BOTH documented forms (the space form crashed
  the full-matrix launch live); THE SMOKE RENDER — one bounded
  production render (scaffold → validate → chromium → ffmpeg, 7 pins)
  wired into CI's E2E job, closing the "unit-only green cannot regress
  frame output silently" hole.
- **P1-1 the declared camera layer (06d38a7):** the camera director now
  frames the DECLARED subject — a cluster whose semanticGroups metadata
  binds a beat (exact plan id, or the recipe layer's whole-word phrase
  label) rides the frame while it is spoken, with the travel completing
  by the beat's stroke onset; the schedule's inference stays the
  fallback and groupless scenes are byte-identical (13 pins + 1150 unit
  green). The transport-board's declared labels now bind by phrase.
- **P1-4 the compose-law lens (ab20118):** the "title-card safe-band
  overflow" was a PHANTOM — the lens modeled x/y as the box CENTER while
  the renderer composes top-left (the camera and semantic layers already
  read the compose convention). The lens now rides the compose law, and
  the honest convention IMMEDIATELY surfaced a real defect the phantom
  had hidden: the process-lane recipe's clock cluster overlapped the
  process union by 50% (critical) — the recipe lands clean now, with
  THE COMPOSE-LAW GATE (17th pin) holding it there beside the C exit
  gate.

## 3. The measured artifacts

**W1 (three aspects, five fixed scene types, 2026-12-07):** 912/912
frames each, QC pass ×3, GATE GREEN — receipt
`validation/w1/w1-whiteboard-baseline-2026-12-07.json` (gitignored per
the W convention; the committed frozen baselines stand).

**WB-G (five fixed projects × 16:9 / 9:16 / 1:1 — the FULL matrix,
2026-12-08, production engine, synthetic VO receipted):** per-project
frames are IDENTICAL across aspects (the clock is aspect-independent) —
p1 166, p2 391, p3 128, p4 628, p5 709 — 15/15 renders, 0 gate
failures, every container QC lens pass; progressive-drawing share 1.0
on every project (every schedule event is genuine stroke work). The
2026-12-08 refresh rides the compose-law lens (ab20118): the p4
"2 criticals" of the first receipt were the PHANTOM title finding
(§4.2) plus the REAL process-lane collision it hid — both resolved
before this run; the refreshed receipts record the honest warnings. The
audio lenses (tail-fade / loudness-range) fail on the long-hold
synthetic boards — the DOCUMENTED synthetic-hold finding (§4.3); the
real-voice run is the operator's close-out.

**WB-F:** `validation/wb-f/final.mp4` + receipt — the full chain end to
end.

## 4. The measured defects (documented, with follow-ups — never hidden)

1. **Dense-board narration overrun (measured):** the transport-board's
   ink floor (27.9s of natural drawing) exceeds its 7.3s spoken beat; the
   clock carries the ink (the audio is never truncated), but the ink
   completes 18.8s after the words end. Remedies (named in the receipt):
   a longer beat for dense boards, a lighter recipe, or the engine's
   ink-compression follow-up. The draw timeline's ink-floor warning
   already surfaces this to the author. **OPEN — the density-aware
   timing policy (the review's P1-2) is the next code lane; the choice
   among longer beat / lighter recipe / bounded compression must be
   explicit, never a silent tail extension.**
2. **Title-card safe-band overflow — RESOLVED as a PHANTOM
   (ab20118, 2026-12-08):** the record above was measured by a lens that
   modeled x/y as the box CENTER while the renderer composes top-left
   (the camera director's assetBBox and computeGroupBounds already read
   the compose convention — the lens was the outlier). The card the
   render draws sits 155 units INSIDE the band; the phantom never
   existed on screen. The corrected lens immediately surfaced the REAL
   finding the phantom had hidden — the process-lane recipe's clock
   cluster overlapped the process union by 50% (critical) — the recipe
   lands clean now, THE COMPOSE-LAW GATE (17 pins total) holds both
   recipes at all three aspects. The scaffold's sizing was never wrong;
   the review's P1-4 ask ("hard refusal or visible author decision for
   critical overflow") rides the lens as it now stands.
3. **Synthetic-hold audio lenses (measured):** tail-fade / loudness-range
   fail when the synthetic slot ends while dense ink keeps drawing — the
   mix tails through the ducked bed. The container lenses pass; the
   real-voice run is the close-out. **OPEN — operator lane (real TTS
   keys).**
4. **Camera holds the active group — RESOLVED (06d38a7, 2026-12-08):**
   the declared semantic layer lands in the director: a cluster bound to
   a beat (exact plan id or the recipe's whole-word phrase label) frames
   the declared members' bounds through the REAL geometry, the travel
   completes by the beat's stroke onset (pinned at 7536 ≤ 7536), and the
   containment clamp keeps every key inside the board ("no unsafe
   cropping" — the review's own acceptance words, now pins). The
   schedule's inference stays the fallback; groupless scenes are
   byte-identical (1150 unit pins green). The WB-F receipt's recorded
   follow-up is superseded by the implementation; the rendered
   alignment receipt refreshes with the next real-voice run.

## 5. The release gate

The plan's gate is explicit: **every core dimension ≥ 4/5 by at least
three blind human reviewers, or an approved known limitation with a
follow-up.** The kit, the instrument and the receipts are ready; the
scores are the humans' to record. The defects above are the candidates
for that record — each with its root cause and follow-up written; two
of the four are now closed in code with receipts, the remaining two
(the density-aware timing policy, the real-voice audio close-out) are
the named lanes before the gate.

## 6. The check chain

Every workstream battery is wired into `npm run check` and CI:
`test:scene-recipe-route` (36), `test:whiteboard-layout` (17 — the two
recipe gates included), `test:draw-map-route` (26), the E3 suite inside
`test:draw-timeline` (39), `test:whiteboard-camera-groups` (13 — the
declared layer), plus the pre-existing whiteboard wall. The chain itself
is REPAIRED and structurally verified (fd23226: the workstream commits
had left duplicated batteries and malformed operators — 82 well-formed
segments, each battery once, in landing order). THE SMOKE RENDER
(`test:whiteboard-smoke-render`, 7 pins) rides CI's E2E job — the
frame-output tripwire the review's P0-4 asked for, so a unit-only green
build cannot silently regress chromium/FFmpeg frame output.
`wb:voice-whiteboard-proof` and `wb:product-benchmark` are the
measured-artifact scripts (minutes, not milliseconds — deliberately
outside the unit chain). The gates are SELF-CONTAINED from a raw
checkout (the next-env.d.ts law rides the preflight; the secrets
provision unconditionally — the review's P0-1/P0-2, verified by
deleting both artifacts and re-running).

---

## 7. The quality-bar milestone (2026-12-08 — the plan's Phases 0/A/C/D/E/F)

The research-backed milestone plan ("Ibismuh Studio Whiteboard Engine",
2026-12-08) landed in seven commits on top of the Real Hand Visual Gate.
**The architecture is untouched** (ADR 0003 names the seams; every change
is additive-absent and byte-identical when absent, pinned).

### Phase 0 — the reproducible baseline (46080f9)

- **ADR 0003** (`docs/decisions/0003-whiteboard-canonical-seams.md`) names
  timing.ts / wb-page.ts / render.ts / wb-canvas.tsx as the canonical
  seams and the laws they carry.
- **The baseline manifest** (`scripts/wb-baseline-manifest.mts` →
  `docs/baselines/wb-milestone-baseline.json`, `--check` = the CI
  tripwire): W1 corpus project-JSON hashes per aspect, the authoring-source
  bytes, the library SVG hash (201 assets), the glyph-table font hash, the
  runtime/renderer/FFmpeg versions, aspect dims, FPS, the profile roster.
- **The baseline record** (`docs/baselines/wb-milestone-0-baseline.md`):
  the exact pre-change commands and results on the clean clone
  (typecheck/lint/unit 1150 + the DB-backed batteries 36/26/anchors — the
  SQLite/PostgreSQL isolation verified), plus the reproducible fresh-clone
  procedure.

### §A — the canonical timing/beat contract (5abbd02)

`holdMs` (the authored READABILITY HOLD) + `pauseBeforeNextMs` (the
authored inter-scene PAUSE) are scene fields (bounded, refused — never
clamped — when out of band); `sceneHoldMs/scenePauseMs/sceneTotalMs` are
the ONE helper set (the scheduler keeps the BASE clock — a pause can never
stretch strokes into dead air; the pause renders as real frames); the
planner's opt-in density-aware readable hold grows dense boards' closing
hold with their work (authored-senior, recorded on the scene, clock grows
by the same extra so the strokes keep their floor pace); the overrun
diagnostics name ALL FOUR remedies (extend-beat · reduce-density ·
compress-ink · split-scene) beside the one-click retime; the SEEK LAW got
its own pins (frameAt call-order independence + cold-seek equality).
Battery: draw-timeline 31 → 42 pins.

### §C — the choreography lenses (6dd1c2f)

Three new pure lenses in `auditSceneLayout` (additive-absent): **empty
spans** (dead board time ≥ 2s inside the clock; the trailing readability
hold deliberately never flagged), **excessive density** (grid-sampled
union coverage + placement count, bounded bounds, remedy in the detail),
**unrelated simultaneous motion** (two move_object events overlapping ≥
120ms without a shared group — same-group pairs are choreography, never
flagged). The declared camera follow, onset stability and the compose-law
title card already stood (06d38a7/ab20118). Battery: layout 17 → 21 pins;
the C exit gates re-verified.

### §D — the asset-family metadata (108f541)

`WhiteboardAsset.family` (name, tool — closed marker/pencil/chalk — line
weight, palette, license, sourceHash) rides the asset additively; the
catalog rows read it (styleFamily + license) with the classic builtin
defaults byte-identical; `assetPreviewSvg` is the deterministic preview
lane (the sanitized fragment in its own viewBox-sized element). The path
lanes already stood (validated draw order, the draw-map editor, the honest
traced-fade fallback, reversePaths/durWeight/textMode). Battery: catalog
31 → 34 pins.

### §E — captions, transport, reduced motion (6aa7f18 + d9b4758)

- **Sentence-level captions from the ONE timeline**: the W4 sentence-window
  law extracted verbatim into `beat-plan.ts sentenceWindows()` (one
  implementation — planBeats and the caption lane both ride it);
  `whiteboard/captions.ts` derives EVERY spoken sentence's cue (voiced
  scenes ride their measured word anchors), builds the numbered SRT with
  the overlap-yield law, parses VTT, and **validates fail-closed**
  (monotonic starts, positive intervals, media bounds, occlusion —
  overlaps are ERRORS — coverage as an honest fraction, drift ≤ 0.75s vs
  the windows a cue owns). The render stitches cues onto the delivered
  frame-quantized clock; the manifest carries cues + validation; the ONE
  publisher prefers the cues (the scene-level ladder stays the floor); the
  retry endpoint rides. Battery: captions-state 7 → 13 pins.
- **Reduced motion** (engine-side): `project.motion: "reduced"` turns OFF
  the nonessential motion (the hand's journey, the camera's drift/breath/
  travels) while EVERY stroke stays genuine and on the clock — the draw
  map is byte-identical between modes (pinned). The editor carries the
  toggle; the validator refuses junk.
- **The transport** gains −1f/+1f frame steps (buttons + ,/. keys) through
  the SAME paused PreviewClock seam. Battery: camera-groups 13 → 19 pins.

### §F — the delivery profiles + the release gate (2b655c9 + ba68fac)

- **Named delivery profiles** (`whiteboard/delivery-profiles.ts`):
  web-1080p (the house −16 LUFS contract, NAMED — never a hidden global) /
  square-social / portrait-social (each declaring its OWN louder −14
  target + ceiling + window); each declares raster dims, aspect, FPS
  policy, codec/profile/pixfmt, audio shape, caption requirements,
  safe-area band. `renderWhiteboard` takes `deliveryProfile` — the
  profile's targets drive the VO slots + the final mix (additive-absent =
  the house contract); the manifest records the id.
- **The release gate** (`scripts/wb-release-gate.mts`): final-MP4 sha256 +
  ffprobe JSON → profileConformance (dims, DAR ±0.02, rational FPS, frame
  count, codec/profile/pixfmt incl. the yuvj420p full-range alias, audio
  shape) + loudness/TP/LRA vs THE PROFILE's window + the luminance-jump
  flash screen (honestly labeled a heuristic, not a Harding cert) + the
  SRT bounds screen + the lane's own proof receipts (a FAIL hard-fails; a
  missing receipt is an honest NOT-VERIFIED) + the human sign-off lanes
  listed PENDING (a script never scores a human rubric) → machine-readable
  receipt.
- **Three defects the proof pass itself surfaced and fixed (ba68fac)**:
  the W7 SFX concat wedged on ffmpeg's overwrite prompt for re-renders
  (missing -y); the demo assemble stage booked the concat clock WITHOUT
  the ink floor (a dense scene's receipt clock diverged from its own
  delivered file — one cut measured missing 0.79s from the real boundary;
  the one-clock law now holds there too); the gate's verdict readers
  (the date-stamped parity receipt, the failures-array w7 receipt).

### The measured proof results (this session, this machine)

- **Real Hand Visual Gate: PASS 18/18** (12 standalone + 6 production) —
  receipt `validation/wb-hand-gate/hand-gate-receipt.json`.
- **Preview parity: GATE GREEN 30/30** (worst mean |Δ| 0.498).
- **w7 finishing proof: PROOF GREEN** (QC green, −16.0 LUFS).
- **WB-G benchmark: GATE GREEN ×3** (16:9, 9:16, 1:1 — five projects each,
  progressive share 1.0 everywhere).
- **The demo lane: QC overall PASS** (16/16 checks, all 4 cuts aligned,
  −16.0 LUFS, 1344 frames) — the sample video
  `validation/wb-demo/render/final.mp4` + 18 forensic frames.
- **The release gate: MACHINE PASS — human sign-off pending** on the demo
  final (receipt `validation/wb-release-gate/release-gate-receipt.json`).

### The honest remainder

1. The blind human gate (≥3 scorers ≥4/5) is **still the humans' lane** —
   the machine gates are green; the rubric scoring is not.
2. The demo's narration is the deterministic synthetic slot (the S76/E10
   precedent — receipted as synthetic); the real-voice close-out stays the
   F-fixture workstream's job.
3. The density-aware timing POLICY (the review's P1-2: the choice among
   longer beat / lighter recipe / bounded compression for dense boards) is
   surfaced as diagnostics + remedies; the automatic policy decision
   remains a named follow-up.
4. The pre-existing pin repair: the profiles battery's "absent profileId"
  pin still asserted the pre-G2 hand-scale literal — 7ff522f raised
   WB_HAND_SCALE_DEFAULT without refreshing that battery; repaired to cite
   the one constant (verified failing at that commit before this
   milestone's changes).
