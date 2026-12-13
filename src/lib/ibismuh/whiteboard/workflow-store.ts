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
import { parseWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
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
  validateStageRuntime,
  validateWorkflowState,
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
}

export interface WorkflowHandle {
  workflowId: string;
  videoId: string;
  organizationId: string;
  state: WbWorkflowState;
  log: WbRevisionLogEntry[];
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
  };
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
  };
}

async function persist(
  handle: WorkflowHandle,
  result: { state: WbWorkflowState; log: WbRevisionLogEntry[] }
): Promise<void> {
  for (const stage of WB_WORKFLOW_STAGES) {
    const rt = result.state.stages[stage];
    await db.whiteboardStageState.update({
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
  if (result.log.length > 0) {
    await db.whiteboardWorkflow.update({
      where: { id: handle.workflowId },
      data: {
        revisionLog: [...handle.log, ...result.log],
        ...(result.state.mode !== handle.state.mode ? { mode: result.state.mode } : {}),
      },
    });
    handle.log = [...handle.log, ...result.log];
  }
  handle.state = result.state;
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
 * Record a stage outcome from SERVER-SIDE truth. The route derives the
 * artifacts from the video row itself; the body may only declare fallback /
 * error intent (L5 — a fallback is never presented as provider-backed).
 */
export async function recordStageOutcome(
  videoId: string,
  stage: string,
  opts: {
    by?: string | null;
    fallback?: { note: string; providerUsed?: string | null } | null;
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

  if (opts.error) {
    return runAndPersist(handle, stage, { ok: false, errorReason: opts.error.reason, blockedReason: opts.error.blocked ? opts.error.reason : null }, opts.by ?? null);
  }

  const derived = deriveStageArtifacts(video, stage);
  const extra = opts.extraArtifacts ?? {};
  if (opts.fallback) {
    // Declared fallback (L5): the artifacts are whatever the deterministic
    // path produced (may be empty for audio — the estimate note carries it).
    return runAndPersist(
      handle,
      stage,
      {
        ok: true,
        inputArtifacts: {},
        outputArtifacts: { ...derived, ...extra },
        providerUsed: opts.fallback.providerUsed ?? null,
        fallbackUsed: true,
        fallbackNote: opts.fallback.note,
      },
      opts.by ?? null
    );
  }
  const merged = { ...derived, ...extra };
  if (Object.keys(merged).length === 0) {
    throw new WorkflowError(
      "wb_workflow_nothing_to_record",
      `"${wbStageLabel(stage)}" has no server-side output to record yet — run the stage first.`,
      409
    );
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

/** Save the brief: projects onto the Video row + records the brief stage. */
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
  await db.video.update({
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
  return runAndPersist(
    handle,
    "brief",
    {
      ok: true,
      inputArtifacts: {},
      outputArtifacts: { briefHash, briefJson },
      providerUsed: null,
      fallbackUsed: false,
    },
    by
  );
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
  if (video.format !== "story") {
    throw new WorkflowError("wb_fallback_not_story", "Whiteboard workflow applies to scene-format (story) videos", 400);
  }
  if (video.script && video.script.trim()) {
    throw new WorkflowError("wb_script_exists", "A script already exists — the deterministic draft never overwrites work. Clear the script first.", 409);
  }
  const narrative = buildFallbackNarrative({ subject: video.topic ?? "", audience: video.niche, tone: video.tone });
  await db.video.update({
    where: { id: videoId },
    data: {
      script: narrative.script,
      scenes: JSON.stringify(narrative.scenes),
      ...(video.status === "draft" ? { status: "scripted" } : {}),
    },
  });
  const refreshed = (await db.video.findUnique({ where: { id: videoId } })) as VideoRowLike;
  const scriptResult = await runAndPersist(
    handle,
    "script",
    {
      ok: true,
      outputArtifacts: deriveStageArtifacts(refreshed, "script"),
      providerUsed: null,
      fallbackUsed: true,
      fallbackNote: "Deterministic draft — no AI provider ran. Edit or regenerate before approving.",
    },
    by
  );
  const storyboardResult = await runAndPersist(
    scriptResult.handle,
    "storyboard",
    {
      ok: true,
      outputArtifacts: deriveStageArtifacts(refreshed, "storyboard"),
      providerUsed: null,
      fallbackUsed: true,
      fallbackNote: "Deterministic scene split from the fallback draft — no AI provider ran.",
    },
    by
  );
  return {
    ...storyboardResult,
    scriptPreview: narrative.script.slice(0, 280),
    sceneCount: narrative.scenes.length,
  };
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
  const result = approveStage(handle.state, stage, by, nowIso(), note ?? null);
  await persist(handle, result);
  return { handle, overview: deriveOverview(handle.state), invalidations: [] };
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
  const result = requestChanges(handle.state, stage, by, nowIso(), trimmed);
  await persist(handle, result);
  return { handle, overview: deriveOverview(handle.state), invalidations: [] };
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
