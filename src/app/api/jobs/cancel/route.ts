import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { requestJobCancel, type JobKind } from "@/lib/ibismuh/jobs";
import { resumableKinds } from "@/lib/ibismuh/queue-handlers";
import { parseJsonBody, jobCancelSchema } from "@/lib/ibismuh/api-schemas";

/**
 * POST — stop a running background job (user-facing Stop button).
 * Body: { entityId: string, kind: JobKind }
 *
 * Cancellation is cooperative: the flag lands instantly and the job body
 * unwinds at its next checkpoint (≤500ms inside the AI retry machinery,
 * mid-cool-down included). The job row is recorded as "cancelled" once the
 * body finishes unwinding; entity state (video status/error) is handled by
 * the job body itself.
 */

// The cancellable kinds ARE the resumable kinds — both mean "every kind a
// route can start", so both must derive from the LIVE handler registry.
// This used to be a hand-maintained literal and it drifted exactly the way
// resumableKinds() itself had (see its own history note): "whiteboard"
// (S67) and six other registered kinds (research, stock, director,
// continuity, slide, qc) were never added, so pressing Stop on a running
// whiteboard render 400'd with "Unknown job kind" — an uncancellable
// render. The S75 E12 queue drill pinned the fix.
const KINDS: JobKind[] = resumableKinds();

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  // Shared Zod admission (Phase 5): id shape + length walls before the
  // registry lookup.
  const parsed = await parseJsonBody(req, jobCancelSchema);
  if (!parsed.ok)
    return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { entityId, kind } = parsed.data;
  if (!KINDS.includes(kind as JobKind))
    return NextResponse.json(
      { error: `Unknown job kind "${kind}"` },
      { status: 400 }
    );

  if(kind==="studio-original-music")return NextResponse.json({error:"Cancel original music from the workshop"},{status:409});
  if (kind === "studio-slide-direction") return NextResponse.json({ error: "Cancel slide direction from the authored slides workspace" }, { status: 409 });

  // Cooperative cancel: sets the flag instantly; returns the job kinds that
  // were actually running (empty → nothing to stop).
  const stopped = requestJobCancel(entityId, kind as JobKind);
  if (stopped.length === 0)
    return NextResponse.json(
      { error: "That job is not running right now" },
      { status: 409 }
    );

  return NextResponse.json({ cancelled: true });
}
