// test-whiteboard-workflow-api.mts — the API-level Whiteboard workflow battery
// (PR #97 stabilization). Drives the REAL route handler
// (src/app/api/videos/[id]/whiteboard/workflow/route.ts) with REAL bearer
// tokens, so every assertion covers the full stack: requireUser → tenant ctx →
// route dispatch → the store's transactional persistence.
//
//   §A the route's server-authoritative rejections (forged metadata,
//      forged provenance, invalid fallback declarations);
//   §B the guided journey over the API: init → save-brief → approve →
//      fallback-script → … → review, ending in a validated render + the
//      export gate — with the invalidation law proven between stages;
//   §C the review render-validation law over the API (QC-fail → BLOCKED,
//      never READY; the last valid output preserved);
//   §D tenant isolation over the API (a second org's token gets 404s, never
//      another org's workflow);
//   §E the job-completion seam (stale + wrong-stage + cross-org completions)
//      recorded through the store's server-side recorder.
//
// Run: npm run test:whiteboard-workflow-api   (needs the local SQLite DB)

import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { NextRequest } from "next/server";

// The signing secret: CI / shells pass it via env; a bare local run reads it
// from .env (the same precedence the datasource law uses).
if (!process.env.IBISMUH_STUDIO_AUTH_SECRET) {
  try {
    const fs = await import("node:fs");
    const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
    const m = env.match(/^\s*IBISMUH_STUDIO_AUTH_SECRET\s*=\s*"?([^"\r\n]+)"?\s*$/m);
    if (m) process.env.IBISMUH_STUDIO_AUTH_SECRET = m[1].trim();
  } catch {
    /* the battery fails below with the honest 503 */
  }
}

const rawDb = createPrisma();

/** Battery guard: mint the API bearer token or fail honestly. */
async function mustToken(userId: string, organizationId: string): Promise<string> {
  const t = await createApiToken(userId, organizationId);
  if (!t) throw new Error("battery: the API token could not be minted (is IBISMUH_STUDIO_AUTH_SECRET set?)");
  return t;
}

const { POST, GET } = await import("../src/app/api/videos/[id]/whiteboard/workflow/route.ts");
const { createApiToken } = await import("../src/lib/ibismuh/tenant.ts");
const { onWorkflowJobFinished, bindWorkflowStageJob } = await import(
  "../src/lib/ibismuh/whiteboard/workflow-store.ts"
);

let passed = 0;
let failed = 0;

function ok(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

type Ctx = { params: Promise<{ id: string }> };

function post(url: string, body: unknown, token: string): RequestInfo {
  return new NextRequest(`http://battery.local${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }) as unknown as RequestInfo;
}

function get(url: string, token: string): RequestInfo {
  return new NextRequest(`http://battery.local${url}`, {
    method: "GET",
    headers: { authorization: `Bearer ${token}` },
  }) as unknown as RequestInfo;
}

