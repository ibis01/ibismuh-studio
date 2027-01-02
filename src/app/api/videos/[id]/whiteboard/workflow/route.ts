import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser,sessionIdFromRequest } from "@/lib/ibismuh/tenant";
import { log } from "@/lib/ibismuh/log";
import {
  WorkflowError,
  applyFallbackScript,
  approveStageById,
  previewReviewedIllustration,
  ensureWorkflow,
  getWorkflowView,
  guardStageRun,
  recordStageOutcome,
  requestStageChanges,
  saveBrief,
  setWorkflowMode,
  type WbBriefFields,
} from "@/lib/ibismuh/whiteboard/workflow-store";
import { runApprovalFreeStages } from "@/lib/ibismuh/whiteboard/workflow-coordinator";

type Ctx = { params: Promise<{ id: string }> };

const routeLog = log.child({ mod: "whiteboard-workflow" });

/**
 * GET — the Whiteboard production workflow (M1 slice): the persisted stage
 * state machine (brief → script → storyboard → visuals → audio → editor →
 * review), the derived overview, the revision log, and a video snapshot.
 * Videos without a workflow return { workflow: null } — the state machine is
 * additive and the legacy flows never see it.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id }, select: { id: true } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const view = await getWorkflowView(id);
  return NextResponse.json({ workflow: view });
}

/**
 * POST — the workflow actions. Every mutation re-derives its artifacts from
 * SERVER-SIDE truth (the video row); the body declares intent only:
 *   init              {mode?}           — create the workflow (idempotent)
 *   set-mode          {mode}            — guided ↔ automatic (work preserved)
 *   save-brief        {brief}           — brief fields → Video + brief stage
 *   fallback-script   {}                — the declared deterministic draft
 *   run-automatic     {}                — approval-free staged execution (the
 *                                       honest subset; stops where async
 *                                       renders are required)
 *   record-run        {stage, fallback?, error?} — record an outcome (client
 *                                       metadata/provenance rejected)
 *   approve           {stage, note?}    — explicit approval (guided gate)
 *   request-changes   {stage, note}     — REVISION_REQUIRED with a note
 *   guard             {stage}           — preflight: can the stage run?
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id }, select: { id: true, format: true } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";
  const userId = auth.ctx.userId;

  try {
    let result: Record<string, unknown>;
    switch (action) {
      case "init": {
        const mode = typeof body.mode === "string" ? body.mode : undefined;
        await ensureWorkflow({ id, organizationId: auth.ctx.organizationId }, mode as never);
        result = {};
        break;
      }
      case "set-mode": {
        if (typeof body.mode !== "string") {
          return NextResponse.json({ error: "set-mode needs a mode (guided|automatic)" }, { status: 400 });
        }
        await setWorkflowMode(id, body.mode, userId);
        result = {};
        break;
      }
      case "save-brief": {
        const brief = body.brief as WbBriefFields | undefined;
        if (typeof brief !== "object" || brief === null) {
          return NextResponse.json({ error: "save-brief needs a brief object" }, { status: 400 });
        }
        await saveBrief(id, brief, userId);
        result = {};
        break;
      }
      case "fallback-script": {
        const applied = await applyFallbackScript(id, userId);
        result = { scriptPreview: applied.scriptPreview, sceneCount: applied.sceneCount, invalidations: applied.invalidations };
        break;
      }
      case "run-automatic": {
        const run = await runApprovalFreeStages(id, userId, { sourceDirected: true });
        result = { automaticRun: run };
        break;
      }
      case "validate-illustration-preview": {
        if(Object.keys(body).length!==3||typeof body.previewContext!=="string"||!/^[a-f0-9]{64}$/.test(body.previewContext))return NextResponse.json({error:"Invalid preview context"},{status:400});
        const scope=body.scope as Record<string,unknown>|null|undefined;
        if(!scope||typeof scope!=="object"||Array.isArray(scope)||scope.kind!=="preview"||Object.keys(scope).length!==3||typeof scope.startIndex!=="number"||!Number.isInteger(scope.startIndex)||scope.startIndex<1||scope.startIndex>16||typeof scope.count!=="number"||!Number.isInteger(scope.count)||scope.count<1||scope.count>2)return NextResponse.json({error:"Choose one or two reviewed beats"},{status:400});
        const sessionIdentity=await sessionIdFromRequest(req);
        if(!sessionIdentity)return NextResponse.json({error:"Browser session required for illustration previews"},{status:403});
        await previewReviewedIllustration(id,undefined,{kind:"preview",startIndex:scope.startIndex,count:scope.count},false,body.previewContext,sessionIdentity);
        return NextResponse.json({valid:true});
      }
      case "generate-illustration-preview": {
        if(Object.keys(body).some(k=>!["action","scope"].includes(k)))return NextResponse.json({error:"Only preview scope is accepted"},{status:400});
        const scope=body.scope as Record<string,unknown>|null|undefined;
        if(!scope||typeof scope!=="object"||Array.isArray(scope)||scope.kind!=="preview"||Object.keys(scope).length!==3||typeof scope.startIndex!=="number"||!Number.isInteger(scope.startIndex)||scope.startIndex<1||scope.startIndex>16||typeof scope.count!=="number"||!Number.isInteger(scope.count)||scope.count<1||scope.count>2)return NextResponse.json({error:"Choose one or two reviewed beats"},{status:400});
        const sessionIdentity=await sessionIdFromRequest(req);
        if(!sessionIdentity)return NextResponse.json({error:"Browser session required for illustration previews"},{status:403});
        result={semanticPreview:await previewReviewedIllustration(id,undefined,{kind:"preview",startIndex:scope.startIndex,count:scope.count},true,undefined,sessionIdentity)};
        break;
      }
      case "preview-authored-illustration": {
        if(Object.keys(body).some(k=>!["action","proposal","scope"].includes(k)))return NextResponse.json({error:"Unexpected illustration preview fields"},{status:400});
        const scope=body.scope as Record<string,unknown>|null|undefined;
        if(!scope||typeof scope!=="object"||Array.isArray(scope))return NextResponse.json({error:"Choose an exact preview scope"},{status:400});
        if(scope.kind==="full"&&Object.keys(scope).length===1){
          result={semanticPreview:await previewReviewedIllustration(id,body.proposal,{kind:"full"})};
        }else if(scope.kind==="preview"&&Object.keys(scope).length===3&&typeof scope.startIndex==="number"&&Number.isInteger(scope.startIndex)&&scope.startIndex>=1&&scope.startIndex<=16&&typeof scope.count==="number"&&Number.isInteger(scope.count)&&scope.count>=1&&scope.count<=2){
          result={semanticPreview:await previewReviewedIllustration(id,body.proposal,{kind:"preview",startIndex:scope.startIndex,count:scope.count})};
        }else return NextResponse.json({error:"Choose a full reviewed plan or an exact one/two-beat preview"},{status:400});
        break;
      }
      case "record-run": {
        if (typeof body.stage !== "string") {
          return NextResponse.json({ error: "record-run needs a stage" }, { status: 400 });
        }
        // PR #97 stabilization — the server-authoritative law. The artifacts
        // are derived from the video row; the client declares intent only:
        //   - extraArtifacts from a client is REJECTED outright (artifact
        //     metadata + planner provenance are server-derived seams — the
        //     scaffold route records them itself).
        //   - a fallback is a REQUEST (true) — the note + provider claim come
        //     from the stage's DECLARED contract; a client-supplied note must
        //     match the contract exactly or the request is rejected.
        //   - an error declaration records a FAILURE (the safe direction — it
        //     can never manufacture success; L4 preserves the last output).
        if (body.extraArtifacts !== undefined) {
          return NextResponse.json(
            { error: "Client-supplied artifact metadata is not accepted — stage artifacts are derived from the server-side project.", code: "wb_artifacts_client_rejected" },
            { status: 400 }
          );
        }
        const fallbackRequest =
          body.fallback === true
            ? true
            : typeof body.fallback === "object" && body.fallback !== null
              ? { note: typeof (body.fallback as Record<string, unknown>).note === "string" ? String((body.fallback as Record<string, unknown>).note) : undefined }
              : null;
        if (typeof body.fallback === "object" && body.fallback !== null && (body.fallback as Record<string, unknown>).providerUsed !== undefined) {
          return NextResponse.json(
            { error: "Client-supplied provider provenance is not accepted — the declared fallback contract pins the provider claim.", code: "wb_provider_client_rejected" },
            { status: 400 }
          );
        }
        const error =
          typeof body.error === "object" && body.error !== null
            ? { reason: String((body.error as Record<string, unknown>).reason ?? "") }
            : null;
        if (error && !error.reason.trim()) {
          return NextResponse.json({ error: "A recorded failure needs a reason" }, { status: 400 });
        }
        const outcome = await recordStageOutcome(id, body.stage, {
          by: userId,
          ...(fallbackRequest ? { fallback: fallbackRequest } : {}),
          ...(error ? { error: { reason: error.reason, blocked: body.errorBlocked === true } } : {}),
        });
        result = { invalidations: outcome.invalidations };
        break;
      }
      case "approve": {
        if (typeof body.stage !== "string") {
          return NextResponse.json({ error: "approve needs a stage" }, { status: 400 });
        }
        await approveStageById(id, body.stage, userId, typeof body.note === "string" ? body.note : null);
        result = {};
        break;
      }
      case "request-changes": {
        if (typeof body.stage !== "string" || typeof body.note !== "string") {
          return NextResponse.json({ error: "request-changes needs a stage and a note" }, { status: 400 });
        }
        const changed = await requestStageChanges(id, body.stage, userId, body.note);
        result = { invalidations: changed.invalidations };
        break;
      }
      case "guard": {
        if (typeof body.stage !== "string") {
          return NextResponse.json({ error: "guard needs a stage" }, { status: 400 });
        }
        const guard = await guardStageRun(id, body.stage);
        if (!guard.ok) {
          return NextResponse.json({ error: guard.message, code: guard.code }, { status: guard.status });
        }
        return NextResponse.json({ action, guard: { ok: true, workflowActive: guard.workflowActive, mode: guard.mode } });
      }
      default:
        return NextResponse.json({ error: `Unknown workflow action "${action}"` }, { status: 400 });
    }

    const view = await getWorkflowView(id);
    return NextResponse.json({ action, workflow: view, ...result });
  } catch (e) {
    if (e instanceof WorkflowError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    }
    routeLog.error("unexpected workflow error", e instanceof Error ? { message: e.message, stack: e.stack } : { detail: String(e) });
    return NextResponse.json({ error: "The workflow hit an unexpected error", code: "wb_workflow_unexpected" }, { status: 500 });
  }
}
