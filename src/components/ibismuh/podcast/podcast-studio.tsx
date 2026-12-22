"use client";

import { useEditorGuard } from "../use-editor-guard";

// podcast/podcast-studio.tsx — THE PODCAST STUDIO (multi-engine S5).
//
// The podcast lane's Layer-1 workspace (WORKSPACE_COMPONENTS
// "podcast-studio"). The brief compiles CLIENT-SIDE through the engine's
// pure grammar (same module the server route and the battery read — ONE
// grammar, three readers) for the instant preview, and PERSISTS through
// POST /api/videos/<id>/podcast/plan, which writes the speaker turns +
// the compiled GraphicsDoc. Waveforms are REAL-AUDIO ONLY: the client
// preview shows the speaker cards without waves (declared); after the
// voiceover stage lands the WAVs, a re-compile decodes the standing audio
// and the waves appear (the bars ARE the audio).
//
// After the plan lands, the rest of the pipeline is UNTOUCHED: voiceover,
// then render (the doc rides the graphics lane — the shared-execution law).

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Mic, Sparkles, TriangleAlert } from "lucide-react";
import {
  compilePodcastPlan,
  parsePodcastBrief,
  podcastGraphicsDoc,
  podcastQualityReceipt,
  PodcastBriefError,
  type PodcastBrief,
  type PodcastPlan,
  type PodcastQualityReceipt,
} from "@/lib/ibismuh/podcast/grammar";
import type { GraphicsDoc } from "@/lib/ibismuh/graphics/types";
import { validateGraphicsDoc } from "@/lib/ibismuh/graphics/types";

export interface PodcastStudioProps {
  onOpenAudio?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  videoId: string;
  /** The video row's hasVideo — lets the surface show the standing render. */
  hasVideo: boolean;
  /** Called after an accepted plan write so the workspace refreshes the DTO. */
  onPlanQueued: () => void;
}

interface ReceiptShape {
  structure: { turns: number; speakers: string[]; hostOpens: boolean; hostCloses: boolean; alternating: boolean };
  waveform: { buckets: number; covered: number; declaredMissing: string[] };
  pacing: { turnMs: number[]; totalMs: number; violations: string[] };
  declared: string[];
}

const ASPECTS = ["16:9", "9:16", "1:1"] as const;

const inputCls =
  "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/30";
const labelCls = "text-xs font-medium text-muted-foreground";

/** Parse the segments textarea: one turn per line, "Speaker: line". */
function parseSegments(raw: string): Array<{ speaker: string; text: string }> {
  const rows: Array<{ speaker: string; text: string }> = [];
  for (const line of raw.split("\n")) {
    const m = /^\s*([^:]{1,40}):\s*(.+)$/.exec(line);
    if (m) rows.push({ speaker: m[1].trim(), text: m[2].trim() });
  }
  return rows;
}

