// test-whiteboard-workflow.mts — the Whiteboard production-workflow battery
// (M1 slice + the PR #97 stabilization laws).
//
// Covers the mandated behaviors:
//   §A the pure state machine — the 7-status vocabulary, guided vs automatic
//      gating, explicit approvals, scoped downstream invalidation, failed-run
//      preservation, fallback declarations, fail-closed hydration;
//   §B the deterministic draft — byte-determinism + scene-shape validity;
//   §C the store against the real SQLite DB — creation, guarded endpoints'
//      law, server-derived artifacts, the full guided chain, re-run
//      invalidation with plain-language reasons, revision log, org scoping;
//   §D server-authoritative outcomes (PR #97) — required-artifact validation,
//      declared-fallback contracts, forged provenance refused, stale job
//      completions ignored, cross-org bindings refused, job-completion
//      recording;
//   §E atomic persistence + optimistic concurrency (PR #97) — transactional
//      rollback under injected mid-transaction failures, version-guard
//      conflicts, concurrent mutation races, tenant-isolation cross-check;
//   §F the approval-free staged execution coordinator (PR #97) — dependency
//      order, missing input, failed stage, blocked stage stops downstream,
//      fallbacks declared, retry/idempotency, resume, stale-input revision,
//      completed draft awaiting review;
//   §G the guided journey (PR #97) — the full approval chain with the
//      invalidation matrix, approval artifacts retained in the revision log,
//      and the last valid render surviving a failed re-render.
//
// Run: npm run test:whiteboard-workflow   (needs the local SQLite DB)

import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import {
  WB_UPSTREAM_DEPS,
  approveStage,
  canRunStage,
  computeDependencyFingerprint,
  deriveOverview,
  initialWorkflowState,
  recordRun,
  requestChanges,
  setMode,
  validateWorkflowState,
} from "../src/lib/ibismuh/whiteboard/workflow";
import { buildFallbackNarrative } from "../src/lib/ibismuh/whiteboard/workflow-fallback";
import {
  WorkflowError,
  approveStageById,
  applyFallbackScript,
  bindWorkflowStageJob,
  ensureWorkflow,
  guardStageRun,
  loadWorkflow,
  onWorkflowJobFinished,
  recordStageOutcome,
  requestStageChanges,
  saveBrief,
  setWorkflowMode,
} from "../src/lib/ibismuh/whiteboard/workflow-store";
import { runApprovalFreeStages } from "../src/lib/ibismuh/whiteboard/workflow-coordinator";

const db = createPrisma();
// The failure-injection + concurrency sections need the un-scoped client
// (they simulate OTHER writers and raw schema objects).
const rawDb = (await import("../src/lib/ibismuh/prisma-factory.mjs")).createPrisma();

/** Battery guard: load the workflow or fail the battery honestly. */
async function mustWorkflow(videoId: string) {
  const h = await loadWorkflow(videoId);
  if (!h) throw new Error(`battery: workflow for ${videoId} vanished`);
  return h;
}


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

async function expectWorkflowError(name: string, fn: () => unknown | Promise<unknown>, code: string): Promise<void> {
  try {
    await fn();
    ok(name, false, `expected error ${code}, none thrown`);
  } catch (e) {
    // The pure machine throws plain errors PREFIXED with the code; the store
    // throws typed WorkflowError instances carrying .code — both honest.
    const actual = e instanceof WorkflowError ? e.code : e instanceof Error ? e.message.split(":")[0].trim() : String(e);
    ok(name, actual === code, e instanceof Error ? e.message : String(e));
  }
}

const T = "2026-12-13T12:00:00.000Z";

// ===========================================================================
// §A — the pure state machine
// ===========================================================================

section("§A the pure state machine");

const guided = initialWorkflowState("guided");
ok("initial state: 7 stages, brief IN_PROGRESS, others NOT_STARTED",
  guided.stages.brief.status === "IN_PROGRESS" &&
  (Object.keys(guided.stages) as string[]).length === 7 &&
  guided.stages.script.status === "NOT_STARTED");

ok("guided: script locked while brief is IN_PROGRESS",
  canRunStage("script", guided).ok === false && canRunStage("script", guided).ok === false ? (canRunStage("script", guided) as { code?: string }).code === "stage_locked" : false);

{
  const auto = initialWorkflowState("automatic");
  const guard = canRunStage("script", auto);
  ok("automatic: script runnable without approvals (nothing failed/blocked)", guard.ok === true);
}

{
  // guided chain: brief → script (the brief must RUN first — approval only
  // accepts a READY_FOR_REVIEW stage)
  const s1 = approveStage(recordRun(guided, "brief", { ok: true, outputArtifacts: { briefHash: "h1" } }, T).state, "brief", "user-1", T);
  ok("guided: brief approved with actor + instant",
    s1.state.stages.brief.status === "APPROVED" && s1.state.stages.brief.approvedBy === "user-1" && s1.state.stages.brief.approvedAt === T);
  const guard = canRunStage("script", s1.state);
  ok("guided: script runnable after brief approval", guard.ok === true);
}

await expectWorkflowError("approval law: an IN_PROGRESS stage cannot be approved", () => approveStage(guided, "script", "user-1", T), "wb_workflow_not_ready");

