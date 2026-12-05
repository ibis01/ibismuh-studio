import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { resolvePlaybook } from "@/lib/ibismuh/playbooks/resolver";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";

type Ctx = { params: Promise<{ id: string }> };

/**
 * WB-PLAYBOOKS Phase Two — the resolution endpoint (the ONE resolver
 * authority).
 *
 * POST — resolve a playbook against THIS project's current doc and return
 *        the full field-level result (proposed project, changes,
 *        preserved, conflicts, unsupported, advisory, enforced, warnings,
 *        resolution hash, meta). NO WRITES happen here — the review and
 *        the apply consume the EXACT same server-side computation, so the
 *        approved hash is verifiable at apply time (the directive's §11
 *        transaction law). The apply rides PUT /whiteboard with the
 *        playbookApply block.
 *
 * Body: { playbookId, playbookVersion, applyScope, sceneIds?, overrides? }
 * 404 on a foreign project (the org-scoped db), 400 on a missing project
 * or a malformed body, typed resolution failures come back 422 with the
 * SAME PlaybookResolution shape (ok:false + code + message).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const doc = parseWhiteboardDoc(video.whiteboardProject);
  if (!doc?.project)
    return NextResponse.json(
      { error: "This video has no whiteboard project — scaffold one first" },
      { status: 400 }
    );

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body)
    return NextResponse.json({ error: "A resolution request body is required" }, { status: 400 });

  const playbookId = body.playbookId;
  const playbookVersion = body.playbookVersion;
  const applyScope = body.applyScope;
  if (typeof playbookId !== "string" || typeof playbookVersion !== "string") {
    return NextResponse.json(
      { error: "playbookId and playbookVersion are required strings" },
      { status: 400 }
    );
  }
  if (
    applyScope !== "unmodified-only" &&
    applyScope !== "selected-scenes" &&
    applyScope !== "all-scenes"
  ) {
    return NextResponse.json(
      { error: "applyScope must be unmodified-only | selected-scenes | all-scenes" },
      { status: 400 }
    );
  }
  const sceneIds =
    Array.isArray(body.sceneIds) && body.sceneIds.every((s) => typeof s === "string")
      ? (body.sceneIds as string[])
      : undefined;
  const overrides =
    body.overrides !== undefined && typeof body.overrides === "object" && body.overrides !== null
      ? (body.overrides as PlaybookOverrides)
      : undefined;

  const resolution = resolvePlaybook({
    project: doc.project,
    playbookId,
    playbookVersion,
    lane: "whiteboard",
    applyScope: applyScope as PlaybookApplyScope,
    ...(sceneIds ? { sceneIds } : {}),
    ...(overrides ? { overrides } : {}),
    // The doc's existing provenance drives ownership (legacy projects
    // carry none — every value then rides the conservative law).
    ...(doc.meta?.provenance ? { provenance: doc.meta.provenance } : {}),
  });

  if (!resolution.ok) {
    return NextResponse.json({ resolution, currentRev: doc.rev }, { status: 422 });
  }

  return NextResponse.json({ resolution, currentRev: doc.rev, currentProject: doc.project });
}

export const dynamic = "force-dynamic";
