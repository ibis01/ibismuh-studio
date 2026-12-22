import { readEditorBrief, writePlannedGraphics } from "@/lib/ibismuh/editor-brief";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { parseGraphicsProject, validateGraphicsDoc } from "@/lib/ibismuh/graphics/types";
import {
  AdBriefError,
  adGraphicsDoc,
  adQualityReceipt,
  adVideoScenes,
  compileAdPlan,
  parseAdBrief,
  type AdBrief,
} from "@/lib/ibismuh/advertisement/grammar";

type Ctx = { params: Promise<{ id: string }> };

/**
 * S4 — the Advertisement Engine's plan route (the engine's own surface; the
 * Gate-H registration touched NO existing route).
 *
 * GET  — the standing ad state: the doc preview + envelope rev + row flags.
 *
 * POST — compile the creator's ad brief into the spotlight plan and WRITE
 *        it: the Scene[] narrations ride video.scenes (the voiceover stage
 *        speaks them), the compiled GraphicsDoc rides video.graphicsDoc
 *        (the graphics engine renders it — the shared-execution law). The
 *        write is ONE fail-closed shape: the doc through the ENGINE
 *        validator (its verbatim errors), the plan through the engine's own
 *        receipt, stale renders invalidated, hasVideo reset. Concurrency is
 *        the graphics envelope's revision with a conditional write.
 */

const ASPECTS = ["16:9", "9:16", "1:1"] as const;
type Aspect = (typeof ASPECTS)[number];

function adLaneRow(video: { lane: string | null }): boolean {
  // The identity law (ADR 0004): the lane column wins; a legacy row with no
  // column is not an ad row (it predates the engine — the backfill labels
  // story+graphics rows graphics2d, never advertisement).
  return video.lane === "advertisement";
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (!adLaneRow(video))
    return NextResponse.json(
      { error: "Not an advertisement project — this surface owns the advertisement lane" },
      { status: 400 }
    );

  const env = parseGraphicsProject(video.graphicsDoc);
  return NextResponse.json({
    editor: env ? readEditorBrief(video.graphicsDoc, "advertisement", parseAdBrief) : null,
    doc: env?.doc ?? null,
    rev: env?.rev ?? 0,
    hasScenes: video.scenes !== null && video.scenes !== "",
    hasVideo: video.hasVideo,
    renderMode: video.renderMode,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: the handler + every derived write

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });
  if (!adLaneRow(video))
    return NextResponse.json(
      { error: "Not an advertisement project — this surface owns the advertisement lane" },
      { status: 400 }
    );

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body)
    return NextResponse.json({ error: "A request body is required" }, { status: 400 });

  let brief: AdBrief;
  try {
    brief = parseAdBrief(body.brief);
  } catch (err) {
    if (err instanceof AdBriefError)
      return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const aspect: Aspect = ASPECTS.includes(body.aspect as Aspect)
    ? (body.aspect as Aspect)
    : "16:9";

  // THE COMPILE (pure, deterministic) + the receipt (the same measurement
  // the battery and the studio panel read — one truth, three readers).
  const plan = compileAdPlan(brief);
  const receipt = adQualityReceipt(plan);
  const doc = adGraphicsDoc(plan, aspect);

  // THE ENGINE VALIDATOR — the doc must pass the graphics grammar's own
  // walls before any write (the compile never ships a doc the validator
  // would refuse; its error strings go back verbatim, no second vocabulary).
  const validated = validateGraphicsDoc(doc);
  if (validated.doc === null) {
    return NextResponse.json(
      { error: "the compiled ad doc failed the graphics validator — an engine bug", errors: validated.errors },
      { status: 500 }
    );
  }

  // Older callers can omit the revision. Editors always send it, including
  // zero on first save. The conditional update also covers simultaneous requests.
  const current = parseGraphicsProject(video.graphicsDoc);
  const expected = current?.rev ?? 0;
  if (body.rev !== undefined && (!Number.isSafeInteger(body.rev) || Number(body.rev) < 0))
    return NextResponse.json({ error: "Invalid plan revision" }, { status: 400 });
  if (body.rev !== undefined && body.rev !== expected)
    return NextResponse.json({
      error: "This plan changed in another tab. Your edits are still here. Reload the saved plan before replacing it.",
      current: { rev: expected, doc: current?.doc ?? null },
    }, { status: 409 });

  const rev = (current?.rev ?? 0) + 1;
  const scenes = adVideoScenes(plan);
  const saved = await db.video.updateMany({
    where: { id, lane: video.lane, graphicsDoc: video.graphicsDoc },
    data: {
      scenes: JSON.stringify(scenes),
      graphicsDoc: writePlannedGraphics(rev, validated.doc, "advertisement", aspect, brief),
      hasStoryboard: false, // the spotlight owns its frames — no storyboard art is painted
      hasVideo: false,
      videoDuration: null,
      error: null,
    },
  });

  if (saved.count !== 1)
    return NextResponse.json({ error: "The saved plan changed. Reload it before saving again." }, { status: 409 });

  // A content change stales the rendered artifacts (the house invalidation
  // discipline — the graphics sweep covers the per-scene encodes + drafts).
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({
    rev,
    doc: validated.doc,
    warnings: validated.warnings,
    scenes: scenes.length,
    receipt,
    // The next honest steps (the studio surfaces them): the voiceover stage
    // speaks the shots, then the render rides the graphics lane untouched.
    next: ["voiceover", "render"],
  });
}
