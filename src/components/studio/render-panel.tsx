"use client";

// render-panel.tsx — the Pipeline tab: prep actions (assets + narration with
// lane-aware gating), the render job state machine, stage list, progress, and
// the events log. Live updates come from the studio-app query polling.

import { useEffect, useRef, useState } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  Circle,
  CircleDot,
  Download,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ProjectState, StageRunStatus } from "@/lib/ibismuh/api-dto";
import { ApiClientError, generateAssets, generateNarration, getStudioMusic, getStudioStorySound, renderAction } from "./api-client";
import { StudioStorySoundPanel, studioSoundQueryKey, studioSoundSaveKey } from "./studio-story-sound-panel";
import { StudioMusicPanel, studioMusicQueryKey, studioMusicSaveKey } from "./studio-music-panel";

const IMAGE_LANES = new Set(["classic", "story", "character"]);
const ACTIVE_JOB_STATES = new Set(["queued", "leased", "running", "validating", "retry", "retryable-failure"]);

const STATE_STEPS = ["queued", "leased", "running", "validating", "ready"] as const;

function StageStatusIcon({ status }: { status: StageRunStatus }) {
  switch (status) {
    case "running":
      return <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" aria-hidden />;
    case "cache-hit":
      return <SkipForward className="h-3.5 w-3.5 text-amber-400" aria-hidden />;
    case "done":
      return <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden />;
    case "skipped":
      return <X className="h-3.5 w-3.5 text-zinc-500" aria-hidden />;
    case "failed":
      return <X className="h-3.5 w-3.5 text-red-400" aria-hidden />;
    default:
      return <Circle className="h-3.5 w-3.5 text-zinc-600" aria-hidden />;
  }
}

interface RenderPanelProps {
  state: ProjectState;
}

