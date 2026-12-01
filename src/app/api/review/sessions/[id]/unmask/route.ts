// POST /api/review/sessions/[id]/unmask — the OPERATOR's unmask step.
//
// Authenticated. Refuses while reviewers are still pending and the
// deadline has not passed (the blind phase stays blind). On success the
// service computes the aggregate (means/medians/minima per dimension,
// per-reviewer composites, ordinal alpha, the verdict law), persists the
// signed receipt (rawScoresHash + keyHash) and returns the key + the
// receipt. The human release decision stays human: the receipt's
// `passed` is the GATE's arithmetic, the approval is an operator's.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { unmaskReview } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  try {
    const { id } = await params;
    const result = await unmaskReview(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      key: result.key,
      aggregate: result.aggregate,
      receipt: result.receipt,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
