"use client";

import { useEditorGuard } from "../use-editor-guard";

// advertisement/advertisement-studio.tsx — THE AD STUDIO (multi-engine S4).
//
// The advertisement lane's Layer-1 workspace (WORKSPACE_COMPONENTS
// "advertisement-studio"). The four-field brief compiles CLIENT-SIDE
// through the engine's pure planner (same module the server route and the
// battery read — ONE grammar, three readers) for the instant preview, and
// PERSISTS through POST /api/videos/<id>/advertisement/plan (the engine's
// own route), which writes the Scene narrations + the compiled GraphicsDoc.
//
// After the plan lands, the rest of the pipeline is UNTOUCHED: the
// voiceover stage speaks the shots, and the render button rides the
// graphics lane (the ad doc IS a GraphicsDoc — the shared-execution law).
// The receipt below is the SAME deterministic measurement the battery
// enforces (hook score, CTA presence, pacing band, declared thinnings).

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Megaphone, Sparkles, TriangleAlert } from "lucide-react";
import {
  adGraphicsDoc,
  adQualityReceipt,
  compileAdPlan,
  deriveCta,
  type AdBrief,
} from "@/lib/ibismuh/advertisement/grammar";
import { validateGraphicsDoc } from "@/lib/ibismuh/graphics/types";

export interface AdvertisementStudioProps {
  onOpenAudio?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  videoId: string;
  /** The video row's hasVideo — lets the surface show the standing render. */
  hasVideo: boolean;
  /** Called after an accepted plan write so the workspace refreshes the DTO. */
  onPlanQueued: () => void;
}

interface PlanReceipt {
  hook: { score: number; cliches: string[]; reasons: string[] };
  cta: { present: boolean; sceneId: string; text: string };
  pacing: { shotMs: number[]; totalMs: number; violations: string[] };
  declared: string[];
  citedNumbers: string[];
}

const ASPECTS = ["16:9", "9:16", "1:1"] as const;

const inputCls =
  "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/30";
const labelCls = "text-xs font-medium text-muted-foreground";

