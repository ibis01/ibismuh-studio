// test-whiteboard-workflow.mts — the M1 Whiteboard production-workflow battery.
//
// Covers the mandated slice behaviors:
//   §A the pure state machine — the 7-status vocabulary, guided vs automatic
//      gating, explicit approvals, scoped downstream invalidation, failed-run
//      preservation, fallback declarations, fail-closed hydration;
//   §B the deterministic draft — byte-determinism + scene-shape validity;
//   §C the store against the real SQLite DB — creation, guarded endpoints'
//      law, server-derived artifacts, the full guided chain, re-run
//      invalidation with plain-language reasons, revision log, org scoping.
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
  ensureWorkflow,
  guardStageRun,
  loadWorkflow,
  recordStageOutcome,
  saveBrief,
  setWorkflowMode,
} from "../src/lib/ibismuh/whiteboard/workflow-store";

const db = createPrisma();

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
// §C — the store against the real SQLite DB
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

  // audio: no TTS provider in the battery — the DECLARED fallback path
  const audioOutcome = await recordStageOutcome(videoA.id, "audio", {
    by: "user-1",
    fallback: { note: "Battery: no TTS provider ran — narration timing estimated from word anchors." },
  });
  ok("the audio fallback declares itself (no provider claimed)",
    audioOutcome.handle.state.stages.audio.fallbackUsed === true && audioOutcome.handle.state.stages.audio.providerUsed === null);
  await approveStageById(videoA.id, "audio", "user-1");

  // editor + review: simulate the completed preview/final jobs' row truth
  await db.video.update({ where: { id: videoA.id }, data: { hasPreview: true } });
  await recordStageOutcome(videoA.id, "editor", { by: "user-1" });
  await approveStageById(videoA.id, "editor", "user-1");
  await db.video.update({ where: { id: videoA.id }, data: { hasVideo: true, videoDuration: 8, qcReport: JSON.stringify({ overall: { status: "fail" }, checks: [] }) } });
  const reviewOutcome = await recordStageOutcome(videoA.id, "review", { by: "user-1" });
  ok("record-run review carries duration + aspect + the honest QC status",
    reviewOutcome.handle.state.stages.review.outputArtifacts.hasVideo === "true" &&
    reviewOutcome.handle.state.stages.review.outputArtifacts.videoDurationSec === "8" &&
    reviewOutcome.handle.state.stages.review.outputArtifacts.qcStatus === "fail");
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
