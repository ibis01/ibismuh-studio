"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAppStore } from "@/lib/store";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  StatCard,
  ErrorState,
  RetryButton,
  StatusBadge,
  timeAgo,
  formatDuration,
  compactNumber,
  Sparkline,
  TrendDelta,
} from "@/components/ibismuh/shared";
import { AttentionPanel } from "@/components/ibismuh/attention-panel";
import type { StatsDTO, VideoDTO } from "@/lib/ibismuh/types";
import {
  Film,
  Rocket,
  Clapperboard,
  Wand2,
  FileText,
  Mic,
  Image as ImageIcon,
  Radio,
  ArrowRight,
  Eye,
  Heart,
  MessageCircle,
  Radar,
  PlayCircle,
  CheckCircle2,
  TriangleAlert,
  Workflow,
} from "lucide-react";

const STAGE_ICONS: Record<string, typeof FileText> = {
  create: Wand2,
  script: FileText,
  voiceover: Mic,
  thumbnail: ImageIcon,
  publish: Rocket,
  ready: Rocket,
  channel: Radio,
};

/** Quick-start chips — one tap pre-fills the Create brief (T-4.2). */
const QUICK_TOPICS = [
  "Why the ocean has two layers that never mix",
  "The bankruptcy that built Las Vegas",
  "5 sleep experiments that went too far",
  "How container ships broke global trade",
];

