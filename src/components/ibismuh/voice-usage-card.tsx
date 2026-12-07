"use client";
// Programme V — the Voice Usage & Cost card (Section 9). Reads
// /api/voices/usage and renders per-provider volume, failures, estimated
// cost (with the pricing status flag), mean latency and the honest
// unmeasured list. The vocabulary is the router's tiers — nothing here
// says "unlimited" or "free" beyond the recorded lane.

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";

interface UsageRow {
  provider: string;
  requests: number;
  failures: number;
  chars: number;
  estimatedCostUsd: number;
  pricingStatus: "zero" | "provisional" | "unpriced";
  meanLatencyMs: number | null;
  tier: "zero" | "freetier" | "paid";
}

interface UsageSummary {
  windowDays: number;
  rows: UsageRow[];
  totals: { requests: number; failures: number; chars: number; estimatedCostUsd: number };
  unmeasured: string[];
}

const TIER_LABEL: Record<UsageRow["tier"], string> = {
  zero: "self-hosted",
  freetier: "free tier",
  paid: "paid",
};

export function VoiceUsageCard() {
  const [data, setData] = useState<UsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/voices/usage?days=30", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as UsageSummary);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    }
  }, []);

  useEffect(() => {
    // Await-first IIFE (the house pattern — see voice-view/director-card):
    // the rule verifies async boundaries only in effect-local code.
    void (async () => {
      await load();
    })();
  }, [load]);

  return (
    <Card className="glass border-white/8 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-sm leading-tight">Voice usage — last 30 days</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            What the narrator consumed: requests, characters, estimated cost.
            Estimates carry their pricing status; nothing is presented as verified.
          </p>
        </div>
        {data && (
          <Badge variant="outline" className="text-xs border-white/15 bg-white/5 text-zinc-300">
            {data.totals.requests} calls · {data.totals.chars.toLocaleString()} chars
            {data.totals.estimatedCostUsd > 0 && ` · ~$${data.totals.estimatedCostUsd.toFixed(2)} est.`}
          </Badge>
        )}
      </div>

      {error ? (
        <p className="text-xs text-muted-foreground py-2">Usage unavailable ({error}).</p>
      ) : !data ? (
        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading usage…
        </div>
      ) : data.rows.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">
          No voiceover generation recorded in this window yet.
        </p>
      ) : (
        <div className="max-h-64 overflow-y-auto pr-1 space-y-2">
          {data.rows.map((r) => (
            <div
              key={r.provider}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  {r.provider}{" "}
                  <span className="text-xs text-muted-foreground">({TIER_LABEL[r.tier]})</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {r.requests} calls · {r.chars.toLocaleString()} chars
                  {r.failures > 0 && ` · ${r.failures} failed`}
                  {r.meanLatencyMs !== null && ` · ${r.meanLatencyMs} ms avg`}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm">
                  {r.pricingStatus === "zero"
                    ? "$0"
                    : r.pricingStatus === "unpriced"
                      ? "—"
                      : `~$${r.estimatedCostUsd.toFixed(2)}`}
                </p>
                <p className="text-[10px] text-muted-foreground">{r.pricingStatus}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {data && data.unmeasured.length > 0 && (
        <ul className="text-[10px] text-muted-foreground leading-relaxed list-disc pl-4">
          {data.unmeasured.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}
