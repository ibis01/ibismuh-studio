// workflow-store.ts — persistence + route integration for the Whiteboard
// production-workflow state machine (M1 slice).
//
// Layering: workflow.ts owns the PURE law; this module owns the rows. It
// reads the server-side truth (the Video row, the whiteboard doc, the scene
// list) to derive every stage artifact — the client never supplies artifact
// values, only the action. All reads/writes carry organizationId (defense in
// depth on top of the tenant extension), and every mutation lands in the
// workflow's append-only revision log.
//
// THE OPTIONALITY LAW: a video WITHOUT a workflow row behaves exactly as
// before — guards report workflowActive:false and the existing endpoints are
// untouched in behavior. The workflow is additive state, not a new gate on
// the legacy flows.

import { db } from "@/lib/ibismuh/tenant-db";
import { parseScenes } from "@/lib/ibismuh/story";
import { parseWhiteboardDoc,serializeWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import {validateWhiteboardProject} from "./storyboard";
import {sha256Hex} from "../canonical";
import {reviewedWhiteboardPlan,reviewedWhiteboardBinding} from "./reviewed-topic-plan";
import {compileReviewedIllustrationProposal, generateReviewedIllustrationPreview,type ReviewedIllustrationProposal} from "./reviewed-illustration-director";
import {extendReviewedAudioSlots} from "./audio-slot-clock";
import type {AssetGeometry} from "./timing";
import {currentCtx} from "../tenant";
import {gateTierRenderQuota} from "../tier-limits";
import {
  WB_WORKFLOW_SCHEMA_VERSION,
  WB_WORKFLOW_STAGES,
  approveStage,
  canRunStage,
  computeDependencyFingerprint,
  deriveOverview,
  initialWorkflowState,
  isWbMode,
  isWbStage,
  recordRun,
  requestChanges,
  setMode,
  validateStageArtifacts,
  validateStageRuntime,
  validateWorkflowState,
  wbFallbackContract,
  wbStageLabel,
  type WbOverview,
  type WbProductionMode,
  type WbRevisionLogEntry,
  type WbRunOutcome,
  type WbStageRuntime,
  type WbWorkflowStage,
  type WbWorkflowState,
} from "./workflow";
import { buildFallbackNarrative } from "./workflow-fallback";

/** Prisma transaction client (the tenant extension applies inside it too). */
type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** A dispatch-time binding of an async job to a stage + the revision it started from. */
export interface WbJobBinding {
  stage: WbWorkflowStage;
  /** The stage revision at dispatch — a completion for any other revision is STALE. */
  revision: number;
  boundAt: string;
}

// ---------- errors ----------

export class WorkflowError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
    this.name = "WorkflowError";
  }
}

// ---------- row shapes (structural — the generated client types them) ----------

interface StageRowShape {
  stageId: string;
  status: string;
  revision: number;
  inputArtifacts: unknown;
  outputArtifacts: unknown;
  providerUsed: string | null;
  fallbackUsed: boolean;
  fallbackNote: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  errorReason: string | null;
  blockedReason: string | null;
  revisionReason: string | null;
  dependencyFingerprint: string | null;
}

interface WorkflowRowShape {
  id: string;
  organizationId: string;
  videoId: string;
  mode: string;
  schemaVersion: number;
  revisionLog: unknown;
  stateVersion: number;
  jobBindings: unknown;
}

export interface WorkflowHandle {
  workflowId: string;
  videoId: string;
  organizationId: string;
  state: WbWorkflowState;
  log: WbRevisionLogEntry[];
  /** Optimistic-concurrency version — verified + bumped on every mutation. */
  stateVersion: number;
  /** Async stage-job bindings keyed by jobId (dispatch-time dispatch law). */
  jobBindings: Record<string, WbJobBinding>;
}

/** Defense-in-depth: the workflow row and the video row must share the org. */
function assertSameOrg(a: string, b: string, what: string): void {
  if (a !== b) {
    throw new WorkflowError("wb_workflow_forbidden", `The ${what} belongs to a different organization — the workflow was not touched.`, 403);
  }
}

function parseBindings(raw: unknown): Record<string, WbJobBinding> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, WbJobBinding> = {};
  for (const [jobId, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "object" || v === null) continue;
    const r = v as Record<string, unknown>;
    if (!isWbStage(r.stage) || typeof r.revision !== "number") continue;
    out[jobId] = { stage: r.stage, revision: r.revision, boundAt: typeof r.boundAt === "string" ? r.boundAt : "" };
  }
  return out;
}

function nowIso(): string {
  return new Date().toISOString();
}

function toRuntime(row: StageRowShape): WbStageRuntime {
  const parsed = validateStageRuntime(row.stageId as WbWorkflowStage, {
    status: row.status,
    revision: row.revision,
    inputArtifacts: row.inputArtifacts,
    outputArtifacts: row.outputArtifacts,
    providerUsed: row.providerUsed,
    fallbackUsed: row.fallbackUsed,
    fallbackNote: row.fallbackNote,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    errorReason: row.errorReason,
    blockedReason: row.blockedReason,
    revisionReason: row.revisionReason,
    dependencyFingerprint: row.dependencyFingerprint,
  });
  if (!parsed.ok) {
    throw new WorkflowError(
      "wb_workflow_row_corrupt",
      `stage row "${row.stageId}" failed validation: ${parsed.message}`,
      500
    );
  }
  return parsed.value;
}

function parseLog(raw: unknown): WbRevisionLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WbRevisionLogEntry[] = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) continue;
    const r = e as Record<string, unknown>;
    if (typeof r.at !== "string" || typeof r.action !== "string") continue;
    out.push({
      at: r.at,
      stage: (isWbStage(r.stage) ? r.stage : "workflow") as WbRevisionLogEntry["stage"],
      action: r.action as WbRevisionLogEntry["action"],
      revision: typeof r.revision === "number" ? r.revision : null,
      by: typeof r.by === "string" ? r.by : null,
      note: typeof r.note === "string" ? r.note : null,
      fingerprint: typeof r.fingerprint === "string" ? r.fingerprint : null,
    });
  }
  return out;
}

// ---------- load / create ----------