export function PodcastStudio({ onOpenAudio, onDirtyChange, videoId, hasVideo, onPlanQueued }: PodcastStudioProps) {
  const [showTitle, setShowTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [speakersRaw, setSpeakersRaw] = useState("Host, Guest");
  const [segmentsRaw, setSegmentsRaw] = useState("");
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]>("16:9");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptShape | null>(null);
  const [standing, setStanding] = useState<{ rev: number; turns: number; waveforms: number } | null>(null);

  const [dirty, setDirty] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const [reload, setReload] = useState(0);
  const [legacy, setLegacy] = useState(false);
  useEditorGuard(dirty || busy, onDirtyChange);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/videos/${videoId}/podcast/plan`, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error("Could not load the latest plan.");
        const data = (await res.json()) as {
          rev: number; hasScenes?: boolean; turns?: number; waveformsReadable?: number;
          editor?: { brief: PodcastBrief; aspect: (typeof ASPECTS)[number] } | null;
        };
        if (controller.signal.aborted) return;
        if (data.editor) {
          const { brief, aspect: savedAspect } = data.editor;
          setShowTitle(brief.showTitle);
          setTopic(brief.topic);
          setSpeakersRaw(brief.speakers.join(", "));
          setSegmentsRaw(brief.segments?.map(row => row.speaker + ": " + row.text).join("\n") ?? "");
          setAspect(savedAspect);
          setDirty(false);
        }
        setLegacy(data.rev > 0 && !data.editor);
        setStanding({ rev: data.rev, turns: data.turns ?? 0, waveforms: data.waveformsReadable ?? 0 });
        setReceipt(null);
        setConflicted(false);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("Could not load the latest plan. Retry before saving.");
      }
    })();
    return () => controller.abort();
  }, [videoId, reload]);

type Preview =
  | { plan: PodcastPlan; receipt: PodcastQualityReceipt; doc: GraphicsDoc }
  | { briefError: string }
  | null;

  // THE INSTANT PREVIEW — the pure compile runs client-side. Waveforms are
  // REAL-AUDIO ONLY: the client has no WAVs, so the preview shows speaker
  // cards without waves and the receipt declares them missing (the honesty
  // law, visible).
  const preview = useMemo<Preview>(() => {
    const speakers = speakersRaw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (showTitle.trim().length === 0 || topic.trim().length === 0 || speakers.length < 2) return null;
    const segments = segmentsRaw.trim().length > 0 ? parseSegments(segmentsRaw) : undefined;
    if (segments && segments.length !== segmentsRaw.split("\n").filter(line => line.trim()).length)
      return { briefError: "Start every dialogue line with a speaker name followed by a colon and the spoken text." };
    const briefShape = {
      showTitle: showTitle.trim(),
      topic: topic.trim(),
      speakers,
      ...(segments && segments.length > 0 ? { segments } : {}),
    };
    try {
      const brief: PodcastBrief = parsePodcastBrief(briefShape);
      const plan = compilePodcastPlan(brief);
      return { plan, receipt: podcastQualityReceipt(plan), doc: podcastGraphicsDoc(plan, aspect) };
    } catch (err) {
      return err instanceof PodcastBriefError ? { briefError: err.message } : null;
    }
  }, [showTitle, topic, speakersRaw, segmentsRaw, aspect]);

  const docValid = useMemo(() => {
    if (!preview || !("doc" in preview)) return null;
    const v = validateGraphicsDoc(preview.doc);
    return v.doc === null ? v.errors : [];
  }, [preview]);

  const compile = useCallback(async () => {
    if (!standing || conflicted || busy) return;
    if (legacy && !window.confirm("Replace the existing plan with this new brief?")) return;
    setBusy(true);
    setError(null);
    try {
      const speakers = speakersRaw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const segments = segmentsRaw.trim().length > 0 ? parseSegments(segmentsRaw) : undefined;
      const res = await fetch(`/api/videos/${videoId}/podcast/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: {
            showTitle: showTitle.trim(),
            topic: topic.trim(),
            speakers,
            ...(segments && segments.length > 0 ? { segments } : {}),
          },
          aspect,
          rev: standing.rev,
        }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "The plan write failed");
        if (res.status === 409) setConflicted(true);
        return;
      }
      setLegacy(false);
      setDirty(false);
      setReceipt(data.receipt as ReceiptShape);
      setStanding((s) => ({
        rev: typeof data.rev === "number" ? data.rev : s?.rev ?? 0,
        turns: typeof data.turns === "number" ? data.turns : s?.turns ?? 0,
        waveforms: s?.waveforms ?? 0,
      }));
      onPlanQueued?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan write failed");
    } finally {
      setBusy(false);
    }
  }, [videoId, showTitle, topic, speakersRaw, segmentsRaw, aspect, standing, onPlanQueued, legacy, busy, conflicted]);

  const turns = preview && "plan" in preview ? preview.plan.turns : [];
  const briefError = preview && "briefError" in preview ? preview.briefError : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/3 p-4">
        <div className="flex items-center gap-2 pb-3">
          <Mic className="h-4 w-4 text-sky-300" />
          <h3 className="text-sm font-semibold">Episode brief</h3>
          <span className="ml-auto text-xs text-muted-foreground">
            {!standing ? (error ? "Unavailable" : "Loading…") : standing.rev > 0 ? `Saved version ${standing.rev}` : "New plan"}
            {hasVideo ? " · Render available" : ""}
          </span>
        </div>
        <p className="pb-3 text-xs text-muted-foreground">
          List the host first. Enter one line per speaker, or leave the dialogue blank to divide the topic into turns. Save again after recording to update the waveforms.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className={labelCls}>Show title *</Label>
            <Input
              className={inputCls}
              value={showTitle}
              disabled={busy || !standing}
              onChange={(e) => { setShowTitle(e.target.value); setDirty(true); }}
              placeholder="The Deep Dive"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Speakers * (comma-separated, first hosts)</Label>
            <Input
              className={inputCls}
              value={speakersRaw}
              disabled={busy || !standing}
              onChange={(e) => { setSpeakersRaw(e.target.value); setDirty(true); }}
              placeholder="Maya, Jonas"
              maxLength={200}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className={labelCls}>Topic — what the conversation is about *</Label>
            <Input
              className={inputCls}
              value={topic}
              disabled={busy || !standing}
              onChange={(e) => { setTopic(e.target.value); setDirty(true); }}
              placeholder="Why small teams ship faster — the tradeoffs nobody warns you about"
              maxLength={200}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className={labelCls}>Segments (optional — one per line, &quot;Speaker: their line&quot;)</Label>
            <textarea
              className={`${inputCls} min-h-[90px] font-mono text-xs`}
              value={segmentsRaw}
              disabled={busy || !standing}
              onChange={(e) => { setSegmentsRaw(e.target.value); setDirty(true); }}
              placeholder={"Maya: Small teams win because the feedback loop is minutes, not weeks.\nJonas: But nobody warns you about the bus factor."}
              maxLength={4000}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Aspect</Label>
            <div className="flex gap-1.5">
              {ASPECTS.map((a) => (
                <button
                  key={a}
                  type="button"
                  disabled={busy || !standing}
                  onClick={() => { setAspect(a); setDirty(true); }}
                  className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    aspect === a ? "border-sky-300/60 bg-sky-300/10 text-sky-200" : "border-white/10 text-muted-foreground hover:border-white/30"
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-3">
          <Button
            size="sm"
            disabled={!standing || conflicted || busy || !preview || !("plan" in preview) || (Array.isArray(docValid) ? docValid.length > 0 : true)}
            onClick={() => void compile()}
            className="gap-1.5"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Save episode plan
          </Button>
          {preview === null && (
            <span className="text-xs text-muted-foreground">show title, topic and two named speakers are required</span>
          )}
        </div>
        {briefError && (
          <p className="pt-2 text-xs text-red-300" role="alert">
            {briefError}
          </p>
        )}
        {legacy && <p className="mt-2 text-xs text-amber-300">The saved video has no editable brief. Saving a new brief will replace the plan.</p>}
        {dirty && <p role="status" className="mt-2 text-xs text-amber-300">Unsaved changes</p>}
        {(conflicted || (!standing && error)) && (
          <Button type="button" variant="outline" onClick={() => {
            if (dirty && !window.confirm("Discard local edits and load the saved plan?")) return;
            setStanding(null);
            setError(null);
            setReload(n => n + 1);
          }}>Reload saved plan</Button>
        )}
        {error && (
          <p className="pt-2 text-xs text-red-300" role="alert">
            {error}
          </p>
        )}
        {Array.isArray(docValid) && docValid.length > 0 && (
          <div className="pt-2 text-xs text-amber-300" role="alert">
            <TriangleAlert className="mr-1 inline h-3.5 w-3.5" />
            The compiled doc failed the graphics validator: {docValid.slice(0, 3).join(" · ")}
          </div>
        )}
      </div>

      {/* The turn list — the compiled structure, previewed live */}
      {turns.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
          <h3 className="pb-2 text-sm font-semibold">The speaker turns</h3>
          <ol className="space-y-2">
            {turns.map((t, i) => (
              <li key={t.id} className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
                <div className="flex items-center gap-2 pb-0.5">
                  <span className="rounded bg-sky-300/15 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-sky-200">
                    {t.role}
                  </span>
                  <span className="text-xs font-medium">{t.speaker}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {preview && "receipt" in preview && preview.receipt.pacing.turnMs[i]
                      ? `${Math.round((preview.receipt.pacing.turnMs[i] ?? 0) / 100) / 10}s`
                      : ""}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{t.narration}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* The QC receipt — the SAME measurement the battery enforces */}
      {preview && "receipt" in preview && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
          <h3 className="pb-2 text-sm font-semibold">The podcast QC receipt</h3>
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Structure</div>
              <div className="text-sm font-semibold">
                {preview.receipt.structure.turns} turns · {preview.receipt.structure.speakers.length} speakers
              </div>
              <div className="pt-1 text-xs text-muted-foreground">
                host opens {preview.receipt.structure.hostOpens ? "✓" : "✗"} · closes{" "}
                {preview.receipt.structure.hostCloses ? "✓" : "✗"} · alternating{" "}
                {preview.receipt.structure.alternating ? "✓" : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Waveform</div>
              <div className="text-sm font-semibold">
                0/{preview.receipt.structure.turns} real (preview)
              </div>
              <div className="pt-1 text-xs text-muted-foreground">
                the wave compiles from the standing WAVs — re-compile after voiceover
              </div>
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Pacing</div>
              <div className="text-sm font-semibold">{(preview.receipt.pacing.totalMs / 1000).toFixed(1)}s total</div>
              {preview.receipt.pacing.violations.length > 0 && (
                <div className="pt-1 text-xs text-amber-300">{preview.receipt.pacing.violations.length} violation(s)</div>
              )}
            </div>
          </div>
          {preview.receipt.declared.length > 0 && (
            <div className="pt-2 text-xs text-muted-foreground">Declared: {preview.receipt.declared.join(" · ")}</div>
          )}
        </div>
      )}

      {standing && standing.rev > 0 && !dirty && !busy && (
        <div className="space-y-2 rounded-xl border border-emerald-300/25 bg-emerald-300/5 p-4">
          <h3 className="text-sm font-semibold text-emerald-200">Review audio before rendering</h3>
          <p className="text-xs text-muted-foreground">Audio available for {receipt?.waveform.covered ?? standing.waveforms} of {standing.turns} turns.</p>
          <p className="text-xs text-muted-foreground">If you changed the script, regenerate the voiceover so it matches the saved plan.</p>
          {onOpenAudio && <Button type="button" size="sm" onClick={onOpenAudio}>Open audio controls</Button>}
        </div>
      )}
    </div>
  );
}
