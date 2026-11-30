# Whiteboard engine gap analysis & implementation plan — genuine-stroke directive (2026-11-30)

- **Directive:** "analyze and improve the whiteboard-animation system so it
  produces professional, original whiteboard videos comparable to Doodly and
  VideoScribe" (this session's owner directive).
- **Audited base:** `main` @ `b1d4bbe` — typecheck 0, lint 0, unit 1084/1084,
  whiteboard-trace 25/25, whiteboard-placement 27/27, whiteboard-compounds
  55/55 (all re-run on THIS machine, this session).
- **Companion:** `docs/whiteboard/reference-analysis-doodly-videoscribe-2026-11-30.md`
  (the twelve reference questions + verification levels).
- **Lineage:** this analysis supersedes nothing — it sits ON TOP of the
  excellence program (`docs/whiteboard/excellence-gap-analysis.md`): its P0-A
  (tail park), P0-B (text lead-in) and P1-F (parity harness) are verified
  landed in main; its OPEN D3/D4/D5/D6 map into this plan, which the owner's
  directive now authorizes (the excellence program had gated D3 on the human
  track — the directive is the owner's answer: build handwriting now, keep
  the human blind gate as the standing release gate).

## 1. Current architecture in one paragraph (verified by two full-module
audits + direct reads this session)

A pure planner computes one `FrameState` per frame index; a string-encoded
applier (`wb-page.ts` `APPLY_FRAME_FN`) applies it to a composed SVG page in
chromium; the SAME two pieces serve the MP4 renderer and the editor preview
("one compose, one applier, two callers"). Progressive drawing is native
`stroke-dasharray/dashoffset` reveal from the SAME flattened geometry the
hand samples (`penProgress` — the lockstep law). The hand tip tracks the
active stroke's eased endpoint, trembles perpendicular to the tangent,
travels between strokes with a pen-lift bump, enters ease-out, parks
below-right after the tail (P0-A). Narration rules the clock (explicit >
ffprobe-measured VO > 2.6-wps estimate) and the W4 anchor ladder lands
strokes on spoken words via the W2 beat compiler. The camera director
frames beat focus rects from real geometry with onset-stability, speed and
containment policies. Chromium aborts all network; ffmpeg assembles scenes
through the house audiomix contract (−16 LUFS). The plan is a pure function
of (project, library, frame index) — determinism is enforced (4dp-quantized
progress, seeded randomness only, byte-stable serializer).

## 2. The gaps this directive closes (each: evidence → seam → change)

### D1 — The hand's direction rotation is computed but DEAD
- **Evidence:** `timing.ts handAt` computes `FrameHandState.angle` (the
  stroke tangent + placement rotation, radians; shortest-path lerped during
  travel) and `framePayload` serializes it (`wb-page.ts` line ~126) — but
  the applier renders a fixed `rotate(-32 + wob)` (`wb-page.ts:263-266`).
  `p.hand.angle` is never read. Directive: "Rotate naturally according to
  movement direction." FAILED.
- **Seam:** the applier string only (the plan already emits the signal; the
  hand group is tip-anchored — inner `translate(-HAND_TIP)`, so rotating the
  hand group pivots the wrist around the tip exactly).
