import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { isJobRunning, startJob } from "@/lib/ibismuh/jobs";
import { runWhiteboardJob } from "@/lib/ibismuh/video-jobs";
import { validateWhiteboardProject, validWhiteboardId } from "@/lib/ibismuh/whiteboard/storyboard";
import { parseWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { loadVideoLibrary } from "@/lib/ibismuh/whiteboard/asset-store";
import { gateTierRequest, gateTierRenderQuota } from "@/lib/ibismuh/tier-limits";
import { guardStageRun, bindLatestStageJob, reconcileReviewedAudioSlot,WorkflowError } from "@/lib/ibismuh/whiteboard/workflow-store";

import {measuredWhiteboardWavs} from "@/lib/ibismuh/whiteboard/audio-slot-media";
import {assertWhiteboardAudioFits,WhiteboardAudioClockError} from "@/lib/ibismuh/whiteboard/audio-slot-clock";
import {buildGeometry} from "@/lib/ibismuh/whiteboard/timing";
import {parseScenes} from "@/lib/ibismuh/story";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST — enqueue a whiteboard render (E9 Phase A, E1 design §4).
 * Body `{ sceneId?: string }` — absent = FULL render (job on the videoId,
 * the standard final.mp4 artifact); present = single-scene preview at
 * 720p/24fps without the music bed (job on `<videoId>#wb<sceneId>`, artifact
 * `whiteboard/preview-<sceneId>.mp4`, sets `hasPreview`).
 *
 * Rejects when the project is missing or invalid with the engine's verbatim
 * errors; the frame-budget wall hits at the job's own pre-flight, where the
 * exact VO-measured math lives.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });
  if (video.renderMode !== "whiteboard")
    return NextResponse.json(
      { error: "Switch this video's render mode to Whiteboard first" },
      { status: 409 }
    );

  // S87 slice 3 — the voiceover interlock, safety parity with the story
  // lane: this render reads the SAME per-scene WAVs (the VO slots), so a
  // concurrent regen would feed it half-old, half-new narration — the
  // exact hazard the story lane fixed after seeing it live. The shared
  // POST /render path enforces the same gate for both lanes.
  if (isJobRunning(id, "voiceover"))
    return NextResponse.json(
      { error: "The voiceover is still regenerating — wait for it to finish before rendering" },
      { status: 409 }
    );

  const doc = parseWhiteboardDoc(video.whiteboardProject);
  if (!doc)
    return NextResponse.json(
      { error: "No whiteboard project yet — scaffold one in the Whiteboard Studio first" },
      { status: 409 }
    );

  // Same gate the job will apply — refuse BEFORE the queue so the user sees
  // the validator's errors on click, not in a failed job card. S69: the
  // gate sees the merged library — a doc that places an upload must not
  // be refused here and then rendered there.
  const { lib } = await loadVideoLibrary(id);
  const { project, errors } = validateWhiteboardProject(doc.project, lib.libraryIndex);
  if (!project)
    return NextResponse.json(
      { error: "The whiteboard project is invalid — fix it in the Studio first", errors },
      { status: 400 }
    );

  // Phase 9 — PER-TIER EXPENSIVE-LANE CEILING (tier-limits.ts — its header
  // is the law). Every POST here (previews included) rides the plan's
  // per-minute ceiling for the whiteboard lane (fixed 60s epoch-aligned
  // window, per organization; resets in full at the next epoch minute). The
  // DAILY render quota sits on the FULL-render branch only — single-scene
  // previews are working-doc looks (720p, non-reviewable), not admitted
  // renders. Refusals carry code + plan + the honest retry/reset figures
  // so the UI can show them.
  const tierGate = await gateTierRequest({
    organizationId: auth.ctx.organizationId,
    userId: auth.ctx.userId,
    role: auth.ctx.role, // the operator exemption (tier-limits.ts) — owner/admin ride unmetered
    scope: "whiteboard",
  });
  if (!tierGate.ok) return NextResponse.json(tierGate.body, { status: tierGate.status });

  const body = await req.json().catch(() => ({}));
  const rawSceneId = (body as Record<string, unknown> | null)?.sceneId;
  let jobKey = id;
  let sceneId: string | null = null;
  if (typeof rawSceneId === "string" && rawSceneId.trim()) {
    sceneId = rawSceneId.trim().slice(0, 64);
    // The composite entity id is the DURABLE encoding — an id that breaks
    // the charset law would corrupt the #wb split, so it dies here.
    if (!validWhiteboardId(sceneId) || sceneId.includes("#"))
      return NextResponse.json({ error: `Illegal whiteboard scene id "${sceneId}"` }, { status: 400 });
    if (!project.scenes.some((s) => s.id === sceneId))
      return NextResponse.json({ error: `Scene "${sceneId}" does not exist in this project` }, { status: 400 });
    jobKey = `${id}#wb${sceneId}`;
  }

  // Whiteboard workflow (M1 slice) — guided-mode sequencing gate: a
  // single-scene preview runs at the editor stage, a full render at the
  // review stage. Videos without a workflow are unaffected
  // (workflowActive:false — additive state, not a new gate).
  const wfGuard = await guardStageRun(id, sceneId ? "editor" : "review");
  if (!wfGuard.ok)
    return NextResponse.json({ error: wfGuard.message, code: wfGuard.code }, { status: wfGuard.status });

  let timingReconciled:Exclude<Awaited<ReturnType<typeof reconcileReviewedAudioSlot>>,{quota:unknown}>=null;
  if(video.hasVoiceover){
    // Native single-scene previews always encode at 24fps, even for a
    // 30/60fps main project. Use exactly that frame quantum before enqueue.
    const scoped=sceneId?{...project,fps:24,scenes:project.scenes.filter(s=>s.id===sceneId)}:project;
    const expected=new Set(parseScenes(video.scenes).map(s=>s.index));
    const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
    let measured:Map<string,number>;
    try{measured=await measuredWhiteboardWavs(id,scoped.scenes,expected);}
    catch{return NextResponse.json({code:"wb_scene_audio_unavailable",error:"A scene's measured narration is missing or unreadable. Restore the voiceover before rendering."},{status:409});}
    try{assertWhiteboardAudioFits(scoped,measured,geometry);}
    catch(err){
      if(!(err instanceof WhiteboardAudioClockError))throw err;
      try{
        if(!sceneId&&video.whiteboardProject&&["owner","admin","editor"].includes(auth.ctx.role)){
          const result=await reconcileReviewedAudioSlot(id,video.whiteboardProject,measured,lib.libraryIndex,geometry,auth.ctx.userId,tierGate.tier);
          if(result?.quota)return NextResponse.json(result.quota.body,{status:result.quota.status});
          timingReconciled=result;
        }
        if(!timingReconciled)throw err;
      }catch(e){
        if(e instanceof WorkflowError)return NextResponse.json({code:e.code,error:e.message},{status:e.status});
        if(e instanceof WhiteboardAudioClockError)return NextResponse.json({code:e.code,error:e.message,sceneId:e.sceneId,measuredMs:e.measuredMs,slotMs:e.slotMs},{status:409});
        throw e;
      }
    }
  }

  // Phase 9 — the DAILY per-tier render quota (tier-limits.ts): the FULL
  // render IS an admitted render in the policy's sense (starter 3/day/org,
  // creator 20/day, studio unmetered — the counter is structural-reset per
  // UTC day and a refused attempt never consumes quota). The single-scene
  // previews above ride the per-minute ceiling alone.
  if (!sceneId) {
    // Successful automatic reconciliation already admitted this quota
    // atomically with its doc/workflow CAS. Every other full render uses
    // the original gate here; single-scene previews never consume it.
    if(!timingReconciled){
    const quotaGate = await gateTierRenderQuota({
      organizationId: auth.ctx.organizationId,
      userId: auth.ctx.userId,
      role: auth.ctx.role, // the same exemption — never touches the day counter
      tier: tierGate.tier, // the ceiling already resolved the tier — one read per request
    });
    if (!quotaGate.ok) return NextResponse.json(quotaGate.body, { status: quotaGate.status });
    }
  }

  // Clear any stale error before the job starts (the house convention).
  await db.video.update({ where: { id }, data: { error: null } });

  const accepted = await startJob(
    jobKey,
    "whiteboard",
    () => runWhiteboardJob(jobKey, sceneId ? { sceneId } : {})
  );

  // PR #97 — bind the enqueued render job to its workflow stage (a scene
  // preview → editor, a full render → review) with the composite entityId,
  // so the completion records the outcome SERVER-side (no-op without a
  // workflow).
  if (accepted) await bindLatestStageJob(id, sceneId ? "editor" : "review", "whiteboard", jobKey).catch(() => null);

  return NextResponse.json(
    { accepted, generating: true, scope: sceneId ? "preview" : "full", sceneId,...(timingReconciled?{timingReconciled}:{}) },
    { status: accepted ? 202 : 200 }
  );
}
