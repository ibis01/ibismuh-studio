"use client";

// S91 (ROADMAP #10) — the living production board: one compact card in the
// project studio that answers "where is this video, what needs me, what did
// it cost". Stages / checkpoints / costs / history, composed by
// GET /api/videos/[id]/board from the EXISTING database + job system —
// Backlot studied, not copied: Ibismuh Studio's board is stage-and-checkpoint
// shaped because its pipeline is stage-and-checkpoint shaped.

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  MinusCircle,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export type BoardStageId =
  | "script"
  | "storyboard"
  | "voiceover"
  | "render"
  | "publish";

export interface BoardStage {
  state: "done" | "partial" | "preview" | "running" | "missing";
  label: string;
  detail?: string;
}

export interface BoardCheckpoint {
  id: string;
  label: string;
  state: "ok" | "pending" | "attention" | "na";
  detail: string;
}

export interface BoardData {
  stages: Record<"script" | "storyboard" | "voiceover" | "render" | "publish", BoardStage>;
  jobs: Record<string, boolean | unknown> & { lastErrors?: Record<string, string> };
  checkpoints: BoardCheckpoint[];
  costs: {
    windowDays: number;
    video: { spendMicroUsd: number; ceilingMicroUsd: number | null };
    totalMicroUsd: number;
    totalCalls: number;
    failedCalls: number;
    byLane: { capability: string; provider: string; calls: number; costMicroUsd: number }[];
  };
  history: { id: string; stage: string; message: string; level: string; createdAt: string }[];
}

const STAGE_DOT: Record<BoardStage["state"], string> = {
  done: "bg-emerald-400",
  partial: "bg-amber-400",
  preview: "bg-sky-400",
  // R2 — the live-state color law: running is the studio's primary (cyan),
  // matching every other in-flight indicator; indigo is outside the identity.
  running: "bg-primary animate-pulse",
  missing: "bg-zinc-600",
};

/** The stage-state dot classes, exported for the workspace's navigation
 *  spine: the five area tabs carry each owning stage's production state
 *  (UI/UX plan §5 — ONE progress strip, not a second chip row). */
export const BOARD_STAGE_DOT = STAGE_DOT;

function timeAgo(iso: string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** The board fetch, LIFTED into a hook (UI/UX plan §5): the workspace owns
 *  ONE poll and feeds both the navigation spine (stage dots on the five area
 *  tabs) and this detail card — no duplicate fetchers, no drift. */
export function useProductionBoard(
  videoId: string | null | undefined,
): BoardData | null {
  const [data, setData] = useState<BoardData | null>(null);

  const load = useCallback(async () => {
    if (!videoId) return;
    try {
      const res = await fetch(`/api/videos/${videoId}/board`, { cache: "no-store" });
      if (!res.ok) return;
      setData((await res.json()) as BoardData);
    } catch {
      /* the board is context, never a blocker */
    }
  }, [videoId]);

  useEffect(() => {
    if (!videoId) return;
    // Deferred by 0ms — the codebase's settled pattern for async loads in
    // effects (no synchronous setState cascades).
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load, videoId]);

  // Live while anything generates (the queue-panel rhythm: 4s until idle).
  const anyRunning =
    data != null &&
    Object.entries(data.jobs).some(
      ([k, v]) => k !== "lastErrors" && typeof v === "boolean" && v
    );
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [anyRunning, load]);

  return data;
}

/** Board stage → owning workspace area, with each stage's production state.
 *  Drives the state dots on the workspace's five area tabs (the ONE compact
 *  progress strip). Canvas hosts per-scene work and owns no pipeline stage —
 *  it carries no dot. */
export function stageStateForArea(
  board: BoardData | null,
  area: "director" | "storyboard" | "canvas" | "timeline" | "inspector",
): BoardStage["state"] | null {
  if (!board) return null;
  switch (area) {
    case "director":
      return board.stages.script.state;
    case "storyboard":
      return board.stages.storyboard.state;
    case "timeline":
      return board.stages.render.state;
    case "inspector":
      return board.stages.voiceover.state;
    default:
      return null;
  }
}