export function RenderPanel({ state }: RenderPanelProps) {
  const queryClient = useQueryClient();
  const lane = state.project.lane;
  const job = state.job;
  const [captionChoice, setCaptionChoice] = useState<{ projectId: string; mode: "clean" | "burned" } | null>(null);
  const captionMode = captionChoice?.projectId === state.project.id ? captionChoice.mode : job?.captionMode ?? "burned";
  const active = job ? ACTIVE_JOB_STATES.has(job.state) : false;
  const musicQuery = useQuery({
    queryKey: studioMusicQueryKey(state.project.id),
    queryFn: ({ signal }) => getStudioMusic(state.project.id, signal),
    enabled: lane === "story",
  });
  const musicSaving = useIsMutating({ mutationKey: studioMusicSaveKey(state.project.id) }) > 0;
  const musicState = musicQuery.data;
  const soundQuery = useQuery({queryKey:studioSoundQueryKey(state.project.id),queryFn:({signal})=>getStudioStorySound(state.project.id,signal),enabled:lane==="story"});
  const soundSaving = useIsMutating({mutationKey:studioSoundSaveKey(state.project.id)})>0;
  const soundState = soundQuery.data;
  const soundBlocked = lane==="story"&&(!soundState||soundQuery.isError||soundState.stale||soundSaving);
  const soundFingerprintChanged = lane==="story"&&soundState&&!soundQuery.isError&&(soundState.stale||(job?.soundMixFingerprint??null)!==soundState.selection.fingerprint);
  const musicBlocked = lane === "story" && (!musicState || musicQuery.isError || musicState.stale || musicSaving);
  const previousStoryExport = lane === "story" && state.planRevision?.laneScenes.some(s => s.storyBoundary !== undefined) && job?.planFingerprint !== state.planRevision?.fingerprint;
  const musicFingerprintChanged = lane === "story" && musicState && !musicQuery.isError && (musicState.stale || (job?.musicMixFingerprint ?? null) !== musicState.selection.fingerprint);
  // Background approval is bound to the plan, narration and content policy.
  // Re-check if a normal project refresh observes any of those changing.
  const identity = `${state.project.id}:${state.planRevision?.id ?? ""}:${state.planRevision?.fingerprint ?? ""}:${state.audioReceipt?.sourceHash ?? ""}:${state.project.contentPolicy ?? ""}`;
  const lastIdentity = useRef(identity);
  const mediaIdentity=JSON.stringify(state.assets.map(a=>[a.id,a.contentHash,a.sceneRef]));
  const previousMediaIdentity=useRef(mediaIdentity);
  useEffect(()=>{if(previousMediaIdentity.current!==mediaIdentity&&lane==="story")void queryClient.invalidateQueries({queryKey:studioSoundQueryKey(state.project.id)});previousMediaIdentity.current=mediaIdentity;},[mediaIdentity,lane,queryClient,state.project.id]);
  useEffect(() => {
    if (lastIdentity.current !== identity && lane === "story") { void queryClient.invalidateQueries({ queryKey: studioMusicQueryKey(state.project.id) }); void queryClient.invalidateQueries({queryKey:studioSoundQueryKey(state.project.id)}); }
    lastIdentity.current = identity;
  }, [identity, lane, queryClient, state.project.id]);


  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["project", state.project.id] });
    await queryClient.invalidateQueries({ queryKey: ["projects"] });
    if (lane === "story") { await queryClient.invalidateQueries({ queryKey: studioMusicQueryKey(state.project.id) }); await queryClient.invalidateQueries({queryKey:studioSoundQueryKey(state.project.id)}); }
  };

  const assetsMutation = useMutation({
    mutationFn: () => generateAssets(state.project.id),
    onSuccess: (data) => {
      toast.success("Assets generated", {
        description: `${data.assets.filter((a) => a.kind === "image").length} image asset(s) bound to the plan.`,
      });
      void invalidate();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) toast.error(err.message, { description: err.detail });
      else toast.error("Asset generation failed", { description: String(err) });
    },
  });

  const narrationMutation = useMutation({
    mutationFn: () => generateNarration(state.project.id),
    onSuccess: (data) => {
      toast.success("Narration generated", {
        description: `Measured ${data.audioReceipt.durationMs}ms of audio (${data.audioReceipt.sentenceSpans.length} sentence spans).`,
      });
      void invalidate();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) toast.error(err.message, { description: err.detail });
      else toast.error("Narration generation failed", { description: String(err) });
    },
  });

  const renderMutation = useMutation({
    mutationFn: (action: "start" | "cancel" | "resume" | "retry") => renderAction(state.project.id, { action, ...(lane === "story" && action === "start" ? { captionMode } : {}) }),
    onSuccess: (data, action) => {
      toast.success(`Render ${action === "start" ? "started" : action}`, { description: `Job ${data.job.id} — state ${data.job.state}.` });
      void invalidate();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) toast.error(err.message, { description: err.detail });
      else toast.error("Render action failed", { description: String(err) });
    },
  });

  const busy = assetsMutation.isPending || narrationMutation.isPending || renderMutation.isPending || musicSaving || soundSaving;
  const lastEvents = state.events.slice(0, 12);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      {/* prep actions */}
      <Card className="studio-panel border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-zinc-200">Prep — provider passes</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {IMAGE_LANES.has(lane) ? (
            <Button
              variant="outline"
              className="h-11 gap-1.5 border-input"
              disabled={busy}
              onClick={() => assetsMutation.mutate()}
              aria-label="Generate scene art with the image provider"
            >
              {assetsMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <ImageIcon className="h-4 w-4" aria-hidden />
              )}
              {assetsMutation.isPending ? "Generating art…" : "Generate assets"}
            </Button>
          ) : (
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex h-11 items-center gap-1.5 rounded-md border border-dashed border-input px-3 text-sm text-zinc-500 cursor-help">
                    <ImageOff aria-hidden className="h-4 w-4" />
                    image-free lane
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  This lane renders from vectors and typography — no image provider is used, so there is nothing to generate.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          <Button
            variant="outline"
            className="h-11 gap-1.5 border-input"
            disabled={busy}
            onClick={() => narrationMutation.mutate()}
            aria-label="Generate narration audio with the voice provider"
          >
            {narrationMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : state.narrationAssetId ? (
              <Volume2 className="h-4 w-4" aria-hidden />
            ) : (
              <Mic className="h-4 w-4" aria-hidden />
            )}
            {narrationMutation.isPending ? "Synthesizing…" : state.narrationAssetId ? "Regenerate narration" : "Generate narration"}
          </Button>

          {state.narrationAssetId && state.audioReceipt && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs text-zinc-400 tf-num">
              measured {state.audioReceipt.durationMs}ms · {state.audioReceipt.sentenceSpans.length} sentences
            </span>
          )}
        </CardContent>
      </Card>

      {lane === "story" && <StudioMusicPanel key={state.project.id} projectId={state.project.id}
        state={musicState} loading={musicQuery.isPending} error={musicQuery.isError} disabled={active || busy}
        reload={() => void musicQuery.refetch()} ambienceOn={soundState?.selection.mode==="scenes"} />}
      {lane==="story"&&<StudioStorySoundPanel key={`${state.project.id}:${state.planRevision?.id??"none"}`} id={state.project.id} state={soundState} loading={soundQuery.isPending} error={soundQuery.isError} disabled={active||busy} reload={()=>void soundQuery.refetch()} planRevisionId={state.planRevision?.id??null} planFingerprint={state.planRevision?.fingerprint??null} musicFingerprint={musicState?.selection.fingerprint??null} musicReady={!!musicState&&!musicQuery.isError&&!musicState.stale}/>}

      {/* render controls */}
      <Card className="studio-panel border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-zinc-200">Render job</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {/* state machine steps */}
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Job state machine">
            {STATE_STEPS.map((step, i) => {
              const current = job?.state === step;
              const passed =
                job != null &&
                STATE_STEPS.findIndex((s) => s === job.state) > i &&
                !["retryable-failure", "quality-failure", "needs-repair", "failed", "cancelled"].includes(job.state);
              return (
                <span key={step} className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2.5 py-1 text-xs tf-mono ${
                      current
                        ? "border-primary bg-primary/15 text-primary"
                        : passed
                          ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-400"
                          : "border-border bg-background/60 text-zinc-500"
                    }`}
                  >
                    {step}
                  </span>
                  {i < STATE_STEPS.length - 1 && <span className="text-zinc-700" aria-hidden>→</span>}
                </span>
              );
            })}
            {job && ["retryable-failure", "quality-failure", "needs-repair", "failed", "cancelled"].includes(job.state) && (
              <span className="rounded-full border border-red-800/60 bg-red-950/40 px-2.5 py-1 text-xs text-red-300 tf-mono">
                {job.state}
                {job.failureClass ? ` · ${job.failureClass}` : ""}
              </span>
            )}
            {!job && <span className="text-xs text-zinc-500">no render job yet</span>}
          </div>

          {/* progress */}
          {job && active && (
            <div className="grid gap-1">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>{job.label ?? "working…"}</span>
                <span className="tf-num">{Math.round((job.progress ?? 0) * 100)}%</span>
              </div>
              <Progress value={(job.progress ?? 0) * 100} className="h-2 bg-accent" aria-label="Render progress" />
            </div>
          )}
          {job && !active && job.label && <p className="text-xs text-zinc-500">{job.label}</p>}
          {job?.failureDetail && (
            <p className="rounded border border-red-900/50 bg-red-950/30 px-2.5 py-1.5 text-[12px] text-red-200">
              {job.failureDetail}
            </p>
          )}

          {lane === "story" && (
            <label className="flex min-h-11 items-center gap-2 rounded border border-input px-3 py-2 text-sm text-zinc-200">
              <input type="checkbox" className="h-5 w-5 accent-primary" aria-label="Burn visible captions into MP4" checked={captionMode === "burned"} disabled={active || busy}
                onChange={(e) => setCaptionChoice({ projectId: state.project.id, mode: e.target.checked ? "burned" : "clean" })} />
              <span>Burn visible captions into MP4 <span className="block text-xs text-zinc-400">Uncheck for a clean video; SRT remains available either way.</span></span>
            </label>
          )}
          {soundBlocked&&!active&&<p className="text-xs text-amber-300">Verify or update saved scene ambience before rendering.</p>}
          {musicBlocked && !active && <p className="text-xs text-amber-300">Verify or update the saved music approval before rendering.</p>}
          {/* controls */}
          <div className="flex flex-wrap gap-2">
            <Button
              className="h-11 gap-1.5 bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
              disabled={!state.planRevision || active || busy || musicBlocked || soundBlocked}
              onClick={() => renderMutation.mutate("start")}
              aria-label="Start render"
            >
              {renderMutation.isPending && renderMutation.variables === "start" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Play className="h-4 w-4" aria-hidden />
              )}
              Start render
            </Button>
            <Button
              variant="outline"
              className="h-11 border-input"
              disabled={!active || busy}
              onClick={() => renderMutation.mutate("cancel")}
              aria-label="Cancel render — completed stages are preserved"
            >
              <X className="mr-1.5 h-4 w-4" aria-hidden />
              Cancel
            </Button>
            <Button
              variant="outline"
              className="h-11 border-input"
              disabled={!job || (job.state !== "cancelled" && job.state !== "needs-repair") || busy || musicBlocked || soundBlocked}
              onClick={() => renderMutation.mutate("resume")}
              aria-label="Resume render from preserved stages"
            >
              <SkipForward className="mr-1.5 h-4 w-4" aria-hidden />
              Resume
            </Button>
            <Button
              variant="outline"
              className="h-11 border-input"
              disabled={!job || (job.state !== "retryable-failure" && job.state !== "failed") || busy || musicBlocked || soundBlocked}
              onClick={() => renderMutation.mutate("retry")}
              aria-label="Retry the render job"
            >
              <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden />
              Retry
            </Button>
          </div>
          {job && job.retryCount > 0 && (
            <p className="text-xs text-zinc-500 tf-num">retry count: {job.retryCount}</p>
          )}
        </CardContent>
      </Card>

      {/* ADR 0002 — the live artifact: ready means a validated, checksummed,
          durably-stored MP4 exists. Truthful labels: play and download are
          delivery of the REAL artifact, never a preview. */}
      {job && job.state === "ready" && job.artifact && (
        <Card className="studio-panel border-emerald-900/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-sm text-emerald-300">
              <CircleDot className="h-3.5 w-3.5" aria-hidden />
              {previousStoryExport ? "Previous revision artifact — validated & stored" : "Production artifact — validated & stored"}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2.5">
            {previousStoryExport && <p role="status" className="rounded border border-amber-800/60 bg-amber-950/20 p-2 text-xs text-amber-300">This export belongs to a previous plan. Re-render to deliver the current transition choices.</p>}
            {soundFingerprintChanged&&<p role="status" className="rounded border border-amber-800/60 bg-amber-950/20 p-2 text-xs text-amber-300">This validated export has a previous scene sound approval. Start a new render for the current ambience.</p>}
            {musicFingerprintChanged && <p role="status" className="rounded border border-amber-800/60 bg-amber-950/20 p-2 text-xs text-amber-300">This is a previous validated export. Its audio approval is not the current project selection; start a new render for the updated soundtrack.</p>}
            {lane === "story" && (!musicState || musicQuery.isError) && <p className="text-xs text-zinc-400">Current music approval could not be verified against this saved artifact.</p>}
            <div className="flex flex-wrap gap-2">
              <Button asChild className="h-11 gap-1.5 bg-emerald-600 font-semibold text-white hover:bg-emerald-500">
                <a href={`/api/projects/${state.project.id}/artifact`} target="_blank" rel="noreferrer" aria-label="Play the validated render artifact">
                  <Play className="h-4 w-4" aria-hidden />
                  Play artifact
                </a>
              </Button>
              <Button asChild variant="outline" className="h-11 gap-1.5 border-emerald-800/70">
                <a
                  href={`/api/projects/${state.project.id}/artifact?download=1`}
                  download
                  aria-label="Download the validated render artifact"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  Download MP4
                </a>
              </Button>
            </div>
            <ul className="grid gap-0.5 text-xs text-zinc-400 tf-num" aria-label="Artifact metadata">
              <li>{job.artifact.width}×{job.artifact.height} @ {job.artifact.fps}fps · {job.artifact.container} ({job.artifact.videoCodec}/{job.artifact.audioCodec}) · {(job.artifact.durationMs / 1000).toFixed(1)}s</li>
              <li>{(job.artifact.bytes / 1024).toFixed(0)} KiB · sha256 {job.artifact.sha256.slice(0, 16)}…</li>
              <li className="text-zinc-500">renderer {job.artifact.rendererVersion} · validated {new Date(job.artifact.validatedAt).toLocaleString()}</li>
            </ul>
          </CardContent>
        </Card>
      )}
      {job && job.state === "ready" && !job.artifact && (
        <Card className="studio-panel border-amber-900/60">
          <CardContent className="pt-4">
            <p className="text-xs text-amber-300">
              This job is marked ready but carries no validated artifact (a pre-contract row). Re-run the render to produce a real, downloadable MP4.
            </p>
          </CardContent>
        </Card>
      )}

      {/* stage list */}
      <Card className="studio-panel border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-zinc-200">Stages</CardTitle>
        </CardHeader>
        <CardContent>
          {!job || job.stages.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No stage runs yet — stages appear here with their fingerprints once a render job starts (cache hits are declared,
              never hidden).
            </p>
          ) : (
            <ul className="grid gap-1.5">
              {job.stages.map((stage) => (
                <li key={stage.stage} className="flex items-center gap-2 rounded border border-border/80 bg-background/50 px-2 py-1.5">
                  <StageStatusIcon status={stage.status} />
                  <span className="text-[12px] text-zinc-200 tf-mono">{stage.stage}</span>
                  {stage.status === "cache-hit" && (
                    <span className="rounded-full border border-amber-700/60 bg-amber-950/40 px-1.5 py-0.5 text-xs uppercase tracking-wide text-amber-300">
                      cached
                    </span>
                  )}
                  {stage.status === "skipped" && (
                    <span className="rounded-full border border-input bg-card px-1.5 py-0.5 text-xs uppercase tracking-wide text-zinc-400">
                      skipped
                    </span>
                  )}
                  <TooltipProvider delayDuration={100}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="ml-auto text-xs text-zinc-500 tf-mono">{stage.fingerprint.slice(0, 10)}</span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-80 break-all tf-mono text-xs">
                        {stage.fingerprint}
                        {stage.detail ? <span className="block pt-1 text-zinc-400">{stage.detail}</span> : null}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* events log */}
      <Card className="studio-panel border-border">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm text-zinc-200">
            <CircleDot className="h-3.5 w-3.5 text-zinc-500" aria-hidden />
            Events
          </CardTitle>
        </CardHeader>
        <CardContent>
          {lastEvents.length === 0 ? (
            <p className="text-xs text-zinc-500">No events yet.</p>
          ) : (
            <div className="studio-scroll max-h-40 overflow-y-auto rounded border border-border/80 bg-background/70 p-2" role="log" aria-label="Pipeline events">
              {lastEvents.map((e) => (
                <p key={e.id} className="text-xs leading-relaxed tf-mono">
                  <span className="text-zinc-600">[{e.stage}]</span>{" "}
                  <span className={e.level === "error" ? "text-red-400" : e.level === "warn" ? "text-amber-400" : "text-zinc-400"}>
                    {e.message}
                  </span>
                </p>
              ))}
            </div>
          )}
          <p className="mt-2 flex items-center gap-1 text-xs text-zinc-600">
            <Download className="h-3 w-3" aria-hidden />
            The manifest export (QC & Delivery) carries the full event history.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
