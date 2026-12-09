import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { get } from "@/lib/ibismuh/storage";
import { reconstructionPaths } from "@/lib/ibismuh/whiteboard/reconstruction/contract";
import { readCandidateIndex, type ReconstructionCandidateIndexEntry } from "@/lib/ibismuh/whiteboard/reconstruction/index";
import { parseReceipt } from "@/lib/ibismuh/whiteboard/reconstruction/receipts";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Unlimited-SVG reconstruction lane — the CANDIDATE LIST (master prompt
 * §9/§10: the review surface's discovery seam; the Studio panel polls this
 * route — it is the lifecycle's source of truth for the UI).
 *
 * GET → { candidates: [{ candidateId, jobStatus, candidateStatus?, reason?,
 *         createdAt, requestedBy, sourceMime, summary? }] } newest first.
 *
 * The index carries enqueue facts (job lifecycle); each entry is enriched
 * — fail-soft per entry — with the RECEIPT's standing (the candidate
 * lifecycle: normalized / approved / rejected) and the manifest summary
 * the review panel previews. An unreadable receipt degrades that entry to
 * index facts only; the route never fails because one candidate is broken.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const index = await readCandidateIndex(id);
  const candidates = await Promise.all(
    [...index.entries]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .map(async (entry: ReconstructionCandidateIndexEntry) => {
        const paths = reconstructionPaths(id, entry.candidateId);
        const receipt = await get(paths.receipt)
          .then((b) => parseReceipt(b.toString("utf8")))
          .catch(() => null);
        return {
          candidateId: entry.candidateId,
          jobStatus: entry.status,
          error: entry.error,
          createdAt: entry.createdAt,
          requestedBy: entry.requestedBy,
          sourceMime: entry.sourceMime,
          // The receipt's standing — null while the job is still running.
          candidateStatus: receipt?.status ?? null,
          rejectedReason: receipt?.rejected?.reason ?? null,
          approvedAt: receipt?.approved?.at ?? null,
          summary: receipt
            ? {
                provider: receipt.provider.id,
                model: receipt.provider.model,
                modelRevision: receipt.provider.modelRevision,
                manifest: receipt.manifest,
                admission: receipt.admission,
              }
            : null,
        };
      })
  );

  return NextResponse.json({ candidates });
}
