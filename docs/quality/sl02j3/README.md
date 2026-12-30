# SL02J3: server-private operator grant, one Free request, unknown quota

**Design and native transaction authority only. No actual issuance, account
review, credential read, provider dispatch, production enrollment route, paid
API call or permission to execute a live request.** The earlier strict
synthetic SL02J/J2 proof stays unchanged. It does not establish real provider
entitlement.

The separately approved design accepts independently operator-reviewed exact
Free/no billing/no payment method/no overage and model-enabled account/project/
saved credential identity. Exact remaining RPM/RPD/TPM/TPD may be UNKNOWN:
provider enforcement may refuse. Neither enough quota nor a successful
response is asserted. The fixed public edu-03 fixture and wire are validated
from actual bytes, endpoint/model exact, input <=6500 bytes, completion <=2048
tokens, independently reviewed conservative prompt bound <=6144, one operation.
No actual creator project / arbitrary model is authorized.

## Trusted authority and explicit consent

Use only a trusted server bootstrap's explicit private configuration:
stable operator identity HMAC key, trusted Ed25519 reviewer public key and
distinct server signing private key. No default, generated fallback, browser
key, runtime environment discovery or repository secret is supplied here.
Operator must independently verify stable provider organization/account,
project, key binding, free/no payment/overage/model enabled and prompt bound
evidence, and sign exact canonical review with private operator authority.
Maintain stable account ref across key/project/actor changes and retain
identity/signing key continuity (rotation requires independently reviewed
lineage; no reset). A correctly shaped signed input is not independent proof
unless issued by that actual trusted operator.

Credential metadata selects only id, actor, capability, provider, active
state, base URL and revision UUID; never selects encrypted apiKey or decrypts.
Each existing provider save and legacy claim writes a fresh UUID (same-ms
saves cannot alias). Delete/recreate changes identity. Old credential rows
remain untouched with NULL revision; normal provider settings continue to
work; native authority refuses until owner deliberately re-saves once under
a separately approved review. The actual owner has not been asked to re-save.

The server-private `reviewContext` exposes only pseudonymous binding
and aggregate/digest metadata to the trusted operator, no credential value.
Authenticated owner membership is checked from the database for all actions.
The future authenticated, CSRF-protected explicit action surface must display
the exact review digest, scope, $0 incremental cap and quota UNKNOWN and
call `captureOwnerConsent` only for a real deliberate confirmation. This
method signs consent using the distinct internal server key; caller-created
approval objects/signatures don't authorize issuance. No such route exists
yet, and the current design approval is NOT a live consent. The issuer verifies
both signatures, active actor, credential revision, immutable history, short
expiry, then signs and stores one private grant. No signing material or actual
provider evidence is stored in the repo. No public enrollment toggle.

## Existing historical accounting stays immutable

This first one-operation authority is deliberately scoped to a complete fully
SETTLED legacy SpendReservation ledger, zero detached ProviderSpendRetention
history, inactive queue and maximum 10,000 total rows. Unknown/unbound/
unsettled or new/changed rows refuse; no legacy rows rewritten, deleted,
relabeled as zero, or interpreted as a verified invoice. Exact ordered
fingerprint covers row ids, actors, provider/model, status, accounted/estimated
amounts, usage link and timestamps; store only digest and aggregate counts
and totals. The new incremental cap is $0 for this one separately reviewed
operation; historical positive accounting remains visible and contributes
unchanged to existing generic positive/global budget rules. The existing
generic production retained-dispatch refusal remains closed.

Reserve commits detached retention + scoped existing spend mirror + CAS in
one transaction, at most once. Since provider quotas are UNKNOWN, retained
window denotes **local grant validity only**, not provider days/minutes or
remaining quota. Consume revalidates full historical digest, actor, credential,
review expiry and exact retained/mirror hold, then durable CASes consumed /
uncertain before any future secret access. No refund or retry. Revocation
does not release holds. After consume, the future adapter must verify exact
saved credential revision immediately before privileged secret read; if
anything changes or IO is unavailable, stop permanently. No transport is
implemented here. Provider 429/403/timeout/errors are terminal (no fallback).
Actual charge stays unknown even after model success; independently signed,
exact operation-bound billing review can settle 0 or record positive overrun.
Deletion removes scoped mirror, never detached retained identity; actual
post-deletion reconciliation still needs dedicated operator authority.

## Synthetic tests

Fresh disposable SQLite (settled zero and positive overrun) and real embedded
PostgreSQL (full production release-migration path and drift) run the actual
new server-private service with ephemeral distinct signing keys and fabricated
254 settled historical rows (89/156/9 provider counts; not actual amounts).
Prove legacy NULL refusal, repeat/save/deletion revision changes, independent
review/consent tamper refusal, active owner, exact history changes, revoke,
duplicate operation despite rotation, competing reserve/consume, uncertain
charge, independent billing, and preservation of every historical row.
Existing strict SL02J/J2, generic PROV02B gates and Phase A remain separate.

## Exact frozen schema lineage (stacked on SL02J repair)

SL02J3 adds exactly two insertions to the reviewed SL02J SQLite schema:
nullable credential revision UUID and nullable signed authority JSON/signature
columns. Current schema SHA-256
`c20c8fbfd961d14e3db506f5f089effdf071b6661ab37ab3fdddc1dddb41dd56`,
Git blob `d024fee29645338cd0aa781116b4db1c036e9d20`, reverses byte-exact
to SL02J pinned schema (SHA `cb02af9638308e9d10a8951b85b954a5f3bb7e0ee31b18a7d9ffb3e69cb482d9`,
Git blob `7220238720595e40ca6ce5dd4ea87b8443b31b2f`) then original
SL02D frozen schema SHA and Git blob. No wildcard schema change allowed;
eight tamper refusals (including nullable column mutations), source/generated
schema parity, current fresh SQLite projection and all 100 row parity checks
pass. Original SL02E receipt bytes reproduce under verified historical
source normalization, current projection report fingerprint remains
`59964be254f650f4a1a383696f5aa699bb118016dd8077e2e2dd58ecace12491`
because projection source/behavior are unchanged from repaired SL02J, and
current schema lineage is separately observed. Independent actual SL02D
tuning route current receipt `ee511b4bc557cec7ad0199957c10bbbdc02244c298a6658d9e83cffd52875637`
matches every frozen non-provenance field and all 12 tune cases. Frozen
SL02D/SL02E receipts, all other frozen source anchors, no held-out generation/
score, no model or network accesses remain unchanged.