- **Change:** consume `p.hand.angle` as a damped, clamped lean:
  `tilt = clamp(angleDeg × HAND_TILT_GAIN, ±HAND_TILT_MAX)`, final rotation
  `(-32 + tilt + wob)`. Constants exported from `timing.ts` beside the
  pen-width mirror (one formula, two riders, pinned). Gain 0.3, clamp ±24° —
  subtle wrist lean, not full pen alignment (full alignment reads wrong for
  a held hand; the references' hands barely rotate — documented). Pose
  variants unchanged. **Editor heals with the renderer** (one applier).

### D2 — No per-stroke direction control
- **Evidence:** no reverse/flip metadata exists (`WhiteboardAsset` §W3
  fields enumerated in the analysis doc); direction = authored point order.
  Directive: "Stroke direction." FAILED.
- **Seam:** new pure `reversePathD(d)` in `svg.ts` — exact command-level
  reversal (C/S→C control-point swap, Q/T→Q, A sweep-flag flip, H/V
  absolutized, Z carried to the reversed end, implicit-repeat expansion),
  consumed in `extractAsset` for paths listed in new asset metadata
  `reversePaths?: string[]` (additive, tolerant-read; absent = byte-identical).
  Derived sketch passes (`-od`/`-h`) derive from the already-reversed `d`, so
  overdraw/hatch follow the new direction. Geometry, dash reveal and the
  hand ride the reversed path with ZERO seam changes (they consume the
  extracted `d`).
- **Pin:** reversal exactness — `flattenPath(reversed)` points ≡
  `reverse(flattenPath(original))` (within formatter tolerance), plus a
  sweep-flip arc case and an S-segment case.

### D3 — Handwritten text has no underline/emphasis support
- **Evidence:** no underline generation anywhere (grep: 0 hits in
  text-draw.ts/glyphs.ts); library assets hand-author underline paths
  (`title-hero`'s `th-underline`). Directive: "Optional emphasis or
  underlining." PARTIAL → FAILED for generated text.
- **Seam:** `applyGlyphTextMode(svg, opts?)` gains `{ underline?: boolean }`
  — after the glyph contours of a text, emit ONE underline path
  (`${textId}-ul`) from the MEASURED run width (the glyph table's own
  advances — never an estimate), stroke = the text fill, width = the glyph
  pen width. It is an ordinary drawable: the fill law draws it AFTER the
  letters (document order), the hand rides it. Asset metadata
  `underline?: boolean` (additive) → `loadLibrary` passes it through.
- **Pin:** underline geometry (x-extents ≡ measured width; y = baseline +
  derived gap), draw order after last contour, determinism (byte-identical
  double-run).

### D4 — Per-asset drawing speed is dead metadata
- **Evidence:** `durWeight` declared (assets.ts W3 block) but consumed by
  NOTHING (grep across the engine: zero consumers). Directive: "Variable
  drawing speed." Reference: per-object authored pacing is the standard
  workflow. FAILED.
- **Seam:** one multiplication in the fill law's weight arithmetic
  (`timing.ts scheduleScene`: `weight × (durWeight ?? 1)`) and the same in
  the beat compiler's compile path (it reuses the fill law's arithmetic —
  ONE law). Absent metadata = 1 = byte-identical schedules for every
  existing asset (the additive-absent law, pinned).
- **Pin:** byte-identity for no-metadata fixtures; a 0.6-weighted asset
  draws proportionally faster inside the same window; the window's right
  edge is preserved (the fill law's QC contract).

### D5 — Production text is never handwriting (excellence D3, now authorized)
- **Evidence:** every production text asset renders the marker wipe; glyph
  mode is opt-in metadata used by one emphasis asset. The engine's
  handwriting is real (Caveat outlines, full ASCII, per-contour paths,
  pen-ridden) and proven — it is simply never chosen.
- **Seam (planner, not a silent flip):** `whiteboard-planner.ts`
  scaffold — label/phrase/title text assets authored by the planner opt
  into `textMode: "glyph"` (+ `underline` where the narration marks
  emphasis) when the glyph table covers the text's charset (the existing
  per-text/per-asset fallback stays the honest degradation). The frozen W1
  benchmark authoring is NOT edited (the S146 finding-3 law holds); the
  planner-authored path is proven by the demonstration + scaffold probes.
- **Pin:** scaffold emits glyph-mode text placements whose text is covered;
  uncovered text stays marker (honest fallback); readability wall
  re-checked per the existing `checkReadability` seam.

### D6 — No genuineness accounting (the "no false success" law)
- **Evidence:** renders never STATE how much of the visual was genuine
  progressive drawing vs mask-wipe text vs faded fill vs faded traced
  remainder. The directive: "Ensure the system does not falsely report
  success when only a static image has been revealed."
- **Seam:** new PURE `drawingGenuineness(events, geometry, extracted)` in
  `timing.ts` (or a sibling) classifying each scheduled item:
  `progressiveStrokes` (draw_path on real geometry), `handwrittenGlyphs`
  (glyph-derived contours — counted from asset metadata), `maskWipeTexts`
  (write_text), `fadedFills` (reveal_color on fill-role paths),
  `fadedRemainders` (the traced-cap remainder events), plus
  `progressiveShare` (progressive strokes / total drawable items).
  `renderWhiteboard` attaches it per scene to the result + the S117
  manifest; a scene that draws NOTHING progressively reports 0 share —
  loudly.
- **Pin:** classification fixtures for all five classes; share arithmetic;
  manifest round-trip.

### D7 — Enter-animation hardcodes the 1920 board (audit finding, small)
- **Evidence:** `handAt` entry branch clamps to `Math.min(1860, …)` /
  `Math.max(60, …)` — the portrait/1:1 boards get slightly off entry paths.
- **Change:** clamp against `dims` (already threaded by P0-A's park law).
  Byte-identical at 1920×1080 (pinned); corrected on other aspects.

## 3. The demonstration (the directive's proof, not a bonus)

An original, fully in-repo demonstration project rendered through the REAL
product path (`renderWhiteboard` — the exact function the whiteboard job
runs), with REAL narration audio:

- **Concept:** "How Ibismuh Studio turns a script into a finished video" —
  5 scenes, each narrated, each a deliberate drawing stage:
  1. Title — handwritten title (glyph mode + generated underline) while the
     narration introduces the studio.
  2. The script — script-page asset + handwritten label; pen lifts between
     objects.
  3. The director — complex multi-object illustration (person + storyboard
     frames + desk lamp internal details + connectors/arrows + labels),
     drawn in deliberate order (contour → details → labels → arrows).
  4. The assets — palette cards + arrows (draw-order choreography).
  5. The render — monitor + play triangle + progress arc + file card;
     closing zoom-out settle; handwritten conclusion phrase.
- **Assets:** ORIGINAL hand-authored SVGs obeying the seven authoring laws,
  run through the REAL upload gates (sanitize → validate → extract), placed
  via `reversePaths` where the stroke direction must read naturally.
- **Narration:** synthesized per-scene VO WAVs (house TTS lane; fallback:
  explicit durations + honest note if the gateway refuses), consumed via
  `voFiles` + `asrAnchors: true` — the measured-clock + word-anchor path
  the production job uses.
- **Validation:** ffprobe walls (container/codecs/duration/streams), QC
  battery, frame forensics at named timestamps (progressive drawing visible,
  hand on the active stroke, pen lifts between objects, camera moves between
  beats), loudness receipt, and the genuineness receipt from D6.

## 4. Deliberately NOT changed

- The frozen W1 benchmark authoring (S146 finding-3 law); the frame-plan
  grammar (no new event kinds); the fill law's window contract (weight
  factors change per-item durations, never the window edges — pinned);
  budgets/walls/QC thresholds; the e2 resvg lane (kept as evidence); no new
  runtime dependencies.

## 5. The standing human gate (honest)

The excellence program's ≥3-scorer ≥4/5 blind release gate remains PENDING —
this session cannot fabricate human scorers and will not score itself. The
demonstration's perceptual claims are backed by frame forensics + QC lenses
+ the parity budget, which is the automatable portion of that gate; the
blind-kit path (`scripts/s162-blind-kit.mts`) can be regenerated from the
new renders for the human session.
