# SND01 — explicit original scene ambience (Story only)

## Scope

- Reuse the existing procedural non-musical wind and rain noise recipes; no melody, sampled recordings, providers, voice generation, external media fetching, or new music.
- Off by default; one selected sound per currently approved visual scene, gain capped at 0.12 linear. Current policy must be standard; sensitive history remains sound-off.
- An explicit save verifies the current visual, measured narration, revision, tenant, and source rights/bytes before approving. A first approved selection may materialize the finite original 60-second PCM source once; subsequent approvals and workers verify and reuse that exact private catalog asset. Missing or changed bytes refuse rather than regenerate silently.
- Source, compiled sample windows, user approval and current plan/receipt fingerprints persist independently from AU01/AU02 music. Additive nullable columns preserve old rows and no-sound snapshot/idempotency identity.
- Shared audio mixer combines raw narration, optional approved music, and bounded nonoverlapping scene ambience before one final normalization pass. Existing no-sound branch remains unchanged. Audition renders the same whole approved mix, then returns a bounded exact decoded sample window, never independent window normalization.

## Verification

`npm run test:snd01-story-sound` runs the focused exact PCM mixer/refusals and actual SQLite catalog/approval/queue binding/reclaim tests, including original procedural wind/rain fixture generation. No provider credentials/accounts are required.

`scripts/snd01-native-proof.mts` is an explicit local harness requiring the prior authorized KB04 bridge source archive, exact existing Kokoro narration excerpt, previous approved A visual reference, a disposable local SQLite database/file storage, and Chromium. No fixture asset binaries are committed here. It drives actual editor controls, saves explicit scene sound approval, captures responsive UI, persists across reload, uses the native audition route, and normal worker MP4 download. It compares prior-sound-off and ambience-on decoded frame timing/visuals, unchanged SRT and narration source, decoded loudness/peak and preview sample parity.

The local engineering fixtures are not a new documentary or a human listening acceptance. The conservative sound gain and ducking are intentionally subtle; audience/user judgment remains essential. No publication or paid provider calls are part of this milestone.
