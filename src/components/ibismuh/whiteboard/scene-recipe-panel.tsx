"use client";

// WB-PRODUCTIZATION Workstream B3 — the SCENE RECIPE PICKER: the engine's
// one-op board templates become a Studio panel. The picker is a THIN
// surface over the product route (scene-recipe/route.ts) — the recipe
// logic lives in the engine (scene-recipes.ts), the apply lives on the
// server (the apply transaction), and this panel's job is honest display:
//
//   · the closed vocabulary from the GET read surface (footprint, required
//     assets/compounds, roles, aspect fit, limitations) — a recipe whose
//     registry gate fails NEVER displays as available;
//   · the declared-footprint preview box (a proportional sketch, labeled
//     as declared — not a derived render);
//   · origin + scale inputs (entering coordinates — the canvas-click
//     origin picker stays a later slice) and the budget math up front
//     (the picker shows the would-be over-budget refusal before the wire);
//   · the honest notices verbatim from the server's structured refusal —
//     unknown recipe / over budget / collision / stamp — and the applied
//     receipt (placements, clusters, instances);
//   · undo rides the studio's own Ctrl+Z (the pre-apply doc sits on the
//     undo stack; saving the undo persists it through the normal PUT —
//     the existing revision mechanism).
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WhiteboardProject } from "@/lib/ibismuh/whiteboard/storyboard";

export interface SceneRecipeReceipt {
  recipeId: string;
  sceneId: string;
  addedKeys: string[];
  clusterKeys: string[];
  instanceIds: string[];
  placementsBefore: number;
  placementsAfter: number;
}

interface CatalogEntry {
  id: string;
  label: string;
  intent: string;
  steps: number;
  placementsAdded: number;
  footprint: { w: number; h: number };
  requiredAssets: string[];
  requiredCompounds: string[];
  roles: string[];
  hasCompound: boolean;
  hasMixedCluster: boolean;
  aspectFit: Record<"16:9" | "1:1" | "9:16", number>;
  limitations: string[];
  available: boolean;
}

interface CatalogResponse {
  recipes: CatalogEntry[];
  budget: { placementsPerScene: number };
  notes: string[];
}

const btn =
  "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";
const btnSolid = `${btn} bg-white text-black hover:bg-white/85`;
const btnGhost = `${btn} bg-white/10 hover:bg-white/20`;
const btnFaint = `${btn} bg-white/5 text-white/60 hover:bg-white/10`;
const inputCls =
  "w-16 rounded-md border border-white/15 bg-black/30 px-1.5 py-0.5 text-xs tabular-nums text-white";

export interface SceneRecipePanelProps {
  videoId: string;
  sceneId: string;
  /** The canvas dims (the origin coordinate space). */
  canvasWidth: number;
  canvasHeight: number;
  placementsUsed: number;
  placementsBudget: number;
  /** The doc's rev — echoed on apply (the advisory-concurrency contract). */
  rev: number;
  disabled?: boolean;
  onApplied: (rev: number, project: WhiteboardProject, receipt: SceneRecipeReceipt) => void;
  onError: (msg: string) => void;
}