export function ProductionBoard({
  videoId,
  data: providedData,
  hideStages = false,
  onStageClick,
}: {
  videoId: string;
  /** Pre-fetched board data from the host's useProductionBoard poll — when
   *  given, this card renders WITHOUT its own fetch (the workspace owns the
   *  one poll). Omit it to keep the old self-fetching behavior. */
  data?: BoardData | null;
  /** The five stage chips move onto the workspace's area tabs (the nav
   *  spine); the board then renders only what the strip can't: the
   *  attention chips, checkpoints, costs and history. */
  hideStages?: boolean;
  /** R2 GUI pass — the stage strip is the pipeline's navigation spine:
   *  clicking a stage jumps to the workspace area that owns it. Optional
   *  so the board stays a pure read-only card anywhere else. */
  onStageClick?: (stage: BoardStageId) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const selfFetched = useProductionBoard(providedData === undefined ? videoId : null);
  const data = providedData !== undefined ? providedData : selfFetched;

  // While the board loads, hold the layout so the workspace header doesn't
  // jump when the card pops in (audit: the vanishing-card defect).
  if (!data)
    return (
      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <Skeleton className="h-8 w-full max-w-2xl bg-white/5" />
      </div>
    );

  const stages = Object.entries(data.stages) as [
    BoardStageId,
    BoardStage,
  ][];
  const attention = data.checkpoints.filter((c) => c.state === "attention");
  const visibleCheckpoints = data.checkpoints.filter((c) => c.state !== "na");
  const dollars = (micro: number) =>
    micro >= 1_000_000 ? `$${(micro / 1_000_000).toFixed(2)}` : `$${(micro / 1_000_000).toFixed(3)}`;
  const topLanes = data.costs.byLane
    .slice(0, 3)
    .map((l) => `${l.capability}/${l.provider}`)
    .join(" · ");
  const history = showHistory ? data.history : data.history.slice(0, 5);

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2.5">
      {/* the stage strip — clickable when the workspace wires onStageClick.
          Hidden when the host carries the stages on its own nav spine
          (hideStages — the five area tabs own the strip there). */}
      {!hideStages && (
        <div className="flex items-center gap-1 flex-wrap">
          {stages.map(([stageId, s], i) => (
            <div key={s.label} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3 text-zinc-600" />}
              <button
                type="button"
                onClick={() => onStageClick?.(stageId)}
                className={onStageClick
                  ? "tf-focusable inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] border border-white/8 px-2 py-1 hover:border-white/25 hover:bg-white/[0.08] transition-colors"
                  : "inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] border border-white/8 px-2 py-1"}
                title={s.detail ?? s.state}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${STAGE_DOT[s.state]}`} />
                <span className="text-xs text-zinc-300">{s.label}</span>
                {s.state === "running" && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
                {s.detail && (
                  <span className="text-xs text-muted-foreground">{s.detail}</span>
                )}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* what needs the human */}
      {attention.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {attention.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200"
            >
              <AlertTriangle className="h-3 w-3" />
              {c.label}: {c.detail}
            </span>
          ))}
        </div>
      )}

      {/* checkpoints + costs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {visibleCheckpoints.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground"
              title={c.detail}
            >
              {c.state === "ok" ? (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              ) : c.state === "attention" ? (
                <AlertTriangle className="h-3 w-3 text-amber-400" />
              ) : c.state === "pending" ? (
                <Clock className="h-3 w-3 text-zinc-400" />
              ) : (
                <MinusCircle className="h-3 w-3 text-zinc-600" />
              )}
              {c.label}
            </span>
          ))}
        </div>
        {data.costs.video.spendMicroUsd > 0 && (
          <span
            className="text-xs text-foreground/80"
            title={
              data.costs.video.ceilingMicroUsd != null
                ? `This video's metered AI spend (the UsageRecord bridge), against its ${dollars(data.costs.video.ceilingMicroUsd)} ceiling`
                : "This video's metered AI spend (the UsageRecord bridge). Set a ceiling per project in Settings to cap it."
            }
          >
            {dollars(data.costs.video.spendMicroUsd)} on this video
            {data.costs.video.ceilingMicroUsd != null &&
              ` / ${dollars(data.costs.video.ceilingMicroUsd)} cap`}
          </span>
        )}
        {data.costs.totalCalls > 0 && (
          <span
            className="text-xs text-muted-foreground"
            title={`${data.costs.totalCalls} AI calls, ${data.costs.failedCalls} failed · ${topLanes}`}
          >
            {dollars(data.costs.totalMicroUsd)} org AI spend · {data.costs.totalCalls} calls (
            {data.costs.windowDays}d)
          </span>
        )}
      </div>

      {/* production history */}
      <div className="border-t border-white/8 pt-2">
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronDown className={`h-3 w-3 transition-transform ${showHistory ? "" : "-rotate-90"}`} />
          Production history · {data.history.length} events
        </button>
        {history.length > 0 && (
          <div className="mt-1.5 max-h-48 space-y-0.5 overflow-y-auto tf-scroll-bar pr-1">
            {history.map((h) => (
              <div key={h.id} className="flex items-start gap-2 text-xs leading-relaxed">
                <span
                  className={`mt-1 h-1 w-1 rounded-full shrink-0 ${
                    h.level === "warn" || h.level === "error" ? "bg-amber-400" : "bg-zinc-600"
                  }`}
                />
                <span className="text-zinc-400 min-w-0 flex-1">{h.message}</span>
                <span className="text-xs text-zinc-600 shrink-0">{timeAgo(h.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
