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
- sha256 c2ec0f45d3a68a61…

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
