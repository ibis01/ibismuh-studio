"use client";

import { rebuildBoard } from "@/lib/ibismuh/scene-illustration";
import { SceneReviewBar } from "../scene-review-bar";
import { useEditorGuard } from "../use-editor-guard";

// S67 — the Whiteboard Studio (E9 Phase A, E1 design §5): scaffold from the
// story, scrub + play per scene through the frame-plan seam, and render.
//
// S68 — Phase B: the studio becomes an EDITOR. The doc's own shapes are the
// editing surface (placements, the four AnimationEvent kinds, camera
// keyframes) — mutated in an immutable working buffer, saved through the
// validated PUT route (rev echo, 409-with-current on conflict, the engine
// validator's verbatim errors). The scheduler's precedence law does the
// heavy lifting: an explicit event is SENIOR, so hand-authored timing pins
// that element and the fill law schedules only the unclaimed rest. The
// canvas stays the frame-plan mirror — what you drag is what renders.
//
// Phase C (palette raw SVG + uploads → E11) and VO-measured editor timing
// of hand-authored scenes stay in their lanes; the measured durations the
// GET route returns (`voMs`) already time scene playback like the render.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { LoadingState } from "@/components/ibismuh/shared";
import type { CatalogAssetMeta } from "@/lib/ibismuh/catalog/contracts";
import { searchRows } from "@/lib/ibismuh/catalog/search";
import { deriveCompoundInstanceId, expandCompound, WB_COMPOUND_INDEX } from "@/lib/ibismuh/whiteboard/compounds";
import {
  compoundGroups,
  deleteCompoundGroup,
  duplicateCompoundGroup,
  groupCentroid,
  groupMembers,
  isGroupLocked,
  nudgeCompoundGroup,
  recomposeCompoundGroup,
  transformCompoundGroup,
  setGroupLock,
  ungroupCompoundGroup,
} from "@/lib/ibismuh/whiteboard/groups";
import { COMPOUND_CHOREOGRAPHY_IDS } from "@/lib/ibismuh/whiteboard/choreography";
// WB-01 — the production-config inspector strip resolves the stored project
// through the SAME canonical resolver the render admission runs (one
// contract; the editor SURFACES it, it never re-derives it — spec §7.7).
import {
  describeWhiteboardProductionConfig,
  hasBlockingDiagnostic,
  resolveWhiteboardProductionConfig,
} from "@/lib/ibismuh/whiteboard/production-config";
import {
  WB_BUDGETS,
  derivePlacementId,
  placementKey,
  type AnimationEvent,
  type CameraEvent,
  type HandStyle,
  type WhiteboardProject,
} from "@/lib/ibismuh/whiteboard/storyboard";
import type { Placement } from "@/lib/ibismuh/whiteboard/svg";
import { estimateNarrationMs, sceneDurationMs, type WordAnchors } from "@/lib/ibismuh/whiteboard/timing";
// WB-P5 Phase 4 (A3) — the draw timeline: the model (the pure laws) + the
// editor surface. Bars derive from the canvas's runtime report; edits ride
// the doc's ONLY timing store (scene.animations).
import DrawTimeline from "./draw-timeline";
import { inkFloorDeficit, overrunRemedies } from "@/lib/ibismuh/whiteboard/draw-timeline-model";
import { voiceCompletionReport } from "@/lib/ibismuh/whiteboard/voice-completion";
import type { WbRuntimeInfo } from "./wb-canvas";
import { WHITEBOARD_PROFILES, WHITEBOARD_PROFILE_IDS, applyWhiteboardProfile } from "@/lib/ibismuh/whiteboard/profiles";
import type { WhiteboardDocMeta } from "@/lib/ibismuh/playbooks/provenance";
import DirectionPanel from "./direction-panel";
import SceneRecipePanel, { type SceneRecipeReceipt } from "./scene-recipe-panel";
import DrawMapEditor from "./draw-map-editor";
import BehaviourInspector from "./behaviour-inspector";
import ReconstructionPanel from "./reconstruction-panel";
// WB-PRODUCTIZATION C4 — the layout warnings reach the Studio: the audit
// runs CLIENT-SIDE over the same leaf-pure lens the benchmark receipt
// records (the canvas already bundles the library, so the viewBox seam
// rides the same import).
import { loadLibrary } from "@/lib/ibismuh/whiteboard/assets";
import { auditSceneLayout } from "@/lib/ibismuh/whiteboard/layout";
import { repetitionNotes, scenePurpose } from "@/lib/ibismuh/whiteboard/director-notes";
import WbCanvas, { type WbEditing } from "./wb-canvas";

interface LibraryEntry {
  id: string;
  w: number;
  h: number;
  tags: string[];
  paths: string[];
  texts: string[];
  /** S69 (Phase C): present on UPLOADED assets — the sanitized fragment
   *  rides the wire (built-ins ship in the client bundle), with the
   *  manifest provenance for the palette's delete affordance. */
  uploaded?: boolean;
  svg?: string;
  bytes?: number;
  uploadedBy?: string;
  /** P0: present on TRACED uploads/AI illustrations — the palette labels
   *  them "traced · N strokes" (provenance from the manifest row). */
  traced?: { strokes: number; quality: string; sourceFormat: string };
}

interface WhiteboardGetResponse {
  project: WhiteboardProject | null;
  rev: number;
  /** WB-PLAYBOOKS Phase Two — the doc's playbook/provenance block
   *  (absent on legacy docs; the Direction panel reads it). */
  meta?: WhiteboardDocMeta;
  library: LibraryEntry[];
  /** Phase B slice 4 — the catalog browser's rows: the full catalog
   *  metadata (the manifest's own rows for built-ins + compounds, the
   *  mechanically derived rows for uploads) so the palette can run the
   *  deterministic search engine CLIENT-SIDE (same query, same order). */
  catalogRows: CatalogAssetMeta[];
  voMs: Record<string, number>;
  budgets: Record<string, number>;
}

export interface WhiteboardStudioProps {
  onDirtyChange?: (dirty: boolean) => void;
  videoId: string;
  /** The video row's hasVideo — lets the surface show the standing render. */
  hasVideo: boolean;
  /** Called after an accepted render enqueue so the dialog refreshes the DTO. */
  onRenderQueued: () => void;
}

type ErrorState = string | null;

const btn =
  "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";
const btnSolid = `${btn} bg-white text-black hover:bg-white/85`;
const btnGhost = `${btn} bg-white/10 hover:bg-white/20`;
const btnFaint = `${btn} bg-white/5 text-white/60 hover:bg-white/10`;
const inputCls =
  "w-20 rounded-md border border-white/15 bg-black/30 px-1.5 py-0.5 text-xs tabular-nums text-white";

