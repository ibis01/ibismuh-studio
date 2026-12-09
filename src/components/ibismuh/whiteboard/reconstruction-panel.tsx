"use client";

// WB-RECON M2 — the RECONSTRUCTION PANEL (master prompt §10, the Studio
// integration): the explicit "Create drawable asset from image" entry, the
// candidate lifecycle display, and the author review surface.
//
// LAWS THIS PANEL KEEPS (they are the master prompt's, not ours):
//   • EXPLICIT entry only — the ordinary upload path is untouched; nothing
//     silently triggers GPU work (§3.11). The button names the cost.
//   • The GET /reconstruction list route is the lifecycle's source of
//     truth — the panel POLLS it (2 s while anything is active, 15 s
//     idle); it never assumes a job's outcome.
//   • The review surface renders previewSvg (the wall-admitted fragment,
//     re-run by the GET route) — NEVER the raw stored document (the raw
//     bytes are audit material, §6.2, and carry pre-sanitization content).
//   • Approval is an explicit author act (approve / reject buttons wired to
//     the POST decision route; a generated candidate NEVER becomes an asset
//     because a job completed, §9.2).
//   • Provider-absent is a readable state: the 503's fix is shown verbatim.
//   • After approval the asset enters the library through the existing
//     seam — onApproved refreshes the palette; onPlace places it in the
//     current scene through the studio's own placement mutation (M3).
import { useCallback, useEffect, useRef, useState } from "react";

interface CandidateRow {
  candidateId: string;
  jobStatus: "queued" | "running" | "completed" | "failed" | string;
  error?: string | null;
  createdAt: string;
  requestedBy?: string;
  sourceMime: string;
  candidateStatus: string | null;
  rejectedReason: string | null;
  approvedAt: string | null;
  summary: {
    provider: string;
    model: string;
    modelRevision?: string;
    manifest?: { total: number; byStatus: Record<string, number>; reviewRequired: number };
    admission?: { ok: boolean; paths: number; commands: number } | null;
  } | null;
}

interface ElementManifestEntry {
  id: string;
  groupId?: string;
  role: string;
  status: string;
  drawOrderCandidate: number;
  dependencies?: string[];
  reviewRequired: boolean;
  evidence: string[];
  reversed?: boolean;
}

interface CandidateDetail {
  candidateId: string;
  /** The server's compiled-asset id (receipt.compiledAsset.id) — the ONLY
   *  id the standalone "Place in scene" uses; the UI never re-derives it. */
  approvedAssetId?: string | null;
  receipt: {
    status?: string;
    input?: { sourceMime?: string; sourceWidth?: number; sourceHeight?: number };
    provider?: { id?: string; model?: string; modelRevision?: string; temperature?: number; latencyMs?: number; tokenCount?: number };
    census?: { unsupported?: { total: number; features?: Record<string, number> } };
    normalization?: { warnings?: string[] };
    manifest?: { total?: number; byStatus?: Record<string, number>; sequenceVersion?: string };
    admission?: { ok?: boolean; paths?: number; commands?: number } | null;
    quality?: {
      outcome: string;
      summary: string;
      reasons: string[];
      metrics: {
        structuralCoverage: number;
        fidelity: number;
        aspectDrift: number;
        noiseStrokes: number;
        duplicatePairs: number;
        strokeWidthSpread: number;
        progressiveShare: number;
        completeness: number;
      };
    } | null;
  };
  manifest: ElementManifestEntry[] | null;
  revision: { hidden: string[]; reversed: string[]; editedBy?: string; editedAt?: string } | null;
  fallback: {
    ceiling: "A" | "B" | "C" | "D" | "E" | "F";
    summary: string;
    reasons: string[];
    counts: Record<string, number>;
  } | null;
  previewSvg: string | null;
  previewViewBox: { w: number; h: number } | null;
  previewErrors: string[] | null;
}

