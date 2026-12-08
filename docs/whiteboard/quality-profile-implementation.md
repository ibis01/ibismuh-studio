# The whiteboard quality profiles — the premium tier implementation report

**Date:** 2026-12-08
**Spec:** `Raising Ibismuh Studio to VideoScribe/Doodly-standard whiteboard video` (the VideoScribe/Doodly-standards engineering brief)
**Scope:** spec implementation steps 1–8 — the versioned quality-policy layer, the premium hand system, authored stroke pressure, handwriting variants, natural timing, deliberate camera, rhetorical accents, and the acceptance battery + blind-gate score axis.
**Law held:** every change is ADDITIVE — a project without the `qualityProfile` stamp renders byte-identically (proven on the real renderer, below).

---

## 1. What shipped (per spec step)

### Step 1 — the versioned quality-policy object (`quality-profile.ts`, NEW)

- `WHITEBOARD_QUALITY_PROFILES`: the closed three-tier roster —
  **`whiteboard-legacy-v1`** (every law off; the byte-identical baseline the
  blind kit scores against), **`whiteboard-standard-v1`** (the low-risk
  subset: ink-aware parking, contact shadow, camera arrival holds — no
  line-geometry, glyph or timing change), **`whiteboard-premium-v1`** (all
  thirteen laws).
- Thirteen laws, one closed set (`WhiteboardQualityLaws`): tangent
  orientation, pose families, eased travel, ink-aware park, contact shadow,
  payload occlusion, pressure profiles, glyph variants, micro-pauses,
  minor-prop fast reveal, camera arrival hold, camera distance travel,
  rhetorical accents.
- `project.qualityProfile` — the additive stamp (the `motion` field's
  parse law). Absent = absent; an id outside the roster is a validation
  ERROR (authored intent honored or refused, never silently degraded).
- The quality record (`buildWhiteboardQualityRecord`): profile id, policy
  version (`wbq-v1`), timing/hand/camera sub-law versions, FNV-1a
  **asset-manifest hash**, output dims, and the explicit `lawsOn` list —
  the spec's explainability fields; a frame change is attributable to the
  layer that moved.

### Step 2 — the premium hand system (`timing.ts`, `wb-page.ts`, `render.ts`)

- **Stable tangent** (`stableStrokeAngle`): the orientation rides an
  arc-length NEIGHBORHOOD estimate (± clamp(total·5%, 10–34) units), not
  the single noisy chord; the neighborhood SHRINKS near corners
  (`cornerDeg: 42`) so a deliberate direction change is not smoothed away.
  Also returns the neighborhood curvature — the pose-family input.
- **Pose families** (`handPoseFamily` / `HAND_POSE_FAMILIES` /
  `premiumHandTilt`): horizontal / vertical / diagonal / tight classes
  select the wrist response (gain + clamp) from the tangent class +
  curvature; parked and eraser hands keep the aesthetic base. The FINAL
  rotation ships in the frame payload (`FrameHandState.tiltDeg`) — the
  applier consumes the plan's number verbatim, no second formula.
  HONEST v1 scope: the art library exposes one silhouette per pose
  (`HAND_TIPS` in assets.ts is the reserved seam), so families modulate
  the WRIST RESPONSE — art-level families need new hand assets (named, not
  hidden).
- **Phased pen-up travel** (`premiumTravelState`): anticipation lift →
  eased arc (with the signed lateral bulge) → braking (the ease's
  deceleration half) → settle. Endpoints exact; every phase joint
  value-continuous; short moves compress phases and halve the lift (the
  direct route stays, acceleration and braking stay).
- **Ink-aware parking** (`handParkPointAvoiding`): the tail park clears
  the finished-ink bounds AND the payload rects; the four quadrants are
  tried in a deterministic order; the default wins when every quadrant is
  blocked (honest best effort — no teleport, no off-board park).
