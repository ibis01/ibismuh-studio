# Phase 2 — the professional multi-track timeline: the rail, the eight lanes, one projection (2026-12-05)

**Program:** Whiteboard Engine — from the existing genuine-stroke architecture to professional
production quality · **Repository:** `ibis01/ibismuh-studio` · **Base:** `88adb8f` (Phase 1's exit,
main) · **Scope:** the three-column pro workspace, the eight lanes riding the EXISTING projection
seam, the single data source, accessibility.

## 1. What landed

| Piece | File(s) | What it does |
|---|---|---|
| The EIGHT-lane projection | `preview-lanes.ts` | `projectLanes8` — ONE pure projection of the assembled timeline (the client DTO mirror and the internal type satisfy the same structural read): the original three lanes (video/voice/captions) keep their exact shapes; the five NEW strips project what S2–S7 already persisted — **music** (the doc-level bed, doc-spanning, absent when the doc ships true silence), **sfx** (a chip only where a kind exists; the ambience rides), **camera** (authored keys vs the muted auto), **grade** (the look's signature vs muted classic), **title** (the overlay text or nothing). `projectLanes` stays byte-identical (the additive law). |
| The pro rail + strips | `timeline-studio.tsx` | The lanes region is now TRACK-MAJOR: a rail of eight labels with eye toggles beside eight strip rows over ONE shared ruler + playhead. The video strip keeps the drag-reorder + trim (the DnD machinery lives here and only here); the voice strip keeps the waveform, the fades and the razor's speakable band; the five projection strips route the click to the scene the inspector already edits — **the lanes never mutate** (one writer per field: the inspector and the existing handlers). SceneClipRow split into `VideoClipCell` + `VoiceClipCell` (the elements moved to their own tracks, no behavior removed). |
| The single data source | both | No second model, no copied state: every strip clip reads the doc's own windows and fields through the projection; the rail's eye toggles are a CLIENT view preference (hidden strips stay projected — the data never moves). |
| Accessibility | both | The rail: `role="group" aria-label="Timeline tracks"`, each toggle `aria-pressed` + a spoken label ("Hide the SFX lane"). Each strip: `role="group" aria-label="… lane"`. Every chip: a real button with an aria-label ("SFX sting — select this scene") and a title. The music clip is deliberately NON-interactive (the pick is doc-level — the toolbar's S7 select owns the edit; a dead click would be a lie, so it is a labeled projection, not a button). |
| The battery | `scripts/test-timeline-lanes.mts` (NEW, `test:timeline-lanes`, in the check chain) | 8 pins: the shared windows (every lane rides the SAME windows projectLanes reads), each projection's honesty (no invented bed; chips only where the doc carries a field; muted auto/classic told honestly), the DTO mirror (both envelopes project identically), determinism, and `projectLanes`'s byte-stability. |
| The source pins | `scripts/test-unit.mts` | The 2026-12 density law's pin refreshed against the new structure (the same law: the strip sizes to its rows, no flex-1 ABSORPTION — the flex-1 the strips container now carries is the HORIZONTAL rail distribution, a different axis; the pin's substring holds verbatim) + three NEW pins (the rail's aria law, the one-projection law, the client-only toggle law). |

## 2. Batteries and gates (this exact tree)

| Gate | Result |
|---|---|
| `npm run test:timeline-lanes` (NEW) | **8 / 8 PASS** |
| Unit battery | **1150 / 1150 PASS** (the refreshed density pins + the three new ones) |
| responsive-layout 18/18 · ui-events 7/7 · data-states 16/16 · render-cta 14/14 · typography-scale PASS (616 files) · lane-drift 9/9 | ALL PASS |
| typecheck + lint | 0 / 0 |

## 3. The browser receipt (agent-browser, the repo's law)

Dev server on a scratch port (3100), the REPO-LOCAL SQLite per the documented law, a fresh
account through the real register API, the seed-walk project (no AI calls, no art — the honest
empty tiles), the timeline assembled through the real POST /assemble:

- **1440×900** — the studio reads as designed: header rows, the bounded tuning strip, the preview
  + transport, and the EIGHT lanes: the rail (Video · Voice · Music · SFX · Captions · Camera ·
  Grade · Title, each with its eye toggle) beside the strips — 4 video clips with durations and
  transition chips, 4 voice clips with levels, the SFX chip exactly where the seed carries a pick
  ("SFX sting" on scene 3), the camera/grade chips reading their muted truths ("camera — auto",
  "grade — classic"), the Music/Captions/Title strips HONESTLY EMPTY where the doc carries
  nothing. ONE ruler + playhead spans all eight. The deck flows under the lanes (no void).
- **Interactions** — the SFX chip click selected scene 3 in the inspector (the projection routes,
  it does not mutate); the eye toggle hid the SFX strip (aria-pressed=false, 7 strips) and
  restored it (8 strips) — client state only.
- **1100×800** — the strip stays one bounded horizontal plane; the rail holds.
- **390×844** — the stacked layout: the rail beside the horizontally-scrollable strips, every
  clip reachable, `scrollWidth 390` (no page overflow), the deck flows.
- **Console/page errors: ZERO** across every step; no hydration mismatches.

## 4. What remains honest

1. The strips are PROJECTIONS by design: the five new lanes do not introduce new edit surfaces —
   they visualize what the doc carries and route to the existing editors. New in-lane editing
   (dragging a grade chip's bounds, per-scene music automation) is future scope with its own
   mutation contracts.
2. The human blind votes stay PENDING (the honesty law — carried into Phase 4).
3. The whiteboard lane's own doc (the engine's project) stays the execution truth; the timeline
   contract reads only the clock (the tracks.ts law, unchanged).

## 5. Phase 2 exit gate

| Criterion | Status |
|---|---|
| The three-part workspace (rail · strips · inspector) | **PASS** |
| Eight lanes riding the existing projection seam | **PASS** |
| Single data source (one projection, no copied state) | **PASS** |
| Accessibility (roles, labels, aria-pressed, honest non-interactive projections) | **PASS** |
| Zero behavior removed (drag/trim/fade/razor all survive on their own tracks) | **PASS** |
| Regressions green (1150 unit + 6 UI suites + the new 8) | **PASS** |
| The browser receipt at three widths, zero console errors | **PASS** |

**PHASE 2 EXIT GATE: PASS.** Phase 3 (the hand/eraser/camera/pacing frame-evidence pass) may begin.