const STATUS_BADGE: Record<string, string> = {
  queued: "bg-amber-500/20 text-amber-200",
  running: "bg-cyan-500/20 text-cyan-200",
  completed: "bg-emerald-500/20 text-emerald-200",
  failed: "bg-red-500/20 text-red-200",
  normalized: "bg-cyan-500/20 text-cyan-200",
  approved: "bg-emerald-500/20 text-emerald-200",
  rejected: "bg-red-500/20 text-red-200",
};

function badge(status: string | null | undefined): string {
  if (!status) return "bg-white/10 text-white/50";
  return STATUS_BADGE[status] ?? "bg-white/10 text-white/60";
}

/** The approved asset's id comes from the SERVER (the approval response's
 *  assetId, or the detail GET's approvedAssetId = receipt.compiledAsset.id).
 *  The UI never re-derives it — one id authority. */

export interface ReconstructionPanelProps {
  videoId: string;
  /** Refresh the palette after an approval (the library gained an asset).
   *  RETURNS the refresh's promise — the panel awaits it BEFORE placing, so
   *  the approved row is in the library when the fit runs (the race fix). */
  onApproved: (assetId: string) => void | Promise<void>;
  /** Place an approved asset into the current scene (the studio's own
   *  add-placement mutation — no second placement vocabulary). */
  onPlace: (assetId: string) => void;
}

