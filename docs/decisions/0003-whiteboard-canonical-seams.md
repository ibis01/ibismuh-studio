# ADR 0003 — The whiteboard engine's canonical seams (the architecture lock)

Date: 2026-12-08 · Status: Accepted · Complements ADR 0001, ADR 0002.

## Context

The whiteboard milestone plan ("Ibismuh Studio Whiteboard Engine", 2026-12-08)
requires a reproducible baseline and an architecture lock **before** any
visual behaviour changes, so that a clean checkout can run the documented
gates and so that no contributor or agent introduces a second compositor.
The engine has exactly one frame-plan authority, one applier, one
raster/encode lane, and one editor caller; this note names them so the
law is citable.

## Decision — the four canonical seams

1. **`src/lib/ibismuh/whiteboard/timing.ts` — the frame-plan / timing
   authority.** Pure. `frameAt(project, scene, events, geometry, tMs, …)`
   computes one `FrameState` from the frame index alone (no prior-frame
   state; the only cross-scene input is the carried-ink plan, resolved once
   per scene from the previous scene's placements — data, not state).
   `sceneDurationMs` owns the clock precedence (authored `durationMs` >
   VO-measured > narration estimate, with the ink floor lifting DERIVED
   clocks only). `scheduleScene` is the one scheduler; `handAt` is the one
   hand-motion law; `cameraAt` is the one camera law. Every timing change
   lands here and stays pure.
2. **`src/lib/ibismuh/whiteboard/wb-page.ts` — the shared SVG composition
   and the `APPLY_FRAME_FN` seam.** One compose, one applier, two callers
   (export + preview). The applier is an idempotent absolute-attribute
   function of a serialized `FrameState`; preview and export ride the
   identical string. No applier logic may be duplicated anywhere else.
3. **`src/lib/ibismuh/whiteboard/render.ts` — the production
   Chromium/FFmpeg renderer.** Network-disabled Chromium rasterizes frames
   at the delivery viewport; FFmpeg assembles scenes and the final MP4
   through the house audiomix contract; ffprobe JSON evidence is mandatory.
   Export time is authoritative as `frameIndex / rational FPS`;
   `requestAnimationFrame` may drive interactive preview only.
4. **`src/components/ibismuh/whiteboard/wb-canvas.tsx` — the editor preview
   caller.** It consumes the SAME compose + `APPLY_FRAME_FN` + `frameAt`
   seams through the W9 PreviewClock (wall-clock paced, frame-quantized);
   it owns no timing, no applier, and no second composition.

**Derivative authorities (named, subordinate to the four):**
`whiteboard-planner.ts` (the authoring scaffold writing through the
validator), `storyboard.ts` (the project schema + budgets), `layout.ts`
(the composition lens), `camera-director.ts` (proposing camera keys;
`effectiveCameraKeys` keeps authored keys senior), `beat-plan.ts` (the beat
compiler riding the fill law's arithmetic), `assets.ts` (the asset + hand
family registry). None of them renders frames.

## Laws the seams carry (unchanged by this milestone)

- One production renderer; one compose/applier path for preview and export.
- Genuine-stroke accounting is fail-closed; a raster/faded fallback is never
  silently presented as a genuine progressive stroke.
- Determinism: seeded randomness only, byte-stable serializer, 4dp-quantized
  progress.
- Bounded budgets everywhere (`WB_BUDGETS`, `WB_RENDER_FRAME_BUDGET`,
  per-path/per-asset caps, bounded validator).
- Authored timing is senior; derived timing proposes and warns, never
  silently rewrites.

## Verification carried by this milestone (Phase 0)

- Clean-checkout typecheck/lint/unit run green from a raw clone (the
  next-env.d.ts law rides `scripts/preflight-prisma.mjs`; the signing
  secrets provision unconditionally — ADR-carried at commit 67a7adb).
- The DB-backed batteries (scene-recipe route 36, draw-map route 26,
  anchors-parity) run against the declared SQLite provider with an explicit
  `DATABASE_URL`; PostgreSQL-only drills stay behind `test:drill:pg`.
- The versioned baseline manifest (`scripts/wb-baseline-manifest.mts` →
  `docs/baselines/wb-milestone-baseline.json`) freezes the benchmark
  authoring: project JSON hashes, the library asset hash, the glyph-table
  (font) hash, runtime/renderer/FFmpeg versions, aspect dimensions, FPS,
  and the export profile roster. New quality fixtures are additive; the
  frozen W1/WB-G corpora are never edited.

## Consequences

- Any change to hand motion, camera, scheduling, or composition must land in
  the named seam and nowhere else; a PR adding a parallel implementation is
  rejected by review and by the seam-source pins in `scripts/test-unit.mts`.
- The baseline manifest gives every later receipt a citable input identity
  (hashes + versions), satisfying the evidence requirements for the
  release gate.
