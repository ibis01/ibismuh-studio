# KB-DIR03 — source-safe purposeful camera review

Narrow Story two-key camera correction, not a replacement for Smart Motion.
The existing resolved-source pan used a fixed 0.12 normalized horizontal shift
after computing a safe crop. For wide stills in portrait output, that can move
the declared focal point outside the crop. The old default test also compared
only the opening rectangle, overwriting different creator end/easing choices.

Red-first on accepted base 6245bb67: 378 pan cases (7 source shapes × 3 output
aspects × 9 declared focal points × 2 directions), five interpolation samples:
72 focal losses, 0 invalid rectangles, 3/3 authored overrides overwritten.
The corrected resolved-source clamp retains the declared point inside the
endpoint crops, with a modest interior margin at the pan endpoint, and all
interpolated crops; it does not infer subject/face bounding boxes. Complete
planner default identity includes both rectangles and easing, not just start.

Unresolved shared Classic/Character/pre-source Story planner poses are unchanged:
24 representative old pose bytes pinned by SHA-256. Explicit Smart Motion,
stock handling, transitions, narration/caption clocks, rights and approval
authority are untouched. No accepted historical revision or artifact rewritten.

## Acceptance

- Existing KB03 quality script includes the new independent 378-case
  regression, 1080 additional extreme aspect/intent cases, and complete
  authored camera control assertions. Red 72 losses → green zero.
- `e2e/kb-dir03-camera-parity.spec.ts` executes the actual Studio canvas
  painter on a synthetic panorama and portrait and renders 4 scene-only
  FFmpeg segments via the existing compositor. Compares actual 20 sampled
  frames (start, 7, 15, 22, 29 at 30fps per scene) through the exact explicit
  Cut clock; per-frame RGB MAE < 12 except the top 28px watermark band;
  expects ready preview frame identity and native exact segment counts.
- Local Chromium 158 fallback and FFmpeg test passed; pinned hosted E2E remains
  the release gate. This is synthetic geometry/pixel parity, not a human
  visual/semantic quality or production-media proof.

No project/queue mutation, received image/video, final-movie build, music,
speech, media provider or paid call. Temporary synthetic scene files cleaned.
