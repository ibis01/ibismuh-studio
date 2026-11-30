# Genuine Animation/Engine Research — evidence-driven design for this audit series

**Research date:** 2026-11-30 · **Against HEAD:** `4701714` (audited in
`stage1-truth-audit.md`) · **Status of every claim: measured, not assumed.**

The directive orders genuine engineering over placeholder work, and to improve the
existing engines rather than rewrite them. Stage 1's audit found the engines already
carry genuine implementations (whiteboard trace pipeline, scene-graph/IK animation
stack, three.js r187 WebGL 2.0 with tone mapping/shadows/sky/fog, the Director plan
contracts, the fail-closed Music Director). This doc therefore does not re-litigate
those engines; it designs the TWO genuine gaps the audit proved:

1. the free-music search fragility (the live residue of the reported "Pixabay music
   provider fails" complaint), and
2. the missing frame-accurate A/V sync verification (directive Phase Twelve).

---

## 1. The free-music search defect — measured facts

* Commons search (`generator=search`, `filetype:audio`, File namespace) AND-combines
  all terms. Over its small audio corpus this is fragile for natural-language queries:

  | query (`filetype:audio` appended) | pages returned |
  | --- | --- |
  | `calm ambient piano` | **0** |
  | `calm piano` | 12 |
  | `ambient music` | 12 |
  | `instrumental background` | 12 |
  | `relaxing piano instrumental` | 3 |
  | `piano` | 12 |

  (live probes 2026-11-30, the lib's exact request shape + UA)
* Openverse (`q=calm ambient piano`) → 30 results; ccMixter query API → results.
  The zero-result failure is **Commons-only**, and it is exactly what a user hits
  on their first natural search — the surface reads as "the free music provider is
  broken" (the original complaint, at its real root).
* The acquisition pipeline downstream (10-step receipt, license gate, magic bytes,
  ffprobe wall, FLAC anchor, provenance) is unit-pinned (MD-4) and was exercised
  live during the audit — it is NOT the failure point.

### 1.1 Design — the query relaxation ladder (Commons channel)

`searchCommonsMusic` gains a bounded, deterministic relaxation ladder over the SAME
official API (no crawling, no new channel — the acquisition law is untouched):

1. Try the full query (`<query> filetype:audio`).
2. If zero pages: retry with the significant-term prefix — drop the last term
   (3-word → 2-word), then the next (2-word → 1-word), keeping `filetype:audio`.
3. Each relaxation is a fresh API call (≤ 3 total attempts, 1 s budget guard);
   the ladder stops at the FIRST non-empty page set and reports the ACTUAL query
   that produced the results in the return value (`relaxedQuery`), so the UI and
   the provenance stay honest about what was searched.
4. A 1-word query has no ladder (already terminal). Pure parsing is unit-pinned:
   `relaxQuerySteps("calm ambient piano")` → `["calm ambient", "calm"]`.

Non-goals (recorded): no cross-channel fan-out (each channel keeps its own law),
no query rewriting into synonyms (determinism over cleverness), no result padding
from unrelated queries (the recommendation surface stays truthful).

## 2. The missing frame-accurate sync verification — measured facts

* Stage 1's empirical drift measurement: the story lanes' `-c copy` concat carries a
  **constant** ~21 ms AAC-priming offset (5-scene probe: onsets +21/+22/+22/+21/+22 ms
  — not cumulative). The blend path (xfade/acrossfade) matched to the first onset.
  Sub-perceptual; no user-facing defect found at HEAD.
* The QC battery at HEAD verifies `playable / black-frames / frozen-frames /
  dead-air / captions` + a ±2 s duration-vs-narration sanity. **Nothing measures
  audio/video alignment.** A real desync (mux fault, engine regression, upstream
  TTS anomaly) would ship undetected — the directive's Phase Twelve explicitly
  demands genuine sync verification.

### 2.1 Design — two honest lenses (new `avsync.ts`, additive to `qc.ts`)

**Lens `av-sync` — container truth on the DELIVERED final.** One ffprobe per render:
first-PTS/start alignment and stream-duration agreement between the H.264 and AAC
streams. Measurable on every narrated render regardless of music. Verdict:
`pass` when |start delta| ≤ 0.12 s (≈3.6 frames at 30 fps — the measured constant
21 ms passes; a mux-level shift fails) and |duration delta| ≤ 1.0 s (the −34 s
class already fails `duration`, this catches the tail-truncation class);
`unmeasured` when the probe fails (fail-closed, never silent-clean).

**Lens `narration-alignment` — the stitch clock, measured on the bedless pre-mix.**
The pre-mix base (`render-tmp/base.mp4`) carries narration + SFX + ambience but NO
music bed — speech onsets are measurable there (speech-band filtered silencedetect).
The render measures, through the SHARED lens code (`avsync.ts`), each scene's voice
onset against the contract `expected = blendedStart + LEAD_SEC + wavOnset`, while the
base is still alive; the result rides the render receipt into QC, which renders the
verdict (`pass` when every measured onset matches within ±0.15 s; `fail` with the
per-scene deltas; `unmeasured` when a window could not be measured — e.g. SFX
merged with the voice run). The delivered final is independently re-probed by the
`av-sync` lens, so the two lenses together cover the whole chain: stitch clock
(measured once, on the only bedless artifact) + mux (measured on the final).
QC re-verifying the already-measured base is impossible (the base is cleaned in the
render's `finally` by design — disk hygiene wins over re-probing; the shared-code
measurement + the independent mux probe is the honest evidence pair).

Engine lanes (whiteboard/graphics) do not pass alignment evidence yet → the check
is not emitted for them (the same contract-scoped emission every existing lens
follows). Adopting it there is recorded as follow-up work, not silently claimed.

**Pure, unit-pinned core:** `parseSilencedetect`, `firstOnsetAfter`,
`alignOnsets`, `narrationAlignmentVerdict`, `streamAlignmentVerdict` — all pure
functions over probe/ffmpeg text, unit-tested in `scripts/test-unit.mts` (the MD-4
pattern): happy paths, empty evidence (unmeasured), SFX-polluted windows
(nearest-run matching), and the fail path with per-scene deltas.

### 2.2 What this series deliberately does NOT do

* No new production lane; no engine rewrite; no new dependency (three/ffmpeg stay).
* No claim of frame-level TRUTH from the ±0.15 s narration lens — its tolerance is
  documented in its own label; the container lens carries the sharp numbers.
* No Fly.io deploy from the sandbox (no flyctl token) — the deploy step is recorded
  as operator action, never claimed done.
