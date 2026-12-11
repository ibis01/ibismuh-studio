// Dashboard continue-production helpers — the pure layer behind the Home
// continue card's live job-state chip and the recent-projects actions.
//
// Three laws live here:
//
//   1. THE JOB-STATE DISPLAY LAW — Job rows (what GET /api/jobs returns via
//      jobHistory) carry SIX statuses, verbatim from the Job model's status
//      column: pending | running | done | failed | interrupted | cancelled.
//      The dashboard never surfaces them raw. They collapse into the seven
//      canonical display states the UI speaks (the master spec's set):
//      queued / running / completed / failed / cancelled / blocked / unknown.
//      Every mapping is documented below; anything unrecognized reads
//      UNKNOWN — a confident wrong label is the one unacceptable answer.
//
//   2. THE CONTINUE-CANDIDATE LAW (verbatim from the dashboard's existing
//      rule, dashboard-view.tsx): the candidate is the most recent video in
//      the list that is NOT in a terminal state — published / failed / ready
//      are done (nothing to resume), everything else is resumable. The list
//      endpoint already orders createdAt desc, so "first match" IS "most
//      recent". The candidate is joined with the video's most recent job row
//      (jobs are keyed by entityId, scenes ride "<videoId>#scene<N>" — the
//      base id is the video) so the card shows LIVE render truth: a video
//      whose stage label says "scripted" while its render job is running
//      reads "Running", not the stale stage.
//
//   3. THE HONEST-N/A LAW — a missing lane, missing duration or an absent
//      job history is NOT a zero: the caller omits the chip entirely
//      (structural N/A). A failed jobs fetch is NOT "no jobs": the caller
//      passes null and the chip reads Unknown (the R2 law — failure is not
//      emptiness).

import { LANE_UI_META_BASE, type VideoType } from "./lane-contracts";

// ---------- the display states ----------

export type JobDisplayState =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "blocked"
  | "unknown";

/**
 * Job-row status → dashboard display state.
 *
 * pending   → queued      (admitted, waiting for a claim cycle)
 * running   → running     (a worker holds the lease; progress is live)
 * done      → completed   (the row reached its terminal success)
 * failed    → failed      (the row reached its terminal failure)
 * cancelled → cancelled   (a cancel request landed; work stopped)
 * interrupted → blocked   (the process died mid-run — the work did not
 *                          error and did not finish; the AttentionPanel's
 *                          NEEDS_ATTENTION law treats it exactly like a
 *                          failure that needs a human to resume, which is
 *                          precisely the display language "Blocked")
 * anything else → unknown (defensive: future/foreign status strings must
 *                          never masquerade as a confident state)
 */
export function jobDisplayState(status: string | null | undefined): JobDisplayState {
  switch (status) {
    case "pending":
      return "queued";
    case "running":
      return "running";
    case "done":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "interrupted":
      return "blocked";
    default:
      return "unknown";
  }
}

/** The chip's label + tailwind classes per display state. The classes follow
 *  the app's color law (types.ts STATUS_META): red is reserved for
 *  destructive/failed, cyan (primary) is the live state (the R2 live-state
 *  color law — running pulses, matching AttentionPanel/board dots), emerald
 *  is success, amber is attention (Blocked), zinc is quiet/neutral. */
export const JOB_STATE_CHIP: Record<
  JobDisplayState,
  { label: string; className: string; live: boolean }
> = {
  queued: {
    label: "Queued",
    className: "text-sky-300 bg-sky-500/10 border-sky-500/25",
    live: false,
  },
  running: {
    label: "Running",
    className: "text-cyan-200 bg-primary/12 border-primary/25",
    live: true,
  },
  completed: {
    label: "Completed",
    className: "text-emerald-300 bg-emerald-500/10 border-emerald-500/20",
    live: false,
  },
  failed: {
    label: "Failed",
    className: "text-red-300 bg-red-500/10 border-red-500/20",
    live: false,
  },
  cancelled: {
    label: "Cancelled",
    className: "text-zinc-400 bg-zinc-500/10 border-zinc-500/20",
    live: false,
  },
  blocked: {
    label: "Blocked",
    className: "text-amber-300 bg-amber-500/10 border-amber-500/25",
    live: false,
  },
  unknown: {
    label: "Unknown",
    className: "text-zinc-400 bg-white/4 border-white/10",
    live: false,
  },
};

