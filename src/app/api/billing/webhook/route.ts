// POST /api/billing/webhook — Stage 7 T-7.5: Stripe webhook receiver.
//
// Receives Stripe events for subscription lifecycle updates. The webhook
// is the SOLE source of truth for Subscription status — billing writes go
// through this endpoint, never through the user's own session.
//
// The handler logic lives in src/lib/ibismuh/billing.ts (processStripeEvent)
// so the route can be a thin wrapper; routes are forbidden from importing
// @/lib/db directly (the tf/no-raw-db-in-api rule — billing writes are
// global, not per-tenant, so the lib is the right home).
//
// Events handled (in billing.ts):
//   - checkout.session.completed    → create a Subscription row with the
//                                      Stripe customer + subscription ids.
//   - customer.subscription.updated  → update status + currentPeriodEnd.
//   - customer.subscription.deleted   → status:"canceled".
//   - invoice.paid                   → write a CreditGrant row for the period
//                                      (idempotent on the invoice id).
//   - invoice.payment_failed         → a non-canceled subscription moves to
//                                      past_due immediately (the spend gates
//                                      read the Subscription row — a delayed
//                                      subscription.updated must not keep a
//                                      lapsed account spending).
//
// Signature verification (Stage 7.1 fix #1 — FAIL-CLOSED):
//   * IBISMUH_STUDIO_STRIPE_WEBHOOK_SECRET set  → the `stripe-signature` header
//     is REQUIRED and verified (HMAC SHA-256 + 300s replay window). A
//     missing or invalid signature is a 401 — the request is never
//     processed. This closes the old hole where a configured secret was
//     silently skipped when the header was absent.
//   * Secret NOT set → the endpoint refuses EVERYWHERE by default. Local
//     development may opt in with IBISMUH_STUDIO_ALLOW_UNSIGNED_WEBHOOKS=1 —
//     an explicit, per-environment escape hatch that must never be set in
//     production. In production (NODE_ENV=production) a missing secret is
//     a 500 server misconfiguration; outside production it is a 401.
//
// The endpoint is PUBLIC — no auth. Stripe can't authenticate against our
// session cookie. The signature is the auth.
//
// BODY-SIZE GATE (P1 — external current-main audit finding): the endpoint is
// public and the old handler buffered the entire body before any check, so an
// unauthenticated client could drive unbounded request buffering. The cap
// (MAX_WEBHOOK_BODY_BYTES in billing.ts — 1 MiB, with the documented
// rationale) is enforced BEFORE full buffering/parsing: a request that
// announces an over-limit Content-Length is refused on the header alone, and
// a lying/absent header (chunked) is caught mid-stream by the capped reader,
// which bails at the first byte past the cap and never buffers the rest.
// Oversized payloads answer 413 WITHOUT signature verification — the size
// wall precedes auth by design (Stripe's guidance: refuse oversized payloads
// without reading them; signature work on a refused body is wasted CPU).
// In-limit payloads behave EXACTLY as before: raw bytes → JSON parse (400 on
// malformed) → the fail-closed signature flow below. No request body is ever
// logged — error logs carry only the failure, not the payload.

import { NextRequest, NextResponse } from "next/server";
import {
  MAX_WEBHOOK_BODY_BYTES,
  processStripeEvent,
  readWebhookBodyCapped,
  recordWebhookDeadLetter,
  verifyStripeSignature,
  type StripeEvent,
} from "@/lib/ibismuh/billing";
import { requestLog } from "@/lib/ibismuh/log";

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const secret = process.env.IBISMUH_STUDIO_STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const isProduction = process.env.NODE_ENV === "production";

  // Gate 1 — the cheap header wall: refuse an announced over-limit body
  // before reading a single byte. A garbage or absent header falls through
  // to the streaming cap (gate 2), which is the authority.
  const contentLength = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BODY_BYTES) {
    requestLog(req, { mod: "billing:webhook" }).warn("webhook body over the documented cap — refused on Content-Length", {
      contentLength,
      cap: MAX_WEBHOOK_BODY_BYTES,
    });
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  // Gate 2 — the streaming cap: read the body under the hard byte limit.
  // Returns null when the payload breaches the cap mid-stream (chunked or
  // lying header); throws only on a transport fault (client abort), which
  // answers 400 without a size verdict.
  let raw: string;
  try {
    const read = await readWebhookBodyCapped(req, MAX_WEBHOOK_BODY_BYTES);
    if (read === null) {
      requestLog(req, { mod: "billing:webhook" }).warn("webhook body breached the cap mid-stream — refused before parse", {
        cap: MAX_WEBHOOK_BODY_BYTES,
      });
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    raw = read;
  } catch {
    return NextResponse.json({ error: "Unreadable body" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!secret) {
    // Fail-closed: an unconfigured webhook endpoint accepts NOTHING. The
    // only bypass is the explicit dev opt-in — refused outright in
    // production regardless (defence in depth against a copied .env).
    if (isProduction) {
      requestLog(req, { mod: "billing:webhook" }).error("IBISMUH_STUDIO_STRIPE_WEBHOOK_SECRET missing in production — rejecting event");
      return NextResponse.json({ error: "Webhook misconfigured" }, { status: 500 });
    }
    if (process.env.IBISMUH_STUDIO_ALLOW_UNSIGNED_WEBHOOKS !== "1") {
      return NextResponse.json(
        { error: "Webhook not configured — set IBISMUH_STUDIO_STRIPE_WEBHOOK_SECRET (or IBISMUH_STUDIO_ALLOW_UNSIGNED_WEBHOOKS=1 in local dev)" },
        { status: 401 }
      );
    }
    requestLog(req, { mod: "billing:webhook" }).warn("accepting UNSIGNED event — IBISMUH_STUDIO_ALLOW_UNSIGNED_WEBHOOKS=1 (DEV ONLY)");
  } else {
    // Secret configured → the signature header is mandatory, no matter the
    // environment. Missing header and bad signature are both 401.
    if (!sig) {
      return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 401 });
    }
    const verified = await verifyStripeSignature(raw, sig, secret);
    if (!verified) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  const event = body as { type?: string };
  if (!event?.type) {
    return NextResponse.json({ error: "Missing event type" }, { status: 400 });
  }

  try {
    const outcome = await processStripeEvent(event as Parameters<typeof processStripeEvent>[0]);
    return NextResponse.json({ received: true, ...(outcome === "duplicate" ? { duplicate: true } : {}) });
  } catch (err) {
    requestLog(req, { mod: "billing:webhook" }).error("handler failed", { err });
    // Phase 9 — THE DEAD-LETTER STORE (billing.ts recordWebhookDeadLetter —
    // its header is the law). The event passed authentication and failed
    // HANDLING: Stripe's retry budget is finite, and when it gives up the
    // only copy of the event was the wire. The raw payload is persisted
    // best-effort so scripts/webhook-redrive.mts can replay it through the
    // SAME handler (processStripeEvent) once the failure is fixed. The write
    // never breaks the response: the 500 below is the contract Stripe
    // retries on, and a failed dead-letter write is logged, not thrown.
    await recordWebhookDeadLetter({
      event: event as StripeEvent,
      payload: raw,
      error: err,
    });
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
}
