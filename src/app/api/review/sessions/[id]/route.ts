// GET /api/review/sessions/[id] — the OPERATOR's session view.
//
// Authenticated (the shared gate law). The service resolves everything
// (the routes carry only HTTP concerns): state, assignment progress and
// recent events — NO key, NO scores while the blind phase is open (the
// operator reading mid-phase aggregates would break the blind).
// Post-unmask, the receipt (aggregate + hashes) is readable here.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { sessionOperatorView } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  try {
    const { id } = await params;
    const view = await sessionOperatorView(id);
    if (!view) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    return NextResponse.json(view);
  } catch (err) {
    return errorResponse(err);
  }
}
