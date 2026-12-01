// POST /api/review/sessions — the OPERATOR's kit mint (Phase C).
//
// Authenticated (requireUser + enter, the shared gate law). The caller
// supplies the immutable manifest inputs: the artifact set (with hashes
// and storage keys), the reviewer tags, the optional deadline. The
// service mints opaque codes, per-reviewer permutations and one-time
// tokens, and stores the code→truth key server-side — the response is
// the ONLY place the plaintext tokens exist.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { createReviewSession } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

interface CreateBody {
  label?: unknown;
  artifacts?: unknown;
  reviewers?: unknown;
  deadlineAt?: unknown;
  provenance?: unknown;
}

export async function POST(req: NextRequest): Promise<Response> {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  try {
    const body = (await req.json()) as CreateBody;
    if (typeof body.label !== "string" || body.label.trim().length === 0) {
      return NextResponse.json({ error: "label is required" }, { status: 422 });
    }
    if (!Array.isArray(body.artifacts) || body.artifacts.length === 0) {
      return NextResponse.json({ error: "artifacts (non-empty array) are required" }, { status: 422 });
    }
    if (!Array.isArray(body.reviewers) || body.reviewers.length === 0) {
      return NextResponse.json({ error: "reviewers (non-empty array) are required" }, { status: 422 });
    }
    const artifacts = body.artifacts.map((a, i) => {
      const row = a as Record<string, unknown>;
      if (typeof row.storageKey !== "string" || row.storageKey.length === 0) {
        throw new Error(`artifact ${i + 1}: storageKey is required`);
      }
      if (typeof row.sha256 !== "string" || row.sha256.length === 0) {
        throw new Error(`artifact ${i + 1}: sha256 is required (the immutable manifest binds hashes)`);
      }
      if (typeof row.durationSec !== "number" || !Number.isFinite(row.durationSec) || row.durationSec <= 0) {
        throw new Error(`artifact ${i + 1}: durationSec must be a positive number`);
      }
      if (typeof row.label !== "string") {
        throw new Error(`artifact ${i + 1}: label is required (the truth side of the key)`);
      }
      return {
        label: row.label,
        storageKey: row.storageKey,
        sha256: row.sha256,
        durationSec: row.durationSec,
        sheetStorageKey: typeof row.sheetStorageKey === "string" ? row.sheetStorageKey : null,
      };
    });
    const reviewers = body.reviewers.map((r, i) => {
      if (typeof r !== "string" || r.trim().length === 0) {
        throw new Error(`reviewer ${i + 1} must be a non-empty tag`);
      }
      return r.trim();
    });
    const deadlineAt =
      typeof body.deadlineAt === "string" && body.deadlineAt.length > 0
        ? new Date(body.deadlineAt)
        : null;
    if (deadlineAt && Number.isNaN(deadlineAt.getTime())) {
      return NextResponse.json({ error: "deadlineAt is not a valid date" }, { status: 422 });
    }
    const created = await createReviewSession({
      label: body.label.trim(),
      artifacts,
      reviewers,
      deadlineAt,
      provenance:
        body.provenance && typeof body.provenance === "object"
          ? (body.provenance as Record<string, unknown>)
          : {},
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