export function AdvertisementStudio({ onOpenAudio, onDirtyChange, videoId, hasVideo, onPlanQueued }: AdvertisementStudioProps) {
  const [product, setProduct] = useState("");
  const [audience, setAudience] = useState("");
  const [objective, setObjective] = useState("");
  const [cta, setCta] = useState("");
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]>("16:9");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PlanReceipt | null>(null);
  const [standing, setStanding] = useState<{ rev: number; hasScenes: boolean } | null>(null);

  // The standing state (the envelope rev, whether shots exist).
  const [dirty, setDirty] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const [reload, setReload] = useState(0);
  const [legacy, setLegacy] = useState(false);
  useEditorGuard(dirty || busy, onDirtyChange);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/videos/${videoId}/advertisement/plan`, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error("Could not load the latest plan.");
        const data = (await res.json()) as {
          rev: number; hasScenes?: boolean; turns?: number; waveformsReadable?: number;
          editor?: { brief: AdBrief; aspect: (typeof ASPECTS)[number] } | null;
        };
        if (controller.signal.aborted) return;
        if (data.editor) {
          const { brief, aspect: savedAspect } = data.editor;
          setProduct(brief.product);
          setAudience(brief.audience ?? "");
          setObjective(brief.objective ?? "");
          setCta(brief.cta ?? "");
          setAspect(savedAspect);
          setDirty(false);
        }
        setLegacy(data.rev > 0 && !data.editor);
        setStanding({ rev: data.rev, hasScenes: Boolean(data.hasScenes) });
        setReceipt(null);
        setConflicted(false);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("Could not load the latest plan. Retry before saving.");
      }
    })();
    return () => controller.abort();
  }, [videoId, reload]);

  // THE INSTANT PREVIEW — the pure compile runs client-side (zero network):
  // the same plan the POST will persist, and the SAME receipt the battery
  // pins. Missing product → no plan (the one required field).
  const preview = useMemo(() => {
    const brief: AdBrief = {
      product: product.trim(),
      ...(audience.trim() ? { audience: audience.trim() } : {}),
      ...(objective.trim() ? { objective: objective.trim() } : {}),
      ...(cta.trim() ? { cta: cta.trim() } : {}),
    };
    if (brief.product.length === 0) return null;
    try {
      const plan = compileAdPlan(brief);
      return { plan, receipt: adQualityReceipt(plan), doc: adGraphicsDoc(plan, aspect) };
    } catch {
      return null;
    }
  }, [product, audience, objective, cta, aspect]);

  // The doc must pass the engine validator CLIENT-SIDE too (the compile
  // never shows a plan the server would refuse — the same walls, same
  // wording).
  const docValid = useMemo(() => {
    if (!preview) return null;
    const v = validateGraphicsDoc(preview.doc);
    return v.doc === null ? v.errors : [];
  }, [preview]);

  const compile = useCallback(async () => {
    if (!standing || conflicted || busy) return;
    if (legacy && !window.confirm("Replace the existing plan with this new brief?")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/advertisement/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: {
            product: product.trim(),
            ...(audience.trim() ? { audience: audience.trim() } : {}),
            ...(objective.trim() ? { objective: objective.trim() } : {}),
            ...(cta.trim() ? { cta: cta.trim() } : {}),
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
      setReceipt(data.receipt as PlanReceipt);
      setStanding({ rev: Number(data.rev), hasScenes: true });
      onPlanQueued?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan write failed");
    } finally {
      setBusy(false);
    }
  }, [videoId, product, audience, objective, cta, aspect, standing, onPlanQueued, legacy, busy, conflicted]);

  const shots = preview?.plan.shots ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/3 p-4">
        <div className="flex items-center gap-2 pb-3">
          <Megaphone className="h-4 w-4 text-rose-300" />
          <h3 className="text-sm font-semibold">Campaign brief</h3>
          <span className="ml-auto text-xs text-muted-foreground">
            {!standing ? (error ? "Unavailable" : "Loading…") : standing.rev > 0 ? `Saved version ${standing.rev}` : "New plan"}
            {hasVideo ? " · Render available" : ""}
          </span>
        </div>
        <p className="pb-3 text-xs text-muted-foreground">
          Enter your offer, audience and call to action. Review the four shots below before saving.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className={labelCls}>Product / offer *</Label>
            <Input
              className={inputCls}
              value={product}
              disabled={busy || !standing}
              onChange={(e) => { setProduct(e.target.value); setDirty(true); }}
              placeholder="Acme Training Peaks"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Audience</Label>
            <Input
              className={inputCls}
              value={audience}
              disabled={busy || !standing}
              onChange={(e) => { setAudience(e.target.value); setDirty(true); }}
              placeholder="first-time marathoners"
              maxLength={200}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className={labelCls}>Objective — the value proposition, your own words</Label>
            <Input
              className={inputCls}
              value={objective}
              disabled={busy || !standing}
              onChange={(e) => { setObjective(e.target.value); setDirty(true); }}
              placeholder="A 12-week plan that takes you from couch to your first 10K"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Call to action</Label>
            <Input
              className={inputCls}
              value={cta}
              disabled={busy || !standing}
              onChange={(e) => { setCta(e.target.value); setDirty(true); }}
              placeholder={product.trim() ? deriveCta({ product: product.trim() }) : "Try <product>"}
              maxLength={200}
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
                    aspect === a ? "border-rose-300/60 bg-rose-300/10 text-rose-200" : "border-white/10 text-muted-foreground hover:border-white/30"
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
            disabled={!standing || conflicted || busy || !preview || (Array.isArray(docValid) ? docValid.length > 0 : true)}
            onClick={() => void compile()}
            className="gap-1.5"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Save campaign plan
          </Button>
          {preview === null && (
            <span className="text-xs text-muted-foreground">the product name is the one required field</span>
          )}
        </div>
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

      {/* The shot list — the compiled grammar, previewed live */}
      {shots.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
          <h3 className="pb-2 text-sm font-semibold">The spotlight shots</h3>
          <ol className="space-y-2">
            {shots.map((s, i) => (
              <li key={s.id} className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
                <div className="flex items-center gap-2 pb-0.5">
                  <span className="rounded bg-rose-300/15 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-rose-200">
                    {s.role}
                  </span>
                  <span className="text-xs font-medium">{s.title}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {preview?.receipt.pacing.shotMs[i] ? `${Math.round((preview.receipt.pacing.shotMs[i] ?? 0) / 100) / 10}s` : ""}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{s.narration}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* The QC receipt — the SAME measurement the battery enforces */}
      {preview && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
          <h3 className="pb-2 text-sm font-semibold">The ad QC receipt</h3>
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Hook strength</div>
              <div className="text-sm font-semibold">{preview.receipt.hook.score}/100</div>
              {preview.receipt.hook.cliches.length > 0 && (
                <div className="pt-1 text-xs text-amber-300">cliché: {preview.receipt.hook.cliches.join(", ")}</div>
              )}
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">CTA lands</div>
              <div className="text-sm font-semibold">{preview.receipt.cta.present ? "yes — closing shot" : "MISSING"}</div>
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Pacing</div>
              <div className="text-sm font-semibold">
                {(preview.receipt.pacing.totalMs / 1000).toFixed(1)}s total
              </div>
              {preview.receipt.pacing.violations.length > 0 && (
                <div className="pt-1 text-xs text-amber-300">{preview.receipt.pacing.violations.length} violation(s)</div>
              )}
            </div>
          </div>
          {preview.receipt.declared.length > 0 && (
            <div className="pt-2 text-xs text-muted-foreground">
              Declared: {preview.receipt.declared.join(" · ")}
            </div>
          )}
          {preview.receipt.citedNumbers.length > 0 && (
            <div className="pt-1 text-xs text-muted-foreground">
              Real numbers rendered (cited &quot;creator brief&quot;): {preview.receipt.citedNumbers.join(", ")}
            </div>
          )}
        </div>
      )}

      {standing && standing.rev > 0 && !dirty && !busy && (
        <div className="space-y-2 rounded-xl border border-emerald-300/25 bg-emerald-300/5 p-4">
          <h3 className="text-sm font-semibold text-emerald-200">Review audio before rendering</h3>
          {receipt && <p className="text-xs text-muted-foreground">Hook score {receipt.hook.score}/100 · {receipt.pacing.shotMs.length} shots</p>}
          <p className="text-xs text-muted-foreground">If you changed the script, regenerate the voiceover so it matches the saved plan.</p>
          {onOpenAudio && <Button type="button" size="sm" onClick={onOpenAudio}>Open audio controls</Button>}
        </div>
      )}
    </div>
  );
}
