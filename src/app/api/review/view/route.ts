// GET /api/review/view?t=<token> — the REVIEWER's blind sheet.
//
// Token-authenticated (the reviewer needs no org account — independent
// reviewers are the point). Returns the session's rubric + the
// reviewer's OWN deterministic artifact order (opaque codes, durations,
// media route paths) + their submission state + the stills sheets that
// have unlocked (second-completed-watch law). NEVER: the key, the truth
// labels, other reviewers, any aggregate.

import { NextRequest, NextResponse } from "next/server";
import { reviewerView } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const token = req.nextUrl.searchParams.get("t");
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "a reviewer token is required" }, { status: 401 });
  }
  try {
    const view = await reviewerView(token);
    if (!view) return NextResponse.json({ error: "unknown reviewer token" }, { status: 404 });
    return NextResponse.json(view);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "review view failed" },
      { status: 500 }
    );
  }
}
