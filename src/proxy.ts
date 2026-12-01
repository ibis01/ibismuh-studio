// API gatekeeper — Stage 2 DEFAULT-DENY (ARCHITECTURE.md §6.3).
//
// CONVENTION (Master plan Phase 2): this file was src/middleware.ts and is now
// src/proxy.ts — Next.js 16 renamed the middleware convention to proxy
// (PROXY_FILENAME = 'proxy'; the handler export is `proxy`, the config export
// and matcher semantics are IDENTICAL). The rename retires the framework's
// deprecation warning; every behavior law below is unchanged and still
// unit-pinned by scripts/test-unit.mts reading src/proxy.ts.
//
// The opt-in lock is gone: every /api/* request now requires a valid signed
// token (session cookie or Bearer), except a small public allow-list of the
// auth bootstrap endpoints. Pages are not redirected — the single / page
// renders the register/sign-in gate until a session exists.
//
// The proxy only verifies the token's SIGNATURE + expiry (edge-safe, no
// DB). Session revocation is enforced by requireUser() at the route level,
// which resolves the Session row the cookie's jti points at.
//
// Production fail-safe: without IBISMUH_STUDIO_AUTH_SECRET a production server
// refuses to serve any non-auth endpoint (503). Local development without a
// secret warns once and stays open (npm run setup provisions one).

import { NextRequest, NextResponse } from "next/server";
import {
  pickSessionCookie,
  getAuthSecret,
  verifyToken,
} from "@/lib/ibismuh/auth-token";
import {
  READ_LIMIT,
  WRITE_LIMIT,
  clientIpFrom,
  hitBucket,
} from "@/lib/ibismuh/rate-limit";
import {
  cookieMutationGuard,
  parseAllowedOrigins,
} from "@/lib/ibismuh/origin-trust";
import { REQUEST_ID_HEADER, log } from "@/lib/ibismuh/log";
import { buildCsp } from "@/lib/ibismuh/csp";

// Reachable without a token. /api/auth/token is deliberately NOT here —
// minting an API token requires an authenticated session. /api/auth/status
// answers for signed-out browsers (it resolves nothing sensitive).
const PUBLIC_API = new Set<string>([
  "/api/auth/status",
  // 2026-11-23 hardening (Phase 10) — the readiness probe: booleans, counts
  // and versions ONLY (never env values, connection strings, emails or
  // topics). Load balancers and docker healthchecks cannot authenticate.
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/register",
  "/api/auth/verify-email",
  "/api/auth/reset-password",
  // S61 — /api/diag LEFT this list: the Vercel registration incident it was
  // added for is closed (S60 healed the deployment; the S60 record's owner
  // checklist and the route's own header both called for this). The route
  // itself stays for AUTHENTICATED incident triage — it now requires a
  // session/Bearer like every other /api/* endpoint.
  // OAuth redirect target — Google hits it with ?code&state and NO session
  // cookie; the route authenticates via the signed state token instead.
  "/api/youtube/callback",
  // Stage 7 (T-7.5) — Stripe webhook. Stripe POSTs server-to-server with no
  // session cookie; the `stripe-signature` HMAC (verified in the route
  // against IBISMUH_STUDIO_STRIPE_WEBHOOK_SECRET) is the auth. The proxy's
  // per-IP rate limit still applies (Stripe retries on 429 — fine).
  "/api/billing/webhook",
  // W-review (Phase C) — the blind review's REVIEWER surface. Independent
  // reviewers have no org account (that is the design); each route
  // authenticates by the per-assignment reviewer TOKEN (sha256-hashed at
  // rest — stronger than a session for this purpose: one session, one
  // sheet, no org surface). The operator routes (/api/review/sessions*)
  // stay behind the session/Bearer gate. The per-IP rate limit applies.
  "/api/review/view",
  "/api/review/media",
  "/api/review/submit",
  "/api/review/events",
]);

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Warn once per process, not once per request. Through the structured
// logger (S57/T-57.2) — process-level, so no request binding.
const mwLog = log.child({ mod: "proxy" });
let warnedOpenGate = false;
function warnNoSecret(): void {
  if (warnedOpenGate) return;
  warnedOpenGate = true;
  mwLog.warn(
    "IBISMUH_STUDIO_AUTH_SECRET is not set — every API answers 503 " +
      "(add it to .env — see .env.example; npm run setup provisions one)."
  );
}

