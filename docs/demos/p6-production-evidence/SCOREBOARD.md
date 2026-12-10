# P6 Production-Evidence Scoreboard

- **Maintained:** 2026-12-11 · at commit `7d4d645e` + the P6 Phase 1/2 work
- **The vocabulary is the P6 prompt's, exactly:** NOT STARTED / IN PROGRESS / BLOCKED / FALLBACK RENDERED / RENDERED / MACHINE VERIFIED / AGENT INSPECTED / HUMAN REVIEWED / PRODUCTION APPROVED
- **The law:** a lane may be called production-ready only when its intended workflow has a real rendered sample, technical validation, lane-specific QC, appropriate human review, and an honest limitations receipt. A fallback render is evidence the declared degradation path works — never that the intended provider-backed capability is production-ready. No lane is promoted without the corresponding evidence.

| Lane | Implementation | Intended MP4 | Fallback MP4 | Technical QA | Agent inspected | Human reviewed | Parity | Provider status | Final status |
|---|---|---|---|---|---|---|---|---|---|
| whiteboard | FULL (all seams + P5 runtime laws) | **RENDERED** — the P6 acceptance sample 59.4s @1080p/24 (`docs/demos/p6-production-evidence/whiteboard/final.mp4`) | narration = DECLARED synthetic slots (no TTS key) | **MACHINE VERIFIED** (shared tech-QC + lane container lenses + 21-check runtime battery + 46/46 golden harness) | **AGENT INSPECTED** (frames + sheet; limits recorded) | NOT STARTED — checklist open (Phase 2C) | **MEASURED** (preview≡export, 30/30 codec band) | LLM planner + TTS **BLOCKED** (no key) | **AGENT INSPECTED** |
| graphics2d | FULL | RENDERED — committed golden 4s @1080p/24 (smoke scale) | — | MACHINE VERIFIED (s123 proof + design-system) | NOT STARTED | NOT STARTED | NOT VERIFIED | zero-AI by law (no invented claims) | RENDERED |
| classic | FULL | RENDERED — committed golden 8.9s @1080p/30 (smoke scale) | — | MACHINE VERIFIED (benchmark + compositor arm) | NOT STARTED | NOT STARTED | NOT VERIFIED | narrative-coherence provider-gated (declared) | RENDERED |
| story | FULL | RENDERED — committed golden 14.8s @1080p/30 (smoke scale) | — | MACHINE VERIFIED (continuity + genre) | NOT STARTED | NOT STARTED | NOT VERIFIED | ai-painted-art provider-gated (declared) | RENDERED |
| character | FULL (rig batteries; storyboard fallback declared) | RENDERED — committed golden 3s @270p/24 (smoke scale) | storyboard-fallback DECLARED in the lane contract | MACHINE VERIFIED (rig/k1 batteries) | NOT STARTED | NOT STARTED | NOT VERIFIED | rig-provider path needs the §13.8 cost decision | RENDERED (smoke scale) |
| slides | FULL | RENDERED — committed golden 6s @480×854/24 (smoke scale, 9:16) | — | MACHINE VERIFIED (benchmark) | NOT STARTED | NOT STARTED | NOT VERIFIED | progressive-reveal provider-gated (declared) | RENDERED |
| advertisement | FULL (engine battery incl. real golden render) | RENDERED — real golden 10.3s @1080p/30 (re-rendered by `test:advertisement-engine`; validation/ is gitignored — receipt rides CI logs) | — | MACHINE VERIFIED (15/15 battery) | NOT STARTED | NOT STARTED | NOT VERIFIED | zero-AI by law | RENDERED |
| podcast | FULL (engine battery incl. real golden render) | RENDERED — real golden 12.9s @1080p/30 (re-rendered by `test:podcast-engine`) | waveform-absent DECLARED (the honesty law) | MACHINE VERIFIED (13/13 battery) | NOT STARTED | NOT STARTED | NOT VERIFIED | waveform honesty law (absent WAV = declared) | RENDERED |

**Honest reading of this scoreboard (what it does NOT claim):**
1. `RENDERED` per-lane goldens are ENGINE-PROOF samples through the real seams — most are smoke-scale fixtures, not production-shaped briefs. The production-shaped per-lane samples (P6 Phase 3) are the next evidence tier.
2. `Agent inspected` / `Human reviewed` are EMPTY for 7 of 8 lanes — no visual review has happened beyond the whiteboard acceptance sample, and NO lane has a human review.
3. Parity is MEASURED only for whiteboard; the other lanes' parity work is P6 Phase 4.
4. Every provider-gated criterion is DECLARED un-measured, not silently passed. `PRODUCTION APPROVED` does not exist anywhere in this program yet — by law (no human has reviewed anything).
5. The whiteboard acceptance sample's narration is a receipted synthetic slot — the declared degradation path, not the intended voice.
