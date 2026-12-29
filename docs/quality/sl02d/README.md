# SL02D — provider-free editorial benchmark observations

Baseline: main `ff378cd0ecb1d81526934d2687b8830a70c608f5`.
The existing SL02B 24-brief manifest pins the corpus, hard gates and blind
human rubric; its manifest regression checks source grouping integrity, not
editorial quality. SL03C checks unsaved creator fields, not the Director's
editorial choices. This milestone adds **objective, reproducible plan
observations and review reminders**, not a creative rating or a model
comparison. No production component, route, dispatch, or provider is changed.

The evaluator is pure and receives the existing shared timing estimator and
source atomizer; it refuses source gaps/tampering, incorrect scene identity or
role order, nonliteral headline, out-of-bounds or forged estimated timing,
unsupported layout/steps, and unknown/duplicate/sensitive-policy candidates.
It reports literal excerpts rather than semantic/factual relevance. Recognized
atom cuts and unknown boundaries are separate. Consecutive same-layout runs
of three, normalized repeated headlines, headline lengths outside the existing
3–9-word convention, and speech estimates below half a slot are **advisories
only**. They do not force layout changes, edit narration, award a score, assign
photos, or approve anything. Existing authoritative draft and render gates remain.

## Actual fixed tuning-only result

The actual `POST /api/videos/authored-slides/direction` handler ran for all
12 preregistered tuning briefs in fresh disposable SQLite with isolated
fictional tenants and 9 synthetic metadata-only catalog records. No image
bytes were created, read or fetched. The fixture's fake "approved" catalog
status is not evidence of real licensing or visual suitability. No model
provider or external fetch was invoked; no video, job, usage or spend
reservation was created. Each case has a source digest, editorial projection
digest (not an actor HMAC), route result, per-plan metrics, per-scene
observations and advisory messages. All refusals are retained in the denominator.

| Observation | Actual result |
|---|---:|
| Tuning plans evaluated / attempted | 12/12 |
| Refused | 0 |
| Ordered exact source | 12/12 plans |
| Complete-token literal headlines | 100/100 scenes |
| Statement / steps layout | 99 / 1 |
| Plans with >=3 adjacent same-layout reminder | 12/12 |
| Repeated normalized headline rows | 0 |
| Plans with recognized source-atom seams | 12/12 |
| Cuts within recognized atoms | 1 (doc-02) |
| Scenes with synthetic metadata candidate suggestions | 53/100 |
| Summed declared slots / shared speech estimates | 833s / 633.38s |
| Under-half estimate occupancy reminders | 0 plans |
| Held-out plan generation / evaluation | 0 / 0 |

The mostly-statement result exposes a specific declared-layout diversity
observation, not proof that the plans are visually bad. The source permits
only literal ordered steps in the current rule-based path. Do not invent
steps or unsafe imagery to optimize the observation. The synthetic candidate
count is not a measured relevance/recall score; speech estimates are not
actual spoken audio durations. Literal source fidelity does not establish
factual truth or audience suitability. No human preference or model score
exists.

The preserved `tuning-baseline-receipt.json` was independently produced twice
from clean scratch databases; byte-identical:
- File SHA-256: `6d8df67daae8cb3c7ab70e63224547bb18f65d026bc3f1933872b424cae1689a`
- Canonical receipt fingerprint: `4230800f85a4c3a7e6fd26246614e68cda81cc976d6a24f1d13238dcbbccfb3d`
- Frozen manifest fingerprint: `43f9da2ed1c62115c12a275b6291b331c1cf97b9e576d17def1bbd72aa0d27b9`

The receipt hashes the actual evaluator, harness, selected route and source
implementation, shared estimator/atomizer, image/source validators, frozen
manifest, SQLite schema and dependency lock. Actor signatures and transient
catalog times are excluded from the deterministic projection. This is an
historical fixture receipt, not a universal release certificate.

## Reproduction and further work

`npm run test:sl02d-editorial-review` runs the six adversarial pure tests and
one fresh actual rule-route tuning pass. The harness refuses production host
contexts, forces a scratch DB, uses the local SQLite client, blocks fetch and
checks zero creation/queue/usage/reservation side effects. Optional
`node --import tsx scripts/sl02d-tuning-baseline.mts --output /tmp/new-receipt.json`
writes a new file without overwriting. Any rejected route or invalid plan
is recorded and the test fails; warnings are not failure thresholds.

Do not use held-out output for tuning. The frozen 12 held-out briefs have
not been generated or scored by SL02D. Future real-model work must freeze the
model/prompt/validator/settings using tuning only, satisfy the existing hard
gates, then independently evaluate blind human preferences using the original
rubric. No result here authorizes provider requests or paid spend.
