# KB-03 Ken Burns production-polish proof

Generated on 2026-12-27 from main merge `38222dc980c4aee514eeddef11b31542003130de`.

## Delivered artifacts

### Factual catalog documentary

- MP4: `kb03-factual-tea-documentary.mp4`
  - SHA-256: `9c0cdbab165bf89dcac280af9fe62a4f6e11669d83c0c6dbf8152041e6adc217`
  - 1920×1080, 24 fps, 64.000 seconds
- Burned-caption MP4: `kb03-factual-tea-documentary-burned.mp4`
  - SHA-256: `a688e99fffd07129225bf5f8657639542551189dd6bf115eb3d34b37c81237db`
- SRT: `kb03-factual-tea-documentary.srt`
- Contact sheet: `kb03-factual-tea-contact-sheet.jpg`
- Source/creator/license/checksum manifest: `kb03-factual-tea-manifest.json`
- QC receipt: `kb03-factual-tea-receipt.json`

This second render uses eight distinct current Wikimedia Commons entries already present in the KB-02 tea catalog. Metadata, creator, license, dimensions and downloaded bytes were revalidated before rendering. It is not the golden fixture montage.

- Clean MP4: `kb03-documentary-production.mp4`
  - SHA-256: `0557e49abb727b91b37c915b40be922471acb12613abc439e37fefe2a73ad386`
  - 1920×1080, 24 fps, 64.000 seconds
- Optional burned-caption MP4: `kb03-documentary-production-burned.mp4`
  - SHA-256: `7f3f2da1cae11c79a0583dffaf1365df7bcba0a14956ac8f37144dee3c8918bd`
- SRT: `kb03-documentary-production.srt`
- Contact sheet: `kb03-documentary-contact-sheet.jpg`
- Scene/camera/provenance manifest: `kb03-documentary-manifest.json`
- Render receipt: `kb03-documentary-receipt.json`

The render uses the Studio compositor and local `flite` narration with zero provider calls. Audio is present for the full 64 seconds; measured loudness is −15.86 LUFS integrated and −1.00 dBTP. No black frames were reported by `blackdetect` on either MP4.

## Implemented contracts

- Shot-aware camera helper selects reveal, hold, pan or push-in from the brief and computes clamped safe crop bounds around the focal region.
- Caption formatting is shared by SRT generation and limits each cue to two readable lines. Burned captions are optional; the original SRT remains available.
- Existing Smart Motion preview/export parity remains covered by the GFX-06 battery, including easing, authored keys and first/middle/final frames.
- Creator-authored and deterministic fallback plans retain their existing camera contract; only plans with a concrete Visual Director pass receive the shot-aware planner path.

## Verification

- KB-03 focused quality: **6/6 passed**.
- KB-02 Visual Director: **12/12 passed**.
- Story duration/protocol: **29/29 passed**.
- Caption state battery: **all checks passed**.
- GFX-06 motion parity: **passed** (preview/export Smart Motion parity, zooms, pans, easing, authored keyframes, first/middle/final frames).
- Focused ESLint: **passed**.
- TypeScript check reaches only three pre-existing asset-module errors in `motion-controls.tsx` and `transition-controls.tsx` (`@/assets/scene-a.jpg`/`scene-b.jpg`); no KB-03 file is implicated.

## Evidence boundary

The earlier fixture proof remains for regression comparison only. The factual tea documentary is the production evidence for this iteration: it uses current, rights-cleared catalog sources and distinct images, rendered with the Studio compositor and local `flite` narration. It is still not a claim of human visual acceptance. The owner should review the factual MP4 and contact sheet before merge; no merge or KB-04 work is authorized by this branch.

Tea baseline checksum: `a1d2290d8f305a9b0f6ef094c453e6ded9287e37ba54a7a0604a747aeaa5055e`.
