# PROV02 — verified account spend admission preflight (NOT production release)

Original checkpoint base: PR #177 owner head 95195211f6fe5b90b30fd602de54369ec0bdbece,
tree 369f22ba612fcfeb0da38eb2e08c61e8635a5937. Restored onto accepted #178 main
 eb6f5e3f465a22a1a2efa7110735f453e3998546. No paid/live provider calls,
keys read, existing dispatch routes changed, migration, merge, or deployment.

## Findings from actual source

- `spend.ts` existing durable `SpendReservation` gates paid chat/vision only.
  Default stop is $4.50, not $0. Name-based Z.ai/local exemptions, historical
  price table, fallback price, operator environment override, and context-free
  in-memory holds are not evidence of current account cost, quota or rights.
- Current `providers/chat.ts`, `providers/vision.ts`, and legacy `llm.ts`
  reserve before paid dispatch but one reservation may encompass multiple
  upstream transport attempts, and per-sink token settlement is not a
  provider invoice or bound on independently retried charges.
- `providers/image.ts` image generation/edit, `video.ts` animation,
  `tts.ts` speech including direct exported adapters, and `asr.ts` are not
  universally admitted against actual USD/account quotas. `providerFetch`
  in `providers/http.ts` retries 429/5xx/timed-out dispatches by default.
  Async generation submit and status/download phases need distinct
  non-generating vs charging classification; never retry an uncertain submit.
- `zai-client.ts` and `zai-config.ts` SDK fallback credentials; direct
  `providers/zai-image.ts`, `zai-tts.ts`, `zai-video-core.ts` and the
  `render.ts` direct SDK path; `llm.ts` SDK chat/vision/web search; TTS Edge
  WebSocket, `voice-clone.ts` clone, `voicestudio-extra.ts` dubbing,
  `whiteboard/reconstruction/unlimited-svg-provider.ts` direct worker
  request all require exact boundary coverage, not just public Settings gates.
- `api/settings/ai/route.ts` and legacy Settings alias in PROV01 already
  restrict external generation tests. Connection/config status, non-generating
  health, provider credits and app credits do not prove no external bill.
- `SpendReservation` holds are tenant/user FK cascade rows. Deletion risks
  erasing real account lifetime cost, and existing legacy rows do not identify
  actual provider account. This prevents qualified external enrollment.
- `cost-guard.ts` project ceiling sums UsageRecord; those historical fields
  are not actual verified provider invoices. Keep historical UI/readability
  and don't relabel zeros as free.

## Additive accounting checkpoint only

The empty, frozen reviewed-grant registry in spend.ts admits no external
operation. The synthetic fixture exercises the additive primitive in the
existing reservation table (no migration and no second accounting engine).
Explicit reviewed grant matches exact actor/tenant, stable opaque account
identity, credential revision digest, provider/model/capability/endpoint,
validity and fixed per-operation worst-case cost. Whole fixed quote must be
reserved; lower client estimates are refused. Account, tenant and deployment
limits each include pending+settled; legacy unscoped costs conservatively
count against account baseline. A stable actor-operation digest survives
account/key change, and a committed pending reservation is never redispatched.
Unknown response settles the full bound or remains pending. Historical rows
untouched. PostgreSQL uses Serializable; SQLite obtains a writer lock before
reads. The CI fixture creates a fresh SQLite database or uses the exact existing
PostgreSQL CI service before its other fixture writes; independent Node child
processes race a duplicate operation, and a fresh process refuses replay. Never
run against arbitrary, shared or production databases. On conflict/unknown admission outcome, decline, never auto-retry.
Local target predicate only recognizes explicitly operator-allowlisted literal
loopback and rejects external URL/userinfo. No adapter currently uses this
predicate or new primitive. Existing operational behavior is unchanged.

This is not a complete authorization protocol. There are no active grants,
externally priced requests, paid budget authorization UI, actual credential
readback binding, invoice proof or verified quota account records. The
synthetic grant accepts caller-supplied *test fixture* values, never user
input; a future real source must resolve server-side immutable reviewed facts.
Free external grants require durable request/unit quotas plus hard no-overage
proof, not zero-dollar money reservations. No provider is qualified.

## Next gate (separate explicitly scoped approval)

1. Design and test durable account retention across organization/account
   deletion, account rotation and ambiguous historical charges, with privacy,
   legal retention and authoritative invoice reconciliation. Persist immutable
   account/operation/quote identity, verified quote validity, actual units,
   disposition (known/unknown), durable reconciliation and stable dispatch key.
2. Add server-resolved grants and exact conservative request-unit pricing from
   provider official evidence and actual account limits. Free/no-overage
   requires immutable allowance BEFORE dispatch. Unknown/expired price,
   account identity, entitlement or source refuses. No global default paid
   allowance, no override as authorization, no name-based exemption.
3. Integrate one capability at a time at actual wire submit; preserve current
   existing accounting/history until explicitly reviewed. Start with one
   explicit local/test path and a hermetic external refusal. Bind payload,
   output limits, endpoint, credential and operation, zero redirects/retries
   for billable submits. Status/download with prior verified transaction
   identity cannot generate a new charge. 429/timeout/lost acknowledgement
   means reconcile; never fallback to another account/model/provider.
4. Prove real multi-process PostgreSQL and SQLite contention, restart,
   duplicate operation, revoke/deletion, cap pressure and failed settlement
   under exact CI, then execute a separately owner-approved tightly bounded
   live qualification only if a verified free/no-overage account exists.
   Do not publish or enable providers from a mocked result.

A broad multi-route dispatch change was explicitly declined by managed
approval due to existing integration and metering regression risk. This
source-only checkpoint intentionally does not implement that change.

## Reconciled local acceptance

On the exact accepted SL02B source, the focused transitive TypeScript check
(including the synthetic fixture) and ESLint passed. The same isolated test
passed on fresh SQLite and actual loopback PostgreSQL 19.0 from the repository
lockfile-pinned embedded server, with real Serializable aborts observed:
four independently spawned workers attempted one operation, one obtained
a durable reservation and three were refused; a separate process refused
replay. Fictional tenant/account/deployment limits of 75/100/125 micro-units
were filled exactly, and the next reservations were refused. Uncertain
settlement, cross-tenant denial, expired or underquoted requests, historical
ledger preservation and unreconciled malformed rows were exercised. The
legacy unscoped costs remained unchanged; no provider transport ran.
These are synthetic bounds—not prices or production charge figures.
CI also runs this fixture on the existing fresh PostgreSQL 17 service;
that exact hosted result is a separate gate.
