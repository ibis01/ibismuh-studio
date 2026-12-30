import type { NextConfig } from "next";

// Security headers (Stage 1, task T-1.6 in TASKS.md).
//
// Deliberate omissions, revisited in Stage 4a once the production origin is
// fixed:
//   - X-Frame-Options / CSP frame-ancestors: the studio is previewed inside
//     cross-origin sandbox iframes; a blanket DENY would break those embeds.
//   - COEP require-corp: would break any cross-origin subresource lacking
//     CORP headers (risky until the media pipeline is fully CDN-backed).
//
// S104 / P0.5 — the CSP moved OUT of this file: a static header cannot carry
// a per-request nonce, so middleware now owns the policy entirely
// (src/proxy.ts + csp.ts — production script-src is 'self' 'nonce-…'
// 'strict-dynamic', NO unsafe-inline, NO unsafe-eval; style-src keeps its
// documented unsafe-inline exception). A static CSP here would ALSO apply
// (browsers intersect multiple policies = most restrictive wins) and break
// the nonce-stamped scripts. These headers keep applying to every route
// including the static assets the middleware matcher skips.

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // HSTS is a no-op over plain http (localhost/previews) and enforced once TLS
  // terminates in front of the standalone server.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // DEV-ONLY — Next 16.4's cross-site dev-resource guard (blockCrossSiteDEV)
  // blocks every /_next/* request and WebSocket upgrade whose Origin host is
  // not localhost — and its default allowlist does NOT include 127.0.0.1 or
  // any preview host. Live repro (2026-11-29): the dev HMR socket from the
  // 127.0.0.1 browser got a bare "Unauthorized" body, the bootstrap's
  // waitForWebpackRuntimeHotUpdate never resolved, and EVERY page sat on the
  // "Warming up the forge…" splash forever with a clean console — the same
  // stall the sandboxed preview browsers hit (their Origin host is the
  // preview platform). The hosts below are the access surfaces this dev
  // server is actually opened from: loopback, the sandbox machine's own
  // IP/hostname, and the Z.ai preview platform (preview-*.space-z.ai — the
  // SAME origin family origin-trust.ts's S38 builtin preview trust already
  // accepts for cookie mutations). Production builds ignore this option.
  allowedDevOrigins: [
    "127.0.0.1",
    "21.0.10.104",
    "c-6b0c1786-1463cd94-1222e720a595",
    "**.c-6b0c1786-1463cd94-1222e720a595",
    "**.space-z.ai",
  ],
  // Turbopack workspace root — pinned to THIS repo directory. Without an
  // explicit root, Turbopack infers one by walking UP from the project and
  // warns when a stray package-lock.json sits OUTSIDE the repo (observed on
  // the operator's dev box: /home/<user>/package-lock.json left by an
  // accidental npm install in the home directory — "Next.js ignored
  // package-lock.json in … set `turbopack.root` in your Next.js config").
  // Pinning ends the walk (and the warning): the stray file is simply
  // outside the workspace. The durable cleanup on the machine is deleting
  // the stray file itself; the pin keeps the dev boot clean regardless.
  turbopack: {
    root: __dirname,
  },
  // Prisma 7 (P1012 migration): the runtime client rides driver adapters —
  // better-sqlite3 is a NATIVE module the server bundler must never trace
  // into the bundle (same class as the query-engine lesson below).
  serverExternalPackages: [
    "@prisma/adapter-better-sqlite3",
    "@prisma/adapter-pg",
    "better-sqlite3",
    "pg",
  ],
  // Strict TypeScript is enforced: `npm run typecheck` and the build both fail
  // on compiler errors. (ignoreBuildErrors was removed 2025-10 per the security
  // audit — all previously-suppressed errors were fixed at the source.)
  reactStrictMode: true,
  devIndicators: false,
  // S105 addendum — the Docker production smoke caught the first real
  // deployment bug the gate exists for: `output: "standalone"` traces files
  // through nft, and the Prisma QUERY ENGINE binary
  // (node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node)
  // is loaded via a dynamic path the tracer misses — the standalone server
  // died at boot with "Prisma Client could not locate the Query Engine".
  // Trace the whole generated-client directory (engine + schema copy) into
  // every bundle; a few MB, and every standalone deployment carries the
  // engine its platform's generate produced.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/.prisma/client/**", "./node_modules/@prisma/client/**"],
    "/api/projects/*/narration": ["./scripts/story-local-tts.py", "./scripts/local-piper-extra-manifest.json"],
    "/api/voices/library/audition": ["./scripts/story-local-tts.py", "./scripts/local-piper-extra-manifest.json"],
    "/api/settings/voices/preview": ["./scripts/story-local-tts.py", "./scripts/local-piper-extra-manifest.json"],
    "/api/settings/ai": ["./scripts/story-local-tts.py", "./scripts/local-piper-extra-manifest.json"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
