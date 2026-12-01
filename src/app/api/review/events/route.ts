// POST /api/review/events — the REVIEWER's audit trail (token-auth).
//
// Body: { t, type, artifactCode?, metadata? }. Types: session-open,
// playback-start, playback-complete, pause, seek, sheet-open. These are
// AUDIT EVIDENCE, never attention proof — the reliable evidence is the
// independent submitted score and the immutable session record. The
// playback-complete count drives the stills-sheet unlock law (the
// service counts them; the client cannot fake a count it cannot spend).

import { NextRequest, NextResponse } from "next/server";
import { recordReviewEvent } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

const EVENT_TYPES = new Set([
  "session-open",
  "playback-start",
  "playback-complete",
  "pause",
  "seek",
  "sheet-open",
]);

interface EventBody {
  t?: unknown;
  type?: unknown;
  artifactCode?: unknown;
  metadata?: unknown;
}

export async function POST(req: NextRequest): Promise<Response> {
  let body: EventBody;
  try {
    body = (await req.json()) as EventBody;
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  if (typeof body.t !== "string" || body.t.length < 16) {
    return NextResponse.json({ error: "a reviewer token is required" }, { status: 401 });
  }
  if (typeof body.type !== "string" || !EVENT_TYPES.has(body.type)) {
    return NextResponse.json({ error: "unknown event type" }, { status: 422 });
  }
  const artifactCode = typeof body.artifactCode === "string" ? body.artifactCode : null;
  const metadata =
    body.metadata && typeof body.metadata === "object"
      ? (body.metadata as Record<string, unknown>)
      : null;
  try {
    const ok = await recordReviewEvent(body.t, body.type, artifactCode, metadata);
    if (!ok) return NextResponse.json({ error: "unknown token or artifact code" }, { status: 404 });
    return NextResponse.json({ recorded: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "event recording failed" },
      { status: 500 }
    );
  }
}
