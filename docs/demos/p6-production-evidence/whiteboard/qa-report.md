# QA Report — How a web request travels from a device to a website (whiteboard acceptance sample)

## Technical QC (shared, measured on the actual file — evidence-techqa)

| Check | Result | Detail |
|---|---|---|
| container-valid | PASS | format_name=mov,mp4,m4a,3gp,3g2,mj2 |
| dimensions | PASS | measured 1920×1080 vs expected 1920×1080 |
| frame-rate | PASS | measured 24.000 vs expected 24 (the lane's DECLARED rate) |
| aspect-ratio | PASS | measured 16:9 vs expected 16:9 |
| duration | PASS | measured 44.708s vs window [30, 60] |
| video-codec | PASS | measured h264 |
| audio-stream-behavior | PASS | measured audio=aac vs expected present |
| frame-count-present | PASS | nb_frames=1072 |
| full-decode-clean | PASS | decoded 0 frames, no errors |
| unexplained-black-frames | PASS | 0 black window(s) (tolerance 0) |

**Tech-QC verdict: PASS** — machine verified.

## Lane-specific QC (whiteboard container lenses)

| Check | Status |
|---|---|
| playable | pass |
| av-sync | pass |
| black-frames | pass |
| frozen-frames | pass |
| aspect | pass |
| loudness | pass |
| true-peak | pass |
| loudness-range | pass |
| dead-air | pass |
| static-shots | pass |
| flicker | pass |
| stutter | pass |
| cut-alignment | unmeasured |
| tail-fade | pass |

No audio findings.

**Lane-QC verdict: PASS** — machine verified.

## Content-element law (the acceptance sample's required classes)

| Required element | Count | Evidence |
|---|---|---|
| genuine progressive drawings | 263 | scheduled draw_path events (the scheduler the render rides) |
| browser-text wipe (hand absent) | 1 | scheduled write_text events — the P5 hand-permission law governs |
| fill reveal (hand absent) | 4 | scheduled reveal_color events |
| glyph handwriting (hand rides) | 5 | the W4 slice-2 glyph-mode placement(s) |

## Render integrity

- frame count 1072 == Σ scene frames 1072
- duration 44.71s inside the 30–60s window
- sha256 54c874f3eedc2054…

## Inspection statuses (the P6 vocabulary — what each claim means)

- Machine verified: EVERY table above (ffprobe + full decode + black scan + the lane's lenses).
- Agent inspected: DONE — see the frame notes below (the AGENT's eye — not a human review).
- Human reviewed: **NOT YET** — the checklist (docs/whiteboard/p5-human-visual-review-checklist.md) is the open Phase 2C gate.
- Production approved: **NOT CLAIMED** — impossible until a human fills the checklist.

## Agent frame notes (representative frames, extracted by the package builder)

- `docs/demos/p6-production-evidence/whiteboard/frames/frame-opening.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-quarter.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-middle.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-threequarter.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-ending.png`

**The P6 style re-audit (2026-12-11, after the first sample's human feedback "not close to VideoScribe/Doodly"):** the acceptance render was REBUILT — the fixes and the frame-level verification:

1. **The scribe pace law** (`timing.ts`): the pen now flows WITHIN an element (44ms contour lifts) and travels BETWEEN elements (130ms); the compression floor rides 0.42 with a 96ms absolute floor (was a uniform 130ms lift + 260ms raw floors everywhere). The opener's 81-stroke title completes in ~9s instead of ~15s.
2. **The web vocabulary** (`whiteboard-planner.ts` KEYWORD_PICKS): device/browser/click/link → computer-screen, dns/domain/lookup/translate → magnifier, router/hop → wifi-waves, request/response → envelope-mail, address → map-scroll, page → receipt-paper, paints → brush-paint. The first sample's "DNS lookup" scene boarded a rocket, a clock and a check-badge because no rule claimed a web word; the fallback cycle stamped generic icons.
3. **The measured chip seat** (the scaffold's `seatKeywordChip`): the written caption seats BELOW the scene's real icon union (above when the board is full) — the first sample's caption crossed the clock's circle in board space.
4. **The hand-written close card** (`trimEllipsis`): the U+2026 ellipsis was not in the 95-glyph table → `measureGlyphWidth` returned NaN → the card silently lost glyph mode and its takeaway rode as a handless marker wipe. ASCII "..." keeps the hand on the text.
5. **The completion law** (`beat-plan.ts compileBeats`): the old clamp bounded event DURATIONS but not STARTS — one overflowing beat marched every later event past the final frame and the renderer DROPPED it (the first sample's closer never drew its icons; the close card was still "writing" at the cut). A beat whose floored content cannot fit its window now compresses to FIT. Verified: the closer renders all four placements.
6. **The whole-video anti-repeat**: the closer re-boarded the opener's suitcase; every primary now joins the exclusion set (the G9 topic anchor stays senior).
7. **The honest address stamp**: the DNS payoff (`= 192.0.2.146`, RFC 5737 documentation space) rides as the ONE deliberately-exercised browser-text wipe — the hand is law-bound absent for exactly that element (the P5 law).

Frame verification (13-still sweep + the package frames + contact sheet): the title, both scene chips and the close card are written BY THE HAND; the boards are collision-free; every scene's placements render; the final board shows the complete close card + monitor + brush + "Idea" note. The agent CANNOT judge hand anatomy realism in motion, stroke feel, or narration intelligibility — those are the checklist's items and require a human (Phase 2C).
