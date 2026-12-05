"use client";

// WB-PLAYBOOKS Phase Two — the Direction workspace inside the EXISTING board
// editor rail (the directive's §13.2: a section within the rail, never a
// second editor column).
//
// The laws this panel obeys:
//   PREVIEW DOES NOT MUTATE — a reviewed resolution previews through the
//   studio's canvas-preview override (component state only); the saved
//   project, the working buffer and the creator's overrides are untouched
//   until the creator presses Apply.
//   REVISION-BOUND — every review binds the rev it was computed against;
//   a rev change marks the review STALE (recompute required) and the apply
//   is blocked (the server re-verifies the hash anyway — double-locked).
//   HONEST — conflicts block; advisory and unsupported live in their own
//   labeled buckets; the sample policy is never faked; provenance origins
//   are named on every change row.
//   ACCESSIBLE — real buttons, labeled radiogroups, visible focus rings,
//   live-region status announcements, keyboard-first.

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PlaybookApplyScope,
  PlaybookResolution,
} from "@/lib/ibismuh/playbooks/contract";
import type { WhiteboardDocMeta } from "@/lib/ibismuh/playbooks/provenance";
import type { WhiteboardProject } from "@/lib/ibismuh/whiteboard/storyboard";

// ---------------------------------------------------------------------------
// Catalogue wire shapes (mirror GET /api/playbooks/catalog).
// ---------------------------------------------------------------------------

interface DirectionCatalogRow {
  id: string;
  version: string;
  name: string;
  promise: string;
  signature: string;
  audience: string;
  bestFor: string[];
  avoidWhen: string[];
  lanes: string[];
  profiles: string[];
  status: string;
  unsupported: { path: string; reason: string }[];
  hardConstraints: { path: string; expect: string; enforcement: string; corrective: string }[];
  advisory: { path: string; note: string }[];
  sample: { kind: string; note: string };
}

interface DirectionCatalog {
  rows: DirectionCatalogRow[];
  currentVersions: Record<string, string>;
  adapterVersion: string;
}

const ORIGIN_LABELS: Record<string, string> = {
  authored: "your choice",
  playbook_default: "direction",
  system_default: "house default",
  system_clamped: "clamped (engine)",
  unknown_legacy: "legacy (preserved)",
};

const ORIGIN_STYLES: Record<string, string> = {
  authored: "bg-emerald-500/15 text-emerald-300",
  playbook_default: "bg-white/15 text-white/80",
  system_default: "bg-white/10 text-white/60",
  system_clamped: "bg-amber-500/15 text-amber-300",
  unknown_legacy: "bg-white/5 text-white/50",
};

export interface DirectionPanelProps {
  videoId: string;
  /** The doc rev the panel is mounted against (stale-review detection). */
  rev: number;
  /** The doc's persisted playbook/provenance block (absent = no direction). */
  meta?: WhiteboardDocMeta | null;
  /** Unsaved buffer edits block the apply (protect unrelated work). */
  dirty: boolean;
  /** Show the proposed state on the canvas (preview override) / clear it. */
  onPreview: (project: WhiteboardProject | null) => void;
  /** An accepted apply: the studio refreshes rev/project/meta + buffer. */
  onApplied: (rev: number, project: WhiteboardProject, meta?: WhiteboardDocMeta) => void;
}

const btn = "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";
const btnSolid = `${btn} bg-white text-black hover:bg-white/85`;
const btnGhost = `${btn} bg-white/10 hover:bg-white/20`;
const btnFaint = `${btn} bg-white/5 text-white/60 hover:bg-white/10`;