export async function ensureWorkflow(
  video: { id: string; organizationId: string },
  mode?: WbProductionMode
): Promise<WorkflowHandle> {
  const existing = await loadWorkflow(video.id);
  if (existing) return existing;
  const initialMode: WbProductionMode = isWbMode(mode) ? mode : "guided";
  const state = initialWorkflowState(initialMode);
  const at = nowIso();
  const log: WbRevisionLogEntry[] = [
    { at, stage: "workflow", action: "init", revision: null, by: null, note: `workflow initialised (${initialMode})`, fingerprint: null },
  ];
  const stagesCreate = WB_WORKFLOW_STAGES.map((stage) => ({
    stageId: stage,
    organizationId: video.organizationId,
    status: state.stages[stage].status,
    revision: 0,
    inputArtifacts: {},
    outputArtifacts: {},
    fallbackUsed: false,
  }));
  try {
    const created = await db.whiteboardWorkflow.create({
      data: {
        organizationId: video.organizationId,
        videoId: video.id,
        mode: initialMode,
        schemaVersion: WB_WORKFLOW_SCHEMA_VERSION,
        revisionLog: log,
        stages: { create: stagesCreate },
      },
      include: { stages: true },
    });
    return {
      workflowId: created.id,
      videoId: created.videoId,
      organizationId: created.organizationId,
      state,
      log,
      stateVersion: created.stateVersion,
      jobBindings: {},
    };
  } catch (e) {
    // Two concurrent inits lose the race to the videoId unique constraint —
    // the loser reloads the winner's row (init stays idempotent).
    const code = (e as { code?: string }).code;
    if (code === "P2002") {
      const winner = await loadWorkflow(video.id);
      if (winner) return winner;
    }
    throw e;
  }
}

export async function loadWorkflow(videoId: string): Promise<WorkflowHandle | null> {
  const row = (await db.whiteboardWorkflow.findUnique({
    where: { videoId },
    include: { stages: { orderBy: { stageId: "asc" } } },
  })) as (WorkflowRowShape & { stages: StageRowShape[] }) | null;
  if (!row) return null;
  const runtime: Partial<Record<WbWorkflowStage, WbStageRuntime>> = {};
  for (const s of row.stages) {
    if (!isWbStage(s.stageId)) {
      throw new WorkflowError("wb_workflow_row_corrupt", `unknown stageId "${s.stageId}" on workflow ${row.id}`, 500);
    }
    runtime[s.stageId] = toRuntime(s);
  }
  const parsed = validateWorkflowState({ mode: row.mode, stages: runtime });
  if (!parsed.ok) {
    throw new WorkflowError("wb_workflow_row_corrupt", `workflow ${row.id}: ${parsed.message}`, 500);
  }
  return {
    workflowId: row.id,
    videoId: row.videoId,
    organizationId: row.organizationId,
    state: parsed.value,
    log: parseLog(row.revisionLog),
    stateVersion: row.stateVersion,
    jobBindings: parseBindings(row.jobBindings),
  };
}

/**
 * The stable conflict error — a concurrent mutation won the optimistic-
 * concurrency race. NOTHING is half-written (the transaction rolled back);
 * the caller re-loads and retries. Both writes' histories survive.
 */
function workflowConflict(): WorkflowError {
  return new WorkflowError(
    "wb_workflow_conflict",
    "The project changed while you were working — reload the workflow and try again. Your change was not applied and nothing was half-written.",
    409
  );
}

/**
 * The transactional persist core. Runs INSIDE the caller's transaction (or
 * opens one when no tx is passed): re-reads the authoritative version + log,
 * writes every stage row, then bumps the workflow row under the optimistic-
 * concurrency guard. A version mismatch throws wb_workflow_conflict and the
 * whole transaction rolls back — a request can never leave a partially
 * updated workflow behind. The append-only log is merged with the CURRENT
 * row log inside the transaction, so a concurrent writer's entries are never
 * discarded by this one.
 */
async function persistIn(
  handle: WorkflowHandle,
  result: { state: WbWorkflowState; log: WbRevisionLogEntry[] },
  tx: Tx
): Promise<void> {
  const current = await tx.whiteboardWorkflow.findUnique({
    where: { id: handle.workflowId },
    select: { stateVersion: true, revisionLog: true },
  });
  if (!current) throw new WorkflowError("wb_workflow_missing", "The workflow row vanished — reload.", 409);
  if (current.stateVersion !== handle.stateVersion) throw workflowConflict();

  const mergedLog = result.log.length > 0 ? [...parseLog(current.revisionLog), ...result.log] : handle.log;
  const nextVersion = current.stateVersion + 1;

  for (const stage of WB_WORKFLOW_STAGES) {
    const rt = result.state.stages[stage];
    await tx.whiteboardStageState.update({
      where: { workflowId_stageId: { workflowId: handle.workflowId, stageId: stage } },
      data: {
        organizationId: handle.organizationId,
        status: rt.status,
        revision: rt.revision,
        inputArtifacts: rt.inputArtifacts,
        outputArtifacts: rt.outputArtifacts,
        providerUsed: rt.providerUsed,
        fallbackUsed: rt.fallbackUsed,
        fallbackNote: rt.fallbackNote,
        approvedBy: rt.approvedBy,
        approvedAt: rt.approvedAt ? new Date(rt.approvedAt) : null,
        errorReason: rt.errorReason,
        blockedReason: rt.blockedReason,
        revisionReason: rt.revisionReason,
        dependencyFingerprint: rt.dependencyFingerprint,
      },
    });
  }

  // The commit point: the guarded update rides the version check itself —
  // a racing writer between our read and this update makes count 0, which
  // throws and rolls back every stage write above.
  const bumped = await tx.whiteboardWorkflow.updateMany({
    where: { id: handle.workflowId, organizationId: handle.organizationId, stateVersion: handle.stateVersion },
    data: {
      stateVersion: nextVersion,
      revisionLog: mergedLog,
      ...(result.state.mode !== handle.state.mode ? { mode: result.state.mode } : {}),
    },
  });
  if (bumped.count !== 1) throw workflowConflict();

  handle.log = mergedLog;
  handle.stateVersion = nextVersion;
}

async function persist(
  handle: WorkflowHandle,
  result: { state: WbWorkflowState; log: WbRevisionLogEntry[] }
): Promise<void> {
  await db.$transaction((tx) => persistIn(handle, result, tx));
  handle.state = result.state;
}

