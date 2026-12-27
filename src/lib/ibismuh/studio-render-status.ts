// PERF01B: client-safe, deliberately lean poll contract. Full ProjectState
// remains the canonical authority for changes to stages, events, QC and MP4.
import type { JobDTO, ProjectState } from "./api-dto";

export type StudioRenderStatusJob = Pick<JobDTO,
  "id" | "state" | "stage" | "progress" | "label" | "failureClass" |
  "failureDetail" | "cancelRequested" | "retryCount" | "createdAt" | "startedAt" | "endedAt"
> & { updatedAt: string };

export interface StudioRenderStatus {
  projectId: string;
  projectUpdatedAt: string;
  revisionId: string | null;
  job: StudioRenderStatusJob | null;
}

// Retryable-failure is waiting for the operator (no worker running). A new
// retry/resume action invalidates the canonical query and reactivates polling.
export const ACTIVE_STORY_POLL_STATES = new Set<JobDTO["state"]>(["queued", "leased", "running", "validating", "retry"]);

export function isStoryRenderPollingActive(state: ProjectState | undefined): boolean {
  return state?.project.lane === "story" && Boolean(state.job && ACTIVE_STORY_POLL_STATES.has(state.job.state));
}

/** Canonical refresh is required for lifecycle, stage, revision and retry
 * transitions. Progress/label-only changes never deserialize the full plan.
 * Terminal lean results cannot publish an artifact or claim QC passed. */
export function needsStudioFullRefresh(state: ProjectState, status: StudioRenderStatus): boolean {
  if (state.project.id !== status.projectId) return false;
  const full = state.job;
  const lean = status.job;
  if (state.project.updatedAt !== status.projectUpdatedAt ||
    (state.planRevision && state.planRevision.id !== status.revisionId)) return true;
  if (!full || !lean) return full !== null || lean !== null;
  return full.id !== lean.id || full.state !== lean.state || full.stage !== lean.stage ||
    full.retryCount !== lean.retryCount || full.cancelRequested !== lean.cancelRequested ||
    full.startedAt !== lean.startedAt || full.endedAt !== lean.endedAt ||
    full.failureClass !== lean.failureClass;
}

/** Overlay only the current active attempt's scalar progress. If any identity
 * or lifecycle fields differ, keep canonical visible state until refresh
 * verifies the new state, stage list and artifact together. Never allow a late
 * poll to regress progress during the same attempt. */
export function mergeStudioRenderStatus(base: ProjectState | undefined, status: StudioRenderStatus | undefined): ProjectState | undefined {
  if (!base || !status || !isStoryRenderPollingActive(base) || !base.job || !status.job ||
    base.project.id !== status.projectId || needsStudioFullRefresh(base, status)) return base;
  if (status.job.progress < base.job.progress) return base;
  return { ...base, job: { ...base.job, progress: status.job.progress, label: status.job.label } };
}

export interface StudioPollFailure { status?: number; retryAfterMs?: number }
export function isPermanentStudioPollFailure(error: StudioPollFailure | null): boolean {
  return error != null && [401, 403, 404].includes(error.status ?? 0);
}

/** Bounded exponential backoff and jitter. Honor an explicit Retry-After,
 * including the middleware's limiter; do not issue immediate React Query
 * retries that defeat a rate-limiter window. */
export function studioPollInterval(error: StudioPollFailure | null, consecutiveErrors: number, jitter: number): number | false {
  if (isPermanentStudioPollFailure(error)) return false;
  const base = error ? Math.min(30_000, 1_200 * (2 ** Math.min(Math.max(consecutiveErrors, 1), 5))) : 1_200;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(jitter) ? jitter : 0.5));
  const randomized = Math.round(base * (0.9 + clamped * 0.2));
  const retryAfter = error?.retryAfterMs;
  return Math.max(randomized, retryAfter !== undefined && Number.isFinite(retryAfter) ? Math.max(0, retryAfter) : 0);
}