export function DashboardView() {
  const refreshKey = useAppStore((s) => s.refreshKey);
  const setView = useAppStore((s) => s.setView);
  const setPrefillTopic = useAppStore((s) => s.setPrefillTopic);
  const setFocusVideoId = useAppStore((s) => s.setFocusVideoId);
  const [stats, setStats] = useState<StatsDTO | null>(null);
  const [videos, setVideos] = useState<VideoDTO[]>([]);
  // R2 — failure is not emptiness: videosData === null means the recent-
  // projects fetch FAILED (non-2xx or non-JSON), which must never read as
  // "no projects yet" downstream (quick-start chips / section omission).
  const [videosFailed, setVideosFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // S60: the two loads degrade independently. The old blind Promise.all
    // with r.json() turned ANY non-JSON response (an empty-bodied 500 from
    // a route that crashed) into a rejected chain — a failing /api/videos
    // blanked the whole dashboard as "the stats service did not respond"
    // even with a healthy stats payload in hand. Each fetch now guards its
    // own ok + JSON parse; the error card means STATS specifically failed.
    const getJson = (r: Response) => (r.ok ? r.json().catch(() => null) : null);
    Promise.all([
      fetch("/api/stats").then(getJson).catch(() => null),
      fetch("/api/videos?limit=6").then(getJson).catch(() => null),
    ]).then(([statsData, videosData]) => {
      if (!cancelled) {
        setStats(statsData?.stats ?? null);
        setVideos(videosData?.videos ?? []);
        setVideosFailed(videosData === null);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (loading && !stats) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl bg-white/5" />
          ))}
        </div>
        <div className="grid lg:grid-cols-5 gap-4">
          <Skeleton className="h-72 rounded-2xl bg-white/5 lg:col-span-3" />
          <Skeleton className="h-72 rounded-2xl bg-white/5 lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (!stats) {
    // R2 — failure is not emptiness: the dashboard's designed failure state
    // (the message stays honest — stats specifically did not respond).
    return (
      <ErrorState
        icon={Wand2}
        title="Could not load the dashboard"
        message="The stats service did not respond. Your projects and their progress are unaffected — retry when the service is back."
        retry={
          // The retry must actually reset the load: setLoading(true) puts the
          // skeleton back up while the refetch flies, instead of leaving the
          // error card frozen on screen with no feedback.
          <RetryButton
            onClick={() => {
              setLoading(true);
              useAppStore.getState().bumpRefresh();
            }}
          />
        }
      />
    );
  }

  const pipelineData = [
    { label: "Draft", value: stats.byStatus["draft"] ?? 0, cls: "bg-zinc-400" },
    {
      label: "Scripted",
      value: stats.byStatus["scripted"] ?? 0,
      cls: "bg-amber-400",
    },
    {
      label: "Voiced",
      value: stats.byStatus["voiced"] ?? 0,
      cls: "bg-sky-400",
    },
    {
      label: "Ready",
      value: stats.byStatus["ready"] ?? 0,
      cls: "bg-emerald-400",
    },
    {
      label: "Published",
      value: stats.byStatus["published"] ?? 0,
      cls: "bg-primary",
    },
  ];
  const maxPipeline = Math.max(1, ...pipelineData.map((p) => p.value));
  const chartTotal = stats.perDay.reduce((acc, d) => acc + d.count, 0);

  // "Continue where you left off" — the most recent video still in flight
  // (T-4.2). Published/failed videos are done; everything else is resumable.
  const continueVideo =
    videos.find(
      (v) => v.status !== "published" && v.status !== "failed" && v.status !== "ready"
    ) ?? null;
  const perf = stats.performance;

  const openVideo = (id: string) => {
    setFocusVideoId(id);
    setView("workspace");
  };

  // R2 — the recent-projects retry actually re-runs the load: the flag reset
  // (setLoading(true)) plus the refresh bump re-enter the fetch effect, so a
  // failed list can always recover without leaving the page.
  const retryVideos = () => {
    setLoading(true);
    useAppStore.getState().bumpRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Quick-start hero (T-4.2) — actions + one-tap topic chips */}
      <Card className="glass rounded-2xl overflow-hidden relative">
        <div className="absolute inset-0 bg-grid opacity-60" aria-hidden="true" />
        {/* A4 — the two-hue wash: cyan light from the top-right, blue from
            the bottom-left; the content sits in the lit middle. */}
        <div
          className="tf-aurora tf-aurora-cyan -top-28 -right-14 h-64 w-72"
          aria-hidden="true"
        />
        <div
          className="tf-aurora tf-aurora-blue -bottom-32 -left-16 h-64 w-80"
          aria-hidden="true"
        />
        <div className="relative p-5 sm:p-7">
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/15 px-3 py-1 text-xs font-medium text-cyan-100">
                <span className="animate-pulse-dot h-1.5 w-1.5 rounded-full bg-primary" />
                Studio ready
              </div>
              <h2 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-tight">
                Bring an idea in. Leave with a{" "}
                <span className="text-gradient">finished video</span>.
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-lg leading-relaxed">
                You direct the production — AI assists with scripts, scenes,
                narration and packaging. Every important step stays yours to
                approve.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <Button
                onClick={() => setView("create")}
                size="lg"
                className="bg-brand-gradient hover:opacity-90 font-semibold glow-brand"
              >
                <Wand2 className="h-4.5 w-4.5" />
                Start a new project
              </Button>
              <Button
                onClick={() => setView("research")}
                size="lg"
                variant="outline"
                className="border-white/15"
              >
                <Radar className="h-4.5 w-4.5" />
                Find your next topic
              </Button>
            </div>
          </div>
          {/* One-tap starts — prefill the guided brief (wired in T-4.3).
              R2: gated on the AUTHORITATIVE empty-studio signal AND on the
              videos fetch having actually succeeded — a failed recent-
              projects load must not advertise "start in one tap" as if the
              user had no projects. */}
          {stats.total === 0 && !videosFailed && (
            <div className="mt-4 pt-3.5 border-t border-white/8">
              <p className="tf-kicker mb-2.5">Start in one tap</p>
              <div className="flex flex-wrap gap-2">
                {QUICK_TOPICS.map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      setPrefillTopic(t);
                      setView("create");
                    }}
                    className="tf-focusable text-left text-xs rounded-full border border-white/12 bg-white/4 hover:bg-white/8 hover:border-white/20 px-3.5 py-2 text-white/80 hover:text-white transition-colors"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Workspace adjudication (G2): / is the canonical studio. The
          additive planner-pipeline surface at /studio stays reachable from
          exactly ONE quiet, honestly-labeled entry — never from the nav,
          which would present a preview as canonical. */}
      <Link
        href="/studio"
        className="group flex items-center gap-2.5 rounded-xl border border-white/8 bg-white/3 px-4 py-2.5 text-xs text-white/60 hover:text-white hover:border-white/16 hover:bg-white/6 transition-colors tf-focusable"
        aria-label="Open the planner pipeline preview workspace — an additive surface, not the main studio"
      >
        <Workflow className="h-3.5 w-3.5 shrink-0 text-white/50 group-hover:text-white/80 transition-colors" aria-hidden="true" />
        <span className="min-w-0">
          <span className="font-medium">Planner pipeline preview</span>
          <span className="mx-1.5 text-white/30" aria-hidden="true">—</span>
          the alternate six-lane pipeline workspace; the main studio stays here.
        </span>
        <ArrowRight className="h-3 w-3 shrink-0 ml-auto text-white/40 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
      </Link>

      {/* KPI row (T-4.2) — published + failed finally surfaced. An EMPTY
          studio skips the four zeros (the hero + first-production panel
          carry the moment); counts appear with the first project. */}
      {(stats.total > 0 || stats.inPipeline > 0) && (
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          icon={Film}
          label="Total projects"
          value={String(stats.total)}
          sub={`${stats.channels} channel${stats.channels === 1 ? "" : "s"} connected`}
          accent
        />
        <StatCard
          icon={Clapperboard}
          label="In production"
          value={String(stats.inPipeline)}
          sub="Script / scenes / voice"
        />
        <StatCard
          icon={Rocket}
          label="Ready to upload"
          value={String(stats.ready)}
          sub="Packaged & waiting"
        />
        <StatCard
          icon={CheckCircle2}
          label="Published"
          value={String(stats.published)}
          sub={
            stats.failed > 0
              ? `${stats.failed} failed — check Library`
              : "Live on YouTube"
          }
        />
      </div>
      )}

      {/* Performance strip (T-4.2) — real YouTube numbers from VideoStat */}
      {perf && perf.syncedVideos > 0 && (
        <Card className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="font-semibold flex items-center gap-2">
                <Eye className="h-4 w-4 text-primary" />
                Channel Performance
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Across {perf.syncedVideos} synced video
                {perf.syncedVideos === 1 ? "" : "s"} · YouTube Data API
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setView("analytics")}
            >
              Full analytics
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-center gap-3.5">
              <Sparkline values={perf.viewsSeries} width={84} height={30} />
              <div className="min-w-0">
                <p className="text-2xl font-bold tf-num tracking-tight">
                  {compactNumber(perf.views)}
                </p>
                <div className="flex items-center gap-2">
                  <p className="text-xs text-muted-foreground">Total views</p>
                  <TrendDelta value={perf.viewsDelta7d} />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-rose-500/12 border border-rose-500/25 flex items-center justify-center shrink-0">
                <Heart className="h-4.5 w-4.5 text-rose-300" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold tf-num tracking-tight">
                  {compactNumber(perf.likes)}
                </p>
                <p className="text-xs text-muted-foreground">Likes</p>
              </div>
            </div>
            <div className="flex items-center gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
                <MessageCircle className="h-4.5 w-4.5 text-sky-300" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold tf-num tracking-tight">
                  {compactNumber(perf.comments)}
                </p>
                <p className="text-xs text-muted-foreground">Comments</p>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Needs attention + generating now (Mission Control audit points) */}
      <AttentionPanel />

      {/* Continue where you left off (T-4.2) */}
      {continueVideo && (
        <Card className="glass rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="h-11 w-11 rounded-xl bg-primary/12 border border-primary/25 flex items-center justify-center shrink-0">
            <PlayCircle className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="tf-kicker">Continue where you left off</p>
            <p className="text-sm font-medium truncate mt-1">
              {continueVideo.title || continueVideo.topic}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {continueVideo.status} · {continueVideo.sceneCount
                ? `${continueVideo.sceneCount} scenes · `
                : ""}
              updated {timeAgo(continueVideo.updatedAt ?? continueVideo.createdAt)}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-white/15 shrink-0"
            onClick={() => openVideo(continueVideo.id)}
          >
            Resume production
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Card>
      )}

      {stats.total === 0 && chartTotal === 0 && stats.inPipeline === 0 ? (
        /* A4 — a designed empty studio instead of two charts of zeros: one
           inviting panel that points at the first production. The interior
           carries the production rail (the "runs on rails" promise, drawn)
           so the panel reads as a designed surface, not a void waiting for
           content (the 2026-12 layout review's interior dead-space finding). */
        <Card className="glass rounded-2xl px-6 py-6 sm:py-7 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="tf-aurora tf-aurora-cyan -top-24 right-0 h-56 w-72"
          />
          <div className="relative flex flex-col items-center text-center">
            <div className="h-12 w-12 rounded-2xl bg-brand-gradient glow-brand flex items-center justify-center">
              <Clapperboard className="h-6 w-6 text-white" />
            </div>
            <h3 className="mt-4 text-lg font-semibold tracking-tight">
              Your first production starts here
            </h3>
            <p className="text-sm text-muted-foreground mt-2 max-w-md leading-relaxed">
              Script, scenes, narration and packaging run on rails — you
              approve every step. Charts and pipeline stats light up as soon
              as the first project exists.
            </p>
            {/* The rail itself — the five stages every project rides */}
            <ol className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-2.5 w-full max-w-2xl">
              {[
                { id: "create", label: "Brief" },
                { id: "script", label: "Script" },
                { id: "voiceover", label: "Voice" },
                { id: "thumbnail", label: "Scenes" },
                { id: "publish", label: "Ship" },
              ].map((s, i, arr) => {
                const StageIcon = STAGE_ICONS[s.id] ?? FileText;
                return (
                  <li key={s.id} className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/4 px-3 py-1.5 text-xs text-white/75">
                      <StageIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {s.label}
                    </span>
                    {i < arr.length - 1 && (
                      <ArrowRight
                        className="h-3 w-3 text-white/30"
                        aria-hidden="true"
                      />
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
              <Button
                onClick={() => setView("create")}
                className="bg-brand-gradient hover:opacity-90 font-semibold"
              >
                <Wand2 className="h-4 w-4" />
                Start the first one
              </Button>
              <Button
                onClick={() => setView("research")}
                variant="outline"
                className="border-white/15"
              >
                <Radar className="h-4 w-4" />
                Find a topic first
              </Button>
            </div>
          </div>
        </Card>
      ) : (
      <div className="grid lg:grid-cols-5 gap-4 items-start">
        {/* 2026-12 density law — natural heights; the h-full stretch left a
            phantom void under the bars whenever the pipeline column ran taller. */}
        {/* Production chart */}
        <Card className="glass rounded-2xl p-5 lg:col-span-3 flex flex-col">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold">Production Volume</h3>
              <p className="text-xs text-muted-foreground">
                Videos created · last 7 days
              </p>
            </div>
          </div>
          {chartTotal === 0 ? (
            <div className="mt-4 h-36 rounded-xl border border-dashed border-white/12 bg-white/[0.02] flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-medium">No projects yet</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed max-w-xs">
                Your first production will chart here, day by day.
              </p>
            </div>
          ) : (
          <div
            className="mt-4 h-44 flex items-end gap-2 sm:gap-3"
            role="img"
            aria-label={`Bar chart of videos created per day over the last 7 days: ${stats.perDay
              .map((d) => `${d.day} ${d.count}`)
              .join(", ")}`}
          >
            {stats.perDay.map((d) => {
              const max = Math.max(1, ...stats.perDay.map((x) => x.count));
              const h = Math.max(6, Math.round((d.count / max) * 100));
              return (
                <div
                  key={d.day}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 min-w-0 group"
                  title={`${d.day}: ${d.count} video${d.count === 1 ? "" : "s"}`}
                >
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {d.count > 0 ? d.count : ""}
                  </span>
                  <div className="flex-1 w-full max-w-12 flex items-end">
                    <div
                      className="w-full rounded-t-lg bg-gradient-to-t from-primary/80 to-primary/30 transition-all duration-500 group-hover:from-primary group-hover:to-primary/50"
                      style={{
                        height: `${h}%`,
                        opacity: d.count > 0 ? 1 : 0.12,
                      }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground truncate">
                    {d.day}
                  </span>
                </div>
              );
            })}
          </div>
          )}
        </Card>

        {/* Pipeline breakdown */}
        <Card className="glass rounded-2xl p-5 lg:col-span-2 flex flex-col">
          <h3 className="font-semibold">Production pipeline</h3>
          <p className="text-xs text-muted-foreground">
            Where your projects currently sit
          </p>
          <ul className="mt-4 space-y-3.5">
            {pipelineData.map((p) => (
              <li key={p.label}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-muted-foreground">{p.label}</span>
                  <span className="font-semibold tabular-nums">{p.value}</span>
                </div>
                <div className="h-2 rounded-full bg-white/6 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${p.cls} transition-all duration-500`}
                    style={{
                      width: `${Math.max((p.value / maxPipeline) * 100, p.value > 0 ? 4 : 0)}%`,
                    }}
                  />
                </div>
              </li>
            ))}
            {stats.failed > 0 && (
              <li>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-red-300/90">Failed</span>
                  <span className="font-semibold tabular-nums text-red-300">
                    {stats.failed}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/6 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-red-400/80 transition-all duration-500"
                    style={{ width: `${(stats.failed / maxPipeline) * 100}%` }}
                  />
                </div>
              </li>
            )}
          </ul>
          {stats.failed > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-4 text-red-300 hover:text-red-200 hover:bg-red-500/10 self-start"
              onClick={() => setView("library")}
            >
              Review failed videos
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </Card>
      </div>
      )}

      {/* Recent projects (T-4.2) — clickable, thumbnail-first. R2: a failed
          fetch is not an empty list — the section stays visible with a
          truthful inline error and a working retry, instead of silently
          omitting itself (which read as "no projects yet"). */}
      {videosFailed ? (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold">Recent Projects</h3>
              <p className="text-xs text-muted-foreground">
                Pick up any production — click to open
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setView("library")}
            >
              All projects
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <Card className="glass rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-red-500/12 border border-red-500/25 flex items-center justify-center shrink-0">
                <TriangleAlert className="h-4.5 w-4.5 text-red-300" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Could not load recent projects</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  The projects list did not arrive — this is not an empty studio. Your projects are safe in the Library.
                </p>
              </div>
              <RetryButton onClick={retryVideos} />
            </div>
          </Card>
        </div>
      ) : videos.length > 0 ? (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold">Recent Projects</h3>
              <p className="text-xs text-muted-foreground">
                Pick up any production — click to open
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setView("library")}
            >
              All projects
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {videos.slice(0, 6).map((v) => (
              <button
                key={v.id}
                onClick={() => openVideo(v.id)}
                className="tf-focusable tf-card tf-card-hover text-left overflow-hidden group"
              >
                <div className="relative aspect-video bg-white/4 overflow-hidden">
                  {v.hasThumbnail ? (
                    <img
                      src={`/api/videos/${v.id}/thumbnail`}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-primary/15 via-transparent to-white/5 flex items-center justify-center">
                      <Film className="h-7 w-7 text-white/15" />
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/70 to-transparent" />
                  <div className="absolute bottom-2 left-2.5 flex items-center gap-2">
                    <StatusBadge status={v.status} />
                    {v.videoDuration ? (
                      <span className="tf-num text-xs text-white/85 px-1.5 py-0.5 rounded bg-black/55">
                        {formatDuration(v.videoDuration)}
                      </span>
                    ) : null}
                  </div>
                  {v.stats?.views ? (
                    <span className="tf-num absolute top-2 right-2 flex items-center gap-1 text-xs text-white/85 px-1.5 py-0.5 rounded bg-black/55">
                      <Eye className="h-3 w-3" />
                      {compactNumber(v.stats.views)}
                    </span>
                  ) : null}
                </div>
                <div className="p-3.5">
                  <p className="text-sm font-medium leading-snug line-clamp-1">
                    {v.title || v.topic}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {v.niche} · {timeAgo(v.createdAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Activity feed — rows drill into the video (T-4.2) */}
      <Card className="glass rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold">Recent Activity</h3>
            <p className="text-xs text-muted-foreground">
              Latest studio events
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => setView("library")}
          >
            All projects
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        {stats.recent.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-4">
            Nothing yet — start your first project to see the studio in action.
          </p>
        ) : (
          <div className="mt-4 max-h-80 overflow-y-auto tf-scroll-bar pr-1">
            <ul className="space-y-1">
              {stats.recent.map((a) => {
                const Icon = STAGE_ICONS[a.stage] ?? Wand2;
                const isError = a.level === "error";
                const videoId = a.videoId;
                const inner = (
                  <>
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isError
                          ? "bg-red-500/15 text-red-300"
                          : "bg-white/6 text-muted-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug">{a.message}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {a.stage} · {timeAgo(a.createdAt)}
                      </p>
                    </div>
                    {videoId && (
                      <ArrowRight className="h-3.5 w-3.5 text-white/25 shrink-0 mt-1.5" />
                    )}
                  </>
                );
                return (
                  <li key={a.id}>
                    {videoId ? (
                      <button
                        onClick={() => openVideo(videoId)}
                        className="tf-focusable w-full flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-white/4 transition-colors text-left"
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className="flex items-start gap-3 rounded-xl px-3 py-2.5">
                        {inner}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}
