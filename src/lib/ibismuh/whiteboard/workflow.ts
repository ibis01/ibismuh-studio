// workflow.ts — the Whiteboard production-workflow state machine (M1 slice).
//
// PURE and DB-free: this module owns the vocabulary, the transition law, the
// approval rules and the scoped downstream-invalidation law. Persistence lives
// in workflow-store.ts (Prisma), the API surface in the /whiteboard/workflow
// route, the UI in workflow-panel.tsx. Everything here is deterministic and
// testable without a database; time and actor are always explicit arguments —
// the module never reads the clock and never invents an approver.
//
// Laws (the mandate this implements — docs/whiteboard/workflow-slice-m1.md):
//   L1  Seven stages: brief → script → storyboard → visuals → audio → editor
//       → review. Statuses: NOT_STARTED | IN_PROGRESS | READY_FOR_REVIEW |
//       APPROVED | REVISION_REQUIRED | BLOCKED | FAILED — a closed vocabulary,
//       fail-closed parsed; a status string is never trusted from the client.
//   L2  Guided mode: a stage cannot run until every DECLARED upstream stage
//       is APPROVED (explicit human approval, recorded with actor + instant).
//       Automatic mode: stages progress without individual approvals, but
//       every output stays inspectable and every outcome lands in the
//       revision log.
//   L3  Scoped invalidation: a successful RE-run of a stage marks only its
//       declared downstream stages REVISION_REQUIRED (plain-language reason),
//       never the whole project. A first successful run invalidates nothing
//       (nothing downstream has consumed it yet).
//   L4  Failure preserves the last valid output: FAILED keeps the prior
//       outputArtifacts and revision; only errorReason moves. A failed stage
//       never masquerades as success.
//   L5  Fallback use is DECLARED: fallbackUsed + fallbackNote + providerUsed
//       ride the stage row and the revision log. A fallback is never
//       presented as provider-backed quality.
//   L6  Approval is explicit and replayable: only a READY_FOR_REVIEW stage
//       can be approved; the action, actor and instant are persisted on the
//       stage row AND the workflow revision log.

import { canonicalStringify, sha256Hex } from "../canonical";

// ---------- the closed vocabularies (L1) ----------

export const WB_WORKFLOW_STAGES = [
  "brief",
  "script",
  "storyboard",
  "visuals",
  "audio",
  "editor",
  "review",
] as const;

export type WbWorkflowStage = (typeof WB_WORKFLOW_STAGES)[number];

export const WB_STAGE_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "READY_FOR_REVIEW",
  "APPROVED",
  "REVISION_REQUIRED",
  "BLOCKED",
  "FAILED",
] as const;

export type WbStageStatus = (typeof WB_STAGE_STATUSES)[number];

export const WB_PRODUCTION_MODES = ["guided", "automatic"] as const;

export type WbProductionMode = (typeof WB_PRODUCTION_MODES)[number];

/** Bumped when the state shape itself changes; rows carry it for hydration. */
export const WB_WORKFLOW_SCHEMA_VERSION = 1;

export function isWbStage(v: unknown): v is WbWorkflowStage {
  return typeof v === "string" && (WB_WORKFLOW_STAGES as readonly string[]).includes(v);
}

export function isWbStatus(v: unknown): v is WbStageStatus {
  return typeof v === "string" && (WB_STAGE_STATUSES as readonly string[]).includes(v);
}

export function isWbMode(v: unknown): v is WbProductionMode {
  return typeof v === "string" && (WB_PRODUCTION_MODES as readonly string[]).includes(v);
}

// ---------- the state shape ----------

export interface WbStageRuntime {
  status: WbStageStatus;
  /** Bumps on every successful run outcome (a real production revision). */
  revision: number;
  /** Declared inputs this stage consumed (fingerprints/counts/refs). */
  inputArtifacts: Record<string, string>;
  /** Declared outputs this stage produced (refs/revs/durations/hashes). */
  outputArtifacts: Record<string, string>;
  /** The provider that produced the output, or null when none ran. */
  providerUsed: string | null;
  /** L5 — the fallback declaration (never presented as provider-backed). */
  fallbackUsed: boolean;
  fallbackNote: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  /** L4 — the last failure reason (FAILED keeps prior outputs). */
  errorReason: string | null;
  blockedReason: string | null;
  /** Plain-language reason the stage is REVISION_REQUIRED (L3). */
  revisionReason: string | null;
  /** Fingerprint of the output this revision produced (L3 audit trail). */
  dependencyFingerprint: string | null;
}

