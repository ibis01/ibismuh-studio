// workflow-coordinator.ts — the approval-free staged execution coordinator
// (PR #97 stabilization, Priority 4).
//
// WHAT THIS IS (honestly labelled): a coordinator over the EXISTING
// production seams that runs the stages whose executors are synchronous
// server-side derivations — script (declared deterministic draft), storyboard
// (declared deterministic split), visuals (the engine's rule-table planner
// seam), audio (declared estimated-timing fallback or the recorded
// voiceover) — in dependency order, reloading the authoritative persisted
// state before every stage, stopping on the first failed/blocked/missing
// stage, declaring every fallback through the store's contract law, and
// recording everything in the workflow's append-only revision log.
//
// WHAT THIS IS NOT (the documented remaining orchestration gap):
//   - it is NOT complete Automatic production end-to-end. The provider-backed
//     script job, the preview render and the final render + QC run as async
//     durable jobs on the EXISTING queue (startJob); this coordinator does
//     not spawn, wait on or babysit them. When it reaches a stage whose
//     executor is an async render (editor without a preview, review without
//     a validated final render) it STOPS with an honest "awaiting render"
//     reason and hands the draft to the user for review.
//   - it does NOT create a second job system, scheduler, lane or queue — it
//     calls the existing workflow-store functions (which gate, validate and
//     persist transactionally) and the existing whiteboard-planner seam.
//
// Resume law: every stage's status lives in the persisted rows, so an
// interrupted run simply re-enters: stages already READY_FOR_REVIEW/APPROVED
// are SKIPPED (never re-recorded — a re-record would bump revisions and
// invalidate downstream), REVISION_REQUIRED/FAILED/NOT_STARTED stages re-run
// their executor. Idempotent on retry by construction.

import { db } from "@/lib/ibismuh/tenant-db";
import {sha256Hex} from "../canonical";
import { scaffoldWhiteboardProject, serializeWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject, WB_BUDGETS, type WhiteboardProductionIntent } from "@/lib/ibismuh/whiteboard/storyboard";
import { ASSETS } from "./assets";
import { loadVideoLibrary, listVideoUploads, saveVideoUpload, uploadCountWalls } from "./asset-store";
import { prepareSourceSceneVisuals, type SourceSceneVisual } from "./source-scaffold";
import {beatSceneEvents} from "./beat-plan";
import {resolveQualityLaws} from "./quality-profile";
import { buildGeometry } from "./timing";
import { parseScenes } from "@/lib/ibismuh/story";
import { reviewedWhiteboardPlan, reviewedWhiteboardBinding } from "./reviewed-topic-plan";
import {
  WorkflowError,
  applyFallbackScript,
  loadWorkflow,
  recordStageOutcome,
  type WorkflowHandle,
} from "./workflow-store";
import { WB_WORKFLOW_STAGES, deriveOverview, wbStageLabel, type WbWorkflowStage } from "./workflow";

/** The video-row fields the coordinator's executors read (structural — the Prisma row satisfies it). */
type CoordinatorVideo = {
  id: string;
  organizationId: string;
  topic: string;
  script: string | null;
  scenes: string | null;
  whiteboardProject: string | null;
  hasVoiceover: boolean;
  hasPreview: boolean;
  hasVideo: boolean;
};

export interface WbAutomaticRunResult {
  /** The stages this run executed (recorded a fresh outcome). */
  ran: Array<{ stage: WbWorkflowStage; note: string | null }>;
  /** The stages skipped because their output already exists and is current. */
  skipped: Array<{ stage: WbWorkflowStage; reason: string }>;
  /** The stage the run stopped at, with the honest plain-language reason. */
  stopped: { stage: WbWorkflowStage; reason: string; code: string } | null;
  /** True when the completed first draft is now waiting for human review. */
  draftAwaitingReview: boolean;
  overview: ReturnType<typeof deriveOverview>;
  /** The execution order the coordinator declared (for the UI + receipts). */
  declaredOrder: WbWorkflowStage[];
}

/**
 * The stages this coordinator can execute, in dependency order. brief is
 * USER-AUTHORED (a coordinator must never invent the brief) and editor/review
 * ride async renders — they appear here only to document the order; the run
 * records them when their row-truth already exists and otherwise stops.
 */
