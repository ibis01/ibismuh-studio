# SECURITY FIX REPORT — the public billing webhook body-size gate

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

**Commit:** `a6bced3` ("P1 security: the public webhook body-size gate")
**Baseline it fixes:** audit finding on `2133409c…` — "the billing webhook handler buffers/clones and parses the request body before signature verification; no handler-level size cap is visible in the inspected handler. Because the route is public, impose an explicit byte limit before full buffering/parsing and also verify the platform/ingress limit."

## Status legend used in this report
- **Implemented and tested** — code landed, tests executed against the real route handler in-process, results captured.
- **Implemented but not independently verified** — code landed and locally tested; the second-layer/production verification requires infrastructure this environment does not have.
- **Not implemented** — deliberately not touched.
- **Blocked by external provisioning** — cannot be executed without an operator-provisioned resource.

## Implemented and tested

### 1. The documented byte limit, enforced BEFORE buffering/parsing
- `src/lib/ibismuh/billing.ts` exports `MAX_WEBHOOK_BODY_BYTES = 1_048_576` (1 MiB). The constant's block comment documents the rationale: Stripe's own guidance is to refuse oversized payloads without reading them; real Stripe event bodies sit far below this; the value also sits well under the platform ingress layer's documented request-body limit (Vercel serverless: 4.5 MB), so the two layers are independent defence.
- A new streaming reader, `readWebhookBodyCapped(req, maxBytes)`, reads the body chunk-wise, refuses at the FIRST chunk past the cap, and **cancels the stream** — the remainder is never buffered. Chunks are concatenated before UTF-8 decode, so multi-byte characters split across chunk boundaries decode byte-identically (signature compatibility preserved by construction).

### 2. The route (`src/app/api/billing/webhook/route.ts`)
- **Gate 1 (cheap header wall):** an announced `Content-Length` over the cap answers **413** before a single body byte is read. A garbage or absent header falls through to Gate 2.
- **Gate 2 (streaming cap):** the body is read under the hard byte limit; a mid-stream breach answers **413** without parsing. A transport fault (client abort) answers **400** without a size verdict.
- Everything downstream is unchanged: JSON parse → 400 on malformed; the fail-closed secret/signature flow (missing secret → 401 dev / 500 production; missing header → 401; bad signature → 401; dev opt-in only outside production); the dead-letter path for authenticated-but-failed events. **Raw-body signature verification still sees the exact sender bytes for every in-limit payload.**
- Oversized payloads are refused **without** signature verification — the size wall precedes auth by design (Stripe-mirrored; signature work on a refused body is wasted CPU).
- No request bodies, secrets, credentials or payment data are logged; the two new log lines carry only the decision (content-length, cap) — never payload content.

### 3. Regression tests (`scripts/test-billing.mts`, new suite "P1 — webhook body-size cap")
Executed against the REAL route handler in-process (`NextRequest` → `POST`, the suite's existing pattern). Captured results (2026-12-06):

```
✓ oversized body (announced Content-Length) → 413 even WITH a valid signature
✓ oversized body with NO content-length header (stream body) → 413 mid-stream
✓ IN-LIMIT body with a valid signature still processes → 200 (no regression from the gate)
✓ multi-byte utf8 split across stream chunks still verifies (chunk-boundary decode)
plus the pre-existing auth battery (missing header/bad sig/tampered/valid/missing-secret/
dev-opt-in/malformed-JSON) — full suite: 44 passed, 0 failed
```

The oversized fixtures also assert **no residue**: no `ProcessedWebhookEvent` row, no `WebhookDeadLetter` row.

### 4. What was deliberately NOT weakened
Tenant isolation, rate limits, the signature scheme (HMAC SHA-256 + 300 s replay window, constant-time compare), the fail-closed defaults, and the dead-letter/redrive contract are untouched — verified by the full pre-existing suites (`test:billing` 44/44, `test:webhook-dead-letter` 6/6, `test:route-guards`, `test:tenant-isolation` in the post-phase `npm run check`, exit 0).

## Implemented but not independently verified

- **The platform/ingress request-size limit in a live deployment.** The code documents the expectation (handler 1 MiB < ingress 4.5 MB on Vercel serverless) and the constant's comment names it as the handler-level wall, not a claim about the ingress. Verifying the deployed host's actual behavior requires a provisioned staging deployment — **pending operator provisioning** (see REMAINING_RELEASE_BLOCKERS.md).
- **Memory-boundedness under a real oversized upload in staging.** Bounded memory is by construction (the reader bails at the first over-cap chunk and cancels the stream; nothing past the cap is buffered) and the in-process tests pin the refusal behavior — but the audit's "memory remains bounded in staging" drill needs the staging host.

## Not implemented
- Nothing else in the auth/tenant/rate-limit surface was changed — per the prompt's instruction not to weaken security or perform unrelated refactoring.

## Verification trail
- `npm run typecheck` — clean. `npm run lint` — clean.
- `npm run test:billing` — 44 passed, 0 failed (includes the 4 new tests).
- `npm run test:webhook-dead-letter` — 6 passed, 0 failed (drives the same modified route).
- Full `npm run check` after the phase — exit 0.