export interface WbWorkflowState {
  mode: WbProductionMode;
  stages: Record<WbWorkflowStage, WbStageRuntime>;
}

export interface WbRevisionLogEntry {
  at: string;
  stage: WbWorkflowStage | "workflow";
  action: "run" | "fail" | "approve" | "revision-request" | "mode-change" | "invalidate" | "init";
  revision: number | null;
  by: string | null;
  note: string | null;
  fingerprint: string | null;
}

function emptyStage(): WbStageRuntime {
  return {
    status: "NOT_STARTED",
    revision: 0,
    inputArtifacts: {},
    outputArtifacts: {},
    providerUsed: null,
    fallbackUsed: false,
    fallbackNote: null,
    approvedBy: null,
    approvedAt: null,
    errorReason: null,
    blockedReason: null,
    revisionReason: null,
    dependencyFingerprint: null,
  };
}

/** Brief starts IN_PROGRESS — it is the stage the user is always in first. */
export function initialWorkflowState(mode: WbProductionMode): WbWorkflowState {
  const stages = {} as Record<WbWorkflowStage, WbStageRuntime>;
  for (const stage of WB_WORKFLOW_STAGES) stages[stage] = emptyStage();
  stages.brief.status = "IN_PROGRESS";
  return { mode, stages };
}

// ---------- the dependency laws (L2 + L3) ----------

/**
 * Direct upstream dependencies, for guided-mode gating (L2). A stage runs in
 * guided mode only when all of these are APPROVED. audio depends on the
 * script AND the scene structure (per-scene cuts need scenes); review depends
 * on the editor preview and the audio declaration (fallback or real).
 */
export const WB_UPSTREAM_DEPS: Record<WbWorkflowStage, readonly WbWorkflowStage[]> = {
  brief: [],
  script: ["brief"],
  storyboard: ["script"],
  visuals: ["storyboard"],
  audio: ["script", "storyboard"],
  editor: ["visuals"],
  review: ["editor", "audio"],
};

/**
 * Downstream invalidation targets (L3): when THIS stage re-runs
 * successfully, exactly these stages become REVISION_REQUIRED. A script
 * revision touches storyboard/visuals/audio/editor/review — NOT the brief. A
 * scene visual (visuals) edit touches only the editor and the review — the
 * script, the storyboard and the audio survive untouched.
 */
export const WB_DOWNSTREAM_INVALIDATION: Record<WbWorkflowStage, readonly WbWorkflowStage[]> = {
  brief: ["script", "storyboard", "visuals", "audio", "editor", "review"],
  script: ["storyboard", "visuals", "audio", "editor", "review"],
  storyboard: ["visuals", "audio", "editor", "review"],
  visuals: ["editor", "review"],
  audio: ["editor", "review"],
  editor: ["review"],
  review: [],
};

const STAGE_LABELS: Record<WbWorkflowStage, string> = {
  brief: "Brief",
  script: "Script",
  storyboard: "Storyboard",
  visuals: "Visuals",
  audio: "Audio",
  editor: "Editor",
  review: "Review & Export",
};

export function wbStageLabel(stage: WbWorkflowStage): string {
  return STAGE_LABELS[stage];
}

// ---------- fingerprints ----------

/** Deterministic, tamper-evident fingerprint of a stage output. */
export function computeDependencyFingerprint(stage: WbWorkflowStage, payload: Record<string, string>): string {
  return sha256Hex(canonicalStringify({ stage, payload }));
}

// ---------- fail-closed validation (L1) ----------

export type WbParseResult<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

function parseArtifacts(raw: unknown, field: string): WbParseResult<Record<string, string>> {
  if (raw === undefined || raw === null) return { ok: true, value: {} };
  if (typeof raw !== "string" && (typeof raw !== "object" || Array.isArray(raw) || raw instanceof Date)) {
    return { ok: false, code: "wb_workflow_bad_artifacts", message: `${field} must be an object of strings` };
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "string") {
      return { ok: false, code: "wb_workflow_bad_artifacts", message: `${field}.${k} must be a string` };
    }
    out[k] = v;
  }
  return { ok: true, value: out };
}

