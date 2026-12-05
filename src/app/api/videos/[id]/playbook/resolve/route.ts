import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { resolveRowPlaybook, type RowSettingsSlice } from "@/lib/ibismuh/playbooks/resolver-row";
import { parsePlaybookReceipt } from "@/lib/ibismuh/playbooks/receipt";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";

type Ctx = { params: Promise<{ id: string }> };

/**
 * WB-PLAYBOOKS Phase Six — the ROW-LANE resolution endpoint (the
 * whiteboard/graphics routes' sibling, mirrored onto the compositor
 * family and the slides lane: classic, story, character, slides).
 *
 * POST — resolve a playbook against THIS video's current row settings and
 *        return the full field-level result (proposed row patch, changes,
 *        preserved, conflicts, unsupported, advisory, enforced, warnings,
 *        resolution hash, receipt meta). NO WRITES happen here — the
 *        review and the apply consume the EXACT same server-side
 *        computation, so the approved hash is verifiable at apply time
 *        (the directive's §11 transaction law). The apply rides
 *        PATCH /videos/[id] with the playbookApply block.
 *
 * Body: { playbookId, playbookVersion, applyScope, lane?, overrides? }
 * The LANE seats in the row itself (format + renderMode); the
 * story/kenburns pair is deliberately ambiguous (story OR character) and
 * the caller's claimed lane is verified against what the row can seat.
 *
 * 404 on a foreign project (the org-scoped db), 400 on a malformed body,
 * typed resolution failures come back 422 with the SAME
 * RowPlaybookResolution shape (ok:false + code + message).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  // The lane truth lives in the row (format + renderMode): script+kenburns
  // → classic; story+slides → slides; story+kenburns → story OR character
  // (the deliberate shared pair — the rig channel rides inside the
  // compositor lane). Whiteboard/graphics docs resolve through their own
  // routes; this endpoint refuses them with a readable pointer.
  const seatable: string[] =
    video.format === "script"
      ? ["classic"]
      : video.renderMode === "slides"
        ? ["slides"]
        : video.renderMode === "kenburns" || video.renderMode === "stock" || video.renderMode === "animated"
          ? ["story", "character"]
          : [];
  if (seatable.length === 0) {
    return NextResponse.json(
      {
        error:
          "This lane resolves its direction through its own doc path (whiteboard → /whiteboard/playbook/resolve, graphics → /graphics/playbook/resolve) — the row endpoint serves classic, story, character and slides only",
      },
      { status: 400 }
    );
  }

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
  const overrides =
    body.overrides !== undefined && typeof body.overrides === "object" && body.overrides !== null
      ? (body.overrides as PlaybookOverrides)
      : undefined;

  // The claimed lane: an explicit body.lane for the ambiguous pairs, else
  // the first seatable lane. A claim the row cannot seat is a readable
  // 400 (never a silent remap).
  const claimedLane = typeof body.lane === "string" ? body.lane : seatable[0];
  if (!seatable.includes(claimedLane)) {
    return NextResponse.json(
      {
        error: `Lane "${claimedLane}" is not seatable by this video (${video.format} + ${video.renderMode}) — seatable lanes: ${seatable.join(", ")}`,
      },
      { status: 400 }
    );
  }

  const row: RowSettingsSlice = {
    motionMode: video.motionMode,
    motionIntensity: video.motionIntensity,
    motionCurve: video.motionCurve,
    motionVary: video.motionVary,
    transitionStyle: video.transitionStyle,
    transitionDuration: video.transitionDuration,
    musicMood: video.musicMood,
    musicDucking: video.musicDucking,
    musicDuckingIntensity: video.musicDuckingIntensity,
    ...(claimedLane === "slides" ? { brandAccent: video.brandAccent } : {}),
  };

  const receipt = parsePlaybookReceipt(video.playbookReceipt);

  const resolution = resolveRowPlaybook({
    row,
    playbookId,
    playbookVersion,
    lane: claimedLane,
    applyScope: applyScope as PlaybookApplyScope,
    ...(overrides ? { overrides } : {}),
    // The receipt's existing provenance drives ownership (legacy rows
    // carry none — every value then rides the conservative derivation).
    ...(receipt?.provenance ? { provenance: receipt.provenance } : {}),
  });

  if (!resolution.ok) {
    return NextResponse.json({ resolution, seatableLanes: seatable }, { status: 422 });
  }

  return NextResponse.json({ resolution, seatableLanes: seatable, currentRow: row });
}

export const dynamic = "force-dynamic";
