import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { log } from "@/lib/ibismuh/log";
import {
  WorkflowError,
  applyFallbackScript,
  approveStageById,
  ensureWorkflow,
  getWorkflowView,
  guardStageRun,
  recordStageOutcome,
  requestStageChanges,
  saveBrief,
  setWorkflowMode,
  type WbBriefFields,
} from "@/lib/ibismuh/whiteboard/workflow-store";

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
 *   init            {mode?}                        — create the workflow (idempotent)
 *   set-mode        {mode}                         — guided ↔ automatic (work preserved)
 *   save-brief      {brief}                        — brief fields → Video + brief stage
 *   fallback-script {}                             — the declared deterministic draft
 *   record-run      {stage, fallback?, error?, extraArtifacts?} — record an outcome
 *   approve         {stage, note?}                 — explicit approval (guided gate)
 *   request-changes {stage, note}                  — REVISION_REQUIRED with a note
 *   guard           {stage}                        — preflight: can the stage run?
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
      case "record-run": {
        if (typeof body.stage !== "string") {
          return NextResponse.json({ error: "record-run needs a stage" }, { status: 400 });
        }
        const fallback =
          typeof body.fallback === "object" && body.fallback !== null
            ? {
                note: String((body.fallback as Record<string, unknown>).note ?? ""),
                providerUsed: (body.fallback as Record<string, unknown>).providerUsed != null
                  ? String((body.fallback as Record<string, unknown>).providerUsed)
                  : null,
              }
            : null;
        if (fallback && !fallback.note.trim()) {
          return NextResponse.json({ error: "A declared fallback needs a plain-language note" }, { status: 400 });
        }
        const error =
          typeof body.error === "object" && body.error !== null
            ? { reason: String((body.error as Record<string, unknown>).reason ?? "") }
            : null;
        if (error && !error.reason.trim()) {
          return NextResponse.json({ error: "A recorded failure needs a reason" }, { status: 400 });
        }
        const extraArtifacts =
          typeof body.extraArtifacts === "object" && body.extraArtifacts !== null
            ? (Object.fromEntries(
                Object.entries(body.extraArtifacts as Record<string, unknown>)
                  .filter(([, v]) => typeof v === "string")
                  .map(([k, v]) => [k, String(v)])
              ) as Record<string, string>)
            : null;
        const outcome = await recordStageOutcome(id, body.stage, {
          by: userId,
          ...(fallback ? { fallback } : {}),
          ...(error ? { error: { reason: error.reason, blocked: body.errorBlocked === true } } : {}),
          ...(extraArtifacts ? { extraArtifacts } : {}),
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