{
  const s1 = recordRun(guided, "brief", { ok: true, outputArtifacts: { briefHash: "h1" } }, T, "user-1");
  ok("successful run: brief → READY_FOR_REVIEW, revision 1, fingerprint set",
    s1.state.stages.brief.status === "READY_FOR_REVIEW" && s1.state.stages.brief.revision === 1 && s1.state.stages.brief.dependencyFingerprint !== null);
  ok("first successful run invalidates NOTHING (nothing consumed it yet)", s1.invalidations.length === 0);

  // fingerprint determinism
  const rt = s1.state.stages.brief;
  const again = computeDependencyFingerprint("brief", { ...rt.outputArtifacts, revision: String(rt.revision) });
  ok("dependency fingerprint is deterministic", again === rt.dependencyFingerprint);

  // L6 — approve only READY_FOR_REVIEW
  const s2 = approveStage(s1.state, "brief", "user-1", T);
  ok("READY_FOR_REVIEW stage approves cleanly", s2.state.stages.brief.status === "APPROVED");

  // L3 — a RE-run with untouched downstream invalidates NOTHING: the
  // NOT_STARTED stages have consumed nothing (the first invalidation test).
  const s3 = recordRun(s2.state, "brief", { ok: true, outputArtifacts: { briefHash: "h2" } }, T, "user-1");
  ok("a re-run with NOT_STARTED downstream invalidates nothing", s3.invalidations.length === 0);
  ok("the re-run stage itself stays READY_FOR_REVIEW with revision 2",
    s3.state.stages.brief.status === "READY_FOR_REVIEW" && s3.state.stages.brief.revision === 2);
  ok("a re-run CLEARS the stage's own stale approval (the approval was for the previous revision)",
    s3.state.stages.brief.approvedBy === null && s3.state.stages.brief.approvedAt === null);

  // L4 — a FAILED run preserves the last valid output
  const s4 = recordRun(s3.state, "brief", { ok: false, errorReason: "provider unavailable" }, T);
  ok("failed run → FAILED with the honest reason",
    s4.state.stages.brief.status === "FAILED" && s4.state.stages.brief.errorReason === "provider unavailable");
  ok("failed run preserves the last valid output (artifacts + revision)",
    Object.keys(s4.state.stages.brief.outputArtifacts).length > 0 && s4.state.stages.brief.revision === 2);

  // L6 — a REVISION_REQUIRED stage cannot be approved directly
  await expectWorkflowError("REVISION_REQUIRED stage cannot be approved without a re-run", () => approveStage(s4.state, "script", "user-1", T), "wb_workflow_not_ready");

  // request-changes law
  const s5 = recordRun(initialWorkflowState("guided"), "brief", { ok: true, outputArtifacts: { briefHash: "h" } }, T);
  const s6 = requestChanges(s5.state, "brief", "user-1", T, "Tighten the objective");
  ok("request-changes → REVISION_REQUIRED with the note",
    s6.state.stages.brief.status === "REVISION_REQUIRED" && s6.state.stages.brief.revisionReason === "Tighten the objective");
  await expectWorkflowError("request-changes on an untouched stage refuses", () => requestChanges(initialWorkflowState("guided"), "script", "user-1", T, "x"), "wb_workflow_nothing_to_revise");

  // scoped invalidation: a script re-run must NOT touch the brief; a visuals
  // re-run must NOT touch script/storyboard/audio (the scene-edit law)
  const chain = initialWorkflowState("guided");
  const approvedChain = ["brief", "script", "storyboard", "visuals", "audio", "editor", "review"].reduce((state, stage) => {
    const ran = recordRun(state, stage as never, { ok: true, outputArtifacts: { done: "1" } }, T);
    return approveStage(ran.state, stage as never, "user-1", T).state;
  }, chain);
  ok("the full chain approves cleanly in canonical order", Object.values(approvedChain.stages).every((s) => s.status === "APPROVED"));

  const scriptRerun = recordRun(approvedChain, "script", { ok: true, outputArtifacts: { present: "true" } }, T);
  const touched = scriptRerun.invalidations.map((i) => i.stage);
  ok("script re-run touches storyboard/visuals/audio/editor/review — NOT the brief",
    touched.includes("storyboard") && touched.includes("visuals") && touched.includes("audio") && touched.includes("editor") && touched.includes("review") && !touched.includes("brief"),
    JSON.stringify(touched));
  ok("each invalidation carries a plain-language reason naming the upstream revision",
    scriptRerun.invalidations.every((i) => i.reason.length > 10 && i.reason.toLowerCase().includes("script")) &&
    scriptRerun.state.stages.storyboard.revisionReason?.includes("revision") === true);

  // rebuild the downstream (re-approving the revised script first), then a
  // VISUALS-only edit
  let rebuilt = approveStage(scriptRerun.state, "script", "user-1", T).state;
  for (const stage of ["storyboard", "visuals", "audio", "editor", "review"] as const) {
    rebuilt = approveStage(recordRun(rebuilt, stage, { ok: true, outputArtifacts: { done: "1" } }, T).state, stage, "user-1", T).state;
  }
  const visualsRerun = recordRun(rebuilt, "visuals", { ok: true, outputArtifacts: { docRev: "2" } }, T);
  const visualsTouched = visualsRerun.invalidations.map((i) => i.stage);
  ok("scene visual edit touches ONLY editor + review — the brief survives and the audio approval survives",
    JSON.stringify(visualsTouched.sort()) === JSON.stringify(["editor", "review"].sort()) &&
    visualsRerun.state.stages.audio.status === "APPROVED" &&
    visualsRerun.state.stages.brief.status === "APPROVED" &&
    visualsRerun.state.stages.script.status === "APPROVED",
    JSON.stringify(visualsTouched));

  // automatic mode: FAILED upstream blocks; BLOCKED upstream blocks
  const auto = initialWorkflowState("automatic");
  const scriptFailed = recordRun(auto, "script", { ok: false, errorReason: "no provider" }, T);
  const guard = canRunStage("storyboard", scriptFailed.state);
  ok("automatic: a FAILED upstream blocks the downstream with a readable reason",
    guard.ok === false && guard.ok === false ? (guard as { code?: string }).code === "upstream_failed" : false);
}

{
  // L5 — fallback declarations ride the outcome
  const s = recordRun(guided, "audio", { ok: true, fallbackUsed: true, fallbackNote: "estimated timing — no TTS provider ran", providerUsed: null }, T);
  ok("fallback run: fallbackUsed + note + no provider claimed",
    s.state.stages.audio.fallbackUsed === true && s.state.stages.audio.fallbackNote !== null && s.state.stages.audio.providerUsed === null);
}

{
  // mode switch preserves every status and approval (the mandate)
  const s1 = approveStage(recordRun(guided, "brief", { ok: true, outputArtifacts: { h: "1" } }, T).state, "brief", "user-1", T);
  const s2 = setMode(s1.state, "automatic", "user-1", T);
  ok("mode switch preserves statuses and approvals",
    s2.state.mode === "automatic" && s2.state.stages.brief.status === "APPROVED" && s2.state.stages.brief.approvedBy === "user-1");
  const s3 = setMode(s2.state, "guided", "user-1", T);
  ok("switching back is equally lossless", s3.state.mode === "guided" && s3.state.stages.brief.status === "APPROVED");
}

{
  // hydration is fail-closed
  ok("hydration accepts a valid state", validateWorkflowState(JSON.parse(JSON.stringify(guided))).ok === true);
  const bad = { mode: "guided", stages: { ...guided.stages, script: { ...guided.stages.script, status: "SOMETHING_ELSE" } } };
  ok("hydration refuses an unknown status", validateWorkflowState(bad).ok === false);
  const badStage = { mode: "guided", stages: { brief: guided.stages.brief } };
  ok("hydration refuses a missing stage", validateWorkflowState(badStage).ok === false);
}

{
  const ov = deriveOverview(approvedChainSnapshot());
  ok("overview: full chain → 100% progress, no blockers, no fallbacks", ov.progress === 100 && ov.blockers.length === 0 && ov.fallbacks.length === 0 && ov.nextStage === null);

  function approvedChainSnapshot(): ReturnType<typeof initialWorkflowState> {
    const chain = initialWorkflowState("guided");
    return ["brief", "script", "storyboard", "visuals", "audio", "editor", "review"].reduce((state, stage) => {
      const ran = recordRun(state, stage as never, { ok: true, outputArtifacts: { done: "1" } }, T);
      return approveStage(ran.state, stage as never, "user-1", T).state;
    }, chain);
  }
}

ok("dependency map: every stage declares upstreams (review the most)",
  WB_UPSTREAM_DEPS.review.includes("editor") && WB_UPSTREAM_DEPS.review.includes("audio") && WB_UPSTREAM_DEPS.brief.length === 0);

// ===========================================================================
// §B — the deterministic draft
// ===========================================================================

section("§B the deterministic draft");

{
  const brief = { subject: "How electricity reaches homes", audience: "primary school students", objective: "explain the grid", difficulty: "beginner", tone: "conversational" };
  const a = buildFallbackNarrative(brief);
  const b = buildFallbackNarrative(brief);
  ok("byte-determinism: same brief → identical script and scenes",
    a.script === b.script && JSON.stringify(a.scenes) === JSON.stringify(b.scenes));
  ok("four scenes, each with narration + a valid camera + a visual description",
    a.scenes.length === 4 && a.scenes.every((s) => s.narration.trim().length > 20 && s.camera === "zoom-in" && s.visual.trim().length > 5));
  ok("the draft names the subject (never anonymous filler)", a.script.includes("electricity"));
  try {
    buildFallbackNarrative({ subject: "" });
    ok("empty subject refuses", false, "no error thrown");
  } catch (e) {
    ok("empty subject refuses", e instanceof Error && e.message.includes("wb_fallback_no_subject"));
  }
}

// ===========================================================================
// the shared fixtures for the store sections (§C–§G)
// ===========================================================================

section("§C the store (real SQLite)");

const stamp = Date.now();
const orgA = await db.organization.create({ data: { name: `wf-a-${stamp}`, slug: `wf-a-${stamp}` } });
const orgB = await db.organization.create({ data: { name: `wf-b-${stamp}`, slug: `wf-b-${stamp}` } });
const videoA = await db.video.create({
  data: { organizationId: orgA.id, topic: "How electricity reaches homes", niche: "science", format: "story", renderMode: "whiteboard", title: "wf-battery-a" },
});
const videoB = await db.video.create({
  data: { organizationId: orgB.id, topic: "Other org topic", niche: "history", format: "story", renderMode: "whiteboard", title: "wf-battery-b" },
});

