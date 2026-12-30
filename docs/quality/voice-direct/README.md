# Installed local voice auditions — portability and scope

Studio's direct local narration worker and its older OpenAI-compatible HTTP
voice provider are separate transports. The latter expects a separately
running HTTP service. No service is needed for **Direct local** audition
in Voice Library and **Test installed local voice** in Settings → Voiceover.
Those controls do not alter the saved HTTP configuration, default narrator,
or any historical credentials. They support only the pinned Kokoro Michael
and Piper Joe voices, using their native worker pace.

For a self-hosted Linux Studio installation, provision the pinned Python
runtime and model files as described in [pinned offline narration setup](../kb04/narration-offline.md).
Set `IBISMUH_LOCAL_TTS_PYTHON` and `IBISMUH_LOCAL_TTS_MODEL_DIR` to the
operator-owned absolute executable and model directory paths **on the machine
running the Studio server/worker**, then restart that process. Choose your
own paths. No per-user home directory is assumed and no request can supply
an executable or model directory. The app does not download models or
switch to an external service. A hosted Studio server cannot see files
installed on a visitor's PC: the host must provision its own compatible
runtime or explicitly configure a separately authorized HTTP provider.

The current verified CPU workflow is Linux. Native Windows is not enabled
for this direct audition path (the existing worker depends on POSIX Python
resource accounting and environment); Linux/WSL2 or a Linux host is the
recommended route, not a claim of tested WSL compatibility. macOS
availability and pinned wheel/model/runtime compatibility must be separately
qualified before claiming support. CPU memory, package and model
requirements remain those documented for the pinned worker. No automated
installer or new platform support is asserted here.

The library labels each HTTP catalog entry unverified rather than ready,
and direct entries as files found/test needed or unavailable. File presence
is not runtime health: every actual audition rechecks the existing pinned
model hashes, package/runtime contract, PCM shape, sample rate and measured
receipt, rejects silent/malformed outputs, and returns the verified WAV.
Settings Test returns the exact measured model and WAV duration/sample rate
on success; errors are redacted, no paths are returned. Explicit direct
selection bypasses external adapters only for this bounded offline audition,
not for arbitrary voice/provider/model inputs or general legacy voiceover.
Story, local Classic and authored Slides continue using their existing
explicit local voice controls. No production routing is changed.

A shared rate bucket and a process-wide local worker lock prevent overlapping
auditions in the same Node process; the direct audition is one short
300-character segment at native pace, with a 45-second child deadline and
cancel support. No automatic retries, paid API or fallback. This is not a
global multi-host job scheduler or model-health monitor.

Tests use a disposable executable to exercise the existing subprocess/PCM
contract, including cancellation and concurrency; the fixture bytes are
artificial, not actual voice synthesis. They also point the real Python
worker at deliberately wrong model files and require hash refusal before
inference. Different temporary model roots and relative paths exercise
operator portability. Separate authenticated browser checks verify truthful
labels, direct/HTTP buttons, exact identity and conflicting override refusal,
and unchanged saved HTTP settings. Real speech quality is not inferred from
the synthetic fixture.


## Optional six additional installed Piper voices (separate root)

Use the exact pinned release b35e8d70c72a6e090b48d2886a80bce91d8a9593 with its original nested model/config/MODEL_CARD paths. The checked-in scripts/local-piper-extra-manifest.json is the single SHA-256 and identity manifest; no download runs from the app. Set IBISMUH_PIPER_EXTRA_MODEL_DIR to that absolute revision root (no trailing slash), separate from the existing Joe/Kokoro root IBISMUH_LOCAL_TTS_MODEL_DIR. All three files per selected model must be regular files, not symlinks; unconfigured/relative/missing roots and mismatched bytes refuse. GET checks presence only; each actual selected synthesis copies and verifies the model, config and card in private scratch, then loads only the verified copy. CPU runtime remains separately provisioned and pinned.

Mike, John, Kristin and LJSpeech are en-US, Alba en-GB, ClArTTS ar-JO (general Arabic speech only, not Qur’an recitation or tajwid assessment). Voice Library and legacy audition use exact local transport; native Story and authored Slides may select these extra voices. Classic remains Michael/Joe; ordinary native Slides and other unsupported lanes remain unavailable. Legacy generation/replacement remains explicitly refused. No default is switched, no HTTP endpoint or cloud fallback is introduced.

Review each exact pinned model card before redistribution or commercial use; the manifest records source/base licenses and attribution. Model cards are under each relativeDir from the manifest at https://huggingface.co/rhasspy/piper-voices/tree/b35e8d70c72a6e090b48d2886a80bce91d8a9593 . Alba requires attribution to the Edinburgh source and Hi-Fi TTS reader 92 Cori Samuel; ClArTTS requires attribution per its exact card; the Piper runtime is separate GPL-3.0+ software and is not bundled by Studio. Existing Joe and Kokoro identities, hashes and synthesis parameters are unchanged.
