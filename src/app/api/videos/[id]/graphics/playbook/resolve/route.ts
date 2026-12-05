import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseGraphicsProject } from "@/lib/ibismuh/graphics/types";
import { resolveGraphicsPlaybook } from "@/lib/ibismuh/playbooks/resolver-graphics2d";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";

type Ctx = { params: Promise<{ id: string }> };

/**
 * WB-PLAYBOOKS Phase Five (5b) — the graphics2d resolution endpoint (the
 * whiteboard route's twin, mirrored onto the graphics contract).
 *
 * POST — resolve a playbook against THIS video's current graphics doc and
 *        return the full field-level result (proposed doc, changes,
 *        preserved, conflicts, unsupported, advisory, enforced, warnings,
 *        resolution hash, meta). NO WRITES happen here — the review and
 *        the apply consume the EXACT same server-side computation, so the
 *        approved hash is verifiable at apply time (the directive's §11
 *        transaction law). The apply rides PUT /graphics with the
 *        playbookApply block.
 *
 * Body: { playbookId, playbookVersion, applyScope, sceneIds?, overrides? }
 * 404 on a foreign project (the org-scoped db), 400 on a missing doc
 * or a malformed body, typed resolution failures come back 422 with the
 * SAME GraphicsPlaybookResolution shape (ok:false + code + message).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const env = parseGraphicsProject(video.graphicsDoc);
  if (!env?.doc)
    return NextResponse.json(
      { error: "This video has no graphics doc — scaffold one first" },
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

  const resolution = resolveGraphicsPlaybook({
    doc: env.doc,
    playbookId,
    playbookVersion,
    lane: "graphics2d",
    applyScope: applyScope as PlaybookApplyScope,
    ...(sceneIds ? { sceneIds } : {}),
    ...(overrides ? { overrides } : {}),
    // The doc's existing provenance drives ownership (legacy docs carry
    // none — every value then rides the conservative derivation).
    ...(env.meta?.provenance ? { provenance: env.meta.provenance } : {}),
  });

  if (!resolution.ok) {
    return NextResponse.json({ resolution, currentRev: env.rev }, { status: 422 });
  }

  return NextResponse.json({ resolution, currentRev: env.rev, currentDoc: env.doc });
}

export const dynamic = "force-dynamic";
