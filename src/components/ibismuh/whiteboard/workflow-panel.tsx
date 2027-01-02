"use client";

// workflow-panel.tsx — the Whiteboard production workspace panel (M1 slice).
//
// ONE shared shell above the existing Whiteboard Studio: the eight sections
// (Overview, Brief, Script, Storyboard, Visuals, Audio, Editor, Review &
// Export) as a dense stage strip. It talks ONLY to existing endpoints (the
// script/storyboard/scaffold/voiceover/render routes) plus the additive
// /whiteboard/workflow state machine. It never invents artifacts — the
// server derives them from the video row — and it labels every fallback
// plainly (the mandate: a fallback is never presented as provider-backed
// quality).
//
// Types are structural duplicates of the API view (validated at the
// boundary) — no server module is imported into the client.

import { useCallback, useEffect, useRef, useState } from "react";
import WbCanvas from "./wb-canvas";
import type {WhiteboardProject} from "@/lib/ibismuh/whiteboard/storyboard";
import type {WhiteboardAsset} from "@/lib/ibismuh/whiteboard/assets";
type IllustrationPreview={project:WhiteboardProject;assets:WhiteboardAsset[];pacingBlocked:boolean;approvalState:"unapproved-native-preview";renderAuthority:false;previewFingerprint:string;previewContext:string;estimates:{sceneId:string;speechMs:number;inkMs:number;durationMs:number;withinPacingBudget:boolean}[]};

function IllustrationDialog({preview,close,validate}:{preview:IllustrationPreview;close:()=>void;validate:()=>Promise<boolean>}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [sceneIndex,setSceneIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [time,setTime]=useState(0);
  const [seek,setSeek]=useState<{tMs:number;nonce:number}|null>(null);
  useEffect(()=>{const el=dialog.current;el?.showModal();return()=>el?.close();},[]);
  useEffect(()=>{
    let alive=true;
    const check=async()=>{if(!await validate()&&alive)close();};
    const interval=setInterval(()=>void check(),5000);
    const focus=()=>void check();
    window.addEventListener("focus",focus);
    document.addEventListener("visibilitychange",focus);
    return()=>{alive=false;clearInterval(interval);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus);};
  },[close,validate]);
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();close();}} aria-label="Proposed illustration preview" className="m-auto max-h-[95vh] w-[min(960px,96vw)] overflow-auto rounded-lg bg-white p-4 text-neutral-900 backdrop:bg-neutral-900/70">
    <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Proposed illustration — unapproved, not saved</h3><button type="button" onClick={close} className="rounded border px-3 py-1 text-xs">Close preview</button></div>
    <p className="mt-2 text-xs">Estimated silent drawing preview only. This is not an approved or renderable board. Review factual meaning and originality before any production use.</p>
    {preview.pacingBlocked&&<p role="alert" className="mt-2 rounded bg-amber-100 p-2 text-xs text-amber-900">Pacing blocked: the illustration needs longer narration or simpler drawing. No export is available.</p>}
    <div className="mt-2"><WbCanvas project={preview.project} uploadedAssets={preview.assets} sceneIndex={sceneIndex} playing={playing} seek={seek} onTime={setTime} onEnded={()=>setPlaying(false)}/></div>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {preview.project.scenes.map((scene,i)=><button key={scene.id} type="button" aria-pressed={i===sceneIndex} onClick={()=>{setPlaying(false);setSceneIndex(i);setTime(0);setSeek({tMs:0,nonce:Date.now()});}} className="rounded border px-2 py-1 text-xs">{scene.id}</button>)}
      <button type="button" onClick={()=>setPlaying(p=>!p)} className="rounded border px-2 py-1 text-xs">{playing?"Pause":"Play"}</button>
      <input aria-label="Illustration preview time" type="range" min={0} max={preview.project.scenes[sceneIndex]?.durationMs??0} value={time} onChange={e=>{setPlaying(false);setSeek({tMs:Number(e.target.value),nonce:Date.now()});setTime(Number(e.target.value));}}/>
    </div>
    <p className="mt-2 text-xs">{preview.project.scenes[sceneIndex]?.narration}</p>
  </dialog>;
}


// ---------- boundary types (mirror the GET /whiteboard/workflow view) ----------

type StageId = "brief" | "script" | "storyboard" | "visuals" | "audio" | "editor" | "review";
type StageStatus = "NOT_STARTED" | "IN_PROGRESS" | "READY_FOR_REVIEW" | "APPROVED" | "REVISION_REQUIRED" | "BLOCKED" | "FAILED";
type ProductionMode = "guided" | "automatic";