/** Read-only guided semantic visual proposal. This deliberately does not
 * record a visuals stage outcome or write Video.whiteboardProject/assets:
 * source/creator review and multipart measured narration/worker authority
 * have not been activated. Only the exact current reviewed draft is usable. */
export async function previewReviewedIllustration(videoId:string,proposal:unknown,scope:ReviewedIllustrationProposal["scope"],generate=false,expectedContext?:string,sessionIdentity?:string){
 const actor=currentCtx();
 if(!actor||!["owner","admin","editor"].includes(actor.role))throw new WorkflowError("wb_workflow_forbidden","Editor permission required.",403);
 const handle=await loadWorkflow(videoId);
 if(!handle||handle.organizationId!==actor.organizationId)throw new WorkflowError("wb_workflow_missing","Reviewed workflow not found.",404);
 if(handle.state.mode!=="guided")throw new WorkflowError("wb_illustration_guided_required","Switch to guided visual review first.",409);
 const guard=canRunStage("visuals",handle.state);
 if(!guard.ok)throw new WorkflowError(guard.code,guard.message,409);
 const artifacts=handle.state.stages.script.outputArtifacts;
 async function current(){
  const video=await db.video.findUnique({where:{id:videoId}});
  if(!video||video.organizationId!==actor?.organizationId||video.format!=="story"||video.renderMode!=="whiteboard"||video.authoredSlideDeckJson!=null||video.contentPolicy==="islamic-history")throw new WorkflowError("wb_illustration_unsupported","Current standard Whiteboard draft is required.",409);
  try{
   const {review}=reviewedWhiteboardPlan(JSON.parse(artifacts.reviewedReceipt),video.topic);
   const scenes=parseScenes(video.scenes);
   if(video.script!==review.script||scenes.some(s=>!s.id))throw Error("source changed");
   const heads=await Promise.all(scenes.map(s=>db.sceneRevision.findFirstOrThrow({where:{videoId,sceneId:s.id??""},orderBy:{version:"desc"},select:{sceneId:true,version:true}})));
   const binding=reviewedWhiteboardBinding(review,scenes,heads);
   if(binding.reviewedBindingHash!==artifacts.reviewedBindingHash||binding.reviewedSceneClaims!==artifacts.reviewedSceneClaims)throw Error("source revision changed");
   return {review,scenes,heads,storedBindingHash:binding.reviewedBindingHash,storedSceneClaims:binding.reviewedSceneClaims,scope};
  }catch{throw new WorkflowError("wb_reviewed_source_stale","Creator-reviewed source or scene revision is no longer current.",409);}
 }
 const inputs=await current();
 const previewContext=sha256Hex(JSON.stringify([actor.userId,actor.organizationId,sessionIdentity??null,videoId,handle.workflowId,handle.stateVersion,inputs.storedBindingHash,scope]));
 if(expectedContext!==undefined){
  if(expectedContext!==previewContext)throw new WorkflowError("wb_reviewed_source_stale","Illustration preview context changed.",409);
  return {previewContext,valid:true as const};
 }
 let preview:ReturnType<typeof compileReviewedIllustrationProposal>;
 try{preview=generate?await generateReviewedIllustrationPreview(inputs):compileReviewedIllustrationProposal(proposal,inputs);}
 catch(e){throw new WorkflowError("wb_illustration_unavailable",e instanceof Error?e.message:"Illustrated preview unavailable",422);}
 const latest=await loadWorkflow(videoId);
 if(!latest||latest.stateVersion!==handle.stateVersion)throw workflowConflict();
 await current(); // fail closed if source changed while CPU compiled the board
 return {...preview,previewContext};
}

// ---------- the guard (used by the existing stage endpoints) ----------

export type StageGuard =
  | { ok: true; workflowActive: boolean; mode: WbProductionMode | null }
  | { ok: false; status: number; code: string; message: string };

/**
 * Gate for the existing stage endpoints (script/storyboard/scaffold/
 * voiceover/render). Videos without a workflow run freely
 * (workflowActive:false); videos WITH a workflow are gated by the machine's
 * law — guided mode requires the declared upstream stages APPROVED.
 */
export async function guardStageRun(videoId: string, stage: string): Promise<StageGuard> {
  if (!isWbStage(stage)) {
    return { ok: false, status: 400, code: "wb_workflow_bad_stage", message: `unknown workflow stage "${stage}"` };
  }
  const handle = await loadWorkflow(videoId);
  if (!handle) return { ok: true, workflowActive: false, mode: null };
  const guard = canRunStage(stage, handle.state);
  if (!guard.ok) {
    return { ok: false, status: 409, code: guard.code, message: guard.message };
  }
  return { ok: true, workflowActive: true, mode: handle.state.mode };
}

// ---------- server-derived stage artifacts (the client never invents them) ----------

type VideoRowLike = {
  id: string;
  organizationId: string;
  format: string;
  renderMode: string | null;
  topic: string;
  tone: string | null;
  niche: string | null;
  length: string | null;
  script: string | null;
  scenes: string | null;
  whiteboardProject: string | null;
  hasVoiceover: boolean;
  hasPreview: boolean;
  hasVideo: boolean;
  audioDuration: number | null;
  videoDuration: number | null;
  aspectRatio: string | null;
  frameRate: number | null;
  qcReport: string | null;
  status: string;
};