export default function ReconstructionPanel({ videoId, onApproved, onPlace }: ReconstructionPanelProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<CandidateRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CandidateDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The approval route's returned asset id (server truth; the detail GET's
  // approvedAssetId re-affirms it) — the standalone "Place in scene" uses it.
  const [approvedAssetId, setApprovedAssetId] = useState<string | null>(null);
  // The EXISTING storyboard DTO (GET /storyboard — no second data model):
  // the scene selector lists only scenes WITH stored art. Explicit-only:
  // the selector never triggers anything by itself.
  const [sceneRows, setSceneRows] = useState<Array<{ index: number; title: string; hasImage: boolean }>>([]);
  const [sceneIdx, setSceneIdx] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/reconstruction`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { candidates?: CandidateRow[] };
      setRows(body.candidates ?? []);
    } catch {
      /* polling failure is transient — the next tick retries */
    }
  }, [videoId]);

  const loadDetail = useCallback(async (candidateId: string) => {
    setBusy(`detail:${candidateId}`);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/reconstruction/${candidateId}`, { cache: "no-store" });
      const body = (await res.json()) as CandidateDetail & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Failed to load the candidate");
        setDetail(null);
        return;
      }
      setDetail(body);
      setApprovedAssetId(body.approvedAssetId ?? null);
    } catch {
      setError("Failed to load the candidate");
    } finally {
      setBusy(null);
    }
  }, [videoId]);

  // The lifecycle poll: fast while anything is queued/running, slow when idle.
  useEffect(() => {
    if (!open) return;
    // Deferred so lint's set-state-in-effect rule is satisfied (the house
    // pattern, whiteboard-studio.tsx): the fetch's first setState leaves
    // the effect's synchronous stack.
    queueMicrotask(() => void refresh());
    const active = rows.some((r) => r.jobStatus === "queued" || r.jobStatus === "running");
    const id = setInterval(() => void refresh(), active ? 2000 : 15000);
    return () => clearInterval(id);
  }, [open, rows, refresh]);

  // Auto-open the review when the selected candidate completes.
  useEffect(() => {
    if (!selectedId) return;
    const row = rows.find((r) => r.candidateId === selectedId);
    if (row && row.jobStatus === "completed" && (!detail || detail.candidateId !== selectedId)) {
      queueMicrotask(() => void loadDetail(selectedId));
    }
  }, [rows, selectedId, detail, loadDetail]);

  // The storyboard DTO (the EXISTING route): fetched once per open, so the
  // scene selector can list scenes with stored art. A scene's existence
  // NEVER triggers reconstruction — only the explicit Rebuild button does.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    queueMicrotask(async () => {
      try {
        const res = await fetch(`/api/videos/${videoId}/storyboard`, { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { scenes?: Array<{ index: number; title: string; hasImage: boolean }> };
        if (!cancelled) setSceneRows(body.scenes ?? []);
      } catch {
        /* the selector degrades to empty — file reconstruction unaffected */
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, videoId]);

  const submitReference = async (file: File) => {
    setBusy("reconstruct");
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset/reconstruct`, { method: "POST", body: form });
      const body = (await res.json()) as { accepted?: boolean; candidateId?: string; error?: string };
      if (!res.ok) {
        setError(body.error ?? "Reconstruction request failed");
        return;
      }
      setNotice(`Candidate ${body.candidateId} queued — the reference is being rebuilt as drawable vectors`);
      setSelectedId(body.candidateId ?? null);
      setDetail(null);
      await refresh();
    } catch {
      setError("Reconstruction request failed");
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // The explicit "storyboard image → drawable asset" workflow: the video's
  // OWN stored scene art rides the SAME route through the 'scene' field
  // (mutually exclusive with 'file' — one request names one source).
  const submitSceneReference = async () => {
    if (sceneIdx === null) return;
    setBusy("reconstruct");
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("scene", String(sceneIdx));
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset/reconstruct`, { method: "POST", body: form });
      const body = (await res.json()) as { accepted?: boolean; candidateId?: string; error?: string };
      if (!res.ok) {
        setError(body.error ?? "Reconstruction request failed");
        return;
      }
      const label = sceneRows.find((s) => s.index === sceneIdx)?.title;
      setNotice(`Rebuilding scene ${sceneIdx}${label ? ` ("${label}")` : ""} — candidate ${body.candidateId} queued from the stored storyboard image`);
      setSelectedId(body.candidateId ?? null);
      setDetail(null);
      await refresh();
    } catch {
      setError("Reconstruction request failed");
    } finally {
      setBusy(null);
    }
  };

  const decide = async (action: "approve" | "reject") => {
    if (!detail) return;
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/reconstruction/${detail.candidateId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await res.json()) as { status?: string; assetId?: string; error?: string; errors?: string[] };
      if (!res.ok) {
        setError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? `The ${action} was refused`));
        return;
      }
      if (action === "approve" && body.assetId) {
        setApprovedAssetId(body.assetId);
        setNotice(`Approved — asset "${body.assetId}" is in the library; the palette refresh completes first, then the asset places into the scene`);
        // THE RACE FIX: the refresh is AWAITED (onApproved returns the
        // refresh's promise) — the approved row is IN the library before
        // the safe-area fit looks it up, and the refresh's doc checkpoint
        // lands BEFORE the placement (never after it).
        await onApproved(body.assetId);
        onPlace(body.assetId);
      } else {
        setNotice("Candidate rejected — the receipt records the decision; the raw output stays for audit");
      }
      await refresh();
      await loadDetail(detail.candidateId);
    } catch {
      setError(`The ${action} failed`);
    } finally {
      setBusy(null);
    }
  };

  // WB-RECON M7 — the AUTHOR REVISION: hide/show + direction flips persist
  // as a candidate revision (the pristine bytes stay untouched); the
  // preview re-renders the EDITED revision and approval compiles it.
  const patchRevision = async (hidden: string[], reversed: string[]) => {
    if (!detail) return;
    setBusy("revision");
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/reconstruction/${detail.candidateId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hidden, reversed }),
      });
      const body = (await res.json()) as { revision?: { hidden: string[]; reversed: string[] } | null; error?: string; errors?: string[] };
      if (!res.ok) {
        setError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? "The edit was refused"));
        return;
      }
      setNotice(body.revision ? "Revision saved — the preview shows what approval will compile" : "Revision cleared");
      await loadDetail(detail.candidateId);
    } catch {
      setError("The edit failed");
    } finally {
      setBusy(null);
    }
  };

  if (!open) {
    return (
      <div className="rounded-lg border border-white/10 bg-black/20 p-2.5">
        <label className="cursor-pointer rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/20" title="Rebuild a reference image into a progressive-drawable vector asset through the AI reconstruction worker (explicit action — nothing runs unless you ask)">
          {busy === "reconstruct" ? "Requesting…" : "Create drawable asset from image"}
          <input
            ref={fileRef}
            type="file"
            accept=".png,image/png,.jpg,.jpeg,image/jpeg,.webp,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void submitReference(f);
              setOpen(true);
            }}
          />
        </label>
        <p className="mt-1 text-xs text-white/35">
          AI rebuilds the picture into drawable strokes — you review it before it becomes an asset.
        </p>
        {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
        {notice && <p className="mt-1 text-xs text-emerald-200">{notice}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-2.5" aria-label="Reconstruction candidates">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-white/40">Reconstructed assets — review queue</p>
        <div className="flex items-center gap-1.5">
          <label className="cursor-pointer rounded bg-white/10 px-2 py-1 text-xs text-white/80 hover:bg-white/20">
            {busy === "reconstruct" ? "Requesting…" : "+ New from image"}
            <input
              ref={fileRef}
              type="file"
              accept=".png,image/png,.jpg,.jpeg,image/jpeg,.webp,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void submitReference(f);
              }}
            />
          </label>
          {sceneRows.some((s) => s.hasImage) && (
            <>
              <select
                value={sceneIdx ?? ""}
                onChange={(e) => setSceneIdx(e.target.value ? Number(e.target.value) : null)}
                className="rounded bg-white/10 px-1.5 py-1 text-xs text-white/80"
                aria-label="Storyboard scene to rebuild from its stored image"
                title="Pick one of the video's stored storyboard scene images to rebuild as a drawable asset"
              >
                <option value="">Use storyboard scene…</option>
                {sceneRows
                  .filter((s) => s.hasImage)
                  .map((s) => (
                    <option key={s.index} value={s.index}>
                      Scene {s.index}{s.title ? ` — ${s.title}` : ""}
                    </option>
                  ))}
              </select>
              <button
                onClick={() => void submitSceneReference()}
                disabled={sceneIdx === null || busy !== null}
                className="rounded bg-white/10 px-2 py-1 text-xs text-white/80 hover:bg-white/20 disabled:opacity-40"
                title="Rebuild the selected scene's stored storyboard image into a drawable asset (explicit action — nothing runs unless you ask)"
              >
                {busy === "reconstruct" ? "Requesting…" : "Rebuild scene"}
              </button>
            </>
          )}
          <button onClick={() => setOpen(false)} className="rounded px-1 text-white/40 hover:bg-white/10 hover:text-white/70" title="Collapse the reconstruction panel">▾</button>
        </div>
      </div>
      {error && <p className="mb-1 text-xs text-red-300">{error}</p>}
      {notice && <p className="mb-1 text-xs text-emerald-200">{notice}</p>}

      {rows.length === 0 ? (
        <p className="text-xs text-white/35">No candidates yet — pick an image above to rebuild it as drawable vectors.</p>
      ) : (
        <div className="mb-2 space-y-1">
          {rows.map((r) => (
            <div key={r.candidateId} className={`flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs ${selectedId === r.candidateId ? "bg-white/15" : "bg-white/5"}`}>
              <button
                onClick={() => {
                  setSelectedId(r.candidateId);
                  setDetail(null);
                  if (r.jobStatus === "completed") void loadDetail(r.candidateId);
                }}
                className="min-w-0 flex-1 truncate text-left text-white/80 hover:underline"
                title={`${r.candidateId} — ${r.jobStatus}${r.error ? ` (${r.error})` : ""}`}
              >
                {r.candidateId.slice(0, 14)}… · {new Date(r.createdAt).toLocaleTimeString()}
              </button>
              <span className={`rounded px-1.5 py-0.5 ${badge(r.jobStatus)}`}>{r.jobStatus}</span>
              {r.candidateStatus && <span className={`rounded px-1.5 py-0.5 ${badge(r.candidateStatus)}`}>{r.candidateStatus}</span>}
            </div>
          ))}
          {rows.some((r) => r.jobStatus === "failed" && r.error) && (
            <p className="text-xs text-red-300">{rows.find((r) => r.jobStatus === "failed")?.error}</p>
          )}
        </div>
      )}

      {detail && (
        <div className="space-y-2 border-t border-white/10 pt-2">
          <p className="text-xs text-white/50">
            {detail.receipt.provider?.model ?? "model"} {detail.receipt.provider?.modelRevision ? `· ${detail.receipt.provider.modelRevision}` : ""} · {detail.receipt.provider?.latencyMs ?? "?"} ms · source {detail.receipt.input?.sourceWidth ?? "?"}×{detail.receipt.input?.sourceHeight ?? "?"} {detail.receipt.input?.sourceMime ?? ""}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {/* the reference image — streamed by ?part=source */}
            <img
              src={`/api/videos/${videoId}/whiteboard/reconstruction/${detail.candidateId}?part=source`}
              alt="The reference image the candidate was rebuilt from"
              className="max-h-40 w-full rounded border border-white/10 bg-white object-contain"
            />
            {detail.previewSvg ? (
              <svg
                viewBox={`0 0 ${detail.previewViewBox?.w ?? 100} ${detail.previewViewBox?.h ?? 100}`}
                className="max-h-40 w-full rounded border border-white/10 bg-white"
                aria-label="The admitted candidate fragment (what approval will store)"
                dangerouslySetInnerHTML={{ __html: detail.previewSvg }}
              />
            ) : (
              <div className="flex max-h-40 items-center justify-center rounded border border-red-500/30 bg-red-500/10 p-2 text-center text-xs text-red-200">
                {detail.previewErrors?.join(" · ") ?? "The candidate no longer passes the admission wall — regenerate it"}
              </div>
            )}
          </div>
          {detail.manifest && detail.manifest.length > 0 && (
            <div className="max-h-36 overflow-y-auto tf-scroll-bar rounded border border-white/10" aria-label="Element manifest — statuses, roles and evidence">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-black/60 text-white/50">
                  <tr>
                    <th className="px-1.5 py-1">#</th>
                    <th className="px-1.5 py-1">element</th>
                    <th className="px-1.5 py-1">role</th>
                    <th className="px-1.5 py-1">will draw as</th>
                    <th className="px-1.5 py-1">evidence</th>
                    <th className="px-1.5 py-1" title="Hide/show the element (the revision compiles at approval); flip the draw direction of a stroke">edit</th>
                  </tr>
                </thead>
                <tbody>
                  {[...detail.manifest]
                    .sort((a, b) => a.drawOrderCandidate - b.drawOrderCandidate)
                    .map((m, i) => {
                      const isHidden = (detail.revision?.hidden ?? []).includes(m.id);
                      const isReversed = (detail.revision?.reversed ?? []).includes(m.id) || m.reversed === true;
                      const editable = (detail.receipt.status ?? "normalized") === "normalized";
                      return (
                        <tr key={m.id} className={`border-t border-white/5 ${isHidden ? "text-white/30 line-through" : "text-white/70"}`}>
                          <td className="px-1.5 py-1 tabular-nums text-white/40">{i + 1}</td>
                          <td className="px-1.5 py-1 font-mono">{m.id.length > 16 ? `${m.id.slice(0, 16)}…` : m.id}</td>
                          <td className="px-1.5 py-1">{m.role}</td>
                          <td className="px-1.5 py-1">{m.status}{isReversed ? " · reversed" : ""}</td>
                          <td className="px-1.5 py-1 text-white/40" title={m.evidence.join(" · ")}>{m.evidence[0]?.slice(0, 48) ?? ""}</td>
                          <td className="px-1.5 py-1">
                            {editable && (
                              <span className="inline-flex gap-1">
                                <button
                                  onClick={() => {
                                    const cur = detail.revision;
                                    const hidden = isHidden ? (cur?.hidden ?? []).filter((x) => x !== m.id) : [...(cur?.hidden ?? []), m.id];
                                    void patchRevision(hidden, cur?.reversed ?? []);
                                  }}
                                  disabled={busy !== null}
                                  title={isHidden ? "Show this element again (clear it from the revision)" : "Hide this element — it leaves the compiled revision"}
                                  className="rounded px-1 hover:bg-white/15"
                                >
                                  {isHidden ? "show" : "hide"}
                                </button>
                                {(m.status === "progressive-stroke") && (
                                  <button
                                    onClick={() => {
                                      const cur = detail.revision;
                                      const flipped = isReversed ? (cur?.reversed ?? []).filter((x) => x !== m.id) : [...(cur?.reversed ?? []), m.id];
                                      void patchRevision(cur?.hidden ?? [], flipped);
                                    }}
                                    disabled={busy !== null}
                                    title="Flip the draw direction (the stroke draws from its other end)"
                                    className="rounded px-1 hover:bg-white/15"
                                  >
                                    {isReversed ? "unflip" : "flip"}
                                  </button>
                                )}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
          {detail.receipt.census?.unsupported && detail.receipt.census.unsupported.total > 0 && (
            <p className="text-xs text-amber-200" title={Object.entries(detail.receipt.census.unsupported.features ?? {}).map(([k, v]) => `${k}×${v}`).join(", ")}>
              {detail.receipt.census.unsupported.total} unsupported feature(s) named in the census — their elements are retired, never silently drawn
            </p>
          )}
          {(() => {
            // §13 — the FALLBACK PLAN: the explicit outcome ladder, in author
            // language. E is an author choice, never a silent swap.
            const fb = detail.fallback;
            if (!fb) return null;
            const tone =
              fb.ceiling === "A" || fb.ceiling === "B"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                : fb.ceiling === "C" || fb.ceiling === "D"
                  ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-100"
                  : fb.ceiling === "E"
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
                    : "border-red-500/30 bg-red-500/10 text-red-100";
            const label: Record<string, string> = {
              A: "A — progressive drawing",
              B: "B — handwritten text",
              C: "C — fill reveal",
              D: "D — simplified drawing",
              E: "E — labelled raster reveal",
              F: "F — refused",
            };
            return (
              <div className={`rounded-lg border p-2 ${tone}`} aria-label="The fallback plan (what approving would present)">
                <p className="text-xs font-medium">Fallback plan — {label[fb.ceiling]}</p>
                <p className="mt-0.5 text-xs text-white/70">{fb.summary}</p>
                {fb.reasons.length > 0 && (
                  <p className="mt-1 text-xs text-white/40">{fb.reasons.join(" · ")}</p>
                )}
                {fb.ceiling === "E" && (
                  <p className="mt-1 text-xs text-amber-200/80">
                    Approving stores the honest reveal path; regenerate for drawable vectors — the lane never silently swaps a raster for your strokes.
                  </p>
                )}
              </div>
            );
          })()}
          {(() => {
            // §7 — the ADVISORY quality report (independent of the wall;
            // null = the assessment could not run — the honest absence).
            const q = detail.receipt.quality;
            if (!q) return null;
            const tone =
              q.outcome === "ACCEPTABLE"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                : q.outcome === "ACCEPTABLE_WITH_WARNINGS"
                  ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-100"
                  : q.outcome === "NEEDS_EDITING"
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
                    : "border-red-500/30 bg-red-500/10 text-red-100";
            return (
              <div className={`rounded-lg border p-2 ${tone}`} aria-label="Reconstruction quality assessment (advisory)">
                <p className="text-xs font-medium">{q.outcome} — {q.summary}</p>
                {q.reasons.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-white/60">
                    {q.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-xs text-white/40">
                  coverage {(q.metrics.structuralCoverage * 100).toFixed(0)}% · fidelity {(q.metrics.fidelity * 100).toFixed(0)}% · aspect drift {(q.metrics.aspectDrift * 100).toFixed(0)}% · noise strokes {q.metrics.noiseStrokes} · duplicate pairs {q.metrics.duplicatePairs} · width spread ×{q.metrics.strokeWidthSpread.toFixed(1)} · progressive {(q.metrics.progressiveShare * 100).toFixed(0)}% · completeness {(q.metrics.completeness * 100).toFixed(0)}% · advisory only — the wall&apos;s verdict stands
                </p>
              </div>
            );
          })()}
          {(() => {
            // The SEQUENCE + DECISION FACTS an author needs for a complex
            // diagram (advisory data, never a second authoring vocabulary —
            // the draw-map editor stays the post-approval authority):
            // the sequencing version, the FULL proposed draw order, group
            // sizes, dependencies, and the author's revision state.
            const m = detail.manifest ?? [];
            if (m.length === 0) return null;
            const ordered = [...m].sort((a, b) => a.drawOrderCandidate - b.drawOrderCandidate);
            const groups = new Map<string, number>();
            for (const e of m) if (e.groupId) groups.set(e.groupId, (groups.get(e.groupId) ?? 0) + 1);
            const withDeps = m.filter((e) => (e.dependencies ?? []).length > 0);
            const seq = detail.receipt.manifest?.sequenceVersion;
            const rev = detail.revision;
            return (
              <div className="rounded-lg border border-white/10 bg-black/20 p-2 text-xs text-white/60" aria-label="Sequence and quality details">
                <p className="font-medium text-white/70">Sequence &amp; decision details</p>
                <p className="mt-0.5 break-words">
                  sequence {seq ?? "unversioned"} · proposed draw order: {ordered.map((e) => e.id).join(" → ")}
                </p>
                {groups.size > 0 && <p className="mt-0.5">groups: {[...groups.entries()].map(([g, c]) => `${g} ×${c}`).join(", ")}</p>}
                {withDeps.length > 0 && (
                  <p className="mt-0.5 break-words">dependencies: {withDeps.map((e) => `${e.id} after ${(e.dependencies ?? []).join("+")}`).join("; ")}</p>
                )}
                {rev && (rev.hidden.length > 0 || rev.reversed.length > 0) && (
                  <p className="mt-0.5">
                    revision: {rev.hidden.length} hidden / {rev.reversed.length} flipped
                    {rev.editedBy ? ` · by ${rev.editedBy}` : ""}
                    {rev.editedAt ? ` · ${new Date(rev.editedAt).toLocaleString()}` : ""}
                  </p>
                )}
              </div>
            );
          })()}
          {detail.receipt.normalization?.warnings && detail.receipt.normalization.warnings.length > 0 && (
            <p className="text-xs text-white/40">{detail.receipt.normalization.warnings.length} normalization warning(s)</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => void decide("approve")}
              disabled={busy !== null || !detail.previewSvg || (detail.receipt.status ?? "") !== "normalized"}
              className="rounded-lg bg-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/40 disabled:opacity-40"
              title={detail.previewSvg ? "Run the wall again, compile the manifest and store the asset through the standard upload seam" : "Not admissible — approve is disabled"}
            >
              {busy === "approve" ? "Approving…" : "Approve → asset"}
            </button>
            <button
              onClick={() => void decide("reject")}
              disabled={busy !== null || (detail.receipt.status ?? "") !== "normalized"}
              className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/30 disabled:opacity-40"
            >
              {busy === "reject" ? "Rejecting…" : "Reject"}
            </button>
            {(detail.receipt.status ?? "") === "approved" && approvedAssetId && (
              <button
                onClick={() => onPlace(approvedAssetId)}
                className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/20"
                title="Add the approved asset to the current scene through the studio's placement editor"
              >
                Place in scene
              </button>
            )}
            {detail.receipt.status === "approved" && <span className="text-xs text-emerald-200">approved</span>}
            {detail.receipt.status === "rejected" && <span className="text-xs text-red-300">rejected</span>}
          </div>
        </div>
      )}
    </div>
  );
}
