# WB-03B §11 — the completion-behavior investigation

## Why the WB-03A benchmark retains the hand during its extended final hold

The retention is INTENTIONAL PARKING, not a scheduling or rendering defect:

* `timing.ts handAt`'s tail block glides the hand to `handParkPoint(end,
  width, height)` — a point offset below-right of the last stroke endpoint
  and CLAMPED INSIDE the board (`HAND_PARK_MARGIN = 130`). The P0-A law's
  own comment records the intent: "the tip is the anchor — the hand body
  extends up-left INTO the board, so the clamp keeps the visible hand on
  the canvas".
* `visible` stays `true` through every hold frame — the parked hand is a
  designed end-state (the scribe rests the pen on the board), not a stuck
  frame. The WB-03A schedule's 900ms nominal hold plus the scene's own
  duration surplus made the parked hand prominent in the benchmark's final
  seconds.

## The WB-03B policy (arm D)

The directed-production arm replaces on-board parking with the hand EXIT:

1. complete the final authorized stroke;
2. LIFT the marker (the phased travel law's anticipation phase);
3. glide OFF the board down-right (the arm's own side —
   `HAND_EXIT_TARGET = {dx: 620, dy: 420}`, x pushed past
   `width + HAND_EXIT_TIP_CLEAR` so the glide always crosses the hide line);
4. HIDE once the tip has cleared the board edge by
   `HAND_EXIT_TIP_CLEAR = 560` scene units (the art never
   paints left of the tip column unrotated; the clear covers the rotated
   lean) — `hand.visible = false`, phase "hidden";
5. hold the finished artwork 2–3s with NO stationary drawing hand.

The battery pins the behavior pixel-wise: the hold frame contains ZERO hand
pixels (diff vs the hand-suppressed render) and the finished artwork is
byte-identical across the arms. Arms A/B/C keep the parked hand (the
frozen-baseline behavior and the variable-isolation discipline); arm D
demonstrates the directed presentation.