export default function WhiteboardStudio({ onDirtyChange, videoId, hasVideo, onRenderQueued }: WhiteboardStudioProps) {
  const [data, setData] = useState<WhiteboardGetResponse | null>(null);
  // The reconstruction panel's approve → place handoff reads the library
  // through THIS ref: onPlace runs right after the awaited refresh, before
  // the next commit — the render-scope `data` would be one beat stale (the
  // safe-area fit would silently skip). load() keeps it current.
  const libraryRef = useRef<WhiteboardGetResponse["library"] | null>(null);
  const [loading, setLoading] = useState(true);
  // Slice 4 — the per-scene word anchors (the SAME ladder the render runs,
  // served by the anchors endpoint): the canvas schedules inside the SPOKEN
  // window exactly like the delivered MP4. Absent/fetch-failed ⇒ undefined
  // ⇒ the estimator — the identical degradation both surfaces apply.
  const [anchorsBySceneId, setAnchorsBySceneId] = useState<Record<string, WordAnchors> | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ErrorState>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // S73 (E5 phase 2): opt in to the LLM scaffold planner — the native rule
  // table stays the free default; the model pass is metered.
  const [aiPlanner, setAiPlanner] = useState(false);

  // Phase B working state: the buffer is the doc-under-edit; `dirty` marks
  // unsaved changes; the canvas plays the BUFFER so edits preview live.
  // WB-P5 Phase 4 — the buffer rides a single DOC state (present + the undo
  // /redo stacks) so every doc mutation is undoable through PURE updaters
  // (no refs, StrictMode-safe; the react-compiler's refs law holds). The
  // checkpoint paths (load/save/scaffold/choreography/discard/conflict/
  // direction) reset the stacks — a saved doc is the new base.
  const [doc, setDoc] = useState<{ present: WhiteboardProject | null; undo: WhiteboardProject[]; redo: WhiteboardProject[] }>({
    present: null,
    undo: [],
    redo: [],
  });
  const buffer = doc.present;
  const [dirty, setDirty] = useState(false);
  useEditorGuard(dirty, onDirtyChange);
  const [editing, setEditing] = useState(false);
  const [selAsset, setSelAsset] = useState<string | null>(null);
  // Phase B — the SELECTED placement INSTANCE (identity key). Two
  // placements of one asset select separately; the library highlight
  // (selAsset) rides along with the instance's asset.
  const [selKey, setSelKey] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ rev: number; project: WhiteboardProject } | null>(null);

  // WB-PLAYBOOKS Phase Two — the canvas-preview override: while a direction
  // review stands, the canvas plays the PROPOSED project (component state
  // ONLY — the buffer, the dirty flag and the saved doc are untouched; any
  // real edit or save clears it). The additive preview law: nothing here
  // mutates project data.
  const [previewProject, setPreviewProject] = useState<WhiteboardProject | null>(null);

  // Phase B slice 4 — the catalog browser state: the free-text query and the
  // category filter feed the deterministic engine (same query → same order,
  // forever).
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogCategory, setCatalogCategory] = useState("");
  // WS9 — the browser's memory + the metadata lens: favorites and recents
  // ride localStorage (per-browser, honest — the plan's "favorites and
  // recent assets"), the scope narrows the ranked hits, and the metadata
  // panel shows the selected row's full catalog record (license,
  // provenance, a11y, complexity — the plan's "metadata and license
  // panel"). The reads are LAZY + WINDOW-GUARDED: the palette renders
  // only after the client-side fetch lands (never on the server), so the
  // first client render reads storage directly — no effect, no cascade.
  const readStoredIds = (key: string): string[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 12) : [];
    } catch {
      return []; // private mode / blocked storage — the memory is a nicety
    }
  };
  const [catalogFavorites, setCatalogFavorites] = useState<ReadonlySet<string>>(
    () => new Set(readStoredIds("wb-catalog-favorites")),
  );
  const [catalogRecents, setCatalogRecents] = useState<string[]>(() => readStoredIds("wb-catalog-recents"));
  const [catalogScope, setCatalogScope] = useState<"all" | "favorites" | "recent">("all");
  const [catalogMetaId, setCatalogMetaId] = useState<string | null>(null);
  // WB-PRODUCTIZATION D1 — the draw map editor's open asset (uploads only).
  const [drawMapAssetId, setDrawMapAssetId] = useState<string | null>(null);
  // WB-PRODUCTIZATION E1 — the behaviour compile ride: the last report's
  // unsupported entries (verbatim) + the compiling flag.
  const [behaviourUnsupported, setBehaviourUnsupported] = useState<{ key: string; stage: string; reason: string }[]>([]);
  const [compilingBehaviours, setCompilingBehaviours] = useState(false);
  const toggleCatalogFavorite = (id: string): void => {
    setCatalogFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem("wb-catalog-favorites", JSON.stringify([...next]));
      } catch {
        // storage blocked — the toggle still works for this session
      }
      return next;
    });
  };
  const rememberCatalogRecent = (id: string): void => {
    setCatalogRecents((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
      try {
        window.localStorage.setItem("wb-catalog-recents", JSON.stringify(next));
      } catch {
        // storage blocked — the recency still works for this session
      }
      return next;
    });
  };

  const [sceneIndex, setSceneIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [tMs, setTMs] = useState(0);
  const [seek, setSeek] = useState<{ tMs: number; nonce: number } | null>(null);
  const seekNonce = useRef(0);

  // WB-P5 Phase 4 — the canvas's runtime REPORT for the current scene: the
  // effective schedule + clock the preview applies (one source — the bars,
  // the transport scale and the ink-floor warning all read this; no shadow
  // schedule lives in the studio). Cleared on scene switches so a stale
  // scene's bars never render; the canvas re-reports on rebuild.
  const [runtimeInfo, setRuntimeInfo] = useState<WbRuntimeInfo | null>(null);
  const onRuntimeReport = useCallback((info: WbRuntimeInfo) => {
    setRuntimeInfo(info);
  }, []);

  // WB-P5 Phase 4 — UNDO/REDO for the editing buffer: PURE state updaters
  // over the doc state (the react-compiler's refs law holds — no ref
  // reads anywhere in the chain). ⌘Z / ⌘⇧Z; the skip-inputs law: a
  // keystroke undo inside a text field stays the TEXT undo.
  const checkpoint = useCallback((p: WhiteboardProject | null) => {
    setDoc({ present: p, undo: [], redo: [] });
  }, []);
  const undo = useCallback(() => {
    setDoc((d) => {
      if (!d.present || d.undo.length === 0) return d;
      const prev = d.undo[d.undo.length - 1];
      return {
        present: prev,
        undo: d.undo.slice(0, -1),
        redo: [d.present, ...d.redo].slice(0, 50),
      };
    });
    setDirty(true);
    setPreviewProject(null); // an undo ends the direction preview
  }, []);
  const redo = useCallback(() => {
    setDoc((d) => {
      if (!d.present || d.redo.length === 0) return d;
      const next = d.redo[0];
      return {
        present: next,
        undo: [...d.undo.slice(-49), d.present],
        redo: d.redo.slice(1),
      };
    });
    setDirty(true);
    setPreviewProject(null);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // THE KEYBOARD LOOP (P2 — external current-main audit): the canvas is
  // pointer-first, so the keyboard needs the full editing loop — arrows
  // nudge the selected instance (Shift = 1 px fine), Escape deselects,
  // Ctrl/Cmd+S saves (Ctrl/Cmd+Z undo/redo stays the effect above). The
  // handlers close over per-render state (scene, selKey, save, dirty), so
  // they ride a ref the render cycle keeps fresh; the listener binds ONCE
  // and dispatches through it (no re-bind churn, no stale closures).
  const keyHandlersRef = useRef<{
    hasSelection: boolean;
    canSave: boolean;
    nudge: (dx: number, dy: number) => void;
    deselect: () => void;
    save: () => void;
  }>({ hasSelection: false, canSave: false, nudge: () => {}, deselect: () => {}, save: () => {} });
  // The keyboard sink (the hint text under the placement selector) — a
  // non-input focus target so arrows reach the nudge loop after a pick.
  const keyboardSinkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Never hijack keys inside text fields or while a menu/dialog/select
      // owns the focus (Radix portals render outside any input tag).
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (t && t.closest('[role="listbox"], [role="menu"], [role="dialog"]')) return;
      const h = keyHandlersRef.current;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        if (!h.canSave) return; // nothing to save — let the browser be
        e.preventDefault();
        h.save();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return; // other shortcuts keep their own handlers
      if (e.key === "Escape") {
        if (!h.hasSelection) return;
        e.preventDefault();
        h.deselect();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (!h.hasSelection) return; // no selection — arrows keep the panel scroll
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        h.nudge(dx, dy);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The live drag mirror — committed into the buffer on pointer-up.
  const dragBufRef = useRef(new Map<string, Placement>());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard`, { cache: "no-store" });
      const body = (await res.json()) as WhiteboardGetResponse & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Failed to load the whiteboard");
        setData(null);
        checkpoint(null);
      } else {
        setData(body);
        libraryRef.current = body.library;
        checkpoint(body.project);
        setDirty(false);
        setSelAsset(null);
        setSceneIndex(0);
        setTMs(0);
        setPlaying(false);
        setPreviewProject(null); // a reload ends any direction preview
        setRuntimeInfo(null); // the canvas re-reports for the new doc
      }
    } catch {
      setError("Failed to load the whiteboard");
    } finally {
      setLoading(false);
    }
    // Slice 4 — the anchors ride their own fetch (never blocks the doc):
    // the endpoint memoizes server-side and degrades to {} honestly, so a
    // failure here just keeps the estimator schedule (the render's own
    // degradation shape).
    try {
      const aRes = await fetch(`/api/videos/${videoId}/whiteboard/anchors`, { cache: "no-store" });
      const aBody = (await aRes.json()) as { anchors?: Record<string, WordAnchors> };
      setAnchorsBySceneId(aRes.ok ? (aBody.anchors ?? {}) : undefined);
    } catch {
      setAnchorsBySceneId(undefined);
    }
  }, [videoId, checkpoint]);

  useEffect(() => {
    // Deferred so lint's set-state-in-effect rule is satisfied (the house
    // pattern, pwa.tsx): the fetch's first setState leaves the effect's
    // synchronous stack.
    queueMicrotask(() => void load());
  }, [load]);

  // Editing pauses playback at the toggle (no effect: the overlay math
  // assumes a fixed clock, and the click is where the intent lives).

  const project = buffer ?? data?.project ?? null;
  const scene = project?.scenes[sceneIndex] ?? null;
  // WB-M6 (master plan Phase 6, C) — the director's film-sense notes,
  // derived LIVE from the doc on every read (nothing stored, nothing
  // mutated — the derived-notes law): the current scene's purpose line and
  // the project's repetition guards.
  const directorNotes = useMemo(
    () => (project ? repetitionNotes(project.scenes) : []),
    [project]
  );
  const currentScenePurpose = useMemo(
    () => (scene ? scenePurpose(scene, sceneIndex) : null),
    [scene, sceneIndex]
  );
  // WB-P5 Phase 4 — the transport rides the CANVAS'S clock when its runtime
  // report for THIS scene stands (one source: the preview's schedule, ink
  // floors included). The estimator fallback covers the first render before
  // the report lands (and the A4 preview fix rides the same derivation in
  // the canvas — the render's own estimateProjectFrames law).
  const runtimeForScene = runtimeInfo && scene && runtimeInfo.sceneId === scene.id ? runtimeInfo : null;

  // WB-01 — the effective production configuration of the doc the canvas is
  // playing (the buffer when dirty, else the saved doc — exactly what a
  // render of THIS state would resolve). Degraded/legacy behavior is
  // EXPLICIT: a legacy-compatibility project says so; an invalid
  // professional configuration reads as a blocking strip (the render
  // admission will refuse it — the editor shows why before the click).
  const productionSummary = useMemo(() => {
    const p = previewProject ?? project;
    if (!p) return null;
    const config = resolveWhiteboardProductionConfig(p);
    return { config, summary: describeWhiteboardProductionConfig(config), blocking: hasBlockingDiagnostic(config) };
  }, [previewProject, project]);
  const sceneMs = scene
    ? (runtimeForScene?.durationMs ?? sceneDurationMs(scene, data?.voMs?.[scene.id] ?? null))
    : 0;

  // E-contract — the frame-step keys: , steps back one frame, . steps
  // forward (the export clock's own quantum). Editing mode and text fields
  // stay hands-off (the same guard the undo loop runs); the clock's own
  // seek clamps the bounds (the W9 law).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || !project) return;
      if (e.key !== "," && e.key !== ".") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      const frameMs = 1000 / (project.fps || 24);
      setPlaying(false);
      seekNonce.current += 1;
      setSeek({ tMs: Math.max(0, tMs + (e.key === "," ? -frameMs : frameMs)), nonce: seekNonce.current });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, project, tMs]);

  const libraryById = useMemo(() => {
    const m = new Map<string, LibraryEntry>();
    for (const e of data?.library ?? []) m.set(e.id, e);
    return m;
  }, [data?.library]);

  // S69 — the uploads as engine assets, for the canvas's merged library
  // (the same loadLibrary(uploads) merge the server validates against).
  const uploadedAssets = useMemo(() => {
    const list: { id: string; viewBox: { w: number; h: number }; tags: string[]; svg: string }[] = [];
    for (const e of data?.library ?? []) {
      if (e.uploaded && e.svg) list.push({ id: e.id, viewBox: { w: e.w, h: e.h }, tags: e.tags, svg: e.svg });
    }
    return list;
  }, [data?.library]);
  const uploadFileRef = useRef<HTMLInputElement | null>(null);

  // ---- Phase B mutations (all immutable, all mark dirty) -----------------

  const mutateScene = useCallback(
    (fn: (s: WhiteboardProject["scenes"][number]) => WhiteboardProject["scenes"][number]) => {
      // WB-P5 Phase 4 — the mutation records its own undo step (a pure
      // updater over the doc state — no refs, StrictMode-safe).
      setDoc((d) => {
        if (!d.present) return d;
        const scenes = d.present.scenes.map((s, i) => (i === sceneIndex ? fn(s) : s));
        return {
          present: { ...d.present, scenes },
          undo: [...d.undo.slice(-49), d.present],
          redo: [],
        };
      });
      setDirty(true);
      setPreviewProject(null); // an edit ends the direction preview
    },
    [sceneIndex]
  );

  // W7 — whole-doc mutations (the hand + SFX controls): same immutable,
  // all-mark-dirty discipline as mutateScene, at the project level.
  const mutateProject = useCallback((fn: (p: WhiteboardProject) => WhiteboardProject) => {
    setDoc((d) => {
      if (!d.present) return d;
      return {
        present: fn(d.present),
        undo: [...d.undo.slice(-49), d.present],
        redo: [],
      };
    });
    setDirty(true);
    setPreviewProject(null); // an edit ends the direction preview
  }, []);

  const addPlacement = (assetId: string, fitted?: Placement) => {
    if (!project || !scene) return;
    // Phase B — REPEATABLE PLACEMENT: the engine supports multiple
    // instances of one asset (distinct placementIds), so the old
    // one-placement-per-asset guard is gone. The FIRST placement of an
    // asset keeps the legacy-compatible key (the bare assetId — its JSON
    // stays byte-identical); repeats derive `<assetId>-2`, `-3`, ….
    // WB-RECON review hardening — n/pid/order derive INSIDE the updater
    // from the FRESH scene: a caller may act right after an awaited
    // refresh (the reconstruction panel's approve → place handoff), where
    // the render-scope `scene` is one beat behind the doc. The cascade
    // default only reads the immutable width/height. The render-scope pid
    // below stays for the immediate selection highlight (cosmetic).
    const pid = derivePlacementId(scene, assetId);
    // WB-RECON M3 — a caller may hand the SAFE-AREA-FIT spot (the
    // reconstruction panel's "Place in scene"): the asset's viewBox scaled
    // to fit ~60% of the canvas, centered. Absent = the cascade default.
    mutateScene((s) => {
      const nFresh = s.placements.length;
      const spot: Placement = fitted ?? {
        x: Math.round(project.width * 0.4 + (nFresh % 5) * 44),
        y: Math.round(project.height * 0.38 + (nFresh % 5) * 36),
        scale: 1,
        rotateDeg: 0,
      };
      const pidFresh = derivePlacementId(s, assetId);
      return {
        ...s,
        placements: [
          ...s.placements,
          { assetId, placement: spot, order: nFresh, ...(pidFresh ? { placementId: pidFresh } : {}) },
        ],
      };
    });
    setSelAsset(assetId);
    setSelKey(pid ?? assetId);
  };

  // Phase B slice 3 + 4 — the palette can place a COMPOSITION: the row's
  // graph expands at the editor seam (the same constructor the planners
  // use), so the doc carries primitive placements only — each part a named
  // instance (`<instanceId>-<partAssetId>`) the whole engine already
  // speaks. THE INSTANCE NAMESPACE (the re-audit's P0): the derive law
  // mints the instance id (bare compoundId when free — legacy names —
  // else `-2`, `-3`…), so the SAME compound places TWICE as two honest
  // groups; every part carries its group mark. The first part is selected.
  const addCompoundPlacement = (row: CatalogAssetMeta) => {
    if (!project || !scene || !row.composition) return;
    const spec = WB_COMPOUND_INDEX.get(row.id);
    if (!spec) return;
    const n = scene.placements.length;
    const instanceId = deriveCompoundInstanceId(scene, spec);
    const parts = expandCompound(
      spec,
      {
        x: Math.round(project.width * 0.5 + (n % 5) * 44),
        y: Math.round(project.height * 0.45 + (n % 5) * 36),
        scale: 1,
        rotateDeg: 0,
      },
      n,
      instanceId
    );
    mutateScene((s) => ({
      ...s,
      placements: [
        ...s.placements,
        ...parts.map((p) => ({
          assetId: p.assetId,
          placementId: p.placementId,
          groupId: p.groupId,
          placement: p.placement,
          order: p.order,
        })),
      ],
    }));
    setSelAsset(parts[0]?.assetId ?? null);
    setSelKey(parts[0]?.placementId ?? null);
    setNotice(
      instanceId === row.id
        ? `Placed "${row.id}" — its parts are one group`
        : `Placed "${row.id}" again as "${instanceId}" — a second independent group`
    );
  };

  /** One click, one row: compositions expand, primitives place directly. */
  const placeFromRow = (row: CatalogAssetMeta) => {
    rememberCatalogRecent(row.id);
    if (row.composition) addCompoundPlacement(row);
    else addPlacement(row.id);
  };

  const patchPlacement = useCallback(
    (key: string, patch: Partial<Placement>) => {
      mutateScene((s) => {
        // The LOCK LAW: a locked group's members are inert — the patch is
        // ignored (the inspector disables its controls; this gate keeps
        // the data honest even if a UI slip lets one through).
        const target = s.placements.find((pl) => placementKey(pl) === key);
        if (target?.groupId !== undefined && isGroupLocked(s, target.groupId)) return s;
        return {
          ...s,
          placements: s.placements.map((pl) =>
            placementKey(pl) === key ? { ...pl, placement: { ...pl.placement, ...patch } } : pl
          ),
        };
      });
    },
    [mutateScene]
  );

  const removePlacement = (key: string) => {
    // The LOCK LAW: a locked group's member refuses the single-part delete
    // (the compound moves as one body — delete the GROUP instead).
    const target = scene?.placements.find((pl) => placementKey(pl) === key);
    if (target?.groupId !== undefined && scene && isGroupLocked(scene, target.groupId)) {
      setNotice(`"${key}" is part of locked group "${target.groupId}" — unlock it or delete the whole group`);
      return;
    }
    // Dropping a placement drops its explicit events too — events for an
    // unplaced asset are invisible ink (composeScene only emits placed
    // assets), so keeping them would be silent dead data. Phase B — events
    // address their INSTANCE (eventPlacementKey), so removing one coin
    // leaves the other coin's events alone.
    mutateScene((s) => ({
      ...s,
      placements: s.placements
        .filter((pl) => placementKey(pl) !== key)
        .map((pl, i) => ({ ...pl, order: i })), // z-order = array order, renumbered
      animations: s.animations.filter((e) => (e.placementId ?? e.assetId) !== key),
    }));
    setSelKey((k) => (k === key ? null : k));
    const stillPlaced = (scene?.placements ?? []).some(
      (pl) => placementKey(pl) !== key && pl.assetId === selAsset
    );
    if (!stillPlaced) setSelAsset(null);
  };

  // ---- compound GROUP operations (the re-audit's step 2) ----------------
  // The selected placement's group context: every op below acts on the
  // WHOLE group (atomic — a compound is one body), never one part.
  const selGroupId =
    selKey && scene
      ? scene.placements.find((pl) => placementKey(pl) === selKey)?.groupId ?? null
      : null;

  const duplicateGroup = () => {
    if (!scene || !selGroupId || !project) return;
    const centroid = groupCentroid(scene, selGroupId);
    if (!centroid) return;
    const res = duplicateCompoundGroup(scene, selGroupId, {
      x: centroid.x + 80,
      y: centroid.y + 64,
      scale: 1,
      rotateDeg: 0,
    });
    if (!res) {
      setNotice(isGroupLocked(scene, selGroupId) ? `Group "${selGroupId}" is locked — unlock to duplicate` : "This group cannot be duplicated");
      return;
    }
    mutateScene(() => res.scene);
    setSelKey(res.firstKey);
    setSelAsset(res.scene.placements.find((pl) => placementKey(pl) === res.firstKey)?.assetId ?? null);
    setNotice(`Duplicated as "${res.instanceId}" — two independent groups now`);
  };

  const deleteGroup = () => {
    if (!scene || !selGroupId) return;
    const next = deleteCompoundGroup(scene, selGroupId);
    if (!next) {
      setNotice(isGroupLocked(scene, selGroupId) ? `Group "${selGroupId}" is locked — unlock to delete` : "This group cannot be deleted");
      return;
    }
    mutateScene(() => next);
    setSelKey(null);
    setSelAsset(null);
    setNotice(`Group "${selGroupId}" deleted — its events left with it`);
  };

  const ungroupGroup = () => {
    if (!scene || !selGroupId) return;
    const next = ungroupCompoundGroup(scene, selGroupId);
    if (!next) {
      setNotice("This group cannot be ungrouped");
      return;
    }
    mutateScene(() => next);
    setNotice(`Group "${selGroupId}" dissolved — the parts stay as independent instances`);
  };

  const recomposeGroup = () => {
    if (!scene || !selGroupId) return;
    const next = recomposeCompoundGroup(scene, selGroupId);
    if (!next) {
      setNotice(isGroupLocked(scene, selGroupId) ? `Group "${selGroupId}" is locked — unlock to recompose` : "This group cannot be recomposed");
      return;
    }
    mutateScene(() => next);
    setNotice(`Group "${selGroupId}" recomposed — the registry's declared layout, back at the centroid`);
  };

  const nudgeGroup = (dx: number, dy: number) => {
    if (!scene || !selGroupId) return;
    const next = nudgeCompoundGroup(scene, selGroupId, dx, dy);
    if (!next) {
      setNotice(isGroupLocked(scene, selGroupId) ? `Group "${selGroupId}" is locked — unlock to move it` : "This group cannot be moved");
      return;
    }
    mutateScene(() => next);
  };

  // THE KEYBOARD LAW (P2 — external current-main audit): the canvas is
  // pointer-first, so every placement move needs an equivalent keyboard
  // path. The arrow keys nudge the SELECTED instance — a compound member
  // moves its whole group body (the same nudgeCompoundGroup the group
  // panel's arrows use, with the same LOCK LAW), a single instance patches
  // its own x/y. Step: arrow = 10 px (the inspector's step), Shift+arrow =
  // 1 px fine nudge. Escape deselects; Ctrl/Cmd+Z undo and Ctrl/Cmd+S save
  // complete the keyboard loop (see the keydown effect below).
  const nudgeSelection = (dx: number, dy: number) => {
    if (!scene || !selKey) return;
    const target = scene.placements.find((pl) => placementKey(pl) === selKey);
    if (!target) return;
    if (target.groupId !== undefined) {
      const next = nudgeCompoundGroup(scene, target.groupId, dx, dy);
      if (!next) {
        setNotice(isGroupLocked(scene, target.groupId) ? `Group "${target.groupId}" is locked — unlock to move it` : "This group cannot be moved");
        return;
      }
      mutateScene(() => next);
      return;
    }
    patchPlacement(selKey, { x: target.placement.x + dx, y: target.placement.y + dy });
  };

  // Phase 4 — the canonical group transform: scale / rotate about the
  // group's current centroid. The accumulated similarity composes into
  // the scene's transform record, so a later Recompose PRESERVES it (the
  // override-preservation law) instead of snapping back to the registry.
  const transformGroup = (scale: number, rotateDeg: number) => {
    if (!scene || !selGroupId) return;
    const next = transformCompoundGroup(scene, selGroupId, { dx: 0, dy: 0, scale, rotateDeg });
    if (!next) {
      setNotice(isGroupLocked(scene, selGroupId) ? `Group "${selGroupId}" is locked — unlock to transform it` : "This group cannot be transformed");
      return;
    }
    mutateScene(() => next);
    const rec = next.groupTransforms?.[selGroupId];
    setNotice(rec ? `Group "${selGroupId}" transformed — scale ×${rec.scale.toFixed(2)}, ${Math.round(rec.rotateDeg)}° (Recompose keeps it)` : "Transformed");
  };

  const toggleGroupLock = () => {
    if (!scene || !selGroupId) return;
    const locked = isGroupLocked(scene, selGroupId);
    mutateScene((s) => setGroupLock(s, selGroupId, !locked));
    setNotice(locked ? `Group "${selGroupId}" unlocked` : `Group "${selGroupId}" locked — its parts are inert until unlocked`);
  };

  // The choreography compile runs SERVER-SIDE (the geometry and the
  // measured narration clock live with the library): the route retimes
  // the group's pen events into the preset's assembly order, writes them
  // as explicit events, and stamps the scene's receipt.
  const applyChoreography = async (preset: string) => {
    if (!scene || !selGroupId || !data) return;
    setBusy("choreography");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/choreography`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sceneId: scene.id, groupId: selGroupId, preset, rev: data.rev }),
      });
      if (res.status === 409) {
        const body = (await res.json()) as {
          error?: string;
          current?: { rev: number; project: WhiteboardProject };
        };
        if (body.current) setConflict({ rev: body.current.rev, project: body.current.project });
        setError(body.error ?? "This whiteboard changed under you");
        return;
      }
      const body = (await res.json()) as { rev?: number; project?: WhiteboardProject; error?: string; errors?: string[] };
      if (!res.ok) {
        setError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? "Choreography failed"));
        return;
      }
      setData((d) => (d ? { ...d, rev: body.rev ?? d.rev + 1, project: body.project ?? d.project } : d));
      checkpoint(body.project ?? null);
      setDirty(false);
      setNotice(`Choreography "${preset}" compiled — the group's draw events are pinned, the scene carries the receipt`);
    } catch {
      setError("Choreography failed");
    } finally {
      setBusy(null);
    }
  };

  const reorderPlacement = (key: string, dir: -1 | 1) => {
    if (!scene) return;
    const idx = scene.placements.findIndex((pl) => placementKey(pl) === key);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= scene.placements.length) return;
    mutateScene((s) => {
      const placements = [...s.placements];
      const [moved] = placements.splice(idx, 1);
      placements.splice(to, 0, moved);
      return { ...s, placements: placements.map((pl, i) => ({ ...pl, order: i })) };
    });
  };

  const updateEvent = (idx: number, patch: Partial<AnimationEvent>) => {
    mutateScene((s) => ({
      ...s,
      animations: s.animations.map((e, i) => (i === idx ? ({ ...e, ...patch } as AnimationEvent) : e)),
    }));
  };

  const removeEvent = (idx: number) => {
    mutateScene((s) => ({ ...s, animations: s.animations.filter((_, i) => i !== idx) }));
  };

  const addEvent = (ev: AnimationEvent) => {
    mutateScene((s) => ({ ...s, animations: [...s.animations, ev] }));
  };

  const updateCamera = (idx: number, patch: Partial<CameraEvent>) => {
    mutateScene((s) => ({
      ...s,
      camera: s.camera.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const addCameraKey = () => {
    if (!project || !scene) return;
    mutateScene((s) => ({
      ...s,
      camera: [
        ...s.camera,
        {
          cx: Math.round(project.width / 2),
          cy: Math.round(project.height / 2),
          scale: 1,
          startMs: Math.round(sceneMs),
          durationMs: 800,
        },
      ],
    }));
  };

  const removeCameraKey = (idx: number) => {
    mutateScene((s) => ({ ...s, camera: s.camera.filter((_, i) => i !== idx) }));
  };

  // ---- canvas editing callbacks (memoized: the canvas rebinds on identity)
  // Phase B — the canvas addresses placements by their identity key.
  const onPlacementDrag = useCallback((key: string, placement: Placement) => {
    dragBufRef.current.set(key, placement);
  }, []);
  const onPlacementCommit = useCallback(
    (key: string, placement: Placement) => {
      dragBufRef.current.delete(key);
      patchPlacement(key, placement);
    },
    // patchPlacement closes over sceneIndex; keep the identity stable per scene
    [patchPlacement]
  );
  const onSelect = useCallback(
    (key: string | null) => {
      setSelKey(key);
      // The library highlight follows the selected instance's asset. The
      // buffer is the doc the canvas plays, so look the instance up there.
      const asset = key
        ? buffer?.scenes.flatMap((s) => s.placements).find((pl) => placementKey(pl) === key)?.assetId ?? null
        : null;
      setSelAsset(asset);
    },
    [buffer]
  );
  const editingProps: WbEditing | undefined = useMemo(
    () =>
      editing
        ? { selectedAssetId: selKey, onPlacementDrag, onPlacementCommit, onSelect }
        : undefined,
    [editing, selKey, onPlacementDrag, onPlacementCommit, onSelect]
  );

  // ---- Phase C loop (upload / delete — the §7 gates live server-side) ----

  const uploadAsset = async (file: File) => {
    const isRaster = /\.(png|jpe?g)$/i.test(file.name) || file.type.startsWith("image/");
    setBusy("upload");
    setError(null);
    setNotice(null);
    if (isRaster) setNotice("Tracing image → strokes…");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset`, {
        method: "POST",
        body: form,
      });
      const body = (await res.json()) as {
        assetId?: string;
        bytes?: number;
        probeMs?: number;
        traced?: { strokes: number; quality: string; sourceFormat: string };
        error?: string;
        errors?: string[];
      };
      if (!res.ok) {
        setError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? "Upload failed"));
        return;
      }
      setNotice(
        body.traced
          ? `Traced ${body.traced.strokes} strokes from the ${body.traced.sourceFormat.toUpperCase()} (quality: ${body.traced.quality}) → "${body.assetId}" (${body.bytes ?? 0} B stored)`
          : `Uploaded "${body.assetId}" (${body.bytes ?? 0} B stored, raster probe ${body.probeMs ?? "?"} ms)`
      );
      await load(); // refresh the palette + the merged library
    } catch {
      setError("Upload failed");
    } finally {
      setBusy(null);
      if (uploadFileRef.current) uploadFileRef.current.value = "";
    }
  };

  const deleteAsset = async (assetId: string) => {
    setBusy(`delete:${assetId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/asset?assetId=${encodeURIComponent(assetId)}`, {
        method: "DELETE",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Delete failed");
        return;
      }
      setNotice(`Deleted "${assetId}"`);
      await load();
    } catch {
      setError("Delete failed");
    } finally {
      setBusy(null);
    }
  };

  // ---- save / conflict ----------------------------------------------------

  const save = async () => {
    if (!project || !data) return;
    setBusy("save");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, rev: data.rev }),
      });
      if (res.status === 409) {
        const body = (await res.json()) as {
          error?: string;
          current?: { rev: number; project: WhiteboardProject };
        };
        if (body.current) setConflict({ rev: body.current.rev, project: body.current.project });
        setError(body.error ?? "This whiteboard changed under you");
        return;
      }
      const body = (await res.json()) as {
        rev?: number;
        project?: WhiteboardProject;
        errors?: string[];
        error?: string;
      };
      if (!res.ok) {
        // The engine validator's verbatim errors (design §4 law).
        setError(body.errors?.length ? body.errors.join(" · ") : (body.error ?? "Save failed"));
        return;
      }
      setData((d) => (d ? { ...d, rev: body.rev ?? d.rev + 1, project: body.project ?? project } : d));
      checkpoint(body.project ?? project);
      setDirty(false);
      setPreviewProject(null); // a save ends the direction preview
      setNotice("Whiteboard saved — rendered artifacts invalidated");
    } catch {
      setError("Save failed");
    } finally {
      setBusy(null);
    }
  };

  // The ref keeps the keyboard loop's handlers fresh every render (the
  // keydown listener effect near the undo handler dispatches through it —
  // no re-bind churn, no stale closures). Declared AFTER nudgeSelection /
  // onSelect / save so the compiler lint sees the textual order it guards.
  useEffect(() => {
    keyHandlersRef.current = {
      hasSelection: Boolean(selKey),
      canSave: dirty && busy === null,
      nudge: nudgeSelection,
      deselect: () => onSelect(null),
      save: () => void save(),
    };
  });

  // ---- Phase A loop (scaffold / render) -----------------------------------

  const scaffold = async (force: boolean) => {
    setBusy("scaffold");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/scaffold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(force ? { force: true } : {}),
          ...(aiPlanner ? { planner: "llm" } : {}),
          // P5 — a scaffold REPLACES the doc; the current profile rides
          // along so the recipe survives regeneration.
          ...(data?.project?.profile ? { profileId: data.project.profile } : {}),
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        planner?: "llm" | "native";
        plannerReport?: {
          servedScenes: number;
          fallbackScenes: number[];
          degraded: boolean;
          degradeReason?: string;
        };
      };
      if (!res.ok) {
        setError(body.error ?? "Scaffold failed");
        return;
      }
      const verb = force ? "regenerated" : "scaffolded";
      if (body.plannerReport?.degraded) {
        // The honest label: the AI pass failed and the rule table stood in.
        setNotice(
          `Whiteboard ${verb} — the AI planner was unavailable, so the native rule table built the board (${body.plannerReport.degradeReason ?? "gateway unavailable"})`
        );
      } else if (body.planner === "llm") {
        const served = body.plannerReport?.servedScenes ?? 0;
        const fellBack = body.plannerReport?.fallbackScenes ?? [];
        setNotice(
          `Whiteboard ${verb} — the AI planner placed the concepts on ${served} scene${served === 1 ? "" : "s"}` +
            (fellBack.length > 0 ? ` (scenes ${fellBack.join(", ")} kept the rule-table picks)` : "")
        );
      } else {
        setNotice(force ? "Whiteboard regenerated from the story scenes" : "Whiteboard scaffolded from the story scenes");
      }
      await load();
    } finally {
      setBusy(null);
    }
  };

  const render = async (sceneId: string | null) => {
    if (dirty) {
      setError("Save your edits first — renders use the saved doc");
      return;
    }
    setBusy(sceneId ? `preview-${sceneId}` : "render");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/whiteboard/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sceneId ? { sceneId } : {}),
      });
      const body = (await res.json()) as { error?: string; accepted?: boolean };
      if (!res.ok) {
        setError(body.error ?? "Render failed to start");
        return;
      }
      setNotice(
        body.accepted === false
          ? "A whiteboard render is already running"
          : sceneId
            ? "Scene preview rendering — it lands in the Video tab"
            : "Full render started — progress and the result live in the Video tab"
      );
      onRenderQueued();
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <LoadingState
        label="Loading the whiteboard…"
        className="rounded-xl border border-white/10 bg-white/5"
      />
    );
  }

  if (error && !project) {
    return (
      <div className="rounded-xl border border-red-500/20 bg-red-500/8 px-4 py-3 text-sm text-red-200">
        {error}
        <button onClick={() => void load()} className="ml-3 underline underline-offset-2">Retry</button>
      </div>
    );
  }

  if (!project || !scene) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-sm">
        <p className="text-white/70">
          No whiteboard yet. The scaffold builds a starter board from this video&apos;s
          story scenes — narration per scene, concept assets, and the engine&apos;s
          fill-law draw schedule. The native rule table is zero AI, zero cost; the
          optional AI planner reads the scenes and picks the concepts itself.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            onClick={() => void scaffold(false)}
            disabled={busy !== null}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20 disabled:opacity-50"
          >
            {busy === "scaffold" ? (aiPlanner ? "Planning…" : "Scaffolding…") : aiPlanner ? "Scaffold with the AI planner" : "Scaffold from the story"}
          </button>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-white/60">
            <input
              type="checkbox"
              checked={aiPlanner}
              onChange={(e) => setAiPlanner(e.target.checked)}
              className="accent-white"
            />
            AI planner picks the concepts (metered)
          </label>
        </div>
        {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
      </div>
    );
  }

  const sceneCount = project.scenes.length;
  const placedAssets = scene.placements;
  const selEntry = selAsset ? libraryById.get(selAsset) : null;

  // Phase B slice 4 — the catalog browser's derived view: the wire's rows
  // through THE deterministic engine (same query, same filters → the same
  // ranked results with the match reasons attached). Categories derive from
  // the rows themselves — a filter can never offer a category with no rows.
  // Plain derivations, NOT hooks: the component's early returns (loading /
  // error) sit above, so hooks here would break the rules of hooks. The
  // search over the ~250-row catalog is sub-millisecond per render.
  const catalogRows = data?.catalogRows ?? [];
  const catalogCategories = [
    ...new Set(catalogRows.filter((r) => r.lane === "whiteboard").map((r) => r.category)),
  ].sort();
  const catalogHitsRaw = searchRows(catalogRows, {
    lane: "whiteboard",
    ...(catalogQuery.trim() !== "" ? { text: catalogQuery.trim() } : {}),
    ...(catalogCategory !== "" ? { category: catalogCategory } : {}),
  });
  // WS9 — the scope narrows the ranked hits (favorites/recents) without
  // touching the engine's order; the recent scope without a query lists
  // the memory in RECENCY order (the search rank is not the memory's).
  const rowsById = new Map(catalogRows.map((r) => [r.id, r]));
  const catalogHits =
    catalogScope === "recent" && catalogQuery.trim() === "" && catalogCategory === ""
      ? catalogRecents.flatMap((id) => {
          const row = rowsById.get(id);
          return row && row.lane === "whiteboard" ? [{ row, reasons: [] as string[] }] : [];
        })
      : catalogScope === "favorites"
        ? catalogHitsRaw.filter(({ row }) => catalogFavorites.has(row.id))
        : catalogScope === "recent"
          ? catalogHitsRaw.filter(({ row }) => catalogRecents.includes(row.id))
          : catalogHitsRaw;
  const catalogMetaRow = catalogMetaId ? (rowsById.get(catalogMetaId) ?? null) : null;
  const catalogMetaEntry = catalogMetaId ? (libraryById.get(catalogMetaId) ?? null) : null;
  const catalogFiltering = catalogQuery.trim() !== "" || catalogCategory !== "";
  // W6/W7 — the board panel's derived view: the policy ONLY when it is a
  // continuous one (the narrows keep the JSX free of non-null assertions),
  // and the previous scene's placements (what a carry would inherit).
  const sceneBoard = scene.board?.mode === "continuous" ? scene.board : null;
  const prevScenePlacements = sceneIndex > 0 ? project.scenes[sceneIndex - 1].placements : [];

  return (
    <div className="space-y-3">
      {/* scene tabs + edit toggle — R2 GUI pass: a horizontal rail (one row,
          scrollable) instead of a pill wall that pushed the canvas down. */}
      <div className="flex items-center gap-1.5 overflow-x-auto tf-scroll pb-1">
        {project.scenes.map((s, i) => (
          <button
            key={s.id}
            onClick={() => {
              setSceneIndex(i);
              setPlaying(false);
              setTMs(0);
              setRuntimeInfo(null); // the new scene re-reports on rebuild
            }}
            className={`shrink-0 max-w-[13rem] truncate rounded-md px-2.5 py-1 text-xs ${
              i === sceneIndex ? "bg-white/20 font-medium text-white" : "bg-white/5 text-white/60 hover:bg-white/10"
            }`}
            title={s.narration || s.id}
          >
            {i + 1}. {s.narration.slice(0, 22) || s.id}
            {s.narration.length > 22 ? "…" : ""}
          </button>
        ))}
        <button
          onClick={() => {
            setEditing((v) => !v);
            setSelAsset(null);
            setPlaying(false);
          }}
          className={`ml-auto rounded-md px-2.5 py-1 text-xs ${
            editing ? "bg-cyan-500/25 font-medium text-cyan-100" : "bg-white/5 text-white/60 hover:bg-white/10"
          }`}
        >
          {editing ? "Editing ✓" : "Edit board"}
        </button>
      </div>

      {!previewProject && <SceneReviewBar
        scenes={project.scenes}
        saved={data?.project?.scenes}
        index={sceneIndex}
        voice={data?.voMs}
        clock={sceneMs}
        limits={WB_BUDGETS}
        disabled={!!busy || !!conflict}
        select={(index) => {
          setSceneIndex(index);
          setPlaying(false);
          setSelKey(null);
          setSelAsset(null);
          setTMs(0);
          setRuntimeInfo(null);
        }}
        rebuild={(subjects, direction) => rebuildBoard(
          project.scenes[sceneIndex], project.width, project.height, data?.library ?? [], subjects, project.scenes[sceneIndex + 1], direction
        )}
        replace={(replacement, preview) => {
          setEditing(true);
          setPlaying(false);
          setSelKey(null);
          setSelAsset(null);
          setTMs(preview ? Math.floor(sceneMs * 0.94) : 0);
          setRuntimeInfo(null);
          mutateScene(() => replacement);
          if (data?.project) {
            const scenes = project.scenes.map((s, i) => i === sceneIndex ? replacement : s);
            setDirty(JSON.stringify({ ...project, scenes }) !== JSON.stringify(data.project));
          }
        }}
      />}

      {/* R2 GUI pass — edit mode becomes a TWO-COLUMN studio: the canvas
          (what renders) stays pinned on the left while the nine editor
          groups scroll in a bounded rail on the right, instead of appending
          ~700px of panels below the canvas and scrolling the video away. */}
      <div
        className={
          editing
            ? "lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-3 lg:items-start"
            : "space-y-3"
        }
      >
        <div
          className={`space-y-3 min-w-0 ${
            editing ? "lg:sticky lg:top-20 lg:self-start" : ""
          }`}
        >
      {/* WB-PLAYBOOKS Phase Two — the preview banner: while a direction
          review stands, the canvas plays the PROPOSED state (component
          state only; nothing is applied). Honest labeling per §10.3. */}
      {previewProject && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-xs text-amber-100">
          <span className="font-semibold">PROPOSED — not applied</span>
          <span className="text-amber-100/70">
            The canvas is previewing the reviewed direction. Nothing is saved until you press
            &ldquo;Apply direction&rdquo; in the Direction panel.
          </span>
        </div>
      )}
      {/* WB-01 — the PRODUCTION CONFIG INSPECTOR: the resolved configuration
          the render admission would approve, in one honest line (spec §7.7:
          display the effective configuration; make degraded or legacy
          behavior explicit). A blocking diagnostic paints the strip red —
          the render will refuse this doc until the configuration is fixed. */}
      {productionSummary && (
        <div
          className={`flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
            productionSummary.blocking
              ? "border-red-400/40 bg-red-400/10 text-red-100"
              : "border-sky-400/25 bg-sky-400/5 text-sky-100"
          }`}
          title="The resolved production configuration — the same resolution the preview and the render admission run (WB-01 contract)"
        >
          <span className="font-semibold">Production config</span>
          <span className="font-mono text-xs tracking-tight opacity-90">{productionSummary.summary}</span>
          {productionSummary.blocking && (
            <span className="font-semibold">
              Renders will refuse this configuration — {productionSummary.config.diagnostics.find((d) => d.severity === "error")?.message}
            </span>
          )}
        </div>
      )}
      <WbCanvas
        project={previewProject ?? project}
        sceneIndex={sceneIndex}
        playing={playing}
        seek={seek}
        onTime={setTMs}
        onEnded={() => setPlaying(false)}
        onRuntime={onRuntimeReport}
        voMs={data?.voMs}
        anchorsBySceneId={anchorsBySceneId}
        editing={editingProps}
        uploadedAssets={uploadedAssets}
      />

      {/* scrub + play + step (E-contract: the transport gains the frame
          steps the export clock speaks — one frame = 1000/fps ms, seeked
          through the SAME paused clock seam the scrub rides) */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPlaying((p) => !p)}
          disabled={editing}
          className={`${btnGhost} disabled:opacity-40`}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <button
          onClick={() => {
            setPlaying(false);
            const frameMs = 1000 / (project.fps || 24);
            seekNonce.current += 1;
            setSeek({ tMs: Math.max(0, tMs - frameMs), nonce: seekNonce.current });
          }}
          disabled={editing}
          className={`${btnGhost} disabled:opacity-40`}
          title="Step back one frame (, )"
          aria-label="Step back one frame"
        >
          −1f
        </button>
        <button
          onClick={() => {
            setPlaying(false);
            const frameMs = 1000 / (project.fps || 24);
            seekNonce.current += 1;
            setSeek({ tMs: Math.min(sceneMs, tMs + frameMs), nonce: seekNonce.current });
          }}
          disabled={editing}
          className={`${btnGhost} disabled:opacity-40`}
          title="Step forward one frame (.)"
          aria-label="Step forward one frame"
        >
          +1f
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={sceneMs > 0 ? Math.min(1, tMs / sceneMs) : 0}
          onChange={(e) => {
            setPlaying(false);
            const frac = Number(e.target.value);
            seekNonce.current += 1;
            setSeek({ tMs: frac * sceneMs, nonce: seekNonce.current });
          }}
          className="h-1 flex-1 accent-white"
          aria-label="Scrub the scene"
        />
        <span className="w-24 text-right text-xs tabular-nums text-white/50">
          {(tMs / 1000).toFixed(1)}s / {(sceneMs / 1000).toFixed(1)}s
        </span>
      </div>

      {/* WB-P5 Phase 5 (A4) — the ink-floor warning: an AUTHORED clock below
          the fill law's minimal completing window cuts the drawing mid-stroke
          at the render. The author stays senior (the byte law) — so this is a
          warning with numbers plus an EXPLICIT one-click remedy, never a
          silent retiming. Derived clocks already ride the floor. */}
      {(() => {
        if (!runtimeForScene || !scene) return null;
        if (runtimeForScene.inkFloorMs == null) return null;
        const floorMs = runtimeForScene.inkFloorMs;
        const deficit = inkFloorDeficit(runtimeForScene);
        if (!deficit) return null;
        return (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-xs text-amber-100"
          >
            <span className="font-semibold">Ink overflow — the authored clock cuts the drawing</span>
            <span className="text-amber-100/75">
              The scene&rsquo;s ink needs ≈{(floorMs / 1000).toFixed(1)}s; the authored clock is {(
                runtimeForScene.durationMs / 1000
              ).toFixed(1)}s ({(deficit.deficitMs / 1000).toFixed(1)}s short).{" "}
              {(() => {
                // WB-M5 — the completion report rides the warning: the CUT
                // math is countable (strokes land past the clock and die
                // mid-draw), and the budget-side share says what the voice
                // covers regardless — the two denominators stay separate.
                const rep = voiceCompletionReport({
                  events: runtimeForScene.events,
                  budgetMs: data?.voMs?.[scene.id] ?? estimateNarrationMs(scene.narration),
                  clockMs: runtimeForScene.durationMs,
                });
                if (!rep) return null;
                return (
                  <>
                    {rep.incompleteStrokes} stroke{rep.incompleteStrokes === 1 ? "" : "s"} will be cut mid-draw; the
                    narration covers {Math.round(rep.progressiveShare * 100)}% of the ink.
                  </>
                );
              })()}
            </span>
            <button
              onClick={() =>
                mutateScene((s) => ({
                  ...s,
                  durationMs: Math.ceil(floorMs),
                }))
              }
              className="rounded bg-amber-400/20 px-2 py-0.5 font-medium text-amber-100 hover:bg-amber-400/30"
              title="Set the authored clock to the ink floor (an explicit authored decision — undoable)"
            >
              Retime to the ink floor
            </button>
            <span className="text-amber-100/60">
              Remedies: {overrunRemedies(runtimeForScene).join(" · ")} — extend the beat (retime above), reduce the
              board&rsquo;s density, slow the heavy strokes (per-asset speed), or split the scene.
            </span>
          </div>
        );
      })()}

      {/* WB-M5 (master plan Phase 5, A4 deep) — the voice-aware completion
          report: the five honest numbers (progressive share, completion,
          incomplete strokes, the scene-cut share, the post-narration tail)
          tracked INDEPENDENTLY — a 100% share is NOT proof the drawing
          completed. The TAIL verdict (ink completes on film but past the
          voice) surfaces here with an explicit, undoable remedy; the CUT
          verdict is the amber warning above; a quiet scene (fits) stays
          quiet. The budget rides the measured VO when one exists — the
          estimator is the honest fallback. */}
      {(() => {
        if (!runtimeForScene || !scene) return null;
        const rep = voiceCompletionReport({
          events: runtimeForScene.events,
          budgetMs: data?.voMs?.[scene.id] ?? estimateNarrationMs(scene.narration),
          clockMs: runtimeForScene.durationMs,
        });
        if (!rep || rep.verdict !== "tail") return null;
        const canTighten =
          runtimeForScene.source === "authored" &&
          runtimeForScene.inkFloorMs != null &&
          runtimeForScene.durationMs > runtimeForScene.inkFloorMs;
        return (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white/70"
          >
            <span className="font-semibold text-white/85">The drawing outruns the narration</span>
            <span>
              The ink finishes ≈{(rep.postNarrationTailMs / 1000).toFixed(1)}s after the voice ends ({(
                rep.inkCount
              )} strokes; the narration covers {Math.round(rep.progressiveShare * 100)}% of the drawing). Tighten the
              board (drop or swap an asset) or keep the tail — it is visible here, not hidden. Remedies: extend the
              beat, reduce the board&rsquo;s density, slow the heavy strokes (per-asset speed), or split the scene.
            </span>
            {canTighten && (
              <button
                onClick={() =>
                  mutateScene((s) => ({
                    ...s,
                    durationMs: Math.ceil(runtimeForScene.inkFloorMs as number),
                  }))
                }
                className="rounded bg-white/10 px-2 py-0.5 font-medium text-white/85 hover:bg-white/20"
                title="Set the authored clock to the ink floor — the shortest clock that completes the drawing (an explicit authored decision, undoable)"
              >
                Tighten to the ink floor
              </button>
            )}
          </div>
        );
      })()}

      {/* WB-P5 Phase 4 (A3) — the per-scene DRAWING/EVENT timeline. Bars
          derive from the canvas's runtime report (the one-source law); edits
          write the doc's ONLY timing store (scene.animations) through the
          studio's own mutation paths — drag, nudge, snap, zoom, a shared
          playhead, authored-vs-auto distinction, undo. */}
      {scene && runtimeForScene && (
        <DrawTimeline
          durationMs={runtimeForScene.durationMs}
          events={runtimeForScene.events}
          authored={scene.animations}
          placements={scene.placements}
          playheadMs={tMs}
          onSelect={onSelect}
          onSeek={(t) => {
            setPlaying(false);
            seekNonce.current += 1;
            setSeek({ tMs: t, nonce: seekNonce.current });
          }}
          onEditAuthored={updateEvent}
          onAuthorDerived={addEvent}
          onRemoveAuthored={removeEvent}
        />
      )}
        </div>

        {/* ---- Phase B editor panels (the right rail in edit mode) ---- */}
        {editing && (
          <aside
            aria-label="Board editor panels"
            className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-3 lg:max-h-[calc(100vh-9.5rem)] lg:overflow-y-auto tf-scroll-bar"
          >
          {/* library palette — Phase B slice 4, the catalog browser: the
              Phase A search engine gets its palette surface. Same query,
              same filters → the same ranked results, match reasons on
              hover (the audit's observability ask); compositions carry a
              badge and place their parts. WS9: the browser gains its
              memory (favorites + recents, localStorage), the scope
              narrowing, and the metadata/license lens. */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <input
                type="search"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder={`Search ${catalogRows.length} catalog rows — names, tags, concepts…`}
                aria-label="Search the asset catalog"
                className="h-8 min-w-36 flex-1 rounded-md border border-white/10 bg-black/20 px-2 text-xs text-white/85 placeholder:text-white/30"
              />
              <select
                value={catalogCategory}
                onChange={(e) => setCatalogCategory(e.target.value)}
                aria-label="Filter the catalog by category"
                className="h-8 rounded-md border border-white/10 bg-black/20 px-1.5 text-xs text-white/80"
              >
                <option value="">All categories</option>
                {catalogCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div
                role="group"
                aria-label="Scope the catalog"
                className="flex overflow-hidden rounded-md border border-white/10"
              >
                {([
                  ["all", "All"],
                  ["favorites", "★"],
                  ["recent", "Recent"],
                ] as const).map(([scope, label]) => (
                  <button
                    key={scope}
                    onClick={() => setCatalogScope(scope)}
                    aria-pressed={catalogScope === scope}
                    title={
                      scope === "favorites"
                        ? "Show only your starred assets (per-browser)"
                        : scope === "recent"
                          ? "Show your recently placed assets (per-browser)"
                          : "Show the whole catalog"
                    }
                    className={`px-2 py-1 text-xs ${
                      catalogScope === scope ? "bg-white/20 text-white" : "bg-white/5 text-white/60 hover:bg-white/10"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mb-1 text-xs text-white/35" role="status">
              {catalogScope === "recent" && !catalogFiltering
                ? `${catalogHits.length} recent — most recent first (click to place again)`
                : catalogScope === "favorites"
                  ? `${catalogHits.length} starred — the engine's order (hover a row for why it matched)`
                  : catalogFiltering
                    ? `${catalogHits.length} match${catalogHits.length === 1 ? "" : "es"} — ranked by the catalog engine (same query, same order; hover a row for why it matched)`
                    : `Library — click to place${selAsset ? " · selected: " + selAsset : ""} (catalog order; compositions place their parts)`}
            </p>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto tf-scroll-bar">
              {catalogHits.map(({ row, reasons }) => {
                const entry = libraryById.get(row.id);
                const compoundPlaced = row.composition
                  ? placedAssets.some((pl) => (pl.placementId ?? "").startsWith(`${row.id}-`))
                  : false;
                return (
                  <div
                    key={row.id}
                    className={`inline-flex items-stretch overflow-hidden rounded-md ${
                      placedAssets.some((pl) => pl.assetId === row.id) || compoundPlaced
                        ? "bg-white/15"
                        : "bg-white/5"
                    }`}
                  >
                    <button
                      onClick={() => placeFromRow(row)}
                      title={
                        catalogFiltering && reasons.length > 0 && reasons[0] !== "no query — listed by catalog order"
                          ? `why matched: ${reasons.join("; ")}`
                          : `${row.a11y}${row.composition ? " · a composition — places its parts" : ""}`
                      }
                      className="px-2 py-1 text-xs text-white/80 hover:bg-white/10"
                    >
                      {row.composition ? "◫ " : ""}
                      {row.id}
                      {row.composition ? <span className="ml-1 text-white/40">{row.composition.parts.length} parts</span> : null}
                      {entry?.uploaded ? <span className="ml-1 text-white/40">upload</span> : null}
                    </button>
                    <button
                      onClick={() => setCatalogMetaId((v) => (v === row.id ? null : row.id))}
                      aria-label={`Inspect ${row.id} metadata`}
                      aria-pressed={catalogMetaId === row.id}
                      title={`Inspect ${row.id} — license, provenance, a11y`}
                      className={`px-1 text-xs ${
                        catalogMetaId === row.id ? "text-cyan-300" : "text-white/35 hover:text-white/70"
                      }`}
                    >
                      i
                    </button>
                    <button
                      onClick={() => toggleCatalogFavorite(row.id)}
                      aria-label={catalogFavorites.has(row.id) ? `Unstar ${row.id}` : `Star ${row.id}`}
                      aria-pressed={catalogFavorites.has(row.id)}
                      title={catalogFavorites.has(row.id) ? "Unstar this asset" : "Star this asset"}
                      className={`px-1 text-xs ${
                        catalogFavorites.has(row.id) ? "text-amber-300" : "text-white/35 hover:text-white/70"
                      }`}
                    >
                      {catalogFavorites.has(row.id) ? "★" : "☆"}
                    </button>
                  </div>
                );
              })}
            </div>
            {catalogMetaRow && (
              <div
                className="mt-2 space-y-1.5 rounded-lg border border-white/10 bg-black/20 p-2.5"
                aria-label={`${catalogMetaRow.id} metadata`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-white/85">
                    {catalogMetaRow.id}
                    <span className="ml-1.5 text-white/35">
                      v{catalogMetaRow.version} · {catalogMetaRow.publishState}
                    </span>
                  </p>
                  {catalogMetaEntry?.svg && (
                    <svg
                      viewBox={`0 0 ${catalogMetaEntry.w} ${catalogMetaEntry.h}`}
                      className="h-8 w-8 shrink-0 text-white/80"
                      aria-hidden
                      dangerouslySetInnerHTML={{ __html: catalogMetaEntry.svg }}
                    />
                  )}
                </div>
                <p className="text-xs text-white/55">{catalogMetaRow.a11y}</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-white/50">
                  <dt className="text-white/35">category</dt>
                  <dd>
                    {catalogMetaRow.category}
                    {catalogMetaRow.subcategory ? ` / ${catalogMetaRow.subcategory}` : ""}
                  </dd>
                  <dt className="text-white/35">style</dt>
                  <dd>{catalogMetaRow.styleFamily} · complexity {catalogMetaRow.complexity}/5</dd>
                  <dt className="text-white/35">license</dt>
                  <dd>
                    {catalogMetaRow.license.spdx}
                    {catalogMetaRow.license.approved === true ? " · approved" : ""}
                    {catalogMetaRow.license.attribution ? ` — ${catalogMetaRow.license.attribution}` : ""}
                  </dd>
                  <dt className="text-white/35">provenance</dt>
                  <dd>{catalogMetaRow.provenance}{catalogMetaRow.ownerTenantId ? " · tenant-owned" : " · global"}</dd>
                  {catalogMetaRow.concepts.length > 0 && (
                    <>
                      <dt className="text-white/35">concepts</dt>
                      <dd className="truncate" title={catalogMetaRow.concepts.join(", ")}>{catalogMetaRow.concepts.join(", ")}</dd>
                    </>
                  )}
                </dl>
                <button
                  onClick={() => placeFromRow(catalogMetaRow)}
                  disabled={busy !== null}
                  className={btnGhost}
                >
                  Place {catalogMetaRow.id}
                </button>
              </div>
            )}
          </div>

          {/* S69 Phase C — uploads: the §7 gates' palette surface */}
          <div className="rounded-lg border border-white/10 bg-black/20 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-white/40">
                Uploads — SVG / PNG / JPG (rasters trace to strokes)
              </p>
              <label className={`${btnGhost} cursor-pointer`} title="Upload an SVG, PNG or JPEG through the seven gates (rasters are traced into drawable strokes)">
                {busy === "upload" ? "Working…" : "+ Upload SVG / PNG / JPG"}
                <input
                  ref={uploadFileRef}
                  type="file"
                  accept=".svg,image/svg+xml,.png,image/png,.jpg,.jpeg,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadAsset(f);
                  }}
                />
              </label>
            </div>
            {(data?.library ?? []).filter((a) => a.uploaded).length === 0 ? (
              <p className="text-xs text-white/35">
                No uploads yet — add a drawing, logo or diagram you own the rights to.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(data?.library ?? [])
                  .filter((a) => a.uploaded)
                  .map((a) => (
                    <div
                      key={a.id}
                      className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs ${
                        placedAssets.some((pl) => pl.assetId === a.id)
                          ? "bg-white/15 text-white/80"
                          : "bg-white/5 text-white/80"
                      }`}
                    >
                      {/* the per-asset drawable preview — sanitized server-side */}
                      {a.svg && (
                        <svg
                          viewBox={`0 0 ${a.w} ${a.h}`}
                          className="h-6 w-6 shrink-0"
                          aria-hidden
                          dangerouslySetInnerHTML={{ __html: a.svg }}
                        />
                      )}
                      <button
                        onClick={() => addPlacement(a.id)}
                        title={a.traced ? `${a.tags.join(", ")} · traced ${a.traced.strokes} strokes (${a.traced.quality}, from ${a.traced.sourceFormat.toUpperCase()})` : a.tags.join(", ")}
                        className="hover:underline"
                      >
                        {a.id}
                        {a.traced ? <span className="ml-1 text-white/40">traced · {a.traced.strokes} strokes</span> : null}
                      </button>
                      <button
                        onClick={() => setDrawMapAssetId((v) => (v === a.id ? null : a.id))}
                        disabled={busy === `delete:${a.id}`}
                        aria-pressed={drawMapAssetId === a.id}
                        title="Edit the draw map — reorder, reverse, split and hide the strokes (uploads only)"
                        className={`rounded px-1 hover:bg-white/15 ${drawMapAssetId === a.id ? "text-cyan-200" : "text-white/40"}`}
                      >
                        ✎
                      </button>
                      <button
                        onClick={() => void deleteAsset(a.id)}
                        disabled={busy === `delete:${a.id}`}
                        title={
                          placedAssets.some((pl) => pl.assetId === a.id)
                            ? "Remove the placements first — deleting a placed asset would brick the doc"
                            : "Delete this upload"
                        }
                        className="rounded px-1 text-white/40 hover:bg-red-500/20 hover:text-red-200 disabled:opacity-40"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* WB-RECON M2 — the reconstruction lane's Studio surface: the
              explicit "Create drawable asset from image" entry, the
              candidate lifecycle (polled list — the source of truth), and
              the author review/approve/reject flow. Approval lands the
              asset through the standard upload seam; Place in scene rides
              the SAME add-placement mutation as the palette (no second
              placement vocabulary). */}
          <ReconstructionPanel
            videoId={videoId}
            onApproved={async (_assetId) => {
              // WB-RECON review hardening — the RACE FIX: the refresh is
              // AWAITED before the panel places (the old fire-and-forget
              // load() raced onPlace: the fit looked up a library without
              // the approved row, and the load's checkpoint could replace
              // the doc after the local placement). The author stays on
              // the scene they approved from (load resets the view; the
              // restore keeps the placement visible).
              const at = sceneIndex;
              await load();
              setSceneIndex(at);
            }}
            onPlace={(assetId) => {
              // WB-RECON M3 — the SAFE-AREA FIT: a reconstructed asset
              // places centered at ~60% of the canvas (the asset's own
              // viewBox drives the scale — no giant overflow, no corner
              // clipping), then rides the SAME add-placement mutation as
              // the palette (one placement vocabulary). The entry reads
              // through libraryRef — fresh after the awaited refresh.
              const entry = (libraryRef.current ?? []).find((a) => a.id === assetId);
              let fitted: Placement | undefined;
              if (project && entry && entry.w > 0 && entry.h > 0) {
                const scale = Math.min((project.width * 0.6) / entry.w, (project.height * 0.6) / entry.h, 1);
                fitted = {
                  x: Math.round((project.width - entry.w * scale) / 2),
                  y: Math.round((project.height - entry.h * scale) / 2),
                  scale: Math.round(scale * 100) / 100,
                  rotateDeg: 0,
                };
              }
              addPlacement(assetId, fitted);
            }}
          />

          {/* WB-PRODUCTIZATION D1 — the draw map editor for the opened
              upload. The preview rides the route's SAME derivation the
              render reads (no second geometry, no private animation loop). */}
          {drawMapAssetId &&
            (() => {
              const entry = (data?.library ?? []).find((a) => a.id === drawMapAssetId);
              if (!entry) return null;
              return (
                <DrawMapEditor
                  videoId={videoId}
                  assetId={drawMapAssetId}
                  viewBox={{ w: entry.w, h: entry.h }}
                  {...(entry.traced ? { traced: entry.traced } : {})}
                  onClose={() => setDrawMapAssetId(null)}
                  onSaved={(msg) => {
                    setNotice(msg);
                    void load(); // the derived art re-derives at load
                  }}
                  onError={(msg) => setError(msg)}
                />
              );
            })()}

          {/* THE KEYBOARD SELECTION PATH (P2 — external current-main audit):
              the canvas is pointer-first, so placed instances need an
              equivalent inspector path. This select lists every placement on
              the scene — Tab to it, choose with the keyboard, and the SAME
              selection the canvas paints drives the inspector, the arrow-key
              nudge and Ctrl/Cmd+S. No pointer required anywhere. */}
          {placedAssets.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor="wb-placement-select" className="text-white/60">
                  Select a placement
                </label>
                <select
                  id="wb-placement-select"
                  value={selKey ?? ""}
                  onChange={(e) => {
                    const v = e.target.value || null;
                    onSelect(v);
                    // Focus-follows-selection: the user picked an instance to
                    // edit — land focus on the keyboard sink (NOT an input,
                    // so the arrow keys reach the nudge loop immediately).
                    if (v) requestAnimationFrame(() => keyboardSinkRef.current?.focus());
                  }}
                  aria-label="Select a placement to edit — arrow keys then nudge it"
                  className="rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-xs text-white"
                >
                  <option value="">— none selected —</option>
                  {placedAssets.map((pl) => {
                    const k = placementKey(pl);
                    return (
                      <option key={k} value={k}>
                        {k === pl.assetId ? pl.assetId : `${pl.assetId} → ${k}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              {/* The keyboard SINK — a non-input focus target so the arrow
                  keys reach the nudge loop right after a pick (the
                  focus-follows-selection law above). It carries the hint. */}
              <div
                ref={keyboardSinkRef}
                tabIndex={-1}
                aria-label="Placement keyboard focus — arrow keys nudge the selected placement, Escape deselects"
                className="mt-1.5 rounded text-xs leading-snug text-white/35 outline-none focus-visible:text-white/70"
              >
                Keyboard loop: choose above · arrow keys nudge (Shift = 1 px) · Esc deselects · Ctrl/Cmd+Z undo · Ctrl/Cmd+S saves
              </div>
            </div>
          )}

          {/* placement inspector — Phase B: instance-addressed (selKey) */}
          {selKey && (() => {
            const pl = placedAssets.find((x) => placementKey(x) === selKey);
            if (!pl) return null;
            const partLocked = pl.groupId !== undefined && isGroupLocked(scene, pl.groupId);
            return (
            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-2.5">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-cyan-200/70">
                {placementKey(pl)} — {selEntry ? `${selEntry.w}×${selEntry.h} asset` : "placed"}
                {pl.placementId ? " · instance" : ""}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-white/70">
                <label className="flex items-center gap-1.5">
                  x
                  <input
                    type="number"
                    value={pl.placement.x}
                    step={10}
                    disabled={partLocked}
                    aria-label="Placement x"
                    onChange={(e) => patchPlacement(selKey, { x: Number(e.target.value) })}
                    className={inputCls}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  y
                  <input
                    type="number"
                    value={pl.placement.y}
                    step={10}
                    disabled={partLocked}
                    aria-label="Placement y"
                    onChange={(e) => patchPlacement(selKey, { y: Number(e.target.value) })}
                    className={inputCls}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  scale
                  <input
                    type="range"
                    min={0.2}
                    max={4}
                    step={0.05}
                    value={pl.placement.scale}
                    disabled={partLocked}
                    onChange={(e) => patchPlacement(selKey, { scale: Number(e.target.value) })}
                    className="w-24 accent-white"
                  />
                  <span className="w-8 tabular-nums">{pl.placement.scale.toFixed(2)}</span>
                </label>
                <label className="flex items-center gap-1.5">
                  rotate
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={pl.placement.rotateDeg}
                    disabled={partLocked}
                    onChange={(e) => patchPlacement(selKey, { rotateDeg: Number(e.target.value) })}
                    className="w-24 accent-white"
                  />
                  <span className="w-10 tabular-nums">{Math.round(pl.placement.rotateDeg)}°</span>
                </label>
                <button onClick={() => reorderPlacement(selKey, -1)} className={btnFaint} title="Send back">◀ z</button>
                <button onClick={() => reorderPlacement(selKey, 1)} className={btnFaint} title="Bring forward">z ▶</button>
                <button
                  onClick={() => removePlacement(selKey)}
                  disabled={partLocked}
                  title={partLocked ? `Part of locked group "${pl.groupId}" — unlock or delete the group` : "Remove this placement (+ its events)"}
                  className={`${btn} bg-red-500/15 text-red-200 hover:bg-red-500/25 disabled:opacity-40`}
                >
                  Remove (+its events)
                </button>
              </div>

              {/* THE GROUP PANEL (the re-audit's step 2): the compound
                  instance this part belongs to — the group edits as one
                  body (duplicate / move / recompose / lock / ungroup /
                  delete), and the choreography presets compile onto its
                  draw events. */}
              {pl.groupId && (
                <div className="mt-2.5 rounded-md border border-white/10 bg-black/25 p-2">
                  <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-white/60">
                    <span className="font-medium text-white/80">Group {pl.groupId}</span>
                    <span className="text-white/35">
                      {groupMembers(scene, pl.groupId).length} parts
                      {compoundGroups(scene).size > 1 ? ` · ${compoundGroups(scene).size} groups on this board` : ""}
                    </span>
                    {partLocked && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">locked</span>}
                    {scene.choreographyGroups?.[pl.groupId] && (
                      <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-cyan-200/80">
                        {/* Phase 5 — the receipt is RICH (preset, one scene
                            clock, event fingerprint, members, version); the
                            panel surfaces the assembly name + its counter. */}
                        assembly: {scene.choreographyGroups[pl.groupId].presetId} · v{scene.choreographyGroups[pl.groupId].version}
                      </span>
                    )}
                    {scene.groupTransforms?.[pl.groupId] && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200/80">
                        ×{scene.groupTransforms[pl.groupId].scale.toFixed(2)} · {Math.round(scene.groupTransforms[pl.groupId].rotateDeg)}°
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button onClick={() => nudgeGroup(-20, 0)} disabled={partLocked} className={btnFaint} title="Move the group left">←</button>
                    <button onClick={() => nudgeGroup(0, -20)} disabled={partLocked} className={btnFaint} title="Move the group up">↑</button>
                    <button onClick={() => nudgeGroup(0, 20)} disabled={partLocked} className={btnFaint} title="Move the group down">↓</button>
                    <button onClick={() => nudgeGroup(20, 0)} disabled={partLocked} className={btnFaint} title="Move the group right">→</button>
                    <button onClick={duplicateGroup} disabled={partLocked} className={btnGhost} title="Place an independent copy of the whole compound">Duplicate</button>
                    <button onClick={() => transformGroup(1.1, 0)} disabled={partLocked} className={btnFaint} title="Scale the whole group 10% up about its centroid (Recompose keeps it)">+</button>
                    <button onClick={() => transformGroup(1 / 1.1, 0)} disabled={partLocked} className={btnFaint} title="Scale the whole group 10% down about its centroid (Recompose keeps it)">−</button>
                    <button onClick={() => transformGroup(1, 15)} disabled={partLocked} className={btnFaint} title="Rotate the whole group 15° clockwise about its centroid (Recompose keeps it)">⟳</button>
                    <button onClick={() => transformGroup(1, -15)} disabled={partLocked} className={btnFaint} title="Rotate the whole group 15° counterclockwise about its centroid (Recompose keeps it)">⟲</button>
                    <button onClick={recomposeGroup} disabled={partLocked} className={btnGhost} title="Re-apply the registry's declared layout — the group's canonical transform (scale, rotation, moves) is preserved on top of it">Recompose</button>
                    <button onClick={toggleGroupLock} className={partLocked ? btnSolid : btnGhost} title="Lock the group: its parts become inert until unlocked">
                      {partLocked ? "Unlock" : "Lock"}
                    </button>
                    <button onClick={ungroupGroup} className={btnGhost} title="Dissolve the group: the parts stay as independent instances">Ungroup</button>
                    <button onClick={deleteGroup} disabled={partLocked} className={`${btn} bg-red-500/15 text-red-200 hover:bg-red-500/25 disabled:opacity-40`} title="Delete the whole group (+ its events)">
                      Delete group
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <select
                      defaultValue=""
                      disabled={partLocked || busy === "choreography"}
                      onChange={(e) => {
                        if (e.target.value) void applyChoreography(e.target.value);
                        e.target.value = "";
                      }}
                      className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs disabled:opacity-50"
                      aria-label="Apply compound choreography"
                    >
                      <option value="">Choreography…</option>
                      {COMPOUND_CHOREOGRAPHY_IDS.map((id) => (
                        <option key={id} value={id}>
                          {id === "assembly-cascade"
                            ? "Cascade — draw order, back-to-back"
                            : id === "assembly-center-out"
                              ? "Center out — grows from the core"
                            : id === "assembly-edge-in"
                              ? "Edge in — builds around the core"
                            : id === "assembly-clockwise"
                              ? "Clockwise — sweeps from 3 o'clock"
                            : id === "assembly-counterclockwise"
                              ? "Counterclockwise — sweeps the other way"
                            : id === "assembly-top-down"
                              ? "Top down — the board reads downward"
                            : id === "assembly-left-right"
                              ? "Left right — reading order"
                            : id === "assembly-alternate"
                              ? "Alternate — the ends weave inward"
                              : "Spiral — clockwise wedges, core first"}
                        </option>
                      ))}
                    </select>
                    <span className="text-white/35">compiles the assembly onto the group's draw events</span>
                  </div>
                </div>
              )}
            </div>
            );
          })()}

          {/* events */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
              Events — explicit timing is senior; the fill law schedules the unclaimed rest
            </p>
            <div className="space-y-1.5">
              {scene.animations.map((ev, i) => (
                <div key={`${ev.type}-${i}`} className="flex flex-wrap items-center gap-2 rounded-md bg-black/20 px-2 py-1.5 text-xs">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white/70">{ev.type}</span>
                  <span className="text-white/60">{ev.assetId}</span>
                  {"placementId" in ev && ev.placementId && (
                    <span className="font-mono text-cyan-200/70">→ {ev.placementId}</span>
                  )}
                  {ev.type === "draw_path" && <span className="font-mono text-white/50">{ev.pathId}</span>}
                  {ev.type === "write_text" && <span className="font-mono text-white/50">{ev.textId}</span>}
                  {ev.type === "reveal_color" && ev.pathId && <span className="font-mono text-white/50">{ev.pathId}</span>}
                  <label className="ml-auto flex items-center gap-1 text-white/50">
                    start
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={ev.startMs}
                      onChange={(e) => updateEvent(i, { startMs: Math.max(0, Number(e.target.value)) })}
                      className={inputCls}
                    />
                  </label>
                  <label className="flex items-center gap-1 text-white/50">
                    dur
                    <input
                      type="number"
                      min={50}
                      step={100}
                      value={ev.durationMs}
                      onChange={(e) => updateEvent(i, { durationMs: Math.max(50, Number(e.target.value)) })}
                      className={inputCls}
                    />
                  </label>
                  {ev.type === "move_object" && (
                    <>
                      <label className="flex items-center gap-1 text-white/50">
                        toX
                        <input
                          type="number"
                          step={10}
                          value={ev.to.x}
                          onChange={(e) => updateEvent(i, { to: { ...ev.to, x: Number(e.target.value) } })}
                          className={inputCls}
                        />
                      </label>
                      <label className="flex items-center gap-1 text-white/50">
                        toY
                        <input
                          type="number"
                          step={10}
                          value={ev.to.y}
                          onChange={(e) => updateEvent(i, { to: { ...ev.to, y: Number(e.target.value) } })}
                          className={inputCls}
                        />
                      </label>
                    </>
                  )}
                  <button onClick={() => removeEvent(i)} className={`${btn} bg-red-500/10 px-2 text-red-200 hover:bg-red-500/20`}>×</button>
                </div>
              ))}
              {scene.animations.length === 0 && (
                <p className="text-xs text-white/40">No explicit events — every drawable rides the fill law.</p>
              )}
            </div>
            <AddEventRow
              placed={placedAssets.map((pl) => ({ key: placementKey(pl), assetId: pl.assetId }))}
              library={libraryById}
              onAdd={addEvent}
            />
          </div>

          {/* camera keys */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
              Camera keys — eased between keys; the permanent drift rides on top
            </p>
            <div className="space-y-1.5">
              {scene.camera.map((c, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-md bg-black/20 px-2 py-1.5 text-xs">
                  <span className="text-white/50">#{i + 1}</span>
                  <label className="flex items-center gap-1 text-white/50">
                    cx
                    <input type="number" step={20} value={c.cx} onChange={(e) => updateCamera(i, { cx: Number(e.target.value) })} className={inputCls} />
                  </label>
                  <label className="flex items-center gap-1 text-white/50">
                    cy
                    <input type="number" step={20} value={c.cy} onChange={(e) => updateCamera(i, { cy: Number(e.target.value) })} className={inputCls} />
                  </label>
                  <label className="flex items-center gap-1 text-white/50">
                    zoom
                    <input
                      type="number"
                      min={0.2}
                      max={4}
                      step={0.1}
                      value={c.scale}
                      onChange={(e) => updateCamera(i, { scale: Math.min(4, Math.max(0.2, Number(e.target.value))) })}
                      className={inputCls}
                    />
                  </label>
                  <label className="flex items-center gap-1 text-white/50">
                    start
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={c.startMs}
                      onChange={(e) => updateCamera(i, { startMs: Math.max(0, Number(e.target.value)) })}
                      className={inputCls}
                    />
                  </label>
                  <label className="flex items-center gap-1 text-white/50">
                    dur
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={c.durationMs}
                      onChange={(e) => updateCamera(i, { durationMs: Math.max(0, Number(e.target.value)) })}
                      className={inputCls}
                    />
                  </label>
                  {scene.camera.length > 1 && (
                    <button onClick={() => removeCameraKey(i)} className={`${btn} bg-red-500/10 px-2 text-red-200 hover:bg-red-500/20`}>×</button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={addCameraKey} disabled={scene.camera.length >= (data?.budgets.cameraKeysPerScene ?? 32)} className={`${btnFaint} mt-1.5`}>
              + camera key
            </button>
          </div>

          {/* W6 — the board policy: carry the previous scene's ink instead of
              the hard wipe. Scene 1 has nothing to carry (the validator
              rejects it there, so the control disables itself). */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
              Board — what this scene inherits from scene {sceneIndex}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scene.board?.mode ?? "clean"}
                disabled={sceneIndex === 0}
                onChange={(e) => {
                  const mode = e.target.value as "clean" | "continuous";
                  mutateScene((s) => ({
                    ...s,
                    board: mode === "clean" ? undefined : { ...(s.board ?? {}), mode },
                  }));
                }}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs"
              >
                <option value="clean">Hard wipe (clean board)</option>
                <option value="continuous">Carry the board (continuous)</option>
              </select>
              {sceneBoard && (
                <>
                  <select
                    value={sceneBoard.exit ?? "keep"}
                    onChange={(e) =>
                      mutateScene((s) => ({
                        ...s,
                        board: {
                          mode: "continuous",
                          ...(s.board?.carryPlacements ? { carryPlacements: s.board.carryPlacements } : {}),
                          ...(s.board?.transitionMs ? { transitionMs: s.board.transitionMs } : {}),
                          exit: e.target.value as "keep" | "fade" | "erase" | "pan-away",
                        },
                      }))
                    }
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs"
                  >
                    <option value="keep">carried ink: stays</option>
                    <option value="fade">fades out</option>
                    <option value="erase">erases (un-draws)</option>
                    <option value="pan-away">pans away</option>
                  </select>
                  {sceneBoard.exit !== undefined && sceneBoard.exit !== "keep" && (
                    <label className="flex items-center gap-1 text-xs text-white/50">
                      ms
                      <input
                        type="number"
                        min={100}
                        max={5000}
                        step={100}
                        value={sceneBoard.transitionMs ?? 600}
                        onChange={(e) =>
                          mutateScene((s) => ({
                            ...s,
                            board: {
                              mode: "continuous",
                              ...(s.board?.carryPlacements ? { carryPlacements: s.board.carryPlacements } : {}),
                              ...(s.board?.exit ? { exit: s.board.exit } : {}),
                              transitionMs: Math.min(5000, Math.max(100, Number(e.target.value) || 600)),
                            },
                          }))
                        }
                        className={`${inputCls} w-20`}
                      />
                    </label>
                  )}
                </>
              )}
            </div>
            {scene.board?.mode === "continuous" && sceneIndex > 0 && (
              <p className="mt-1.5 text-xs text-white/40">
                Carrying: {prevScenePlacements.length === 0 ? "nothing (the previous scene is empty)" : "all placements"}
                {prevScenePlacements.length > 0 && " — an asset carried here cannot be placed or animated in this scene"}
              </p>
            )}
            {sceneIndex === 0 && (
              <p className="mt-1.5 text-xs text-white/40">The first scene always starts on a clean board.</p>
            )}
          </div>

          {/* P5 — production profiles: the recipe layer over the per-project
              knobs (hand, paper, board behavior, pen sound). Applying one
              bakes it into the doc — authored choices are never overridden
              (profiles.ts law), so the selector is honest about what it
              changed via the report. */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
              Production profile — the recipe behind hand, paper and board
            </p>
            <div className="flex flex-col gap-1.5">
              <select
                value={project.profile ?? ""}
                onChange={(e) => {
                  const id = e.target.value || null;
                  mutateProject((p) => applyWhiteboardProfile(p, id).project);
                }}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs"
                aria-label="Production profile"
              >
                <option value="">No profile (custom)</option>
                {WHITEBOARD_PROFILE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {WHITEBOARD_PROFILES[id].label}
                  </option>
                ))}
              </select>
              {project.profile && (
                <p className="text-xs leading-snug text-white/40">
                  {WHITEBOARD_PROFILES[project.profile as keyof typeof WHITEBOARD_PROFILES]?.description}
                </p>
              )}
            </div>
          </div>

          {/* W7 — hand + sound: the tool hand, its side, and the optional
              whiteboard SFX (off by default; audio-only). */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-white/40">
              Hand &amp; sound — the drawing hand and the pen foley
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={project.hand.style}
                onChange={(e) =>
                  mutateProject((p) => ({ ...p, hand: { ...p.hand, style: e.target.value as HandStyle } }))
                }
                className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs"
                aria-label="Hand style"
              >
                <option value="photo">Photo (real hand)</option>
                <option value="marker">Marker</option>
                <option value="pencil">Pencil</option>
                <option value="chalk">Chalk</option>
                <option value="pen">Fine-tip pen with hand</option>
                <option value="pen-only">Pen only</option>
                <option value="none">Ink only</option>
              </select>
              <select
                value={project.hand.side ?? "right"}
                onChange={(e) =>
                  mutateProject((p) => ({
                    ...p,
                    hand: { ...p.hand, ...(e.target.value === "left" ? { side: "left" as const } : { side: undefined }) },
                  }))
                }
                className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs"
                aria-label="Hand side"
              >
                <option value="right">Right hand</option>
                <option value="left">Left hand</option>
              </select>
              <label className="flex items-center gap-1 text-white/50">
                scale
                <input
                  type="number"
                  min={0.2}
                  max={4}
                  step={0.1}
                  value={project.hand.scale}
                  onChange={(e) =>
                    mutateProject((p) => ({
                      ...p,
                      hand: { ...p.hand, scale: Math.min(4, Math.max(0.2, Number(e.target.value) || 1)) },
                    }))
                  }
                  className={`${inputCls} w-16`}
                />
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-white/60">
                <input
                  type="checkbox"
                  checked={project.sfxOn === true}
                  onChange={(e) => mutateProject((p) => ({ ...p, ...(e.target.checked ? { sfxOn: true } : { sfxOn: undefined }) }))}
                  className="accent-white"
                />
                Pen SFX (strokes, page turns — off by default)
              </label>
              {/* E-contract — reduced motion: the hand's journey and the
                  camera's drift come OFF; every stroke stays genuine and on
                  the clock. The information is the ink, not the dance. */}
              <label className="flex cursor-pointer items-center gap-1.5 text-white/60">
                <input
                  type="checkbox"
                  checked={project.motion === "reduced"}
                  onChange={(e) => mutateProject((p) => ({ ...p, ...(e.target.checked ? { motion: "reduced" as const } : { motion: undefined }) }))}
                  className="accent-white"
                />
                Reduced motion (no hand/camera travel — ink keeps the clock)
              </label>
            </div>
          </div>

          {/* WB-M6 (master plan Phase 6, C) — the director's film-sense
              notes: the current scene's purpose line plus the repetition
              guards, derived live from the doc (advice, never a mutation —
              the doc is the source of truth). Quiet when the film reads
              well. */}
          {(currentScenePurpose || directorNotes.length > 0) && (
            <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs">
              <p className="mb-1.5 font-semibold text-white/80">Director notes</p>
              {currentScenePurpose && (
                <p className="text-white/60">
                  <span className="text-white/75">Scene {sceneIndex + 1}:</span> {currentScenePurpose.purpose}
                </p>
              )}
              {directorNotes.map((n, i) => (
                <p key={`${n.kind}-${n.sceneIndexes.join(".")}-${i}`} className="mt-1.5 text-amber-200/80">
                  <span className="font-medium">{n.kind === "same-lead-asset" ? "Repetition:" : "Same picture:"}</span>{" "}
                  {n.message}
                </p>
              ))}
            </div>
          )}

          {/* WB-PRODUCTIZATION E1 — the Behaviour inspector: the selected
              placement's three-stage model. Spec writes ride mutateScene
              (undoable doc edits); the COMPILE rides the server route (the
              one writer of the emitted events), its unsupported entries
              verbatim. */}
          <BehaviourInspector
            sceneId={scene.id}
            selKey={selKey}
            selAssetId={selAsset}
            spec={selKey ? scene.behaviours?.[selKey] : undefined}
            onSpecChange={(spec) => {
              if (!selKey) return;
              const key = selKey;
              mutateScene((s) => {
                const behaviours = { ...(s.behaviours ?? {}) };
                if (spec === null) delete behaviours[key];
                else behaviours[key] = spec;
                return { ...s, behaviours };
              });
            }}
            onCompile={() => {
              void (async () => {
                setCompilingBehaviours(true);
                setError(null);
                try {
                  const res = await fetch(`/api/videos/${videoId}/whiteboard/behaviours`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ sceneId: scene.id, rev: data?.rev }),
                  });
                  if (res.status === 409) {
                    const body = (await res.json()) as { error?: string };
                    setError(body.error ?? "This whiteboard changed under you");
                    return;
                  }
                  const body = (await res.json()) as {
                    rev?: number;
                    project?: WhiteboardProject;
                    report?: { applied: { key: string; stages: string[] }[]; unsupported: { key: string; stage: string; reason: string }[]; easingNote: string };
                    error?: string;
                  };
                  if (!res.ok || !body.project || body.rev === undefined) {
                    setError(body.error ?? "The behaviour compile failed");
                    return;
                  }
                  const rev = body.rev;
                  const project = body.project;
                  setData((d) => (d ? { ...d, rev, project } : d));
                  setDoc((d) => ({
                    present: project,
                    undo: d.present ? [...d.undo.slice(-49), d.present] : [],
                    redo: [],
                  }));
                  setDirty(false);
                  setBehaviourUnsupported(body.report?.unsupported ?? []);
                  const applied = body.report?.applied ?? [];
                  const unsup = body.report?.unsupported ?? [];
                  setNotice(
                    `Behaviours compiled — ${applied.length} element${applied.length === 1 ? "" : "s"} staged${unsup.length > 0 ? `, ${unsup.length} stage${unsup.length === 1 ? "" : "s"} unsupported (shown in the inspector)` : ""}; rendered artifacts invalidated`
                  );
                } catch {
                  setError("The behaviour compile failed — the network refused");
                } finally {
                  setCompilingBehaviours(false);
                }
              })();
            }}
            compiling={compilingBehaviours}
            unsupported={behaviourUnsupported}
            disabled={busy !== null}
          />

          {/* WB-PRODUCTIZATION Workstream B — the Scene Recipe picker: the
              engine's one-op board templates as a product surface. Apply
              rides the route (the server's apply transaction — validate,
              rev echo, invalidate); the pre-apply doc sits on the undo
              stack, so Ctrl+Z brings the board back and SAVING that undo
              persists it through the normal PUT (the existing revision
              mechanism). The panel never mutates project data on its own. */}
          <SceneRecipePanel
            videoId={videoId}
            sceneId={scene.id}
            canvasWidth={project.width}
            canvasHeight={project.height}
            placementsUsed={scene.placements.length}
            placementsBudget={data?.budgets.placementsPerScene ?? 64}
            rev={data?.rev ?? 0}
            disabled={busy !== null}
            onApplied={(rev, newProject, receipt: SceneRecipeReceipt) => {
              setData((d) => (d ? { ...d, rev, project: newProject } : d));
              // The pre-apply doc rides the undo stack (the same law the
              // panel header promises) — an undo marks dirty and saves
              // through the normal PUT.
              setDoc((d) => ({
                present: newProject,
                undo: d.present ? [...d.undo.slice(-49), d.present] : [],
                redo: [],
              }));
              setDirty(false);
              setPreviewProject(null);
              setConflict(null);
              // The newly added groups come back selected — the user
              // immediately sees what the recipe created.
              if (receipt.addedKeys.length > 0) onSelect(receipt.addedKeys[0]);
              // C4 — the layout lens speaks: the applied scene audits
              // immediately, the notice carries the honest counts (the
              // detailed warnings ride the same structured kinds the
              // benchmark receipts record).
              const sceneAfter = newProject.scenes.find((s) => s.id === receipt.sceneId);
              let layoutNote = "";
              if (sceneAfter) {
                try {
                  const lib = loadLibrary([]);
                  const groupMembers = new Map(
                    Object.entries(sceneAfter.semanticGroups ?? {}).map(([gid, meta]) => [gid, meta.members])
                  );
                  const warnings = auditSceneLayout(sceneAfter, {
                    viewBoxByAsset: lib.libraryIndex.viewBoxByAsset,
                    canvas: { width: newProject.width, height: newProject.height },
                    aspect: `${newProject.width}×${newProject.height}`,
                    groupMembers,
                  });
                  const criticals = warnings.filter((w) => w.severity === "critical").length;
                  layoutNote =
                    warnings.length === 0
                      ? " — layout check clean"
                      : ` — layout check: ${warnings.length} warning${warnings.length === 1 ? "" : "s"}${criticals > 0 ? ` (${criticals} critical)` : ""}`;
                } catch {
                  /* the lens never blocks an applied recipe — degrade quietly */
                }
              }
              setNotice(
                `Recipe "${receipt.recipeId}" applied — ${receipt.placementsAfter - receipt.placementsBefore} placements, ${receipt.clusterKeys.length} cluster${receipt.clusterKeys.length === 1 ? "" : "s"} stamped${receipt.instanceIds.length > 0 ? `, ${receipt.instanceIds.length} compound instance${receipt.instanceIds.length === 1 ? "" : "s"} minted` : ""}${layoutNote}; rendered artifacts invalidated`
              );
            }}
            onError={(msg) => setError(msg)}
          />

          {/* WB-PLAYBOOKS Phase Two — the Direction workspace: catalogue,
              revision-bound review, preview, apply, provenance. It rides
              the EXISTING rail (no second column) and never mutates
              project data on its own. */}
          <DirectionPanel
            videoId={videoId}
            rev={data?.rev ?? 0}
            meta={data?.meta ?? null}
            dirty={dirty}
            onPreview={setPreviewProject}
            onApplied={(rev, project, meta) => {
              setData((d) => (d ? { ...d, rev, project, meta } : d));
              checkpoint(project);
              setDirty(false);
              setConflict(null);
              setNotice(`Direction applied — rev ${rev}, rendered artifacts invalidated`);
            }}
          />

          {/* save bar */}
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
            <button onClick={() => void save()} disabled={!dirty || busy !== null} className={btnSolid}>
              {busy === "save" ? "Saving…" : dirty ? "Save board" : "Saved"}
            </button>
            {dirty && (
              <button
                onClick={() => {
                  checkpoint(data?.project ?? null);
                  setDirty(false);
                  setSelAsset(null);
                }}
                className={btnFaint}
              >
                Discard edits
              </button>
            )}
            {/* WB-P5 Phase 4 — the undo/redo pair (⌘Z / ⌘⇧Z; the buttons
                mirror the keyboard law and make it discoverable) */}
            <button onClick={undo} disabled={doc.undo.length === 0} className={btnFaint} title="Undo the last board edit (⌘Z)">
              Undo
            </button>
            <button onClick={redo} disabled={doc.redo.length === 0} className={btnFaint} title="Redo an undone board edit (⌘⇧Z)">
              Redo
            </button>
            {dirty && <span className="text-xs text-amber-300/80">unsaved changes</span>}
            {!dirty && <span className="text-xs text-emerald-300/70">rev {data?.rev ?? 0}</span>}
            {conflict && (
              <button
                onClick={() => {
                  checkpoint(conflict.project);
                  setData((d) => (d ? { ...d, rev: conflict.rev, project: conflict.project } : d));
                  setDirty(false);
                  setConflict(null);
                }}
                className={btnGhost}
              >
                Load server version (rev {conflict.rev})
              </button>
            )}
          </div>
          </aside>
        )}
      </div>

      {/* render actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => void render(null)}
          disabled={busy !== null || dirty}
          className={btnSolid}
          title={dirty ? "Save your edits first" : undefined}
        >
          {busy === "render" ? "Starting…" : "Render full video"}
        </button>
        <button
          onClick={() => void render(scene.id)}
          disabled={busy !== null || dirty}
          className={btnGhost}
          title={dirty ? "Save your edits first" : undefined}
        >
          {busy?.startsWith("preview-") ? "Rendering preview…" : `Preview scene ${sceneIndex + 1}`}
        </button>
        <button
          onClick={() => void scaffold(true)}
          disabled={busy !== null}
          className={btnFaint}
          title={aiPlanner ? "Regenerate with the AI planner (metered)" : "Regenerate with the native rule table (free)"}
        >
          Regenerate from story{aiPlanner ? " (AI planner)" : ""}
        </button>
        {hasVideo && (
          <span className="text-xs text-emerald-300/80">rendered — see the Video tab</span>
        )}
      </div>

      {notice && <p className="text-xs text-emerald-300/90">{notice}</p>}
      {error && <p className="text-xs text-red-300">{error}</p>}

      <p className="text-xs leading-relaxed text-white/40">
        rev {data?.rev ?? 0} · {sceneCount} scene{sceneCount === 1 ? "" : "s"} · {data?.library.length ?? 0} library
        assets ·{" "}
        {data?.voMs?.[scene.id]
          ? `timed to the measured voiceover (${(data.voMs[scene.id] / 1000).toFixed(1)}s)`
          : "timing from the narration estimate; the render re-times from the measured voiceover"}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add-event row — the placed asset's drawables from the GET palette.
// ---------------------------------------------------------------------------

function AddEventRow({
  placed,
  library,
  onAdd,
}: {
  /** Phase B — the scene's placed INSTANCES: identity key + library asset. */
  placed: { key: string; assetId: string }[];
  library: Map<string, LibraryEntry>;
  onAdd: (ev: AnimationEvent) => void;
}) {
  const [type, setType] = useState<AnimationEvent["type"]>("draw_path");
  const [selKey, setSelKey] = useState<string>("");
  const [targetId, setTargetId] = useState<string>("");
  const [startMs, setStartMs] = useState(0);
  const [durationMs, setDurationMs] = useState(1200);

  // DERIVED, not effect-synced: the effective instance/target fall back to
  // the first valid choice whenever the raw state points at something that
  // is no longer placed/available (scene switches, removals). No cascades.
  const eff = placed.some((p) => p.key === selKey) ? selKey : (placed[0]?.key ?? "");
  const effAssetId = placed.find((p) => p.key === eff)?.assetId ?? "";
  // Phase B — the event addresses the instance explicitly only when the
  // key differs from the assetId (legacy-compatible single placements keep
  // byte-identical events).
  const addr = eff && eff !== effAssetId ? { placementId: eff } : {};
  const entry = library.get(effAssetId);
  const targets = type === "write_text" ? (entry?.texts ?? []) : (entry?.paths ?? []);
  const effTargetId = targets.includes(targetId) ? targetId : (targets[0] ?? "");

  if (placed.length === 0) {
    return <p className="mt-1.5 text-xs text-white/40">Place an asset first to author events.</p>;
  }

  const add = () => {
    if (!effAssetId || !eff) return;
    if (type === "draw_path" && effTargetId)
      onAdd({ type, assetId: effAssetId, ...addr, pathId: effTargetId, startMs, durationMs });
    else if (type === "write_text" && effTargetId)
      onAdd({ type, assetId: effAssetId, ...addr, textId: effTargetId, startMs, durationMs });
    else if (type === "reveal_color")
      onAdd({ type, assetId: effAssetId, ...addr, pathId: effTargetId || undefined, startMs, durationMs });
    else if (type === "move_object")
      onAdd({
        type,
        assetId: effAssetId,
        ...addr,
        startMs,
        durationMs,
        to: { x: 1200, y: 600, scale: 1, rotateDeg: 0 },
      });
  };

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      <select
        value={type}
        onChange={(e) => setType(e.target.value as AnimationEvent["type"])}
        className="rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 text-xs text-white"
      >
        <option value="draw_path">draw_path</option>
        <option value="write_text">write_text</option>
        <option value="reveal_color">reveal_color</option>
        <option value="move_object">move_object</option>
      </select>
      <select
        value={eff}
        onChange={(e) => setSelKey(e.target.value)}
        className="rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 text-xs text-white"
      >
        {placed.map((p) => (
          <option key={p.key} value={p.key}>
            {p.key === p.assetId ? p.assetId : `${p.assetId} → ${p.key}`}
          </option>
        ))}
      </select>
      {type !== "move_object" && (
        <select
          value={effTargetId}
          onChange={(e) => setTargetId(e.target.value)}
          className="rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 text-xs text-white"
        >
          {targets.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      )}
      <label className="flex items-center gap-1 text-white/50">
        start
        <input
          type="number"
          min={0}
          step={100}
          value={startMs}
          onChange={(e) => setStartMs(Math.max(0, Number(e.target.value)))}
          className={inputCls}
        />
      </label>
      <label className="flex items-center gap-1 text-white/50">
        dur
        <input
          type="number"
          min={50}
          step={100}
          value={durationMs}
          onChange={(e) => setDurationMs(Math.max(50, Number(e.target.value)))}
          className={inputCls}
        />
      </label>
      <button onClick={add} className={btnGhost}>+ add event</button>
    </div>
  );
}
