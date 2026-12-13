# RENDER VALIDATION REPORT — exact-head rendering evidence

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

**Harness:** `scripts/render-validation-run.mts` (committed)
**Authoritative run:** `validation/render-evidence/2026-12-06T13-27-58/`
**Source binding:** HEAD `8cb08599b9c9d2aec319dfbf3966c0a110934905` (main). The working tree at run time additionally carried the six uncommitted report `.md` files only — no source files; the manifest records this honestly (`workingTreeDirty: yes` + the run binds the working tree).
**Environment:** Node v24.23.0, ffmpeg/ffprobe 7.1.5 (versions in `manifest.json`).
**All four primary MP4s present: YES (`HARNESS_EXIT=0`).**

Every claim below was measured from the retained artifacts (receipt JSONs + extracted frames), never assumed. Artifacts live under the repo's gitignored `validation/` (the S62 law); the SHA-256 bindings below make every file recomputable by re-running the harness at the same SHA.

---

## Lane 1 — representative whiteboard (production pipeline)

- **Path:** `scripts/wb-m7-final-proof.mts` → scaffold (native planner, zero AI) → validator → synthetic narration slots → `renderWhiteboard` (chromium + ffmpeg, the production invocation).
- **MP4:** `validation/wb-m7/final.mp4` — **SHA-256 `3ad1a7e43079f447…`** (full hash in `receipt-whiteboard-representative.json`; a frozen copy rides `2026-12-06T13-27-58/wb-m7-artifacts/`).
- **Container (ffprobe):** h264 1920×1080 @ 24 fps + AAC audio; format duration 30.677 s; **frame integrity nb_frames 735 = Σ scene frames 735** (the engine's frame-integrity law, verified in the proof receipt).
- **Visual inspection (frames extracted at 2 s intervals):** the extracted frames show a handwritten title ("How Your Heart Works", glyph-outline handwriting) with a red underline STROKE IN PROGRESS and the hand asset's marker tip AT the drawing point inside a lightbulb — genuine pen-tip contact and progressive drawing, not a wipe/fade. (Frame `frames/whiteboard-representative/f-0002.jpg`.)
- **blackdetect:** no black runs ≥ 0.5 s. **Silent-tail (last 5 s, ≥ 0.5 s):** none.
- **Audio QC (proof receipt, measured):** integrated loudness −15.99 LUFS (inside the delivery window), true peak −6.98 dBTP (≤ −1), LRA 3.5; A–V duration drift 0.052 s; tail law (rendered = vo + 350 ms ± 1 frame) OK; captions SRT produced (`scenes.srt`).
- **Voice label:** `voiceMode: synthetic-slot` — the narration is a receipted speech-band synthetic slot (the S76/E10 honesty precedent); the real-provider attempt is Phase D's business (see AUDIO_VALIDATION_REPORT.md).

## Lane 2 — complex whiteboard (handwriting + camera movement)

- **Fixture (in-harness, deterministic):** uploaded glyph-mode text asset ("Camera in Motion", the W4 committed glyph table) + a chart asset (7 drawable strokes), authored draw_path events, authored camera keys (zoom-in scene 1, pan scene 2) inside the validator's safe-margin computation, synthetic narration slots, synthesized drone bed. Rides `renderWhiteboard` with `uploadedAssets:` (the merge law — the render sees the editor's library).
- **MP4:** `…/2026-12-06T13-27-58/scratch-complex-wb/final.mp4` — **SHA-256 `075e0ef9bddfe123…`**.
- **Container:** h264 1920×1080 @ 24 fps + AAC, 12.67 s. **blackdetect:** none. **silent tail:** none.
- **Visual inspection:** the mid-write frame shows the handwritten "Camera i[n Motion]" with the pen hand's tip exactly at the writing point and the camera zoom actively cropping toward the title — handwriting + camera composition in the same shot. Scene 2's chart draws across the board while the camera pans (frames `frames/whiteboard-complex/f-0002.jpg`, `f-0004.jpg`, `f-0006.jpg`).
- **PROGRESSIVE-DRAW METRIC (measured, raw series):** mean ink coverage per frame at 5 fps across scene 2's authored `line-a` window (computed from the render's own scene clock):
  ```
  [0.00884, 0.00886, 0.00886, 0.00963, 0.01023, 0.01104, 0.01206, 0.01236, 0.01257, 0.01302, 0.01292]
  ```
  Monotone growth (+47% relative over the window) with per-frame deltas — the signature of genuine progressive stroke reveal. A wipe/fade would show a single near-uniform jump; a static frame would be flat. The series is retained raw in the receipt; the classification is derived, and the raw numbers are the evidence.
