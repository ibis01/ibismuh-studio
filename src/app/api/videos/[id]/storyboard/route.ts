import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { serializeScenes, storyboardComplete, parseScenes } from "@/lib/ibismuh/story";
import { startJob, isJobRunning, lastJobError, jobFleetStatus } from "@/lib/ibismuh/jobs";
import { runStoryboardJob, runSceneJob } from "@/lib/ibismuh/video-jobs";
import { guardStageRun, bindLatestStageJob } from "@/lib/ibismuh/whiteboard/workflow-store";

type Ctx = { params: Promise<{ id: string }> };

/** GET — the storyboard (scene list with image availability + per-scene job flags). */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const scenes = parseScenes(video.scenes);
  // S151 — the generating/error pair is FLEET truth: this GET may run on a
  // different instance than the POST that started the job, so the in-memory
  // registry alone answers "no" on tick 0 and the client's poll resolves
  // while the paint is still running (or failed) elsewhere. The durable Job
  // row is the shared source the queue maintains.
  const fleet = await jobFleetStatus(id, "storyboard");
  return NextResponse.json({
    scenes: await serializeScenes(id, scenes),
    complete: await storyboardComplete(id, scenes),
    generating: isJobRunning(id, "storyboard") || fleet.active,
    error: lastJobError(id, "storyboard") ?? fleet.error,
  });
}

/**
 * POST — generate the storyboard as a background job (202).
 * Body: {} for the full storyboard, { scene: n } to re-roll one scene from
 * its (Scene Studio-edited) prompt, or { scene: n, instruction: "..." } to
 * AI-edit the EXISTING scene image in place ("make it night", "warmer light").
 *
 * The job bodies (runStoryboardJob / runSceneJob in video-jobs.ts) are the
 * SAME functions the durable queue's crash-recovery handler runs — a restart
 * resumes the storyboard (already-painted scenes are kept) instead of dying
 * as "interrupted".
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json(
      { error: "Not a scene-based video — the storyboard applies to scene-format videos" },
      { status: 400 }
    );

  // Whiteboard workflow (M1 slice) — guided-mode sequencing gate: the
  // storyboard stage cannot run until the script is approved. Videos without
  // a workflow are unaffected (workflowActive:false).
  const wfGuard = await guardStageRun(id, "storyboard");
  if (!wfGuard.ok)
    return NextResponse.json({ error: wfGuard.message, code: wfGuard.code }, { status: wfGuard.status });

  const scenes = parseScenes(video.scenes);
  if (scenes.length === 0)
    return NextResponse.json(
      { error: "Video has no scenes — generate the scene script first" },
      { status: 400 }
    );

  const body = await req.json().catch(() => ({}));
  const sceneIndex = Number(body?.scene);

  // Clear any stale error before the job starts.
  await db.video.update({ where: { id }, data: { error: null } });

  if (Number.isInteger(sceneIndex) && sceneIndex >= 1) {
    // Single-scene re-roll OR instruction-based AI edit of the current image.
    const scene = scenes.find((s) => s.index === sceneIndex);
    if (!scene)
      return NextResponse.json({ error: `Scene ${sceneIndex} does not exist` }, { status: 400 });

    const instruction =
      typeof body?.instruction === "string" ? body.instruction.trim() : "";
    if (instruction && instruction.length > 500)
      return NextResponse.json(
        { error: "Instruction too long — keep it under 500 characters" },
        { status: 400 }
      );
    const mode = instruction ? "edit" : "reroll";

    const jobKey = `${id}#scene${sceneIndex}`;
    const accepted = await startJob(
      jobKey,
      "scene",
      () => runSceneJob(jobKey, { sceneIndex, instruction: instruction || undefined }),
      { payload: { sceneIndex, instruction: instruction || undefined } }
    );

    return NextResponse.json(
      { accepted, generating: true, mode },
      { status: accepted ? 202 : 200 }
    );
  }

  // Full storyboard
  const accepted = await startJob(id, "storyboard", () => runStoryboardJob(id));

  // PR #97 — bind the enqueued job to the storyboard stage (server-side
  // completion recording; a no-op for videos without a workflow).
  if (accepted) await bindLatestStageJob(id, "storyboard", "storyboard").catch(() => null);

  return NextResponse.json(
    { accepted, generating: true },
    { status: accepted ? 202 : 200 }
  );
}
