"use client";

// WB-PRODUCTIZATION Workstream D1 — the DRAW MAP EDITOR: the imported-art
// workflow's Studio surface. The path-authoring engine (draw-map.ts) and
// its route (asset/[assetId]/draw-map) already carry the laws — this
// component is the honest display:
//
//   · the stroke list in DRAW ORDER (the map's order field is the truth,
//     not the array order) with per-stroke controls: reorder, reverse
//     direction, split at a command boundary, hide/show;
//   · the preview IS the export's geometry — the route's derivedSvg rides
//     the SAME applyDrawMap derivation the render reads (one derivation;
//     this editor implements NO animation loop of its own — the placed
//     asset plays through the normal scheduler);
//   · the honest distinctions: the source preview, the pristine identity
//     when no map is stored, and the STALE warning when the map no longer
//     covers the stored fragment (a re-upload under the same id) — never
//     a silent mismatch. A TRACED raster's strokes are labeled as traced —
//     never as the original stroke order;
//   · reset rides DELETE (the pristine identity returns); save rides PUT
//     (the server's cover law judges the map; its errors come back
//     verbatim).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  reorderStroke,
  reverseStroke,
  splitStroke,
  unsplitStroke,
  hideStroke,
  restoreStroke,
  type WhiteboardDrawMap,
} from "@/lib/ibismuh/whiteboard/path-authoring/draw-map";

interface DrawMapGetResponse {
  map: WhiteboardDrawMap;
  initial: boolean;
  pathIds: string[];
  commandCounts: Record<string, number>;
  derivedSvg?: string;
  error?: string;
}

const btn =
  "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";
const btnSolid = `${btn} bg-white text-black hover:bg-white/85`;
const btnGhost = `${btn} bg-white/10 hover:bg-white/20`;
const btnFaint = `${btn} bg-white/5 text-white/60 hover:bg-white/10`;

export interface DrawMapEditorProps {
  videoId: string;
  assetId: string;
  /** The entry's viewBox (the fragment's own coordinate space). */
  viewBox: { w: number; h: number };
  /** The upload's traced provenance (the honest label — a raster trace is
   *  NOT the original stroke order, and the editor says so). */
  traced?: { strokes: number; quality: string; sourceFormat: string };
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}

