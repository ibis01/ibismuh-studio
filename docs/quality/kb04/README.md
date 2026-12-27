# KB‑04 five-minute Story acceptance benchmark

Run against an isolated local SQLite Studio runtime only. The documentary is **How bridges carry our journeys**: 23 creator-authored visual compositions, 803 narration words, 17 real CC0/public-domain/CC BY Commons assets (six carry forward the KB‑02 pilot), no paid generation or music. Six shots intentionally reuse a prior image for a related detail or closing reprise. The manual source/shot tagging validates the project workflow, not independent retrieval accuracy.

The Story production path now compiles 1920×1080 landscape geometry, resolves licensed image crops before compiling preview camera operations, and renders the same source-normalized camera using correct aspect and easing. Story captions derive from the measured timeline and partition each scene into readable two-line cues without dropping words. Multi-sentence scenes map their exact ordered measured sentence ranges before composing video durations.

## Reproduction

In a fresh clone, run `npm ci`, bootstrap local SQLite, and set `IBISMUH_STUDIO_TTS_PROVIDER=flite` with FFmpeg built with libflite. Use `npm run dev -- -H 127.0.0.1` for the application. Set `KB04_BASE_URL` to that local host with port. Set `KB04_EVIDENCE_DIR` to a scratch directory that contains `story.json` (copy `bridges-story.json`) and `assets/sources.json` (copy the source manifest). Download each source's `download` URL and save into the corresponding `file`, resolving paths against scratch; independently recheck current Commons creator, source, license and bytes before seeding. Captions use measured scene windows with proportional word timing within each window, not ASR word timestamps.

The local Playwright runner `scripts/kb04-local-acceptance.mts` uses a fresh fictional tenant, seeds only the rights-cleared asset fixture into its real reusable catalog, then creates the Story project, compiles, generates narration, approves each intended asset through the editor (records any API fallback explicitly), binds assets, starts the real asynchronous render and uses the actual Download MP4 link. Set `KB04_CHROME` to a working Chromium executable. The proof is not a direct compositor script. No paid APIs or publication. Owner must visually review the artifact before acceptance.

## Narration and visual follow-up

The original browser export exposed a quiet Story compositor mix (−21.3 LUFS). The Story audio stage now measures the actual 48 kHz stereo narration, uses the shared two-pass loudness normalizer targeting −16 LUFS with −2 dBTP encode headroom, and retains the original narration clock. Other lanes retain their existing audio behavior. The registered KB03 quality battery exercises the real Story audio stage and verifies decoded AAC loudness, true peak, channel layout, sample rate and duration.

The original 803 narration words and scene count are unchanged. Scene 19 now illustrates maintenance using the public-domain photograph of Stan Giddings painting the Sydney Harbour Bridge (Alec Iverson, State Library of New South Wales, 1945). Scene 21 now illustrates preserved engineering records with Maury M. Caldwell's public-domain Meridian Street Bridge blueprint (1924). Source manifest pins their provenance and creator, and the normal editor approval remains required. No automatic relevance or human visual acceptance is inferred from the tags.
