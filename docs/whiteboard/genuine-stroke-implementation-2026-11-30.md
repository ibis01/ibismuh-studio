# Whiteboard genuine-stroke directive — implementation & verification report (2026-11-30)

- **Branch:** `feat/genuine-stroke-whiteboard` (from `main` @ `b1d4bbe`)
- **Companions:** `docs/whiteboard/reference-analysis-doodly-videoscribe-2026-11-30.md`
  (the twelve reference questions, verification levels stated) ·
  `docs/whiteboard/gap-analysis-2026-11-30.md` (D1–D7).
- **Governance vocabulary:** every deliverable below closes with
  PASS / PARTIAL / FAIL / BLOCKED / NOT VERIFIED.

## 1. What landed (the laws)

| Change | File(s) | The law |
| --- | --- | --- |
| **D2 stroke direction** | `svg.ts` (`reversePathD`), `assets.ts` (`reversePaths` metadata + `applyReversePaths`) | Exact command-level path reversal (C/S→absolute cubics with pre-reversal reflection, Q/T→absolute quadratics, arcs flip sweep, closed loops walk backwards from the pen's original end), applied at registration BEFORE sketch derivation + extraction — the page seam, the drawable index and the derived passes ride ONE reversed `d`. |
| **D1 the hand responds to direction** | `wb-page.ts` applier, `timing.ts` (`HAND_TILT_GAIN/MAX/BASE`, `handTiltDeg`) | The plan's `hand.angle` (computed since S64, serialized, never read) becomes a damped clamped wrist lean (0.3 × angle, ±24°, on the −32° base). Tip-anchored rotation — the pen stays ON the stroke through any lean. One formula, two riders (mirror-pinned). |
| **D4 authored speed** | `timing.ts` (`SceneScheduleOpts.durWeights`), `beat-plan.ts` (`AssetBeatMeta.durWeight` → `compileBeats`), `render.ts` + `wb-canvas.tsx` (one `assetMeta` build) | The `durWeight` metadata (declared W3, consumed by nothing) now rides the ONE fill-law weight in BOTH compile paths. Absent/×1 ⇒ byte-identical; window edges never move (pinned). |
| **D3 generated underlines** | `text-draw.ts` (`applyGlyphTextMode(…, {underline})`), `assets.ts` (`underline` metadata) | One underline stroke after the letterforms, geometry from the MEASURED run width, deterministic sag; drawn by the fill law after the word completes; the hand rides it. |
| **D5 handwriting default** | `whiteboard-planner.ts` (already glyph-mode for generated cards since S139) + the demo's glyph labels | Production handwriting = planner cards (existing) + glyph-mode label assets (demonstrated). The two-level honest fallback (per-text, per-asset) preserved. |
| **D6 genuineness receipt** | `timing.ts` (`drawingGenuineness`), `render.ts` (`WhiteboardRenderResult.genuineness`) | Every render STATES what was drawn progressively vs revealed (mask wipes / fades / traced remainders + `progressiveShare`). A scene that only reveals reports 0 — loudly. |
| **D7 board-true entry** | `timing.ts` (`handAt` entry clamp) | The pen's entry clamp rides the real board dims (1920 byte-identical, pinned; portrait/1:1 corrected). |
| **The glyph-seam sketch skip** | `sketch.ts` | Committed handwriting outlines skip the seeded retrace/hatch (the traced-skip law's own argument): a retrace TRIPLES dense handwriting's work items and overflows beat windows (found by the demo probe: a 21-contour title ballooned to 63 items); a hatch inside a 100px letterform is noise. Letters draw as written — pure, once. |

## 2. The tests (13 new contracts, suite 1084 → 1097)

D2 exactness (closed-loop cyclic reversal, S/T no-re-reflection, arc sweep
flip + relative/implicit input, `applyReversePaths` targeting, end-to-end
through `loadLibrary`), D1 (the lean law + applier mirror pins, plan-angle
direction distinctness), D4 (fill-law weight + window preservation +
byte-identity, compile path AND fallback), D6 (classification + share +
the reveal-only 0), D3 (measured-width geometry, letterform order,
determinism, middle anchor, library registration), D7 (portrait clamp +
1920 identity). Every law pins its additive-absent fallback beside its new
behavior.

**Gate results on this machine (final state):** typecheck PASS · lint PASS
(0/0) · unit 1097/1097 · whiteboard-trace 25/25 · whiteboard-placement
27/27 · whiteboard-compounds 55/55 · whiteboard-profiles 22/22.
**PASS.**

## 3. The demonstration (the directive's proof)

**Concept:** "How a film is made" — five narrated scenes: handwritten title
(+ generated underline) → script page → the director + connector arrow +
storyboard (the complex multi-object illustration: person with face/hand
details, three panels with internal details, arrows, caption) → asset cards
+ arrow → monitor/film card + closing handwritten phrase. All 16 assets are
ORIGINAL hand-authored SVGs (`scripts/wb-demo-assets.mts`), every one
through the W3 validator first; loaded through the same `loadLibrary` merge
the upload lane rides.

**Render:** the real product path — `renderWhiteboard` (chromium + ffmpeg,
the exact function the whiteboard job runs), real TTS narration WAVs
(house voice, measured clock + per-word anchors), the house music bed (the
library's own synthesizer expression), whiteboard SFX. Stage-resumable
harness (`scripts/wb-demo-genuine-stroke.mts`: `scene=N` / `assemble` /
`all`) — each stage is an engine seam, never a second implementation.

**Verification (all re-run on the final artifact):**
- ffprobe: 76.2 s, 1920×1080, 24 fps, h264 + AAC, 11.8 MB — **PASS**
- QC battery: 13/13 measurable lenses PASS (`cut-alignment` unmeasured —
  no expected-cuts data is passed by a doc-less render, the standing
  fail-closed shape) — **PASS**
- Genuineness receipt: **progressiveShare = 1.0 on all five scenes** — 177
  genuine strokes, 75 handwriting contours, 0 mask wipes, 0 fades,
  0 traced remainders — **PASS**
- Loudness: −16.5 LUFS integrated / −4.0 dBTP true peak (inside the −16
  window) — **PASS**
- Frame forensics (22 named timestamps, visually inspected): progressive
  strokes mid-draw with the hand tip ON the ink front; the hand visibly
  leans with direction (upright on downstrokes, tilted on bowls); pen lifts
  + inter-object travel (title → clapper crossing the board); letter-by-
  letter handwriting with the generated underlines; complex illustration
  constructed in deliberate order; narration-timed beats (the closing
  phrase rides its spoken sentence's window) — **PASS**
- NOT VERIFIED (honest): the human blind gate (≥3 scorers ≥4/5) remains
  PENDING — this session cannot fabricate human scorers; the automatable
  portion of the gate is green. Cross-machine x264 bit-determinism remains
  documented-not-chased (the frame PLAN is pinned deterministic; the
  W1 16:9 cross-run pin holds on this machine).

## 4. Defects the demonstration caught (and their fixes)

1. **Dense handwriting overflowed beat windows** — glyph contours ×3 (od/h
   derivations) blew past sentence windows and interleaved with the next
   beat's objects. Fixed by the glyph-seam sketch skip (§1), plus demo
   narration sized to the 250 ms/item floor law (measured by the schedule
   probe). **PASS** (all scenes' lastEnd < scene clock, with AND without
   anchors, raw AND normalized VO).
2. **The closing phrase drew past the board edge** — the first render
   placed the 560-unit label at 1.8 scale from x=1240; the final letters
   drew off-screen ("ready to shar" at the cut — caught by the frame
   forensics, exactly the inspection the directive demands). Fixed
   placement (1000, 750, ×1.5 → 1000..1840); re-rendered and re-verified.
   **PASS.**
3. **The 10-minute sandbox wall** — full one-shot renders are marginal
   under load; the harness gained stage-resumable modes riding the
   engine's own seams (`buildSceneSfxFile` exported for it — one SFX
   builder, never a second). **PASS.**

## 5. Limitations & future work (honest)

1. The beat-window fill law still has no overflow redistribution: a single
   beat window hosting more items than fit at the 120 ms floor spills past
   its window (the demo sizes text to the floor law; the residual risk is
   documented, the fix is a scheduling-policy slice — future work).
2. The camera is beat-level by policy (onset stability) — it frames beats
   and rests while the pen works, matching the references; stroke-tip
   tracking is deliberately not built.
3. Hand lean is damped (0.3 × tangent, ±24°), not full pose articulation —
   wrist/elbow animation would need a rigged hand (future work).
4. Traced raster remainders over the stroke budget still fade (labeled in
   the receipt) — genuine tracing of full rasters is the trace-budget
   lane's own roadmap.
5. The human blind gate (≥3 scorers ≥4/5) and the D4 portrait-utilization /
   D6 occlusion items of the excellence program remain open.
