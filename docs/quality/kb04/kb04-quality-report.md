# KB-04 five-minute production benchmark — quality report

Generated 2026-12-27 from branch `kb04-production-benchmark`
(base: main merge of KB-03, `38222dc9…` → main `546dfd75…`).

## What KB-04 proves

A real, authenticated tenant produced and exported a professional
**4:58.3 (298.33 s) 1920×1080 Ken Burns documentary** — "Tea: The Leaf That
Connected the World" — through the genuine Studio workflow at **zero
paid-provider cost**, with the MP4 downloaded through the real UI download
button and the downloaded bytes hash-matching the app's validated artifact
record (`7f070941…`).

### The genuine workflow that was exercised

1. **Tenant + project** — registered via the app's own register/verify flow
   (fictional tenant "KB-04 Benchmark Studio", org `cmy5q2qrl0001…`);
   story project created through `POST /api/projects`.
2. **Brief** — the original 709-word narration entered through the brief API
   the Brief tab uses (paragraph seams preserved).
3. **Compile plan** — the duration-aware planner (KB-01/01R) atomized the
   script into 32 sentences and composed **24 visual compositions**
   (est. 289 s; every source sentence covered exactly once; LLM pass
   attempted without a key and REFUSED with a named reason into the declared
   deterministic fallback — zero providers).
4. **Visual Director** — deterministic offline shot briefs (subject/action/
   setting/mood/composition/continuity) drove library retrieval.
5. **Library matching** — `matchStoryAsset` over the shared tenant catalog
   (32 rights-cleared rows). The Chromium journey Selected/Approved one
   candidate per scene through the real Reusable-image-library UI (24/24
   approved), with the KB-04 fresh-first rotation keeping imagery distinct.
6. **Narration** — local paced `flite` synthesis (24 per-scene WAVs merged by
   the app), measured receipt: **298,288 ms, 32 sentence spans**.
7. **Preview** — the browser canvas preview played the film (screenshot
   evidence) consuming the SAME effective motion plan the export resolves.
8. **Render queue** — the 10-stage render (`brief-validate → … →
   final-compose`) ran in-process, fingerprinted, resumable.
9. **QC** — in-app story QC overall **pass**; the MP4 gates are itemized in
   `kb04-qc-report.md` (loudness, true peak, black frames, captions,
   duration, renderer validation).
10. **MP4 download** — through the artifact card's download button in
    Chromium; `sha256(downloaded) == sha256(app artifact record)`.

## Production fixes carried by this branch (all narrow, all regression-tested)

1. **Long-form library rotation (demonstrated issue)** — with the old −12
   "repeated asset penalty", every scene of a 20+ scene film saw the same
   top-three candidates; a five-minute film could not rotate imagery.
   `matchStoryAsset` now ranks already-used assets ONLY AFTER every
   fresh candidate (repeats fill leftover slots when the library is smaller
   than the candidate count). Tests: `test:kb04-library-rotation`.
2. **Preview/export motion parity (demonstrated gap)** — KB-03 resolves a
   Story scene's camera from the approved asset's focal region inside
   `runRenderJob` only, so the preview played the planner default while the
   export carried the focal-safe pose. The preview now resolves through the
   SAME pure seam (`resolveStoryPreviewCamera` → `cameraForResolvedStoryAsset`,
   mirrored guard order: story lane, bound asset, focal metadata), and the
   compositor honors the declared easing curve (`zoompanProgressExpr`) the
   preview samples. Tests: `test:kb04-preview-parity`.
3. **Studio audio delivery targets (demonstrated gap)** — the studio mix
   muxed raw flite narration at −21.8 LUFS. `mixStudioAudio` now measures and
   applies the shared linear two-pass loudnorm to `AUDIO_TARGETS`
   (−16 LUFS / ≤ −1 dBTP) before the AAC encode; delivered artifact measures
   −16.6 LUFS / −4.2 dBTP. Tests: `test:kb04-audio-targets` (real flite
   synthesis + real `mixStudioAudio` + loudnorm measurement).
4. **Full-HD export geometry** — 16:9 plans now render at 1920×1080 (the
   compositor's declared ceiling) instead of 720p.
5. **Env-gated narration pace** — `IBISMUH_STUDIO_FLITE_PACE` (default 1.0,
   production unchanged) paces long-form narration to the ≈150 wpm
   documentary standard; an explicit speed argument always wins.

## Verification

- Unit battery: **1150 passed, 0 failed** (`npm test`, unchanged suite).
- KB-02 Visual Director: **12/12**; KB-02 asset library: **16 checks**;
  KB-03 Ken Burns quality: **8/8**; KB-03 caption integrity: passed —
  all run unchanged.
- New KB-04 batteries: library rotation **5/5**, preview/export parity
  **5/5**, studio audio targets **2/2** — registered in `package.json` and
  `.github/workflows/ci.yml` (`test:ci-registration` PASSED: no silent
  absence, no dead steps).
- TypeScript: only the three pre-existing asset-module errors in
  `motion-controls.tsx` / `transition-controls.tsx` carried over from main;
  no KB-04 file is implicated.
- CI must be verified green on the exact final SHA of this branch (the PR
  records it; no merge is requested).

## Evidence

- `kb04-documentary-production.mp4` — 1920×1080@30, 298.33 s, 67.7 MB,
  sha256 `7f070941…` (UI-downloaded bytes).
- `kb04-documentary-production-burned.mp4` — optional burned-caption variant (delivery encode, sha256 `9d2b62d2…`).
- `kb04-documentary-production.srt` — 61 cues, word-exact (709/709), ≤2
  lines, ≤42 chars/line, 0 overlaps, proportional timing labeled.
- `kb04-contact-sheet.jpg` — 5×5 sampled grid of the burned variant.
- `kb04-documentary-manifest.json` — per-scene narration, asset provenance
  (source page/creator/license/checksum/dimensions/focal region), plan and
  effective cameras, timing declaration.
- `kb04-render-receipt.json` — the app's own 10-stage render receipt.
- `kb04-attribution.txt` — per-scene credits.
- `kb04-narration-source.txt` — the original script + references consulted.
- `kb04-qc-report.md` — the QC gates and checksums.
- `journey/` — Chromium journey screenshots, the UI-downloaded manifest/SRT/
  MP4, and `journey-evidence.json`.

## Evidence boundary

The KB-02 fixture proof and KB-03 montage remain for regression comparison.
The KB-04 MP4 is the production evidence for this milestone: current,
rights-cleared catalog sources, genuine Chromium workflow, local narration,
zero paid providers. It is not a claim of human visual acceptance — the owner
reviews the MP4 and contact sheet before any merge. This branch does not
merge, deploy, publish, or expand beyond the benchmark scope.
