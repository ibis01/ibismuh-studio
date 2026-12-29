# SL02H — opt-in compact-v2 local Director

A reported actual single local Director attempt reached the CPU-extended
300s deadline (300060ms, no result/retry/fallback). This milestone reduces
the request/response contract, not a claim of improved inference latency or
creative quality. No actual model, network provider, media, paid API, or
held-out editorial result was used to develop or test this change.

## Separate explicit profile

Full V1 remains the default with unchanged prompt, schema, configuration and
job/result fingerprint shape. The pinned loopback Ollama capability and
existing explicit model/digest/credential-free admission remain mandatory.
Operators can expose the second profile with
`IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE=1`; the creator must still
check **Use compact-v2 Director profile** and explicitly request a full draft.
It is not automatically enabled, selected, retried, or substituted. If an
opted-in profile becomes unavailable, the creator must explicitly uncheck
it to use V1. Compact-v2 does not support per-scene model alternates.

The existing standard/CPU-extended deadlines remain 120s/300s. Compact
sets 1024 maximum output tokens and context 8192, rejects over-limit usage
or any non-stop/missing stop reason, and uses the same bounded loopback
transport, no redirects/fallback, generic one-attempt durable job, admission,
cancel, lease, tenant, actor, current catalog and revision gates. A smaller
wire or token cap is not a guarantee that a model can complete within
300s; truncation is an explicit failure with no usable result.

## Grounding and audit

The compact input includes exact full source narration, scene IDs, role,
existing layout, estimated clock, supplied steps and candidate IDs/metadata;
its fingerprint binds the authenticated full V1 request and exact base body
digest. It omits the repeated base headline and previous alternate data.
The closed raw JSON reply is limited to six fields per ordered scene:
`sceneRef`, literal headline (2–5 words, <=40 characters), compatible arc,
visual treatment, literal editorial focus (<=80 characters), and candidate
IDs. Duplicate JSON properties, missing/extra fields, wrong order or count,
unbound source, unauthorized/duplicate candidates and unsupported treatment
fail closed. Sensitive policy remains text/supplied steps, music Off.

The decoder reconstructs evidence from exact source narration; objective is
the copied literal editorial focus; visual brief and motion suggestions are
the existing base fields; pacing and music text are fixed review-only
templates. The result runs through the **unchanged full V1 validator** and
the UI identifies reconstructed fields rather than implying the model
authored them. No layout, step sequence, timing, narration, asset or music
is changed or approved by model output. Applying a reviewed result only
populates the existing unsaved, editable draft.

The separate compact binding uses version 2 and policy
`sl02h-local-ollama-compact-v2`; V1 job bindings/results stay version 1 with
the same omitted optional fields and hash inputs. V2 persists profile,
full and compact request fingerprints, base fingerprint/body digest,
wire request, exact raw compact response hash, expanded V1 response hash,
prompt/schema fingerprint, draft fingerprint and the derived-field receipt.
The outer durable result digest and inner compact receipt digest are checked
on read. Historical V1 jobs continue resolving against the same pinned
model configuration when compact is enabled. Disabling compact prevents
new compact work; it does not retry, convert, or erase existing records.

## Evidence (offline/hermetic only)

The actual authenticated rule-direction route was exercised on all 12
previously frozen tuning briefs in disposable SQLite, separate fictional
tenants, nine synthetic metadata rows; 100 scenes, no rejection of the
valid compact fixture, 275 adversarial refusals. Sensitive policy also has
an additional synthetic variation of a tuning source (not a held-out
brief). Frozen manifest unchanged, held-out generated/scored 0. Network
attempts 0, actual model calls 0, videos/jobs/usage/spend reservations 0
in this tuning fixture. Fixture output is hand-authored deterministic test
data, not actual model output or a human preference score.

- Serialized V1 user input: 38,185 bytes across the 12 cases.
- Compact user input: 36,153 bytes (~5.3% smaller, includes extra binding).
- Same compact editorial data expanded into the full validator's canonical
  response: 70,844 bytes; compact raw response: 18,687 bytes (~73.6% smaller).
- In the actual hermetic queue transport, same verified fictional base:
  full V1 wire HTTP request 5,793 bytes vs compact V2 4,548 bytes
  (~21.5% smaller), including prompt and JSON schema.
- Actual durable job fixture: prior 11 V1 plus 3 compact stub invocations,
  compact success/cache, stop-reason truncation and 1025-token refusal, one
  attempt each, V1 result/configuration unchanged, tenant isolation, no
  alternate, operator opt-in and disabled-profile refusal; no network/spend.
  Prior cancellation, revision, rights, lease and quota fixtures unchanged.

These are **byte measurements in fixtures**, not tokens measured on a real
model, elapsed inference or proof of quality. Before a future real run,
confirm exact accepted revision/model/digest, operator enable and creator
choice, no real provider charges, and explicitly authorize one bounded
attempt. Do not repeat the timed-out V1 request automatically.

`npm run test:sl02b-model-direction` retains the old planning, manifest,
queue and Groq-offline batteries and appends the new tuning-only compact
fixture. `scripts/sl02h-native-compact-proof.mts` is a guarded on-demand
native hermetic browser + isolated real durable job proof, not a live model
benchmark. It only accepts fictional local scratch DB/model and requires
explicit separate fixture environment. No actual render, media, or saved
deck is produced.

The actual native Chromium fixture also passed: 9 scenes, one deliberate
compact mock invocation/one durable attempt; V1 was the default (
compact checkbox off), compact explicitly enabled, exact source/slot
preservation, verified wire/raw/expanded hashes, alternate disabled,
1440/390/320px document-width assertions, and explicit Apply changed only
the unsaved editor. No saved deck or paid usage record. Historical local
fixture receipt SHA-256
`ce79f305850496db6c64901cf3bbe92732e7e07da199eaaa2b9d1e9c1e2d815d`.
An initial local webpack/symlink startup attempt could not resolve modules;
final proof used a private physical dependency tree and standard Turbopack
with the same fixture contract. The native proof is not a performance
measurement; the random fictional authentication context means its exact
receipt is historical rather than a reproducible constant.
