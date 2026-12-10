"use client";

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

export function AdvertisementStudio({ videoId, hasVideo, onPlanQueued }: AdvertisementStudioProps) {
  const [product, setProduct] = useState("");
  const [audience, setAudience] = useState("");
  const [objective, setObjective] = useState("");
  const [cta, setCta] = useState("");
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]>("16:9");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PlanReceipt | null>(null);
  const [docRev, setDocRev] = useState<number | null>(null);
  const [standing, setStanding] = useState<{ rev: number; hasScenes: boolean } | null>(null);

  // The standing state (the envelope rev, whether shots exist).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/videos/${videoId}/advertisement/plan`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { rev?: number; hasScenes?: boolean };
        if (!cancelled) setStanding({ rev: data.rev ?? 0, hasScenes: Boolean(data.hasScenes) });
      } catch {
        /* the surface stays empty — the plan POST is the write path */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId]);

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
          ...(standing?.rev ? { rev: standing.rev } : {}),
        }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "The plan write failed");
        if (data.current && typeof data.current === "object") {
          const cur = data.current as { rev?: number };
          if (typeof cur.rev === "number") setStanding((s) => ({ rev: cur.rev ?? s?.rev ?? 0, hasScenes: s?.hasScenes ?? false }));
        }
        return;
      }
      setReceipt(data.receipt as PlanReceipt);
      setDocRev(typeof data.rev === "number" ? data.rev : null);
      setStanding((s) => ({ rev: typeof data.rev === "number" ? data.rev : s?.rev ?? 0, hasScenes: true }));
      onPlanQueued?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan write failed");
    } finally {
      setBusy(false);
    }
  }, [videoId, product, audience, objective, cta, aspect, standing, onPlanQueued]);

  const shots = preview?.plan.shots ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/3 p-4">
        <div className="flex items-center gap-2 pb-3">
          <Megaphone className="h-4 w-4 text-rose-300" />
          <h3 className="text-sm font-semibold">Advertisement — the spotlight brief</h3>
          <span className="ml-auto text-xs text-muted-foreground">
            {standing?.hasScenes ? `plan landed (doc rev ${docRev ?? standing.rev})` : "no plan yet"}
            {hasVideo ? " · render standing" : ""}
          </span>
        </div>
        <p className="pb-3 text-xs text-muted-foreground">
          The spotlight grammar compiles YOUR words into four push-through shots — hook, value, proof, and a call to
          action that lands last. The engine invents nothing: no statistics, no superlatives — every line is your brief.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className={labelCls}>Product / offer *</Label>
            <Input
              className={inputCls}
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              placeholder="Acme Training Peaks"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Audience</Label>
            <Input
              className={inputCls}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="first-time marathoners"
              maxLength={200}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className={labelCls}>Objective — the value proposition, your own words</Label>
            <Input
              className={inputCls}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="A 12-week plan that takes you from couch to your first 10K"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label className={labelCls}>Call to action</Label>
            <Input
              className={inputCls}
              value={cta}
              onChange={(e) => setCta(e.target.value)}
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
                  onClick={() => setAspect(a)}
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
            disabled={busy || !preview || (Array.isArray(docValid) ? docValid.length > 0 : true)}
            onClick={() => void compile()}
            className="gap-1.5"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Compile the spotlight
          </Button>
          {preview === null && (
            <span className="text-xs text-muted-foreground">the product name is the one required field</span>
          )}
        </div>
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
                  <span className="rounded bg-rose-300/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-200">
                    {s.role}
                  </span>
                  <span className="text-xs font-medium">{s.title}</span>
                  <span className="ml-auto text-[10px] text-muted-foreground">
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
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Hook strength</div>
              <div className="text-sm font-semibold">{preview.receipt.hook.score}/100</div>
              {preview.receipt.hook.cliches.length > 0 && (
                <div className="pt-1 text-[10px] text-amber-300">cliché: {preview.receipt.hook.cliches.join(", ")}</div>
              )}
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">CTA lands</div>
              <div className="text-sm font-semibold">{preview.receipt.cta.present ? "yes — closing shot" : "MISSING"}</div>
            </div>
            <div className="rounded-lg border border-white/8 bg-white/4 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Pacing</div>
              <div className="text-sm font-semibold">
                {(preview.receipt.pacing.totalMs / 1000).toFixed(1)}s total
              </div>
              {preview.receipt.pacing.violations.length > 0 && (
                <div className="pt-1 text-[10px] text-amber-300">{preview.receipt.pacing.violations.length} violation(s)</div>
              )}
            </div>
          </div>
          {preview.receipt.declared.length > 0 && (
            <div className="pt-2 text-[11px] text-muted-foreground">
              Declared: {preview.receipt.declared.join(" · ")}
            </div>
          )}
          {preview.receipt.citedNumbers.length > 0 && (
            <div className="pt-1 text-[11px] text-muted-foreground">
              Real numbers rendered (cited &quot;creator brief&quot;): {preview.receipt.citedNumbers.join(", ")}
            </div>
          )}
        </div>
      )}

      {/* The landed receipt + the next steps (the untouched pipeline) */}
      {receipt && (
        <div className="rounded-xl border border-emerald-300/25 bg-emerald-300/5 p-4">
          <h3 className="pb-1 text-sm font-semibold text-emerald-200">Plan landed — the pipeline takes over</h3>
          <p className="text-xs text-muted-foreground">
            The shots are written ({receipt.pacing.shotMs.length} scenes, doc rev {docRev}). Next: generate the
            voiceover (the shots are spoken like any scene video), then hit Render — the graphics lane renders the ad
            doc natively at $0. The receipt enforces itself: hook {receipt.hook.score}/100
            {receipt.pacing.violations.length > 0 ? `, ${receipt.pacing.violations.length} pacing violation(s) declared` : ", pacing inside the band"}
            .
          </p>
        </div>
      )}
    </div>
  );
}