interface StageRuntime {
  status: StageStatus;
  revision: number;
  outputArtifacts: Record<string, string>;
  providerUsed: string | null;
  fallbackUsed: boolean;
  fallbackNote: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  errorReason: string | null;
  blockedReason: string | null;
  revisionReason: string | null;
}

interface WorkflowView {
  workflowId: string;
  videoId: string;
  mode: ProductionMode;
  state: { mode: ProductionMode; stages: Record<StageId, StageRuntime> };
  overview: {
    progress: number;
    approvedCount: number;
    totalStages: number;
    nextStage: StageId | null;
    nextStageStatus: StageStatus | null;
    fallbacks: Array<{ stage: StageId; note: string; providerUsed: string | null }>;
    blockers: Array<{ stage: StageId; reason: string }>;
    awaitingReview: StageId[];
    revisionsRequired: Array<{ stage: StageId; reason: string }>;
  };
  log: Array<{ at: string; stage: string; action: string; revision: number | null; by: string | null; note: string | null }>;
  video: {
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

/** The run-automatic result (structural mirror of the coordinator's summary). */
interface AutomaticRunSummary {
  ran: Array<{ stage: StageId; note: string | null }>;
  skipped: Array<{ stage: StageId; reason: string }>;
  stopped: { stage: StageId; reason: string; code: string } | null;
  draftAwaitingReview: boolean;
}

const STAGES: Array<{ id: StageId; label: string }> = [
  { id: "brief", label: "Brief" },
  { id: "script", label: "Script" },
  { id: "storyboard", label: "Storyboard" },
  { id: "visuals", label: "Visuals" },
  { id: "audio", label: "Audio" },
  { id: "editor", label: "Editor" },
  { id: "review", label: "Review & Export" },
];

const STATUS_STYLE: Record<StageStatus, string> = {
  NOT_STARTED: "bg-neutral-200 text-neutral-600",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  READY_FOR_REVIEW: "bg-amber-100 text-amber-900",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REVISION_REQUIRED: "bg-orange-100 text-orange-900",
  BLOCKED: "bg-red-100 text-red-800",
  FAILED: "bg-red-100 text-red-800",
};

interface WbWorkflowPanelProps {
  videoId: string;
  initialScript: string;
  initialTopic: string;
  onChanged?: () => void;
}

// ---------- small helpers ----------

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON error body */
  }
  return { ok: res.ok, status: res.status, data };
}

function estimateSeconds(words: number): number {
  // The house estimator law (timeline.ts): ~2.5 words/sec + a lead.
  return Math.round(words / 2.5 + 0.4);
}

