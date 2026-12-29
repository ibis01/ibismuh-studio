# PROV02B — detached account receipt and reviewed evidence preflight

Exact baseline: accepted PROV02A main 9b6746ac4b300a19798253cf043e7f8bc6c6ca49.
No external request, real credential, live account grant, or production
provider integration. Existing SpendReservation, UsageRecord, user/org/media
deletion semantics and legacy admitDispatch remain unchanged. The production
reserveRetainedExternalDispatch entry point intentionally refuses every request.
The synthetic factory also refuses all non-disposable-fixture datasources
before initializing DB access, including a change in datasource mid-operation.

## Scope and privacy boundary

Add one operator-only ProviderSpendRetention table (no raw user/org/customer
account ID, project ID, source payload, credential, endpoint or provider/model
text). The retained record contains only HMAC-derived opaque operation and
tenant references, server-issued opaque account reference, hashed reviewed
quote and entitlement, quota-window timestamps, finite retention authority,
and bounded money/unit accounting. These records are **pseudonymous
accounting data, not anonymous data**. No customer or real account is
enrolled. Existing user-facing tenant client refuses all access to this new
operator-only model; no relations from customer objects or API expose it.

A newly admitted synthetic quote writes a retained receipt and its existing
scoped SpendReservation mirror in one transaction. The receipt is authoritative
for this preflight and counted exactly once even while both rows exist;
legacy unscoped account totals conservatively count against every account.
The scoped mirror can disappear through existing user/org cascade, while
pseudonymous retained money and unit capacity remain conserved. A retained
pending or uncertain receipt is counted at its full reserve, not described
as an actual charge. A settled receipt and active mirror update atomically;
a stale actor or conflicting receipt refuses. Over-bound actual cost is
recorded as overrun (truth not clamped); later admission refuses pending
operator reconciliation. No automatic redispatch, release or fallback.

Reviewed quote/entitlement contract: exact actor/account credential revision
binding, provider/model/capability/endpoint/unit, approved digest provenance
and time window, explicit immutable rational price (ceil integer micro-USD),
per-operation units and shared account/tenant/deployment caps. A zero-dollar
external quote also requires explicit no-overage evidence and a finite unit
allowance. New overlapping windows, cap changes and entitlement changes
refuse pending review; key or price changes never silently reopen a quota.
A production reviewer must actually verify source material and entitlements;
valid shape/hash alone is not evidence of real quality, cost or license.

## Release blockers

- Real account enrollment, signed/persisted reviewed grant authority and
  credential revision proof are NOT implemented. Fixture keys/provenance
  are invented; no actual account is qualified.
- Approve lawful finite retention/purge and invoice reconciliation;
  pseudonym key rotation/revocation and account closure need design and
  test. No auto-purge or release: an expired retained row blocks new
  admissions until operator reconciliation, rather than opening capacity.
  This source-only synthetic slice does not authorize real pseudonymous
  record retention or override account deletion/privacy rights.
- Legacy spend records have no actual provider-account identity and the old
  gate remains untouched. Historical cascade losses cannot be reconstructed
  and must be handled by explicit account invoice reconciliation. New
  production dispatch must use one authoritative shared gate, not combine
  old and new independent allowances.
- The prototype intentionally refuses when the accounting scan exceeds
  10,000 rows; production needs audited indexed aggregates/load testing
  instead of unlimited scans. Per-window quota and budget revisions require
independent policy review; detached cap snapshots cannot silently rise.
Multi-dimensional provider pricing and
  real invoice settlement are not implemented.
- Only after these gates: a single explicit provider capability with verified
  no-overage/free entitlement, one bounded request and no submit retries.
  No other provider should be enabled implicitly. No live dispatch in
  this milestone.

## Local acceptance (synthetic)

- Focused transitive TypeScript (including fixture), lint, schema validation,
  CI-registration and exact era sentinel checks passed.
- Fresh SQLite passed; the previous PROV02A SQLite test passed unchanged.
- Actual lockfile-pinned embedded PostgreSQL 19.0 on private loopback passed.
  The exact predecessor schema was created on an empty database, a synthetic
  legacy SpendReservation was seeded, ONLY the additive migration applied,
  the legacy row compared equal before/after, zero detached foreign keys,
  and Prisma schema drift exited 0. Then the same retention test passed.
- The fixture proves fractional quote rounding, one of four concurrent
  quota contenders, replay across account/key revision refusal, cap/window
  changes refusal, actor/tenant/user and organization-cascade invariants,
  stale actor settlement refusal, zero-price finite allowance, unknown
  settlement not reported as actual, overrun recorded and next admission
  denied, expired retention refusing capacity release, and exact fixture
  datasource guards. No provider call, real grant or charge.
- Hosted PostgreSQL 17 and other full gates are not yet executed on this
  local-only source. No merge or publication.