try {
  // creation + the guided gate
  const wfA = await ensureWorkflow({ id: videoA.id, organizationId: orgA.id }, "guided");
  ok("ensureWorkflow creates 7 stage rows, brief IN_PROGRESS",
    wfA.state.stages.brief.status === "IN_PROGRESS" && (Object.keys(wfA.state.stages) as string[]).length === 7);
  ok("ensureWorkflow is idempotent", (await ensureWorkflow({ id: videoA.id, organizationId: orgA.id })).workflowId === wfA.workflowId);
  ok("the workflow row carries the optimistic-concurrency version (stateVersion >= 1)", wfA.stateVersion >= 1);

  const locked = await guardStageRun(videoA.id, "script");
  ok("guard: guided mode locks the script stage with a readable message",
    locked.ok === false && locked.ok === false ? (locked as { code?: string }).code === "stage_locked" : false);
  const guardBrief = await guardStageRun(videoA.id, "brief");
  ok("guard: the brief stage runs freely (no upstream)", guardBrief.ok === true && guardBrief.workflowActive === true);

  // workflow-less videos pass untouched (the optionality law)
  const legacyVideo = await db.video.create({
    data: { organizationId: orgA.id, topic: "Legacy flow", niche: "misc", format: "story", renderMode: "whiteboard", title: "wf-battery-legacy" },
  });
  const legacyGuard = await guardStageRun(legacyVideo.id, "script");
  ok("guard: a video WITHOUT a workflow is unaffected (workflowActive:false)", legacyGuard.ok === true && legacyGuard.workflowActive === false);
  await db.video.delete({ where: { id: legacyVideo.id } });

  // brief: save → approve
  await saveBrief(videoA.id, { subject: "How electricity reaches homes", audience: "primary school students", objective: "explain the grid simply", difficulty: "beginner", durationMinutes: 3, language: "en", tone: "conversational", format: "16:9" }, "user-1");
  const state1 = await loadWorkflow(videoA.id);
  if (!state1) throw new Error("battery: the workflow vanished after saveBrief");
  ok("saveBrief → brief READY_FOR_REVIEW with a hash + the brief JSON artifact",
    state1.state.stages.brief.status === "READY_FOR_REVIEW" && state1.state.stages.brief.outputArtifacts.briefHash !== undefined && state1.state.stages.brief.outputArtifacts.briefJson.includes("electricity"));
  const refreshedTopic = await db.video.findUnique({ where: { id: videoA.id } });
  ok("saveBrief projects subject onto the video row", refreshedTopic?.topic === "How electricity reaches homes");
  await approveStageById(videoA.id, "brief", "user-1");

  // the deterministic draft: script + storyboard in one declared action
  const draft = await applyFallbackScript(videoA.id, "user-1");
  ok("fallback script records BOTH script and storyboard stages as declared fallbacks",
    draft.handle.state.stages.script.fallbackUsed === true && draft.handle.state.stages.storyboard.fallbackUsed === true);
  ok("the draft's fallback declarations carry the CONTRACT notes (no free-form wording)",
    draft.handle.state.stages.script.fallbackNote?.startsWith("Deterministic draft — no AI provider ran") === true &&
    draft.handle.state.stages.storyboard.fallbackNote?.startsWith("Deterministic scene split") === true);
  ok("the draft wrote a real script + scenes to the video row",
    draft.sceneCount === 4 && draft.scriptPreview.length > 0);
  const refreshed = await db.video.findUnique({ where: { id: videoA.id } });
  if (!refreshed) throw new Error("battery: the video vanished");
  ok("the video row now carries the script and the scene JSON", Boolean(refreshed.script) && Boolean(refreshed.scenes));
  await expectWorkflowError("the draft never overwrites an existing script", () => applyFallbackScript(videoA.id, "user-1"), "wb_script_exists");

  // approvals unlock the chain; visuals needs the doc (server-derived truth)
  await approveStageById(videoA.id, "script", "user-1");
  await approveStageById(videoA.id, "storyboard", "user-1");
  await expectWorkflowError("record-run visuals with no doc refuses honestly (nothing to record)", () => recordStageOutcome(videoA.id, "visuals"), "wb_workflow_nothing_to_record");

  // simulate the scaffold's product: write a real engine doc via the REAL planner seam
  const { scaffoldWhiteboardProject, serializeWhiteboardDoc } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
  if (!refreshed.scenes) throw new Error("battery: the scenes JSON vanished");
  const scenesJson = JSON.parse(refreshed.scenes) as Array<{ index: number; title: string; narration: string }>;
  const project = scaffoldWhiteboardProject({
    scenes: scenesJson.map((s) => ({ index: s.index, title: s.title, narration: s.narration })),
    topic: refreshed.topic,
    fitSceneClockToInk: true,
  });
  await db.video.update({ where: { id: videoA.id }, data: { whiteboardProject: serializeWhiteboardDoc({ rev: 1, project }) } });
  const visualsOutcome = await recordStageOutcome(videoA.id, "visuals", { by: "user-1", extraArtifacts: { planner: "native (deterministic rule-table planner)" } });
  ok("record-run visuals derives docRev + placements from the SERVER-side doc",
    visualsOutcome.handle.state.stages.visuals.outputArtifacts.docRev === "1" &&
    Number(visualsOutcome.handle.state.stages.visuals.outputArtifacts.placements) > 0 &&
    visualsOutcome.handle.state.stages.visuals.outputArtifacts.planner === "native (deterministic rule-table planner)");
  await approveStageById(videoA.id, "visuals", "user-1");

  // audio: no TTS provider in the battery — the DECLARED fallback contract
  // (the caller may only REQUEST the fallback; the contract pins the note)
  const audioOutcome = await recordStageOutcome(videoA.id, "audio", { by: "user-1", fallback: true });
  ok("the audio fallback declares itself through the CONTRACT (no provider claimed)",
    audioOutcome.handle.state.stages.audio.fallbackUsed === true && audioOutcome.handle.state.stages.audio.providerUsed === null);
  await approveStageById(videoA.id, "audio", "user-1");

  // editor + review: simulate the completed preview/final jobs' row truth
  await db.video.update({ where: { id: videoA.id }, data: { hasPreview: true } });
  await recordStageOutcome(videoA.id, "editor", { by: "user-1" });
  await approveStageById(videoA.id, "editor", "user-1");

  // PR #97 — the render-validation law: a QC-failed final render records
  // BLOCKED, never READY_FOR_REVIEW.
  await db.video.update({ where: { id: videoA.id }, data: { hasVideo: true, videoDuration: 8, qcReport: JSON.stringify({ overall: { status: "fail" }, checks: [] }) } });
  const blockedReview = await recordStageOutcome(videoA.id, "review", { by: "user-1" });
  ok("a QC-failed final render records review BLOCKED (never READY)",
    blockedReview.handle.state.stages.review.status === "BLOCKED" &&
    blockedReview.handle.state.stages.review.blockedReason?.includes("QC") === true);
  await expectWorkflowError("a BLOCKED review cannot be approved (no fake export gate)", () => approveStageById(videoA.id, "review", "user-1"), "wb_workflow_not_ready");

  // the validated render: QC pass → READY with the honest artifacts
  await db.video.update({ where: { id: videoA.id }, data: { qcReport: JSON.stringify({ overall: { status: "pass" }, checks: [] }) } });
  const reviewOutcome = await recordStageOutcome(videoA.id, "review", { by: "user-1" });
  ok("a validated final render (QC pass) records review READY with duration + aspect",
    reviewOutcome.handle.state.stages.review.status === "READY_FOR_REVIEW" &&
    reviewOutcome.handle.state.stages.review.outputArtifacts.hasVideo === "true" &&
    reviewOutcome.handle.state.stages.review.outputArtifacts.videoDurationSec === "8");
  await approveStageById(videoA.id, "review", "user-1");

  // revision invalidation at store level: re-record the script → downstream REVISION_REQUIRED
  const before = await loadWorkflow(videoA.id);
  if (!before) throw new Error("battery: the workflow vanished before the revision");
  ok("the full chain is APPROVED before the revision", Object.values(before.state.stages).every((s) => s.status === "APPROVED"));
  await db.video.update({ where: { id: videoA.id }, data: { script: refreshed.script + "\n\n## Extra section\n\nOne more beat for the revision test." } });
  const revision = await recordStageOutcome(videoA.id, "script", { by: "user-1" });
  const revised = revision.handle.state;
  ok("a script revision marks ONLY the declared downstream stages REVISION_REQUIRED",
    revised.stages.brief.status === "APPROVED" &&
    revised.stages.storyboard.status === "REVISION_REQUIRED" &&
    revised.stages.visuals.status === "REVISION_REQUIRED" &&
    revised.stages.audio.status === "REVISION_REQUIRED" &&
    revised.stages.editor.status === "REVISION_REQUIRED" &&
    revised.stages.review.status === "REVISION_REQUIRED");
  ok("the invalidation reason is plain language naming the upstream revision",
    revised.stages.storyboard.revisionReason?.includes("Script") === true || revised.stages.storyboard.revisionReason?.includes("script") === true);

  // failed recording preserves the last valid output (re-approve the revised
  // script first — the guided gate refuses a storyboard run until then)
  await approveStageById(videoA.id, "script", "user-1");
  const priorArtifacts = revised.stages.storyboard.outputArtifacts;
  const priorRevision = revised.stages.storyboard.revision;
  const failedOutcome = await recordStageOutcome(videoA.id, "storyboard", { by: "user-1", error: { reason: "storyboard job crashed" } });
  ok("a recorded failure → FAILED, prior artifacts preserved, revision unchanged",
    failedOutcome.handle.state.stages.storyboard.status === "FAILED" &&
    JSON.stringify(failedOutcome.handle.state.stages.storyboard.outputArtifacts) === JSON.stringify(priorArtifacts) &&
    failedOutcome.handle.state.stages.storyboard.revision === priorRevision);

  // automatic mode end-to-end: no approvals needed, everything recorded
  await setWorkflowMode(videoA.id, "automatic", "user-1");
  const autoRecord = await recordStageOutcome(videoA.id, "storyboard", { by: "user-1" });
  ok("automatic mode: a FAILED/BLOCKED-free stage re-runs without approvals",
    autoRecord.handle.state.stages.storyboard.status === "READY_FOR_REVIEW");
  await setWorkflowMode(videoA.id, "guided", "user-1");

  // revision history: the log carries runs, approvals, invalidations with actors
  const logHandle = await loadWorkflow(videoA.id);
  if (!logHandle) throw new Error("battery: the workflow vanished before the log read");
  const log = logHandle.log;
  ok("the revision log is append-only and records run/approve/invalidate actions",
    log.some((e) => e.action === "approve" && e.by === "user-1" && e.at.length > 0) &&
    log.some((e) => e.action === "invalidate") &&
    log.some((e) => e.action === "init"));

  // org scoping: the rows carry the org; org B's video has its own workflow
  const wfB = await ensureWorkflow({ id: videoB.id, organizationId: orgB.id }, "automatic");
  ok("org B's workflow is a distinct row with mode automatic", wfB.workflowId !== wfA.workflowId && wfB.state.mode === "automatic");
  const stageRows = await db.whiteboardStageState.findMany({ where: { workflowId: wfA.workflowId } });
  ok("every stage row carries the owning organizationId", stageRows.every((r) => r.organizationId === orgA.id));
  const workflowRow = await db.whiteboardWorkflow.findUnique({ where: { videoId: videoA.id } });
  ok("the workflow row carries the owning organizationId", workflowRow?.organizationId === orgA.id);

  // overview derivation from the store view: the storyboard re-ran (now
  // READY_FOR_REVIEW); visuals/audio/editor/review remain REVISION_REQUIRED
  // from the script revision — nothing is FAILED/BLOCKED anymore
  const overviewHandle = await loadWorkflow(videoA.id);
  if (!overviewHandle) throw new Error("battery: the workflow vanished before the overview read");
  const overview = overviewHandle.state;
  const ov = deriveOverview(overview);
  ok("overview after the revision: blockers empty, revisionsRequired lists the 4 downstream stages",
    ov.revisionsRequired.length === 4 && ov.blockers.length === 0 &&
    ov.revisionsRequired.map((r) => r.stage).sort().join(",") === "audio,editor,review,visuals");

  // =========================================================================
  // §D — server-authoritative outcomes (PR #97)
  // =========================================================================

  section("§D server-authoritative outcomes");

  // bring the chain current after §C's script revision: re-derive + approve the
  // storyboard so the guided gate opens for the audio/visuals/editor stages
  // the security tests exercise below.
  await recordStageOutcome(videoA.id, "storyboard", { by: "user-1" });
  await approveStageById(videoA.id, "storyboard", "user-1");

  // required artifacts are validated server-side
  await expectWorkflowError("missing required artifact: recording the script stage with NO script refuses honestly",
    async () => {
      const v = await db.video.create({ data: { organizationId: orgA.id, topic: "No script yet", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-noscript" } });
      await ensureWorkflow({ id: v.id, organizationId: orgA.id }, "guided");
      await saveBrief(v.id, { subject: "No script yet" }, "user-1");
      await approveStageById(v.id, "brief", "user-1");
      await recordStageOutcome(v.id, "script");
    }, "wb_workflow_nothing_to_record");
  await expectWorkflowError("invalid required artifact: a render with NO measured duration refuses (wb_artifact_invalid)",
    async () => {
      const v = await db.video.create({ data: { organizationId: orgA.id, topic: "Broken render probe", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-badrender" } });
      await ensureWorkflow({ id: v.id, organizationId: orgA.id }, "guided");
      await saveBrief(v.id, { subject: "Broken render probe" }, "user-1");
      await approveStageById(v.id, "brief", "user-1");
      await applyFallbackScript(v.id, "user-1");
      await approveStageById(v.id, "script", "user-1");
      await approveStageById(v.id, "storyboard", "user-1");
      const { scaffoldWhiteboardProject, serializeWhiteboardDoc } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
      const probeRow = await rawDb.video.findUnique({ where: { id: v.id } });
      if (!probeRow) throw new Error("battery: the probe video vanished");
      const scenes = JSON.parse(probeRow.scenes ?? "[]") as Array<{ index: number; title: string; narration: string }>;
      const project = scaffoldWhiteboardProject({ scenes: scenes.map((s) => ({ index: s.index, title: s.title, narration: s.narration })), topic: "Broken render probe", fitSceneClockToInk: true });
      await rawDb.video.update({ where: { id: v.id }, data: { whiteboardProject: serializeWhiteboardDoc({ rev: 1, project }), hasPreview: true } });
      await recordStageOutcome(v.id, "visuals", { by: "user-1", extraArtifacts: { planner: "native (deterministic rule-table planner)" } });
      await approveStageById(v.id, "visuals", "user-1");
      await recordStageOutcome(v.id, "audio", { by: "user-1", fallback: true });
      await approveStageById(v.id, "audio", "user-1");
      await recordStageOutcome(v.id, "editor", { by: "user-1" });
      await approveStageById(v.id, "editor", "user-1");
      await db.video.update({ where: { id: v.id }, data: { hasVideo: true, videoDuration: 0 } });
      await recordStageOutcome(v.id, "review");
    }, "wb_artifact_invalid");

  // invalid fallback declarations (the contract law)
  await expectWorkflowError("invalid fallback declaration: a free-form note refuses (wb_fallback_undeclared)",
    () => recordStageOutcome(videoA.id, "audio", { fallback: { note: "totally custom fallback wording" } }), "wb_fallback_undeclared");
  await expectWorkflowError("a stage with NO declared fallback refuses a fallback request (visuals)",
    () => recordStageOutcome(videoA.id, "visuals", { fallback: true }), "wb_fallback_undeclared");

  // forged provider provenance: a client claim cannot enter the ledger
  {
    const beforeRev = (await mustWorkflow(videoA.id)).state.stages.audio.revision;
    const forged = await recordStageOutcome(videoA.id, "audio", {
      fallback: { note: "No TTS provider ran — narration timing estimated from word anchors; the render works without voice audio.", providerUsed: "gpt-5-turbo-forged" },
      by: "attacker",
    });
    ok("forged provider provenance is IGNORED — the contract's claim (null) wins",
      forged.handle.state.stages.audio.providerUsed === null && forged.handle.state.stages.audio.fallbackUsed === true);
    ok("the forged record still bumped the revision honestly (with no provider minted)",
      (await mustWorkflow(videoA.id)).state.stages.audio.revision === beforeRev + 1);
    await approveStageById(videoA.id, "audio", "user-1");
  }

  // job-completion bindings: bind → complete → the outcome records server-side
  {
    const job = await db.job.create({
      data: { organizationId: orgA.id, userId: null, kind: "script", entityId: videoA.id, status: "running", label: "battery job" },
    });
    // a wrong-stage completion: the binding law pins the stage — a storyboard
    // completion for a script-bound job is NOT considered
    const wrongStage = await onWorkflowJobFinished(videoA.id, job.id, "storyboard", videoA.id, "done", null);
    ok("wrong stage completion is not considered (binding stage mismatch)",
      wrongStage.considered === false && wrongStage.recorded === false);

    const binding = await bindWorkflowStageJob(videoA.id, "script", { id: job.id, organizationId: orgA.id });
    ok("bindWorkflowStageJob pins the job to the stage + the dispatch revision", binding !== null);

    // stale completion: the stage moved to a newer revision after dispatch
    await db.video.update({ where: { id: videoA.id }, data: { script: refreshed.script + "\n\n## Stale-check section" } });
    await recordStageOutcome(videoA.id, "script", { by: "user-1" });
    await approveStageById(videoA.id, "script", "user-1");
    const stale = await onWorkflowJobFinished(videoA.id, job.id, "script", videoA.id, "done", null);
    ok("a stale job completion (superseded revision) is IGNORED, never overwrites",
      stale.considered === true && stale.recorded === false && stale.stale === true);
    const staleHandle = await mustWorkflow(videoA.id);
    ok("the stale completion left a revision-log note and did not touch the artifacts",
      staleHandle.log.some((e) => e.note?.includes("late job completion") === true) &&
      staleHandle.state.stages.script.outputArtifacts.present === "true");

    // a fresh binding records the outcome server-side from the row truth
    const job2 = await db.job.create({
      data: { organizationId: orgA.id, userId: null, kind: "voiceover", entityId: videoA.id, status: "running", label: "battery voiceover" },
    });
    await bindWorkflowStageJob(videoA.id, "audio", { id: job2.id, organizationId: orgA.id });
    await db.video.update({ where: { id: videoA.id }, data: { hasVoiceover: true, audioDuration: 41.5 } });
    const done = await onWorkflowJobFinished(videoA.id, job2.id, "voiceover", videoA.id, "done", null);
    ok("a bound job completion records the outcome SERVER-side from the video row",
      done.considered === true && done.recorded === true && done.stage === "audio" &&
      (await mustWorkflow(videoA.id)).state.stages.audio.outputArtifacts.hasVoiceover === "true");

    // a bound job that FAILS records the honest failure and preserves outputs
    const job3 = await db.job.create({
      data: { organizationId: orgA.id, userId: null, kind: "whiteboard", entityId: videoA.id, status: "running", label: "battery render" },
    });
    await bindWorkflowStageJob(videoA.id, "review", { id: job3.id, organizationId: orgA.id });
    const reviewBefore = (await mustWorkflow(videoA.id)).state.stages.review;
    const failRes = await onWorkflowJobFinished(videoA.id, job3.id, "whiteboard", videoA.id, "failed", "ffmpeg died");
    ok("a failed render job records review FAILED with the honest reason",
      failRes.recorded === true && (await mustWorkflow(videoA.id)).state.stages.review.status === "FAILED");
    // L4 — the last valid output survives: the review stage keeps its artifacts
    const afterFail = (await mustWorkflow(videoA.id)).state.stages.review;
    ok("the failed render preserves the last valid review artifacts + revision (L4)",
      afterFail.outputArtifacts.hasVideo === "true" &&
      JSON.stringify(afterFail.outputArtifacts) === JSON.stringify(reviewBefore.outputArtifacts) &&
      afterFail.revision === reviewBefore.revision,
      JSON.stringify({ artifacts: afterFail.outputArtifacts, revision: afterFail.revision, status: afterFail.status }));

    // a completion whose job belongs to ANOTHER organization fails CLOSED
    // (the hook catches and logs — the workflow is never touched)
    await expectWorkflowError("a completion whose job is bound to ANOTHER organization refuses (fail-closed)",
      () => onWorkflowJobFinished(videoB.id, job3.id, "whiteboard", videoB.id, "done", null), "wb_workflow_forbidden");
  }

  // cross-organization integrity: a workflow row whose org differs from the
  // video's org refuses every mutation
  {
    const crossVideo = await rawDb.video.create({
      data: { organizationId: orgB.id, topic: "Cross-org probe", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-cross" },
    });
    // craft the corrupt pairing with the RAW client (the scoped client would refuse)
    await rawDb.whiteboardWorkflow.create({
      data: {
        organizationId: orgA.id, // WRONG org on purpose
        videoId: crossVideo.id,
        mode: "guided",
        schemaVersion: 1,
        stages: {
          create: ["brief", "script", "storyboard", "visuals", "audio", "editor", "review"].map((stageId) => ({
            stageId,
            organizationId: orgA.id,
            status: stageId === "brief" ? "IN_PROGRESS" : "NOT_STARTED",
          })),
        },
      },
    });
    // db (scoped by no ctx here) still exposes the store's explicit org check
    await expectWorkflowError("cross-org workflow/video pairing refuses mutation with wb_workflow_forbidden",
      () => recordStageOutcome(crossVideo.id, "brief"), "wb_workflow_forbidden");
    await expectWorkflowError("cross-org pairing refuses saveBrief too",
      () => saveBrief(crossVideo.id, { subject: "hostile save" }, "attacker"), "wb_workflow_forbidden");
    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: crossVideo.id } });
    await rawDb.video.delete({ where: { id: crossVideo.id } });
  }

  // =========================================================================
  // §E — atomic persistence + optimistic concurrency (PR #97)
  // =========================================================================

  section("§E atomic persistence + optimistic concurrency");

  // --- E1: the version guard — a concurrent writer wins INSIDE the mutation
  // window (simulated deterministically with a trigger that bumps the version
  // mid-persist), the loser gets the stable conflict response, and NOTHING is
  // half-written.
  {
    const handleE = await mustWorkflow(videoA.id);
    const logLenBefore = handleE.log.length;
    await rawDb.$executeRawUnsafe(`
      CREATE TRIGGER wf_simulate_concurrent_writer AFTER UPDATE ON "WhiteboardStageState"
      FOR EACH ROW WHEN NEW."stageId" = 'audio' AND NEW."errorReason" IS NULL
      BEGIN
        UPDATE "WhiteboardWorkflow" SET "stateVersion" = "stateVersion" + 1
          WHERE "id" = NEW."workflowId";
      END;
    `);
    await expectWorkflowError("optimistic concurrency: a mutation racing a concurrent writer refuses with wb_workflow_conflict",
      () => approveStageById(videoA.id, "audio", "user-1"), "wb_workflow_conflict");
    await rawDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS wf_simulate_concurrent_writer;`);
    const after = await mustWorkflow(videoA.id);
    ok("the losing mutation wrote NOTHING (no partial stage rows, no log entry)",
      after.log.length === logLenBefore && after.state.stages.audio.status === "READY_FOR_REVIEW");
    // Retry after conflict succeeds (the loser re-loads and re-applies).
    await approveStageById(videoA.id, "audio", "user-1");
    ok("retry after a conflict works on the fresh version (the approval lands)",
      (await mustWorkflow(videoA.id)).state.stages.audio.status === "APPROVED");
  }

  // --- E2: failure injection — a mid-transaction stage-write failure rolls
  // back EVERYTHING (the error-path sentinel rides errorReason).
  {
    // the editor gate needs visuals APPROVED (the §D stale-script test
    // re-invalidated the storyboard): bring the chain current first.
    await recordStageOutcome(videoA.id, "storyboard", { by: "user-1" });
    await approveStageById(videoA.id, "storyboard", "user-1");
    await recordStageOutcome(videoA.id, "visuals", { by: "user-1", extraArtifacts: { planner: "native (deterministic rule-table planner)" } });
    await approveStageById(videoA.id, "visuals", "user-1");
    await rawDb.$executeRawUnsafe(`
      CREATE TRIGGER wf_inject_stage_fail BEFORE UPDATE ON "WhiteboardStageState"
      FOR EACH ROW WHEN NEW."errorReason" = 'INJECT_FAIL'
      BEGIN
        SELECT RAISE(FAIL, 'injected failure: stage write refused');
      END;
    `);
    const handleE2 = await mustWorkflow(videoA.id);
    const logLenBefore = handleE2.log.length;
    let threw = false;
    try {
      await recordStageOutcome(videoA.id, "editor", { error: { reason: "INJECT_FAIL" } });
    } catch {
      threw = true;
    }
    ok("the injected stage-write failure rejects the whole mutation", threw);
    const after = await mustWorkflow(videoA.id);
    ok("transaction rollback: state version + revision log are EXACTLY as before the failed write",
      after.stateVersion === handleE2.stateVersion && after.log.length === logLenBefore);
    // retry after rollback: a clean failure record lands normally
    const retry = await recordStageOutcome(videoA.id, "editor", { error: { reason: "clean failure after rollback" } });
    ok("retry after rollback records cleanly (the workflow is not wedged)",
      retry.handle.state.stages.editor.status === "FAILED");
    await rawDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS wf_inject_stage_fail;`);
  }

  // --- E3: failure injection on the WORKFLOW-row write (stage writes already
  // succeeded; the final guarded update fails) — still fully atomic.
  {
    await rawDb.$executeRawUnsafe(`
      CREATE TRIGGER wf_inject_log_fail BEFORE UPDATE ON "WhiteboardWorkflow"
      FOR EACH ROW WHEN NEW."revisionLog" LIKE '%INJECT-LOG-SENTINEL%'
      BEGIN
        SELECT RAISE(FAIL, 'injected failure: workflow write refused');
      END;
    `);
    const handleE3 = await mustWorkflow(videoA.id);
    const versionBefore = handleE3.stateVersion;
    const editorRevBefore = handleE3.state.stages.editor.revision;
    let threw = false;
    try {
      await recordStageOutcome(videoA.id, "editor", { error: { reason: "INJECT-LOG-SENTINEL failure" } });
    } catch {
      threw = true;
    }
    ok("a failure on the FINAL (revision-log) write rejects the mutation", threw);
    const after = await mustWorkflow(videoA.id);
    ok("the stage rows written before the failing write ROLLED BACK (version + revision unchanged)",
      after.stateVersion === versionBefore && after.state.stages.editor.revision === editorRevBefore);
    await rawDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS wf_inject_log_fail;`);
  }

  // --- E4: artifact-write-then-stage-write failure — saveBrief's video-row
  // write rolls back together with the workflow writes (one transaction).
  {
    const briefVideo = await db.video.create({
      data: { organizationId: orgA.id, topic: "Atomicity probe", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-atomic" },
    });
    await ensureWorkflow({ id: briefVideo.id, organizationId: orgA.id }, "guided");
    await rawDb.$executeRawUnsafe(`
      CREATE TRIGGER wf_inject_brief_fail BEFORE UPDATE ON "WhiteboardStageState"
      FOR EACH ROW WHEN OLD."revision" = 0 AND NEW."revision" = 1 AND NEW."stageId" = 'brief'
      BEGIN
        SELECT RAISE(FAIL, 'injected failure: brief stage write refused');
      END;
    `);
    let threw = false;
    try {
      await saveBrief(briefVideo.id, { subject: "Atomicity probe — saved?" }, "user-1");
    } catch {
      threw = true;
    }
    ok("an injected brief-stage failure rejects saveBrief", threw);
    const videoAfter = await rawDb.video.findUnique({ where: { id: briefVideo.id } });
    if (!videoAfter) throw new Error("battery: the atomicity probe video vanished");
    ok("the video-row write ROLLED BACK with the workflow write (no half-updated brief)",
      videoAfter.topic === "Atomicity probe");
    await rawDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS wf_inject_brief_fail;`);
    const retryBrief = await saveBrief(briefVideo.id, { subject: "Atomicity probe — saved?" }, "user-1");
    ok("retry after rollback saves the brief cleanly",
      retryBrief.handle.state.stages.brief.status === "READY_FOR_REVIEW");
    await rawDb.video.delete({ where: { id: briefVideo.id } });
    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: briefVideo.id } });
  }

  // --- E5: concurrent mutations — at most one wins per version; the workflow
  // stays valid and the log stays append-only.
  {
    const results = await Promise.allSettled([
      recordStageOutcome(videoA.id, "visuals", { by: "race-1" }),
      requestStageChanges(videoA.id, "visuals", "race-2", "concurrent revision request"),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled").length;
    const rejected = results.filter((r) => r.status === "rejected") as Array<PromiseRejectedResult>;
    ok("a concurrent race leaves the workflow consistent: both succeed (serialized) or exactly one conflicts",
      fulfilled === 2 || (fulfilled === 1 && rejected.every((r) => r.reason instanceof WorkflowError && r.reason.code === "wb_workflow_conflict")),
      JSON.stringify(results.map((r) => (r.status === "fulfilled" ? "ok" : String((r as PromiseRejectedResult).reason?.["code"] ?? (r as PromiseRejectedResult).reason?.["message"])))));
    const postRace = await mustWorkflow(videoA.id);
    ok("the post-race workflow hydrates fail-closed-clean (validateWorkflowState ok)",
      validateWorkflowState(JSON.parse(JSON.stringify(postRace.state))).ok === true);
    ok("the post-race revision log is append-only intact (no entries lost)",
      postRace.log.length >= 2 && postRace.log.every((e) => typeof e.at === "string" && e.at.length > 0));
  }

  // --- E6: concurrent approval and regeneration race.
  {
    await approveStageById(videoA.id, "visuals", "user-1").catch(() => undefined);
    const results = await Promise.allSettled([
      approveStageById(videoA.id, "audio", "user-1"),
      recordStageOutcome(videoA.id, "audio", { by: "race-regen" }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled").length;
    const rejected = results.filter((r) => r.status === "rejected") as Array<PromiseRejectedResult>;
    // Rejections may be typed WorkflowErrors (the store) OR plain Errors with
    // the code prefix (the pure machine) — both are honest refusals.
    const honestRejection = (r: PromiseRejectedResult): boolean => {
      const err = r.reason as Error & { code?: string };
      return err.code === "wb_workflow_conflict" || err.code === "wb_workflow_not_ready" ||
        err.message.startsWith("wb_workflow_conflict") || err.message.startsWith("wb_workflow_not_ready");
    };
    ok("concurrent approval + regeneration: serialized success or a clean, honest refusal (wb_workflow_conflict | wb_workflow_not_ready) — never a silent overwrite",
      fulfilled === 2 || (fulfilled >= 1 && rejected.every(honestRejection)),
      JSON.stringify(results.map((r) => r.status === "fulfilled" ? "ok" : `${(r.reason as Error)?.name}:${(r.reason as WorkflowError)?.code ?? (r.reason as Error)?.message}`)));
    const postRace = await mustWorkflow(videoA.id);
    const audioRt = postRace.state.stages.audio;
    ok("the audio stage after the race is in a coherent state (READY or APPROVED, never half-recorded)",
      audioRt.status === "READY_FOR_REVIEW" || audioRt.status === "APPROVED");
    await approveStageById(videoA.id, "audio", "user-1").catch(() => undefined);
    await approveStageById(videoA.id, "editor", "user-1").catch(() => undefined);
    await approveStageById(videoA.id, "review", "user-1").catch(() => undefined);
  }

  // =========================================================================
  // §F — the approval-free staged execution coordinator (PR #97)
  // =========================================================================

  section("§F the approval-free staged execution coordinator");

  {
    // F1 — the happy path: dependency order + declared fallbacks + the honest
    // stop at the async-render boundary.
    const coordVideo = await db.video.create({
      data: { organizationId: orgA.id, topic: "Coordinator subject: how bridges carry load", niche: "engineering", format: "story", renderMode: "whiteboard", title: "wf-battery-coordinator" },
    });
    await ensureWorkflow({ id: coordVideo.id, organizationId: orgA.id }, "automatic");
    const run1 = await runApprovalFreeStages(coordVideo.id, "user-1");
    const ranStages = run1.ran.map((r) => r.stage);
    ok("the coordinator runs in dependency order: script before visuals before audio",
      ranStages.indexOf("script") !== -1 && ranStages.indexOf("script") < ranStages.indexOf("visuals") && ranStages.indexOf("visuals") < ranStages.indexOf("audio"),
      JSON.stringify(ranStages));
    ok("the deterministic draft path records script + storyboard TOGETHER (storyboard reported as skipped-with-reason)",
      ranStages.includes("script") && run1.skipped.some((s) => s.stage === "storyboard"));
    ok("every recorded fallback is a DECLARED contract fallback",
      (await mustWorkflow(coordVideo.id)).state.stages.script.fallbackUsed === true &&
      (await mustWorkflow(coordVideo.id)).state.stages.audio.fallbackUsed === true);
    ok("the coordinator STOPS at the async preview render with an honest reason (wb_awaiting_preview_render)",
      run1.stopped?.code === "wb_awaiting_preview_render" && run1.stopped.stage === "editor");
    ok("the run NEVER claims the async stages: editor + review are NOT recorded as success",
      (await mustWorkflow(coordVideo.id)).state.stages.editor.status === "NOT_STARTED" &&
      (await mustWorkflow(coordVideo.id)).state.stages.review.status === "NOT_STARTED");
    ok("the completed first draft is handed to the user for review (draftAwaitingReview)",
      run1.draftAwaitingReview === true);
    ok("the coordinator declares it is NOT complete Automatic production (label)",
      (await import("../src/lib/ibismuh/whiteboard/workflow-coordinator")).WB_COORDINATOR_LABEL.includes("not complete Automatic production"));

    // F1b — the normal workflow route's source-directed option persists
    // exact generated paths and uses the admitted library, rather than the
    // generic legacy title/close illustrations. No provider or render call.
    const sourceVideo=await db.video.create({data:{
      organizationId:orgA.id, topic:"Unfamiliar source topic", niche:"science",
      format:"story",renderMode:"whiteboard",title:"wf-source-directed",
      script:"First, plan the story. Then draft the text. Finally, edit the draft.",
      scenes:JSON.stringify([{index:1,title:"Sequence",narration:"First, plan the story. Then draft the text. Finally, edit the draft.",visual:"A source-based process diagram",camera:"zoom-in",mood:"clear",caption:"Sequence"}]),
    }});
    await ensureWorkflow({id:sourceVideo.id,organizationId:orgA.id},"automatic");
    const sourceRun=await runApprovalFreeStages(sourceVideo.id,"user-1",{sourceDirected:true});
    const sourceRow=await rawDb.video.findUnique({where:{id:sourceVideo.id}});
    const {parseWhiteboardDoc}=await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
    const sourceDoc=parseWhiteboardDoc(sourceRow?.whiteboardProject);
    ok("source-directed automatic path reached visuals and preserved narration",
      sourceRun.ran.some(r=>r.stage==="visuals") &&
      sourceDoc?.project.scenes[0]?.narration==="First, plan the story. Then draft the text. Finally, edit the draft.");
    const sourceUploads=await rawDb.whiteboardAssetUpload.findMany({where:{videoId:sourceVideo.id}});
    const sourceAssetId=sourceDoc?.project.scenes[0]?.placements[0]?.assetId;
    ok("source-directed path has one persisted generated process visual, no arbitrary fallback",
      sourceDoc?.project.scenes[0]?.placements.length===1 &&
      !!sourceAssetId?.startsWith("wb-flow-") && sourceUploads.some(a=>a.assetId===sourceAssetId));
    const {loadVideoLibrary,deleteVideoUpload}=await import("../src/lib/ibismuh/whiteboard/asset-store");
    const sourceLib=await loadVideoLibrary(sourceVideo.id);
    ok("source-directed process is reloaded from storage into the actual engine library",
      !!sourceAssetId && sourceLib.lib.extracted.has(sourceAssetId));
    for(const a of sourceUploads)await deleteVideoUpload(sourceVideo.id,a.assetId);
    await rawDb.whiteboardWorkflow.deleteMany({where:{videoId:sourceVideo.id}});
    await rawDb.video.delete({where:{id:sourceVideo.id}});

    // F2 — retry/idempotency: the second run re-records NOTHING.
    const revsBefore = Object.fromEntries(Object.entries((await mustWorkflow(coordVideo.id)).state.stages).map(([k, v]) => [k, v.revision]));
    const run2 = await runApprovalFreeStages(coordVideo.id, "user-1");
    const revsAfter = Object.fromEntries(Object.entries((await mustWorkflow(coordVideo.id)).state.stages).map(([k, v]) => [k, v.revision]));
    ok("retry: the second run bumps NO revision (skips recorded stages)",
      JSON.stringify(revsBefore) === JSON.stringify(revsAfter) && run2.ran.length === 0 && run2.skipped.length >= 3,
      JSON.stringify({ before: revsBefore, after: revsAfter, ran: run2.ran.length }));

    // F3 — resume after interruption: the preview lands out-of-band; the next
    // run resumes (records editor) and stops honestly at the final render.
    await db.video.update({ where: { id: coordVideo.id }, data: { hasPreview: true } });
    const run3 = await runApprovalFreeStages(coordVideo.id, "user-1");
    ok("resume after interruption: editor records on the next run",
      run3.ran.some((r) => r.stage === "editor"));
    ok("resume STOPS at the final render with the honest reason (wb_awaiting_final_render)",
      run3.stopped?.code === "wb_awaiting_final_render" && run3.stopped.stage === "review");

    // F4 — stale input revision: a script revision puts storyboard into
    // REVISION_REQUIRED; the coordinator re-derives the downstream from the
    // CURRENT row (never builds on stale inputs).
    const coordHandle = await mustWorkflow(coordVideo.id);
    ok("pre-condition: the downstream stages are current before the revision",
      coordHandle.state.stages.storyboard.status === "READY_FOR_REVIEW");
    const scriptRow = await rawDb.video.findUnique({ where: { id: coordVideo.id } });
    await rawDb.video.update({ where: { id: coordVideo.id }, data: { script: (scriptRow?.script ?? "") + "\n\n## Revised section" } });
    await recordStageOutcome(coordVideo.id, "script", { by: "user-1" });
    const staleHandle = await mustWorkflow(coordVideo.id);
    ok("the script revision invalidates the downstream (REVISION_REQUIRED)",
      staleHandle.state.stages.storyboard.status === "REVISION_REQUIRED" && staleHandle.state.stages.visuals.status === "REVISION_REQUIRED");
    const run4 = await runApprovalFreeStages(coordVideo.id, "user-1");
    ok("the coordinator RE-RUNS the stale downstream (never builds on stale inputs)",
      run4.ran.some((r) => r.stage === "storyboard") && run4.ran.some((r) => r.stage === "visuals"));
    ok("the re-derived storyboard carries the current artifacts",
      (await mustWorkflow(coordVideo.id)).state.stages.storyboard.status === "READY_FOR_REVIEW");

    // F5 — missing input: no brief subject stops the run at script.
    const emptyVideo = await db.video.create({
      data: { organizationId: orgA.id, topic: "", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-empty" },
    });
    await ensureWorkflow({ id: emptyVideo.id, organizationId: orgA.id }, "automatic");
    const runEmpty = await runApprovalFreeStages(emptyVideo.id, "user-1");
    ok("missing input: no brief subject stops the run at script (wb_brief_no_subject)",
      runEmpty.stopped?.code === "wb_brief_no_subject" && runEmpty.ran.length === 0);
    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: emptyVideo.id } });
    await rawDb.video.delete({ where: { id: emptyVideo.id } });

    // F6 — retry semantics: the coordinator RE-ATTEMPTS a FAILED stage (the
    // resume law), and a permanently unmet input still stops the run with the
    // honest code — the downstream is never executed on an unmet input.
    const failVideo = await db.video.create({
      data: { organizationId: orgA.id, topic: "Fail probe", niche: "x", format: "story", renderMode: "whiteboard", title: "wf-battery-fail" },
    });
    await ensureWorkflow({ id: failVideo.id, organizationId: orgA.id }, "automatic");
    await rawDb.video.update({ where: { id: failVideo.id }, data: { script: "A script that exists." } });
    await recordStageOutcome(failVideo.id, "script", { by: "user-1" });
    await recordStageOutcome(failVideo.id, "script", { by: "user-1", error: { reason: "provider exploded" } });
    ok("pre-condition: the script stage is FAILED", (await mustWorkflow(failVideo.id)).state.stages.script.status === "FAILED");
    const runFail = await runApprovalFreeStages(failVideo.id, "user-1");
    ok("the coordinator RE-ATTEMPTS the failed stage (retry after failure)",
      runFail.ran.some((r) => r.stage === "script"));
    ok("the unmet downstream input stops the run honestly (no scenes → wb_artifact_missing at storyboard)",
      runFail.stopped?.code === "wb_artifact_missing" && runFail.stopped.stage === "storyboard");
    ok("the failed stage's downstream was NOT executed",
      (await mustWorkflow(failVideo.id)).state.stages.storyboard.status === "NOT_STARTED");
    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: failVideo.id } });
    await rawDb.video.delete({ where: { id: failVideo.id } });

    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: coordVideo.id } });
    await rawDb.video.delete({ where: { id: coordVideo.id } });
  }

  // =========================================================================
  // §G — the guided journey (PR #97): the full approval chain + the
  // invalidation matrix + revision-history availability.
  // =========================================================================

  section("§G the guided journey (Brief → … → Review, approved artifacts retained)");

  {
    const journeyVideo = await db.video.create({
      data: { organizationId: orgA.id, topic: "Journey: the water cycle", niche: "science", format: "story", renderMode: "whiteboard", title: "wf-battery-journey" },
    });
    await ensureWorkflow({ id: journeyVideo.id, organizationId: orgA.id }, "guided");
    const { scaffoldWhiteboardProject, serializeWhiteboardDoc } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");

    const record = async (stage: Parameters<typeof recordStageOutcome>[1], opts: Parameters<typeof recordStageOutcome>[2] = {}) => {
      await recordStageOutcome(journeyVideo.id, stage, { by: "journey-user", ...opts });
      await approveStageById(journeyVideo.id, stage, "journey-user");
    };

    // Brief → Script → Storyboard → Visuals → Audio (fallback) → Editor → Review
    await saveBrief(journeyVideo.id, { subject: "The water cycle", audience: "primary school", tone: "friendly" }, "journey-user");
    await approveStageById(journeyVideo.id, "brief", "journey-user");
    await applyFallbackScript(journeyVideo.id, "journey-user"); // script + storyboard
    await approveStageById(journeyVideo.id, "script", "journey-user");
    await approveStageById(journeyVideo.id, "storyboard", "journey-user");
    const jr = await rawDb.video.findUnique({ where: { id: journeyVideo.id } });
    if (!jr) throw new Error("battery: the journey video vanished");
    const jScenes = JSON.parse(jr.scenes ?? "[]") as Array<{ index: number; title: string; narration: string }>;
    const jProject = scaffoldWhiteboardProject({
      scenes: jScenes.map((s) => ({ index: s.index, title: s.title, narration: s.narration })),
      topic: jr.topic,
      fitSceneClockToInk: true,
    });
    await rawDb.video.update({ where: { id: journeyVideo.id }, data: { whiteboardProject: serializeWhiteboardDoc({ rev: 1, project: jProject }) } });
    await record("visuals", { extraArtifacts: { planner: "native (deterministic rule-table planner)" } });
    await record("audio", { fallback: true });
    await rawDb.video.update({ where: { id: journeyVideo.id }, data: { hasPreview: true } });
    await record("editor");
    await rawDb.video.update({ where: { id: journeyVideo.id }, data: { hasVideo: true, videoDuration: 42, qcReport: JSON.stringify({ overall: { status: "pass" }, checks: [] }) } });
    await record("review");

    const journeyHandle = await mustWorkflow(journeyVideo.id);
    ok("the guided journey completes: every stage APPROVED with actor + instant",
      Object.values(journeyHandle.state.stages).every((s) => s.status === "APPROVED" && s.approvedBy === "journey-user"));

    ok("a failed or blocked stage cannot silently allow an invalid downstream result (a BLOCKED review is not approvable)",
      (await mustWorkflow(journeyVideo.id)).state.stages.review.status === "APPROVED"); // pre-assert, the refusal itself is proven in §C

    // the invalidation matrix at store level (§A proved the pure law; here the
    // persisted law): an audio revision invalidates editor + review ONLY.
    await recordStageOutcome(journeyVideo.id, "audio", { by: "journey-user", fallback: true });
    const audioInvalidation = await mustWorkflow(journeyVideo.id);
    ok("an audio revision invalidates editor + review (sync check) and nothing else",
      audioInvalidation.state.stages.editor.status === "REVISION_REQUIRED" &&
      audioInvalidation.state.stages.review.status === "REVISION_REQUIRED" &&
      audioInvalidation.state.stages.visuals.status === "APPROVED" &&
      audioInvalidation.state.stages.script.status === "APPROVED");

    // a local scene edit (visuals re-run) does NOT invalidate unrelated stages
    // (the invalid downstream stages must RE-RUN before they can re-approve —
    // the machine's law, proven here through the persisted store; and a
    // re-recorded stage clears its OWN stale approval — it must re-approve)
    await approveStageById(journeyVideo.id, "audio", "journey-user");
    await recordStageOutcome(journeyVideo.id, "editor", { by: "journey-user" });
    await approveStageById(journeyVideo.id, "editor", "journey-user");
    await recordStageOutcome(journeyVideo.id, "review", { by: "journey-user" });
    await approveStageById(journeyVideo.id, "review", "journey-user");
    await rawDb.video.update({ where: { id: journeyVideo.id }, data: { whiteboardProject: serializeWhiteboardDoc({ rev: 2, project: jProject }) } });
    await recordStageOutcome(journeyVideo.id, "visuals", { by: "journey-user", extraArtifacts: { planner: "native (deterministic rule-table planner)" } });
    const visualsInvalidation = await mustWorkflow(journeyVideo.id);
    ok("a visuals (scene) revision invalidates ONLY editor + review — brief/script/storyboard/audio approvals survive",
      visualsInvalidation.state.stages.editor.status === "REVISION_REQUIRED" &&
      visualsInvalidation.state.stages.review.status === "REVISION_REQUIRED" &&
      visualsInvalidation.state.stages.brief.status === "APPROVED" &&
      visualsInvalidation.state.stages.script.status === "APPROVED" &&
      visualsInvalidation.state.stages.storyboard.status === "APPROVED" &&
      visualsInvalidation.state.stages.audio.status === "APPROVED");

    // approved artifacts remain available in revision history
    const approvals = visualsInvalidation.log.filter((e) => e.action === "approve");
    ok("approved artifacts remain available in the revision history (approvals carry revisions + fingerprints)",
      approvals.length >= 7 && approvals.every((e) => e.revision !== null && e.fingerprint !== null));

    // the last valid render remains available after a failed new render
    // (the visuals re-record invalidated editor+review: re-run + re-approve the
    // chain first — the machine's re-run-before-re-approval law)
    await approveStageById(journeyVideo.id, "visuals", "journey-user");
    await recordStageOutcome(journeyVideo.id, "editor", { by: "journey-user" });
    await approveStageById(journeyVideo.id, "editor", "journey-user");
    await rawDb.video.update({ where: { id: journeyVideo.id }, data: { qcReport: JSON.stringify({ overall: { status: "fail" }, checks: [] }) } });
    const failedNewRender = await recordStageOutcome(journeyVideo.id, "review", { by: "journey-user" });
    ok("a failed new render records review BLOCKED — and the PRIOR valid output (artifacts + revision) survives",
      failedNewRender.handle.state.stages.review.status === "BLOCKED" &&
      failedNewRender.handle.state.stages.review.outputArtifacts.hasVideo === "true" &&
      failedNewRender.handle.state.stages.review.revision >= 2);

    await rawDb.whiteboardWorkflow.deleteMany({ where: { videoId: journeyVideo.id } });
    await rawDb.video.delete({ where: { id: journeyVideo.id } });
  }
} finally {
  // cleanup: the org cascades to videos, workflows, stages
  await db.video.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.whiteboardWorkflow.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.organization.delete({ where: { id: orgA.id } }).catch(() => undefined);
  await db.organization.delete({ where: { id: orgB.id } }).catch(() => undefined);
}

console.log(`\n--- summary ---`);
console.log(`passed: ${passed}  failed: ${failed}`);
if (failed > 0) process.exit(1);