- **Payload-safe occlusion** (`payloadDetourBulge` + `payloadRectsBefore`):
  payloads = recently completed WORDS + emphasis-role strokes; a pen-up
  route crossing a payload rect detours AWAY from its center; routes too
  short to detour keep the direct line (a brief crossing beats a teleport).
- **Contact shadow**: an ellipse in the compose markup ONLY when the law is
  on (`hand-shadow`), positioned by the applier with the same screen-space
  law as the hand size (÷ camera.scale), opacity ceiling 0.12 — a depth
  cue, never a lighting system. Verified in the rendered frames.

### Step 3 — role pressure profiles (`PRESSURE_PROFILES` + the applier)

Seven deterministic width curves — contour (light start → stable middle →
tapered finish), label, arrow (near-uniform), emphasis, fill, hatch, od —
bounded to [0.65, 1.35]. One table, two riders (timing.ts + the applier's
embedded mirror, the `PEN_WIDTH_BREATHE` pattern), pinned by the battery.
The role registry rides the setup pass (`window.__wbRole`, built from the
SAME assetRoles the hand poses ride); derived `-h`/`-od` passes keep their
own narrower profiles. OFF = the legacy breathe law, byte-identical.

### Step 4 — handwriting variants (`wb-page.ts applyGlyphVariants`)

Compose-time surgery on glyph-outline paths only (`-g<i>-<ci>`), seeded by
the PLACEMENT identity — the same phrase on two placements varies
differently (per-occurrence), while every render of the same project is
byte-identical. The baseline drift rides the glyph INDEX (a wave down the
line); the jitter rides the hash; both bounded inside the legibility
budget (≤ ~2 scene units — sub-2px at 1080p, far inside the 9px tip-cover
radius). OFF = byte-identical compose.

### Step 5 — natural timing (`beat-plan.ts`)

- **Micro-pauses** (`MICRO_PAUSE_MS 240`, budget ≤ 2/scene): placed at
  MEANINGFUL points only (before the beat's key label, before its mark);
  the time is borrowed from the beat's other between-item gaps (compressed
  to a 60ms floor) so the window span survives — never a per-stroke freeze.
- **Minor-prop fast reveal** (`MINOR_PROP_COMPRESS 0.55`,
  `MINOR_PROP_MAX_MS 700`): fx marks + emphasis-role strokes compress
  (weight × and duration ceiling) — minor props never consume the
  payload's ms; the beat's own MARK stays full.
- **`rhetorical` is finally consumed**: the rhetorical accent policy
  (`RHETORICAL_MARK_RULES` — claim/conclusion → check, mechanism/comparison
  → arrow) fires only from assets the beat already carries, under the
  one-accent-per-scene budget. Laws off ⇒ the S147 narration-evidence rule
  alone, byte-identical.

### Step 6 — deliberate camera (`camera-director.ts`)

- **Distance-derived travel** (`CAMERA_TRAVEL_BASE_MS 520`,
  `+420/1000 units`, `+900 per 0.3 zoom`, cap 1400): a move's duration
  reads at its own magnitude, not at whatever window exists.
- **Post-arrival hold** (`CAMERA_POST_ARRIVAL_MS 300`): the arrival
  completes a hold before the beat's pen lands when the window allows
  (else the legacy rest-at-onset stays) — the camera settles, THEN the
  writing starts.
- The stable-writing law (onset-stability) is unchanged and now also holds
  for the premium keys. The hand-travel-corridor staging lint is DEFERRED
  (honest open item — the actual occluder, the hand, is protected plan-side
  by the payload detour; the corridor check is a planner lint, not camera).

### Step 7 — accents: covered by the rhetorical policy in step 5. SFX already
ships (`sfx-plan.ts`: pen-stroke/pen-stop/page-turn/pop, mixing below the
−16 LUFS narration contract, `sfxOn` default OFF — the spec's conservative
default stands).

### Step 8 — acceptance battery + blind gate

