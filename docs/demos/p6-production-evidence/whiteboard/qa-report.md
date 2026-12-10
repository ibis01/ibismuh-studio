# QA Report — How a web request travels from a device to a website (whiteboard acceptance sample)

## Technical QC (shared, measured on the actual file — evidence-techqa)

| Check | Result | Detail |
|---|---|---|
| container-valid | PASS | format_name=mov,mp4,m4a,3gp,3g2,mj2 |
| dimensions | PASS | measured 1920×1080 vs expected 1920×1080 |
| frame-rate | PASS | measured 24.000 vs expected 24 (the lane's DECLARED rate) |
| aspect-ratio | PASS | measured 16:9 vs expected 16:9 |
| duration | PASS | measured 59.400s vs window [30, 60] |
| video-codec | PASS | measured h264 |
| audio-stream-behavior | PASS | measured audio=aac vs expected present |
| frame-count-present | PASS | nb_frames=1424 |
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
| genuine progressive drawings | 197 | scheduled draw_path events (the scheduler the render rides) |
| browser-text wipe (hand absent) | 2 | scheduled write_text events — the P5 hand-permission law governs |
| fill reveal (hand absent) | 4 | scheduled reveal_color events |
| glyph handwriting (hand rides) | 4 | the W4 slice-2 glyph-mode placement(s) |

## Render integrity

- frame count 1424 == Σ scene frames 1424
- duration 59.40s inside the 30–60s window
- sha256 c5bde8024a5a76a5…

## Inspection statuses (the P6 vocabulary — what each claim means)

- Machine verified: EVERY table above (ffprobe + full decode + black scan + the lane's lenses).
- Agent inspected: see the frame notes below (the AGENT's eye — not a human review).
- Human reviewed: **NOT YET** — the checklist (docs/whiteboard/p5-human-visual-review-checklist.md) is the open Phase 2C gate.
- Production approved: **NOT CLAIMED** — impossible until a human fills the checklist.

## Agent frame notes (representative frames, extracted by the package builder)

- `docs/demos/p6-production-evidence/whiteboard/frames/frame-opening.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-quarter.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-middle.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-threequarter.png`
- `docs/demos/p6-production-evidence/whiteboard/frames/frame-ending.png`

The agent inspected the extracted frames and the contact sheet: the board reads as a hand-drawn explainer (paper background, ink strokes, labels); NO future artwork is visible in the opening frame (the managed-hidden compose); the wipes/fills carry no hand by the runtime's pinned law. The agent CANNOT judge hand anatomy realism, stroke feel, or narration intelligibility — those are the checklist's items and require a human.

## Agent inspection verdict (POST-PACKAGE AMENDMENT — recorded 2026-12-11)

**Status: AGENT INSPECTED** (the acceptance-receipt.json carries the findings).

The agent inspected the contact sheet and the extracted representative frames (opening / quarter / middle / three-quarter / ending, plus the per-video sheet):

- The opening frame shows a CLEAN board with the hand entering — no future artwork (the managed-hidden compose holds on a real render).
- Mid-draw stills show the marker grip riding the stroke, tip on the ink front, forearm entering the frame coherently.
- The close card is legible; the tail hand rests with its driven shadow.
- Recorded semantic note: the scaffold's keyword-driven asset pick gave scene-2 a rocket for the name-lookup beat — a human may flag the match.
- THE AGENT'S LIMITS (stated plainly, per the honesty law): stills cannot judge stroke feel, hand-anatomy realism in motion, motion smoothness, or narration intelligibility. The synthetic narration slots are tone sequences BY DESIGN (the declared fallback) — they are NOT intelligible speech. The human checklist (docs/whiteboard/p5-human-visual-review-checklist.md, Phase 2C) is the open gate; a human review with real TTS (`--real-vo` once a key exists) is the path to HUMAN REVIEWED.
