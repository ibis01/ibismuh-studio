import { NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import type { TenantCtx } from "@/lib/ibismuh/tenant";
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

/**
 * Both Whiteboard HTTP entry points use this admission path. The generic
 * route is full-only and resolves its explicit lane choice before calling,
 * so a Story preview flag never exempts a Whiteboard full render from quota.
 * The dedicated route alone supplies a native sceneId preview.
 * Callers authenticate and enter tenant scope before invoking.
 */
export async function admitWhiteboardRender(id:string, actor:TenantCtx, body:unknown, modePinFrom?:string) {
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });
  if (video.renderMode !== "whiteboard" && (modePinFrom===undefined || video.renderMode!==modePinFrom))
    return NextResponse.json(
      { error: "Switch this video's render mode to Whiteboard first" },
      { status: 409 }
    );

  const shouldPin=modePinFrom!==undefined && video.renderMode!=="whiteboard";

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
    organizationId: actor.organizationId,
    userId: actor.userId,
    role: actor.role, // the operator exemption (tier-limits.ts) — owner/admin ride unmetered
    scope: "whiteboard",
  });
  if (!tierGate.ok) return NextResponse.json(tierGate.body, { status: tierGate.status });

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
        if(!sceneId&&!shouldPin&&video.whiteboardProject&&["owner","admin","editor"].includes(actor.role)){
          const result=await reconcileReviewedAudioSlot(id,video.whiteboardProject,measured,lib.libraryIndex,geometry,actor.userId,tierGate.tier);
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
    let quotaGate:Awaited<ReturnType<typeof gateTierRenderQuota>>;
    const quotaInput={organizationId:actor.organizationId,userId:actor.userId,role:actor.role,tier:tierGate.tier};
    if(shouldPin){
      // A stale explicit lane switch must not overwrite a newer row. Pair
      // the existing daily quota increment and mode CAS for this switch;
      // a CAS failure rolls the quota back. The standing job enqueue path
      // is unchanged (normal full job dedup remains a separate concern).
      try{
        quotaGate=await db.$transaction(async tx=>{
          const gate=await gateTierRenderQuota({...quotaInput,tx});
          if(!gate.ok)return gate;
          const changed=await tx.video.updateMany({
            where:{id,organizationId:actor.organizationId,renderMode:video.renderMode,whiteboardProject:video.whiteboardProject,script:video.script,scenes:video.scenes,voice:video.voice,ttsSpeed:video.ttsSpeed,voiceSource:video.voiceSource,audioDuration:video.audioDuration,hasVoiceover:video.hasVoiceover},
            data:{renderMode:"whiteboard",error:null}
          });
          if(changed.count!==1)throw new WorkflowError("wb_render_mode_changed","Project or render mode changed before admission. Reload and try again.",409);
          return gate;
        });
      }catch(e){
        if(e instanceof WorkflowError)return NextResponse.json({code:e.code,error:e.message},{status:e.status});
        throw e;
      }
    }else quotaGate=await gateTierRenderQuota(quotaInput);
    if (!quotaGate.ok) return NextResponse.json(quotaGate.body, { status: quotaGate.status });
    }
  }

  // Clear any stale error before the job starts (the house convention).
  // The lane pin is an admitted explicit full-render choice, never a side
  // effect of a refused workflow, missing WAV, or invalid project.
  if(!shouldPin)await db.video.update({ where: { id }, data: { error: null } });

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
    { accepted, generating: true, mode:"whiteboard", scope: sceneId ? "preview" : "full", sceneId,...(timingReconciled?{timingReconciled}:{}) },
    { status: accepted ? 202 : 200 }
  );
}