/** Validate ONE stage's runtime fields (rows are validated individually). */
export function validateStageRuntime(stage: WbWorkflowStage, raw: unknown): WbParseResult<WbStageRuntime> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, code: "wb_workflow_missing_stage", message: `stage "${stage}" missing from state` };
  }
  const sr = raw as Record<string, unknown>;
  if (!isWbStatus(sr.status)) {
    return { ok: false, code: "wb_workflow_bad_status", message: `stage "${stage}" carries unknown status "${String(sr.status)}"` };
  }
  const revision = Number(sr.revision ?? 0);
  if (!Number.isInteger(revision) || revision < 0) {
    return { ok: false, code: "wb_workflow_bad_revision", message: `stage "${stage}" revision must be a non-negative integer` };
  }
  const input = parseArtifacts(sr.inputArtifacts, `${stage}.inputArtifacts`);
  if (!input.ok) return input;
  const output = parseArtifacts(sr.outputArtifacts, `${stage}.outputArtifacts`);
  if (!output.ok) return output;
  const approvedAt =
    sr.approvedAt === undefined || sr.approvedAt === null
      ? null
      : String(sr.approvedAt);
  return {
    ok: true,
    value: {
      status: sr.status,
      revision,
      inputArtifacts: input.value,
      outputArtifacts: output.value,
      providerUsed: sr.providerUsed == null ? null : String(sr.providerUsed),
      fallbackUsed: Boolean(sr.fallbackUsed),
      fallbackNote: sr.fallbackNote == null ? null : String(sr.fallbackNote),
      approvedBy: sr.approvedBy == null ? null : String(sr.approvedBy),
      approvedAt,
      errorReason: sr.errorReason == null ? null : String(sr.errorReason),
      blockedReason: sr.blockedReason == null ? null : String(sr.blockedReason),
      revisionReason: sr.revisionReason == null ? null : String(sr.revisionReason),
      dependencyFingerprint: sr.dependencyFingerprint == null ? null : String(sr.dependencyFingerprint),
    },
  };
}

/** Hydration parse — a status string from the database is re-validated here. */
export function validateWorkflowState(raw: unknown): WbParseResult<WbWorkflowState> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, code: "wb_workflow_bad_state", message: "workflow state must be an object" };
  }
  const r = raw as Record<string, unknown>;
  if (!isWbMode(r.mode)) {
    return { ok: false, code: "wb_workflow_bad_mode", message: `unknown production mode "${String(r.mode)}"` };
  }
  if (typeof r.stages !== "object" || r.stages === null) {
    return { ok: false, code: "wb_workflow_bad_stages", message: "workflow state must carry a stages map" };
  }
  const stagesRaw = r.stages as Record<string, unknown>;
  const stages = {} as Record<WbWorkflowStage, WbStageRuntime>;
  for (const stage of WB_WORKFLOW_STAGES) {
    const parsed = validateStageRuntime(stage, stagesRaw[stage]);
    if (!parsed.ok) return parsed;
    stages[stage] = parsed.value;
  }
  return { ok: true, value: { mode: r.mode, stages } };
}

// ---------- the transition law (L2) ----------

export type WbGuard = { ok: true } | { ok: false; code: "stage_locked" | "upstream_failed"; message: string };

/** Can this stage RUN right now? (L2 — guided gates on approvals.) */
export function canRunStage(stage: WbWorkflowStage, state: WbWorkflowState): WbGuard {
  for (const dep of WB_UPSTREAM_DEPS[stage]) {
    const depStatus = state.stages[dep].status;
    if (state.mode === "guided") {
      if (depStatus !== "APPROVED") {
        return {
          ok: false,
          code: "stage_locked",
          message: `Guided mode: "${wbStageLabel(stage)}" cannot run before "${wbStageLabel(dep)}" is approved (currently ${depStatus}).`,
        };
      }
    } else {
      if (depStatus === "FAILED" || depStatus === "BLOCKED") {
        return {
          ok: false,
          code: "upstream_failed",
          message: `"${wbStageLabel(dep)}" is ${depStatus} — resolve it before running "${wbStageLabel(stage)}".`,
        };
      }
    }
  }
  return { ok: true };
}

// ---------- outcomes (L3 + L4 + L5) ----------

export interface WbRunOutcome {
  ok: boolean;
  /** Declared inputs consumed (server-derived, never client-invented). */
  inputArtifacts?: Record<string, string>;
  /** Declared outputs produced. */
  outputArtifacts?: Record<string, string>;
  providerUsed?: string | null;
  fallbackUsed?: boolean;
  fallbackNote?: string | null;
  /** When ok=false: the honest failure reason. */
  errorReason?: string | null;
  /** When ok=false and the stage is hard-blocked rather than failed. */
  blockedReason?: string | null;
}

export interface WbRunResult {
  state: WbWorkflowState;
  log: WbRevisionLogEntry[];
  /** The invalidations this run caused (L3), for the UI's plain-language display. */
  invalidations: Array<{ stage: WbWorkflowStage; reason: string }>;
}

