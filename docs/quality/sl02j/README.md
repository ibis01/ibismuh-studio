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