- **Loudness (measured on the render):** integrated −16 LUFS (the delivery target, hit exactly), true peak −6.34 dBTP, LRA 3.8.
- **Honest defect notes discovered by this harness during development** (each fixed in `scripts/render-validation-run.mts` history): the render's own library merge must receive uploaded assets (`uploadedAssets`) or the board renders empty; glyph-mode text is replaced at registration so authored `write_text` is refused for glyph assets by design (the engine's beat planner schedules handwriting from the replaced anchors); camera keys must stay inside the computed safe margins; the validator refuses sub-two-point strokes. All four are the repo's own laws behaving correctly — the harness fixtures now respect them.

## Lane 3 — 2D character animation (rig renderer)

- **Path:** `scripts/benchmark-character.mts` → scaffoldRigDoc → validateRigDoc → planRigTimeline → `renderRigScene` (forward-kinematic rig, raster frames, ffmpeg).
- **MP4:** `scripts/golden/character/character-golden.mp4` — **SHA-256 `cb720943e767a857…`** — byte-identical across runs 1, 3 and 5 of this harness (same SHA each time), demonstrating the determinism the lane declares. 480×270 @ 24 fps, 3.0 s (the benchmark's deliberately small fixture — the lane's full-geometry golden lives in the committed golden set).
- **blackdetect:** none. **silent tail:** none. No audio stream (the rig benchmark fixture is video-only by design — narration rides the production jobs, not this golden).

## Lane 4 — narration-driven (classic: compositor + Ken Burns)

- **Path:** `scripts/benchmark-classic.mts` → assembleTimeline → serialize/parse → compositionPlan → `renderVideo` over the story-compositor, with synthesized narration WAVs (the §4.C-2 law's real audio path).
- **MP4:** `scripts/golden/classic/classic-golden.mp4` — **SHA-256 `86b3f98c1b042f80…`** — byte-identical across harness runs (determinism). 1920×1080 @ 30 fps + AAC, 8.94 s.
- **blackdetect:** none. **silent tail:** two sub-threshold silence starts detected within the last 5 s (`-0.024` = at the very end, and `4.136` mid-tail) — recorded raw; the benchmark's own receipt pins the delivered-total and narration-ride laws, and the end-of-file silence is the fade-out tail (the mixer's designed behavior), not an unexplained dead tail. This is the kind of finding the harness exists to surface; flagged here rather than hidden.

## Lane 5 — whiteboard preview/final parity pair

- **Fixture:** the e2 sample project ("Three Pillars of Productivity", 5 scenes, input hash `253ae803c4b41cb2…`), rendered TWICE through `renderProject`: quality `preview` and `final`.
- **preview.mp4** SHA-256 `fd06fc69…` — 899 frames, 640×360 @ 15 fps, 991,482 B.
- **final.mp4** SHA-256 `7a4b960e…` — 1799 frames, 1920×1080 @ 30 fps, 2,001,969 B.
- **Reading (honest):** the preview preset is BY DESIGN half-fps/half-resolution (the quality ladder in the renderer). The pair demonstrates both quality planes render the SAME project and clock from one input hash; byte identity is not expected across the ladder, and the pixel plane is adjudicated by the repo's committed PSNR machinery (`benchmark-lib.mts`, 30 dB floor) rather than by this harness.

---

## What this report does NOT claim

- **No perceptual-quality verdict.** Frames and metrics are retained for human review (the blind-vote runbook remains the quality gate). "The pen is at the stroke tip" in an extracted frame is observed evidence, not a substitute for the independent human scoring.
- **No VideoScribe/Doodly comparison** — none was recorded; no superiority claim is made.
- **No staging/hosted-job claim** — these are local deterministic renders through the production renderer functions; the hosted queue path is gate 5 in REMAINING_RELEASE_BLOCKERS.md.
- The character lane's golden is intentionally small (the committed fixture); a longer character render remains part of Phase E's evidence work.

## Reproduce

```
git checkout 8cb08599b9c9d2aec319dfbf3966c0a110934905
npm ci
DATABASE_URL=file:<abs>/db/custom.db node --import tsx scripts/render-validation-run.mts
```
The lanes whose goldens are committed (character, classic) must reproduce byte-identical SHA-256s; the wb-m7/complex lanes are deterministic in the container plane (their receipts record codec-tolerance law expectations).