export async function proxy(req: NextRequest) {
  const secret = getAuthSecret();
  const { pathname } = req.nextUrl;
  const isProd = process.env.NODE_ENV === "production";

  // S104 / P0.5 — the nonce CSP for DOCUMENTS. Pages used to bypass this
  // gate entirely (matcher was API-only) and carried the static
  // next.config CSP with 'unsafe-inline' 'unsafe-eval' — the audit's exact
  // finding. Now: every request gets a FRESH nonce, the CSP goes on the
  // REQUEST headers (Next.js reads it there and stamps its own bootstrap
  // scripts — the documented nonce mechanism) and on the response. The
  // strict contract lives in csp.ts (unit-pinned); the old static CSP is
  // GONE from next.config — two CSP headers on one document means BOTH
  // policies apply (intersection = most restrictive), a classic footgun.
  if (!pathname.startsWith("/api/")) {
    const nonce = crypto.randomUUID();
    const csp = buildCsp(nonce, { dev: !isProd });
    const docHeaders = new Headers(req.headers);
    docHeaders.set("x-ibismuh-csp-nonce", nonce);
    docHeaders.set("Content-Security-Policy", csp);
    const res = NextResponse.next({ request: { headers: docHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    return res;
  }

  // S57/T-57.1 — request correlation: every /api/* request carries a FRESH
  // x-request-id of OURS (an inbound id is untrusted client input — always
  // overwritten, never echoed), forwarded to the route handler AND returned
  // on the response, error responses included: the failing client can quote
  // it, the centralized log can be grepped for it (requestLog binds it as
  // `req`). crypto.randomUUID is WebCrypto-safe (and Node-native since 19);
  // the value is 36 chars of hex+dash — JSON.stringify escapes anything a
  // crafted inbound id could have tried to inject, and we generate ours.
  const requestId = crypto.randomUUID();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  // S104 — API responses carry the CSP too (hygiene: a JSON body that ever
  // renders as a document inherits the same law). Static per-request nonce —
  // cheap, and consistent with the documents.
  const apiCsp = buildCsp(crypto.randomUUID(), { dev: !isProd });
  const respond = (body: unknown, status: number, headers: Record<string, string> = {}) =>
    NextResponse.json(body, {
      status,
      headers: { [REQUEST_ID_HEADER]: requestId, "Content-Security-Policy": apiCsp, ...headers },
    });
  const rlog = mwLog.child({ req: requestId });

  // Coarse per-IP rate limit — runs BEFORE auth so unauthenticated floods
  // are shed at the door (login adds its own lockout; budget.ts caps provider
  // spend). Reads 600/min, writes 90/min per IP — generous for a human-driven
  // studio, hostile to runaway loops and scripted abuse.
  if (req.method !== "OPTIONS") {
    const write = req.method !== "GET" && req.method !== "HEAD";
    const hit = hitBucket(
      `${write ? "w" : "r"}:${clientIpFrom(req.headers)}`,
      write ? WRITE_LIMIT : READ_LIMIT
    );
    if (!hit.ok)
      return respond(
        { error: "Too many requests — slow down and try again shortly" },
        429,
        { "Retry-After": String(hit.retryAfterSec) }
      );
  }

  if (PUBLIC_API.has(pathname)) {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", apiCsp);
    return res;
  }

  // PRODUCTION FAIL-SAFE — no secret, no data.
  if (!secret) {
    if (isProd || process.env.IBISMUH_STUDIO_REQUIRE_AUTH !== "0") {
      warnNoSecret();
      return respond(
        { error: "IBISMUH_STUDIO_AUTH_SECRET is not configured — sign-in is unavailable" },
        503
      );
    }
  }

  const bearer = req.headers.get("authorization");
  const token =
    bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : pickSessionCookie((n) => req.cookies.get(n)?.value);

  const payload = await verifyToken(token, secret);
  if (!payload || payload.s === "state") {
    return respond(
      { error: "Authentication required — sign in to use Ibismuh Studio" },
      401
    );
  }

  // CSRF guard for cookie-authenticated mutations (the whole decision lives
  // in origin-trust.ts's cookieMutationGuard — the s30 probe pins the matrix):
  //   · an Origin that IS present must match a trusted origin. Trust is
  //     decided by origin-trust.ts:
  //   1. IBISMUH_STUDIO_ALLOWED_ORIGINS — explicit allow-list; SUFFIX entries
  //      (".space-z.ai" / "*.space-z.ai") cover the domain and every
  //      subdomain under it — the preview deployment's proxy rewrites the
  //      Host header, so the Stage-2 Host comparison alone rejected every
  //      mutation from the signed-in preview browser (the phone screenshots'
  //      "AI Script + Metadata failed / Cross-origin request rejected").
  //   2. S38 BUILTIN PREVIEW TRUST — `preview-*.space-z.ai` (Z.ai chat-bot
  //      preview platform) is always trusted, no env config needed — the
  //      chat-bot preview deployment cannot have IBISMUH_STUDIO_ALLOWED_ORIGINS
  //      provisioned out-of-band, so without this default the z SDK wiring
  //      is unreachable from the deployed preview.
  //   3. X-Forwarded-Host — only when IBISMUH_STUDIO_TRUST_FORWARDED_HOST=1 and
  //      the proxy provably overwrites the header.
  //   4. The request's own Host header (direct connections, no proxy).
  //   · an ABSENT Origin is decided by the cookie's SameSite mode (the
  //     absent-origin law, origin-trust.ts header §5):
  //       – DEFAULT Lax: accepted (unchanged since Stage 2 — Lax itself is
  //         the absent-Origin defense; Bearer clients are unaffected).
  //       – EMBEDDED (SameSite=None, IBISMUH_STUDIO_COOKIE_SAMESITE=none):
  //         REJECTED 403. Under None the cookie deliberately crosses sites,
  //         so SameSite no longer defends a mutation whose Origin was
  //         stripped — the untrusted-origin path above already handles
  //         hostile origins that ARE present; this closes the stripped-
  //         Origin hole. The embedded flag reads the SAME env knob with the
  //         SAME expression as auth.ts/tenant.ts's EMBEDDED_COOKIES (the
  //         source of truth) — the proxy must not import those DB-backed
  //         modules, so the mirror is commented into place instead.
  if (payload.s === "session" && MUTATING.has(req.method)) {
    const decision = cookieMutationGuard({
      origin: req.headers.get("origin"),
      host: req.headers.get("host"),
      forwardedHost: req.headers.get("x-forwarded-host"),
      allowedOrigins: parseAllowedOrigins(process.env.IBISMUH_STUDIO_ALLOWED_ORIGINS),
      trustForwardedHost: process.env.IBISMUH_STUDIO_TRUST_FORWARDED_HOST === "1",
      // auth.ts / tenant.ts EMBEDDED_COOKIES, mirrored (see the absent-origin
      // law above): the session cookie ships SameSite=None iff the knob is
      // "none" — exactly the expression those modules compile their cookie
      // options from.
      embedded: process.env.IBISMUH_STUDIO_COOKIE_SAMESITE === "none",
    });
    if (!decision.ok) {
      // The operator-facing diagnostic: everything needed to configure the
      // allow-list precisely, and nothing secret — request-bound (S57), so
      // the rejected call's own response header points at this line.
      const origin = req.headers.get("origin");
      rlog.warn(
        decision.via === "absent-origin-embedded"
          ? `CSRF guard rejected ${req.method} ${pathname}: ABSENT Origin while the session cookie ships SameSite=None ` +
            `(IBISMUH_STUDIO_COOKIE_SAMESITE=none) — a stripped-Origin cross-site POST cannot ride None cookies. ` +
            `Browsers always send Origin on cross-site POSTs; a client that presents none must use a Bearer token.`
          : `CSRF guard rejected ${req.method} ${pathname}: ` +
            `origin=${origin ?? "?"} host=${req.headers.get("host") ?? "?"} ` +
            `x-forwarded-host=${req.headers.get("x-forwarded-host") ?? "?"} — ` +
            `add the origin to IBISMUH_STUDIO_ALLOWED_ORIGINS (a suffix entry like ".space-z.ai" covers every subdomain).`
      );
      return respond({ error: "Cross-origin request rejected" }, 403);
    }
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", apiCsp);
  return res;
}

// Runtime: Node.js (Next 16 compiles ALL middleware/proxy to Node — the
// functions-config-manifest pins "/_middleware": {"runtime": "nodejs"} with
// or without an explicit config; under the proxy convention the same Node
// runtime applies). Node middleware on Vercel REQUIRES Fluid
// Compute, which vercel.json ("fluid": true) now enables for this project —
// before that, every /api/* invocation died with a bare 500 while pages
// still rendered (pages don't match this matcher), so the breakage was
// invisible until registration was attempted. The proxy itself stays
// WebCrypto-only (see auth-token.ts "Edge-safe token utilities") and must
// never import node:* APIs regardless.
//
// S104 / P0.5 — the matcher now ALSO matches documents (everything except
// the framework's immutable asset paths) so they can carry the nonce CSP;
// the /api/* branch is unchanged. csp.ts is pure (no imports) so the edge
// contract stays clean.
export const config = {
  matcher: [
    "/api/:path*",
    // _next/hmr: the dev HMR websocket upgrade. Upgrades must NEVER ride the
    // document gate — an edge-layer response cannot produce a valid 101
    // (observed live: the upgrade socket answered HTTP/0.9 garbage, which
    // strands the dev client's HMR socket; the same hygiene class as the
    // _next/static and _next/image exclusions). Verified live on 16.4.6:
    // the raw upgrade to /_next/hmr answers 101 while the middleware rides
    // only non-matched paths.
    "/((?!api/|_next/static|_next/image|_next/hmr|favicon.ico).*)",
  ],
};
