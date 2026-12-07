// Programme V — the voice usage & cost dashboard (Section 9): what the
// narrator actually consumed — requests, failures, characters synthesized,
// ESTIMATED provider cost, latency — per provider, over a window.
//
// Honesty laws (the task's Section 9, as code):
//   - a provider is described by its RECORDED tier; "unlimited" and "free"
//     appear nowhere (the router's cost classes are the vocabulary);
//   - estimated cost carries a pricingStatus: "zero" (self-hosted lanes),
//     "provisional" (documented list price, not reconciled against a live
//     bill — the spend.ts PRICING_STATUS discipline), or "verified"
//     (operator-reconciled — none are, yet, and none CLAIM to be);
//   - cache reuse: the resume path (a scene WAV restored instead of
//     re-synthesized) is NOT yet metered per-call — the dashboard reports
//     it as unmeasured rather than fabricating a number.
//
// The aggregation rides raw SQL over UsageRecord (capability = "tts"),
// following usage-sql.ts's S60 portability law: every identifier
// double-quoted, the failure predicate is NOT "ok" — the same query runs
// on SQLite and Postgres unchanged.

import type { RawQueryable } from "./usage-sql";

export const VOICE_USAGE_VERSION = 1;

/** ESTIMATED micro-USD per CHARACTER, from the providers' documented list
 *  prices (per 1M characters, divided down). Provisional by definition —
 *  the operator reconciles against live bills before any number here is
 *  called verified. Zero-cost lanes are EXPLICIT zeros (not guesses). */
const EST_MICRO_USD_PER_CHAR: Readonly<Record<string, number>> = Object.freeze({
  // zero-cost lanes (self-hosted or gateway-covered) — explicit:
  zai: 0, // gateway-covered studio voices
  selfhost: 0,
  kokoro: 0,
  voicestudio: 0,
  piper: 0,
  heygen: 0, // free tier (rate-limited, expiry-dated — not unlimited)
  edge: 0, // unofficial free lane (service-changeable — not unlimited)
  cloudflare: 0, // Neuron-metered free allowance; overage pricing lives on Cloudflare's page
  // paid lanes (documented list price → per-char; provisional):
  openai: 15, // gpt-4o-mini-tts ≈ $15 / 1M chars
  elevenlabs: 300, // creator-tier ≈ $0.30 / 1k chars
  gemini: 30, // flash-TTS ≈ $30 / 1M chars (documented)
  "google-tts": 16, // Neural2 ≈ $16 / 1M chars (Studio voices bill higher)
  azure: 15, // Neural ≈ $15 / 1M chars
  cartesia: 40, // sonic ≈ $40 / 1M chars (doc band)
  deepgram: 90, // Aura ≈ $0.09 / 1k chars
  playht: 80, // Play3.0-mini ≈ $0.08 / 1k chars
  zhipu: 0, // GLM-TTS list price not reconciled — counted as UNPRICED below
  qwen3: 0, // DashScope quota-band pricing not reconciled — UNPRICED below
});

const UNPRICED_PROVIDERS = new Set(["zhipu", "qwen3"]);

export interface VoiceUsageRow {
  readonly provider: string;
  readonly requests: number;
  readonly failures: number;
  /** Characters synthesized (the metered inputTokens column for tts rows). */
  readonly chars: number;
  /** ESTIMATED cost in USD (the provisional per-char table × chars). */
  readonly estimatedCostUsd: number;
  readonly pricingStatus: "zero" | "provisional" | "unpriced";
  /** Mean latency of the OK rows (ms) — null when no ok rows. */
  readonly meanLatencyMs: number | null;
  /** The router's tier for this provider (the honest cost vocabulary). */
  readonly tier: "zero" | "freetier" | "paid";
}

export interface VoiceUsageSummary {
  readonly version: typeof VOICE_USAGE_VERSION;
  readonly windowDays: number;
  readonly since: string;
  readonly rows: readonly VoiceUsageRow[];
  readonly totals: {
    readonly requests: number;
    readonly failures: number;
    readonly chars: number;
    readonly estimatedCostUsd: number;
  };
  /** Honest holes in the metering, stated rather than papered over. */
  readonly unmeasured: readonly string[];
}

interface UsageAgg {
  provider: string;
  requests: bigint;
  failures: bigint;
  chars: bigint;
  meanLatency: number | null;
}

/** Aggregate the TTS usage rows for one user over the window. */
export async function voiceUsageSummary(
  db: RawQueryable,
  userId: string,
  windowDays: number,
  tierOf: (providerId: string) => "zero" | "freetier" | "paid",
): Promise<VoiceUsageSummary> {
  const since = new Date(Date.now() - windowDays * 24 * 3600 * 1000);
  const rows = await db.$queryRaw<UsageAgg[]>`
    SELECT "provider" AS provider,
           COUNT(*) AS requests,
           SUM(CASE WHEN NOT "ok" THEN 1 ELSE 0 END) AS failures,
           SUM(COALESCE("inputTokens", 0)) AS chars,
           AVG(CASE WHEN "ok" THEN CAST("latencyMs" AS DOUBLE PRECISION) END) AS "meanLatency"
    FROM "UsageRecord"
    WHERE "userId" = ${userId}
      AND "capability" = 'tts'
      AND "createdAt" >= ${since}
    GROUP BY "provider"
    ORDER BY "chars" DESC`;

  const usageRows: VoiceUsageRow[] = rows.map((r) => {
    const chars = Number(r.chars);
    const perChar = EST_MICRO_USD_PER_CHAR[r.provider];
    const pricingStatus: VoiceUsageRow["pricingStatus"] = UNPRICED_PROVIDERS.has(r.provider)
      ? "unpriced"
      : perChar === 0
        ? "zero"
        : "provisional";
    return {
      provider: r.provider,
      requests: Number(r.requests),
      failures: Number(r.failures),
      chars,
      estimatedCostUsd:
        perChar !== undefined && pricingStatus === "provisional"
          ? Math.round(((chars * perChar) / 1_000_000) * 10000) / 10000
          : 0,
      pricingStatus,
      meanLatencyMs: r.meanLatency !== null && Number.isFinite(Number(r.meanLatency)) ? Math.round(Number(r.meanLatency)) : null,
      tier: tierOf(r.provider),
    };
  });

  return {
    version: VOICE_USAGE_VERSION,
    windowDays,
    since: since.toISOString(),
    rows: usageRows,
    totals: {
      requests: usageRows.reduce((n, r) => n + r.requests, 0),
      failures: usageRows.reduce((n, r) => n + r.failures, 0),
      chars: usageRows.reduce((n, r) => n + r.chars, 0),
      estimatedCostUsd: Math.round(usageRows.reduce((n, r) => n + r.estimatedCostUsd, 0) * 10000) / 10000,
    },
    unmeasured: [
      "cache reuse (resumed scene WAVs are not yet metered per-call — reported as unmeasured, never estimated)",
      ...usageRows.filter((r) => r.pricingStatus === "unpriced").map((r) => `${r.provider}: list price not reconciled — no cost number is claimed`),
    ],
  };
}
