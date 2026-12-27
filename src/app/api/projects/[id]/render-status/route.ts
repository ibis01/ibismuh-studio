// PERF01B — authenticated lightweight polling. Never parse a plan/envelope,
// load asset/audio/QC rows, or deserialize the job's full stages/events JSON.
import { NextRequest, NextResponse } from "next/server";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import { reconcileStudioRenderForProject, STUDIO_RENDER_KIND } from "@/lib/ibismuh/studio-render-queue";
import { ACTIVE_JOB_STATES } from "@/lib/ibismuh/dto-mappers";
import { db } from "@/lib/ibismuh/tenant-db";
import { errorResponse, HttpError } from "@/lib/ibismuh/dto-mappers";
import { isFailureClass, isJobState } from "@/lib/ibismuh/job-status";
import { isStageId } from "@/lib/ibismuh/studio-stages";
import type { StudioRenderStatus } from "@/lib/ibismuh/studio-render-status";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const auth = await requireUser(req);
  if (!auth.ok) {
    const seconds = auth.status === 429 ? /retry in (\d+)s/i.exec(auth.error)?.[1] : undefined;
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { ...NO_STORE, ...(seconds ? { "Retry-After": seconds } : {}) } });
  }
  auth.enter();
  try {
    const { id } = await params;
    const organizationId = orgId();
    let project = await db.studioProject.findFirst({
      where: { id, organizationId },
      select: { id: true, updatedAt: true, currentPlanRevisionId: true },
    });
    if (!project) throw new HttpError(404, "project not found");
    // Integration seam: if a durable queue terminal outcome requires
    // reconciliation of an active Story render, do it here after ownership
    // verification and before selecting this job's authoritative scalars.
    const getJob=()=>db.renderJob.findFirst({
      where: { projectId: id, organizationId }, orderBy: { createdAt: "desc" },
      select: {
        id: true, kind:true, state: true, stage: true, progress: true, label: true,
        failureClass: true, failureDetail: true, cancelRequested: true, retryCount: true,
        createdAt: true, startedAt: true, endedAt: true, updatedAt: true,
      },
    });
    let job=await getJob();
    if(job?.kind===STUDIO_RENDER_KIND&&(ACTIVE_JOB_STATES as readonly string[]).includes(job.state)&&Date.now()-job.updatedAt.getTime()>5000){
      await reconcileStudioRenderForProject(id);
      job=await getJob();
      project=await db.studioProject.findFirst({where:{id,organizationId},select:{id:true,updatedAt:true,currentPlanRevisionId:true}});
      if(!project)throw new HttpError(404,"project not found");
    }
    const status: StudioRenderStatus = {
      projectId: project.id, projectUpdatedAt: project.updatedAt.toISOString(), revisionId: project.currentPlanRevisionId,
      job: job ? {
        id: job.id, state: isJobState(job.state) ? job.state : "failed",
        stage: job.stage && isStageId(job.stage) ? job.stage : null,
        progress: Math.min(1, Math.max(0, Number.isFinite(job.progress) ? job.progress : 0)),
        label: job.label?.slice(0, 240) ?? null,
        failureClass: job.failureClass && isFailureClass(job.failureClass) ? job.failureClass : null,
        failureDetail: job.failureDetail?.slice(0, 768) ?? null,
        cancelRequested: job.cancelRequested, retryCount: job.retryCount,
        createdAt: job.createdAt.toISOString(), startedAt: job.startedAt?.toISOString() ?? null,
        endedAt: job.endedAt?.toISOString() ?? null, updatedAt: job.updatedAt.toISOString(),
      } : null,
    };
    return NextResponse.json(status, { headers: NO_STORE });
  } catch (err) {
    const response = errorResponse(err);
    for (const [key, value] of Object.entries(NO_STORE)) response.headers.set(key, value);
    return response;
  }
}
