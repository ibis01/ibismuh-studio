# SL02J / SL02J2: one-shot grant accounting proof (synthetic only)

Phase A's frozen edu-03 wire remains unchanged. Production dispatch and
enrollment remain unconditionally unavailable; no runtime route, connection,
credential resolver, actual provider request, paid estimate or model execution
is added. The local checkpoints 8961a63 and c3205a3 were tested previously,
but a cloud rollback removed their source objects. This candidate reconstructs
their reviewed behavior from recorded source and is re-tested on accepted main
cca8210d; it is not represented as byte-identical to the lost commits.

The fixture registry requires independently reviewed account evidence (Free,
no billing, payment method or overage), distinct owner-consent digest, exact
actor/tenant and credential/project/account references, fixed model/endpoint,
verified source wire bytes, reviewed conservative prompt bound and four
independent RPM/RPD/TPM/TPD windows with sufficient headroom. No inferred
calendar reset or prompt-token estimate from UTF-8 bytes is permitted.
An additive operator-only metadata row identifies one durable operation per
stable provider-account ref + frozen wire digest, regardless of project, actor
or key rotation. The fixture needs stable HMAC key/account ref; real identity
issuance, rotation/reconciliation and enrollment are not implemented. Existing
detached retention and live spend mirror are the only monetary ledger. Reserve
inserts both and CASes grant atomically; consume CASes exactly once and leaves
uncertain charge, without a dispatch. Revocation does not refund. Unknown/
legacy/preexisting history refuses rather than guessing aggregate quota.
Independent exact operation-bound billing settles actual cost; positive cost
is overrun, and success or HTTP failure never implies zero. Actor deletion
removes only the live mirror. Detached identity and hold survive.

## SL02J2 accounting proposal

The preceding admission fixture continues to refuse existing history.
The new pure reconciliation proposal is NOT connected to fixture admission
or production. Current retention lacks authenticated provider/model/quota
domain, four-window bounds or provider reflection mappings; legacy mirrors
lack a durable account reference. Shape validation is not actual authority.

Reviewer must independently anchor one binding per unique monetary operation
to exact retained/mirror fingerprint and stable provider/account/tenant
refs. Missing mirror needs reviewed deletion evidence. Distinct provider or
account quota domain requires independently reviewed disjointness. Refuse
expired retention, duplicate/mismatched rows, ambiguous account or wire,
legacy pending, overruns and money cap revisions. Even unrelated operations
count toward zero deployment money cap. This deliberately refuses historically
reserved positive cost; no generic accounting gate is widened.

Each RPM/RPD/TPM/TPD dimension separately:

`provider_observed_used + historical_reserved_upper_bounds - independently_linked_reflected_units + new_reservation`

Provider observed use includes outside-Studio activity. Only a terminal,
settled operation with exact provider inclusion receipt, exact snapshot
digest and unique stable provider operation reference may reflect overlap.
Reflected amounts cannot exceed historical reservation or provider
observed use; they reduce only additional historical reservation, never
provider observed use. Pending or uncertain old operations may overlap
a new window. Only independently closed earlier operations are excluded.

## Tests and future production dependencies

`npm run test:sl02j-groq-grant` (fresh SQLite), `npm run test:sl02j-groq-grant-pg`
(isolated embedded PG, real release migrations, empty schema drift; restores
private SQLite client), `npm run test:sl02j2-groq-accounting` (pure synthetic),
and existing PROV02B receipt regression. Tests cover malformed evidence and
independent quota exhaustion, exact wire, operator-only, independent-client
concurrency, rollback on forced mirror failure, revoked/rotated authority,
retained/unknown/mirror integrity, independent billing, actor deletion,
historical quota dedup/disjointness/reflection/closure and invalid evidence.

Minimum next production dependency: durable server-owned account/project/
credential-revision/quota-group issuance with stable HMAC identity across
rotations, independent verified provider Free/no billing, no overage and exact
four-window headroom, immutable owner consent/reviewer receipt plus bounded
expiry/revocation. Server must reconcile existing account/tenant/deployment
retained rows, mirrors, legacy unknown account usage, precise quota groups,
provider snapshots and outside-Studio activity *in the same atomic admission
transaction*, never double-counting or assuming unknown history is zero.
Only after review may an exact one-shot transport consume a durable grant
before IO; no retry, fallback, reset or guessed refunds, actual charge remains
unknown until independent billing reconciliation. No production grant is
enabled and no actual provider call is justified by this milestone.

## Frozen SL02D/SL02E compatibility repair

Original CI run 52679880968 failed at SL02E's frozen SQLite source assertion,
after its 12 advisor batteries passed. The actual #198 SQLite source Git blob
`c62d5f57ecaf9ca36f5e5aeca8883d07b9b24007` SHA-256
`e2ae02e2ea29f6a531c30ee43aa0f993894ffb7f33d178242298ce0e711caeeb`
matches the frozen SL02D receipt. New SL02J source blob
`7220238720595e40ca6ce5dd4ea87b8443b31b2f` SHA-256
`cb02af9638308e9d10a8951b85b954a5f3bb7e0ee31b18a7d9ffb3e69cb482d9`
differs by exactly two additive insertions: detached-grant backrelation and
grant metadata model. The exact reversible transformation restores both
historical hash and Git blob. Every other frozen source stays exact.
Projection-source changes themselves reverse to old pinned script digest/blob,
and generated/current SQLite datamodel diff is empty. Fresh current fixture
contains both empty grant/retention tables; no route/media/provider changes.

Current SL02E actual-source receipt fingerprint:
`59964be254f650f4a1a383696f5aa699bb118016dd8077e2e2dd58ecace12491`.
After *only* verified historical source provenance comparison, every byte of
the immutable original SL02E receipt reproduces (fingerprint
`f4d64edd7ec5c173d45b29eed29c6f0cd1abb2e37c624f51ab214db667aa9695`).
Current computation still reports its actual current source hash, not the
old one. Independent current SL02D native tuning route:
`b0593d1098d992df4a16c1ae6cd5dc17d912536dc3505c1fbc4b0008c6a22af1`;
all 12 case bodies and all non-provenance fields exactly equal the historical
receipt, sole source delta is the reviewed additive SQLite schema.
100 source/candidate parity rows, 53 candidate-bearing, 99 statement/1 step,
77 statement/1 ordered steps/22 photo-review advice, zero layout/asset/source/
timing changes, zero held-out generation/scoring or network. Six adversarial
schema/projection mutations refused. Frozen historical receipt files and all
benchmark quality thresholds remain unchanged. Future schema migrations need
a separately reviewed exact lineage, not a wildcard exception.
