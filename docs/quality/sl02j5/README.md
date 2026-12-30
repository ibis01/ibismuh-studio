# SL02J5 native Groq qualification — hermetic only

Accepted baseline main 29a72735f2282be88729228c63f42f9f947a587e,
tree adbbab0a9549edde202b5361a2baa37e0d9d82ed (#203).

One exact public synthetic EDU-03 source/request is preserved. Official SDK 1.6.0
generates the unchanged 6127-byte canonical wire
SHA256 8249306c7ed4b2a41f2b86f7dc7395b3612b0e8bf1c6e1033129279331bda8f0.
One bounded no-retry hook, existing strict editorial source validation,
no fallback, no claim about hosted model weights. The result is review-only
and deliberately cannot Apply.

The native test authority binds an exact one-attempt durable Job atomically
with the signed grant hold. It validates actor/tenant/lease and signed inputs
before consume, checks that no other active jobs exist (excludes only the
verified own bound Job), then allows a single server-private fictional
credential read after commit, with exact revision and pre-send recheck.
Rotation, cancellation, stale input and catalog changes fail closed; no
redispatch after consume. Unknown charge remains uncertain until independent
settlement. These checks are not a claim of distributed atomicity.

## Measured local evidence

- All eight actual SQLite fixtures: success, source error, token overrun,
  rotation, other active job, queued cancel, running cancel and catalog change.
  Successful job has one intercepted official SDK hook, consumed grant,
  uncertain retained hold. Failed semantic/overrun preserve observed usage;
  rotation/other active/catalog/queued cancel never send. Running cancellation
  refuses late publication. Zero actual dispatch.
- Actual fresh PostgreSQL migration replay, exact schema drift empty, native
  durable success with one intercepted SDK hook. Default migration-created
  organization is allowed only with no users, members, jobs, credentials or
  spend/retention/grants. Both DB tests require isolated fictional datasource.
- Actual Chromium 158: ordinary loopback Next dev app, authenticated real
  NextRequest handler bridge in the same isolated durable test worker process,
  one new native job. The UI's existing preset and explicit custom purpose
  both validated, exact eight source rows, review-only result, no Apply,
  1440/390/320 viewport checks. No fabricated route responses or production
  fixture route. First cold webpack readiness failed; normal supported dev
  prewarm with logs and grant issuance afterwards passed. Hosted pinned
  Playwright Chromium step is registered, still required.
- Official SDK hard 60-second deadline fixture: 17 hermetic hooks across
  adversarial cases, exact wire/UA, no actual dispatch or external global fetch.
- Existing local plan/peer, diagnostics and compact tuning tests passed:
  12 tuning briefs, 100 scenes, 275 refusal cases, no held-out model outputs
  or real model calls. Exact frozen SL02C and reversible additive schema
  lineage, prior J3 authority, route guard and tenant registry passed.
- Exact new Prisma 7.10.1 generated client, whole TypeScript check passed.
  The existing network guard suite locally encountered sandbox DNS resolution
  failures for its public test hostnames; no workaround or altered test.
  Hosted security checks remain required.

## Remaining gap to one approved genuine native test

Production remains closed. The fixture driver requires NODE_ENV=test,
approved isolated test datasource, in-memory network interception,
exact fictional owner and fictional key; no environment setting alone
installs it. Existing J3 review/consent/issue service is server-private,
without production enrollment/issuance or configured operator trust-key
lifecycle. The SDK wrapper in J5 is explicitly hermetic, not a live sender.

One final scoped J6 activation must require trusted distinct operator/server
keys, a signed short-lived exact Free-account review (account, project,
credential revision, quota uncertainty, exact synthetic wire and token
ceiling), and explicit authenticated owner consent for that precise operation.
No generic grant issuance or default/fallback model selection. Reuse J5
atomic reserve/enqueue and lease/consume fences and bind the real exact
credential revision read only after committed consume. Make the one
reviewed SDK send through safeFetch with no retries/redirects/fallback,
distinct configured-external provenance (unknown weight digest), observed
usage and unknown charge until independent signed billing settlement.
No live activation before exact J6 CI and a separately approved one-request
qualification. No general provider enable, private source, real key, live
provider requests, or user project changes in this checkpoint.
