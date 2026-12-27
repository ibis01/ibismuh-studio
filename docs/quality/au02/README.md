# AU-02A — bounded native Story scene-group sound

## Scope

Story with measured narration only. Off is the initial/default mode. The AU-01
single-track v1 approval remains supported without rewriting persisted rows.
V2 is a manual, explicitly approved two- or three-group soundtrack. Each group
has a measured starting beat, track, intended mood, intended energy and gain.
The first group starts at the first scene and the final one reaches the end of
the measured composition. No automatic music, generation or provider call.
The mood labels order existing track tags; desired energy is user intent, not
a measured audio feature. The chosen source starts at sample zero per cue.
Sources shorter than their cue plus transition refuse; V2 never implicitly loops.

## Authority and delivery

- Server compiles measured beat lengths to integer 48 kHz sample intervals.
  Each group is >=2s. Each internal boundary uses a 24,000-sample equal-power
  outgoing tail into the incoming source. No arbitrary triple overlap or
  unapproved extra bytes beyond the bounded cue program.
- Approval binds the existing project/organization, plan revision/fingerprint,
  measured narration receipt/source hash and exact duration to all cue controls,
  compiled groups and ordered individual track rights/byte receipts. Existing
  compare-and-swap and active-render protections apply. V2 requires actual
  local verified rights-cleared bytes for every chosen source.
- At preview/export (including resume), recompute the clock and revalidate each
  tenant, rights/expiry/byte fingerprint. Materialize local copies and rehash.
  No fallback or silent replacement. Render snapshot and export credits carry
  the complete cue/track receipts. Invalid source durations fail mix validation.
- The same audio-only mixer produces both native audition and final delivery;
  whole-program normalization occurs once before bounded preview-window trim.
  Cue bed must decode at the exact measured sample clock. Fade, ducking and
  loudness remain existing Story controls. Native Program Monitor is still
  narration-only; the approved mix audition is explicitly separate.

## Tests and limits

`npm run test:studio-artifact` includes existing AU-01 and a new AU-02 offline
instrumentation test with independent frequency projections (non-musical pure
tones only): three source segments, actual midpoint crossfade ratios, 432,000
samples, repeated mix correlation, loudness/peak, malformed group clock,
short source and cancellation refusals.

A separate local fictional-tenant browser/video receipt will be recorded only
after successful native execution using the existing authorized original bed.
That receipt is functional audio-program evidence, not cinematic visual
quality or multi-track artistic acceptance. Do not infer source diversity from
repeated selection of the same original recording.

Deferred: autonomous cue recommendation, measured musical energy/tempo,
arbitrary gaps/offsets, seamless loop planning, multi-lane enablement, visual
clock music-only, private whole-mix cache, synchronized Program Monitor and
sensitive-context opt-in. Rights or policy are never weakened to obtain a pass.
