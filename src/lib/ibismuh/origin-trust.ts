// The CSRF origin-trust resolver (S30) — "the wire-up".
//
// The preview deployment serves the app at https://preview-<bot-id>.space-z.ai
// behind a proxy that REWRITES the Host header on the way in. The Stage-2
// CSRF guard compared the browser's Origin against that rewritten Host, so
// every cookie-authenticated mutation from the signed-in preview browser
// died at the front door with 403 "Cross-origin request rejected" — the
// phone screenshots showed it as "AI Script + Metadata failed" and
// "Scan failed": the first real API call was the one the guard killed.
//
// This module centralizes the trust decision so the middleware stays thin
// and the rules are probe-able. Trust is decided in this order:
//
//   1. IBISMUH_STUDIO_ALLOWED_ORIGINS — explicit allow-list, one entry per
//      comma-separated value. Entries may be:
//        · a bare host ("preview-abc.space-z.ai:3000")       — exact match
//        · a full origin ("https://preview-abc.space-z.ai")  — host match
//        · a SUFFIX ("." or "*." + domain, e.g. ".space-z.ai") — the domain
//          itself and every subdomain under it. The dot is load-bearing:
//          ".space-z.ai" matches "preview-x.space-z.ai" but never
//          "evil-space-z.ai" or "space-z.ai.attacker.com".
//   2. BUILTIN PREVIEW TRUST (S38, 2026-11-06 UTC) — the Z.ai chat-bot
//      preview deployment pattern `preview-*.space-z.ai` is always trusted
//      WITHOUT operator env config, because (a) it is OUR infrastructure
//      (Z.ai's own preview platform), (b) chat-bot preview deployments
//      cannot have IBISMUH_STUDIO_ALLOWED_ORIGINS provisioned out-of-band, and
//      (c) without this default the entire Auto-Pilot pipeline is
//      unreachable from the preview — Step 1 (AI Script + Metadata) dies
//      at the CSRF door before the z SDK is ever reached. The pattern is
//      deliberately narrow (the literal `preview-` prefix + the literal
//      `space-z.ai` suffix) so an unrelated Z.ai subdomain or a lookalike
//      can never ride it. Cookie SameSite is the first CSRF line of
//      defense; this is the second, scoped to the operator's own platform.
//   3. X-Forwarded-Host — ONLY when IBISMUH_STUDIO_TRUST_FORWARDED_HOST=1, for
//      deployments whose proxy provably overwrites the header (a client-
//      spoofable X-Forwarded-Host must never be trusted blind). The first
//      chain entry is the original Host the proxy received.
//   4. The request's own Host header — direct connections, no proxy. The
//      Stage-2 default.
//
//   5. The ABSENT-Origin law (Phase 3, 2026-11): a cookie-authenticated
//      MUTATION with no Origin header at all is decided by the cookie's
//      SameSite mode, not by the trust chain — the trust chain can only judge
//      an origin that is present:
//        · DEFAULT (SameSite=Lax): absent Origin is ACCEPTED. Lax itself is
//          the first CSRF line here — a cross-site POST never rides Lax
//          cookies, and the historical Stage-2 law (Bearer clients, odd
//          non-browser same-site tooling) stays untouched.
//        · EMBEDDED mode (IBISMUH_STUDIO_COOKIE_SAMESITE=none — see
//          auth.ts/tenant.ts's EMBEDDED_COOKIES, the source of truth the
//          proxy mirrors): absent Origin is REJECTED with 403. Under None,
//          the cookie deliberately rides cross-site iframes, so SameSite no
//          longer defends the mutation — and a stripped-Origin cross-site
//          POST (fetch/XHR from a hostile parent frame, a form with no
//          origin, a hand-rolled client) would otherwise sail through the
//          "if origin present" branch unpoliced. Legitimate browsers ALWAYS
//          send Origin on cross-site POSTs, so honest embedded callers still
//          pass via the trust chain above; a client that cannot be trusted
//          to present an Origin must use a Bearer token instead.
//
// Edge-safe by construction: URL parsing and string comparison only — no
// node:* imports, no DB, no fs (the middleware's own law).

export type OriginTrustVia =
  | "allow-exact"
  | "allow-origin"
  | "allow-suffix"
  | "builtin-preview"
  | "forwarded-host"
  | "request-host"
  | "rejected";

export interface OriginTrustDecision {
  ok: boolean;
  /** How the decision was made — the rejection log names the inputs. */
  via: OriginTrustVia;
}

export interface OriginTrustInput {
  /** Raw Origin header value (callers only invoke this when present). */
  origin: string;
  /** Raw Host header value (null when absent). */
  host: string | null;
  /** Raw X-Forwarded-Host value (null when absent). */
  forwardedHost?: string | null;
  /** Parsed IBISMUH_STUDIO_ALLOWED_ORIGINS entries (see parseAllowedOrigins). */
  allowedOrigins: string[];
  /** IBISMUH_STUDIO_TRUST_FORWARDED_HOST === "1". Default false. */
  trustForwardedHost?: boolean;
}