function cloneState(state: WbWorkflowState): WbWorkflowState {
  return {
    mode: state.mode,
    stages: Object.fromEntries(
      Object.entries(state.stages).map(([k, v]) => [k, { ...v, inputArtifacts: { ...v.inputArtifacts }, outputArtifacts: { ...v.outputArtifacts } }])
    ) as Record<WbWorkflowStage, WbStageRuntime>,
  };
}

/**
 * Record a run outcome (L3/L4/L5). The gate (canRunStage) is enforced by the
 * caller (the route) BEFORE the work starts — this function records the
 * outcome. A successful re-run of a consumed stage invalidates exactly the
 * declared downstream; a failed run preserves the last valid output.
 */
export function recordRun(
  state: WbWorkflowState,
  stage: WbWorkflowStage,
  outcome: WbRunOutcome,
  at: string,
  by?: string | null
): WbRunResult {
  const next = cloneState(state);
  const rt = next.stages[stage];
  const log: WbRevisionLogEntry[] = [];
  const invalidations: WbRunResult["invalidations"] = [];

  if (!outcome.ok) {
    // L4 — the failure never destroys the last valid output.
    rt.status = outcome.blockedReason ? "BLOCKED" : "FAILED";
    rt.errorReason = outcome.errorReason ?? null;
    rt.blockedReason = outcome.blockedReason ?? null;
    log.push({
      at,
      stage,
      action: outcome.blockedReason ? "invalidate" : "fail",
      revision: rt.revision,
      by: by ?? null,
      note: outcome.errorReason ?? outcome.blockedReason ?? null,
      fingerprint: rt.dependencyFingerprint,
    });
    return { state: next, log, invalidations };
  }

  const wasConsumed = rt.revision > 0 || Object.keys(rt.outputArtifacts).length > 0;
  rt.revision += 1;
  rt.status = "READY_FOR_REVIEW";
  rt.errorReason = null;
  rt.blockedReason = null;
  rt.revisionReason = null;
  if (outcome.inputArtifacts) rt.inputArtifacts = { ...outcome.inputArtifacts };
  if (outcome.outputArtifacts) rt.outputArtifacts = { ...outcome.outputArtifacts };
  if (outcome.providerUsed !== undefined) rt.providerUsed = outcome.providerUsed;
  if (outcome.fallbackUsed !== undefined) rt.fallbackUsed = outcome.fallbackUsed;
  if (outcome.fallbackNote !== undefined) rt.fallbackNote = outcome.fallbackNote;
  const fingerprint = computeDependencyFingerprint(stage, {
    ...rt.outputArtifacts,
    revision: String(rt.revision),
  });
  rt.dependencyFingerprint = fingerprint;
  log.push({
    at,
    stage,
    action: "run",
    revision: rt.revision,
    by: by ?? null,
    note: wasConsumed ? "re-run" : outcome.fallbackUsed ? "fallback run" : null,
    fingerprint,
  });

  // L3 — a consumed stage's re-run invalidates exactly its declared downstream.
  if (wasConsumed) {
    for (const target of WB_DOWNSTREAM_INVALIDATION[stage]) {
      const t = next.stages[target];
      if (t.status === "APPROVED" || t.status === "READY_FOR_REVIEW" || t.status === "REVISION_REQUIRED") {
        const reason = `"${wbStageLabel(stage)}" was revised (revision ${rt.revision}) — "${wbStageLabel(target)}" was built from the previous revision and needs review.`;
        t.status = "REVISION_REQUIRED";
        t.revisionReason = reason;
        t.approvedBy = null;
        t.approvedAt = null;
        invalidations.push({ stage: target, reason });
        log.push({
          at,
          stage: target,
          action: "invalidate",
          revision: t.revision,
          by: null,
          note: reason,
          fingerprint: t.dependencyFingerprint,
        });
      }
    }
  }

  return { state: next, log, invalidations };
}

// ---------- approvals (L6) ----------