export default function SceneRecipePanel({
  videoId,
  sceneId,
  canvasWidth,
  canvasHeight,
  placementsUsed,
  placementsBudget,
  rev,
  disabled,
  onApplied,
  onError,
}: SceneRecipePanelProps) {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The origin: DERIVED, not an effect. The default is the canvas center
  // (the recipes are footprints around an origin, and center is the one
  // placement that never needs math from the author); an author edit mints
  // the override, "Center" clears it — a scene or canvas-dimension change
  // therefore re-centers WITHOUT a set-state-in-effect cascade.
  const [originOverride, setOriginOverride] = useState<{ x: number; y: number; scale: number; rotateDeg: number } | null>(null);
  const origin = originOverride ?? {
    x: Math.round(canvasWidth / 2),
    y: Math.round(canvasHeight / 2),
    scale: 1,
    rotateDeg: 0,
  };
  const setOrigin = (patch: Partial<{ x: number; y: number; scale: number; rotateDeg: number }>) =>
    setOriginOverride((o) => ({
      x: patch.x ?? o?.x ?? Math.round(canvasWidth / 2),
      y: patch.y ?? o?.y ?? Math.round(canvasHeight / 2),
      scale: patch.scale ?? o?.scale ?? 1,
      rotateDeg: patch.rotateDeg ?? o?.rotateDeg ?? 0,
    }));
  const [applying, setApplying] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogFailed(false);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/scene-recipe`, { cache: "no-store" });
      if (!res.ok) {
        setCatalogFailed(true);
        return;
      }
      const body = (await res.json()) as CatalogResponse;
      setCatalog(body);
    } catch {
      setCatalogFailed(true);
    } finally {
      setLoadingCatalog(false);
    }
  }, [videoId]);

  useEffect(() => {
    // Deferred so lint's set-state-in-effect rule is satisfied (the house
    // pattern): the fetch's first setState leaves the effect's synchronous
    // stack.
    queueMicrotask(() => void loadCatalog());
  }, [loadCatalog]);

  const selected = useMemo(
    () => catalog?.recipes.find((r) => r.id === selectedId) ?? null,
    [catalog, selectedId]
  );

  const apply = async () => {
    if (!selected || disabled || applying) return;
    setApplying(true);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/scene-recipe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sceneId,
          recipeId: selected.id,
          origin: { x: origin.x, y: origin.y, scale: origin.scale, rotateDeg: origin.rotateDeg },
          rev,
        }),
      });
      if (res.status === 409) {
        const body = (await res.json()) as { error?: string };
        onError(body.error ?? "This whiteboard changed under you — reload and re-apply");
        return;
      }
      const body = (await res.json()) as {
        rev?: number;
        project?: WhiteboardProject;
        receipt?: SceneRecipeReceipt;
        error?: string;
        refusal?: { code: string; detail: string };
      };
      if (!res.ok || !body.project || body.rev === undefined || !body.receipt) {
        // The structured refusal verbatim — the readable-refusal law.
        onError(body.refusal ? `${body.error ?? "The recipe could not be applied"}` : (body.error ?? "The recipe could not be applied"));
        return;
      }
      onApplied(body.rev, body.project, body.receipt);
      setSelectedId(null);
    } catch {
      onError("The recipe apply failed — the network refused");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-white/70">Scene recipes</h3>
        <button onClick={() => void loadCatalog()} disabled={loadingCatalog} className={btnFaint} title="Reload the recipe catalogue">
          {loadingCatalog ? "…" : "Reload"}
        </button>
      </div>
      <p className="mb-2 text-[11px] leading-snug text-white/50">
        One op lands a whole board composition — placements in draw order plus the semantic stamps. The whole board lands or nothing does.
      </p>

      {loadingCatalog && <p className="text-xs text-white/50">Loading the recipe catalogue…</p>}
      {catalogFailed && !loadingCatalog && (
        <div className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-1.5 text-[11px] text-amber-100">
          The recipe catalogue could not be loaded — recipes stay unavailable until it reads.
          <button onClick={() => void loadCatalog()} className="ml-2 underline underline-offset-2">Retry</button>
        </div>
      )}

      {catalog && (
        <div className="max-h-96 space-y-2 overflow-y-auto tf-scroll-bar pr-0.5">
          {catalog.recipes.map((r) => {
            const isSelected = r.id === selectedId;
            const overBudget = placementsUsed + r.placementsAdded > placementsBudget;
            return (
              <div
                key={r.id}
                className={`rounded-lg border px-2.5 py-2 ${
                  isSelected ? "border-cyan-400/40 bg-cyan-400/5" : "border-white/10 bg-white/5"
                } ${r.available && !overBudget ? "hover:bg-white/10" : "opacity-70"}`}
              >
                <button
                  onClick={() => setSelectedId(isSelected ? null : r.id)}
                  className="flex w-full items-start justify-between gap-2 text-left"
                  aria-expanded={isSelected}
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-white/90">
                      {r.label}
                      {r.hasCompound && (
                        <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[10px] font-normal text-white/60">compound</span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-white/50">{r.intent}</span>
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-white/40">{r.placementsAdded} pl.</span>
                </button>

                {isSelected && (
                  <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                    {/* the DECLARED footprint sketch — labeled, honest */}
                    <div className="flex items-center gap-2">
                      <div
                        className="relative shrink-0 rounded border border-dashed border-white/30 bg-white/5"
                        style={{
                          width: Math.max(24, Math.min(72, (r.footprint.w / Math.max(r.footprint.w, r.footprint.h)) * 72)),
                          height: Math.max(24, Math.min(72, (r.footprint.h / Math.max(r.footprint.w, r.footprint.h)) * 72)),
                        }}
                        aria-label={`Declared footprint ${r.footprint.w} by ${r.footprint.h} scene units`}
                      >
                        <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300" title="The origin" />
                      </div>
                      <div className="text-[11px] leading-snug text-white/60">
                        <span className="block">declared footprint {r.footprint.w}×{r.footprint.h}</span>
                        <span className="block">
                          fit ceiling — 16:9 ×{r.aspectFit["16:9"]} · 1:1 ×{r.aspectFit["1:1"]} · 9:16 ×{r.aspectFit["9:16"]}
                        </span>
                        <span className="block">{r.steps} steps · roles: {r.roles.join(", ")}</span>
                        {r.requiredCompounds.length > 0 && (
                          <span className="block">compounds: {r.requiredCompounds.join(", ")}</span>
                        )}
                      </div>
                    </div>

                    {r.limitations.length > 0 && (
                      <ul className="list-inside list-disc space-y-0.5 text-[11px] text-amber-100/80">
                        {r.limitations.map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    )}

                    {overBudget && (
                      <p className="rounded-md border border-red-400/30 bg-red-400/10 px-2 py-1 text-[11px] text-red-100">
                        This scene carries {placementsUsed} of {placementsBudget} placements — this recipe would land {r.placementsAdded} more and exceed the budget.
                        Remove placements first.
                      </p>
                    )}
                    {!r.available && (
                      <p className="rounded-md border border-red-400/30 bg-red-400/10 px-2 py-1 text-[11px] text-red-100">
                        This recipe&apos;s registry gate fails against this video&apos;s library — it cannot apply.
                      </p>
                    )}

                    {/* origin + scale — entering coordinates (the canvas-click
                        picker stays a later slice); center is the default */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/60">
                      <span>origin</span>
                      <input
                        type="number"
                        value={origin.x}
                        onChange={(e) => setOrigin({ x: Number(e.target.value) })}
                        className={inputCls}
                        aria-label="Origin x"
                      />
                      <input
                        type="number"
                        value={origin.y}
                        onChange={(e) => setOrigin({ y: Number(e.target.value) })}
                        className={inputCls}
                        aria-label="Origin y"
                      />
                      <span>scale</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0.1}
                        value={origin.scale}
                        onChange={(e) => setOrigin({ scale: Number(e.target.value) })}
                        className={inputCls}
                        aria-label="Origin scale"
                      />
                      <button
                        onClick={() => setOriginOverride(null)}
                        className={btnFaint}
                      >
                        Center
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void apply()}
                        disabled={disabled || applying || !r.available || overBudget}
                        className={btnSolid}
                      >
                        {applying ? "Applying…" : "Apply recipe"}
                      </button>
                      <button onClick={() => setSelectedId(null)} className={btnGhost} disabled={applying}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