/** Split the env knob into clean entries ("a, b" → ["a", "b"]). */
export function parseAllowedOrigins(raw: string | undefined | null): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The host part of an origin URL, lowercased; null when unparseable. */
function originHostOf(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Does `host` fall under the suffix entry `entry` (".dom" / "*.dom")?
 * The base domain itself and any dotted subdomain match; lookalikes with a
 * hyphen or a deeper attacker domain never do. */
function matchesSuffix(host: string, entry: string): boolean {
  const base = entry.replace(/^\*\./, "").replace(/^\./, "").toLowerCase();
  if (!base || !base.includes(".")) return false; // a suffix must be a domain
  return host === base || host.endsWith("." + base);
}

/**
 * Built-in preview-deployment trust (S38, 2026-11-06 UTC) — the Z.ai chat-bot
 * preview platform serves every deployment at `preview-<id>.space-z.ai`, and
 * chat-bot preview deployments cannot have IBISMUH_STUDIO_ALLOWED_ORIGINS
 * provisioned out-of-band. Without an unconditional trust here, every
 * cookie-authenticated mutation from the signed-in preview browser dies at
 * the CSRF door — the proxy rewrites Host on the way in, so the request-host
 * check fails, and the operator allow-list is empty.
 *
 * The pattern is deliberately tight: literal `preview-` prefix, then one or
 * more label chars (UUIDs, slugs, bot-ids), then the literal `.space-z.ai`
 * suffix. An unrelated Z.ai subdomain, a hyphen lookalike, or a deeper
 * attacker host can never ride it — the regex anchors to end-of-string and
 * requires the `preview-` prefix to start the first label.
 *
 * Cookie SameSite is the first CSRF line of defense; this is the second,
 * scoped to the operator's own platform so the deployed preview can actually
 * exercise the z SDK wiring S37 landed.
 */
const BUILTIN_PREVIEW_HOST_RE = /^preview-[a-z0-9][a-z0-9-]*\.space-z\.ai$/i;

function isBuiltinTrustedPreviewHost(host: string): boolean {
  // host is already lowercased by originHostOf before we get here, but the
  // /i flag keeps the regex honest if a caller forgets.
  return BUILTIN_PREVIEW_HOST_RE.test(host);
}

export function originHostTrusted(input: OriginTrustInput): OriginTrustDecision {
  const originHost = originHostOf(input.origin);
  if (!originHost) return { ok: false, via: "rejected" };

  // 1. explicit allow-list (operator-configurable; always wins so a stricter
  //    operator canNOT be silently bypassed by the built-in default)
  for (const entry of input.allowedOrigins) {
    if (entry.includes("://")) {
      try {
        if (new URL(entry).host.toLowerCase() === originHost)
          return { ok: true, via: "allow-origin" };
      } catch {
        /* malformed entry — skip it, keep policing the rest */
      }
    } else if (entry.startsWith("*.") || entry.startsWith(".")) {
      if (matchesSuffix(originHost, entry)) return { ok: true, via: "allow-suffix" };
    } else if (entry.toLowerCase() === originHost) {
      return { ok: true, via: "allow-exact" };
    }
  }

  // 2. built-in Z.ai preview-deployment trust (S38) — see isBuiltinTrustedPreviewHost.
  if (isBuiltinTrustedPreviewHost(originHost))
    return { ok: true, via: "builtin-preview" };

  // 3. the proxy-preserved original Host (opt-in — see module header)
  if (input.trustForwardedHost && input.forwardedHost) {
    const first = input.forwardedHost.split(",")[0].trim().toLowerCase();
    if (first && first === originHost) return { ok: true, via: "forwarded-host" };
  }

  // 4. the request's own Host (direct connections)
  if (input.host && input.host.toLowerCase() === originHost)
    return { ok: true, via: "request-host" };

  return { ok: false, via: "rejected" };
}

// ---------------------------------------------------------------------------
// The cookie-mutation CSRF gate (the shape the proxy actually consumes).
//
// originHostTrusted judges an origin that is PRESENT; this wrapper owns the
// ABSENT-Origin branch (module header, law 5) before delegating. Keeping the
// two laws in one pure function makes the whole decision probe-able — the
// s30 unit probe pins both the absent-origin branch and the delegation.

export type CookieMutationVia = OriginTrustVia | "absent-origin-lax" | "absent-origin-embedded";

export interface CookieMutationDecision {
  ok: boolean;
  /** How the decision was made — the proxy's rejection log names this. */
  via: CookieMutationVia;
}

export interface CookieMutationGuardInput {
  /** Raw Origin header value — null/empty when the client sent none. */
  origin: string | null;
  /** Raw Host header value (null when absent). */
  host: string | null;
  /** Raw X-Forwarded-Host value (null when absent). */
  forwardedHost?: string | null;
  /** Parsed IBISMUH_STUDIO_ALLOWED_ORIGINS entries (see parseAllowedOrigins). */
  allowedOrigins: string[];
  /** IBISMUH_STUDIO_TRUST_FORWARDED_HOST === "1". Default false. */
  trustForwardedHost?: boolean;
  /** EMBEDDED mode ACTIVE — the session cookie ships SameSite=None
   * (IBISMUH_STUDIO_COOKIE_SAMESITE=none, auth.ts/tenant.ts's
   * EMBEDDED_COOKIES law). Drives the absent-Origin branch. */
  embedded: boolean;
}

export function cookieMutationGuard(input: CookieMutationGuardInput): CookieMutationDecision {
  // An empty-string Origin is treated exactly like an absent one (the old
  // proxy code's falsy check did the same — the law is preserved, now
  // mode-aware instead of unconditional).
  const origin = input.origin?.trim();
  if (!origin) {
    // Lax default: SameSite=Lax IS the absent-Origin defense (a cross-site
    // POST never rides Lax cookies) — accept, as every Stage-2 request did.
    // Embedded/None: the cookie deliberately crosses sites, so a stripped
    // -Origin POST cannot be distinguished from a hostile one — reject.
    // The Host header and the allow-list cannot rescue this: they only
    // judge an origin the client actually presented.
    return input.embedded
      ? { ok: false, via: "absent-origin-embedded" }
      : { ok: true, via: "absent-origin-lax" };
  }
  return originHostTrusted({
    origin,
    host: input.host,
    forwardedHost: input.forwardedHost,
    allowedOrigins: input.allowedOrigins,
    trustForwardedHost: input.trustForwardedHost,
  });
}