// ---------- the join (video × jobs) ----------

/** Structural minimums the join needs — keeps the function testable on
 *  plain fixtures while remaining satisfied by the real DTOs. */
export interface ContinueVideoLike {
  id: string;
  status: string;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export interface ContinueJobLike {
  entityId: string;
  status: string;
  startedAt: string;
}

/** Job entityIds ride "<videoId>" or "<videoId>#scene<N>" — the video is
 *  everything before the first "#". (The same split AttentionPanel uses.) */
export function baseVideoId(entityId: string): string {
  return entityId.split("#")[0];
}

/** Terminal statuses — the continue-candidate law's "done" set, verbatim
 *  from the dashboard's existing rule. */
const TERMINAL_STATUSES = new Set(["published", "failed", "ready"]);

export interface ContinueCandidate<V extends ContinueVideoLike, J extends ContinueJobLike> {
  video: V;
  /** The video's most recent job row, or null when no job history exists. */
  job: J | null;
  /** The job's display state, or null when there is no job row (structural
   *  N/A — the card omits the chip, it never reads "no jobs" as a state). */
  jobState: JobDisplayState | null;
}

/**
 * Pick the continue-production candidate from a recent-videos list joined
 * with the job history.
 *
 * - `videos` arrives newest-first (the list endpoint orders createdAt desc)
 *   — the first non-terminal video IS the candidate (the existing law).
 * - `jobs` is the /api/jobs response rows (any order); the candidate joins
 *   the MOST RECENT job row for its base video id (startedAt desc). A scene
 *   job ("<videoId>#scene2") counts toward its video.
 * - `jobs === null` means the jobs fetch FAILED (R2) — the candidate still
 *   resolves from the video list alone, with jobState null (the chip's
 *   caller renders Unknown; failure never reads as "no jobs").
 */
export function continueCandidate<V extends ContinueVideoLike, J extends ContinueJobLike>(
  videos: readonly V[],
  jobs: readonly J[] | null
): ContinueCandidate<V, J> | null {
  const video = videos.find((v) => !TERMINAL_STATUSES.has(v.status));
  if (!video) return null;

  let job: J | null = null;
  if (jobs) {
    for (const j of jobs) {
      if (baseVideoId(j.entityId) !== video.id) continue;
      if (!job || j.startedAt > job.startedAt) job = j;
    }
  }
  return { video, job, jobState: job ? jobDisplayState(job.status) : null };
}

// ---------- lane titles ----------

/** The lane's display title from the authoritative registry (the same titles
 *  the Create wizard and /studio surface show). A null/unknown lane is
 *  structural N/A — null, never a guessed label. */
export function laneTitle(lane: string | null | undefined): string | null {
  if (!lane) return null;
  const meta = (LANE_UI_META_BASE as Record<string, { title: string } | undefined>)[lane];
  return meta ? meta.title : null;
}

// ---------- the pipeline lane summary ----------

/** The lane key a null lane aggregates under. The schema keeps lane nullable
 *  on purpose (ADR 0004: unknown (format, renderMode) pairs stay null for a
 *  human decision) — those rows are real projects and the summary must show
 *  them, honestly labeled, never silently dropped. */
export const UNASSIGNED_LANE_KEY = "unassigned";

/** Count videos per persisted lane from their raw lane values (the lane
 *  column is authoritative — ADR 0004). A null lane counts under
 *  UNASSIGNED_LANE_KEY; a value outside the registry keeps its raw id so a
 *  registry/data drift stays VISIBLE in the summary instead of vanishing
 *  into a guessed bucket. */
export function byLaneCounts(lanes: readonly (string | null | undefined)[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const lane of lanes) {
    const key = lane ?? UNASSIGNED_LANE_KEY;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

// ---------- the honest formatters (the Usage & capacity block) ----------

/** Byte counts read human — the same law the account card's usage block
 *  speaks (0 B / B / KB / MB / GB / TB, one decimal above bytes). Pure so
 *  the dashboard and the battery pin ONE formatting truth. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return `${(n / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** USD costs: whole dollars collapse ("$0", "$1.25"); sub-cent precision
 *  survives ("$0.0023") — a $0.0000 read as "$0" would HIDE real spend. */
export function formatUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd === 0) return "$0";
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`;
}

// re-export so view code (and the lane-drift law) can speak one vocabulary
export type { VideoType };
