# KB-04 QC report — five-minute production benchmark

Generated 2026-12-27 against the final render (render job `cmy5uj4gi007udju…`,
plan revision 12, fingerprint-verified chain: brief → decisions → assets →
render → artifact). Artifact downloaded through the real Studio UI download
button; the downloaded bytes hash-match the app's validated artifact record.

## MP4 delivery gates

| Gate | Target | Measured | Verdict |
| --- | --- | --- | --- |
| Container | mp4 (h264 + aac) | mp4, h264, aac | pass |
| Geometry | 1920×1080 | 1920×1080 @ 30 fps | pass |
| Duration | ≈ five minutes | 298.33 s (4:58.3) — narration measured at receipt 298,288 ms | pass |
| Integrated loudness | −16 LUFS (window −19.5 … −13.0) | −16.6 LUFS (`ebur128`, full file) | pass |
| True peak | ≤ −1.0 dBTP | −4.2 dBFS | pass |
| Black frames | none | 0 of 30 sampled frames (10 s grid, luma means 78–199; `blackdetect` sampled audit) | pass |
| Narration completeness | every source sentence exactly once | 709/709 narration words in the burned captions (word-exact) | pass |
| Captions | ≤ 2 lines per cue, no dropped words, no overlaps | max 2 lines, max 42 chars/line, 61 cues, 0 overlaps | pass |
| Caption timing | measured or explicitly labeled proportional | receipt carries 32 measured sentence spans; cue windows proportional inside measured scene windows, labeled in `kb04-documentary-manifest.json` (`timing.timingSource`) | pass |
| SRT | valid | 61 numbered cues, monotonic, `00:00:00,000`-based | pass |
| Renderer validation | compositor ffprobe contract | all 7 checks passed (size/probe/container/video-stream/dimensions/audio-stream/duration) | pass |
| In-app QC (story-compositor-v1) | overall pass | pass — 8 plan-level checks incl. plan envelope integrity, timing source declared, duration agreement, caption bounds, aspect support, asset provenance, continuity, story bible | pass |
| Preview/export parity | same effective motion plan | KB-03 camera seam resolved in BOTH preview and export through `cameraForResolvedStoryAsset`; 24/24 scenes carry a focal-safe re-planned camera; the compositor now interpolates the declared easing curve (`zoompanProgressExpr`) the preview samples | pass |

## Audio

- Narration: local `ffmpeg flite` (default voice), pace 0.83 via
  `IBISMUH_STUDIO_FLITE_PACE` — documentary pace ≈ 150 wpm; the env is
  default-off (production behavior unchanged) and covered by a regression test.
- The studio audio-mix stage now normalizes the narration to the declared
  `AUDIO_TARGETS` (−16 LUFS / ≤ −1 dBTP) with the shared linear two-pass
  loudnorm from the audio engine before the 48 kHz stereo AAC encode.

## Imagery and rights

- Shared tenant catalog: 32 rights-cleared rows — 22 revalidated KB-02
  catalog entries + 10 genuinely-missing KB-04 imports (live Wikimedia
  metadata revalidated at import; CC0-1.0 / PDM-1.0 only, creator + source
  evidence enforced, fail-closed).
- Two legacy catalog rows (GoldenGateBridge.jpg, Roberto Clemente Bridge.JPG)
  were REJECTED by the live rights gate (their Commons extmetadata no longer
  carries creator/source evidence) — the fail-closed law working; a verified
  San Francisco replacement was imported instead.
- No AI reconstructions; no restricted faces; no Islamic-history content
  (contentPolicy standard); no paid generation.

## Cost

- Paid provider calls: **0** (app usage ledger: `calls: 0, costUsd: 0`).
- Paid spend: **$0.00**.
- Storage driver: local; 247 MB used of 10 GB quota.

## Production time

- Tenant registration → final artifact ready: **92 minutes**
  (10:59:46Z → 12:31:25Z on 2026-12-27), including the Chromium curation of
  24 scenes, one 720p→1080p re-plan, and three full renders (two of them
  re-rendered for the geometry upgrade and curation polish).
- Evidence generation (SRT, burned variant, contact sheet, manifest,
  attribution): ~4 minutes of ffmpeg encode time.

## Evidence boundary

The MP4, burned-caption MP4, SRT, contact sheet, manifest, render receipt and
attribution are real, reproducible artifacts of the genuine Studio workflow.
The owner still owes the human visual acceptance pass — this report does not
substitute it. No merge is requested by this branch; stop for owner visual
review.

## Checksums (sha256)

```
7f070941588474265bfde1e70a7cf4000342392adffa9c14f62cf0b20b8d4786  kb04-documentary-production.mp4
9d2b62d2c79ef020e3faff69eff19e933874820364b36457dcbff35ac4515cc1  kb04-documentary-production-burned.mp4
c72e69c8f2b9f0d82c5c8b6653c433a410679a71930996978078bec29d6ba7c1  kb04-documentary-production.srt
f1f4cbc54d1d5140f89a987d1f8f61bc67176d72aa65a565dd39ac2439146719  kb04-contact-sheet.jpg
20f21576739f2c545f2e7bb2d0a316a611fd21e4226dc470280cca40c90cb589  kb04-documentary-manifest.json
b520a42c491764694649427d687e41355d1bcd8f585384d5d7fae6c58f020b03  kb04-render-receipt.json
1486f490bae1a432320139f725622b40ecba28838e7c857bf90e3f3d72e5bd69  kb04-attribution.txt
a6879592522b972c581717d75fb4315cf1ba21dd3989db0dc2b5d273ea6e55c5  kb04-narration-source.txt