export const WB_COORDINATOR_ORDER: WbWorkflowStage[] = WB_WORKFLOW_STAGES.filter((s) => s !== "brief");

/** One-line honest label for the receipts and the UI. */
export const WB_COORDINATOR_LABEL = "approval-free staged execution (safe subset — not complete Automatic production)";

/**
 * Run the approval-free stages for one video. WB-01 — the OPTIONAL
 * `productionIntent` rides the visuals stage's scaffold call (the SAME
 * native creation contract the scaffold route rides — one contract, every
 * creation boundary). DEFAULT (absent) builds the byte-identical legacy
 * scaffold, exactly as before this milestone. "professional" is the
 * EXPERIMENTAL policy (spec §5.5): it must be requested explicitly by the
 * caller — the coordinator never upgrades an existing doc and never
 * re-scaffolds over one (a doc that already exists is recorded, its
 * stored configuration preserved — regeneration never silently resets
 * the quality configuration, spec §7.5).
 */
export async function runApprovalFreeStages(
  videoId: string,
  by: string | null,
  opts: { productionIntent?: WhiteboardProductionIntent; sourceDirected?: boolean } = {}
): Promise<WbAutomaticRunResult> {
  const ran: WbAutomaticRunResult["ran"] = [];
  const skipped: WbAutomaticRunResult["skipped"] = [];
  let stopped: WbAutomaticRunResult["stopped"] = null;
  let draftAwaitingReview = false;

  let handle: WorkflowHandle | null = await loadWorkflow(videoId);
  if (!handle) {
    throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video — initialise it first", 404);
  }

  // Current-only reviewed binding is checked against exact live script,
  // ordered scene IDs and genesis heads before doing any visual work. The
  // creator-scoped signature cannot be reused by a different actor.
  const working = handle.state.stages.script.outputArtifacts;
  async function verifyWorkingReview(video: CoordinatorVideo, artifacts:Record<string,string>) {
    if (!working.reviewedReceipt) return;
    try {
      if (artifacts.reviewedBindingHash !== working.reviewedBindingHash) throw Error("Review workflow changed");
      const plan = reviewedWhiteboardPlan(JSON.parse(working.reviewedReceipt),video.topic);
      const scenes = parseScenes(video.scenes);
      if (video.script !== plan.review.script || scenes.some(s => !s.id)) throw Error("Review source changed");
      const heads = await Promise.all(scenes.map(scene=>db.sceneRevision.findFirstOrThrow({where:{videoId,sceneId:scene.id ?? ""},orderBy:{version:"desc"},select:{sceneId:true,version:true}})));
      const current = reviewedWhiteboardBinding(plan.review,scenes,heads);
      if (working.reviewedBindingHash!==current.reviewedBindingHash || working.reviewedSceneClaims!==current.reviewedSceneClaims)
        throw Error("Review scene revisions changed");
      return plan.review;
    } catch {
      throw new WorkflowError("wb_reviewed_source_stale","The creator-reviewed source or scene revision is no longer current. Review again or explicitly record a manual script stage before building visuals.",409);
    }
  }
  if (working.reviewedReceipt) await verifyWorkingReview(await db.video.findUniqueOrThrow({where:{id:videoId}}),working);

  const stop = (stage: WbWorkflowStage, code: string, reason: string): void => {
    stopped = { stage, reason, code };
  };

  for (const stage of WB_COORDINATOR_ORDER) {
    if (stopped) break; // a stop is final for this run — never stale downstream work

    // Load the AUTHORITATIVE persisted state before every stage (never reuse
    // a stale in-memory view across stages).
    handle = await loadWorkflow(videoId);
    if (!handle) {
      stop(stage, "wb_workflow_missing", "The workflow row vanished mid-run — nothing was executed further.");
      break;
    }

    // The automatic gate: a FAILED or BLOCKED upstream stops the run here.
    const upstream = handle.state.stages;
    const failedUpstream = WB_COORDINATOR_ORDER.slice(0, WB_COORDINATOR_ORDER.indexOf(stage)).find(
      (s) => upstream[s].status === "FAILED" || upstream[s].status === "BLOCKED"
    );
    if (failedUpstream) {
      stop(
        stage,
        "upstream_failed",
        `"${wbStageLabel(failedUpstream)}" is ${upstream[failedUpstream].status} — the run stops before "${wbStageLabel(stage)}" rather than building on a failed stage.`
      );
      break;
    }

    const rt = handle.state.stages[stage];
    if (rt.status === "READY_FOR_REVIEW" || rt.status === "APPROVED") {
      skipped.push({ stage, reason: `already ${rt.status.toLowerCase().replace(/_/g, " ")} (revision ${rt.revision}) — not re-recorded` });
      continue;
    }

    const video = (await db.video.findUnique({ where: { id: videoId } })) as CoordinatorVideo | null;
    if (!video) {
      stop(stage, "wb_workflow_video_missing", "The video row vanished mid-run — nothing was executed further.");
      break;
    }

    try {
      switch (stage) {
        case "script": {
          if (video.script && video.script.trim()) {
            // A script already exists (user-written or an earlier AI job): record
            // it (server-derived + validated). No fallback is declared — none ran.
            await recordStageOutcome(videoId, "script", { by });
            ran.push({ stage, note: null });
          } else if (video.topic && video.topic.trim()) {
            // The DECLARED deterministic draft — one call records script +
            // storyboard with the pinned fallback contracts.
            await applyFallbackScript(videoId, by);
            ran.push({ stage, note: "declared deterministic draft" });
            skipped.push({ stage: "storyboard", reason: "recorded together with the deterministic draft (same declared fallback)" });
          } else {
            stop("script", "wb_brief_no_subject", "No brief subject — write the brief first; the coordinator never invents one.");
          }
          break;
        }
        case "storyboard": {
          // The deterministic-draft path already recorded the storyboard.
          if (ran.some((r) => r.stage === "script" && r.note === "declared deterministic draft")) {
            break;
          }
          if (parseScenes(video.scenes).length === 0) {
            stop("storyboard", "wb_artifact_missing", "No scenes on the video row — generate the script first.");
            break;
          }
          await recordStageOutcome(videoId, "storyboard", { by });
          ran.push({ stage, note: null });
          break;
        }
        case "visuals": {
          const reviewed=await verifyWorkingReview(video,handle.state.stages.script.outputArtifacts);
          // The engine's native rule-table planner seam — the SAME deterministic
          // scaffold the Visuals stage endpoint uses ($0, no provider). Reused,
          // not reimplemented; the outcome records with the planner provenance.
          const scenes = parseScenes(video.scenes);
          if (scenes.length === 0) {
            stop("visuals", "wb_artifact_missing", "No scenes to scaffold a visual plan from.");
            break;
          }
          if (video.whiteboardProject && video.whiteboardProject.trim()) {
            // A doc already exists (the user scaffolded or edited it): record it.
            await recordStageOutcome(videoId, "visuals", {
              by,
              extraArtifacts: { planner: "native (deterministic rule-table planner)" },
            });
            ran.push({ stage, note: null });
            break;
          }
          const sceneInputs=scenes.map((s)=>({index:s.index,title:s.title,narration:s.narration,...(reviewed?{claimId:reviewed.claims[s.index-1].id}:{})}));
          // The normal workflow route opts into the source-directed method.
          // Explicit legacy callers and existing project choices stay intact.
          if(scenes.length>WB_BUDGETS.scenesPerProject) {
            stop("visuals","wb_source_scene_budget","The storyboard exceeds the Whiteboard scene budget. Trim it before generating visuals.");
            break;
          }
          let sourceOptions: Partial<Parameters<typeof scaffoldWhiteboardProject>[0]> = {};
          let admitted: Awaited<ReturnType<typeof loadVideoLibrary>> | undefined;
          let relationVisuals: SourceSceneVisual[]=[];
          let reviewedVisuals: SourceSceneVisual[]=[];
          if(opts.sourceDirected===true && opts.productionIntent!=="legacy"){
            if(!by){
              stop("visuals","wb_source_actor_missing","Sign in before creating source-directed assets.");
              break;
            }
            let prepared;
            try { prepared=prepareSourceSceneVisuals({videoId,scenes:sceneInputs,catalog:ASSETS}); }
            catch(error){
              stop("visuals","wb_source_visual_unavailable",error instanceof Error?error.message:"Source-directed visual unavailable.");
              break;
            }
            relationVisuals=[...prepared.visuals.values()].filter(v=>v.kind==="source-relation");
            if(reviewed)reviewedVisuals=[...prepared.visuals.values()];
            // Authenticated per-video storage is the same seam as the manual
            // scaffold route. Prepare ALL scenes before any storage write.
            const prior = new Set((await listVideoUploads(videoId)).map(a=>a.assetId));
            const additions=prepared.assets.filter(a=>!prior.has(a.id));
            const walls=await uploadCountWalls(video.organizationId,videoId);
            if(walls.videoCount+additions.length>walls.videoCap||walls.orgCount+additions.length>walls.orgCap)
              throw new WorkflowError("wb_source_asset_quota","Source visual assets would exceed the upload count budget. Reduce the storyboard or review the library.",409);
            // Reuse content-addressed prior assets only if their exact bytes
            // verify below. Do not overwrite creator-uploaded artwork.
            for(const asset of additions)await saveVideoUpload({id:videoId,organizationId:video.organizationId},asset,by);
            admitted=await loadVideoLibrary(videoId);
            for(const a of prepared.assets){
              const loaded=admitted.uploadedAssets.get(a.id);
              if(!loaded||loaded.svg!==a.svg||loaded.viewBox.w!==a.viewBox.w||loaded.viewBox.h!==a.viewBox.h||!admitted.lib.extracted.has(a.id)){
                throw new WorkflowError("wb_source_asset_unavailable",`Could not reload the admitted source visual ${a.id}. Retry generation.`,409);
              }
            }
            sourceOptions={
              generatedAssets:prepared.assets,sourceVisuals:prepared.visuals,
              geometry:buildGeometry([...admitted.lib.extracted].map(([id,ex])=>({id,paths:ex.paths}))),
              viewBoxByAsset:admitted.lib.libraryIndex.viewBoxByAsset,readabilityHold:true,
            };
          }
          let project = scaffoldWhiteboardProject({
            scenes:sceneInputs,
            topic: video.topic,
            fitSceneClockToInk: true,
            // WB-01: no silent change to the user's quality intent.
            ...(opts.productionIntent !== undefined ? { productionIntent: opts.productionIntent } : {}),
            ...sourceOptions,
          });
          if(admitted){
            const checked=validateWhiteboardProject(project,admitted.lib.libraryIndex);
            if(!checked.project)throw new WorkflowError("wb_source_visual_invalid",`The source-directed storyboard failed validation: ${checked.errors.join("; ")}`,409);
            project=checked.project;
            // The actual reloaded library must produce the exact admitted
            // relation timing, labels and completing event count. Do not
            // publish stale or over-budget semantic visuals.
            for(const v of relationVisuals){
              const scene=project.scenes.find(s=>s.id==="scene-"+v.index),intent=v.relation,geometry=sourceOptions.geometry;
              if(!scene||!intent||!geometry||scene.durationMs!==intent.drawClockMs||scene.durationMs+intent.pauseMs>intent.budgetMs)
                throw new WorkflowError("wb_source_relation_stale","Reviewed relation timing changed during admission.",409);
              const events=beatSceneEvents(scene,scene.durationMs,geometry,new Map([...admitted.lib.assets.values()].map(a=>[a.id,a.tags])),undefined,undefined,resolveQualityLaws(project.qualityProfile),{fps:project.fps});
              if(events.filter(e=>e.type==="draw_path").length!==intent.pathCount||events.filter(e=>e.type==="write_text").length!==intent.textCount||
                 scene.durationMs+intent.pauseMs-Math.ceil(Math.max(...events.map(e=>e.startMs+e.durationMs)))!==intent.visibleTailMs||intent.visibleTailMs<600)
                throw new WorkflowError("wb_source_relation_incomplete","Reviewed relation cannot complete every admitted drawing and label event.",409);
              if(intent.pauseMs>0)scene.pauseBeforeNextMs=intent.pauseMs;
            }
          }
          if(admitted){const final=validateWhiteboardProject(project,admitted.lib.libraryIndex);if(!final.project)throw new WorkflowError("wb_source_visual_invalid","Reviewed relation hold is invalid.",409);project=final.project;}
          const doc=serializeWhiteboardDoc({rev:1,project});
          if(admitted){
            // Recheck exact reviewed scene heads after storage preparation.
            if (working.reviewedReceipt) {
              const latest = await loadWorkflow(videoId);
              if(!latest)throw new WorkflowError("wb_reviewed_source_stale","Reviewed workflow changed",409);
              await verifyWorkingReview(await db.video.findUniqueOrThrow({where:{id:videoId}}),latest.state.stages.script.outputArtifacts);
            }
            // Do not replace a creator's newly saved board or changed source
            // that landed while its visual assets were being prepared.
            const written=await db.video.updateMany({
              where:{id:videoId,whiteboardProject:video.whiteboardProject,scenes:video.scenes,script:video.script,topic:video.topic},
              data:{whiteboardProject:doc},
            });
            if(written.count!==1)throw new WorkflowError("wb_source_state_changed","The storyboard or existing board changed during preparation. Retry from the current draft.",409);
          }else{
            await db.video.update({where:{id:videoId},data:{whiteboardProject:doc}});
          }
          await recordStageOutcome(videoId, "visuals", {
            by,
            extraArtifacts: { planner: admitted?"native (source-directed storyboard)":"native (deterministic rule-table planner)",
              ...(relationVisuals.length?{reviewedGeneratedDocHash:sha256Hex(doc),reviewedRelations:JSON.stringify(relationVisuals.map(v=>({index:v.index,assetId:v.assetId,...v.relation})))}:{}),
              ...(reviewedVisuals.length?{reviewedVisualTreatments:JSON.stringify(reviewedVisuals.map(v=>({index:v.index,assetId:v.assetId,kind:v.kind,...(v.relationRefusal?{relationRefusal:v.relationRefusal}:{})})))}:{}) },
          });
          ran.push({ stage, note: admitted?"scaffolded source-directed verified visuals":"scaffolded via the engine's rule-table planner seam" });
          break;
        }
        case "audio": {
          if (video.hasVoiceover) {
            await recordStageOutcome(videoId, "audio", { by });
            ran.push({ stage, note: null });
          } else {
            // The DECLARED estimated-timing fallback (the pinned contract —
            // no client note, no provider claim).
            await recordStageOutcome(videoId, "audio", { by, fallback: true });
            ran.push({ stage, note: "declared estimated-timing fallback" });
          }
          break;
        }
        case "editor": {
          if (video.hasPreview) {
            await recordStageOutcome(videoId, "editor", { by });
            ran.push({ stage, note: null });
          } else {
            stop(
              "editor",
              "wb_awaiting_preview_render",
              "The preview render is an async job on the durable queue — approval-free staged execution stops here. Render the preview from the Editor stage; the completed first draft is ready for your review."
            );
            draftAwaitingReview = true;
          }
          break;
        }
        case "review": {
          if (video.hasVideo) {
            await recordStageOutcome(videoId, "review", { by });
            ran.push({ stage, note: null });
          } else {
            stop(
              "review",
              "wb_awaiting_final_render",
              "The final render is an async job on the durable queue — approval-free staged execution stops here. Render the final video from Review & Export; human review is still required."
            );
            draftAwaitingReview = true;
          }
          break;
        }
      }
    } catch (e) {
      if (e instanceof WorkflowError) {
        // The store's honest refusal (missing artifact, gate, contract) — stop
        // the run; the stage keeps its prior state (nothing was faked).
        stop(stage, e.code, e.message);
      } else {
        stop(stage, "wb_workflow_unexpected", e instanceof Error ? e.message : String(e));
      }
      break;
    }
  }

  handle = await loadWorkflow(videoId);
  const overview = handle ? deriveOverview(handle.state) : null;
  if (!overview) {
    throw new WorkflowError("wb_workflow_missing", "The workflow row vanished — reload.", 500);
  }
  // The completed-draft handoff: when the run stopped at an async render, the
  // draft IS complete up to that point and waits for the user's review.
  if (!stopped && (handle?.state.stages.editor.status === "READY_FOR_REVIEW" || handle?.state.stages.review.status === "READY_FOR_REVIEW")) {
    draftAwaitingReview = true;
  }

  return { ran, skipped, stopped, draftAwaitingReview, overview, declaredOrder: WB_COORDINATOR_ORDER };
}