function qcOverall(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const overall = parsed.overall as Record<string, unknown> | undefined;
    const status = (overall?.status ?? parsed.status) as unknown;
    return typeof status === "string" ? status : null;
  } catch {
    return null;
  }
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function deriveStageArtifacts(video: VideoRowLike, stage: WbWorkflowStage): Record<string, string> {
  switch (stage) {
    case "brief": {
      // Brief artifacts land through saveBrief — the video row alone carries
      // only the projected fields.
      if (!video.topic || !video.topic.trim()) return {};
      return {
        subject: video.topic.trim(),
        ...(video.tone ? { tone: video.tone } : {}),
        ...(video.niche ? { audience: video.niche } : {}),
      };
    }
    case "script": {
      if (!video.script || !video.script.trim()) return {};
      const paragraphs = video.script.split(/\n{2,}/).filter((p) => p.trim().length > 0);
      return {
        present: "true",
        words: String(countWords(video.script)),
        paragraphs: String(paragraphs.length),
      };
    }
    case "storyboard": {
      const scenes = parseScenes(video.scenes);
      if (scenes.length === 0) return {};
      const narrated = scenes.filter((s) => s.narration && s.narration.trim().length > 0).length;
      return { scenes: String(scenes.length), narrations: String(narrated) };
    }
    case "visuals": {
      const doc = parseWhiteboardDoc(video.whiteboardProject);
      if (!doc) return {};
      const placements = doc.project.scenes.reduce((n, s) => n + s.placements.length, 0);
      return {
        docRev: String(doc.rev),
        scenes: String(doc.project.scenes.length),
        placements: String(placements),
      };
    }
    case "audio": {
      if (video.hasVoiceover) {
        return {
          hasVoiceover: "true",
          ...(video.audioDuration != null ? { audioDurationSec: String(video.audioDuration) } : {}),
          source: "recorded",
        };
      }
      return {};
    }
    case "editor": {
      if (!video.hasPreview) return {};
      const doc = parseWhiteboardDoc(video.whiteboardProject);
      return {
        hasPreview: "true",
        ...(doc ? { docRev: String(doc.rev) } : {}),
      };
    }
    case "review": {
      if (!video.hasVideo) return {};
      return {
        hasVideo: "true",
        ...(video.videoDuration != null ? { videoDurationSec: String(video.videoDuration) } : {}),
        ...(video.aspectRatio ? { aspect: video.aspectRatio } : {}),
        ...(video.frameRate != null ? { fps: String(video.frameRate) } : {}),
        ...(qcOverall(video.qcReport) ? { qcStatus: qcOverall(video.qcReport) as string } : {}),
      };
    }
  }
}

// ---------- actions ----------

export interface StageOutcomeResult {
  handle: WorkflowHandle;
  overview: WbOverview;
  invalidations: Array<{ stage: WbWorkflowStage; reason: string }>;
}

async function runAndPersist(
  handle: WorkflowHandle,
  stage: WbWorkflowStage,
  outcome: WbRunOutcome,
  by: string | null
): Promise<StageOutcomeResult> {
  const at = nowIso();
  const result = recordRun(handle.state, stage, outcome, at, by);
  await persist(handle, result);
  return { handle, overview: deriveOverview(handle.state), invalidations: result.invalidations };
}

/**
 * Record a stage outcome from SERVER-SIDE truth. The artifacts are derived
 * from the video row itself — the body may only declare fallback/error
 * intent, and even then only within the stage's DECLARED contract:
 *
 *   - `fallback: true` records the stage's pinned fallback contract
 *     (WB_FALLBACK_CONTRACTS); an object form is validated against the exact
 *     contract note — arbitrary notes and client-supplied provider claims are
 *     rejected (wb_fallback_undeclared) or ignored (the contract wins).
 *   - the derived artifacts must satisfy validateStageArtifacts BEFORE the
 *     stage may become READY_FOR_REVIEW — a missing/invalid required artifact
 *     refuses with wb_artifact_missing / wb_artifact_invalid; a QC-failed
 *     final render records BLOCKED instead of success (never a fake READY).
 *   - recording the identical outcome twice is IDEMPOTENT (the job-completion
 *     hook and the client both record after a job lands — one wins, no double
 *     revision bump, no duplicate invalidation).
 *   - `extraArtifacts` is SERVER-caller-only (the scaffold seam, the
 *     coordinator, the completion hook). The API route never forwards client
 *     values into it.
 */
export async function recordStageOutcome(
  videoId: string,
  stage: string,
  opts: {
    by?: string | null;
    fallback?: boolean | { note?: string; providerUsed?: string | null } | null;
    error?: { reason: string; blocked?: boolean } | null;
    extraArtifacts?: Record<string, string> | null;
  } = {}
): Promise<StageOutcomeResult> {
  if (!isWbStage(stage)) {
    throw new WorkflowError("wb_workflow_bad_stage", `unknown workflow stage "${stage}"`);
  }
  const handle = await loadWorkflow(videoId);
  if (!handle) {
    throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video — initialise it first", 404);
  }
  const guard = canRunStage(stage, handle.state);
  if (!guard.ok) {
    throw new WorkflowError(guard.code, guard.message, 409);
  }
  const video = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
  if (!video) {
    throw new WorkflowError("wb_workflow_video_missing", "Video not found", 404);
  }
  assertSameOrg(video.organizationId, handle.organizationId, "video");

  if (opts.error) {
    return runAndPersist(handle, stage, { ok: false, errorReason: opts.error.reason, blockedReason: opts.error.blocked ? opts.error.reason : null }, opts.by ?? null);
  }

  const derived = deriveStageArtifacts(video, stage);
  const extra = opts.extraArtifacts ?? {};
  const merged = { ...derived, ...extra };

  if (opts.fallback) {
    // L5 — the DECLARED contracts: the caller picks the stage; the contract
    // pins the note + the provider claim. A supplied note must MATCH the
    // contract exactly; a supplied providerUsed is always ignored (the
    // contract wins) — a client can never mint provenance.
    const contract = wbFallbackContract(stage);
    if (!contract) {
      throw new WorkflowError("wb_fallback_undeclared", `"${wbStageLabel(stage)}" has no declared fallback — a fallback cannot be recorded for it.`, 400);
    }
    const note = typeof opts.fallback === "object" ? opts.fallback.note?.trim() : undefined;
    if (note !== undefined && note !== contract.note) {
      throw new WorkflowError("wb_fallback_undeclared", `The fallback note does not match the declared "${wbStageLabel(stage)}" fallback contract — the declared wording is the only one accepted.`, 400);
    }
    return runAndPersist(
      handle,
      stage,
      {
        ok: true,
        inputArtifacts: {},
        outputArtifacts: merged,
        providerUsed: contract.providerUsed,
        fallbackUsed: true,
        fallbackNote: contract.note,
      },
      opts.by ?? null
    );
  }

  // Idempotent double-record: the job-completion hook already recorded this
  // exact outcome (READY + identical derived artifacts) — the client's
  // record-run becomes a no-op instead of a phantom revision.
  const rt = handle.state.stages[stage];
  if (rt.status === "READY_FOR_REVIEW" && JSON.stringify(merged) === JSON.stringify(rt.outputArtifacts)) {
    return { handle, overview: deriveOverview(handle.state), invalidations: [] };
  }

  if (Object.keys(merged).length === 0) {
    throw new WorkflowError(
      "wb_workflow_nothing_to_record",
      `"${wbStageLabel(stage)}" has no server-side output to record yet — run the stage first.`,
      409
    );
  }

  // The completion law: no READY without the required, valid artifacts.
  const validation = validateStageArtifacts(stage, merged);
  if (!validation.ok) {
    if (validation.code === "wb_render_qc_failed") {
      // A QC-failed render is real work but NOT a validated render — record
      // it honestly as BLOCKED (the last valid render stays available, L4).
      return runAndPersist(handle, stage, { ok: false, blockedReason: validation.reason }, opts.by ?? null);
    }
    throw new WorkflowError(validation.code, validation.reason, 409);
  }

  return runAndPersist(
    handle,
    stage,
    {
      ok: true,
      inputArtifacts: {},
      outputArtifacts: merged,
      providerUsed: null,
      fallbackUsed: false,
    },
    opts.by ?? null
  );
}

