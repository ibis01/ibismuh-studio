# AU03 — optional speech-first leveling (Story)

Opt in per single-track Story music approval. Existing mix is the default.
No automatic project changes, cue-mode change, or Classic/Slides behavior
change. The version marker is bound to the approval fingerprint and shared
preview/final mixer. A positive bed gain, enabled ducking, exact measured
narration receipt and usable local audio are required. Unmeasurable or
incompatible inputs refuse rather than silently fall back.

## Reproduction

`node --import tsx scripts/test-au03-speech-first-mix.mts` uses generated
nonmusical sine probes only. The real scoped service/route test
`scripts/test-au03-approval.mts` requires disposable migrated SQLite and
local fixture storage. Both are registered in the existing studio-artifact
battery. No TTS, external APIs, real music or complete video render.

Observed local results: legacy quiet speech was 13.919 dB below the bed
despite passing final loudness. Across quiet/normal/loud sources and
Subtle/Standard/Strong ducking, the new recipe yielded at least 16.459 dB
speech-over-bed and 6.343 dB bed recovery in synthetic speech gaps. Actual
decoded output had 288000 samples/channel at 48 kHz, final integrated
loudness -16.0 to -16.03 LUFS, and true peak below -12 dBTP. Actual
authenticated audition and final audio-only mix matched the tested two
second window within the existing AU01 tolerance (96000 samples/channel;
two actual runs had correlation 1 / 0.999909 and normalized RMSE 0 /
0.001315).
This is diagnostic evidence, not a claim of perceptual speech quality,
a universal ratio guarantee, or a full production video proof.

Authority fixture verifies legacy V1/V2 approvals, explicit recipe identity,
cross-tenant/Viewer/Classic refusal, revocation and zero jobs/usage/spend.