export default function WhiteboardWorkflowPanel({ videoId, initialScript, initialTopic, onChanged }: WbWorkflowPanelProps) {
  const [view, setView] = useState<WorkflowView | null>(null);
  const [tab, setTab] = useState<"overview" | StageId>("overview");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [autoRun, setAutoRun] = useState<AutomaticRunSummary | null>(null);
  const [illustrationStart,setIllustrationStart]=useState(1);
  const [illustration,setIllustration]=useState<{key:string;preview:IllustrationPreview;scope:{kind:"preview";startIndex:number;count:number}}|null>(null);
  const illustrationKey=JSON.stringify([videoId,initialTopic,initialScript,view?.workflowId,view?.mode,view?.state.stages.script.revision,view?.state.stages.storyboard.revision,view?.state.stages.visuals.revision,view?.state.stages.script.outputArtifacts.reviewedBindingHash]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // brief form
  const [brief, setBrief] = useState({ subject: initialTopic, audience: "", objective: "", difficulty: "beginner", durationMinutes: "", language: "", tone: "", format: "16:9" });
  // script editor (local until saved)
  const [scriptText, setScriptText] = useState(initialScript);
  const [scriptDirty, setScriptDirty] = useState(false);

  const ingest = useCallback((data: WorkflowView | null) => {
    setView(data);
    if (data) {
      const briefJson = data.state.stages.brief.outputArtifacts.briefJson;
      if (briefJson) {
        try {
          const parsed = JSON.parse(briefJson) as Record<string, unknown>;
          setBrief((b) => ({
            ...b,
            subject: typeof parsed.subject === "string" ? parsed.subject : b.subject,
            audience: typeof parsed.audience === "string" ? parsed.audience : "",
            objective: typeof parsed.objective === "string" ? parsed.objective : "",
            difficulty: typeof parsed.difficulty === "string" ? parsed.difficulty : "beginner",
            durationMinutes: parsed.durationMinutes != null ? String(parsed.durationMinutes) : "",
            language: typeof parsed.language === "string" ? parsed.language : "",
            tone: typeof parsed.tone === "string" ? parsed.tone : "",
            format: typeof parsed.format === "string" ? parsed.format : "16:9",
          }));
        } catch {
          /* brief artifact unreadable — keep the form as-is */
        }
      }
    }
  }, []);

  /** Re-read the authoritative server view (conflict recovery + job completions). */
  const refresh = useCallback(async (): Promise<void> => {
    const res = await fetch(`/api/videos/${videoId}/whiteboard/workflow`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { workflow: WorkflowView | null };
      ingest(data.workflow);
    }
    setConflict(false);
  }, [videoId, ingest]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/videos/${videoId}/whiteboard/workflow`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { workflow: WorkflowView | null } | null) => {
        if (cancelled) return;
        ingest(data ? data.workflow : null);
      })
      .catch(() => {
        if (!cancelled) setError("The workflow could not be loaded — retry by reopening this panel.");
      });
    return () => {
      cancelled = true;
    };
  }, [videoId, ingest]);

  const act = useCallback(
    async (action: string, body: Record<string, unknown> = {}, opts: { quiet?: boolean } = {}) => {
      setIllustration(null);
      setSaving("saving");
      setError(null);
      const res = await postJson(`/api/videos/${videoId}/whiteboard/workflow`, { action, ...body });
      if (res.ok && res.data.workflow !== undefined) {
        setView(res.data.workflow as WorkflowView);
        setSaving("saved");
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => setSaving("idle"), 2000);
        onChanged?.();
      } else if (res.status === 409 && res.data.code === "wb_workflow_conflict") {
        // Concurrency recovery — never silently overwrite: tell the user the
        // project changed and give the explicit reload action.
        setSaving("failed");
        setConflict(true);
        setError(null);
      } else {
        setSaving("failed");
        if (!opts.quiet) setError(String(res.data.error ?? `The workflow action "${action}" failed (${res.status})`));
      }
      return res;
    },
    [videoId, onChanged]
  );

  /** Poll the video row until the predicate holds (async jobs: script/storyboard/voiceover/render). */
  const pollVideo = useCallback(
    async (predicate: (v: Record<string, unknown>) => boolean, tries = 80) => {
      for (let i = 0; i < tries; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const res = await fetch(`/api/videos/${videoId}`, { cache: "no-store" });
        if (!res.ok) continue;
        const v = (await res.json()) as Record<string, unknown>;
        if (predicate(v)) return v;
      }
      return null;
    },
    [videoId]
  );

  if (!view) {
    // Empty state — the one primary action: start the production workflow.
    return (
      <section className="rounded-lg border border-neutral-300 bg-white p-4" aria-label="Whiteboard production workflow">
        <h2 className="text-sm font-semibold text-neutral-800">Whiteboard production workflow</h2>
        <p className="mt-1 text-xs text-neutral-600">
          Guided production reviews and approves every stage. Automatic production runs the deterministic stages
          approval-free (a safe subset — async renders still need you) and every output stays inspectable and editable
          afterwards.
        </p>
        {error ? <p className="mt-2 text-xs text-red-700" role="alert">{error}</p> : null}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700"
            onClick={() => void act("init", { mode: "guided" })}
          >
            Start guided production
          </button>
          <button
            type="button"
            className="rounded-md border border-neutral-400 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            onClick={() => void act("init", { mode: "automatic" })}
          >
            Start automatic production
          </button>
        </div>
      </section>
    );
  }

  const st = view.state.stages;
  const ov = view.overview;
  // Narrow once for the JSX (a `autoRun.stopped` chain loses narrowing inside
  // nested callbacks).
  const autoStopped = autoRun?.stopped ?? null;

  async function runStageJob(
    kind: "script" | "storyboard" | "voiceover",
    label: string
  ): Promise<void> {
    setBusyLabel(label);
    setError(null);
    const endpoint = kind === "script" ? `/api/videos/${videoId}/script` : `/api/videos/${videoId}/${kind}`;
    const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!res.ok && res.status !== 202) {
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      setError(String(data.error ?? `${label} failed (${res.status})`));
      setBusyLabel(null);
      return;
    }
    const done = await pollVideo((v) => {
      if (kind === "script") return typeof v.script === "string" && (v.script as string).trim().length > 0;
      if (kind === "storyboard") return Array.isArray(v.scenes) && (v.scenes as unknown[]).length > 0;
      return v.hasVoiceover === true;
    });
    setBusyLabel(null);
    if (!done) {
      setError(`${label} is still running — reopen this panel to record the result when it lands.`);
      return;
    }
    await act("record-run", { stage: kind });
  }

  const primaryAction = (() => {
    if (!ov.nextStage) return null;
    const s = ov.nextStage;
    if (st[s].status === "READY_FOR_REVIEW") return { stage: s, label: `Review & approve ${STAGES.find((x) => x.id === s)?.label}` };
    if (st[s].status === "REVISION_REQUIRED") return { stage: s, label: `Re-run ${STAGES.find((x) => x.id === s)?.label}` };
    return { stage: s, label: `Continue with ${STAGES.find((x) => x.id === s)?.label}` };
  })();

  return (
    <section className="rounded-lg border border-neutral-300 bg-white" aria-label="Whiteboard production workflow">
      {/* header: identity + mode + save state + progress */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-200 px-3 py-2">
        <h2 className="text-sm font-semibold text-neutral-800">Whiteboard production</h2>
        <span className="text-xs text-neutral-500">{view.mode === "guided" ? "Guided — each stage needs approval" : "Automatic — stages run, outputs stay reviewable"}</span>
        <span className="ml-auto flex items-center gap-2 text-xs text-neutral-500">
          <span
            role="status"
            aria-live="polite"
          >
            {saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : saving === "failed" ? "Save failed" : ""}
          </span>
          <span>{ov.progress}% approved</span>
        </span>
        <div className="w-full" aria-hidden="true">
          <div className="h-1.5 w-full rounded bg-neutral-200">
            <div className="h-1.5 rounded bg-emerald-600" style={{ width: `${ov.progress}%` }} />
          </div>
        </div>
      </div>

      {/* the stage strip — one chip per section, fallback dot included */}
      <nav className="flex flex-wrap gap-1 border-b border-neutral-200 px-3 py-2" aria-label="Production stages">
        <button
          type="button"
          aria-current={tab === "overview"}
          className={`rounded px-2 py-1 text-xs font-medium ${tab === "overview" ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}
          onClick={() => {setIllustration(null);setTab("overview");}}
        >
          Overview
        </button>
        {STAGES.map((s) => {
          const rt = st[s.id];
          return (
            <button
              key={s.id}
              type="button"
              aria-current={tab === s.id}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${tab === s.id ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}
              onClick={() => {setIllustration(null);setTab(s.id);}}
            >
              {rt.fallbackUsed ? <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
              {s.label}
              <span className={`rounded px-1 py-0.5 text-xs font-semibold ${STATUS_STYLE[rt.status]}`}>{rt.status.replace(/_/g, " ")}</span>
            </button>
          );
        })}
      </nav>

      {error ? <p className="px-3 pt-2 text-xs text-red-700" role="alert">{error}</p> : null}

      {conflict ? (
        <div className="mx-3 mt-2 rounded border border-amber-400 bg-amber-50 p-2" role="alert">
          <p className="text-xs font-semibold text-amber-900">This project changed in another session</p>
          <p className="mt-0.5 text-xs text-amber-900">
            Your last change was not applied — nothing was overwritten. Reload to see the current state, then redo the change on top of it.
          </p>
          <button
            type="button"
            className="mt-1.5 rounded border border-amber-500 bg-white px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
            onClick={() => void refresh()}
          >
            Reload the current state
          </button>
        </div>
      ) : null}

      <div className="px-3 py-3">
        {tab === "overview" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded border border-neutral-200 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Next step</h3>
              {primaryAction ? (
                <>
                  <p className="mt-1 text-sm text-neutral-800">{primaryAction.label}</p>
                  <button
                    type="button"
                    className="mt-2 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700"
                    onClick={() => setTab(primaryAction.stage)}
                  >
                    Open {STAGES.find((x) => x.id === primaryAction.stage)?.label}
                  </button>
                </>
              ) : (
                <p className="mt-1 text-sm text-neutral-800">Every stage is approved. Export from Review &amp; Export.</p>
              )}
              {ov.revisionsRequired.length > 0 ? (
                <div className="mt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Needs review</h4>
                  <ul className="mt-1 list-disc pl-4 text-xs text-neutral-700">
                    {ov.revisionsRequired.map((r) => (
                      <li key={r.stage}>{r.reason}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <div className="rounded border border-neutral-200 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Honest status</h3>
              {ov.blockers.length === 0 && ov.fallbacks.length === 0 ? (
                <p className="mt-1 text-xs text-neutral-600">No blockers, no fallbacks in use.</p>
              ) : null}
              {ov.blockers.map((b) => (
                <p key={b.stage} className="mt-1 text-xs text-red-700">
                  <strong>{STAGES.find((x) => x.id === b.stage)?.label}</strong>: {b.reason}
                </p>
              ))}
              {ov.fallbacks.map((f) => (
                <p key={f.stage} className="mt-1 text-xs text-amber-800">
                  <strong>{STAGES.find((x) => x.id === f.stage)?.label}</strong> uses a deterministic fallback: {f.note}
                </p>
              ))}
              <p className="mt-2 text-xs text-neutral-500">Technical: {view.video.hasVideo ? `final rendered · ${view.video.videoDurationSec ?? "?"}s` : view.video.hasPreview ? "preview rendered" : "nothing rendered yet"}{view.video.qcStatus ? ` · QC ${view.video.qcStatus}` : ""}</p>

              {view.mode === "automatic" ? (
                <div className="mt-3 border-t border-neutral-200 pt-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Approval-free staged execution</h4>
                  <p className="mt-1 text-xs text-neutral-600">
                    Runs script → storyboard → visuals → audio in dependency order using the declared deterministic
                    fallbacks, stopping where an async render is required. This is a safe subset — not complete
                    Automatic production: the provider-backed script job, the preview and the final render stay on the
                    durable queue and need you to start them.
                  </p>
                  <button
                    type="button"
                    className="mt-1.5 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
                    disabled={busyLabel !== null}
                    onClick={async () => {
                      setBusyLabel("Running the approval-free stages");
                      const res = await act("run-automatic", {}, { quiet: true });
                      setBusyLabel(null);
                      if (res.ok) {
                        setAutoRun(res.data.automaticRun as AutomaticRunSummary);
                      } else if (!(res.status === 409 && res.data.code === "wb_workflow_conflict")) {
                        setError(String(res.data.error ?? `The automatic run failed (${res.status})`));
                      }
                    }}
                  >
                    Run the stages approval-free
                  </button>
                  {autoRun ? (
                    <div className="mt-2 rounded border border-neutral-200 bg-neutral-50 p-2">
                      {autoRun.ran.length > 0 ? (
                        <p className="text-xs text-neutral-700">
                          Ran: {autoRun.ran.map((r) => STAGES.find((x) => x.id === r.stage)?.label + (r.note ? ` (${r.note})` : "")).join(", ")}
                        </p>
                      ) : null}
                      {autoRun.skipped.length > 0 ? (
                        <p className="text-xs text-neutral-500">
                          Skipped (already recorded): {autoRun.skipped.map((s) => STAGES.find((x) => x.id === s.stage)?.label).join(", ")}
                        </p>
                      ) : null}
                      {autoStopped ? (
                        <p className="mt-1 text-xs text-amber-900">
                          Stopped at <strong>{STAGES.find((x) => x.id === autoStopped.stage)?.label}</strong>: {autoStopped.reason}
                        </p>
                      ) : null}
                      {autoRun.draftAwaitingReview ? (
                        <p className="mt-1 text-xs text-emerald-800">The completed first draft is waiting for your review — inspect it, then render the preview/final from the Editor and Review tabs.</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "brief" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              {([
                ["subject", "Subject (what is the video about?)", "text"],
                ["audience", "Target audience", "text"],
                ["objective", "Learning objective (viewers should be able to…)", "text"],
                ["language", "Narration language", "text"],
              ] as const).map(([field, label, type]) => (
                <label key={field} className="block text-xs font-medium text-neutral-700">
                  {label}
                  <input
                    type={type}
                    className="mt-0.5 w-full rounded border border-neutral-300 px-2 py-1 text-sm"
                    value={brief[field]}
                    aria-label={label}
                    onChange={(e) => setBrief({ ...brief, [field]: e.target.value })}
                  />
                </label>
              ))}
              <div className="grid grid-cols-3 gap-2">
                <label className="block text-xs font-medium text-neutral-700">
                  Difficulty
                  <select className="mt-0.5 w-full rounded border border-neutral-300 px-2 py-1 text-sm" value={brief.difficulty} aria-label="Difficulty" onChange={(e) => setBrief({ ...brief, difficulty: e.target.value })}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-neutral-700">
                  Tone
                  <input type="text" className="mt-0.5 w-full rounded border border-neutral-300 px-2 py-1 text-sm" value={brief.tone} aria-label="Tone" onChange={(e) => setBrief({ ...brief, tone: e.target.value })} />
                </label>
                <label className="block text-xs font-medium text-neutral-700">
                  Duration (min)
                  <input type="number" min={1} max={120} className="mt-0.5 w-full rounded border border-neutral-300 px-2 py-1 text-sm" value={brief.durationMinutes} aria-label="Duration in minutes" onChange={(e) => setBrief({ ...brief, durationMinutes: e.target.value })} />
                </label>
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700" onClick={() => void act("save-brief", { brief: { ...brief, durationMinutes: brief.durationMinutes ? Number(brief.durationMinutes) : null } })}>
                  Save brief
                </button>
                {st.brief.status === "READY_FOR_REVIEW" ? (
                  <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "brief" })}>
                    Approve brief
                  </button>
                ) : null}
              </div>
            </div>
            <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Proposed direction (deterministic, from your brief)</h3>
              <ul className="mt-1 list-disc pl-4 text-xs text-neutral-700">
                <li>Explanation target: {brief.objective || `a clear mental picture of ${brief.subject || "the subject"}`}</li>
                <li>Assumed audience: {brief.audience || "a general audience"} at {brief.difficulty} level</li>
                <li>Structure: opening hook → core idea → how it works → recap (editable at the Script stage)</li>
                <li>Language: {brief.language || "the workspace default"}; tone: {brief.tone || "the workspace default"}</li>
              </ul>
              {st.brief.revision > 0 ? <p className="mt-2 text-xs text-neutral-500">Saved {st.brief.revision} time(s). Status {st.brief.status}.</p> : null}
            </div>
          </div>
        ) : null}

        {tab === "script" ? (
          <div className="space-y-2">
            <p className="text-xs text-neutral-500">
              {scriptText.trim() ? `${scriptText.trim().split(/\s+/).length} words · ~${estimateSeconds(scriptText.trim().split(/\s+/).length)}s spoken` : "No script yet."}
              {st.script.fallbackUsed ? " · deterministic draft in use" : ""}{st.script.status === "APPROVED" ? " · approved" : ""}
            </p>
            <textarea
              className="h-48 w-full rounded border border-neutral-300 p-2 font-mono text-xs"
              aria-label="Narration script"
              value={scriptText}
              onChange={(e) => {
                setScriptText(e.target.value);
                setScriptDirty(true);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
                disabled={busyLabel !== null}
                onClick={async () => {
                  setBusyLabel("Saving script");
                  const res = await fetch(`/api/videos/${videoId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ script: scriptText }),
                  });
                  setBusyLabel(null);
                  if (!res.ok) {
                    setError("Saving the script failed");
                    return;
                  }
                  setScriptDirty(false);
                  await act("record-run", { stage: "script" });
                }}
              >
                Save script {scriptDirty ? "(unsaved edits)" : ""}
              </button>
              <button type="button" className="rounded-md border border-neutral-400 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50" disabled={busyLabel !== null} onClick={() => void runStageJob("script", "AI script generation")}>
                Generate with AI
              </button>
              {scriptText.trim() ? null : (
                <button type="button" className="rounded-md border border-amber-500 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50" disabled={busyLabel !== null} onClick={() => void act("fallback-script")}>
                  Use deterministic draft (no AI)
                </button>
              )}
              {st.script.status === "READY_FOR_REVIEW" ? (
                <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "script" })}>
                  Approve script
                </button>
              ) : null}
            </div>
            <p className="text-xs text-neutral-400">Editing the script here never regenerates the storyboard — a saved revision marks the affected downstream stages for review and says why.</p>
          </div>
        ) : null}

        {tab === "storyboard" ? (
          <div className="space-y-2 text-sm text-neutral-800">
            <p>
              {view.video.sceneCount} scene(s) with narration coverage{" "}
              {st.storyboard.outputArtifacts.narrations ? `${st.storyboard.outputArtifacts.narrations}/${st.storyboard.outputArtifacts.scenes}` : "—"}
              {st.storyboard.fallbackUsed ? " · deterministic split in use" : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50" disabled={busyLabel !== null} onClick={() => void runStageJob("storyboard", "Storyboard generation")}>
                Generate storyboard
              </button>
              {st.storyboard.status === "READY_FOR_REVIEW" ? (
                <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "storyboard" })}>
                  Approve storyboard
                </button>
              ) : null}
            </div>
            <p className="text-xs text-neutral-400">Scene cards, reorder and per-scene edits live in the scene grid and the Studio below — the workflow records their outcome here.</p>
          </div>
        ) : null}

        {tab === "visuals" ? (
          <div className="space-y-2 text-sm text-neutral-800">
            <p>
              Visual plan: doc rev {st.visuals.outputArtifacts.docRev ?? "—"}, {st.visuals.outputArtifacts.placements ?? "?"} placement(s)
              {st.visuals.outputArtifacts.planner ? ` · planner: ${st.visuals.outputArtifacts.planner}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
                disabled={busyLabel !== null}
                onClick={async () => {
                  setBusyLabel("Scaffolding the visual plan");
                  const res = await fetch(`/api/videos/${videoId}/whiteboard/scaffold`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ planner: "native", force: st.visuals.revision > 0 }),
                  });
                  setBusyLabel(null);
                  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
                  if (!res.ok) {
                    setError(String(data.error ?? `Scaffold failed (${res.status})`));
                    return;
                  }
                  // The scaffold endpoint records the visuals outcome SERVER-side
                  // (with the planner provenance) — the panel only re-reads the
                  // authoritative state. The client never supplies artifact
                  // metadata or planner provenance.
                  await refresh();
                }}
              >
                {st.visuals.revision > 0 ? "Re-scaffold visual plan (deterministic)" : "Build visual plan (deterministic)"}
              </button>
              {st.visuals.status === "READY_FOR_REVIEW" ? (
                <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "visuals" })}>
                  Approve visuals
                </button>
              ) : null}
            </div>
            {view.mode==="guided"&&st.brief.status==="APPROVED"&&st.script.status==="APPROVED"&&st.storyboard.status==="APPROVED"&&st.script.outputArtifacts.reviewedBindingHash ? (
              <div className="rounded border border-neutral-200 p-2">
                <p className="text-xs">Draft a source-grounded illustration with your configured local Ollama or LM Studio model. This runs one local request and never saves or approves the drawing.</p>
                <div className="mt-2 flex items-center gap-2">
                  <label className="text-xs">Start scene <input aria-label="Illustration start scene" type="number" min={1} max={Math.min(16,view.video.sceneCount)} value={illustrationStart} onChange={e=>setIllustrationStart(Number(e.target.value))} className="w-16 rounded border p-1"/></label>
                  <button type="button" disabled={busyLabel!==null||!Number.isInteger(illustrationStart)||illustrationStart<1||illustrationStart>Math.min(16,view.video.sceneCount)} className="rounded bg-neutral-900 px-3 py-1.5 text-xs text-white disabled:opacity-50" onClick={async()=>{
                    setIllustration(null);setBusyLabel("Generating local illustration preview");setError(null);
                    try {
                      const scope={kind:"preview" as const,startIndex:illustrationStart,count:Math.min(2,view.video.sceneCount-illustrationStart+1)};
                      const res=await postJson(`/api/videos/${videoId}/whiteboard/workflow`,{action:"generate-illustration-preview",scope});
                      if(!res.ok){setError(String(res.data.error??"No suitable illustration returned."));return;}
                      const p=res.data.semanticPreview as IllustrationPreview|undefined;
                      if(!p||p.renderAuthority!==false||p.approvalState!=="unapproved-native-preview"){setError("Invalid illustration preview response.");return;}
                      const current=await postJson(`/api/videos/${videoId}/whiteboard/workflow`,{action:"validate-illustration-preview",scope,previewContext:p.previewContext});
                      if(!current.ok||current.data.valid!==true){setError("The reviewed illustration context changed. Reopen the preview.");return;}
                      setIllustration({key:illustrationKey,preview:p,scope});
                    } catch {setError("Local illustration preview unavailable.");} finally {setBusyLabel(null);}
                  }}>Generate illustration preview</button>
                </div>
                {illustration?.key===illustrationKey&&<IllustrationDialog key={illustration.preview.previewFingerprint} preview={illustration.preview} close={()=>setIllustration(null)} validate={async()=>{
                  try{const current=await postJson(`/api/videos/${videoId}/whiteboard/workflow`,{action:"validate-illustration-preview",scope:illustration.scope,previewContext:illustration.preview.previewContext});return current.ok&&current.data.valid===true;}catch{return false;}
                }}/>}
              </div>
            ):null}
            <p className="text-xs text-neutral-400">The scaffold is the engine's deterministic rule-table planner ($0, no provider). Placement editing, choreography and behaviour controls live in the Whiteboard Studio below.</p>
          </div>
        ) : null}

        {tab === "audio" ? (
          <div className="space-y-2 text-sm text-neutral-800">
            <p>
              {view.video.hasVoiceover ? `Voiceover recorded${view.video.videoDurationSec ? "" : ""}${st.audio.outputArtifacts.audioDurationSec ? ` · measured ${st.audio.outputArtifacts.audioDurationSec}s` : ""}` : "No narration audio yet."}
              {st.audio.fallbackUsed ? ` · ${st.audio.fallbackNote}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50" disabled={busyLabel !== null} onClick={() => void runStageJob("voiceover", "Voiceover generation")}>
                Generate voiceover
              </button>
              {view.video.hasVoiceover === false && st.audio.fallbackUsed === false ? (
                <button
                  type="button"
                  className="rounded-md border border-amber-500 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
                  onClick={() =>
                    // The note + provider claim come from the server's DECLARED
                    // fallback contract — the client only requests the fallback.
                    void act("record-run", { stage: "audio", fallback: true })
                  }
                >
                  Declare fallback (estimated timing)
                </button>
              ) : null}
              {st.audio.status === "READY_FOR_REVIEW" ? (
                <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "audio" })}>
                  Approve audio
                </button>
              ) : null}
            </div>
            <p className="text-xs text-neutral-400">Narration stays the primary layer; music and effects ride the existing mix path at render time.</p>
          </div>
        ) : null}

        {tab === "editor" ? (
          <div className="space-y-2 text-sm text-neutral-800">
            <p>
              {view.video.hasPreview ? "Preview rendered." : "No preview yet."} Doc rev {view.video.docRev ?? "—"}.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
                disabled={busyLabel !== null}
                onClick={async () => {
                  setBusyLabel("Rendering preview");
                  const docRes = await fetch(`/api/videos/${videoId}/whiteboard`, { cache: "no-store" });
                  const doc = (await docRes.json().catch(() => ({}))) as { project?: { scenes?: Array<{ id: string }> } };
                  const firstScene = doc.project?.scenes?.[0]?.id;
                  if (!firstScene) {
                    setError("No scene to preview — build the visual plan first");
                    setBusyLabel(null);
                    return;
                  }
                  const res = await fetch(`/api/videos/${videoId}/whiteboard/render`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ sceneId: firstScene }),
                  });
                  if (!res.ok && res.status !== 202) {
                    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
                    setError(String(data.error ?? `Preview render failed (${res.status})`));
                    setBusyLabel(null);
                    return;
                  }
                  const done = await pollVideo((v) => v.hasPreview === true, 60);
                  setBusyLabel(null);
                  if (!done) {
                    setError("The preview is still rendering — reopen to record it when it lands.");
                    return;
                  }
                  await act("record-run", { stage: "editor" });
                }}
              >
                Render preview (first scene)
              </button>
              {st.editor.status === "READY_FOR_REVIEW" ? (
                <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "editor" })}>
                  Approve preview
                </button>
              ) : null}
            </div>
            <p className="text-xs text-neutral-400">Scene navigation, canvas editing, drawing speed and camera controls are the Whiteboard Studio below — this stage records its outcome and approval.</p>
          </div>
        ) : null}

        {tab === "review" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 text-sm text-neutral-800">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Technical status</h3>
              <ul className="text-xs text-neutral-700">
                <li>Final render: {view.video.hasVideo ? `yes · ${view.video.videoDurationSec ?? "?"}s` : "not rendered"}</li>
                <li>Output: {view.video.aspectRatio ?? "default aspect"} · {view.video.frameRate ?? 24} fps (the engine's supported settings)</li>
                <li>QC: {view.video.qcStatus ?? "not run"}{view.video.qcStatus === "fail" ? " — a failed QC records this stage BLOCKED; fix the failing checks and re-render" : ""}</li>
                <li>Fallbacks in use: {ov.fallbacks.length === 0 ? "none" : ov.fallbacks.map((f) => STAGES.find((x) => x.id === f.stage)?.label).join(", ")}</li>
              </ul>
              <p className="text-xs text-neutral-500">
                Distinctions that matter here: <strong>approved</strong> = you signed off the stage; <strong>rendered</strong> = a real
                final video exists with QC evidence; <strong>ready for review</strong> = the server validated the artifacts and waits
                for your sign-off. "Production approved" is a separate human record (the blinded review gate) — this panel never
                claims it.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
                  disabled={busyLabel !== null}
                  onClick={async () => {
                    setBusyLabel("Rendering the final video");
                    const res = await fetch(`/api/videos/${videoId}/whiteboard/render`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
                    if (!res.ok && res.status !== 202) {
                      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
                      setError(String(data.error ?? `Render failed (${res.status})`));
                      setBusyLabel(null);
                      return;
                    }
                    const done = await pollVideo((v) => v.hasVideo === true, 100);
                    setBusyLabel(null);
                    if (!done) {
                      setError("The render is still running — reopen to record it when it lands. The last valid render is preserved on failure.");
                      return;
                    }
                    await act("record-run", { stage: "review" });
                    await fetch(`/api/videos/${videoId}/qc`, { method: "POST" }).catch(() => null);
                    onChanged?.();
                  }}
                >
                  {view.video.hasVideo ? "Re-render final" : "Render final"}
                </button>
                {st.review.status === "READY_FOR_REVIEW" ? (
                  <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600" onClick={() => void act("approve", { stage: "review" })}>
                    Approve for export
                  </button>
                ) : null}
              </div>
              <p className="text-xs text-neutral-400">A failed render keeps the last valid output and the stage shows the reason — retry from here. Human review of the rendered video is still required before this is production quality.</p>
            </div>
            <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Revision log (latest 8)</h3>
              <ul className="mt-1 space-y-1 text-xs text-neutral-600">
                {view.log.slice(-8).reverse().map((e, i) => (
                  <li key={`${e.at}-${i}`}>
                    {new Date(e.at).toLocaleTimeString()} · {e.stage} · {e.action}
                    {e.revision != null ? ` (r${e.revision})` : ""}{e.note ? ` — ${e.note}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
