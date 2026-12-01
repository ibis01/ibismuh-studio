// POST /api/review/submit — the REVIEWER's submission (token-auth).
//
// Body: { t, rows: [{ artifactCode, dimension, score, note? }] }. The
// service validates fail-closed (every artifact × every dimension, 1..5,
// capped notes), stores a NEW VERSION (never an overwrite), and records
// the submit/amend event. After the session unmasks, submissions refuse.

import { NextRequest, NextResponse } from "next/server";
import { submitReview, type ScoreRowInput } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

interface SubmitBody {
  t?: unknown;
  rows?: unknown;
}

export async function POST(req: NextRequest): Promise<Response> {
  let body: SubmitBody;
  try {
    body = (await req.json()) as SubmitBody;
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  if (typeof body.t !== "string" || body.t.length < 16) {
    return NextResponse.json({ error: "a reviewer token is required" }, { status: 401 });
  }
  if (!Array.isArray(body.rows)) {
    return NextResponse.json({ error: "rows (array) are required" }, { status: 422 });
  }
  const rows: ScoreRowInput[] = body.rows.map((r, i) => {
    const row = r as Record<string, unknown>;
    if (
      typeof row.artifactCode !== "string" ||
      typeof row.dimension !== "string" ||
      typeof row.score !== "number"
    ) {
      throw new Error(`row ${i + 1}: artifactCode, dimension and score are required`);
    }
    return {
      artifactCode: row.artifactCode,
      dimension: row.dimension,
      score: row.score,
      note: typeof row.note === "string" ? row.note : null,
    };
  });
  try {
    const result = await submitReview(body.t, rows);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      version: result.version,
      submittedAt: result.submittedAt,
      note: result.version > 1 ? "amendment recorded as a new version (the original is preserved)" : undefined,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "submission failed" },
      { status: 500 }
    );
  }
}
