# AUDIO VALIDATION REPORT

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

**Run binding:** artifacts from `validation/render-evidence/2026-12-06T13-27-58/` at HEAD `8cb08599b9c9d2aec319dfbf3966c0a110934905`; TTS attempt logs `validation/audio-tts-attempt.log` (attempt 1) and `validation/audio-tts-attempt-2.log` (deferred retry).

## Status legend
- **Implemented and tested / verified** — executed this pass, numbers captured.
- **Implemented but not independently verified** — executed locally; independent confirmation needs the named environment/reviewer.
- **Blocked by external provisioning** — cannot complete without an operator-provisioned resource; the failure stage is recorded, not hidden.

---

## 1. Real-provider TTS through final rendering — **BLOCKED BY THE SHARED POOL (attempted, honestly recorded)**

Two authorized attempts were made through the house budget seam (`aiCall("tts", …)` with bounded retries), per the prompt's "do not silently substitute synthetic audio" discipline:

**Attempt 1** (2026-12-06, `audio-tts-attempt.log`):
- **Provider/model resolved:** `active provider=zai model=(default) voice=jam speed=1.0` — the registry's default TTS adapter.
- **Configuration status:** the capability resolved through `getCapability("tts")`; the DB credential layer reported "no tenant context" (expected outside a job body in a script) and served the default.
- **Request + failure stage:** the REAL provider API call (`ZAI.createAudioTTS`) was made and returned **HTTP 429 — "Too many requests, please try again later"** from the provider endpoint itself. The house retry policy ran (2 attempts), then the budget seam **BLOCKED** the job with exit 3 — the script's documented 429-class defer discipline ("no hammering", S54).
- **Generated audio artifact:** NONE (the provider produced no bytes — hence **no charge, no duplicate-charge exposure**; the bounded-retry policy in `aiCall` is the duplicate-cost protection the prompt asked for, and the 429-class block is its first wall).

**Attempt 2** (deferred single retry after a cool-down, `audio-tts-attempt-2.log`): same provider resolution, same 429, same bounded block. **Per the repo's own discipline, no further attempts were made.**

**Verdict:** the real-voice end-to-end artifact remains **blocked by the shared TTS pool's rate limiting** — an external-provisioning/capacity matter, not a code defect (the provider resolution, request construction, retry policy, cost protection and honest failure stage all behaved as designed). The close-out is a single operator action: provision/authorize capacity, then run `scripts/wb-m7-final-proof.mts` WITHOUT `--synthetic-vo` (it is idempotent per scene).

## 2. The verified pipeline (receipted synthetic voice — labeled, never silent)

The whole audio chain ran FOR REAL end-to-end on the representative render, with the voice slot explicitly labeled `voiceMode: synthetic-slot` in the proof receipt (`final-proof.json`) and SYNTHETIC in every harness receipt line:

- narration-slot normalize → mix → music-bed ducking → measure-then-normalize → delivery — all through the shared audiomix contract.
- **Measured delivery loudness (representative render): integrated −15.99 LUFS (inside the −16 LUFS pass window), true peak −6.98 dBTP (≤ −1 target), LRA 3.5 — `lufsOk: true`, `tpOk: true`.**
- **Measured delivery loudness (complex render): integrated −16.0 LUFS (the target, hit exactly), true peak −6.34 dBTP, LRA 3.8.**
- A–V duration drift: 0.052 s (representative render); silent-tail detection: none on both whiteboard renders.
- Frame/audio integrity: 735/735 frames; AAC stream present and duration-matched.

These numbers verify the mixer's law **on real renders** — but they are synthetic-voice renders; the perceptual listening QA (does the VOICE sound right?) remains with the real-voice run and the human review.

## 3. Captions and synchronization

- The representative render produced captions (`scenes.srt` in the proof artifacts) through the captions lane, and the captions-state contract suite (`test:captions-state`) is part of the passing check chain.
- The per-word voice-anchor ladder (`asrAnchors: true`) ran on the production invocation; an OBSERVED LIMITATION is recorded: when the shared LLM/ASR budget pool is hot, the anchor ladder's provider call can hit the same 429-class cooldown (observed during harness development; the ladder's documented degrade path keeps the render alive on the estimator clock). This is a real operational finding for the quality backlog — the ladder's degradation is graceful, but its dependence on the shared pool under load deserves a scoped look in Phase E.

## 4. Music and sound-effect rights — **what the evidence establishes and what it does not**

- **The in-app bed library is ORIGINAL by construction:** every track in `ORIGINAL_LIBRARY` (`src/lib/ibismuh/music.ts`) is a procedural synthesis defined IN CODE (partials/cycle/LFO parameters), synthesized at render time by the app itself. No third-party recording is involved; there is no licensing question to evidence beyond the code itself (this is also why the harness/proof beds are synthesized). The uploaded-track path carries full rights metadata fields (license type, source URL, commercialUse, attribution, licenseEvidence, the V2.1 five-category rights record) and fail-closed admission walls — but **no third-party track was provisioned in this environment**, so **dated primary evidence for any third-party/uploader track remains NOT ESTABLISHED** and is recorded as such.
- Whiteboard SFX: synthesized cue layer (`whiteboardSfxCues` + `buildSceneSfxFile`) — same original-by-construction position.
- **Verdict:** commercial permissions for the BUILT-IN synthesized beds rest on the code-level provenance above (verifiable in-repo at any date); for uploaded/user tracks, the rights claim stays fail-closed pending dated primary evidence per upload — exactly the audit's framing.

## 5. Summary table

| Requirement (from the prompt) | Status |
|---|---|
| No silent synthetic substitution | **Verified** — synthetic slots are labeled in every receipt; the real path was attempted and blocked honestly |
| One authorized real-provider TTS job | **Blocked** — provider 429 (shared pool); failure stage recorded twice; owner action defined |
| Provider/model + authorization status recorded | **Verified** — zai / default model / jam @ 1.0 |
| Request + failure stage | **Verified** — HTTP 429 at the provider call, after house retries |
| Retry behavior | **Verified** — bounded (2 attempts), then defer; no hammering |
| Duplicate-charge protection | **Verified by construction** — bounded retries + 429 block produced zero audio bytes (nothing to charge); the `aiCall` budget seam is the wall |
| Generated audio artifact + hash | **Blocked** for real voice; **verified** for the receipted synthetic slots (hashes in the render receipts) |
| Final MP4 + hash | **Verified** — lane receipts bind them (RENDER_VALIDATION_REPORT.md) |
| Caption + synchronization checks | **Verified** — SRT produced; A–V drift 0.052 s; captions-state suite green |
| Loudness + true-peak measurements | **Verified** — −15.99 LUFS / −6.98 dBTP and −16.0 LUFS / −6.34 dBTP, both passing |
| Music/SFX commercial permissions with dated primary evidence | **Partial** — built-in beds: original-by-construction (code-level provenance, in-repo); third-party tracks: no evidence (none provisioned) |
| Listening QA (perceptual) | **Pending** — belongs to the real-voice run + the human blind review |