async function callPost(url: string, body: unknown, token: string, id: string) {
  const res = await POST(post(url, body, token) as never, { params: Promise.resolve({ id }) } as Ctx);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

async function callGet(url: string, token: string, id: string) {
  const res = await GET(get(url, token) as never, { params: Promise.resolve({ id }) } as Ctx);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

const stamp = Date.now();
const orgA = await rawDb.organization.create({ data: { name: `wfapi-a-${stamp}`, slug: `wfapi-a-${stamp}` } });
const orgB = await rawDb.organization.create({ data: { name: `wfapi-b-${stamp}`, slug: `wfapi-b-${stamp}` } });
const userA = await rawDb.user.create({ data: { email: `wfapi-a-${stamp}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() } });
const userB = await rawDb.user.create({ data: { email: `wfapi-b-${stamp}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() } });
await rawDb.membership.create({ data: { organizationId: orgA.id, userId: userA.id, role: "owner" } });
await rawDb.membership.create({ data: { organizationId: orgB.id, userId: userB.id, role: "owner" } });
// API bearer tokens (createApiToken mints the row + the signed token)
const tokenA = await mustToken(userA.id, orgA.id);
const tokenB = await mustToken(userB.id, orgB.id);

const videoA = await rawDb.video.create({
  data: { organizationId: orgA.id, topic: "API battery: why bridges carry load", niche: "engineering", format: "story", renderMode: "whiteboard", title: "wfapi-a" },
});
const videoB = await rawDb.video.create({
  data: { organizationId: orgB.id, topic: "Org B video", niche: "history", format: "story", renderMode: "whiteboard", title: "wfapi-b" },
});

const WF = (id: string) => `/api/videos/${id}/whiteboard/workflow`;

try {
  // =========================================================================
  section("§A the route's server-authoritative rejections");

  await callPost(WF(videoA.id), { action: "init", mode: "guided" }, tokenA, videoA.id);

  {
    const brief = await callPost(WF(videoA.id), { action: "save-brief", brief: { subject: "Why bridges carry load", audience: "students", tone: "clear" } }, tokenA, videoA.id);
    ok("save-brief over the API → 200 with the persisted view", brief.status === 200 && (brief.data.workflow as { state?: { stages?: Record<string, { status?: string }> } })?.state?.stages?.brief?.status === "READY_FOR_REVIEW", JSON.stringify(brief.status));
  }

  {
    const forged = await callPost(WF(videoA.id), { action: "record-run", stage: "script", extraArtifacts: { present: "true", words: "9999" } }, tokenA, videoA.id);
    ok("forged artifact metadata over the API → 400 wb_artifacts_client_rejected",
      forged.status === 400 && forged.data.code === "wb_artifacts_client_rejected", JSON.stringify({ status: forged.status, code: forged.data.code }));
  }
  {
    const forgedProvider = await callPost(WF(videoA.id), { action: "record-run", stage: "audio", fallback: { note: "x", providerUsed: "gpt-9" } }, tokenA, videoA.id);
    ok("forged provider provenance over the API → 400 wb_provider_client_rejected",
      forgedProvider.status === 400 && forgedProvider.data.code === "wb_provider_client_rejected", JSON.stringify({ status: forgedProvider.status, code: forgedProvider.data.code }));
  }
  {
    await callPost(WF(videoA.id), { action: "approve", stage: "brief" }, tokenA, videoA.id);
    const draft = await callPost(WF(videoA.id), { action: "fallback-script" }, tokenA, videoA.id); // records script+storyboard via the contract
    ok("the deterministic draft over the API records script + storyboard", draft.status === 200 && draft.data.sceneCount === 4, JSON.stringify({ status: draft.status, scene: draft.data.sceneCount }));
    // gate the audio stage for the fallback-contract tests (guided law)
    await callPost(WF(videoA.id), { action: "approve", stage: "script" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "storyboard" }, tokenA, videoA.id);
    const badNote = await callPost(WF(videoA.id), { action: "record-run", stage: "audio", fallback: { note: "my own fallback wording" } }, tokenA, videoA.id);
    ok("an invalid fallback declaration over the API → 400 wb_fallback_undeclared",
      badNote.status === 400 && badNote.data.code === "wb_fallback_undeclared", JSON.stringify({ status: badNote.status, code: badNote.data.code }));
  }
  {
    // missing required artifact: the editor stage with NO preview on the row
    // (its upstream gates — visuals + audio — must be current first)
    const { scaffoldWhiteboardProject, serializeWhiteboardDoc } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner.ts");
    const v = await rawDb.video.findUnique({ where: { id: videoA.id } });
    if (!v) throw new Error("battery: the api video vanished");
    const scenes = JSON.parse(v.scenes ?? "[]") as Array<{ index: number; title: string; narration: string }>;
    const project = scaffoldWhiteboardProject({ scenes: scenes.map((s) => ({ index: s.index, title: s.title, narration: s.narration })), topic: v.topic, fitSceneClockToInk: true });
    await rawDb.video.update({ where: { id: videoA.id }, data: { whiteboardProject: serializeWhiteboardDoc({ rev: 1, project }) } });
    await callPost(WF(videoA.id), { action: "record-run", stage: "visuals" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "visuals" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "record-run", stage: "audio", fallback: true }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "audio" }, tokenA, videoA.id);
    const noPreview = await callPost(WF(videoA.id), { action: "record-run", stage: "editor" }, tokenA, videoA.id);
    ok("missing required artifact over the API → 409 (nothing to record)",
      noPreview.status === 409 && (noPreview.data.code === "wb_workflow_nothing_to_record" || noPreview.data.code === "wb_artifact_missing"), JSON.stringify({ status: noPreview.status, code: noPreview.data.code }));
  }

  // =========================================================================
  section("§B the guided journey over the API (Brief → … → Review)");

  {
    await callPost(WF(videoA.id), { action: "record-run", stage: "visuals" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "visuals" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "record-run", stage: "audio", fallback: true }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "audio" }, tokenA, videoA.id);
    await rawDb.video.update({ where: { id: videoA.id }, data: { hasPreview: true } });
    await callPost(WF(videoA.id), { action: "record-run", stage: "editor" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "editor" }, tokenA, videoA.id);

    // a script revision invalidates the downstream stages over the API
    const v1 = await rawDb.video.findUnique({ where: { id: videoA.id } });
    if (!v1) throw new Error("battery: the api journey video vanished");
    if (!v1) throw new Error("battery: the api journey video vanished");
    await rawDb.video.update({ where: { id: videoA.id }, data: { script: (v1.script ?? "") + "\n\n## Journey revision" } });
    const revise = await callPost(WF(videoA.id), { action: "record-run", stage: "script" }, tokenA, videoA.id);
    const revisedView = revise.data.workflow as { state?: { stages?: Record<string, { status?: string; revisionReason?: string }> } } | undefined;
    ok("a script revision over the API marks the declared downstream stages REVISION_REQUIRED",
      revisedView?.state?.stages?.storyboard?.status === "REVISION_REQUIRED" &&
      revisedView?.state?.stages?.audio?.status === "REVISION_REQUIRED" &&
      revisedView?.state?.stages?.brief?.status === "APPROVED",
      JSON.stringify(Object.fromEntries(Object.entries(revisedView?.state?.stages ?? {}).map(([k, v]) => [k, v.status]))));

    // the invalid downstream cannot be approved without a re-run (stable code)
    const badApprove = await callPost(WF(videoA.id), { action: "approve", stage: "storyboard" }, tokenA, videoA.id);
    ok("an invalidated stage refuses approval over the API (re-run required, stable wb_workflow_not_ready)",
      badApprove.status === 409 && badApprove.data.code === "wb_workflow_not_ready", JSON.stringify({ status: badApprove.status, code: badApprove.data.code }));

    // the last valid output SURVIVES the invalidation (revision history)
    const invalidatedView = await callGet(WF(videoA.id), tokenA, videoA.id);
    const invStages = (invalidatedView.data.workflow as { state?: { stages?: Record<string, { outputArtifacts?: Record<string, string> }> } })?.state?.stages;
    ok("the invalidated stages keep their last valid artifacts (revision history intact)",
      Object.keys(invStages?.storyboard?.outputArtifacts ?? {}).length > 0);

    // rebuild: re-approve the revised script first (a re-record clears the
    // stage's own approval — the machine's law), then re-run + re-approve the chain
    await callPost(WF(videoA.id), { action: "approve", stage: "script" }, tokenA, videoA.id);
    for (const stage of ["storyboard", "visuals", "audio"] as const) {
      await callPost(WF(videoA.id), { action: "record-run", stage, ...(stage === "audio" ? { fallback: true } : {}) }, tokenA, videoA.id);
      await callPost(WF(videoA.id), { action: "approve", stage }, tokenA, videoA.id);
    }
    await callPost(WF(videoA.id), { action: "record-run", stage: "editor" }, tokenA, videoA.id);
    await callPost(WF(videoA.id), { action: "approve", stage: "editor" }, tokenA, videoA.id);
  }

  // =========================================================================
  section("§C the review render-validation law over the API");

  {
    await rawDb.video.update({ where: { id: videoA.id }, data: { hasVideo: true, videoDuration: 42, qcReport: JSON.stringify({ overall: { status: "fail" }, checks: [{ name: "framing", pass: false }] }) } });
    const qcFail = await callPost(WF(videoA.id), { action: "record-run", stage: "review" }, tokenA, videoA.id);
    const qcFailView = qcFail.data.workflow as { state?: { stages?: Record<string, { status?: string; blockedReason?: string }> } } | undefined;
    ok("a QC-failed final render records review BLOCKED over the API (never READY)",
      qcFailView?.state?.stages?.review?.status === "BLOCKED" && qcFailView?.state?.stages?.review?.blockedReason?.includes("QC") === true,
      JSON.stringify(qcFailView?.state?.stages?.review?.status));
    const approveBlocked = await callPost(WF(videoA.id), { action: "approve", stage: "review" }, tokenA, videoA.id);
    ok("a BLOCKED review refuses approval over the API (no fake export gate)", approveBlocked.status === 409);

    // fix QC → the validated render records READY (the last valid artifacts
    // from the BLOCKED attempt were preserved and the new record supersedes)
    await rawDb.video.update({ where: { id: videoA.id }, data: { qcReport: JSON.stringify({ overall: { status: "pass" }, checks: [] }) } });
    const qcPass = await callPost(WF(videoA.id), { action: "record-run", stage: "review" }, tokenA, videoA.id);
    const qcPassView = qcPass.data.workflow as { state?: { stages?: Record<string, { status?: string }> } } | undefined;
    ok("a validated final render records review READY over the API",
      qcPassView?.state?.stages?.review?.status === "READY_FOR_REVIEW");
    const finalApprove = await callPost(WF(videoA.id), { action: "approve", stage: "review" }, tokenA, videoA.id);
    const finalView = finalApprove.data.workflow as { state?: { stages?: Record<string, { status?: string }> } } | undefined;
    ok("the guided journey completes over the API: review APPROVED (export gate open)",
      finalView?.state?.stages?.review?.status === "APPROVED");
    ok("the export gate is honest: the view reports a validated render + QC pass",
      (finalView?.state?.stages?.review?.status ?? "") === "APPROVED" &&
      ((await rawDb.video.findUnique({ where: { id: videoA.id } }))?.qcReport ?? "").includes("pass"));
  }

  // =========================================================================
  section("§D tenant isolation over the API");

  {
    const cross = await callGet(WF(videoA.id), tokenB, videoA.id);
    ok("org B's token reading org A's workflow → 404 (tenant-scoped null)", cross.status === 404, JSON.stringify(cross.status));
    const crossMutation = await callPost(WF(videoA.id), { action: "approve", stage: "review" }, tokenB, videoA.id);
    ok("org B's token mutating org A's workflow → 404 (video lookup scoped)", crossMutation.status === 404);
    const own = await callGet(WF(videoB.id), tokenB, videoB.id);
    ok("org B's own (workflow-less) video → 200 with workflow:null", own.status === 200 && own.data.workflow === null);
    const crossInit = await callPost(WF(videoB.id), { action: "init", mode: "automatic" }, tokenB, videoB.id);
    ok("org B can only ever initialise ITS OWN video's workflow", crossInit.status === 200 &&
      (crossInit.data.workflow as { organizationId?: string })?.organizationId === orgB.id);
  }

  // =========================================================================
  section("§D2 source-directed normal automatic creation over the API");
  {
    const source="First, inspect the port. Then record the fault. Finally, verify the fix.";
    const testVideo=await rawDb.video.create({data:{organizationId:orgA.id,topic:"Repair workflow",niche:"engineering",format:"story",renderMode:"whiteboard",title:"wfapi-source-directed",
      script:source,scenes:JSON.stringify([{index:1,title:"Repair",narration:source,visual:"A source-based process diagram",camera:"zoom-in",mood:"clear",caption:"Sequence"}])}});
    try {
      await callPost(WF(testVideo.id),{action:"init",mode:"automatic"},tokenA,testVideo.id);
      const denied=await callPost(WF(testVideo.id),{action:"run-automatic"},tokenB,testVideo.id);
      ok("source-directed normal route refuses foreign workspace",denied.status===404);
      const result=await callPost(WF(testVideo.id),{action:"run-automatic"},tokenA,testVideo.id);
      const row=await rawDb.video.findUnique({where:{id:testVideo.id}});
      const {parseWhiteboardDoc}=await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
      const doc=parseWhiteboardDoc(row?.whiteboardProject);
      const actualId=doc?.project.scenes[0]?.placements[0]?.assetId;
      const uploads=await rawDb.whiteboardAssetUpload.findMany({where:{videoId:testVideo.id}});
      ok("authenticated automatic creator entry persisted its source process",
        result.status===200 && !!actualId?.startsWith("wb-flow-") && doc?.project.scenes[0]?.narration===source &&
        uploads.some(a=>a.assetId===actualId && a.organizationId===orgA.id),JSON.stringify(result.data.automaticRun??result.data));
      const next=await callPost(WF(testVideo.id),{action:"run-automatic"},tokenA,testVideo.id);
      const after=await rawDb.video.findUnique({where:{id:testVideo.id}});
      ok("automatic retry preserves existing source-directed project bytes",next.status===200 && row?.whiteboardProject===after?.whiteboardProject);
    } finally {
      await rawDb.whiteboardWorkflow.deleteMany({where:{videoId:testVideo.id}});
      await rawDb.video.delete({where:{id:testVideo.id}});
    }
  }

  // =========================================================================
  section("§E the job-completion seam (server-side outcomes)");

  {
    // stale completion: bind at the current revision, then move the stage
    const vj = await rawDb.job.create({
      data: { organizationId: orgA.id, kind: "script", entityId: videoA.id, status: "running", label: "api battery job" },
    });
    await bindWorkflowStageJob(videoA.id, "script", { id: vj.id, organizationId: orgA.id });
    const vRow = await rawDb.video.findUnique({ where: { id: videoA.id } });
    if (!vRow) throw new Error("battery: the api video vanished");
    await rawDb.video.update({ where: { id: videoA.id }, data: { script: (vRow.script ?? "") + "\n\n## Late-revision section" } });
    await callPost(WF(videoA.id), { action: "record-run", stage: "script" }, tokenA, videoA.id);
    const stale = await onWorkflowJobFinished(videoA.id, vj.id, "script", videoA.id, "done", null);
    ok("a stale job completion is IGNORED (superseded revision)", stale.considered === true && stale.stale === true && stale.recorded === false);
    const wrongStage = await onWorkflowJobFinished(videoA.id, vj.id, "storyboard", videoA.id, "done", null);
    ok("a wrong-stage completion is not considered (binding pins the stage)", wrongStage.considered === false);
    // cross-org completion fails closed
    await expectForbidden("a completion whose job belongs to another organization refuses (fail-closed)",
      () => onWorkflowJobFinished(videoB.id, vj.id, "script", videoB.id, "done", null));

    async function expectForbidden(name: string, fn: () => Promise<unknown>): Promise<void> {
      try {
        await fn();
        ok(name, false, "expected wb_workflow_forbidden, none thrown");
      } catch (e) {
        const code = (e as { code?: string }).code;
        ok(name, code === "wb_workflow_forbidden", String(e));
      }
    }
  }
} finally {
  await rawDb.video.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await rawDb.whiteboardWorkflow.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await rawDb.apiToken.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
  await rawDb.membership.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await rawDb.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
  await rawDb.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
}

console.log(`\n--- summary ---`);
console.log(`passed: ${passed}  failed: ${failed}`);
if (failed > 0) process.exit(1);
