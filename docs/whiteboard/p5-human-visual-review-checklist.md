# Whiteboard P5 — Human Visual Review Checklist

The structural and rendered-fixture batteries (test-suite PASS, the
`wb-runtime-p0` real-Chromium fixtures, the `wb-preview-parity` pixel
gate) prove the runtime's LAWS. They do not prove the render LOOKS right
— a passing TypeScript build or exit code zero is not proof of visual
quality. This checklist is the human review gate for the whiteboard lane's
production readiness. Review the rendered sample against each item and
record the verdict (PASS / FAIL / notes) in the release receipt.

**Sample to review:** a full W1-benchmark render (the parity harness
prints its MP4 path) plus at least one scene each with: genuine
multi-stroke drawing, marker text (browser-text wipe), glyph text
(handwriting contours), a fill reveal, and a carried-ink board clear.

## Hand anatomy and continuity

- [ ] The hand reads as ONE believable hand (five fingers, correct
      proportions, no duplicated or mirrored parts).
- [ ] The forearm/sleeve enters and exits the frame coherently — the hand
      never appears disembodied or clipped mid-wrist.
- [ ] The grip contacts the tool: marker/pencil/chalk tip and hand move as
      ONE rigid object (no sliding between grip and pen tip).
- [ ] Screen-space size is constant under camera zoom (G15) — the hand
      does not grow/shrink during pans or pushes.
- [ ] The wrist lean responds to stroke direction (D1) without reading as
      robotic full-tangent alignment.

## Tip lockstep and stroke authenticity

- [ ] The pen tip stays ON the ink front for every visible stroke — no
      lead, no lag, no teleport between strokes (the W7 pen-up travel
      crosses gaps in the air, lifted).
- [ ] Strokes genuinely progress (dash reveals along the path) — no wipes,
      fades, or pop-ins on genuine-stroke assets.
- [ ] Stroke order reads intentionally (endpoint-aware sequencing), not
      random.
- [ ] Pen-width breathing (S139) reads as marker pressure, not a pulsing
      gimmick.

## Hand absence during non-pen events

- [ ] NO hand during browser-text wipes (marker `<text>` reveals) — the
      text reveals as a wipe, handless.
- [ ] NO hand during fill reveals (`reveal_color`) when no pen is active.
- [ ] NO hand during object moves (`move_object`) when no pen is active.
- [ ] When a genuine stroke IS active, the hand rides it (the W8 pen-wins
      law) even if a fill/text event overlaps.

## Text policy

- [ ] Glyph-mode text is drawn as handwriting contours (real strokes, the
      hand present).
- [ ] Marker text reveals as a clean wipe with NO hand and no
      character-count positioning artifacts.
- [ ] The contact shadow never floats without the hand (the P5
      total-application fix).

## Runtime cleanliness (review on the LIVE preview, scrubbing by hand)

- [ ] Opening a scene at t=0 shows a CLEAN board — no future artwork,
      ever (the managed-hidden compose).
- [ ] Scrubbing BACKWARD returns the board to the exact earlier state —
      ink un-draws, text un-reveals, nothing sticks.
- [ ] Rapid scene switches / document edits during playback never show
      stale ink or cross-scene residue (the generation token).
- [ ] Replaying after the end resets cleanly.

## Preview/export parity

- [ ] The parity receipt (`validation/wb-parity/…json`) is GREEN for the
      reviewed revision, and the reviewed MP4 matches the live preview at
      the same timestamps by eye at three sampled moments.

## Honest-gap recording

Any FAIL or "reads wrong" note that is not a P0 fix goes into the release
receipt's known-limitations section with the timestamp and scene — never
silently dropped, never masked with a numeric score.
