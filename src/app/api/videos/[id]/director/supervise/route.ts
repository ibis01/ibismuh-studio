import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import * as storage from "@/lib/ibismuh/storage";
import { criticReportKey, parseCriticReport } from "@/lib/ibismuh/video-critic";
import { parseQcReport } from "@/lib/ibismuh/qc-policy";
import type { QcCheck } from "@/lib/ibismuh/qc";
import { supervise } from "@/lib/ibismuh/director/supervisor";
import { resolveRowLane } from "@/lib/ibismuh/lane-contracts";

type Ctx = { params: Promise<{ id: string }> };

/**
 * S7 — the supervisory loop's READ-ONLY projection route (ADR 0003 step 3).
 *
 * POST compiles the standing evidence — the stored critic report (if any)
 * + the row's QC battery report + the row's persisted lane — into
 * targeted, human-gated scene-revision REQUESTS. THE LAW: this route
 * PERSISTS NOTHING and APPLIES NOTHING — the loop proposes; the human
 * routes each request through the EXISTING seams (the Director card's
 * approve gates, the scene repair routes, the re-render button). The
 * response carries the proposals, the honest declarations (the standing
 * autonomy law among them) and the evidence every request cites.
 *
 * The proposals' persistence into the scene-revisions chain is the named
 * follow-up slice (the append-only law deserves its own review; the human
 * gate must not regress to auto-apply while it lands).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  // The persisted identity (ADR 0004): the column wins; a NULL column
  // derives from the legacy pair (the S2 law, verbatim).
  const lane = resolveRowLane(video.lane, video.format, video.renderMode);
  const laneId = lane.status === "resolved" ? lane.lane.type : null;

  // The standing evidence: the critic report (storage, may be absent) and
  // the QC battery report (the row's column, may be stale or absent — the
  // supervision declares what it could not see).
  const stored = await storage.get(criticReportKey(id)).catch(() => null);
  const critic = stored ? parseCriticReport(stored.toString("utf8")) : null;
  const qc = parseQcReport(video.qcReport);
  const checks: QcCheck[] = qc?.checks ?? [];

  const result = supervise(laneId, critic, checks);

  return NextResponse.json({
    lane: laneId,
    criticRan: critic?.engine.ran ?? false,
    checkedAt: critic?.checkedAt ?? null,
    proposals: result.proposals,
    declared: result.declared,
  });
}
