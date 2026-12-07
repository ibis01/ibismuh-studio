// GET /api/voices/usage — the voice usage & cost dashboard (Programme V,
// Section 9): per-provider requests, failures, characters synthesized,
// ESTIMATED cost (provisional pricing, honestly flagged), mean latency —
// over a window (default 30 days, max 365). Honest holes (cache reuse,
// unreconciled pricing) are STATED in the payload, never papered over.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { voiceUsageSummary } from "@/lib/ibismuh/voice-usage";
import { VOICE_TIERS } from "@/lib/ibismuh/voice-router";
import { db } from "@/lib/ibismuh/tenant-db";

function tierOf(providerId: string): "zero" | "freetier" | "paid" {
  if ((VOICE_TIERS.zero as readonly string[]).includes(providerId)) return "zero";
  if ((VOICE_TIERS.freetier as readonly string[]).includes(providerId)) return "freetier";
  return "paid";
}

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: the aggregation below is per-user

  const url = new URL(req.url);
  const daysRaw = Number(url.searchParams.get("days") ?? "30");
  const windowDays = Number.isFinite(daysRaw) ? Math.min(365, Math.max(1, Math.round(daysRaw))) : 30;

  const summary = await voiceUsageSummary(db, auth.ctx.userId, windowDays, tierOf);
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}