export interface WbBriefFields {
  subject: string;
  audience?: string | null;
  objective?: string | null;
  difficulty?: string | null;
  durationMinutes?: number | null;
  language?: string | null;
  tone?: string | null;
  format?: string | null;
}

function validateBrief(brief: WbBriefFields): void {
  const subject = (brief.subject ?? "").trim();
  if (!subject) throw new WorkflowError("wb_brief_no_subject", "The brief needs a subject");
  if (subject.length > 300) throw new WorkflowError("wb_brief_subject_too_long", "The subject must be 300 characters or fewer");
  for (const [field, value] of Object.entries({ audience: brief.audience, objective: brief.objective, difficulty: brief.difficulty, language: brief.language, tone: brief.tone, format: brief.format })) {
    if (value != null && (typeof value !== "string" || value.length > 300)) {
      throw new WorkflowError("wb_brief_field_too_long", `Brief field "${field}" must be a string of 300 characters or fewer`);
    }
  }
  if (brief.durationMinutes != null && (!Number.isFinite(brief.durationMinutes) || brief.durationMinutes <= 0 || brief.durationMinutes > 120)) {
    throw new WorkflowError("wb_brief_duration_invalid", "Duration must be between 1 and 120 minutes");
  }
}

/** Save the brief: projects onto the Video row + records the brief stage.
 *  BOTH writes land in ONE transaction — a brief save can never leave the
 *  video row and the workflow row disagreeing. */
export async function saveBrief(
  videoId: string,
  brief: WbBriefFields,
  by: string | null
): Promise<StageOutcomeResult> {
  validateBrief(brief);
  const handle = await loadWorkflow(videoId);
  if (!handle) {
    throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video — initialise it first", 404);
  }
  const video = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
  if (!video) throw new WorkflowError("wb_workflow_video_missing", "Video not found", 404);
  assertSameOrg(video.organizationId, handle.organizationId, "video");

  const briefJson = JSON.stringify({
    subject: brief.subject.trim(),
    audience: brief.audience?.trim() || null,
    objective: brief.objective?.trim() || null,
    difficulty: brief.difficulty?.trim() || null,
    durationMinutes: brief.durationMinutes ?? null,
    language: brief.language?.trim() || null,
    tone: brief.tone?.trim() || null,
    format: brief.format?.trim() || null,
  });
  const briefHash = computeDependencyFingerprint("brief", { brief: briefJson });
  const at = nowIso();
  const result = recordRun(handle.state, "brief", {
    ok: true,
    inputArtifacts: {},
    outputArtifacts: { briefHash, briefJson },
    providerUsed: null,
    fallbackUsed: false,
  }, at, by);

  await db.$transaction(async (tx) => {
    await tx.video.update({
      where: { id: videoId },
      data: {
        topic: brief.subject.trim(),
        ...(brief.tone?.trim() ? { tone: brief.tone.trim() } : {}),
        ...(brief.audience?.trim() ? { niche: brief.audience.trim() } : {}),
        // Video.length is an enum-ish string ("short"|"medium"|"long") — the
        // brief's durationMinutes rides the briefJson artifact only, never the
        // row's preset vocabulary.
      },
    });
    await persistIn(handle, result, tx);
  });
  handle.state = result.state;
  return { handle, overview: deriveOverview(handle.state), invalidations: result.invalidations };
}

/**
 * The declared deterministic draft (L5): builds the script AND the scene
 * split with zero AI, writes them to the video row, and records BOTH the
 * script and the storyboard stages with honest fallback declarations. Never
 * overwrites an existing script.
 */
