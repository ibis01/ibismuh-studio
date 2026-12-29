# KB-DIR01 — source-grounded visual review observations

This is an **offline, unconnected advisory prototype**. It does not alter
Visual Director output, catalog candidate ranking or approval, source
narration, media bytes, camera/transition bindings, preview, export, or
production. It does not select/approve a clip or still, and is not a
creative score or factual/rights/visual verification.

## Reproduced failure

The existing Visual Director adds topic-wide words to scene search terms.
The existing asset scorer combines those terms with the shot's subject and
action. In the actual pure Director → catalog-review fixture, the narration
“A volunteer records inventory labels beside a shelf.” and topic “tea”
produce a candidate score of 70 for synthetic stock metadata subject
`kettle` and action `boiling`. Neither word is in that scene's narration.
The existing retrieval stays unchanged; KB-DIR01 records this candidate
as review-only with zero subject/action phrase observations. It does not
drop the candidate, choose an alternative, or change the selected ID.

The advisor accepts only the existing bounded scene review and its
original scene and shot identities. It checks exact source text and IDs,
candidate uniqueness/selection consistency, and explicit creator state.
Any selected, approved, or declined decision, active render, creator lock
or existing authored motion is preserved. Unknown state, stale source
binding or malformed review remains review-only; an existing no-match
cannot be resurrected.

For each existing candidate, in the original order, it observes only
contiguous complete normalized metadata phrases in that scene's actual
narration; broad boilerplate, weak terms, unsupported metadata and possible
negation are not positive evidence. The exact stock action and subject must
have independent, disjoint literal spans and distinct meaningful tokens.
Still observations are likewise metadata-only and require source evidence
and a compatible bound clock, not inferred composition or subject identity.
There is no stemming, translation, semantic ranking or pixel/motion analysis.
Even a literal phrase can be irrelevant in context, metaphorical or fictional.

## Clock and trust boundary

The caller supplies a measured transition-aware frame allocation tied to the
same scene ID and narration, plus the ordered scene references and explicit
boundary compatibility. The advisor validates fps, contiguous allocation,
total frame arithmetic, fade/post-roll structure and source-frame sum.
It does **not** authenticate a narration receipt, verify audio, or derive
measurement from estimated scene duration. A future production adapter
must bind the actual current immutable measured receipt, its ordered beat
windows, Story boundary contract and current revision; never pass a guessed
duration or a self-asserted "measured" string as evidence.

Stock-motion observations require the existing stock provenance, verified
muted indicator and valid duration metadata with sufficient source coverage:
`ceil(sourceFrameCount * 1000 / fps)` includes outgoing post-roll, not just
program frames. For the actual transition-clock fixture 120 frames/30fps
requires 4000ms; the 151-frame transition case requires 5034ms, refusing
the 5000ms fixture; 3999ms also refuses a 4000ms requirement. Unavailable,
inconsistent or incompatible clock → review-only. This is metadata, not
an independent byte, seek, audio-stream or transition-render guarantee.

The existing catalog match/rights/safety/tenant/selection authority remains
unchanged; the advisor cannot admit assets or replace those gates. Existing
Islamic-history policy is exercised through the actual catalog entrypoints,
not reimplemented as a separate authority. No model, provider, downloaded
asset, real media or rendered video was used. Synthetic fixtures are never
actual licensing or human creative-quality evidence.

## Research basis (design inspiration, no code copied)

- [Google AutoFlip](https://research.google/blog/autoflip-an-open-source-framework-for-intelligent-video-reframing/):
  subject-aware reframing requires visual evidence; the current metadata
  observations cannot claim tracking or optimal cropping.
- [Google HowToCut](https://research.google/pubs/automatic-instructional-video-creation-from-a-markdown-formatted-tutorial/):
  the source instructions and corresponding visuals motivate local narration
  grounding; our fixture does not reproduce its interactive editor or studies.
- [CVPR 2023, Visual-Dynamic Injection](https://openaccess.thecvf.com/content/CVPR2023/papers/Luo_Towards_Generalisable_Video_Moment_Retrieval_Visual-Dynamic_Injection_to_Image-Text_Pre-Training_CVPR_2023_paper.pdf):
  actual temporal action alignment is more complex than still image/text
  similarity; literal subject/action observations are deliberately weaker.
- [Apple iMovie Ken Burns](https://support.apple.com/en-gb/guide/imovie/movc6e02f503/10.4.4/mac/13.5):
  user-selected start/end framing is an intentional creative choice, respected
  here without proposing new camera geometry.
- [FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html):
  output frame/transition constraints belong to the existing renderer and
  duration gate, not to a new guessed transition or seek plan.
- [Wikimedia Commons reuse](https://commons.wikimedia.org/wiki/Commons:REUSE):
  reuse obligations remain file-specific; this advisor does not establish
  rights from lexical overlap.

## Reproduction

`npm run test:kb02-visual-director` includes the existing deterministic
Director checks and the new real pure Director/catalog/clock fixture. No
new CI step, provider or runtime route. It covers topic-only score 70,
positive distinct subject/action, exact measured coverage and post-roll,
malformed/missing clock and scene bindings, negation, same-token evidence,
still observation, source policy and existing no-match, invalid kind or
selection, duplicate IDs, creator locks, and frozen input/no mutation.
Future viewer/route integration and actual preview-vs-export quality
must be separately reviewed and tested; no production behavior changes in
this milestone. The frozen Slides benchmark/held-out set remains untouched.