export default function DrawMapEditor({ videoId, assetId, viewBox, traced, onClose, onSaved, onError }: DrawMapEditorProps) {
  const [payload, setPayload] = useState<DrawMapGetResponse | null>(null);
  const [map, setMap] = useState<WhiteboardDrawMap | null>(null);
  const [staleWarning, setStaleWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState<"load" | "save" | "reset" | null>("load");
  const [splitFor, setSplitFor] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setBusy("load");
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset/${encodeURIComponent(assetId)}/draw-map`, { cache: "no-store" });
      const body = (await res.json()) as DrawMapGetResponse & { errors?: string[] };
      if (seq !== loadSeq.current) return;
      if (!res.ok) {
        if (body.error) setStaleWarning(body.error);
        onError(body.error ?? "The draw map could not be read");
        return;
      }
      setPayload(body);
      setMap(body.map);
      setStaleWarning(body.error ?? null);
    } catch {
      onError("The draw map could not be read — the network refused");
    } finally {
      if (seq === loadSeq.current) setBusy(null);
    }
  }, [videoId, assetId, onError]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  // The viewBox rides the caller's entry dims (the fragment's own
  // coordinate space) — no parsing games, no second geometry.

  const strokesSorted = map ? [...map.strokes].sort((a, b) => a.order - b.order) : [];
  const hiddenList = map?.hidden ?? [];
  const commandCountsMap = new Map(Object.entries(payload?.commandCounts ?? {}));

  const withMap = (fn: (m: WhiteboardDrawMap) => WhiteboardDrawMap | null) => {
    if (!map) return;
    const next = fn(map);
    if (next) setMap(next);
  };

  const save = async () => {
    if (!map) return;
    setBusy("save");
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset/${encodeURIComponent(assetId)}/draw-map`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ map }),
      });
      const body = (await res.json()) as { map?: WhiteboardDrawMap; derivedSvg?: string; errors?: string[]; error?: string };
      if (!res.ok) {
        // The cover law's errors verbatim (one vocabulary).
        onError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? "The draw map was refused"));
        return;
      }
      if (body.map && body.derivedSvg !== undefined && payload) {
        setPayload({ ...payload, map: body.map, derivedSvg: body.derivedSvg, initial: false });
        setMap(body.map);
      }
      onSaved(`Draw map saved for "${assetId}" — the derived art re-derives at every load`);
    } catch {
      onError("The draw map save failed — the network refused");
    } finally {
      setBusy(null);
    }
  };

  const reset = async () => {
    setBusy("reset");
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset/${encodeURIComponent(assetId)}/draw-map`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        onError(body.error ?? "The draw map reset failed");
        return;
      }
      onSaved(`"${assetId}" reset — the pristine identity returns`);
      await load();
    } catch {
      onError("The draw map reset failed — the network refused");
    } finally {
      setBusy(null);
    }
  };

  const dirty = payload !== null && map !== null && JSON.stringify(payload.map) !== JSON.stringify(map);

  return (
    <div className="mt-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 p-2.5" aria-label={`Draw map editor for ${assetId}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-cyan-100">
          Draw map — {assetId}
          {payload?.initial ? <span className="ml-1.5 text-white/40">pristine identity</span> : null}
          {dirty ? <span className="ml-1.5 text-amber-200">unsaved</span> : null}
        </p>
        <button onClick={onClose} className={btnFaint} aria-label="Close the draw map editor">
          Close
        </button>
      </div>

      {staleWarning && (
        <p className="mb-1.5 rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-xs text-amber-100" role="alert">
          {staleWarning}
        </p>
      )}
      {traced && (
        <p className="mb-1.5 text-xs text-white/50">
          Source: a TRACED raster ({traced.strokes} strokes, {traced.quality}, from {traced.sourceFormat.toUpperCase()}) — these are
          recovered strokes, NOT the original stroke order.
        </p>
      )}

      <div className="flex gap-2.5">
        {/* the source preview + the derived preview — the derived bytes are
            the export's own derivation */}
        <div className="shrink-0 space-y-1">
          {payload?.derivedSvg ? (
            <svg
              viewBox={`0 0 ${viewBox.w} ${viewBox.h}`}
              className="h-20 w-20 rounded bg-white/10"
              aria-label={`The derived art for ${assetId}`}
              dangerouslySetInnerHTML={{ __html: payload.derivedSvg }}
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded bg-white/5 text-xs text-white/40">pristine</div>
          )}
          <p className="text-center text-xs text-white/40">derived preview</p>
        </div>

        {/* the ordered stroke list */}
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-xs text-white/50">
            {strokesSorted.length} strokes · draw order top→bottom{map && map.hidden.length > 0 ? ` · ${map.hidden.length} hidden` : ""}
          </p>
          <ul className="max-h-48 space-y-0.5 overflow-y-auto tf-scroll-bar pr-1" aria-label="The stroke list in draw order">
            {strokesSorted.map((s) => {
              const cmdCount = payload?.commandCounts[s.id];
              return (
                <li
                  key={s.id}
                  className={`flex items-center gap-1 rounded px-1 py-0.5 text-xs text-white/80 ${
                    splitFor === s.id ? "bg-white/10" : "hover:bg-white/5"
                  }`}
                >
                  <span className="w-6 shrink-0 text-right tabular-nums text-white/40">{s.order}</span>
                  <span className="min-w-0 flex-1 truncate" title={`${s.id}${cmdCount ? ` · ${cmdCount} commands` : ""}${s.reversed ? " · reversed" : ""}${s.splitAt !== undefined ? ` · split @${s.splitAt}` : ""}`}>
                    {s.id}
                    {s.reversed ? <span className="ml-1 text-amber-200/70">⇄</span> : null}
                    {s.splitAt !== undefined ? <span className="ml-1 text-cyan-200/70">split</span> : null}
                  </span>
                  <button
                    onClick={() => withMap((m) => reorderStroke(m, s.id, Math.max(0, s.order - 1)))}
                    className="rounded px-1 text-white/50 hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Move ${s.id} earlier`}
                    title="Draw earlier"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => withMap((m) => reorderStroke(m, s.id, s.order + 1))}
                    className="rounded px-1 text-white/50 hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Move ${s.id} later`}
                    title="Draw later"
                  >
                    ↓
                  </button>
                  <button
                    onClick={() => withMap((m) => reverseStroke(m, s.id))}
                    className="rounded px-1 text-white/50 hover:bg-white/10 disabled:opacity-30"
                    aria-label={`${s.reversed ? "Restore" : "Reverse"} the direction of ${s.id}`}
                    title={s.reversed ? "Restore direction" : "Draw from the end"}
                  >
                    ⇄
                  </button>
                  <button
                    onClick={() => setSplitFor(splitFor === s.id ? null : s.id)}
                    disabled={!cmdCount || cmdCount < 2 || s.splitAt !== undefined}
                    className="rounded px-1 text-white/50 hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Split ${s.id} at a command boundary`}
                    title={s.splitAt !== undefined ? "Already split — unsplit first" : "Split at a command boundary"}
                  >
                    ✂
                  </button>
                  <button
                    onClick={() => withMap((m) => hideStroke(m, s.id))}
                    disabled={strokesSorted.length <= 1}
                    className="rounded px-1 text-white/50 hover:bg-white/10 disabled:opacity-30"
                    aria-label={`Hide ${s.id}`}
                    title={strokesSorted.length <= 1 ? "The last drawable stroke stays — an asset with nothing to draw is not an asset" : "Hidden strokes never render"}
                  >
                    ◼
                  </button>
                </li>
              );
            })}
            {hiddenList.map((hid) => (
              <li key={hid} className="flex items-center gap-1 rounded px-1 py-0.5 text-xs text-white/35">
                <span className="w-6 shrink-0 text-right tabular-nums">—</span>
                <span className="min-w-0 flex-1 truncate line-through">{hid}</span>
                <span className="shrink-0 text-white/40">hidden</span>
                <button
                  onClick={() => withMap((m) => restoreStroke(m, hid))}
                  className="rounded px-1 text-white/50 hover:bg-white/10"
                  aria-label={`Show ${hid}`}
                  title="Show the stroke (appends last in draw order)"
                >
                  ◻
                </button>
              </li>
            ))}
          </ul>
          {splitFor && payload && (() => {
            const cmdCount = payload.commandCounts[splitFor] ?? 0;
            return (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded bg-black/30 px-2 py-1.5 text-xs text-white/70">
                <span>split &quot;{splitFor}&quot; at command</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, cmdCount - 1)}
                  defaultValue={Math.max(1, Math.floor(cmdCount / 2))}
                  id={`split-at-${splitFor}`}
                  className="w-14 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-xs tabular-nums"
                  aria-label={`Split ${splitFor} at command index (1–${Math.max(1, cmdCount - 1)})`}
                />
                <span>/ {cmdCount}</span>
                <button
                  onClick={() => {
                    const el = document.getElementById(`split-at-${splitFor}`) as HTMLInputElement | null;
                    const at = el ? Number(el.value) : NaN;
                    withMap((m) => splitStroke(m, splitFor, at, commandCountsMap));
                    setSplitFor(null);
                  }}
                  className={btnGhost}
                >
                  Split
                </button>
                <button
                  onClick={() => {
                    withMap((m) => unsplitStroke(m, splitFor));
                    setSplitFor(null);
                  }}
                  className={btnFaint}
                  title="Clear the split (the pristine stroke returns)"
                >
                  Unsplit
                </button>
              </div>
            );
          })()}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button onClick={() => void save()} disabled={busy !== null || !dirty} className={btnSolid}>
          {busy === "save" ? "Saving…" : dirty ? "Save draw map" : "Saved"}
        </button>
        <button onClick={() => void reset()} disabled={busy !== null || payload?.initial} className={btnGhost} title="Reset to the pristine identity (the map object is removed; the fragment is untouched)">
          {busy === "reset" ? "Resetting…" : "Reset to pristine"}
        </button>
        <button onClick={() => void load()} disabled={busy !== null} className={btnFaint}>
          Reload
        </button>
        <span className="text-xs text-white/40">
          the preview rides the SAME derivation the render reads — no second geometry
        </span>
      </div>
    </div>
  );
}