- **`scripts/test-whiteboard-quality-profile.mts`** (53 pins, wired into
  `npm run check`): registry, validator law, additivity (byte-identity),
  stable tangent, pose families, phased travel (endpoints exact, joints
  continuous, NON-linear speed profile), payload detour + ink-aware park,
  pressure bounds/distinctness/taper + the applier mirror, glyph-variant
  determinism/bounds, micro-pause budget + span survival, minor-prop
  ceiling, rhetorical accent budget, camera floor/cap/hold, shadow markup
  law, premium payload law, tip-on-ink lockstep, integrated park
  relocation, and the blind 1–5 score axis.
- **Blind gate 1–5** (`blind-review.ts`): optional integer 1–5 `score` on a
  vote (refused, never clamped), `BLIND_SCORE_FLOOR = 4`, per-criterion
  `meanScore`/`scoreVerdict`, receipt `scoreOverall`, and the overall rides
  BOTH axes (a below-floor mean fails the receipt even with binary passes
  — the spec's "premium that loses on hand realism must not ship" law).
  Scoreless kits keep the legacy binary semantics exactly.
- **`scripts/wb-ab-frame-hash.mts`** — the frame/MP4 A/B probe (a
  regression triage tool: isolates a frame-plan change from an
  encoder-build difference).
- **`scripts/wb-premium-proof.mts`** — the premium render proof (below).

---

## 2. The proofs

### Legacy byte-identity (the frozen law)

- `npm run test` (the 1,150-pin unit battery): **1,150 passed, 0 failed** —
  including the W7/P0-A hand pins, the camera policy pins, the W1 freeze
  hashes and every source pin.
- `npm run test:whiteboard-quality-profile`: **53 passed, 0 failed**.
- `npm run lint`, `npm run typecheck`: clean.
- The REAL-renderer A/B (this machine, same chromium/ffmpeg): the frozen
  P2-0 16:9 definition WITHOUT the stamp renders MP4 sha256
  `6317c8dbc0cf57132b605ccf36dfafaad633e413ad742391b043e7ae38a6c192` on
  BOTH the clean HEAD tree and the quality-profile working tree —
  **byte-identical**. (The committed baseline `19b3eb81…` was computed on a
  different encoder/browser build; cross-machine MP4 divergence is the
  documented x264 reality — the A/B probe now isolates it from a real
  regression. CI re-pins the baseline on the CI image.)

### The premium frame change (intentional + attributable)

- The SAME definition stamped `whiteboard-premium-v1` renders MP4 sha256
  `bb18596c3d496c6a2598ebf9c7e41b298c7fe6fa2051f48e901d8f8a983cb98f`
  (9.28 MB, 47.0s, 1920×1080@24) — receipt:
  `validation/wb-premium-proof/receipt.json` (gitignored evidence dir;
  the receipt's fields + hashes are recorded here).
  - profile `whiteboard-premium-v1`, policy `wbq-v1`
  - timing `timing-naturalist-v1`, hand `hand-library-g2-v1`,
    camera `camera-policy-g8-v1`
  - asset manifest `bd66d80c`, 1920×1080 @ 24 fps
  - lawsOn: all thirteen
- Visual frame check (extracted PNGs): the contact shadow renders under
  the hand; the tip stays locked on the active stroke; the pose/tilt law
  responds to direction; the board framing holds.

### Honest open items

1. **Art-level pose families** need new hand assets (wrist-response
   families only in v1 — the `HAND_TIPS` seam is reserved).
2. **Camera hand-corridor staging lint** deferred (the hand-side occluder
   is protected plan-side; the corridor check belongs to the planner).
3. **The blind human gate remains PENDING** — the machinery now carries
   1–5 scores with the ≥4/5 floor, but no scored human session has run
   (the standing release blocker, honestly recorded; never fabricated).
4. Output-size damping of the wobble amplitude is not wired (the wobble
   is seeded, length-proportional and role-aware at the sketch pass;
   delivery-size conditioning needs a delivery-profile consumer seam).