export function approveStage(
  state: WbWorkflowState,
  stage: WbWorkflowStage,
  by: string,
  at: string,
  note?: string | null
): WbRunResult {
  const next = cloneState(state);
  const rt = next.stages[stage];
  if (rt.status === "APPROVED") {
    return { state: next, log: [], invalidations: [] }; // idempotent re-approve
  }
  if (rt.status !== "READY_FOR_REVIEW") {
    throw new Error(
      `wb_workflow_not_ready: "${wbStageLabel(stage)}" is ${rt.status} — only a READY_FOR_REVIEW stage can be approved.`
    );
  }
  rt.status = "APPROVED";
  rt.approvedBy = by;
  rt.approvedAt = at;
  rt.revisionReason = null;
  return {
    state: next,
    log: [
      {
        at,
        stage,
        action: "approve",
        revision: rt.revision,
        by,
        note: note ?? null,
        fingerprint: rt.dependencyFingerprint,
      },
    ],
    invalidations: [],
  };
}

export function requestChanges(
  state: WbWorkflowState,
  stage: WbWorkflowStage,
  by: string,
  at: string,
  note: string
): WbRunResult {
  const next = cloneState(state);
  const rt = next.stages[stage];
  if (rt.status === "NOT_STARTED" || rt.status === "IN_PROGRESS") {
    throw new Error(`wb_workflow_nothing_to_revise: "${wbStageLabel(stage)}" has no output yet (${rt.status}).`);
  }
  rt.status = "REVISION_REQUIRED";
  rt.revisionReason = note;
  rt.approvedBy = null;
  rt.approvedAt = null;
  return {
    state: next,
    log: [
      {
        at,
        stage,
        action: "revision-request",
        revision: rt.revision,
        by,
        note,
        fingerprint: rt.dependencyFingerprint,
      },
    ],
    invalidations: [],
  };
}

export function setMode(
  state: WbWorkflowState,
  mode: WbProductionMode,
  by: string | null,
  at: string
): WbRunResult {
  if (state.mode === mode) return { state, log: [], invalidations: [] };
  // Changing modes never discards work (the mandate): statuses, approvals and
  // outputs survive; only future gating changes.
  const next = cloneState(state);
  next.mode = mode;
  return {
    state: next,
    log: [{ at, stage: "workflow", action: "mode-change", revision: null, by, note: `production mode → ${mode}`, fingerprint: null }],
    invalidations: [],
  };
}

// ---------- the overview (the UI's derived truth) ----------

export interface WbOverview {
  mode: WbProductionMode;
  approvedCount: number;
  totalStages: number;
  /** 0..100 — approved stages over the seven stages. */
  progress: number;
  /** First stage not yet APPROVED (the canonical order). */
  nextStage: WbWorkflowStage | null;
  nextStageStatus: WbStageStatus | null;
  /** Plain-language summary of declared fallbacks (L5). */
  fallbacks: Array<{ stage: WbWorkflowStage; note: string; providerUsed: string | null }>;
  /** Stages that cannot proceed right now, with the honest reason. */
  blockers: Array<{ stage: WbWorkflowStage; reason: string }>;
  /** Stages waiting for review (READY_FOR_REVIEW). */
  awaitingReview: WbWorkflowStage[];
  /** Stages marked REVISION_REQUIRED with their reasons (L3 display). */
  revisionsRequired: Array<{ stage: WbWorkflowStage; reason: string }>;
}

export function deriveOverview(state: WbWorkflowState): WbOverview {
  const stageList = WB_WORKFLOW_STAGES.map((s) => ({ stage: s, rt: state.stages[s] }));
  const approved = stageList.filter((s) => s.rt.status === "APPROVED");
  const next = stageList.find((s) => s.rt.status !== "APPROVED") ?? null;
  const fallbacks = stageList
    .filter((s) => s.rt.fallbackUsed)
    .map((s) => ({ stage: s.stage, note: s.rt.fallbackNote ?? "fallback declared", providerUsed: s.rt.providerUsed }));
  const blockers = stageList
    .filter((s) => s.rt.status === "BLOCKED" || s.rt.status === "FAILED")
    .map((s) => ({ stage: s.stage, reason: s.rt.blockedReason ?? s.rt.errorReason ?? "unknown" }));
  const revisionsRequired = stageList
    .filter((s) => s.rt.status === "REVISION_REQUIRED")
    .map((s) => ({ stage: s.stage, reason: s.rt.revisionReason ?? "revision required" }));
  return {
    mode: state.mode,
    approvedCount: approved.length,
    totalStages: WB_WORKFLOW_STAGES.length,
    progress: Math.round((approved.length / WB_WORKFLOW_STAGES.length) * 100),
    nextStage: next?.stage ?? null,
    nextStageStatus: next?.rt.status ?? null,
    fallbacks,
    blockers,
    awaitingReview: stageList.filter((s) => s.rt.status === "READY_FOR_REVIEW").map((s) => s.stage),
    revisionsRequired,
  };
}