export default function DirectionPanel({
  videoId,
  rev,
  meta,
  dirty,
  onPreview,
  onApplied,
}: DirectionPanelProps) {
  const [catalog, setCatalog] = useState<DirectionCatalog | null>(null);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scope, setScope] = useState<PlaybookApplyScope>("unmodified-only");
  const [selectedScenes, setSelectedScenes] = useState<Set<string>>(new Set());
  const [allConfirmed, setAllConfirmed] = useState(false);
  const [resolution, setResolution] = useState<PlaybookResolution | null>(null);
  const [resolutionRev, setResolutionRev] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const statusRef = useRef<HTMLParagraphElement | null>(null);

  // The catalogue fetch — failure degrades to an honest note, never a
  // broken rail (the additive law: without the panel the editor is
  // byte-identical to before).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/playbooks/catalog")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: DirectionCatalog) => {
        if (!cancelled) setCatalog(body);
      })
      .catch(() => {
        if (!cancelled) setCatalogUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A rev change invalidates any standing review (the stale-result law):
  // staleness is DERIVED at render time (never set in an effect), the
  // apply is blocked, and the server's hash law double-locks the drift.
  const stale = resolution !== null && resolutionRev !== null && rev !== resolutionRev;

  const activeMeta = meta?.playbook ?? null;
  const activeName = activeMeta
    ? (catalog?.rows.find((r) => r.id === activeMeta.id)?.name ?? activeMeta.id)
    : null;

  const review = useCallback(async () => {
    if (!catalog || !selectedId) return;
    const version = catalog.currentVersions[selectedId];
    if (!version) {
      setResolveError("That direction has no published version — pick another.");
      return;
    }
    setResolving(true);
    setResolveError(null);
    setApplyError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/playbook/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playbookId: selectedId,
          playbookVersion: version,
          applyScope: scope,
          ...(scope === "selected-scenes" ? { sceneIds: [...selectedScenes] } : {}),
          overrides: {},
        }),
      });
      const body = (await res.json()) as {
        resolution?: PlaybookResolution;
        error?: string;
        currentRev?: number;
      };
      if (!res.ok || !body.resolution) {
        setResolveError(body.error ?? body.resolution?.message ?? `Resolution failed (HTTP ${res.status})`);
        setResolution(null);
        setResolutionRev(null);
        onPreview(null);
        return;
      }
      const r = body.resolution;
      if (!r.ok) {
        // Typed fail-safe results (unknown playbook/version/retired/lane)
        // surface verbatim — never a silent fallback.
        setResolveError(r.message ?? r.code);
        setResolution(null);
        setResolutionRev(null);
        onPreview(null);
        return;
      }
      setResolution(r);
      setResolutionRev(body.currentRev ?? rev);
      setResolveError(null);
      setShowDetails(true);
      onPreview(r.proposed ?? null);
    } catch (e) {
      setResolveError(e instanceof Error ? e.message : "Resolution request failed");
    } finally {
      setResolving(false);
    }
  }, [catalog, selectedId, scope, selectedScenes, videoId, rev, onPreview]);

  const cancelReview = useCallback(() => {
    setResolution(null);
    setResolutionRev(null);
    setResolveError(null);
    setApplyError(null);
    onPreview(null);
  }, [onPreview]);

  const apply = useCallback(async () => {
    if (!resolution?.proposed || !resolution.meta?.playbook || resolutionRev === null) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rev: resolutionRev,
          playbookApply: {
            playbookId: resolution.meta.playbook.id,
            playbookVersion: resolution.meta.playbook.version,
            applyScope: resolution.meta.playbook.scope,
            ...(resolution.meta.playbook.sceneIds ? { sceneIds: resolution.meta.playbook.sceneIds } : {}),
            overrides: {},
            resolutionHash: resolution.meta.playbook.resolutionHash,
          },
        }),
      });
      const body = (await res.json()) as {
        rev?: number;
        project?: WhiteboardProject;
        meta?: WhiteboardDocMeta;
        error?: string;
      };
      if (!res.ok || typeof body.rev !== "number" || !body.project) {
        setApplyError(body.error ?? `Apply failed (HTTP ${res.status})`);
        return;
      }
      onPreview(null);
      setResolution(null);
      setResolutionRev(null);
      onApplied(body.rev, body.project, body.meta);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : "Apply request failed");
    } finally {
      setApplying(false);
    }
  }, [resolution, resolutionRev, videoId, onPreview, onApplied]);

  const scenes = (resolution?.proposed ?? null)?.scenes.map((s) => ({ id: s.id })) ?? [];
  const conflicts = resolution?.conflicts ?? [];
  const changes = resolution?.changes ?? [];
  const projectChanges = changes.filter((c) => !c.path.startsWith("scenes."));
  const sceneChanges = changes.filter((c) => c.path.startsWith("scenes."));
  const applyBlocked =
    dirty || stale || conflicts.length > 0 || !resolution?.ok || applying || resolving;

  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
        Production direction — the playbook behind the look
      </p>

      {/* live status (screen readers) */}
      <p ref={statusRef} role="status" aria-live="polite" className="sr-only">
        {resolving
          ? "Resolving the direction review"
          : resolution
            ? "Direction review ready"
            : "No direction review"}
      </p>

      {/* active direction summary */}
      {activeMeta ? (
        <div className="mb-2 rounded-lg border border-white/10 bg-white/5 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/85">{activeName}</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/60">
              v{activeMeta.version}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-white/50">
            Applied {activeMeta.appliedAt ? new Date(activeMeta.appliedAt).toLocaleString() : "at scaffold"} · scope{" "}
            {activeMeta.scope}
          </p>
          <p className="mt-1 font-mono text-[10px] text-white/30">
            hash {activeMeta.resolutionHash.slice(0, 18)}…
          </p>
        </div>
      ) : (
        <p className="mb-2 text-[11px] leading-snug text-white/50">
          No direction applied yet — the board rides the house defaults. Choosing one below never
          overwrites your authored choices.
        </p>
      )}

      {/* the catalogue — honest degradation when unavailable */}
      {catalogUnavailable ? (
        <p className="text-[11px] text-white/40">(direction catalogue unavailable)</p>
      ) : !catalog ? (
        <p className="text-[11px] text-white/40">Loading directions…</p>
      ) : (
        <div role="radiogroup" aria-label="Production direction" className="flex flex-col gap-1.5">
          {catalog.rows.map((row) => {
            const selected = selectedId === row.id;
            return (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setSelectedId(selected ? null : row.id);
                  setResolution(null);
                  setResolutionRev(null);
                  setResolveError(null);
                  onPreview(null);
                }}
                className={`min-h-[44px] rounded-lg border p-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60 ${
                  selected
                    ? "border-white/50 bg-white/10"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white/85">{row.name}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/60">
                    whiteboard · supported
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-white/60">
                  {row.promise}
                </span>
                <span className="mt-1 block text-[10px] leading-snug text-white/40">
                  Best for: {row.bestFor.slice(0, 3).join(" · ")}
                </span>
                <span className="block text-[10px] leading-snug text-white/40">
                  Avoid when: {row.avoidWhen.slice(0, 2).join(" · ")}
                </span>
                {row.sample.kind === "unavailable" && (
                  <span className="mt-1 block text-[10px] italic leading-snug text-white/35">
                    {row.sample.note}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={selectedId === null}
            onClick={() => {
              setSelectedId(null);
              setResolution(null);
              setResolutionRev(null);
              setResolveError(null);
              onPreview(null);
            }}
            className={`min-h-[44px] rounded-lg border border-dashed p-2 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60 ${
              selectedId === null ? "border-white/40 bg-white/5 text-white/70" : "border-white/10 text-white/50 hover:bg-white/5"
            }`}
          >
            Skip — use the house default look
            <span className="mt-0.5 block text-[10px] text-white/40">
              Nothing is applied; the board keeps exactly its current settings.
            </span>
          </button>
        </div>
      )}

      {/* scope selection (only meaningful once a direction is picked) */}
      {catalog && selectedId && (
        <fieldset className="mt-2 rounded-lg border border-white/10 p-2">
          <legend className="px-1 text-[10px] uppercase tracking-wide text-white/40">
            Apply scope
          </legend>
          <div className="flex flex-col gap-1 text-[11px]">
            <label className="flex min-h-[28px] items-center gap-2 text-white/70">
              <input
                type="radio"
                name="wb-playbook-scope"
                checked={scope === "unmodified-only"}
                onChange={() => setScope("unmodified-only")}
                className="accent-white"
              />
              Unmodified settings only (safe default)
            </label>
            <label className="flex min-h-[28px] items-center gap-2 text-white/70">
              <input
                type="radio"
                name="wb-playbook-scope"
                checked={scope === "selected-scenes"}
                onChange={() => setScope("selected-scenes")}
                className="accent-white"
              />
              Selected scenes only
            </label>
            <label className="flex min-h-[28px] items-center gap-2 text-white/70">
              <input
                type="radio"
                name="wb-playbook-scope"
                checked={scope === "all-scenes"}
                onChange={() => setScope("all-scenes")}
                className="accent-white"
              />
              All scenes (explicit restyle)
            </label>
          </div>
          {scope === "selected-scenes" && (
            <div className="mt-1.5 max-h-32 overflow-y-auto tf-scroll-bar rounded border border-white/10 p-1.5">
              {scenes.length === 0 && resolution === null && (
                <p className="text-[10px] text-white/40">
                  Review first to list this board&apos;s scenes.
                </p>
              )}
              {(resolution === null
                ? []
                : [...selectedScenes].length === 0
                  ? []
                  : [...selectedScenes]
              ).map((id) => (
                <label key={id} className="flex min-h-[28px] items-center gap-2 text-[11px] text-white/70">
                  <input
                    type="checkbox"
                    checked={selectedScenes.has(id)}
                    onChange={() => {
                      const next = new Set(selectedScenes);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      setSelectedScenes(next);
                    }}
                    className="accent-white"
                  />
                  {id}
                </label>
              ))}
              {resolution !== null && [...selectedScenes].length === 0 && (
                <div className="flex flex-col gap-1">
                  {scenes.map((s) => (
                    <label key={s.id} className="flex min-h-[28px] items-center gap-2 text-[11px] text-white/70">
                      <input
                        type="checkbox"
                        checked={selectedScenes.has(s.id)}
                        onChange={() => {
                          const next = new Set(selectedScenes);
                          if (next.has(s.id)) next.delete(s.id);
                          else next.add(s.id);
                          setSelectedScenes(next);
                        }}
                        className="accent-white"
                      />
                      {s.id}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          {scope === "all-scenes" && (
            <label className="mt-1.5 flex min-h-[28px] items-start gap-2 text-[11px] text-amber-200/80">
              <input
                type="checkbox"
                checked={allConfirmed}
                onChange={(e) => setAllConfirmed(e.target.checked)}
                className="mt-0.5 accent-white"
              />
              I understand this restyles ambiguous legacy settings across every scene (my explicit
              choices stay preserved).
            </label>
          )}
        </fieldset>
      )}

      {/* review / apply actions */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void review()}
          disabled={!catalog || !selectedId || resolving || applying}
          className={btnGhost}
        >
          {resolving ? "Resolving…" : resolution ? "Recompute review" : "Review changes"}
        </button>
        {resolution && (
          <button type="button" onClick={cancelReview} className={btnFaint}>
            Cancel preview
          </button>
        )}
        {resolution?.ok && resolution.proposed && (
          <button
            type="button"
            onClick={() => void apply()}
            disabled={applyBlocked || (scope === "all-scenes" && !allConfirmed)}
            className={btnSolid}
            title={
              dirty
                ? "Save or discard your unsaved board edits first — applying would mix them into the reviewed resolution"
                : conflicts.length > 0
                  ? "Resolve the conflicts below first"
                  : undefined
            }
          >
            {applying ? "Applying…" : "Apply direction"}
          </button>
        )}
      </div>

      {/* the preview honesty banner (mirrors the studio canvas banner) */}
      {resolution?.ok && resolution.proposed && !stale && (
        <p className="mt-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] leading-snug text-white/60">
          Previewing the PROPOSED board on the canvas — nothing is applied until you press
          &ldquo;Apply direction&rdquo;. The canvas preview rides the same compose seam as the
          export.
        </p>
      )}

      {resolveError && (
        <p role="alert" className="mt-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] leading-snug text-red-200">
          {resolveError}
        </p>
      )}
      {applyError && (
        <p role="alert" className="mt-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] leading-snug text-red-200">
          {applyError}
        </p>
      )}
      {dirty && (
        <p className="mt-1.5 text-[11px] leading-snug text-amber-300/80">
          You have unsaved board edits — save or discard them before applying a direction (they
          would otherwise be mixed into the reviewed resolution).
        </p>
      )}

      {/* the field-level review */}
      {resolution?.ok && (
        <div className="mt-2 rounded-lg border border-white/10 bg-black/20">
          <button
            type="button"
            onClick={() => setShowDetails((s) => !s)}
            aria-expanded={showDetails}
            className="flex min-h-[36px] w-full items-center justify-between px-2 py-1.5 text-left text-[11px] font-medium text-white/70 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
          >
            <span>
              Review — {changes.length} change{changes.length === 1 ? "" : "s"},{" "}
              {conflicts.length} conflict{conflicts.length === 1 ? "" : "s"},{" "}
              {(resolution.preserved ?? []).length} preserved
            </span>
            <span aria-hidden>{showDetails ? "▾" : "▸"}</span>
          </button>
          {showDetails && (
            <div className="space-y-2 border-t border-white/10 px-2 py-2 text-[11px]">
              {conflicts.length > 0 && (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2">
                  <p className="font-semibold text-red-200">Conflicts (apply blocked)</p>
                  <ul className="mt-1 space-y-1">
                    {conflicts.map((c) => (
                      <li key={c.path} className="leading-snug text-red-100/90">
                        <span className="font-mono text-[10px]">{c.path}</span> — {c.reason}
                        <span className="block text-red-200/70">Fix: {c.corrective}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {projectChanges.length > 0 && (
                <div>
                  <p className="font-medium uppercase tracking-wide text-white/40">Project settings</p>
                  <ul className="mt-1 space-y-1">
                    {projectChanges.map((c) => (
                      <li key={c.path} className="flex flex-wrap items-center gap-1.5 leading-snug">
                        <span className="font-mono text-[10px] text-white/60">{c.path}</span>
                        <span className="text-white/50">
                          {String(c.from ?? "—")} → <span className="text-white/85">{String(c.to)}</span>
                        </span>
                        <span className={`rounded px-1 py-0.5 text-[9px] ${ORIGIN_STYLES[c.origin] ?? "bg-white/10"}`}>
                          {ORIGIN_LABELS[c.origin] ?? c.origin}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {sceneChanges.length > 0 && (
                <div>
                  <p className="font-medium uppercase tracking-wide text-white/40">Scenes</p>
                  <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto tf-scroll-bar">
                    {sceneChanges.map((c) => (
                      <li key={c.path} className="flex flex-wrap items-center gap-1.5 leading-snug">
                        <span className="font-mono text-[10px] text-white/60">{c.path}</span>
                        <span className="text-white/50">
                          {String(c.from ?? "—")} → <span className="text-white/85">{String(c.to)}</span>
                        </span>
                        <span className={`rounded px-1 py-0.5 text-[9px] ${ORIGIN_STYLES[c.origin] ?? "bg-white/10"}`}>
                          {ORIGIN_LABELS[c.origin] ?? c.origin}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(resolution.preserved ?? []).length > 0 && (
                <p className="leading-snug text-white/45">
                  Preserved (untouched): {(resolution.preserved ?? []).length} setting
                  {(resolution.preserved ?? []).length === 1 ? "" : "s"} — your authored and legacy
                  values stay exactly as they are.
                </p>
              )}

              {(resolution.enforced ?? []).length > 0 && (
                <p className="leading-snug text-white/45">
                  Enforced constraints:{" "}
                  {(resolution.enforced ?? [])
                    .map((e) => `${e.path} (${e.reason})`)
                    .join("; ")}
                </p>
              )}

              {(resolution.advisory ?? []).length > 0 && (
                <div>
                  <p className="font-medium uppercase tracking-wide text-white/40">
                    Advisory only (never applied)
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {(resolution.advisory ?? []).map((a) => (
                      <li key={a.path} className="leading-snug text-white/50">
                        <span className="font-mono text-[10px]">{a.path}</span> — {a.note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(resolution.unsupported ?? []).length > 0 && (
                <div>
                  <p className="font-medium uppercase tracking-wide text-white/40">
                    Not supported by this lane (honest)
                  </p>
                  <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto tf-scroll-bar">
                    {(resolution.unsupported ?? []).map((u) => (
                      <li key={u.path} className="leading-snug text-white/50">
                        <span className="font-mono text-[10px]">{u.path}</span> — {u.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(resolution.warnings ?? []).length > 0 && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2">
                  <ul className="space-y-0.5">
                    {(resolution.warnings ?? []).map((w, i) => (
                      <li key={i} className="leading-snug text-amber-100/80">
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="font-mono text-[10px] text-white/30">
                resolution {resolution.resolutionHash?.slice(0, 24)}… · bound to rev{" "}
                {resolutionRev}
                {stale ? " (STALE — recompute)" : ""}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