export async function applyFallbackScript(
  videoId: string,
  by: string | null
): Promise<StageOutcomeResult & { scriptPreview: string; sceneCount: number }> {
  const handle = await loadWorkflow(videoId);
  if (!handle) {
    throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video — initialise it first", 404);
  }
  const guard = canRunStage("script", handle.state);
  if (!guard.ok) throw new WorkflowError(guard.code, guard.message, 409);
  const video = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
  if (!video) throw new WorkflowError("wb_workflow_video_missing", "Video not found", 404);
  assertSameOrg(video.organizationId, handle.organizationId, "video");
  if (video.format !== "story") {
    throw new WorkflowError("wb_fallback_not_story", "Whiteboard workflow applies to scene-format (story) videos", 400);
  }
  if (video.script && video.script.trim()) {
    throw new WorkflowError("wb_script_exists", "A script already exists — the deterministic draft never overwrites work. Clear the script first.", 409);
  }
  const contract = wbFallbackContract("script");
  if (!contract) throw new WorkflowError("wb_fallback_undeclared", "The script stage has no declared fallback", 400);
  const storyboardContract = wbFallbackContract("storyboard");
  if (!storyboardContract) throw new WorkflowError("wb_fallback_undeclared", "The storyboard stage has no declared fallback", 400);

  const narrative = buildFallbackNarrative({ subject: video.topic ?? "", audience: video.niche, tone: video.tone });
  const at = nowIso();

  // ONE transaction: the video-row writes and BOTH stage outcomes commit
  // together or not at all — a crash can never leave a script on the video
  // row without its workflow record, or half of the two-stage record.
  const scriptResult = recordRun(handle.state, "script", {
    ok: true,
    outputArtifacts: {},
    providerUsed: contract.providerUsed,
    fallbackUsed: true,
    fallbackNote: contract.note,
  }, at, by);

  await db.$transaction(async (tx) => {
    await tx.video.update({
      where: { id: videoId },
      data: {
        script: narrative.script,
        scenes: JSON.stringify(narrative.scenes),
        ...(video.status === "draft" ? { status: "scripted" } : {}),
      },
    });
    const refreshed = (await tx.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
    if (!refreshed) throw new WorkflowError("wb_workflow_video_missing", "Video not found", 404);
    // The artifacts are derived INSIDE the transaction from the just-written
    // row — the recorded outcome always describes the row truth.
    scriptResult.state.stages.script.outputArtifacts = deriveStageArtifacts(refreshed, "script");
    const scriptFingerprint = computeDependencyFingerprint("script", {
      ...scriptResult.state.stages.script.outputArtifacts,
      revision: String(scriptResult.state.stages.script.revision),
    });
    scriptResult.state.stages.script.dependencyFingerprint = scriptFingerprint;
    for (const entry of scriptResult.log) {
      if (entry.stage === "script") entry.fingerprint = scriptFingerprint;
    }
    await persistIn(handle, scriptResult, tx);

    // The storyboard record builds on the SCRIPT record's resulting state
    // (recordRun clones — the chain is script → storyboard, never two runs
    // off the same base state).
    const storyboardResult = recordRun(scriptResult.state, "storyboard", {
      ok: true,
      outputArtifacts: deriveStageArtifacts(refreshed, "storyboard"),
      providerUsed: storyboardContract.providerUsed,
      fallbackUsed: true,
      fallbackNote: storyboardContract.note,
    }, at, by);
    await persistIn(handle, storyboardResult, tx);
    handle.state = storyboardResult.state;
  });

  return {
    handle,
    overview: deriveOverview(handle.state),
    invalidations: [],
    scriptPreview: narrative.script.slice(0, 280),
    sceneCount: narrative.scenes.length,
  };
}

/** Map the pure machine's plain Errors (code-prefixed) onto typed WorkflowErrors —
 *  the route's stable-error-code law: a client-facing refusal is never a 500. */
function machineError(e: unknown): WorkflowError {
  if (e instanceof WorkflowError) return e;
  const message = e instanceof Error ? e.message : String(e);
  const code = message.split(":")[0].trim().startsWith("wb_") ? message.split(":")[0].trim() : "wb_workflow_unexpected";
  return new WorkflowError(code, message.replace(/^[a-z_]+:\s*/i, ""), code === "wb_workflow_unexpected" ? 500 : 409);
}

export async function approveStageById(
  videoId: string,
  stage: string,
  by: string,
  note?: string | null
): Promise<StageOutcomeResult> {
  if (!isWbStage(stage)) {
    throw new WorkflowError("wb_workflow_bad_stage", `unknown workflow stage "${stage}"`);
  }
  const handle = await loadWorkflow(videoId);
  if (!handle) throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video", 404);
  try {
    const result = approveStage(handle.state, stage, by, nowIso(), note ?? null);
    await persist(handle, result);
    return { handle, overview: deriveOverview(handle.state), invalidations: [] };
  } catch (e) {
    throw machineError(e);
  }
}

export async function requestStageChanges(
  videoId: string,
  stage: string,
  by: string,
  note: string
): Promise<StageOutcomeResult> {
  if (!isWbStage(stage)) {
    throw new WorkflowError("wb_workflow_bad_stage", `unknown workflow stage "${stage}"`);
  }
  const trimmed = (note ?? "").trim();
  if (!trimmed) throw new WorkflowError("wb_revision_note_required", "A revision request needs a note (what should change?)");
  const handle = await loadWorkflow(videoId);
  if (!handle) throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video", 404);
  try {
    const result = requestChanges(handle.state, stage, by, nowIso(), trimmed);
    await persist(handle, result);
    return { handle, overview: deriveOverview(handle.state), invalidations: [] };
  } catch (e) {
    throw machineError(e);
  }
}

export async function setWorkflowMode(
  videoId: string,
  mode: string,
  by: string | null
): Promise<StageOutcomeResult> {
  if (!isWbMode(mode)) {
    throw new WorkflowError("wb_workflow_bad_mode", `unknown production mode "${mode}"`);
  }
  const handle = await loadWorkflow(videoId);
  if (!handle) throw new WorkflowError("wb_workflow_not_initialized", "No workflow exists for this video", 404);
  const result = setMode(handle.state, mode, by, nowIso());
  await persist(handle, result);
  return { handle, overview: deriveOverview(handle.state), invalidations: [] };
}

// ---------- async stage-job bindings (server-authoritative completions) ----------

/**
 * Bind an ALREADY-ENQUEUED job row to a workflow stage + the revision it was
 * dispatched from. The stage endpoints call this right after startJob
 * accepted the enqueue; the job-completion hook resolves the binding, so an
 * asynchronous outcome can only ever record onto the stage + revision it
 * actually belongs to. Best-effort: a lost binding race means the completion
 * no-ops and the validated client record path still applies — it never
 * breaks the stage that just started.
 */
export async function bindWorkflowStageJob(
  videoId: string,
  stage: WbWorkflowStage,
  job: { id: string; organizationId: string }
): Promise<WbJobBinding | null> {
  const handle = await loadWorkflow(videoId);
  if (!handle) return null;
  assertSameOrg(job.organizationId, handle.organizationId, "job");
  const binding: WbJobBinding = { stage, revision: handle.state.stages[stage].revision, boundAt: nowIso() };
  const nextBindings = { ...handle.jobBindings, [job.id]: binding };
  try {
    await db.$transaction(async (tx) => {
      const bumped = await tx.whiteboardWorkflow.updateMany({
        where: { id: handle.workflowId, organizationId: handle.organizationId, stateVersion: handle.stateVersion },
        data: { stateVersion: handle.stateVersion + 1, jobBindings: nextBindings },
      });
      if (bumped.count !== 1) throw workflowConflict();
    });
    handle.jobBindings = nextBindings;
    handle.stateVersion += 1;
    return binding;
  } catch {
    return null;
  }
}

/**
 * Find the job row startJob just enqueued for (entityId, kind) and bind it.
 * startJob dedupes per (entityId, kind), so the newest pending/running row
 * IS the dispatch this call belongs to. Whiteboard previews carry the
 * composite entityId "<videoId>#wb<sceneId>" — pass it explicitly.
 */
export async function bindLatestStageJob(
  videoId: string,
  stage: WbWorkflowStage,
  kind: string,
  entityId?: string
): Promise<WbJobBinding | null> {
  const jobRow = await db.job
    .findFirst({
      where: { entityId: entityId ?? videoId, kind, status: { in: ["pending", "running"] } },
      orderBy: { startedAt: "desc" },
      select: { id: true, organizationId: true },
    })
    .catch(() => null);
  if (!jobRow) return null;
  return bindWorkflowStageJob(videoId, stage, { id: jobRow.id, organizationId: jobRow.organizationId });
}

export interface WbJobCompletionResult {
  /** A binding existed and this job belonged to the workflow's stage law. */
  considered: boolean;
  /** A server-side outcome was recorded. */
  recorded: boolean;
  /** The completion was for a superseded revision — ignored, never overwritten. */
  stale?: boolean;
  stage?: WbWorkflowStage;
}

const JOB_KIND_STAGE: Record<string, WbWorkflowStage> = {
  script: "script",
  storyboard: "storyboard",
  voiceover: "audio",
};

/**
 * The job-completion hook's server-side outcome recorder (PR #97): when a
 * bound stage job finishes, the SERVER derives the artifacts from the video
 * row, validates them, and records the outcome — the client never has to
 * report success. The binding law gives every rule the mandate asks for:
 *
 *   rule 2  bind to job + project + org + stage + revision — the binding row
 *           carries exactly those; the org equality is re-verified here.
 *   rule 3  a missing/invalid required artifact records a FAILURE, never a
 *           success (validateStageArtifacts on server-derived truth).
 *   rule 9  a late completion for a superseded revision is IGNORED with a
 *           revision-log note — it can never overwrite a newer revision.
 */
export async function onWorkflowJobFinished(
  videoId: string,
  jobId: string,
  kind: string,
  entityId: string,
  status: string,
  errorMessage: string | null
): Promise<WbJobCompletionResult> {
  let stage = JOB_KIND_STAGE[kind];
  if (kind === "whiteboard") stage = entityId === videoId ? "review" : "editor";
  if (!stage) return { considered: false, recorded: false };

  const handle = await loadWorkflow(videoId);
  const jobRow = await db.job
    .findUnique({ where: { id: jobId }, select: { organizationId: true } })
    .catch(() => null);
  if (!handle || !jobRow) return { considered: false, recorded: false };
  assertSameOrg(jobRow.organizationId, handle.organizationId, "job");

  const binding = handle.jobBindings[jobId];
  if (!binding || binding.stage !== stage) return { considered: false, recorded: false };

  const rt = handle.state.stages[stage];
  if (rt.revision !== binding.revision) {
    // Rule 9 — a late completion NEVER overwrites a newer revision. The
    // append-only log notes it honestly; the newer revision survives.
    await persist(handle, {
      state: handle.state,
      log: [
        {
          at: nowIso(),
          stage,
          action: "invalidate",
          revision: rt.revision,
          by: null,
          note: `A late job completion for revision ${binding.revision} was ignored — "${wbStageLabel(stage)}" is at revision ${rt.revision}. Nothing was overwritten.`,
          fingerprint: rt.dependencyFingerprint,
        },
      ],
    });
    return { considered: true, recorded: false, stale: true, stage };
  }

  if (status !== "done") {
    const reason =
      errorMessage?.trim() ||
      `The ${wbStageLabel(stage)} job ended (${status}) without completing — the last valid output is preserved; retry from the stage.`;
    await runAndPersist(handle, stage, { ok: false, errorReason: reason }, null);
    return { considered: true, recorded: true, stage };
  }

  const video = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
  if (!video) return { considered: true, recorded: false, stage };
  assertSameOrg(video.organizationId, handle.organizationId, "video");

  const derived = deriveStageArtifacts(video, stage);
  const validation = validateStageArtifacts(stage, derived);
  if (validation.ok) {
    await runAndPersist(handle, stage, { ok: true, outputArtifacts: derived, providerUsed: null, fallbackUsed: false }, null);
    return { considered: true, recorded: true, stage };
  }
  if (validation.code === "wb_render_qc_failed") {
    // A QC-failed render is BLOCKED — honest, and the last valid render stays.
    await runAndPersist(handle, stage, { ok: false, blockedReason: validation.reason }, null);
    return { considered: true, recorded: true, stage };
  }
  await runAndPersist(handle, stage, { ok: false, errorReason: validation.reason }, null);
  return { considered: true, recorded: true, stage };
}

// ---------- the GET view ----------

export interface WorkflowView {
  workflowId: string;
  videoId: string;
  organizationId: string;
  mode: WbProductionMode;
  state: WbWorkflowState;
  overview: WbOverview;
  log: WbRevisionLogEntry[];
  video: {
    format: string;
    renderMode: string | null;
    scriptWords: number;
    sceneCount: number;
    docRev: number | null;
    hasVoiceover: boolean;
    hasPreview: boolean;
    hasVideo: boolean;
    videoDurationSec: number | null;
    aspectRatio: string | null;
    frameRate: number | null;
    qcStatus: string | null;
    status: string;
  };
}

export async function getWorkflowView(videoId: string): Promise<WorkflowView | null> {
  const handle = await loadWorkflow(videoId);
  if (!handle) return null;
  const video = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike | null;
  if (!video) throw new WorkflowError("wb_workflow_video_missing", "Video not found", 404);
  const doc = parseWhiteboardDoc(video.whiteboardProject);
  return {
    workflowId: handle.workflowId,
    videoId,
    organizationId: handle.organizationId,
    mode: handle.state.mode,
    state: handle.state,
    overview: deriveOverview(handle.state),
    log: handle.log,
    video: {
      format: video.format,
      renderMode: video.renderMode ?? null,
      scriptWords: video.script ? countWords(video.script) : 0,
      sceneCount: parseScenes(video.scenes).length,
      docRev: doc ? doc.rev : null,
      hasVoiceover: video.hasVoiceover,
      hasPreview: video.hasPreview,
      hasVideo: video.hasVideo,
      videoDurationSec: video.videoDuration ?? null,
      aspectRatio: video.aspectRatio ?? null,
      frameRate: video.frameRate ?? null,
      qcStatus: qcOverall(video.qcReport),
      status: video.status,
    },
  };
}

// Only the exact, unedited first automatic reviewed board carries authority
// to extend a generated pause. Neither a client-provided project nor a
// manually saved clock can obtain this authority. The doc and visual
// revision are committed in the existing optimistic workflow transaction.
export async function reconcileReviewedAudioSlot(
 videoId:string,
 expectedDoc:string,
 measured:Map<string,number>,
 library:Parameters<typeof validateWhiteboardProject>[1],
 geometry:Map<string,AssetGeometry>,
 by:string,
 tier:string
) {
 const actor=currentCtx();if(!actor||actor.userId!==by||!["owner","admin","editor"].includes(actor.role))return null;
 const handle=await loadWorkflow(videoId);
 if(!handle||handle.state.mode!=="automatic"||handle.organizationId!==actor.organizationId)return null;
 const visual=handle.state.stages.visuals, audio=handle.state.stages.audio;
 if(visual.status!=="READY_FOR_REVIEW"||!["READY_FOR_REVIEW","APPROVED"].includes(audio.status)||audio.outputArtifacts.source!=="recorded")return null;
 if(visual.outputArtifacts.reviewedGeneratedDocHash!==sha256Hex(expectedDoc))return null;
 const video=await db.video.findUnique({where:{id:videoId}});
 if(!video||video.whiteboardProject!==expectedDoc||!video.hasVoiceover||video.voiceSource!=="tts"||video.hasVideo||video.hasPreview)return null;
 assertSameOrg(handle.organizationId,video.organizationId,"video");
 const doc=parseWhiteboardDoc(expectedDoc);
 if(!doc||String(doc.rev)!==visual.outputArtifacts.docRev)return null;
 const script=handle.state.stages.script.outputArtifacts;
 let packed:ReturnType<typeof reviewedWhiteboardPlan>,relations:SourceRelationTiming[];
 try{
  packed=reviewedWhiteboardPlan(JSON.parse(script.reviewedReceipt),video.topic);
  relations=JSON.parse(visual.outputArtifacts.reviewedRelations);
  if(!Array.isArray(relations)||!relations.length||video.script!==packed.review.script)return null;
 }catch{return null;}
 const scenes=parseScenes(video.scenes);
 const ids=new Set<string>();
 for(const r of relations){
  const scene=doc.project.scenes.find(s=>s.id==="scene-"+r.index),claim=packed.review.claims[r.index-1];
  if(!scene||!claim||scene.narration!==claim.text||r.claimId!==claim.id||r.narrationHash!==sha256Hex(claim.text)||
     scene.placements.length!==1||scene.placements[0].assetId!==r.assetId||scene.durationMs!==r.drawClockMs||
     (scene.pauseBeforeNextMs??0)!==r.pauseMs||!measured.has(scene.id))return null;
  ids.add(scene.id);
 }
 const extension=extendReviewedAudioSlots(doc.project,measured,ids,geometry);
 if(extension.changes.length===0)return null;
 const checked=validateWhiteboardProject(extension.project,library);
 if(!checked.project)throw new WorkflowError("wb_audio_clock_invalid","The measured narration cannot fit a valid generated scene clock. Review scene timing.",409);
 const nextDoc=serializeWhiteboardDoc({...doc,rev:doc.rev+1,project:checked.project});
 const nextRelations=relations.map(r=>{
  const changed=extension.changes.find(c=>c.sceneId==="scene-"+r.index);
  return changed?{...r,pauseMs:changed.pauseMs,plannedMs:r.drawClockMs+changed.pauseMs,budgetMs:Math.floor(1.5*changed.measuredMs+1800),visibleTailMs:r.visibleTailMs+changed.pauseMs-r.pauseMs}:r;
 });
 const outcome=recordRun(handle.state,"visuals",{ok:true,outputArtifacts:{...visual.outputArtifacts,docRev:String(doc.rev+1),
  reviewedGeneratedDocHash:sha256Hex(nextDoc),reviewedRelations:JSON.stringify(nextRelations),
  measuredSlotRetiming:JSON.stringify(extension.changes)}},nowIso(),by);
 return await db.$transaction(async tx=>{
  const heads=await Promise.all(scenes.map(scene=>tx.sceneRevision.findFirstOrThrow({where:{videoId,sceneId:scene.id??""},orderBy:{version:"desc"},select:{sceneId:true,version:true}})));
  const binding=reviewedWhiteboardBinding(packed.review,scenes,heads);
  if(binding.reviewedBindingHash!==script.reviewedBindingHash||binding.reviewedSceneClaims!==script.reviewedSceneClaims)throw workflowConflict();
  const active=await tx.job.findFirst({where:{kind:{in:["voiceover","whiteboard"]},status:{in:["pending","running"]},OR:[{entityId:videoId},{entityId:{startsWith:videoId+"#wb"}}]}});
  if(active)throw new WorkflowError("wb_audio_clock_busy","Wait for the active voiceover or Whiteboard render before reconciling measured narration.",409);
  // Pair the existing quota gate with the exact doc/workflow CAS. A refused
  // quota or stale transaction cannot mutate the clock or consume its quota.
  const quota=await gateTierRenderQuota({organizationId:actor.organizationId,userId:actor.userId,role:actor.role,tier,tx});
  if(!quota.ok)return {quota};
  const updated=await tx.video.updateMany({where:{id:videoId,organizationId:video.organizationId,whiteboardProject:expectedDoc,script:video.script,scenes:video.scenes,topic:video.topic,voice:video.voice,ttsSpeed:video.ttsSpeed,voiceSource:video.voiceSource,audioDuration:video.audioDuration,hasVoiceover:true,hasVideo:false,hasPreview:false},
   data:{whiteboardProject:nextDoc}});
  if(updated.count!==1)throw workflowConflict();
  await persistIn(handle,outcome,tx);
  return {rev:doc.rev+1,changes:extension.changes};
 });
}
type SourceRelationTiming = {index:number;claimId:string;narrationHash:string;assetId:string;drawClockMs:number;pauseMs:number;plannedMs:number;budgetMs:number;visibleTailMs:number};
